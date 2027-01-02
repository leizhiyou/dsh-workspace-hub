import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as store from './store.js';
import { handleArtifactRequest } from './artifact-actions.js';
import { consensusSubmissionInfo, isPositiveVersion } from './consensus-submission.js';
import { delegatedAdmissionView, delegatedRequirementScopes, delegatedReviewerOptions, developmentPolicyOf, forceDelegatedManual, isDelegatedOwner, publicAcceptanceReceipt, publicDelegatedPolicy, publicDelegatedResult, publicDevelopmentPolicy, reconcileDelegatedAdmissions, requireDelegatedOwner, setDelegatedPolicy, setDevelopmentPolicy, setWorkspaceDevelopmentPolicy, trustedOrdinarySession } from './delegated-policy.js';
import { discoverDevelopmentCatalog } from './review-project-catalog.js';
import { WORKSPACE_REVIEW_LIMIT, isWorkspaceReviewPolicy, workspaceProjectForReview, workspaceReviewChoices, workspaceReviewDefaults, workspaceReviewPolicyView } from './review-workspace-policy.js';
import { decideDevelopmentUnit, developmentAcceptanceView, developmentCoverageOf, developmentPrimaryForMember, developmentUnitView } from './delegated-development.js';
import { delegatedReviewView, runDelegatedReview } from './delegated-review.js';
import { normalizeSharedNoteFormat } from './note-format.js';
import {
  TASK_TYPES,
  TASK_TYPE_KEYS,
  PRIORITIES,
  SIZES,
  TASK_STATUS_LABELS,
  TASK_STALL_AFTER_MS,
  TASK_NEXT_WAITING_FOR,
  TASK_NEXT_WAITING_FOR_LABELS,
  TASK_DELIVERY_MODES,
  TASK_DELIVERY_ACTIONS,
  CONSENSUS_DECISIONS,
  TASK_ACTIVE_STATUSES,
  TASK_CLOSED_STATUSES,
  REQUIREMENT_STATUS_LABELS,
  MEMORY_KINDS,
  PROJECT_MEMORY_KINDS,
  MEMORY_STATUS_LABELS,
  WORKSPACE_MODES,
  DISPATCH_MODES,
  taskNoteVisibility,
  HubError,
  nowIso,
  isClosedStatus,
} from './constants.js';

const execFileAsync = promisify(execFile);
const DELEGATED_READS = new Set(['list', 'read']);
const DELEGATED_WRITES = new Set(['propose_development_unit', 'propose_criteria', 'confirm_criteria', 'claim', 'release', 'decide', 'acknowledge_dispatch']);
const WORKSPACE_REVIEW_CHECKPOINTS = new Set(['delegatedReview.setWorkspaceDevelopmentPolicy', 'delegatedReview.setDevelopmentDecision',
  'delegatedReview.forceManual', 'delegatedReview.agent.propose_development_unit', 'delegatedReview.agent.propose_criteria',
  'delegatedReview.agent.confirm_criteria', 'delegatedReview.agent.release', 'delegatedReview.agent.decide',
  'delegatedReview.agent.acknowledge_dispatch',
  'task.submit', 'task.return', 'task.withdraw_submission', 'task.accept', 'task.add_evidence', 'task.unblock', 'task.queue_resume',
  'task.release', 'task.cancel_wait', 'task.cancel', 'task.fail', 'task.queue_clear',
  'requirement.set_coordinator', 'requirement.hold']);
const DELEGATED_QUEUE = new Set(['queued', 'claimed', 'changes_requested', 'insufficient_evidence']);

function shortId(id) {
  const s = String(id ?? '');
  return (s.startsWith('session-') ? s.slice(8) : s).slice(0, 8);
}

function has(obj, key) {
  return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}

function str(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase())) return true;
    if (['false', '0', 'no', 'off'].includes(value.trim().toLowerCase())) return false;
  }
  return value === 1 ? true : fallback;
}

function parseIntArg(value, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

function splitList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/[\n,，、;；]+/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function truncate(text, max = 600) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function systemActor() {
  return { kind: 'system', label: '任务中心' };
}

export class HubService {
  constructor(ctx) {
    this.ctx = ctx;
    this.queues = new Map();
  }

  warn(message) {
    try {
      this.ctx.logger?.warn?.(`[workspace-hub] ${message}`);
    } catch {
      /* ignore */
    }
  }

  async withLock(key, fn) {
    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    this.queues.set(key, next.catch(() => {}));
    try {
      return await next;
    } finally {
      if (this.queues.get(key) === next) this.queues.delete(key);
    }
  }

  // ---------------------------------------------------------------------
  // Workspace helpers
  // ---------------------------------------------------------------------

  listWorkspaces() {
    try {
      const modes = store.listWorkspaceModes();
      return this.ctx.workspaceRegistry.list().map((ws) => ({
        id: ws.id,
        title: ws.title,
        path: this.ctx.workspaceRegistry.environments.mainDirectory(ws.defaultEnvironmentId),
        mode: modes[ws.id]?.mode || null,
      }));
    } catch (error) {
      this.warn(`listWorkspaces failed: ${String(error)}`);
      return [];
    }
  }

  workspaceInfo(ws) {
    let dir = '';
    try {
      dir = this.ctx.workspaceRegistry.environments.mainDirectory(ws.defaultEnvironmentId);
    } catch (error) {
      this.warn(`workspace main directory unavailable: ${String(error)}`);
    }
    return { id: ws.id, title: ws.title, path: dir, mode: store.getWorkspaceMode(ws.id) };
  }

  managedWorkspaces() {
    return this.listWorkspaces().filter((w) => w.mode === 'manual' || w.mode === 'auto');
  }

  requireManagedWorkspace(workspaceId) {
    const mode = store.getWorkspaceMode(workspaceId);
    if (!mode) {
      throw new HubError('该工作区尚未纳入任务中心管理；请先在任务中心的工作区管理中添加它。', 'workspace/not-managed', 403);
    }
    return mode;
  }

  setWorkspaceModes(changes) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
      throw new HubError('需要提供 workspace 模式变更', 'workspace/modes-invalid', 400);
    }
    const known = new Set(this.listWorkspaces().map((w) => w.id));
    const clean = {};
    for (const [workspaceId, raw] of Object.entries(changes)) {
      if (!known.has(workspaceId)) throw new HubError(`工作区不存在：${workspaceId}`, 'workspace/not-found', 404);
      if (raw === null || raw === 'off' || raw === '') { clean[workspaceId] = null; continue; }
      const mode = String(raw);
      if (!Object.prototype.hasOwnProperty.call(WORKSPACE_MODES, mode)) throw new HubError('工作区模式只能是 manual 或 auto', 'workspace/mode-invalid', 400);
      clean[workspaceId] = mode;
    }
    store.setWorkspaceModes(clean);
    return { workspaces: this.managedWorkspaces(), allWorkspaces: this.listWorkspaces() };
  }

  findWorkspace(workspaceId) {
    if (!workspaceId) throw new HubError('缺少 workspaceId', 'workspace/missing', 400);
    const ws = this.ctx.workspaceRegistry.get(String(workspaceId));
    if (!ws) throw new HubError(`工作区不存在：${workspaceId}`, 'workspace/not-found', 404);
    return ws;
  }

  async workspaceCwd(agent) {
    try {
      const cwd = agent?.session?.header?.cwd;
      if (typeof cwd === 'string' && cwd) return cwd;
    } catch {
      /* ignore */
    }
    try {
      const cwd = this.ctx.workingDirectory?.get?.(agent?.session);
      if (typeof cwd === 'string' && cwd) return cwd;
    } catch {
      /* ignore */
    }
    return undefined;
  }

  async resolveWorkspaceForAgent(agent) {
    if (!agent) {
      throw new HubError('缺少会话上下文；请在任务中心界面操作，或从工作区会话中调用。', 'workspace/unresolved', 400);
    }
    try {
      const ws = this.ctx.workspaceRegistry.resolveBySession(agent.id);
      if (ws) return ws;
    } catch {
      /* ignore */
    }
    let ambiguous = false;
    try {
      const parentId = agent.parentId || agent.parentSessionId;
      if (parentId) {
        const parentWs = this.ctx.workspaceRegistry.resolveBySession(parentId);
        if (parentWs) return parentWs;
      }
    } catch {
      /* ignore */
    }
    const resolveByDirectory = async (dir) => {
      if (!dir) return null;
      try {
        const byMain = await this.ctx.workspaceRegistry.findByMainDirectory(dir);
        if (byMain.length === 1) return byMain[0];
        if (byMain.length > 1) {
          ambiguous = true;
          return null;
        }
        const byPath = await this.ctx.workspaceRegistry.resolveByPath(dir);
        if (byPath) return byPath;
      } catch (error) {
        this.warn(`resolve workspace by cwd failed: ${String(error)}`);
      }
      return null;
    };
    const cwd = await this.workspaceCwd(agent);
    if (cwd) {
      const ws = await resolveByDirectory(cwd);
      if (ws) return ws;
    }
    try {
      const query = this.ctx.get?.('sessionQuery');
      const obs = await query?.observeSession?.(agent.id, { projectionMode: 'none' });
      const header = obs?.header;
      if (header?.parentSession) {
        const ws = this.ctx.workspaceRegistry.resolveBySession(header.parentSession);
        if (ws) return ws;
      }
      const ws = await resolveByDirectory(header?.cwd);
      if (ws) return ws;
    } catch (error) {
      this.warn(`resolve workspace by session header failed: ${String(error)}`);
    }
    if (ambiguous) {
      throw new HubError('有多个工作区使用同一目录，无法自动判断当前会话属于哪个工作区；请在任务中心界面指定工作区。', 'workspace/ambiguous', 400);
    }
    throw new HubError('无法确定当前会话所属工作区；请从该工作区的会话发起，或在任务中心界面里操作。', 'workspace/unresolved', 400);
  }

  async actorForAgent(agent) {
    let label = `会话 ${shortId(agent.id)}`;
    try {
      const names = this.ctx.get?.('subagents')?.namesOf?.(agent);
      if (names?.parent) label = `子代理 ${names.self}`;
      else if (names?.self && names.self !== 'lead') label = `子代理 ${names.self}`;
    } catch {
      /* ignore */
    }
    return { kind: 'agent', sessionId: agent.id, label };
  }

  isSubagentAgent(agent) {
    try {
      const names = this.ctx.get?.('subagents')?.namesOf?.(agent);
      return Boolean(names?.parent);
    } catch {
      return false;
    }
  }

  resolveModuleId(state, value) {
    if (value === undefined || value === null) return undefined;
    const raw = String(value).trim();
    if (!raw) return null;
    const found =
      state.modules.find((m) => m.id === raw.toUpperCase()) ||
      state.modules.find((m) => m.name.toLowerCase() === raw.toLowerCase());
    if (!found) throw new HubError(`找不到模块：${raw}（可先查看模块列表或新建模块）`, 'module/not-found', 404);
    if (found.archivedAt) throw new HubError(`模块已归档：${found.name}`, 'module/archived', 400);
    return found.id;
  }

  moduleName(state, moduleId) {
    if (!moduleId) return '';
    const m = state.modules.find((item) => item.id === moduleId);
    return m ? m.name : moduleId;
  }

  findRequirement(state, id) {
    const key = String(id ?? '').trim().toUpperCase();
    return state.requirements.find((r) => r.id === key);
  }

  requireRequirement(state, id) {
    const req = this.findRequirement(state, id);
    if (!req) throw new HubError(`找不到需求：${id}`, 'requirement/not-found', 404);
    return req;
  }

  findTask(state, id) {
    const key = String(id ?? '').trim().toUpperCase();
    return state.tasks.find((t) => t.id === key);
  }

  requireTask(state, id) {
    const task = this.findTask(state, id);
    if (!task) throw new HubError(`找不到任务：${id}`, 'task/not-found', 404);
    return task;
  }

  findProjectMemory(state, id) {
    const key = String(id ?? '').trim().toUpperCase();
    return state.memories.find((m) => m.id === key);
  }

  findTaskMemory(state, id) {
    const key = String(id ?? '').trim().toUpperCase();
    return state.taskMemories.find((m) => m.id === key);
  }

  findMemory(state, id) {
    const project = this.findProjectMemory(state, id);
    if (project) return { kind: 'project', memory: project };
    const task = this.findTaskMemory(state, id);
    if (task) return { kind: 'task', memory: task };
    throw new HubError(`找不到记忆：${id}`, 'memory/not-found', 404);
  }

  // ---------------------------------------------------------------------
  // Logging & notifications
  // ---------------------------------------------------------------------

  log(state, c, event) {
    const actor = event.actor || c.actor || { kind: 'user', label: '你' };
    const payload = {
      type: event.type,
      action: event.action,
      level: event.level || 'key',
      label: event.label,
      title: event.title,
      description: event.description || '',
      actor,
    };
    for (const key of ['requirementId', 'taskId', 'noteId', 'memoryId', 'moduleId', 'sessionId']) {
      if (event[key]) payload[key] = event[key];
    }
    return store.addEvent(state, payload);
  }

  queueNotify(c, sessionId, text, options = {}) {
    if (!sessionId) return;
    const skip = new Set(options.skip || []);
    if (c.agent?.id && !options.allowSelf) skip.add(c.agent.id);
    if (skip.has(sessionId)) return;
    const existing = c.notifications.find((n) => n.sessionId === sessionId);
    if (existing) {
      existing.text += `\n\n${text}`;
      if (options.meta) existing.metas = [...(existing.metas || []), options.meta];
    } else {
      c.notifications.push({ sessionId, text, metas: options.meta ? [options.meta] : [] });
    }
  }

  async sendToSession(sessionId, text, hubMeta) {
    const result = await this.ctx.sessionController.resolveAgent(sessionId);
    if (result?.error) {
      const error = new Error(result.error.message || result.error.code || '会话不可用');
      error.code = result.error.code;
      throw error;
    }
    const agent = result.agent;
    const source = hubMeta && Array.isArray(hubMeta.cards) && hubMeta.cards.length > 0
      ? { kind: 'workspace-hub', hub: hubMeta }
      : { kind: 'workspace-hub' };
    agent.followup({
      id: crypto.randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source,
    });
  }

  async flushNotifications(c) {
    const warnings = [];
    for (const item of c.notifications) {
      try {
        const meta = item.metas && item.metas.length > 0 ? { cards: item.metas } : undefined;
        await this.sendToSession(item.sessionId, item.text, meta);
      } catch (error) {
        warnings.push(`通知会话 ${shortId(item.sessionId)} 失败：${error?.message || error}`);
      }
    }
    return warnings;
  }

  // ---------------------------------------------------------------------
  // Serialization / action entry
  // ---------------------------------------------------------------------

  handleArtifactRequest(workspaceId, action, payload, context) {
    return handleArtifactRequest(this, workspaceId, action, payload, context);
  }

  async readDelegatedPolicy(workspaceId, delegatedOwner, development = false) {
    requireDelegatedOwner(delegatedOwner);
    const ws = this.findWorkspace(workspaceId);
    this.requireManagedWorkspace(ws.id);
    return this.withLock(ws.id, async () => {
      this.requireManagedWorkspace(ws.id);
      const state = await store.loadState(ws.id);
      const config = { policy: development ? publicDevelopmentPolicy(state) : publicDelegatedPolicy(state),
        eligibleReviewerIds: delegatedReviewerOptions(this, ws), requirementScopes: delegatedRequirementScopes(state) };
      if (development) {
        const current = developmentPolicyOf(state);
        const tasks = new Map(state.tasks.map((task) => [task.id, task]));
        config.units = current?.enabled ? state.delegatedReviewPolicies.filter((row) => row.kind === 'development-unit'
          && row.generation === current.generation && row.policyVersion === current.version
          && tasks.has(row.primaryTaskId) && !tasks.get(row.primaryTaskId).archivedAt
          && !isClosedStatus(tasks.get(row.primaryTaskId).status)).map((row) => ({
          ...developmentUnitView(row), title: tasks.get(row.primaryTaskId).title,
        })) : [];
      }
      return config;
    });
  }

  async readWorkspaceDevelopmentPolicy(workspaceId, delegatedOwner) {
    requireDelegatedOwner(delegatedOwner);
    const ws = this.findWorkspace(workspaceId);
    this.requireManagedWorkspace(ws.id);
    return this.withLock(ws.id, async () => {
      this.requireManagedWorkspace(ws.id);
      const state = await store.loadState(ws.id);
      const policy = developmentPolicyOf(state);
      const discovered = await discoverDevelopmentCatalog(this, { ws, delegatedOwner });
      this.requireManagedWorkspace(ws.id);
      const tasks = new Map(state.tasks.map((task) => [task.id, task]));
      const units = policy?.enabled && isWorkspaceReviewPolicy(policy) ? state.delegatedReviewPolicies.flatMap((row) => {
        const task = tasks.get(row.primaryTaskId);
        if (row.kind !== 'development-unit' || row.generation !== policy.generation || row.policyVersion !== policy.version
          || !task || task.archivedAt || isClosedStatus(task.status)) return [];
        const project = workspaceProjectForReview(policy, row.projectId);
        if (!project) return [];
        return [{ ...developmentUnitView(row), title: task.title, projectLabel: `${project.label}（${project.repository === '.' ? '工作区根目录' : project.repository}）`,
          chainLabels: Object.fromEntries(project.chains.map(({ id, title }) => [id, title])) }];
      }) : [];
      return { policy: workspaceReviewPolicyView(policy), defaults: workspaceReviewDefaults(),
        choices: workspaceReviewChoices(discovered), units,
        routing: { limit: WORKSPACE_REVIEW_LIMIT, reuseSupported: this.supportsWorkspaceReviewReuse?.() === true, automaticCreation: false } };
    });
  }

  setDevelopmentDecision(c) {
    requireDelegatedOwner(c.delegatedOwner, c.agent);
    c.manageDelegated = true;
    const { record, changed } = decideDevelopmentUnit(c.state, developmentPolicyOf(c.state), c.payload, 'owner', nowIso());
    if (!changed) {
      c.skipStateSave = true;
      return { unit: developmentUnitView(record), unchanged: true };
    }
    c.state.delegatedReviewPolicies = c.state.delegatedReviewPolicies.map((row) => row.id === record.id ? record : row);
    const task = c.state.tasks.find(({ id }) => id === record.primaryTaskId);
    this.log(c.state, c, { type: 'task', action: 'delegated-development-decision', level: 'key', label: '委托评审 · 功能选择',
      title: `${task.id} ${record.decision.choice === 'manual' ? '保留整功能人工验收' : '确认本功能可委托'}`,
      taskId: task.id, requirementId: task.requirementId || undefined, description: `影响范围第 ${record.revision} 版` });
    return { unit: developmentUnitView(record) };
  }

  async readDevelopmentReceipt(workspaceId, delegatedOwner, payload) {
    requireDelegatedOwner(delegatedOwner);
    const ws = this.findWorkspace(workspaceId);
    return this.withLock(ws.id, async () => {
      this.requireManagedWorkspace(ws.id);
      const state = await store.loadState(ws.id);
      const task = this.requireTask(state, payload?.id);
      const record = isPositiveVersion(payload?.submission_version)
        ? task.delegatedReview?.developmentReceiptHistory?.find(({ submissionVersion }) => submissionVersion === payload.submission_version)
        : null;
      if (!record) throw new HubError('没有对应稿次的功能开发评审记录。', 'delegated-review/receipt-not-found', 404);
      return { taskId: task.id, receipt: structuredClone(record) };
    });
  }

  async handleDelegatedReview(agent, op, payload = {}) {
    if (!DELEGATED_READS.has(op) && !DELEGATED_WRITES.has(op)) {
      throw new HubError('不支持此独立评审操作。', 'delegated-review/unknown-operation', 400);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new HubError('需要有效的独立评审请求。', 'delegated-review/invalid-request', 400);
    }
    // Do not use resolveWorkspaceForAgent: review authority cannot use its
    // directory and parent-session fallbacks, even for an initial queue read.
    let ws;
    try { ws = agent?.id && this.ctx.workspaceRegistry?.resolveBySession?.(agent.id); } catch { /* unknown workspace */ }
    if (!ws || !trustedOrdinarySession(this, ws, agent.id)) {
      throw new HubError('需要本工作区来源可核验的普通顶层会话。', 'delegated-review/session-required', 403);
    }
    this.requireManagedWorkspace(ws.id);
    if (DELEGATED_WRITES.has(op)) return this.handleAction(ws.id, `delegatedReview.agent.${op}`, payload, { agent });
    return this.withLock(ws.id, async () => {
      this.requireManagedWorkspace(ws.id);
      const state = await store.loadState(ws.id);
      const actor = await this.actorForAgent(agent);
      if (!trustedOrdinarySession(this, ws, agent.id)) {
        throw new HubError('会话已不具备工作区评审资格。', 'delegated-review/session-required', 403);
      }
      return runDelegatedReview(this, { state, ws, agent, payload, actor }, op);
    });
  }

  async handleAction(workspaceId, action, payload = {}, context = {}) {
    const ws = workspaceId
      ? this.findWorkspace(workspaceId)
      : await this.resolveWorkspaceForAgent(context.agent);
    const actor = context.actor || (context.agent ? await this.actorForAgent(context.agent) : { kind: 'user', label: '你' });
    this.requireManagedWorkspace(ws.id);
    return this.withLock(ws.id, async () => {
      const state = await store.loadState(ws.id);
      if (typeof this.backfillSessionLedger === 'function') this.backfillSessionLedger(state, ws.id);
      const settings = await store.loadSettings();
      const c = {
        ws,
        state,
        settings,
        payload: payload || {},
        actor,
        agent: context.agent || null,
        sessionId: context.sessionId || null,
        artifactOwner: context.artifactOwner === true,
        delegatedOwner: context.delegatedOwner,
        signal: context.signal,
        notifications: [],
        warnings: [],
      };
      let result;
      try {
        result = await this.dispatch(action, c);
        const invalidated = reconcileDelegatedAdmissions(state, action, c.payload);
        if (invalidated && result?.task?.id) {
          const current = state.tasks.find((task) => task.id === result.task.id);
          const review = current && this.delegatedInfo(state, current);
          if (review) result.task.delegatedReview = review;
        }
        const requireManaged = c.manageDelegated === true;
        // Re-read trusted host identity at the final synchronous boundary.
        // No asynchronous work can run between this check and the SQLite commit.
        c.beforeDelegatedCommit?.();
        if (c.beforeDelegatedCommit && (action === 'task.claim' || action === 'task.submit') && result?.task?.id) {
          const current = state.tasks.find((task) => task.id === result.task.id);
          if (current) {
            result.task.delegatedReview = this.delegatedInfo(state, current);
            result.task.progress = this.taskProgressInfo(state, current);
          }
        }
        if (!c.skipStateSave) await store.saveState(state, c.artifactWrite, requireManaged);
      } catch (error) {
        if (error instanceof HubError) throw error;
        throw new HubError(error?.message || String(error), 'hub/action-failed', 500);
      }
      if (c.afterCommit) result = await c.afterCommit();
      const notifyWarnings = await this.flushNotifications(c);
      if (WORKSPACE_REVIEW_CHECKPOINTS.has(action) && isWorkspaceReviewPolicy(developmentPolicyOf(c.state))) {
        this.scheduleWorkspaceDevelopmentReviews?.(ws.id);
      }
      const warnings = [...c.warnings, ...notifyWarnings];
      if (warnings.length > 0) {
        if (result && typeof result === 'object' && !Array.isArray(result)) {
          result.warnings = [...(Array.isArray(result.warnings) ? result.warnings : []), ...warnings];
        }
      }
      if (!context.agent && result && typeof result === 'object' && !Array.isArray(result) && !('inbox' in result)) {
        result.inbox = this.buildInbox(c.state);
      }
      return result ?? {};
    });
  }

  async dispatch(action, c) {
    switch (action) {
      case 'delegatedReview.setPolicy': return setDelegatedPolicy(this, c);
      case 'delegatedReview.setDevelopmentPolicy': return setDevelopmentPolicy(this, c);
      case 'delegatedReview.setWorkspaceDevelopmentPolicy': {
        requireDelegatedOwner(c.delegatedOwner, c.agent);
        const choices = c.payload.enabled === true ? await discoverDevelopmentCatalog(this, c) : [];
        this.requireManagedWorkspace(c.ws.id);
        return setWorkspaceDevelopmentPolicy(this, c, choices);
      }
      case 'delegatedReview.setDevelopmentDecision': return this.setDevelopmentDecision(c);
      case 'delegatedReview.forceManual': return forceDelegatedManual(this, c);
      case 'delegatedReview.agent.propose_development_unit':
      case 'delegatedReview.agent.acknowledge_dispatch':
      case 'delegatedReview.agent.propose_criteria':
      case 'delegatedReview.agent.confirm_criteria':
      case 'delegatedReview.agent.claim':
      case 'delegatedReview.agent.release':
      case 'delegatedReview.agent.decide': {
        if (!c.agent?.id || !trustedOrdinarySession(this, c.ws, c.agent.id)) {
          throw new HubError('需要本工作区来源可核验的普通顶层会话。', 'delegated-review/session-required', 403);
        }
        return runDelegatedReview(this, c, action.slice('delegatedReview.agent.'.length));
      }
      // ---- modules ----
      case 'module.create': return this.createModule(c);
      case 'module.update': return this.updateModule(c);
      case 'module.archive': return this.archiveModule(c);
      case 'module.restore': return this.restoreModule(c);
      // ---- requirements ----
      case 'requirement.create': return this.createRequirement(c);
      case 'requirement.update': return this.updateRequirement(c);
      case 'requirement.confirm': return this.confirmRequirement(c);
      case 'requirement.start': return this.startRequirement(c);
      case 'requirement.complete': return this.completeRequirement(c);
      case 'requirement.hold': return this.holdRequirement(c);
      case 'requirement.resume': return this.resumeRequirement(c);
      case 'requirement.cancel': return this.cancelRequirement(c);
      case 'requirement.reopen': return this.reopenRequirement(c);
      case 'requirement.archive': return this.archiveRequirement(c);
      case 'requirement.restore': return this.restoreRequirement(c);
      case 'requirement.set_coordinator': return this.setRequirementCoordinator(c);
      case 'requirement.report': return this.reportRequirement(c);
      // ---- tasks ----
      case 'task.create': return this.createTask(c, { allowDelegatedDefault: true });
      case 'task.report_regression': return this.reportRegression(c);
      case 'task.update': return this.updateTask(c);
      case 'task.claim': return this.claimTask(c);
      case 'task.assign': return this.assignTask(c);
      case 'task.enqueue': return this.enqueueTask(c);
      case 'task.queue_pause': return this.pauseSessionQueue(c);
      case 'task.queue_resume': return this.resumeSessionQueue(c);
      case 'task.queue_clear': return this.clearSessionQueue(c);
      case 'task.dispatch_session': return this.dispatchSessionTask(c);
      case 'task.dispatch_subagent': return this.dispatchSubagentTask(c);
      case 'task.attach': return this.attachTask(c);
      case 'task.release': return this.releaseTask(c);
	case 'task.block': return this.blockTask(c);
	case 'task.unblock': return this.unblockTask(c);
	case 'task.set_next_step': return this.setTaskNextStep(c);
	case 'task.reformat_notes': return this.reformatTaskNotes(c);
	case 'task.set_delivery': return this.setTaskDelivery(c);
	case 'task.deliver_report': return this.deliverTaskReport(c);
	case 'task.set_consensus': return this.setTaskConsensus(c);
	case 'task.review_consensus': return this.reviewTaskConsensus(c);
	case 'task.withdraw_submission': return this.withdrawSubmission(c);
	case 'task.update_node': return this.updateTaskNode(c);
      case 'task.submit': return this.submitTask(c);
      case 'task.add_evidence': return this.addTaskEvidence(c);
      case 'task.accept': return this.acceptTask(c);
      case 'task.return': return this.returnTask(c);
      case 'task.reopen': return this.reopenTask(c);
      case 'task.cancel': return this.cancelTask(c);
      case 'task.fail': return this.failTask(c);
      case 'task.retry': return this.retryTask(c);
      case 'task.archive': return this.archiveTask(c);
      case 'task.restore': return this.restoreTask(c);
      case 'task.archive_many': return this.archiveTasks(c);
      case 'task.restore_many': return this.restoreTasks(c);
      case 'task.cleanup': return this.cleanupTaskAction(c);
      case 'task.checklist_add': return this.addChecklist(c);
      case 'task.checklist_toggle': return this.toggleChecklist(c);
      case 'task.checklist_remove': return this.removeChecklist(c);
      case 'task.set_acceptance': return this.setAcceptance(c);
      case 'task.toggle_acceptance_step': return this.toggleAcceptanceStep(c);
      case 'task.add_note': return this.addTaskNote(c);
      case 'task.confirm_note': return this.confirmTaskNote(c);
      case 'task.reject_note': return this.rejectTaskNote(c);
      case 'task.add_collaborator': return this.addTaskCollaborator(c);
      case 'task.remove_collaborator': return this.removeTaskCollaborator(c);
      case 'task.collaboration_candidates': return this.collaborationCandidates(c);
      case 'task.invite_collaborator': return this.inviteTaskCollaborator(c);
      case 'task.watch_collaborator': return this.watchTaskCollaborator(c);
      case 'task.withdraw_invite': return this.withdrawTaskInvite(c);
      case 'task.accept_invite': return this.acceptTaskInvite(c);
      case 'task.decline_invite': return this.declineTaskInvite(c);
      case 'task.leave_collaboration': return this.leaveTaskCollaboration(c);
      case 'task.define_progress': return this.defineTaskProgress(c);
      case 'task.signal_progress': return this.signalTaskProgress(c);
      case 'task.wait_for': return this.waitTaskProgress(c);
      case 'task.cancel_wait': return this.cancelTaskWait(c);
      case 'task.retry_wake': return this.retryTaskWake(c);
      // ---- sessions / memories / collaboration ----
      case 'session.turn': return this.sessionTurn(c);
      case 'session.ignore': return this.ignoreSession(c);
      case 'session.set_archived': return this.markSessionArchived(c);
      case 'session.restore': return this.markSessionArchived(c, true);
      case 'session.backfill_archive_snapshot': return this.backfillSessionArchiveSnapshot(c);
      case 'session.propose_archive_summary': return this.proposeSessionArchiveSummary(c);
      case 'session.add_memory': return this.addSessionMemory(c);
      case 'session.propose_memory': return this.proposeSessionMemory(c);
      case 'session.share_memory': return this.shareSessionMemory(c);
      case 'session.register_task': return this.registerSessionTask(c);
      case 'session.auto_task': return this.bridgeAutoTask(c);
      case 'session.summarize': return this.summarizeSession(c);
      case 'session.resolve_fork': return this.resolveForkLink(c);
      // ---- memory ----
      case 'memory.remember': return this.rememberMemory(c);
      case 'memory.propose': return this.proposeMemory(c);
      case 'memory.confirm': return this.confirmMemory(c);
      case 'memory.edit': return this.editMemory(c);
      case 'memory.supersede': return this.supersedeMemory(c);
      case 'memory.archive': return this.archiveMemory(c);
      case 'memory.restore': return this.restoreMemory(c);
      // ---- inbox messages ----
      case 'inbox.mark_read': return this.markInboxMessageRead(c);
      case 'inbox.mark_all_read': return this.markAllInboxMessagesRead(c);
      case 'inbox.dismiss': return this.dismissInboxMessage(c);
      // ---- settings ----
      case 'settings.update': return this.updateSettings(c);
      default:
        throw new HubError(`未知操作：${action}`, 'hub/unknown-action', 400);
    }
  }

  // ---------------------------------------------------------------------
  // Read side
  // ---------------------------------------------------------------------

  delegatedInfo(state, task) {
    return task.delegatedReview ? delegatedReviewView(this, state, task) || delegatedAdmissionView(state, task) : null;
  }

  buildInbox(state) {
    const items = [];
    for (const task of state.tasks) {
      if (task.archivedAt) continue;
      const delegated = task.status === 'review' || task.delegatedReview?.lane === 'development' ? this.delegatedInfo(state, task) : null;
      if (delegated?.reason === 'development-owner-decision' && !delegated.memberOfFeature && !isClosedStatus(task.status)) {
        items.push({ kind: 'delegated-review', count: 1, taskId: task.id, title: task.title,
          label: '待决定整功能验收方式', delegatedState: 'owner-decision',
          detail: '跨链路功能需先在「设置 → 委托评审 → 功能开发」选择是否委托。' });
      } else if (task.status === 'review' && delegated && DELEGATED_QUEUE.has(delegated.state)) {
        items.push({ kind: 'delegated-review', count: 1, taskId: task.id, title: task.title,
          label: '独立评审', delegatedState: delegated.state,
          detail: delegated.reasonLabel || '本次提交进入独立评审。排队或接单不代表通过。' });
      } else if (task.status === 'review' && !delegated?.memberOfFeature) {
        const steps = Array.isArray(task.acceptanceSteps) ? task.acceptanceSteps : [];
        const done = steps.filter((step) => step && step.done).length;
        const total = steps.length;
        const allDone = total > 0 && done === total;
        items.push({
          kind: 'review',
          count: 1,
          taskId: task.id,
          title: task.title,
          label: '待验收结果',
          acceptanceDone: done,
          acceptanceTotal: total,
          acceptanceAllDone: allDone,
          detail: total > 0
            ? (allDone ? '人工步骤已全部确认，待用户验收。' : `还有 ${total - done} 项人工验收步骤未确认。`)
            : '已提交结果，等待验收。',
        });
      } else if (task.status === 'blocked') {
        items.push({ kind: 'blocked', count: 1, taskId: task.id, title: task.title, label: '阻塞任务', detail: task.blocked?.reason ? '阻塞原因：' + task.blocked.reason : '任务已阻塞，等待解除。' });
      } else if (task.status === 'failed') {
        items.push({ kind: 'failed', count: 1, taskId: task.id, title: task.title, label: '失败任务', detail: task.failure?.reason ? '失败原因：' + task.failure.reason : '任务执行失败，可重试或改派。' });
      }
      const pendingInvites = (task.collaborationInvites || []).filter((invite) => invite.status === 'pending');
      if (pendingInvites.length > 0) {
        items.push({
          kind: 'invite',
          count: pendingInvites.length,
          taskId: task.id,
          title: task.title,
          label: '待回复协同邀请',
          pendingInvites: pendingInvites.length,
          sessionIds: pendingInvites.map((invite) => invite.sessionId),
        });
      }
      const pendingNotes = (state.taskNotes || []).filter((note) => note.taskId === task.id && taskNoteVisibility(note) === 'pending');
      if (pendingNotes.length > 0) {
        items.push({
          kind: 'note-review',
          count: pendingNotes.length,
          taskId: task.id,
          title: task.title,
          label: '待确认共享笔记',
          noteIds: pendingNotes.map((note) => note.id),
          detail: pendingNotes.length === 1
            ? '有 1 条待确认共享笔记，前往「协同与共享笔记」确认共享或不共享。'
            : `有 ${pendingNotes.length} 条待确认共享笔记，前往「协同与共享笔记」逐条确认共享或不共享。`,
        });
      }
    }
    for (const mem of state.memories) {
      if (mem.status === 'candidate') {
        items.push({ kind: 'candidate', count: 1, memoryId: mem.id, title: mem.title, label: '待确认记忆', detail: '候选记忆尚未生效，前往详情确认生效或忽略。' });
      }
    }
    for (const req of state.requirements) {
      if (req.archivedAt) continue;
      if (req.status !== 'confirmed' && req.status !== 'active') continue;
      const tasks = state.tasks.filter((t) => t.requirementId === req.id && !t.archivedAt);
      if (tasks.length > 0 && tasks.every((t) => isClosedStatus(t.status))) {
        items.push({ kind: 'closeable', count: 1, requirementId: req.id, title: req.title, label: '可收口需求', detail: '需求下的任务已全部结束，可前往需求页核对并收口。' });
      }
    }
    const messages = (state.inboxMessages || [])
      .filter((message) => message && !message.dismissedAt)
      .slice()
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const dismissedMessages = (state.inboxMessages || [])
      .filter((message) => message && message.dismissedAt)
      .slice()
      .sort((a, b) => String(b.dismissedAt || b.createdAt || '').localeCompare(String(a.dismissedAt || a.createdAt || '')));
    const unreadMessageCount = messages.filter((message) => !message.readAt).length;
    return {
      items,
      count: items.length,
      pendingCount: items.length,
      messages: messages.slice(0, 200).map((message) => ({ ...message })),
      dismissedMessages: dismissedMessages.slice(0, 200).map((message) => ({ ...message })),
      messageCount: messages.length,
      dismissedCount: dismissedMessages.length,
      unreadMessageCount,
      attentionCount: items.length + unreadMessageCount,
    };
  }

  requirementCoordinatorId(req) {
    return req?.coordinatorSessionId || req?.sourceSessionId || null;
  }

  dispatchModeFor(settings, workspaceId) {
    const value = String(settings?.dispatchModes?.[workspaceId] || '').trim().toLowerCase();
    return DISPATCH_MODES.includes(value) ? value : 'suggest';
  }

  compactInboxMessage(message) {
    return message ? { ...message } : null;
  }

  async listSessions(ws) {
    try {
      const headers = await Promise.resolve(ws.getSessionHeaders ? ws.getSessionHeaders() : []);
      const ordinary = headers.filter((h) => h && h.origin !== 'subagent');
      const ids = ordinary.map((h) => h.id);
      let titles = new Map();
      try {
        const sq = this.ctx.get?.('sessionQuery');
        if (sq?.readTitleSnapshots && ids.length > 0) {
          const rows = await sq.readTitleSnapshots(ids);
          for (const row of rows) {
            if (row?.status === 'fulfilled' && row.value?.title?.title) titles.set(row.sessionId, row.value.title.title);
          }
        }
      } catch (error) {
        this.warn(`read session titles failed: ${String(error)}`);
      }
      const archived = new Set(ws.archivedSessionIds || []);
      return ordinary.map((h) => {
        const agent = this.ctx.agents.get(h.id);
        return {
          id: h.id,
          title: titles.get(h.id) || '',
          cwd: h.cwd || '',
          parentSessionId: h.parentSession || null,
          origin: h.origin || null,
          createdAt: h.createdAt || null,
          live: Boolean(agent),
          status: archived.has(h.id) ? 'archived' : agent ? agent.status : 'offline',
        };
      });
    } catch (error) {
      this.warn(`listSessions failed: ${String(error)}`);
      return [];
    }
  }

  async agentStatuses(ws, state, sessions) {
    const archived = new Set(ws.archivedSessionIds || []);
    const map = {};
    const consider = (id) => {
      if (!id) return;
      if (archived.has(id)) { map[id] = 'archived'; return; }
      const agent = this.ctx.agents.get(id);
      map[id] = agent ? agent.status : 'offline';
    };
    for (const s of sessions) consider(s.id);
    for (const t of state.tasks) consider(t.executor?.sessionId);
    return map;
  }

  async reconcileHostArchiveLedger(ws, state) {
    const registry = this.ctx.workspaceRegistry;
    if (!registry || !Array.isArray(registry.archivedSessionIds)) return false;
    const hostArchived = new Set(registry.archivedSessionIds);
    let changed = false;
    for (const rec of state.sessionRecords || []) {
      if (!rec) continue;
      if (rec.archivedAt && rec.hostArchived === undefined && hostArchived.has(rec.id)) {
        // Legacy record: it is still in the host archive set, so remember that
        // future removals from that set are authoritative.
        rec.hostArchived = true;
        changed = true;
      }
      if (rec.archivedAt && rec.hostArchived === true && !hostArchived.has(rec.id)) {
        rec.archivedAt = null;
        rec.hostArchived = false;
        rec.updatedAt = nowIso();
        changed = true;
        this.log(state, { actor: { kind: 'system', label: '宿主归档对账' } }, {
          type: 'session',
          action: 'restored',
          level: 'detail',
          label: '会话 · 恢复',
          title: `恢复会话 ${shortId(rec.id)}`,
          description: '宿主持久化归档集合已移除该会话；任务中心台账自动对账恢复，不重开关联任务、不改变快照与记忆状态。',
          sessionId: rec.id,
        });
      }
    }
    return changed;
  }

  async prepareStateForRead(ws) {
    // Read-side reconciliation must share the same workspace serialization
    // boundary as normal actions; otherwise a refresh can save an older state
    // snapshot while an action is waiting on a slow host call.
    return this.withLock(ws.id, async () => {
      const state = await store.loadState(ws.id);
      const backfilled = typeof this.backfillSessionLedger === 'function' && this.backfillSessionLedger(state, ws.id);
      const reconciled = await this.reconcileHostArchiveLedger(ws, state);
      if (backfilled || reconciled) {
        await store.saveState(state);
      }
      return state;
    });
  }

  async getFullState(workspaceId, ownerContext) {
    const ws = this.findWorkspace(workspaceId);
    this.requireManagedWorkspace(ws.id);
    const state = await this.prepareStateForRead(ws);
    const settings = await store.loadSettings();
    const sessions = await this.listSessions(ws);
    const agentStatus = await this.agentStatuses(ws, state, sessions);
    const liveSessionById = new Map(sessions.map((session) => [session.id, session]));
    const sessionRecords = (state.sessionRecords || []).map((rec) => {
      const live = liveSessionById.get(rec.id);
      const liveTitle = live && typeof live.title === 'string' ? live.title.trim() : '';
      const ledgerTitle = typeof rec.title === 'string' ? rec.title.trim() : '';
      const currentTitle = liveTitle || ledgerTitle || `会话 ${String(rec.id || '').replace(/^session-/, '').slice(0, 8)}`;
      return { ...rec, title: currentTitle, currentTitle, ledgerTitle: rec.title || '' };
    });
    const routing = {};
    for (const task of state.tasks) {
      if (!task.archivedAt && !task.executor && (task.status === 'unclaimed' || task.status === 'failed')) {
        routing[task.id] = this.routingSuggestions(state, task);
      }
    }
    const nowMs = Date.now();
    const owner = isDelegatedOwner(ownerContext);
    const { delegatedReviewPolicies: _policy, ...publicState } = state;
    const tasksWithProgress = state.tasks.map((task) => {
      const { delegatedReview: _admission, ...publicTask } = task;
      const delegatedReview = this.delegatedInfo(state, task);
      if (owner && delegatedReview?.lane === 'development') {
        const feature = developmentAcceptanceView(state, task, true);
        if (feature) delegatedReview.featureAcceptance = feature;
        const coverage = developmentCoverageOf(task);
        const primaryId = coverage?.primaryTaskId || developmentPrimaryForMember(state, task)?.id;
        if (primaryId) delegatedReview.primaryTaskId = primaryId;
        if (coverage) delegatedReview.primarySubmissionVersion = coverage.primarySubmissionVersion;
      }
      return {
        ...publicTask,
        ...(!owner && task.acceptanceReceipt ? { acceptanceReceipt: publicAcceptanceReceipt(task.acceptanceReceipt) } : {}),
        ...(!owner && Array.isArray(task.acceptanceReceiptHistory) ? { acceptanceReceiptHistory: task.acceptanceReceiptHistory.map(publicAcceptanceReceipt) } : {}),
        ...(task.result ? { result: publicDelegatedResult(task.result) } : {}),
        ...(Array.isArray(task.submissions) ? { submissions: task.submissions.map(publicDelegatedResult) } : {}),
        ...(delegatedReview ? { delegatedReview } : {}),
        progress: this.taskProgressInfo(state, task, nowMs),
        nextStep: task.nextStep ? { ...task.nextStep } : null,
        delivery: this.taskDeliveryInfo(task),
        consensus: this.taskConsensusInfo(task),
      };
    });
    return {
      ok: true,
      workspaces: this.managedWorkspaces(),
      allWorkspaces: this.listWorkspaces(),
      workspaceId: ws.id,
      workspace: this.workspaceInfo(ws),
      state: {
        ...publicState,
        tasks: tasksWithProgress,
        // Read-only compatibility for the existing user UI; do not rewrite old notes on load.
        taskNotes: (state.taskNotes || []).map((note) => ({ ...note, content: normalizeSharedNoteFormat(note.content) })),
        sessionRecords,
        routing,
        dispatchMode: this.dispatchModeFor(settings, ws.id),
        requirements: state.requirements.map((r) => ({
          ...r,
          acceptanceOrder: this.requirementTaskOrder(state, r).map((t) => t.id),
        })),
        events: state.events.slice(-800),
      },
      sessions,
      agentStatus,
      settings,
      dispatchMode: this.dispatchModeFor(settings, ws.id),
      storage: store.storageInfo(),
      inbox: this.buildInbox(state),
      serverTime: nowIso(),
    };
  }

  routingSuggestions(state, task) {
    if (!task) return [];
    const tasks = (state.tasks || []).filter((t) => !t.archivedAt && t.id !== task.id);
    const hosts = tasks.filter(
      (t) =>
        ['assigned', 'in_progress', 'blocked', 'review'].includes(t.status) &&
        t.executor &&
        t.executor.kind === 'session' &&
        t.executor.sessionId,
    );
    const tags = Array.isArray(task.tags) ? task.tags : [];
    const sameModule = task.moduleId ? hosts.filter((t) => t.moduleId === task.moduleId) : [];
    const sameReq = task.requirementId ? hosts.filter((t) => t.requirementId === task.requirementId) : [];
    const sameTags = tags.length ? hosts.filter((t) => (t.tags || []).some((tag) => tags.includes(tag))) : [];
    const hostPick = sameModule[0] || sameReq[0] || sameTags[0] || null;
    const out = [];
    const add = (kind, label, reason, score, extra = {}) => out.push({ kind, label, reason, score, ...extra });

    let indepScore = 1;
    const indepReasons = [];
    if (task.type === 'refactor') { indepScore += 4; indepReasons.push('重构通常需要独立分支与完整回归'); }
    if (task.size === 'L') { indepScore += 4; indepReasons.push('规模为 L，适合独立会话 + worktree'); }
    if (task.type === 'bug' && (task.priority === 'P0' || task.priority === 'P1')) {
      indepScore += 4;
      indepReasons.push(`${task.priority} 缺陷优先独立隔离、便于追踪`);
    }
    if (task.type === 'feature' && task.size === 'M' && !hostPick) { indepScore += 1; indepReasons.push('中等规模功能需要独立实现与自检'); }
    if (task.size === 'M' && !hostPick && indepReasons.length === 0) { indepScore += 1; indepReasons.push('需要稳定的独立执行上下文'); }
    if (indepReasons.length === 0) indepReasons.push('需要可随时打开接管的独立执行会话');
    add('session', '独立会话 + worktree', indepReasons.slice(0, 2).join('；'), indepScore, { worktree: task.type === 'refactor' || task.size === 'L' });

    let subScore = 1;
    const subReasons = [];
    if (task.type === 'research') { subScore += 4; subReasons.push('调研类任务以子代理分析为主，无需单独分支'); }
    if (task.type === 'docs' || task.type === 'chore') { subScore += 2; subReasons.push('文档/杂务通常自包含，适合由子代理在主会话下完成'); }
    if (task.size === 'S') { subScore += 2; subReasons.push('规模为 S，可由子代理快速完成'); }
    if (task.size === 'M' && task.type !== 'refactor' && !hostPick) { subScore += 1; subReasons.push('中等规模且自包含，可由子代理执行'); }
    if (task.type === 'bug' && (task.priority === 'P0' || task.priority === 'P1')) subScore -= 3;
    if (subReasons.length === 0) subReasons.push('自包含、无需隔离，可在当前会话下由子代理执行');
    add('subagent', '子代理', subReasons.slice(0, 2).join('；'), subScore);

    if (hostPick) {
      let hostScore = 2;
      const hostReasons = [];
      if (sameModule.length) { hostScore += 4; hostReasons.push(`与 ${hostPick.id} 处于同一模块`); }
      else if (sameReq.length) { hostScore += 3; hostReasons.push(`与 ${hostPick.id} 属于同一需求`); }
      else { hostScore += 2; hostReasons.push(`与 ${hostPick.id} 有共同标签`); }
      if (['S', 'M'].includes(task.size)) hostScore += 1;
      if (task.type === 'refactor' || task.size === 'L') hostScore -= 4;
      if (hostPick.status === 'review') hostScore -= 1;
      add('attach', `并入 ${hostPick.id} 的会话`, hostReasons.join('；') + '，可复用会话与 worktree', hostScore, {
        hostTaskId: hostPick.id,
        hostTitle: hostPick.title || '',
        hostStatus: hostPick.status,
      });
    }

    let poolScore = 0;
    const poolReasons = [];
    if (task.priority === 'P3') { poolScore += 2; poolReasons.push('优先级为 P3，可放入待认领池等待合适执行者'); }
    else if (!hostPick && (task.size === 'S' || !task.size)) { poolScore += 2; poolReasons.push('任务较小，可稍后安排'); }
    if (poolReasons.length === 0) poolReasons.push('暂时不确定由谁执行时，可放入共享认领池');
    add('pool', '待认领池', poolReasons.join('；'), poolScore);

    out.sort((a, b) => b.score - a.score);
    out.forEach((item, index) => { item.recommended = index === 0; });
    return out;
  }

  dispatchCandidates(state, task) {
    if (!task) return [];
    const req = task.requirementId ? (state.requirements || []).find((item) => item.id === task.requirementId) : null;
    const excluded = new Set([req?.coordinatorSessionId, req?.sourceSessionId, task.sourceSessionId].filter(Boolean));
    const records = new Map((state.sessionRecords || []).map((record) => [record.id, record]));
    const byId = new Map();
    const add = (sessionId, score, reason) => {
      if (!sessionId || excluded.has(sessionId)) return;
      const record = records.get(sessionId);
      if (record && (record.archivedAt || record.ignored || record.queuePaused)) return;
      let item = byId.get(sessionId);
      if (!item) {
        const activeTasks = (state.tasks || []).filter((t) => !t.archivedAt && t.executor?.sessionId === sessionId && ['assigned', 'in_progress', 'blocked'].includes(t.status));
        const label = record?.title || (state.tasks || []).find((t) => t.executor?.sessionId === sessionId)?.executor?.label || `会话 ${shortId(sessionId)}`;
        item = {
          sessionId,
          label,
          score: 0,
          reasons: [],
          queueLength: activeTasks.filter((t) => t.status === 'assigned' && t.queueState === 'queued').length,
          activeCount: activeTasks.length,
          updatedAt: record?.updatedAt || null,
        };
        byId.set(sessionId, item);
      }
      item.score = Math.max(item.score, score);
      if (reason && !item.reasons.includes(reason)) item.reasons.push(reason);
    };
    for (const link of state.sessionLinks || []) {
      if (!link || link.active === false) continue;
      if (link.targetType === 'task' && link.targetId === task.id) add(link.sessionId, 55, '已显式关联本任务');
    }
    const liveStatuses = ['assigned', 'in_progress', 'blocked', 'review'];
    for (const other of state.tasks || []) {
      if (!other || other.id === task.id || other.archivedAt) continue;
      const sessionId = other.executor?.sessionId;
      if (!sessionId || other.executor?.kind !== 'session' || !liveStatuses.includes(other.status)) continue;
      if (task.requirementId && other.requirementId === task.requirementId) {
        add(sessionId, 45, `已在需求 ${task.requirementId} 执行或排队 ${other.id}`);
      }
      if (task.moduleId && other.moduleId === task.moduleId) {
        add(sessionId, 25, `已在同模块执行或排队 ${other.id}`);
      }
      if ((task.tags || []).length && (other.tags || []).some((tag) => (task.tags || []).includes(tag))) {
        add(sessionId, 15, `已有同标签任务 ${other.id}`);
      }
    }
    return [...byId.values()]
      .filter((item) => item.score > 0)
      .sort((a, b) => (b.score - a.score)
        || (a.queueLength - b.queueLength)
        || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  taskProgressInfo(state, task, nowMs = Date.now()) {
    const labels = TASK_NEXT_WAITING_FOR_LABELS;
    const sessionLabel = (id) => {
      const rec = (state.sessionRecords || []).find((r) => r.id === id);
      const title = rec && typeof rec.title === 'string' ? rec.title.trim() : '';
      return title || `会话 ${String(id || '').replace(/^session-/, '').slice(0, 8)}`;
    };
    const raw = task.nextStep && typeof task.nextStep === 'object' ? task.nextStep : null;
    const stored = {
      text: raw && typeof raw.text === 'string' ? raw.text.trim() : '',
      owner: raw && typeof raw.owner === 'string' ? raw.owner.trim() : '',
      waitingFor: raw && TASK_NEXT_WAITING_FOR.includes(raw.waitingFor) ? raw.waitingFor : '',
      updatedAt: (raw && raw.updatedAt) || null,
      updatedBy: raw && raw.updatedBy ? { ...raw.updatedBy } : null,
    };
    const explicit = Boolean(stored.text || stored.waitingFor);
    const lastProgressAt = task.lastProgressAt || task.startedAt || task.updatedAt || task.createdAt || null;
    const lastMs = Date.parse(lastProgressAt || '');
    const idleMs = Number.isFinite(lastMs) ? Math.max(0, nowMs - lastMs) : null;
    const waits = (task.collaborationWaits || []).filter((w) => w && ['waiting', 'satisfied'].includes(w.status));
    const signals = task.collaborationSignals || [];
    const signalTitle = (key) => {
      const signal = signals.find((s) => s && s.key === key);
      return (signal && signal.title) || key;
    };
    const waitSessionLabels = [...new Set(waits.map((w) => sessionLabel(w.sessionId)))];
    const conditionTitles = [...new Set(waits.flatMap((w) => (Array.isArray(w.conditions) ? w.conditions : [])).map(signalTitle))];
    const collaborators = (task.collaborators || []).filter((x) => x && x.sessionId);
    const collaboratorLabels = [...new Set(collaborators.map((x) => sessionLabel(x.sessionId)))];
    const review = task.status === 'review' && task.result ? this.delegatedInfo(state, task) : null;
    const delegated = review && DELEGATED_QUEUE.has(review.state) ? review : null;

    let waiting = null;
    let derivedNext = null;
    if (task.status === 'blocked' && task.blocked) {
      const reason = task.blocked.reason || '未填写';
      waiting = { kind: 'blocked', label: '阻塞', detail: reason };
      derivedNext = {
        text: '解除阻塞：' + reason,
        owner: task.executor?.label || '执行者',
        waitingFor: '',
        updatedAt: task.blocked.since || null,
        updatedBy: null,
        source: 'block',
      };
    } else if (task.status === 'review' && task.result) {
      const member = review?.memberOfFeature;
      const ownerDecision = review?.reason === 'development-owner-decision';
      const label = member ? '等待整功能验收' : ownerDecision ? '等待用户决定验收方式' : delegated ? '等待独立评审' : '等待用户验收';
      const detail = member ? '成员已提交，请从整功能主任务核对。' : review?.reasonLabel || (delegated ? label : '结果已提交，等待用户验收');
      waiting = { kind: member || delegated ? 'delegated_review' : 'user', label, detail };
      derivedNext = {
        text: member || delegated || ownerDecision ? detail : '等待用户验收结果',
        owner: member ? '整功能验收方' : delegated ? '独立评审会话' : '用户',
        waitingFor: member || delegated ? 'collaborator' : 'user',
        updatedAt: task.submittedAt || task.result.submittedAt || null,
        updatedBy: null,
        source: 'submit',
      };
    } else if (task.status === 'in_progress') {
      if (waits.length > 0) {
        const detail = '等待' + waitSessionLabels.join('、') + '的进度'
          + (conditionTitles.length ? '：' + conditionTitles.join('、') : '');
        waiting = { kind: 'collaborator', label: '等待协同复核', detail };
        derivedNext = {
          text: detail,
          owner: waitSessionLabels.join('、'),
          waitingFor: 'collaborator',
          updatedAt: waits.reduce((latest, w) => String(w.updatedAt || w.createdAt || '') > latest ? String(w.updatedAt || w.createdAt || '') : latest, '') || null,
          updatedBy: null,
          source: 'wait',
        };
      } else if (stored.waitingFor === 'user') {
        waiting = { kind: 'user', label: '等待用户', detail: stored.owner ? '等待用户：' + stored.owner : '等待用户推进' };
      } else if (stored.waitingFor === 'collaborator') {
        const detail = stored.waitingFor === 'collaborator' && stored.owner
          ? '等待协作者：' + stored.owner
          : (collaboratorLabels.length ? '已接受协作者：' + collaboratorLabels.join('、') : '等待协作者推进');
        waiting = { kind: 'collaborator', label: '等待协同复核', detail };
      } else if (stored.waitingFor === 'external') {
        waiting = { kind: 'external', label: '等待外部', detail: stored.owner ? '等待外部：' + stored.owner : '等待外部条件或人员' };
      }
    }
    const derivedHasPriority = (task.status === 'blocked' || task.status === 'review') && !!derivedNext;
    const nextStep = derivedHasPriority
      ? derivedNext
      : (explicit ? { ...stored, source: 'explicit' } : derivedNext);

    const reasons = [];
    if (task.status === 'in_progress') {
      const exempt = waits.length > 0 || collaborators.length > 0 || Boolean(stored.waitingFor);
      if (!exempt) {
        if (!stored.text) reasons.push({ code: 'missing_next_step', label: '未记录下一步' });
        if (idleMs !== null && idleMs >= TASK_STALL_AFTER_MS) {
          reasons.push({ code: 'no_recent_progress', label: `超过 ${Math.max(1, Math.round(TASK_STALL_AFTER_MS / 3600000))} 小时无推进`, hours: Math.floor(idleMs / 3600000) });
        }
      }
    }
    const stalled = reasons.length > 0;
    let stateKey = task.status;
    let stateLabel = TASK_STATUS_LABELS[task.status] || task.status;
    if (task.status === 'in_progress') {
      if (waiting && waiting.kind === 'collaborator') {
        stateKey = 'waiting_collaborator';
        stateLabel = '等待协同复核';
      } else if (waiting && waiting.kind === 'user') {
        stateKey = 'waiting_user';
        stateLabel = '等待用户';
      } else if (waiting && waiting.kind === 'external') {
        stateKey = 'waiting_external';
        stateLabel = '等待外部';
      } else if (stalled) {
        stateKey = 'possibly_stalled';
        stateLabel = '可能停滞';
      }
    } else if (task.status === 'review') {
      stateKey = delegated ? 'waiting_delegated_review' : 'waiting_user';
      stateLabel = delegated ? '等待独立评审' : '等待用户验收';
    } else if (task.status === 'unclaimed') {
      stateKey = 'unclaimed';
      stateLabel = '待认领';
    } else if (task.status === 'assigned') {
      stateKey = 'assigned';
      stateLabel = '待接取';
    }
    return {
      state: stateKey,
      stateLabel,
      stalled,
      stalledReasons: reasons,
      nextStep: nextStep ? { text: nextStep.text, owner: nextStep.owner, waitingFor: nextStep.waitingFor || '', updatedAt: nextStep.updatedAt || null, updatedBy: nextStep.updatedBy || null, source: nextStep.source } : null,
      waiting,
      lastProgressAt,
      idleMs,
      stallThresholdMs: TASK_STALL_AFTER_MS,
    };
  }

  taskDeliveryInfo(task) {
    const raw = task.delivery && typeof task.delivery === 'object' ? task.delivery : null;
    // Only a complete user grant is effective. Invalid historical data remains stored as-is.
    const actions = Array.isArray(raw?.allowedActions) ? [...new Set(raw.allowedActions)] : [];
    const hasUserGrant = raw?.mode === 'task_delivery' && raw.grantedBy?.sessionId === null
      && typeof raw.grantedAt === 'string' && Boolean(raw.grantedAt)
      && actions.length > 0 && actions.every((action) => typeof action === 'string' && has(TASK_DELIVERY_ACTIONS, action));
    const mode = hasUserGrant ? 'task_delivery' : 'read_only';
    const allowedActions = hasUserGrant ? actions : [];
    return {
      mode,
      modeLabel: TASK_DELIVERY_MODES[mode] || mode,
      allowedActions,
      allowedActionLabels: allowedActions.map((a) => TASK_DELIVERY_ACTIONS[a]),
      canPostReport: allowedActions.includes('post_report'),
      canMarkProgress: allowedActions.includes('mark_progress'),
      grantedBy: raw && raw.grantedBy ? { ...raw.grantedBy } : null,
      grantedAt: (raw && raw.grantedAt) || null,
      isExplicit: Boolean(raw),
    };
  }

  taskConsensusInfo(task) {
    const raw = task.consensus && typeof task.consensus === 'object' ? task.consensus : null;
    const required = Boolean(raw && raw.required === true);
    const draftRaw = hasText(raw?.draft?.draftId) && isPositiveVersion(Number(raw.draft.draftVersion)) ? raw.draft : null;
    const draft = draftRaw ? {
      id: draftRaw.draftId,
      version: Number(draftRaw.draftVersion),
      label: draftRaw.draftLabel || `第 ${draftRaw.draftVersion} 稿`,
      createdAt: draftRaw.createdAt || null,
      createdBy: draftRaw.createdBy || null,
    } : null;
    const collaboratorIds = new Set((task.collaborators || []).map((c) => c && c.sessionId).filter(Boolean));
    const reviews = (raw && Array.isArray(raw.reviews) ? raw.reviews : [])
      .filter((r) => r && draft && r.draftId === draft.id && r.draftVersion === draft.version)
      .map((r) => ({
        id: r.id,
        draftId: r.draftId,
        draftVersion: r.draftVersion,
        explicitDraft: r.explicitDraft === true,
        decision: r.decision,
        decisionLabel: has(CONSENSUS_DECISIONS, r.decision) ? CONSENSUS_DECISIONS[r.decision] : r.decision,
        comment: r.comment || '',
        reviewerSessionId: r.reviewerSessionId || null,
        reviewerLabel: r.reviewerLabel || '',
        createdAt: r.createdAt || null,
        reviewerStillCollaborator: collaboratorIds.has(r.reviewerSessionId),
      }));
    const latestByReviewer = new Map();
    for (const review of reviews) {
      if (!review.reviewerStillCollaborator) continue;
      const prev = latestByReviewer.get(review.reviewerSessionId);
      if (!prev || String(review.createdAt || '') >= String(prev.createdAt || '')) latestByReviewer.set(review.reviewerSessionId, review);
    }
    const latestReviews = [...latestByReviewer.values()];
    // Earlier approvals are history, not proof their callers saw this draft.
    const agreed = latestReviews.filter((r) => r.decision === 'agree' && r.explicitDraft);
    const changes = latestReviews.filter((r) => r.decision === 'changes_requested');
    const ready = !required || Boolean(draft && agreed.length > 0 && changes.length === 0);
    let state = 'not_required';
    let stateLabel = '普通流程（无需双方确认）';
    let blocker = '';
    if (required) {
      if (!draft) {
        state = 'no_draft';
        stateLabel = '待建立稿件';
        blocker = '已要求双方确认，但尚未建立当前稿。';
      } else if (changes.length > 0) {
        state = 'changes_requested';
        stateLabel = '当前稿有待处理修改意见';
        blocker = `当前稿 ${draft.label}（${draft.id}）被要求修改，请处理后发布新稿并重新确认。`;
      } else if (agreed.length > 0) {
        state = 'agreed';
        stateLabel = '当前稿已获协作者同意';
      } else {
        state = 'pending';
        stateLabel = '当前稿待协作者复核';
        blocker = `当前稿 ${draft.label}（${draft.id}）尚未获得已接受协作者的同意，不能提交用户验收。`;
      }
    }
    return {
      required,
      draft,
      reviews,
      latestReviews,
      agreedCount: agreed.length,
      changesRequestedCount: changes.length,
      ready,
      state,
      stateLabel,
      blocker,
      submission: task.status === 'review' ? consensusSubmissionInfo(task, required, draft) : null,
    };
  }

  compactTask(state, task) {
    const req = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
    const current = task.nodes.find((n) => n.status === 'active') || task.nodes.find((n) => n.status === 'pending');
    const delegatedReview = this.delegatedInfo(state, task);
    const queueList = task.executor?.sessionId
      ? state.tasks
          .filter((t) => !t.archivedAt && t.status === 'assigned' && t.queueState === 'queued' && t.executor?.sessionId === task.executor.sessionId)
          .slice()
          .sort((a, b) => String(a.queueEnteredAt || a.createdAt || '').localeCompare(String(b.queueEnteredAt || b.createdAt || '')) || String(a.id).localeCompare(String(b.id)))
      : [];
    const queueIndex = queueList.findIndex((t) => t.id === task.id);
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      acceptance: task.acceptance,
      type: task.type,
      typeName: TASK_TYPES[task.type]?.label || task.type,
      status: task.status,
      statusName: TASK_STATUS_LABELS[task.status] || task.status,
      priority: task.priority,
      size: task.size,
      tags: task.tags || [],
      moduleId: task.moduleId || null,
      moduleName: this.moduleName(state, task.moduleId),
      requirementId: task.requirementId || null,
      requirementTitle: req?.title || null,
      executor: task.executor ? { ...task.executor } : null,
      executorLabel: task.executor?.label || (task.executor?.sessionId ? `会话 ${shortId(task.executor.sessionId)}` : ''),
      executorKind: task.executor?.kind || null,
      queueState: task.queueState || null,
      queuePosition: queueIndex >= 0 ? queueIndex + 1 : null,
      queueEnteredAt: task.queueEnteredAt || null,
      dispatchLock: task.dispatchLock === true,
      dispatchReason: task.dispatchReason || '',
      dispatchSource: task.dispatchSource || null,
      autoDispatch: task.autoDispatch !== false,
      allowSubagentDelegation: task.allowSubagentDelegation === true,
      attachedToTaskId: task.attachedToTaskId || null,
      relatedTo: task.relatedTo || null,
      relatedSource: task.relatedTo
        ? (() => {
            const src = state.tasks.find((t) => t.id === task.relatedTo);
            return src ? { id: src.id, title: src.title, status: src.status, type: src.type } : { id: task.relatedTo, missing: true };
          })()
        : null,
      relatedDefects: state.tasks
        .filter((t) => t.relatedTo === task.id)
        .map((t) => ({ id: t.id, title: t.title, status: t.status, archived: !!t.archivedAt })),
      routing: !task.archivedAt && !task.executor && (task.status === 'unclaimed' || task.status === 'failed')
        ? this.routingSuggestions(state, task)
        : [],
      currentNode: current ? { key: current.key, name: current.name, status: current.status } : null,
      nodeCount: task.nodes.length,
      doneNodeCount: task.nodes.filter((n) => n.status === 'done').length,
      blocked: task.blocked ? { ...task.blocked } : null,
      progress: this.taskProgressInfo(state, task),
      nextStep: task.nextStep ? { ...task.nextStep } : null,
      delivery: this.taskDeliveryInfo(task),
      consensus: this.taskConsensusInfo(task),
      failure: task.failure ? { ...task.failure } : null,
      worktree: task.worktree ? { ...task.worktree } : null,
      result: task.result ? { ...publicDelegatedResult(task.result) } : null,
      ...(task.acceptanceReceipt ? { acceptanceReceipt: { ...publicAcceptanceReceipt(task.acceptanceReceipt) } } : {}),
      ...(delegatedReview ? { delegatedReview } : {}),
      evidenceHistory: (Array.isArray(task.submissions) ? task.submissions : [])
        .map((sub, index) => ({
          submissionVersion: Number(sub && sub.submissionVersion) || (index + 1),
          submittedAt: (sub && sub.submittedAt) || null,
          submittedByLabel: (sub && sub.submittedByLabel) || null,
          tests: (sub && sub.tests) || '',
          keyPoints: (sub && sub.keyPoints) || '',
          consensusBinding: sub?.consensusBinding?.required === true ? { ...sub.consensusBinding } : null,
          ...(sub?.delegatedReviewReceipt ? { delegatedReviewReceipt: clone(publicDelegatedResult(sub).delegatedReviewReceipt) } : {}),
          lateEvidence: Array.isArray(sub && sub.lateEvidence) ? sub.lateEvidence.map((x) => ({ ...x })) : [],
        }))
        .slice(-20),
      memoryRefs: { cited: [...(task.memoryRefs?.cited || [])], produced: [...(task.memoryRefs?.produced || [])] },
      checklist: Array.isArray(task.checklist) ? task.checklist.map((i) => ({ ...i })) : [],
      acceptanceSteps: Array.isArray(task.acceptanceSteps) ? task.acceptanceSteps.map((s) => ({ ...s })) : [],
      acceptanceNote: task.acceptanceNote || '',
      sourceSessionId: task.sourceSessionId || null,
      sourceLabel: task.sourceLabel || null,
      sourceTurn: task.sourceTurn || null,
      sourceSessionTitle: task.sourceSessionTitle || null,
      collaborators: Array.isArray(task.collaborators) ? task.collaborators.map((x) => ({ ...x })) : [],
      collaborationInvites: Array.isArray(task.collaborationInvites) ? task.collaborationInvites.map((x) => ({ ...x })) : [],
      collaborationWatches: Array.isArray(task.collaborationWatches) ? task.collaborationWatches.map((x) => ({ ...x })) : [],
      collaborationSignals: Array.isArray(task.collaborationSignals) ? task.collaborationSignals.map((x) => ({ ...x })) : [],
      collaborationWaits: Array.isArray(task.collaborationWaits) ? task.collaborationWaits.map((x) => ({ ...x })) : [],
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      submittedAt: task.submittedAt || null,
      completedAt: task.completedAt || null,
      cancelledAt: task.cancelledAt || null,
      archivedAt: task.archivedAt || null,
      archivedWithRequirementId: task.archivedWithRequirementId || null,
    };
  }

  requirementTaskOrder(state, req) {
    const tasks = state.tasks
      .map((task, index) => ({ task, index }))
      .filter(({ task }) => task.requirementId === req.id && !task.archivedAt);
    const rank = new Map((Array.isArray(req.acceptanceOrder) ? req.acceptanceOrder : []).map((id, i) => [String(id), i]));
    return tasks
      .sort((a, b) => {
        const ra = rank.has(a.task.id) ? rank.get(a.task.id) : Number.MAX_SAFE_INTEGER;
        const rb = rank.has(b.task.id) ? rank.get(b.task.id) : Number.MAX_SAFE_INTEGER;
        return ra - rb || a.index - b.index;
      })
      .map(({ task }) => task);
  }

  compactRequirement(state, req) {
    const tasks = state.tasks.filter((t) => t.requirementId === req.id);
    const coordinatorSessionId = this.requirementCoordinatorId(req);
    const coordinatorRecord = coordinatorSessionId
      ? (state.sessionRecords || []).find((record) => record.id === coordinatorSessionId)
      : null;
    return {
      id: req.id,
      title: req.title,
      description: req.description,
      acceptance: req.acceptance,
      acceptanceGuide: req.acceptanceGuide || '',
      acceptanceOrder: this.requirementTaskOrder(state, req).map((t) => t.id),
      status: req.status,
      statusName: REQUIREMENT_STATUS_LABELS[req.status] || req.status,
      priority: req.priority,
      moduleId: req.moduleId || null,
      moduleName: this.moduleName(state, req.moduleId),
      targetDate: req.targetDate || null,
      sourceSessionId: req.sourceSessionId || null,
      sourceLabel: req.sourceLabel || null,
      sourceTurn: req.sourceTurn || null,
      coordinatorSessionId,
      coordinatorLabel: req.coordinatorLabel
        || (coordinatorSessionId === req.sourceSessionId ? req.sourceLabel : coordinatorRecord?.title)
        || (coordinatorSessionId ? `会话 ${shortId(coordinatorSessionId)}` : null),
      coordinatorAssignedAt: req.coordinatorAssignedAt || req.createdAt || null,
      coordinatorAssignedBy: req.coordinatorAssignedBy || null,
      taskCount: tasks.length,
      counts: {
        unclaimed: tasks.filter((t) => t.status === 'unclaimed' && !t.archivedAt).length,
        assigned: tasks.filter((t) => t.status === 'assigned' && !t.archivedAt).length,
        in_progress: tasks.filter((t) => t.status === 'in_progress' && !t.archivedAt).length,
        blocked: tasks.filter((t) => t.status === 'blocked' && !t.archivedAt).length,
        review: tasks.filter((t) => t.status === 'review' && !t.archivedAt).length,
        done: tasks.filter((t) => t.status === 'done').length,
        cancelled: tasks.filter((t) => t.status === 'cancelled').length,
        failed: tasks.filter((t) => t.status === 'failed').length,
      },
      modules: [...new Set(tasks.map((t) => t.moduleId).filter(Boolean))],
      createdAt: req.createdAt,
      updatedAt: req.updatedAt,
      confirmedAt: req.confirmedAt || null,
      startedAt: req.startedAt || null,
      completedAt: req.completedAt || null,
      cancelledAt: req.cancelledAt || null,
      archivedAt: req.archivedAt || null,
    };
  }

  compactProjectMemory(mem) {
    return {
      id: mem.id,
      kind: mem.kind,
      kindName: MEMORY_KINDS[mem.kind] || mem.kind,
      title: mem.title,
      content: mem.content,
      status: mem.status,
      statusName: MEMORY_STATUS_LABELS[mem.status] || mem.status,
      scope: mem.scope,
      moduleId: mem.moduleId || null,
      sourceTaskId: mem.sourceTaskId || null,
      sourceRequirementId: mem.sourceRequirementId || null,
      sourceSessionId: mem.sourceSessionId || null,
      sourceTurn: mem.sourceTurn || null,
      sourceSessionMemoryId: mem.sourceSessionMemoryId || null,
      tags: mem.tags || [],
      supersedes: mem.supersedes || null,
      supersededBy: mem.supersededBy || null,
      needsReview: Boolean(mem.needsReview),
      reviewReason: mem.reviewReason || null,
      createdAt: mem.createdAt,
      updatedAt: mem.updatedAt,
      confirmedAt: mem.confirmedAt || null,
      archivedAt: mem.archivedAt || null,
    };
  }

  compactTaskMemory(tm) {
    return {
      id: tm.id,
      taskId: tm.taskId,
      title: tm.title,
      content: tm.content,
      details: tm.details || null,
      createdAt: tm.createdAt,
      updatedAt: tm.updatedAt,
      finalizedAt: tm.finalizedAt || null,
    };
  }

  eventView(ev) {
    return {
      ...ev,
      typeName: ev.type === 'requirement' ? '需求' : ev.type === 'task' ? '任务' : ev.type === 'memory' ? '记忆' : ev.type === 'cleanup' ? '清理' : ev.type === 'session' ? '会话' : ev.type,
    };
  }

  canViewProjectMemory(memory, sessionId) {
    if (!memory) return false;
    if (!sessionId) return true; // user view
    if (memory.status === 'active' || memory.confirmedAt) return true;
    // Unconfirmed candidates derived from a session's private memory stay with
    // that session (and the user) until the user confirms them. Candidate
    // status alone is not a visibility boundary.
    return !memory.sourceSessionId || memory.sourceSessionId === sessionId;
  }

  projectMemoryForViewer(memory, sessionId) {
    if (this.canViewProjectMemory(memory, sessionId)) return this.compactProjectMemory(memory);
    return {
      id: memory.id,
      kind: memory.kind,
      title: '未生效候选（仅来源会话与用户可见）',
      content: '',
      status: memory.status,
      scope: memory.scope,
      moduleId: memory.moduleId || null,
      sourceTaskId: memory.sourceTaskId || null,
      sourceRequirementId: memory.sourceRequirementId || null,
      restricted: true,
    };
  }

  filterEvents(state, filters = {}) {
    let items = [...state.events];
    if (filters.sessionId) {
      const restricted = this.restrictedTaskIds(state, filters.sessionId);
      if (restricted.size > 0) items = items.filter((event) => !event.taskId || !restricted.has(event.taskId));
      items = items.map((event) => this.redactEventForSession(state, event, filters.sessionId));
    }
    if (filters.level && filters.level !== 'all') items = items.filter((e) => e.level === filters.level);
    if (filters.type) items = items.filter((e) => e.type === filters.type);
    if (filters.task_id) items = items.filter((e) => e.taskId === String(filters.task_id).toUpperCase());
    if (filters.requirement_id) items = items.filter((e) => e.requirementId === String(filters.requirement_id).toUpperCase());
    if (filters.memory_id) items = items.filter((e) => e.memoryId === String(filters.memory_id).toUpperCase());
    if (filters.module_id) items = items.filter((e) => e.moduleId === filters.module_id);
    items.sort((a, b) => String(b.at).localeCompare(String(a.at)) || String(b.id).localeCompare(String(a.id)));
    const limit = Math.min(Math.max(parseIntArg(filters.limit, 100), 1), 500);
    return items.slice(0, limit).map((e) => this.eventView(e));
  }

  canViewTaskNoteContent(task, note, sessionId) {
    if (!note || !sessionId) return false;
    if (task && task.executor?.sessionId === sessionId) return true;
    if (note.authorSessionId === sessionId) return true;
    const isCollaborator = !!(task && (task.collaborators || []).some((item) => item.sessionId === sessionId));
    if (!isCollaborator) return false;
    return ['visible', 'confirmed'].includes(taskNoteVisibility(note));
  }

  redactTaskNoteEvent(state, event, sessionId) {
    if (!event || !event.taskId || !['note-added', 'note-confirmed', 'note-hidden'].includes(event.action)) return event;
    let noteId = event.noteId || '';
    if (!noteId) {
      const match = /(TN-\d+)/.exec(String(event.title || '')) || /(TN-\d+)/.exec(String(event.description || ''));
      if (match) noteId = match[1];
    }
    if (!noteId) return event;
    const note = (state.taskNotes || []).find((item) => item.id === noteId) || null;
    const task = (state.tasks || []).find((item) => item.id === event.taskId) || null;
    if (this.canViewTaskNoteContent(task, note, sessionId)) return event;
    const visibility = note ? taskNoteVisibility(note) : 'unknown';
    const label = { visible: '可见', confirmed: '已确认', pending: '待确认', hidden: '不共享', unknown: '未知' }[visibility] || visibility;
    return { ...event, noteId, description: `共享笔记状态：${label}；正文对当前会话不可见。` };
  }

  redactEventForSession(state, event, sessionId) {
    const noteRedacted = this.redactTaskNoteEvent(state, event, sessionId);
    if (noteRedacted !== event) return noteRedacted;
    if (!event) return event;
    if (event.type === 'memory' && event.memoryId) {
      const memory = (state.memories || []).find((m) => m.id === event.memoryId) || null;
      if (memory && !this.canViewProjectMemory(memory, sessionId)) {
        return {
          ...event,
          title: `记忆 ${memory.id} 尚未生效（内容仅来源会话与用户可见）`,
          description: '该候选尚未获确认生效；标题与正文仅来源会话和用户可见，不因待确认状态转为工作区公开内容。',
          memoryId: undefined,
        };
      }
      return event;
    }
    if (event.type === 'session' && event.sessionId && event.sessionId !== sessionId) {
      if (['memory-added', 'summary'].includes(event.action)) {
        return {
          ...event,
          title: `会话 ${shortId(event.sessionId)} 的私有记忆已更新`,
          description: '会话私有记忆的标题与正文仅所属会话和用户可见。',
        };
      }
      if (event.action === 'shared') {
        let note = event.noteId ? (state.taskNotes || []).find((n) => n.id === event.noteId) : null;
        if (!note && event.taskId) {
          const match = /(SM-\d+)/.exec(String(event.title || ''));
          if (match) note = (state.taskNotes || []).find((n) => n.taskId === event.taskId && n.fromSessionMemoryId === match[1]) || null;
        }
        if (note) {
          const task = (state.tasks || []).find((t) => t.id === event.taskId) || null;
          if (this.canViewTaskNoteContent(task, note, sessionId)) return event;
          const visibility = taskNoteVisibility(note);
          const label = { visible: '可见', confirmed: '已确认', pending: '待确认', hidden: '不共享', unknown: '未知' }[visibility] || visibility;
          return {
            ...event,
            noteId: note.id,
            title: `${event.taskId || note.taskId} 共享笔记状态更新`,
            description: `共享笔记状态：${label}；正文对当前会话不可见。`,
          };
        }
        return {
          ...event,
          title: `${event.taskId || '任务'} 共享笔记状态更新`,
          description: '共享笔记正文对当前会话不可见。',
        };
      }
    }
    return event;
  }

  taskContentRestricted(task, sessionId) {
    if (!task || !sessionId) return false;
    if (task.executor?.sessionId === sessionId) return false;
    if ((task.collaborators || []).some((item) => item.sessionId === sessionId)) return false;
    return (task.collaborationInvites || []).some((item) => item.sessionId === sessionId)
      || (task.collaborationWatches || []).some((item) => item.sessionId === sessionId);
  }

  restrictedTaskIds(state, sessionId) {
    const out = new Set();
    if (!state || !sessionId) return out;
    for (const task of state.tasks || []) {
      if (this.taskContentRestricted(task, sessionId)) out.add(task.id);
    }
    return out;
  }

  publicTaskSummary(state, task) {
    const full = this.compactTask(state, task);
    return {
      id: full.id,
      title: full.title,
      description: full.description,
      type: full.type,
      typeName: full.typeName,
      status: full.status,
      statusName: full.statusName,
      priority: full.priority,
      size: full.size,
      requirementId: full.requirementId,
      requirementTitle: full.requirementTitle,
      createdAt: full.createdAt || task.createdAt,
      updatedAt: full.updatedAt || task.updatedAt,
      restricted: true,
    };
  }

  async board(agent, args = {}) {
    const ws = await this.resolveWorkspaceForAgent(agent);
    return this.boardForWorkspace(ws, args, { sessionId: agent?.id || null });
  }

  async boardForWorkspace(ws, args = {}, viewer = {}) {
    this.requireManagedWorkspace(ws.id);
    const state = await this.prepareStateForRead(ws);
    const view = str(args.view) || 'summary';
    const id = str(args.id);
    const sessionId = viewer.sessionId || '';
    const restrictedTaskIds = this.restrictedTaskIds(state, sessionId);
    const taskForViewer = (task) => (restrictedTaskIds.has(task.id) ? this.publicTaskSummary(state, task) : this.compactTask(state, task));
    if (view === 'task') {
      const task = this.requireTask(state, id);
      if (this.taskContentRestricted(task, sessionId)) {
        return {
          workspace: this.workspaceInfo(ws),
          task: this.publicTaskSummary(state, task),
          requirement: null,
          citedMemories: [],
          producedMemories: [],
          events: [],
          restricted: true,
          message: '待回复协同邀请会话只能查看任务标题与目标摘要；接受邀请后才可查看共享内容。',
        };
      }
      const req = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
      return {
        workspace: this.workspaceInfo(ws),
        task: { ...this.compactTask(state, task), nodes: clone(task.nodes), result: task.result ? clone(publicDelegatedResult(task.result)) : null },
        requirement: req ? this.compactRequirement(state, req) : null,
        citedMemories: (task.memoryRefs?.cited || []).map((mid) => {
          const m = state.memories.find((x) => x.id === mid);
          return m ? { ...this.projectMemoryForViewer(m, sessionId), content: this.canViewProjectMemory(m, sessionId) ? truncate(m.content, 900) : '' } : { id: mid };
        }),
        producedMemories: (task.memoryRefs?.produced || []).map((mid) => {
          const m = state.memories.find((x) => x.id === mid);
          return m ? { ...this.projectMemoryForViewer(m, sessionId), content: this.canViewProjectMemory(m, sessionId) ? truncate(m.content, 900) : '' } : { id: mid };
        }),
        events: this.filterEvents({ ...state, events: state.events.filter((e) => e.taskId === task.id) }, { limit: 30, sessionId }),
      };
    }
    if (view === 'requirement') {
      const req = this.requireRequirement(state, id);
      const tasks = state.tasks.filter((t) => t.requirementId === req.id);
      return {
        workspace: this.workspaceInfo(ws),
        requirement: this.compactRequirement(state, req),
        tasks: tasks.map((t) => taskForViewer(t)),
        memories: state.memories
          .filter((m) => (m.sourceRequirementId === req.id || tasks.some((t) => (t.memoryRefs?.cited || []).includes(m.id) || (t.memoryRefs?.produced || []).includes(m.id))))
          .filter((m) => this.canViewProjectMemory(m, sessionId))
          .map((m) => this.compactProjectMemory(m)),
        events: this.filterEvents({ ...state, events: state.events.filter((e) => e.requirementId === req.id) }, { limit: 30, sessionId }),
      };
    }
    if (view === 'memory') {
      const found = this.findMemory(state, id);
      if (found.kind === 'task') {
        const tm = found.memory;
        const task = state.tasks.find((t) => t.id === tm.taskId);
        if (task && this.taskContentRestricted(task, sessionId)) {
          throw new HubError('待回复协同邀请会话在接受前不能查看任务记忆', 'task/memory-forbidden', 403);
        }
        return { workspace: this.workspaceInfo(ws), memory: this.compactTaskMemory(tm), task: task ? this.compactTask(state, task) : null };
      }
      const mem = found.memory;
      if (!this.canViewProjectMemory(mem, sessionId)) {
        throw new HubError('尚未生效的候选记忆仅来源会话与用户可见', 'memory/candidate-forbidden', 403);
      }
      const tasks = state.tasks.filter((t) => (t.memoryRefs?.cited || []).includes(mem.id) || (t.memoryRefs?.produced || []).includes(mem.id) || t.id === mem.sourceTaskId);
      const reqIds = [...new Set(tasks.map((t) => t.requirementId).filter(Boolean))];
      const sourceTask = tasks.find((task) => task.id === mem.sourceTaskId);
      return {
        workspace: this.workspaceInfo(ws),
        memory: this.compactProjectMemory(mem),
        sourceTask: sourceTask ? taskForViewer(sourceTask) : null,
        citedByTasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, requirementId: t.requirementId || null })),
        relatedRequirements: state.requirements.filter((r) => reqIds.includes(r.id)).map((r) => ({ id: r.id, title: r.title, status: r.status })),
        supersedes: mem.supersedes ? this.compactProjectMemory(this.findProjectMemory(state, mem.supersedes)) : null,
        supersededBy: mem.supersededBy ? this.compactProjectMemory(this.findProjectMemory(state, mem.supersededBy)) : null,
      };
    }
    if (view === 'events') {
      return { workspace: this.workspaceInfo(ws), events: this.filterEvents(state, { ...args, sessionId }) };
    }
    if (view === 'modules') {
      return { workspace: this.workspaceInfo(ws), modules: clone(state.modules) };
    }
    const tasks = state.tasks.filter((t) => this.taskMatchesFilters(t, args));
    const open = tasks.filter((t) => TASK_ACTIVE_STATUSES.includes(t.status));
    const inboxAll = this.buildInbox(state);
    let inbox = inboxAll;
    if (sessionId) {
      const visibleItems = inboxAll.items.filter((item) => {
        if (item.taskId && restrictedTaskIds.has(item.taskId)) return false;
        if (item.kind === 'candidate') {
          const memory = state.memories.find((m) => m.id === item.memoryId);
          return this.canViewProjectMemory(memory, sessionId);
        }
        if (item.kind === 'note-review') {
          const task = state.tasks.find((t) => t.id === item.taskId);
          if (!task) return false;
          if (task.executor?.sessionId === sessionId) return true;
          return (state.taskNotes || []).some((n) => n.taskId === task.id && taskNoteVisibility(n) === 'pending' && n.authorSessionId === sessionId);
        }
        if (item.kind === 'invite') {
          return Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId);
        }
        return true;
      });
      const messages = inboxAll.messages.filter((message) => !message.taskId || !restrictedTaskIds.has(message.taskId));
      const dismissedMessages = (inboxAll.dismissedMessages || []).filter((message) => !message.taskId || !restrictedTaskIds.has(message.taskId));
      const unreadMessageCount = messages.filter((message) => !message.readAt).length;
      inbox = {
        ...inboxAll,
        items: visibleItems,
        count: visibleItems.length,
        pendingCount: visibleItems.length,
        messages,
        dismissedMessages,
        messageCount: messages.length,
        dismissedCount: dismissedMessages.length,
        unreadMessageCount,
        attentionCount: visibleItems.length + unreadMessageCount,
      };
    }
    const summary = {
      workspace: this.workspaceInfo(ws),
      settings: await store.loadSettings(),
      modules: clone(state.modules),
      counts: {
        requirements: state.requirements.filter((r) => !r.archivedAt).length,
        tasks: tasks.length,
        openTasks: open.length,
        unclaimed: tasks.filter((t) => t.status === 'unclaimed').length,
        assigned: tasks.filter((t) => t.status === 'assigned').length,
        in_progress: tasks.filter((t) => t.status === 'in_progress').length,
        blocked: tasks.filter((t) => t.status === 'blocked').length,
        review: tasks.filter((t) => t.status === 'review').length,
        done: tasks.filter((t) => t.status === 'done').length,
        candidates: state.memories.filter((m) => m.status === 'candidate').length,
        activeMemories: state.memories.filter((m) => m.status === 'active').length,
      },
      inbox,
      requirements: state.requirements.filter((r) => !r.archivedAt).map((r) => this.compactRequirement(state, r)),
      tasks: tasks.map((t) => taskForViewer(t)),
      memories: state.memories
        .filter((m) => (m.status === 'active' || m.status === 'candidate') && this.canViewProjectMemory(m, sessionId))
        .map((m) => this.compactProjectMemory(m)),
      recentEvents: this.filterEvents(state, { level: 'key', limit: 12, sessionId }),
    };
    return summary;
  }

  taskMatchesFilters(task, filters = {}) {
    if (filters.status && filters.status !== 'all' && task.status !== filters.status) return false;
    if (filters.type && filters.type !== 'all' && task.type !== filters.type) return false;
    if (filters.module_id && filters.module_id !== 'all' && task.moduleId !== filters.module_id) return false;
    if (filters.requirement_id && filters.requirement_id !== 'all' && task.requirementId !== filters.requirement_id) return false;
    if (filters.archived === false && task.archivedAt) return false;
    if (!filters.include_archived && task.archivedAt) return false;
    return true;
  }

  async searchHistory(workspaceId, query, options = {}) {
    const ws = workspaceId ? this.findWorkspace(workspaceId) : null;
    if (!ws) throw new HubError('缺少工作区', 'workspace/missing', 400);
    this.requireManagedWorkspace(ws.id);
    const text = str(query);
    if (!text) return { ok: true, items: [], hasMore: false, complete: true, available: true };
    const search = this.ctx.get?.('sessionSearch');
    if (!search?.search) return { ok: true, items: [], hasMore: false, complete: true, available: false };
    const info = this.workspaceInfo(ws);
    const limit = Math.min(Math.max(parseIntArg(options.limit, 20), 1), 50);
    const viewerSessionId = str(options.sessionId);
    const state = await store.loadState(ws.id);
    const searchFields = ['title', 'prompt', 'response', 'thinking', 'tool-call', 'tool-result'];
    const fields = Array.isArray(options.fields) ? options.fields.filter((f) => searchFields.includes(f)) : [];
    const range = {};
    if (Number.isFinite(Number(options.from))) range.from = Number(options.from);
    if (Number.isFinite(Number(options.to))) range.to = Number(options.to);
    if (range.from === undefined && range.to === undefined) {
      const spans = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000, '30d': 30 * 24 * 60 * 60 * 1000 };
      const span = spans[str(options.time_range)];
      if (span) range.from = Date.now() - span;
    }
    const archivedIds = [...new Set(ws.archivedSessionIds || [])];
    const includeArchived = options.include_archived !== false && options.include_archived !== 'false';
    const reqById = new Map(state.requirements.map((r) => [r.id, r]));
    let includeSessionIds;
    const moduleId = str(options.module_id);
    if (moduleId && moduleId !== 'all') {
      const ids = new Set();
      for (const t of state.tasks) {
        const req = t.requirementId ? reqById.get(t.requirementId) : null;
        if (t.moduleId !== moduleId && (!req || req.moduleId !== moduleId)) continue;
        if (t.executor?.sessionId) ids.add(t.executor.sessionId);
        if (t.sourceSessionId) ids.add(t.sourceSessionId);
      }
      for (const r of state.requirements) {
        if (r.moduleId === moduleId && r.sourceSessionId) ids.add(r.sourceSessionId);
      }
      for (const m of state.memories) {
        if (m.moduleId === moduleId && m.sourceSessionId) ids.add(m.sourceSessionId);
      }
      includeSessionIds = [...ids];
      if (includeSessionIds.length === 0) {
        return { ok: true, available: true, complete: true, hasMore: false, items: [], filters: { module_id: moduleId } };
      }
    }
    try {
      const request = {
        query: text,
        scope: { kind: 'workspace', paths: [info.path] },
        limit,
        ...(fields.length > 0 ? { fields } : {}),
        ...(includeSessionIds ? { includeSessionIds } : {}),
        ...(!includeArchived && archivedIds.length > 0 ? { excludeSessionIds: archivedIds } : {}),
        ...(Object.keys(range).length > 0 ? { eventTime: range } : {}),
      };
      const result = await search.search(
        request,
        { preferContentExcerpt: true },
      );
      const titles = new Map();
      try {
        const sq = this.ctx.get?.('sessionQuery');
        const ids = [...new Set(result.items.map((i) => i.sessionId))];
        if (sq?.readTitleSnapshots && ids.length > 0) {
          const rows = await sq.readTitleSnapshots(ids);
          for (const row of rows) {
            if (row?.status === 'fulfilled' && row.value?.title?.title) titles.set(row.sessionId, row.value.title.title);
          }
        }
      } catch {
        /* best effort */
      }
      const relationsFor = (sessionId) => {
        const relTasks = state.tasks.filter((t) =>
          (t.executor?.sessionId === sessionId || t.sourceSessionId === sessionId)
          && !this.taskContentRestricted(t, viewerSessionId));
        const relReqs = state.requirements.filter((r) => r.sourceSessionId === sessionId);
        const memoryMap = new Map();
        for (const m of state.memories) {
          if (m.sourceSessionId === sessionId && this.canViewProjectMemory(m, viewerSessionId)) {
            memoryMap.set(m.id, { id: m.id, title: m.title, kind: m.kind, status: m.status, role: 'source', moduleId: m.moduleId || null });
          }
        }
        for (const t of relTasks) {
          for (const id of t.memoryRefs?.cited || []) {
            const m = state.memories.find((x) => x.id === id);
            if (m && !memoryMap.has(m.id) && this.canViewProjectMemory(m, viewerSessionId)) memoryMap.set(m.id, { id: m.id, title: m.title, kind: m.kind, status: m.status, role: 'cited', moduleId: m.moduleId || null });
          }
          for (const id of t.memoryRefs?.produced || []) {
            const m = state.memories.find((x) => x.id === id);
            if (m && !memoryMap.has(m.id) && this.canViewProjectMemory(m, viewerSessionId)) memoryMap.set(m.id, { id: m.id, title: m.title, kind: m.kind, status: m.status, role: 'produced', moduleId: m.moduleId || null });
          }
          for (const tm of state.taskMemories) {
            if (tm.taskId === t.id) {
              memoryMap.set(tm.id, { id: tm.id, title: `任务记忆 · ${t.id}`, kind: 'summary', status: 'final', role: 'task', moduleId: t.moduleId || null });
            }
          }
        }
        const moduleIds = new Set();
        for (const t of relTasks) if (t.moduleId) moduleIds.add(t.moduleId);
        for (const r of relReqs) if (r.moduleId) moduleIds.add(r.moduleId);
        for (const m of memoryMap.values()) if (m.moduleId) moduleIds.add(m.moduleId);
        const modules = [...moduleIds]
          .map((id) => state.modules.find((m) => m.id === id))
          .filter(Boolean)
          .map((m) => ({ id: m.id, name: m.name }));
        const memories = [...memoryMap.values()].slice(0, 8).map((m) => ({
          id: m.id, title: m.title, kind: m.kind, status: m.status, role: m.role,
        }));
        return {
          tasks: relTasks.slice(0, 8).map((t) => ({ id: t.id, title: t.title, status: t.status, type: t.type, requirementId: t.requirementId || null })),
          requirements: relReqs.slice(0, 6).map((r) => ({ id: r.id, title: r.title, status: r.status })),
          modules,
          memories,
        };
      };
      return {
        ok: true,
        available: true,
        complete: result.complete,
        hasMore: result.hasMore,
        items: result.items.map((i) => {
          const rawMatch = i.match || {};
          const highl = Array.isArray(rawMatch.highlights) ? rawMatch.highlights : [];
          // DSH's session-search index includes tool-call arguments (including
          // Hub note content), but it has no knowledge of note/private-memory
          // permissions. For an Agent viewer we can only confirm authorization
          // for its own session; cross-session raw snippets and event-location
          // coordinates are withheld. The user view keeps full results.
          const crossSessionHidden = Boolean(viewerSessionId) && i.sessionId !== viewerSessionId;
          return {
            sessionId: i.sessionId,
            title: titles.get(i.sessionId) || i.title || `会话 ${shortId(i.sessionId)}`,
            cwd: i.cwd || '',
            createdAt: i.createdAt || null,
            parentSessionId: i.parentSession || null,
            archived: archivedIds.includes(i.sessionId),
            relations: relationsFor(i.sessionId),
            match: {
              field: crossSessionHidden ? 'redacted' : rawMatch.field,
              snippet: crossSessionHidden ? '[跨会话原文已按权限隐藏；请在对应会话中查看]' : rawMatch.snippet,
              highlights: crossSessionHidden ? [] : highl,
              time: crossSessionHidden ? null : rawMatch.time,
              seq: crossSessionHidden ? null : (rawMatch.seq ?? null),
            },
          };
        }),
      };
    } catch (error) {
      this.warn(`session search failed: ${String(error)}`);
      throw new HubError(`会话检索失败：${error?.message || error}`, 'history/search-failed', 500);
    }
  }
}
