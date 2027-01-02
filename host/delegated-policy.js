import { createHash, randomUUID } from 'node:crypto';
import { HubError, nowIso } from './constants.js';
import { developmentAcceptanceView, developmentCoverageOf, developmentPrimaryForMember, developmentReadiness, hasDevelopmentScope, isDevelopmentReviewType, normalizeDevelopmentScopes } from './delegated-development.js';
import { buildWorkspaceReviewPolicy, isWorkspaceReviewPolicy, validWorkspaceReviewPolicy, workspaceReviewPolicyView, workspaceReviewSubject } from './review-workspace-policy.js';

const ownerContexts = new WeakSet();
const POLICY_ID = 'delegated-review';
export const DEVELOPMENT_POLICY_ID = 'delegated-review-development';
const TYPES = new Set(['docs', 'research']);
const EVIDENCE = new Set(['summary', 'tests']);
const ACTIVE_SCOPE = new Set(['confirmed', 'active']);
const TERMINAL = new Set(['done', 'cancelled', 'failed']);
const MUTATIONS = new Set(['task.update', 'task.set_acceptance', 'task.attach', 'task.archive',
  'task.archive_many', 'task.reopen', 'task.retry', 'task.claim', 'task.assign', 'task.enqueue', 'task.dispatch_session',
  'task.dispatch_subagent', 'requirement.update', 'requirement.set_coordinator', 'requirement.hold', 'requirement.archive']);

const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
const text = (value) => typeof value === 'string' ? value.trim() : '';
const fingerprint = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const requirementScope = (req) => fingerprint([req.id, req.title, req.description, req.acceptance, req.moduleId || null]);
const requirementView = (req) => JSON.stringify([req.title, req.description, req.acceptance, req.moduleId, req.status]);
const scopeToken = (workspaceId, id, scope) => fingerprint([workspaceId, id, scope]);
const taskScope = (task) => fingerprint([task.requirementId, task.moduleId, task.type, task.title, task.description, task.acceptance, task.acceptanceNote]);
const REASONS = new Map([
  ['policy-inactive', '此任务创建时的委托规则已停用或换版。'],
  ['not-in-scope', '任务不在用户圈定的低风险范围内，或原范围已改变。'],
  ['manual-steps', '此任务有人工验收步骤。'],
  ['manual-required', '任务需要人工验收。'],
  ['unknown-risk', '没有可核对的内联文档或调研交付范围。'],
  ['shared-resources', '任务含工作树、并入关系或共享清理资源。'],
  ['scope-changed', '创建时的任务适用范围已变更。'],
  ['owner-manual', '用户已将此任务转为人工验收。'],
  ['claim-manual', '用户在认领时明确选择人工验收。'],
  ['closed', '任务已结束或归档。'],
  ['reopened', '已结束的任务重开后只走人工验收。'],
]);

function ownerRequired() {
  return new HubError('只有经过认证的宿主所有者可以操作委托规则。', 'delegated-review/owner-required', 403);
}

// Only the authenticated transport creates this in-process capability.
export function delegatedOwnerContext(peer) {
  if (peer?.principal?.kind !== 'owner') throw ownerRequired();
  const context = Object.freeze({});
  ownerContexts.add(context);
  return context;
}

export function requireDelegatedOwner(context, agent) {
  if (agent || !isDelegatedOwner(context)) throw ownerRequired();
}

export const isDelegatedOwner = (context) => ownerContexts.has(context);

// rc.2 ordinary sessions have no origin. Do not infer identity from cwd or a Hub record.
export function trustedOrdinarySession(service, ws, id, registryHeaders = null) {
  if (!id) return null;
  try {
    const registry = service.ctx.workspaceRegistry;
    if (registry?.resolveBySession(id)?.id !== ws.id || !Array.isArray(registry.archivedSessionIds)
      || registry.archivedSessionIds.includes(id)) return null;
    const headers = registryHeaders ?? ws.getSessionHeaders();
    const matches = Array.isArray(headers) ? headers.filter((row) => row?.id === id) : [];
    if (matches.length !== 1) return null;
    const header = matches[0];
    if (header.isSeeded !== false || header.parentSession != null || header.origin !== undefined
      || (header.delegationDepth !== undefined && header.delegationDepth !== 0)) return null;
    return header;
  } catch {
    return null;
  }
}

export function delegatedReviewerOptions(service, ws) {
  try {
    const headers = ws.getSessionHeaders();
    return Array.isArray(headers) ? [...new Set(headers.map((row) => row?.id).filter((id) =>
      typeof id === 'string' && trustedOrdinarySession(service, ws, id, headers)))].sort() : [];
  } catch {
    return [];
  }
}

export function delegatedRequirementScopes(state) {
  return state.requirements.filter((req) => !req.archivedAt && ACTIVE_SCOPE.has(req.status)).map((req) => {
    const scope = requirementView(req);
    return { id: req.id, scope, token: scopeToken(state.workspaceId, req.id, scope) };
  });
}

function ruleOf(state, id) {
  const row = state.delegatedReviewPolicies?.find((entry) => entry?.id === id);
  if (!row || !positiveInteger(row.version) || typeof row.generation !== 'string' || !row.generation) return null;
  if (typeof row.enabled !== 'boolean' || !Array.isArray(row.scopes) || !Array.isArray(row.types)
    || !Array.isArray(row.hardRules) || !Array.isArray(row.reviewerSessionIds)) return null;
  if (row.enabled && (!(row.scopes.length || (id === DEVELOPMENT_POLICY_ID && isWorkspaceReviewPolicy(row)))
    || !row.types.length || !row.hardRules.length)) return null;
  return row;
}

export function delegatedPolicyOf(state) {
  return ruleOf(state, POLICY_ID);
}

export function developmentPolicyOf(state) {
  const row = ruleOf(state, DEVELOPMENT_POLICY_ID);
  if (!row || !Array.isArray(row.developmentScopes) || !row.types.every(isDevelopmentReviewType)) return null;
  if (isWorkspaceReviewPolicy(row)) return validWorkspaceReviewPolicy(row, state.workspaceId) ? row : null;
  try {
    const scopes = normalizeDevelopmentScopes(row.developmentScopes, row.scopes.map(({ id }) => id));
    if (row.enabled && (!scopes.length || scopes.length !== row.scopes.length)) return null;
  } catch { return null; }
  return row;
}

function publicRule(row) {
  return row ? structuredClone({ version: row.version, enabled: row.enabled === true,
    requirementIds: (row.scopes || []).map((scope) => scope.id), types: row.types || [],
    reviewerSessionIds: row.reviewerSessionIds || [], hardRules: row.hardRules || [], updatedAt: row.updatedAt || null,
  }) : { version: 0, enabled: false, requirementIds: [], types: [], reviewerSessionIds: [], hardRules: [], updatedAt: null };
}

export function publicDelegatedPolicy(state) {
  return publicRule(delegatedPolicyOf(state));
}

export function publicDevelopmentPolicy(state) {
  const row = developmentPolicyOf(state);
  return { ...publicRule(row), developmentScopes: structuredClone(row?.developmentScopes || []) };
}

function requireList(value, maxLength, allowEmpty = false) {
  if (!Array.isArray(value) || (!allowEmpty && !value.length) || value.length > maxLength
    || value.some((x) => typeof x !== 'string' || !x || x.length > 160 || x.trim() !== x) || new Set(value).size !== value.length) {
    throw new HubError('规则范围或评审池列表无效。', 'delegated-review/invalid-policy', 400);
  }
  return [...value];
}

function hardRulesOf(items) {
  if (!Array.isArray(items) || !items.length || items.length > 12) {
    throw new HubError('规则至少需要一个可核对的必过项，最多十二项。', 'delegated-review/hard-rules-required', 400);
  }
  return items.map((item, index) => {
    const expect = text(item?.expect);
    if (!expect || expect.length > 500 || !EVIDENCE.has(item?.evidence)) {
      throw new HubError('项目必过项须有可观察预期及本提交的摘要或验证证据引用。', 'delegated-review/invalid-hard-rule', 400);
    }
    return { id: `H${index + 1}`, expect, evidence: item.evidence, required: true };
  });
}

export function setDelegatedPolicy(service, c) {
  return setReviewPolicy(service, c, false);
}

export function setDevelopmentPolicy(service, c) {
  const row = developmentPolicyOf(c.state);
  if (isWorkspaceReviewPolicy(row)) {
    requireDelegatedOwner(c.delegatedOwner, c.agent);
    throw new HubError('当前使用工作区级开发委托，请从新版工作区设置修改。', 'delegated-review/workspace-policy-in-use', 409);
  }
  return setReviewPolicy(service, c, true);
}

export function setWorkspaceDevelopmentPolicy(service, c, discovered) {
  requireDelegatedOwner(c.delegatedOwner, c.agent);
  c.manageDelegated = true;
  const previous = developmentPolicyOf(c.state);
  const { row, unchanged } = buildWorkspaceReviewPolicy({ workspaceId: c.ws.id, policyId: DEVELOPMENT_POLICY_ID,
    previous, input: c.payload, discovered, makeRules: hardRulesOf });
  if (unchanged) {
    c.skipStateSave = true;
    return { policy: workspaceReviewPolicyView(previous), unchanged: true };
  }
  // Keep the prior per-requirement configuration for audit, not as a fallback grant.
  const priorLegacy = previous && !isWorkspaceReviewPolicy(previous) ? [{ ...previous,
    id: 'delegated-review-development-original-configuration', kind: 'inactive-legacy-review-configuration' }] : [];
  const replacementIds = new Set([row.id, ...priorLegacy.map(({ id }) => id)]);
  c.state.delegatedReviewPolicies = [...(c.state.delegatedReviewPolicies || []).filter(({ id }) => !replacementIds.has(id)), ...priorLegacy, row];
  service.log(c.state, c, { type: 'task', action: 'delegated-workspace-policy-changed', level: 'key',
    label: '委托评审 · 工作区规则', title: row.enabled ? `确认工作区开发委托规则第 ${row.version} 版` : '停用工作区开发委托',
    description: row.enabled ? `仅随后新建并命中已确认范围的工作；授权业务范围 ${row.grants.length} 个。` : '未通过的旧委托失效，历史回执不受影响。' });
  return { policy: workspaceReviewPolicyView(row) };
}

function setReviewPolicy(service, c, development) {
  requireDelegatedOwner(c.delegatedOwner, c.agent);
  c.manageDelegated = true;
  const p = c.payload;
  const id = development ? DEVELOPMENT_POLICY_ID : POLICY_ID;
  const previous = development ? developmentPolicyOf(c.state) : delegatedPolicyOf(c.state);
  const project = development ? publicDevelopmentPolicy : publicDelegatedPolicy;
  const version = previous?.version || 0;
  if (p.confirm !== true || typeof p.enabled !== 'boolean') {
    throw new HubError('请明确确认委托规则及其启用状态。', 'delegated-review/confirm-required', 400);
  }
  if (p.expected_version !== version || !positiveInteger(version + 1)) {
    throw new HubError('委托规则版本已变化，请重新查看后再确认。', 'delegated-review/stale-policy', 409);
  }
  const rule = { id, generation: randomUUID(), version: version + 1, enabled: p.enabled,
    scopes: [], types: [], reviewerSessionIds: [], hardRules: [], updatedAt: nowIso() };
  if (development) rule.developmentScopes = [];
  if (p.enabled) {
    const ids = requireList(p.requirement_ids, 16);
    const staleScope = () => new HubError('需求范围已变化或尚未核对。请重新读取并确认试点范围。', 'delegated-review/stale-scope', 409);
    if (!Array.isArray(p.expected_scopes) || p.expected_scopes.length !== ids.length
      || p.expected_scopes.some((row) => typeof row?.id !== 'string' || typeof row?.token !== 'string')) throw staleScope();
    const reviewed = new Map(p.expected_scopes.map((row) => [row.id, row.token]));
    rule.scopes = ids.map((id) => {
      const req = c.state.requirements.find((row) => row.id === id);
      if (!req || req.archivedAt || !ACTIVE_SCOPE.has(req.status)) {
        throw staleScope();
      }
      if (reviewed.get(id) !== scopeToken(c.ws.id, id, requirementView(req))) throw staleScope();
      return { id, fingerprint: requirementScope(req) };
    });
    rule.types = requireList(p.types, development ? 2 : TYPES.size);
    if (rule.types.some((type) => development ? !isDevelopmentReviewType(type) : !TYPES.has(type))) {
      throw new HubError(development ? '开发委托仅适用于范围明确的功能和缺陷修复。'
        : '此规则只支持低风险的内联文档和调研交付。', 'delegated-review/invalid-types', 400);
    }
    if (development) {
      rule.developmentScopes = normalizeDevelopmentScopes(p.development_scopes, ids);
      if (rule.developmentScopes.length !== ids.length) {
        throw new HubError('每个选定需求都需明确仓库和可核对的业务链路范围。', 'delegated-review/development-scope-required', 400);
      }
    }
    rule.reviewerSessionIds = requireList(p.reviewer_session_ids, 24, true);
    if (rule.reviewerSessionIds.some((id) => !trustedOrdinarySession(service, c.ws, id))) {
      throw new HubError('评审池只接受可核验来源的本工作区普通顶层会话。', 'delegated-review/invalid-reviewer', 400);
    }
    rule.hardRules = hardRulesOf(p.hard_rules);
  }
  const signature = (row) => row?.enabled ? JSON.stringify([
    row.scopes.map(({ id, fingerprint }) => [id, fingerprint]).sort(),
    [...row.types].sort(), [...row.reviewerSessionIds].sort(),
    row.hardRules.map(({ expect, evidence }) => [expect, evidence]),
    ...(development ? [row.developmentScopes] : []),
  ]) : null;
  if (signature(previous) === signature(rule)) {
    // A no-op confirmation must not retire the current generation or emit a
    // new audit record. An updated scope snapshot is not a no-op.
    c.skipStateSave = true;
    return { policy: project(c.state), unchanged: true };
  }
  c.state.delegatedReviewPolicies = [...(c.state.delegatedReviewPolicies || []).filter((row) => row.id !== id), rule];
  service.log(c.state, c, {
    type: 'task', action: 'delegated-policy-changed', level: 'key', label: '委托评审 · 规则',
    title: rule.enabled ? `确认${development ? '功能开发' : ''}委托规则第 ${rule.version} 版`
      : `撤销${development ? '功能开发' : ''}委托规则（第 ${rule.version} 版）`,
    description: rule.enabled ? `仅适用于随后创建的合规任务 · ${rule.scopes.map((scope) => scope.id).join('、')}` : '只影响尚未归集的委托流程。',
  });
  return { policy: project(c.state) };
}

function riskReason(state, task, policy) {
  const scope = policy?.scopes?.find((entry) => entry.id === task.requirementId);
  const req = scope && state.requirements.find((row) => row.id === scope.id);
  const development = policy?.id === DEVELOPMENT_POLICY_ID;
  const workspace = development && isWorkspaceReviewPolicy(policy);
  if (workspace) {
    const subject = workspaceReviewSubject(state, task);
    if (!subject || (task.delegatedReview?.workspaceSubject && subject !== task.delegatedReview.workspaceSubject)
      || !isDevelopmentReviewType(task.type)) return 'not-in-scope';
  } else if (!req || req.archivedAt || !ACTIVE_SCOPE.has(req.status) || scope.fingerprint !== requirementScope(req)
    || !(development ? isDevelopmentReviewType(task.type) && hasDevelopmentScope(policy, req.id) : TYPES.has(task.type))) return 'not-in-scope';
  if (!policy.types?.includes(task.type) || task.relatedTo) return 'not-in-scope';
  if (Array.isArray(task.acceptanceSteps) && task.acceptanceSteps.length) return 'manual-steps';
  if (task.acceptanceNote) return 'manual-required';
  if (!text(task.description) || !text(task.acceptance)) return 'unknown-risk';
  const sid = task.executor?.sessionId;
  if (task.worktree || task.attachedToTaskId || task.executor?.createdByHub || task.executor?.kind === 'subagent'
    || state.tasks.some((row) => row.attachedToTaskId === task.id || (sid && row.id !== task.id
      && row.executor?.sessionId === sid && (row.worktree || row.executor.createdByHub)))) return 'shared-resources';
  return null;
}

export function admitDelegatedTask(c, task) {
  // The owner's active scope is the default at ordinary creation, not an
  // executor-supplied grant. Explicit manual choice narrows, never expands it.
  // Never call from edit, move, reopen, resubmit, or automatic session tracking.
  const { state } = c;
  const development = isDevelopmentReviewType(task.type) ? developmentPolicyOf(state) : null;
  const workspace = isWorkspaceReviewPolicy(development);
  const workspaceSubject = workspace && workspaceReviewSubject(state, task);
  const developmentAdmission = development?.enabled === true && development.types.includes(task.type)
    && (workspace ? Boolean(workspaceSubject) : hasDevelopmentScope(development, task.requirementId));
  const policy = developmentAdmission ? development : delegatedPolicyOf(state);
  const workspaceAdmission = developmentAdmission && workspace;
  if (policy?.enabled !== true || (!workspaceAdmission && !policy.scopes.some(({ id }) => id === task.requirementId))) return;
  let reason = riskReason(state, task, policy);
  const declaration = c.payload.delegated_review;
  if (declaration != null && typeof declaration !== 'boolean') {
    throw new HubError('委托评审例外设置无效。', 'delegated-review/invalid-creation-exception', 400);
  }
  if (!reason && declaration === false) {
    requireDelegatedOwner(c.delegatedOwner, c.agent);
    reason = 'owner-manual';
  }
  c.manageDelegated = true;
  const lane = developmentAdmission ? { lane: 'development' } : {};
  task.delegatedReview = reason ? { ...lane, manualReason: reason } : {
    ...lane,
    admissionVersion: policy.version, generation: policy.generation, scope: taskScope(task),
    admittedAt: nowIso(), executorSessionIds: [],
    ...(workspaceAdmission ? { configuration: 'workspace', workspaceSubject } : {}),
  };
  if (!reason && !workspaceAdmission) {
    task.autoDispatch = false;
    task.allowSubagentDelegation = false;
  }
}

export function delegatedPolicyForTask(state, task) {
  return task?.delegatedReview?.lane === 'development' ? developmentPolicyOf(state) : delegatedPolicyOf(state);
}

export function delegatedAdmissionReason(state, task) {
  const record = task.delegatedReview;
  if (!record) return 'manual-required';
  if (record.manualReason) return record.manualReason;
  const current = delegatedPolicyForTask(state, task);
  if (!positiveInteger(record.admissionVersion) || current?.enabled !== true
    || current.version !== record.admissionVersion || current.generation !== record.generation) return 'policy-inactive';
  if (task.archivedAt || TERMINAL.has(task.status)) return 'closed';
  return riskReason(state, task, current) || (taskScope(task) !== record.scope ? 'scope-changed' : null);
}

export function collectedDelegatedReceipt(task) {
  const receipt = task?.result?.delegatedReviewReceipt;
  return task?.status === 'done' && receipt?.source === 'delegated' && positiveInteger(receipt.submissionVersion)
    && receipt.submissionVersion === task.result.submissionVersion ? receipt : null;
}

/** Public projections never show the private notes or locators behind a code review. */
export function publicDelegatedResult(result) {
  if (result?.acceptanceReceipt?.development) result = { ...result, acceptanceReceipt: publicAcceptanceReceipt(result.acceptanceReceipt) };
  const receipt = result?.delegatedReviewReceipt;
  if (!receipt?.observedRefs?.code) return result;
  const { source, submissionVersion, policyVersion, criteriaVersion, reviewerSessionId, reviewerLabel, at } = receipt;
  const { fingerprint: codeFingerprint, scopeVersion, members, groupFingerprint } = receipt.observedRefs.code;
  return { ...result, delegatedReviewReceipt: { source, submissionVersion, policyVersion, criteriaVersion, reviewerSessionId,
    reviewerLabel, at, checks: (Array.isArray(receipt.checks) ? receipt.checks : []).map(({ id, evidence }) => ({ id, evidence })),
    observedRefs: { code: { fingerprint: codeFingerprint, scopeVersion, members, groupFingerprint } } } };
}

export function publicAcceptanceReceipt(receipt) {
  if (!receipt?.development) return receipt;
  const { scopeVersion, members } = receipt.development;
  return { ...receipt, development: { scopeVersion, memberCount: Array.isArray(members) ? members.filter((member) => !member.excluded).length : 0 } };
}

export function delegatedAdmissionView(state, task) {
  const coverage = developmentCoverageOf(task);
  if (coverage) {
    return { state: 'covered', lane: 'development', reason: null,
      reasonLabel: coverage.source === 'user' ? '已随整功能人工验收归集，不是成员单独签收。' : '已随整功能独立评审归集，不是成员单独签收。',
      submissionVersion: task.result.submissionVersion, memberOfFeature: true };
  }
  const receipt = collectedDelegatedReceipt(task);
  if (receipt) return { state: 'passed', reason: null, reasonLabel: null,
    admissionVersion: task.delegatedReview?.admissionVersion || receipt.policyVersion,
    policyVersion: receipt.policyVersion, criteriaVersion: receipt.criteriaVersion, submissionVersion: receipt.submissionVersion };
  if (!task.delegatedReview) return null;
  const lane = task.delegatedReview.lane;
  const reason = delegatedAdmissionReason(state, task)
    || (lane === 'development' ? developmentReadiness(state, developmentPolicyOf(state), task).reason : null);
  const featureAcceptance = lane === 'development' ? developmentAcceptanceView(state, task) : null;
  const primary = lane === 'development' && developmentPrimaryForMember(state, task);
  return { state: reason ? 'manual' : 'eligible', admissionVersion: task.delegatedReview.admissionVersion || null,
    ...(lane === 'development' ? { lane, ...(featureAcceptance ? { featureAcceptance } : {}), ...(primary ? { memberOfFeature: true } : {}) } : {}),
    reason, reasonLabel: reason ? (REASONS.get(reason) || REASONS.get('manual-required')) : null };
}

export function forceDelegatedManual(service, c) {
  requireDelegatedOwner(c.delegatedOwner, c.agent);
  c.manageDelegated = true;
  const task = service.requireTask(c.state, c.payload.id);
  if (c.payload.confirm !== true) throw new HubError('请明确确认转人工验收。', 'delegated-review/confirm-required', 400);
  if (task.archivedAt || TERMINAL.has(task.status) || !task.delegatedReview?.admissionVersion) {
    throw new HubError('此任务没有可切换的在途委托。', 'delegated-review/not-active', 409);
  }
  if (c.payload.expected_submission_version !== (task.result?.submissionVersion ?? 0)) {
    throw new HubError('提交版本已变化，请重新查看。', 'delegated-review/stale-submission', 409);
  }
  if (task.delegatedReview.manualReason === 'owner-manual') return { task: service.compactTask(c.state, task) };
  task.delegatedReview.manualReason = 'owner-manual';
  task.updatedAt = nowIso();
  service.log(c.state, c, {
    type: 'task', action: 'delegated-manual', level: 'key', label: '委托评审 · 转人工',
    title: `${task.id} 转人工验收`, taskId: task.id, requirementId: task.requirementId || undefined,
  });
  return { task: service.compactTask(c.state, task) };
}

// Persist scope invalidation so editing a field back or reopening cannot revive it.
// Rule rotations invalidate by generation rather than rewriting old tasks.
export function reconcileDelegatedAdmissions(state, action, payload) {
  if (!MUTATIONS.has(action)) return false;
  let changed = false;
  for (const task of state.tasks) {
    const record = task.delegatedReview;
    if (!record?.admissionVersion || record.manualReason || TERMINAL.has(task.status)) continue;
    const reason = (action === 'task.reopen' || action === 'task.retry') && task.id === (payload.id || payload.task_id)
      ? 'reopened' : delegatedAdmissionReason(state, task);
    if (reason && reason !== 'policy-inactive') {
      record.manualReason = reason;
      changed = true;
    }
  }
  return changed;
}

export function recordDelegatedExecutor(task, executor) {
  const history = task.delegatedReview?.executorSessionIds;
  if (!Array.isArray(history)) return;
  for (const id of [executor?.sessionId, executor?.parentSessionId]) {
    if (id && !history.includes(id)) history.push(id);
  }
}
