import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as store from './store.js';
import { isDelegatedProtectedCompletion } from './delegated-review.js';
import { normalizeSharedNoteFormat, noteText, splitReadableItems } from './note-format.js';
import {
  TASK_TYPES,
  PROJECT_MEMORY_KINDS,
  MEMORY_KINDS,
  TASK_NOTE_VISIBILITIES,
  TASK_NOTE_SOURCES,
  taskNoteVisibility,
  taskNoteSource,
  HubError,
  nowIso,
  isClosedStatus,
} from './constants.js';

const execFileAsync = promisify(execFile);

function cleanName(value) {
  return String(value ?? '').trim();
}

function resultNoteField(value, label) {
  const raw = noteText(value);
  const points = splitReadableItems(raw);
  // The generated group supplies the label. Never strip a stand-alone title.
  const prefix = label && new RegExp(`^${label}[：:][ \\t]*(?=\\S)`);
  return { raw, points: prefix && points ? points.map((point) => point.replace(prefix, '')) : points };
}

function shortSessionId(value) {
  const s = String(value ?? '');
  return (s.startsWith('session-') ? s.slice(8) : s).slice(0, 8);
}

function splitLines(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(/\r?\n/).map((v) => v.trim()).filter(Boolean);
  return [];
}

export function installSharedActions(HubService) {
  Object.assign(HubService.prototype, {
    // ---------------- task nodes ----------------
    newNodes(type) {
      const def = TASK_TYPES[type];
      if (!def) throw new HubError(`未知任务类型：${type}`, 'task/invalid-type', 400);
      return def.nodes.map(([key, name]) => ({ key, name, status: 'pending', startedAt: null, completedAt: null, note: '' }));
    },

    resetNodes(task, mode) {
      const now = nowIso();
      for (const node of task.nodes) {
        node.status = 'pending';
        node.startedAt = null;
        node.completedAt = null;
      }
      const first = task.nodes[0];
      const second = task.nodes[1];
      if (mode === 'assigned' && first) {
        first.status = 'active';
        first.startedAt = now;
      } else if (mode === 'in_progress') {
        if (first) { first.status = 'done'; first.startedAt = now; first.completedAt = now; }
        if (second && second.key !== 'accept') { second.status = 'active'; second.startedAt = now; }
      } else if (mode === 'submitted') {
        task.nodes.forEach((node, i) => {
          if (i < task.nodes.length - 1) {
            node.status = 'done';
            node.startedAt = node.startedAt || now;
            node.completedAt = node.completedAt || now;
          } else {
            node.status = 'active';
            node.startedAt = node.startedAt || now;
            node.completedAt = null;
          }
        });
      } else if (mode === 'done') {
        task.nodes.forEach((node) => {
          node.status = 'done';
          node.startedAt = node.startedAt || now;
          node.completedAt = node.completedAt || now;
        });
      }
    },

    claimNodes(task) {
      const now = nowIso();
      const first = task.nodes[0];
      if (first && first.status !== 'done') {
        first.status = 'done';
        first.startedAt = first.startedAt || now;
        first.completedAt = now;
        const second = task.nodes[1];
        if (second && second.key !== 'accept') {
          second.status = 'active';
          second.startedAt = second.startedAt || now;
        }
      }
    },

    progressNodeTo(task, targetIndex) {
      const now = nowIso();
      task.nodes.forEach((node, i) => {
        if (i < targetIndex) {
          node.status = 'done';
          node.startedAt = node.startedAt || now;
          node.completedAt = node.completedAt || now;
        } else if (i === targetIndex) {
          node.status = 'active';
          node.completedAt = null;
          node.startedAt = node.startedAt || now;
        } else {
          node.status = 'pending';
          node.startedAt = null;
          node.completedAt = null;
        }
      });
    },

    submitNodes(task) {
      const now = nowIso();
      task.nodes.forEach((node, i) => {
        if (i < task.nodes.length - 1) {
          node.status = 'done';
          node.startedAt = node.startedAt || now;
          node.completedAt = node.completedAt || now;
        } else {
          node.status = 'active';
          node.startedAt = node.startedAt || now;
          node.completedAt = null;
        }
      });
    },

    returnNodes(task) {
      const now = nowIso();
      const lastIndex = task.nodes.length - 1;
      task.nodes.forEach((node, i) => {
        if (i < lastIndex - 1) {
          node.status = 'done';
          node.startedAt = node.startedAt || now;
          node.completedAt = node.completedAt || now;
        } else if (i === lastIndex - 1) {
          node.status = 'active';
          node.startedAt = node.startedAt || now;
          node.completedAt = null;
        } else {
          node.status = 'pending';
          node.startedAt = null;
          node.completedAt = null;
        }
      });
    },

    completeNodes(task) {
      const now = nowIso();
      task.nodes.forEach((node) => {
        node.status = 'done';
        node.startedAt = node.startedAt || now;
        node.completedAt = node.completedAt || now;
      });
    },

    findNode(task, raw) {
      const key = cleanName(raw);
      if (!key) throw new HubError('需要指定处理节点（名称或 key）', 'task/node-required', 400);
      const byKey = task.nodes.find((n) => n.key === key.toLowerCase());
      if (byKey) return byKey;
      const byName = task.nodes.find((n) => n.name === key);
      if (byName) return byName;
      const idx = Number.parseInt(key, 10);
      if (Number.isFinite(idx) && idx >= 1 && idx <= task.nodes.length) return task.nodes[idx - 1];
      throw new HubError(`找不到处理节点：${raw}；可选：${task.nodes.map((n) => `${n.name}(${n.key})`).join('、')}`, 'task/node-not-found', 404);
    },

    // ---------------- memories ----------------
    newProjectMemory(state, data) {
      const now = nowIso();
      const kind = PROJECT_MEMORY_KINDS.includes(data.kind) ? data.kind : 'decision';
      const scope = data.scope === 'module' && data.moduleId ? 'module' : 'workspace';
      const memory = {
        id: store.nextId(state, 'W'),
        kind,
        title: cleanName(data.title),
        content: cleanName(data.content),
        scope,
        moduleId: scope === 'module' ? data.moduleId : null,
        status: data.status === 'active' ? 'active' : 'candidate',
        sourceTaskId: data.sourceTaskId || null,
        sourceRequirementId: data.sourceRequirementId || null,
        sourceSessionId: data.sourceSessionId || null,
        sourceTurn: data.sourceTurn || null,
        sourceSessionMemoryId: data.sourceSessionMemoryId || null,
        tags: Array.isArray(data.tags) ? data.tags : [],
        supersedes: data.supersedes || null,
        supersededBy: null,
        needsReview: Boolean(data.needsReview),
        reviewReason: data.reviewReason || null,
        createdAt: data.createdAt || now,
        updatedAt: now,
        confirmedAt: data.status === 'active' ? now : null,
        archivedAt: null,
        statusBeforeArchive: null,
      };
      state.memories.push(memory);
      return memory;
    },

    parseCandidates(raw) {
      if (raw === undefined || raw === null || raw === '') return [];
      let value = raw;
      if (typeof raw === 'string') {
        try {
          value = JSON.parse(raw);
        } catch {
          throw new HubError('memory_candidates 需要是 JSON 数组，元素形如 {"kind":"decision","title":"…","content":"…"}', 'task/invalid-candidates', 400);
        }
      }
      if (!Array.isArray(value)) throw new HubError('memory_candidates 需要是数组', 'task/invalid-candidates', 400);
      const out = [];
      for (const item of value) {
        if (!item || typeof item !== 'object') continue;
        const title = cleanName(item.title);
        const content = cleanName(item.content);
        if (!title || !content) continue;
        const kind = PROJECT_MEMORY_KINDS.includes(item.kind) ? item.kind : 'decision';
        out.push({ kind, title, content, scope: item.scope === 'module' ? 'module' : 'workspace' });
      }
      return out;
    },

    finalizeTaskMemory(state, task, result) {
      const now = nowIso();
      const title = `${task.id} ${task.title}`;
      const sharedNotes = (state.taskNotes || []).filter(
        (note) => note.taskId === task.id && ['visible', 'confirmed'].includes(taskNoteVisibility(note)),
      );
      const details = {
        summary: result.summary || '',
        changes: result.changes || '',
        tests: result.tests || '',
        risks: result.risks || '',
        nextSteps: result.nextSteps || '',
        sharedNoteIds: sharedNotes.map((note) => note.id),
      };
      const blocks = [];
      const summary = resultNoteField(details.summary);
      blocks.push('## 结果');
      if (summary.points === null) {
        blocks.push('', summary.raw);
      } else if (summary.points.length > 0) {
        blocks.push(...summary.points.map((point, index) => `${index + 1}. ${point}`));
      } else {
        blocks.push('1. 未填写结果摘要。');
      }
      for (const [label, value] of [['改动', details.changes], ['验证', details.tests]]) {
        const { raw, points } = resultNoteField(value, label);
        if (!raw) continue;
        blocks.push('', `## ${label}`, ...(points ? points.map((point, index) => `${index + 1}. ${point}`) : ['', raw]));
      }
      const leftoverPoints = [];
      const leftoverBlocks = [];
      for (const [label, value] of [['风险', details.risks], ['下一步', details.nextSteps]]) {
        const { points, raw } = resultNoteField(value, label);
        if (points) for (const point of points) leftoverPoints.push(`${label}：${point}`);
        else leftoverBlocks.push('', `### ${label}`, '', raw);
      }
      if (leftoverPoints.length > 0 || leftoverBlocks.length > 0) {
        blocks.push('', '## 遗留', ...leftoverPoints.map((point, index) => `${index + 1}. ${point}`));
        blocks.push(...leftoverBlocks);
      }
      const noteBlocks = sharedNotes.map((note) => {
        const who = note.authorRole === 'executor' ? '执行者' : note.authorRole === 'collaborator' ? '协作者' : note.authorRole === 'user' ? '用户' : '系统';
        const source = TASK_NOTE_SOURCES[taskNoteSource(note)] || taskNoteSource(note);
        const visibility = TASK_NOTE_VISIBILITIES[taskNoteVisibility(note)] || taskNoteVisibility(note);
        return `### ${note.id} · ${who} · ${source} · ${visibility}\n${normalizeSharedNoteFormat(note.content)}`;
      });
      if (noteBlocks.length > 0) {
        blocks.push('', '## 协作笔记', '');
        noteBlocks.forEach((block, index) => {
          if (index > 0) blocks.push('');
          blocks.push(block);
        });
      }
      const content = blocks.join('\n');
      let memory = state.taskMemories.find((m) => m.taskId === task.id);
      if (memory) {
        memory.content = content;
        memory.details = details;
        memory.finalizedAt = now;
        memory.updatedAt = now;
      } else {
        memory = {
          id: store.nextId(state, 'TM'),
          taskId: task.id,
          title,
          content,
          details,
          createdAt: now,
          updatedAt: now,
          finalizedAt: now,
        };
        state.taskMemories.push(memory);
      }
      return memory;
    },

    buildFallbackSharedNoteContent(result) {
      const r = result || {};
      const summary = resultNoteField(r.summary);
      const lines = ['## 结果'];
      if (summary.points === null) {
        lines.push('', summary.raw);
      } else if (summary.points.length > 0) {
        lines.push(...summary.points.map((item, index) => `${index + 1}. ${item}`));
      } else {
        lines.push('1. 未填写结果摘要。');
      }
      const groups = [
        ['改动', r.changes], ['验证', r.tests], ['风险', r.risks], ['下一步', r.nextSteps],
      ].map(([label, value]) => ({ label, ...resultNoteField(value, label) })).filter(({ raw }) => raw);
      lines.push('', '## 交接');
      if (groups.length === 0) {
        lines.push('1. 无额外交接说明，请查看任务结果。');
      } else {
        groups.forEach(({ label, points, raw }, index) => {
          const top = index + 1;
          lines.push(`${top}. ${label}`);
          if (points) points.forEach((item, sub) => lines.push(`   ${top}.${sub + 1} ${item}`));
          else lines.push('', raw, '');
        });
      }
      return lines.join('\n');
    },

    refreshTaskMemoryFromNotes(state, task) {
      if (!task || !task.result) return null;
      const memory = (state.taskMemories || []).find((m) => m.taskId === task.id);
      if (!memory || !memory.finalizedAt) return null;
      return this.finalizeTaskMemory(state, task, task.result);
    },

    markMemoriesForReview(state, filter, reason) {
      const changed = [];
      for (const mem of state.memories) {
        if (!filter(mem)) continue;
        if (mem.status !== 'candidate') continue;
        mem.needsReview = true;
        mem.reviewReason = reason;
        mem.updatedAt = nowIso();
        changed.push(mem);
      }
      return changed;
    },

    // ---------------- memory selection / handoff ----------------
    citedMemoryObjects(state, task) {
      const ids = task.memoryRefs?.cited || [];
      return ids.map((id) => state.memories.find((m) => m.id === id)).filter(Boolean);
    },

    citeMemoriesForTask(state, task) {
      const pool = state.memories.filter((m) =>
        m.status === 'active' && (m.scope === 'workspace' || (m.scope === 'module' && m.moduleId && task.moduleId && m.moduleId === task.moduleId)),
      );
      const titleHead = task.title.slice(0, Math.min(6, task.title.length));
      const score = (m) => (task.moduleId && m.moduleId === task.moduleId ? 20 : 0) + (titleHead && `${m.title} ${m.content}`.includes(titleHead) ? 8 : 0);
      pool.sort((a, b) => score(b) - score(a) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const selected = pool.slice(0, 5).map((m) => m.id);
      task.memoryRefs = task.memoryRefs || { cited: [], produced: [] };
      task.memoryRefs.cited = [...new Set([...(task.memoryRefs.cited || []), ...selected])].slice(0, 10);
      return selected;
    },

    buildHandoff(state, task, options = {}) {
      const req = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
      const type = TASK_TYPES[task.type];
      const cited = this.citedMemoryObjects(state, task);
      const lines = [];
      lines.push(`[任务中心] 请处理任务 ${task.id}「${task.title}」`);
      lines.push(
        `类型：${type?.label || task.type} · 优先级：${task.priority} · 模块：${this.moduleName(state, task.moduleId) || '未指定'}${req ? ` · 需求：${req.id} ${req.title}` : ''}`,
      );
      if (task.description) lines.push(`目标 / 背景：${String(task.description).slice(0, 1500)}`);
      if (task.acceptance) lines.push(`验收标准：${String(task.acceptance).slice(0, 1500)}`);
      if (task.relatedTo) {
        const src = state.tasks.find((t) => t.id === task.relatedTo);
        lines.push(`回归来源：原任务 ${task.relatedTo}${src ? `「${src.title}」` : ''}；原任务完整历史保留，本任务为独立关联缺陷。`);
      }
      if (task.worktree && !task.worktree.cleanedAt) lines.push(`工作目录：${task.worktree.path}（分支 ${task.worktree.branch}）`);
      if (task.attachedToTaskId) lines.push(`本任务并入 ${task.attachedToTaskId} 所在会话，请与宿主任务一起处理，但分别提交结果。`);
      const sharedNotes = (state.taskNotes || []).filter((n) => n.taskId === task.id && taskNoteVisibility(n) !== 'hidden').slice(-8);
      if (sharedNotes.length > 0) {
        lines.push('任务共享笔记（同一任务协作可见；协作者只能补笔记，不能提交结果）：');
        for (const note of sharedNotes) {
          const who = note.authorSessionId ? `会话 ${shortSessionId(note.authorSessionId)}` : '用户';
          const visibility = taskNoteVisibility(note);
          const suffix = visibility === 'pending' ? '（待确认，协作者暂不可见；请执行者/用户确认后再依赖）' : '';
          lines.push(`- ${note.id} ${TASK_NOTE_SOURCES[taskNoteSource(note)] || taskNoteSource(note)} ${who}${suffix}：${String(note.content || '').replace(/\s+/g, ' ').slice(0, 400)}`);
        }
      }
      const existingTaskMemory = (state.taskMemories || []).find((m) => m.taskId === task.id);
      if (existingTaskMemory?.content) {
        lines.push(`已有任务记忆 ${existingTaskMemory.id}：${String(existingTaskMemory.content).replace(/\s+/g, ' ').slice(0, 900)}`);
      }
      if (task.checklist?.length) {
        lines.push('检查项：');
        for (const item of task.checklist) lines.push(`- [${item.done ? 'x' : ' '}] ${item.text}`);
      }
      if (cited.length > 0) {
        lines.push('相关项目记忆（生效中，请遵守）：');
        for (const mem of cited) {
          lines.push(`- ${mem.id} ${MEMORY_KINDS[mem.kind] || mem.kind}：${mem.title} — ${String(mem.content).replace(/\s+/g, ' ').slice(0, 500)}`);
        }
      }
      lines.push(`处理节点：${task.nodes.map((n) => n.name).join(' → ')}（当前：${(task.nodes.find((n) => n.status === 'active') || task.nodes.find((n) => n.status === 'pending') || {}).name || '-'}）`);
      lines.push(
        `请先调用 hub_task action=claim（task_id=${task.id}）接取；推进节点用 hub_task action=update_node；完成后用 hub_task action=submit 提交结果（result_summary 必填，可附 result_changes / result_tests / result_risks / result_next 及可选 memory_candidates JSON 数组）。`,
      );
      if (options.extra) lines.push(options.extra);
      lines.push('如需查看完整上下文，可调用 hub_board view=task id=' + task.id + '。');
      return lines.join('\n');
    },

    async activateRequirementIfConfirmed(state, c, task) {
      if (!task.requirementId) return;
      const req = state.requirements.find((r) => r.id === task.requirementId);
      if (req && req.status === 'confirmed') {
        const now = nowIso();
        req.status = 'active';
        req.startedAt = req.startedAt || now;
        req.updatedAt = now;
        this.log(state, c, {
          type: 'requirement',
          action: 'started',
          level: 'key',
          label: '需求 · 开始',
          title: `${req.id} 开始推进`,
          description: '首个任务进入执行',
          requirementId: req.id,
        });
      }
    },

    // ---------------- execution helpers ----------------
    async sessionInWorkspace(c, sessionId) {
      if (!sessionId) throw new HubError('需要会话 id', 'session/missing', 400);
      if (c.agent?.id === sessionId) return;
      let ws;
      try {
        ws = this.ctx.workspaceRegistry.resolveBySession(sessionId);
      } catch {
        ws = undefined;
      }
      if (!ws || ws.id !== c.ws.id) {
        throw new HubError(`会话 ${sessionId} 不属于当前工作区；请选择本工作区的会话。`, 'session/not-in-workspace', 400);
      }
      if ((this.ctx.workspaceRegistry.archivedSessionIds || []).includes(sessionId)) {
        throw new HubError(`会话 ${sessionId} 已归档，请先恢复后再使用。`, 'session/archived', 400);
      }
    },

    async resolveAgentById(sessionId) {
      let result;
      try {
        result = await this.ctx.sessionController.resolveAgent(sessionId);
      } catch (error) {
        throw new HubError(`无法打开会话 ${String(sessionId).slice(0, 8)}：${error?.message || error}`, 'session/unavailable', 400);
      }
      if (result?.error) throw new HubError(`无法打开会话 ${String(sessionId).slice(0, 8)}：${result.error.message || result.error.code || '不可用'}`, 'session/unavailable', 400);
      return result.agent;
    },

    sessionRoleInTask(task, sessionId) {
      if (!task || !sessionId) return null;
      if (task.executor?.sessionId === sessionId) return 'executor';
      if (Array.isArray(task.collaborators) && task.collaborators.some((item) => item?.sessionId === sessionId)) return 'collaborator';
      return null;
    },

    assertExecutor(c, task, what = '这个操作') {
      if (!c.agent) return;
      if (!task.executor?.sessionId) {
        throw new HubError(`任务 ${task.id} 还没有接取者，不能由当前代理${what}。`, 'task/no-executor', 400);
      }
      if (task.executor.sessionId !== c.agent.id) {
        throw new HubError(`任务 ${task.id} 的执行者是 ${task.executor.label || task.executor.sessionId}；当前会话不是执行者，不能${what}。`, 'task/not-executor', 403);
      }
    },

    assertTaskAssignmentAllowed(c, task) {
      if (this.sessionRoleInTask(task, c.agent?.id) === 'collaborator') {
        throw new HubError('协作者不能接取或改派正在协作的任务；交付授权不会授予执行权。', 'task/assignment-forbidden', 403);
      }
    },

    // Run against locked, current task state before writing notes, signals or wake records.
    // The actor comes from the Host context, never from the payload's source/owner fields.
    assertTaskCollaborationWrite(c, task, action, { progressKey, progressTitle } = {}) {
      const role = c.agent ? this.sessionRoleInTask(task, c.agent.id) : (c.actor?.kind === 'user' ? 'user' : null);
      const managesTask = role === 'executor' || role === 'user';
      switch (action) {
        case 'add_note':
        case 'share_memory':
          if (!managesTask) {
            throw new HubError('只有执行者或用户可以补充共享笔记或共享执行会话的私有记忆。协作者请在会话回复，或在获准贴报告后用 deliver_report 回传。', 'task/note-forbidden', 403);
          }
          return { role };
        case 'post_report':
          if (!managesTask) {
            if (role !== 'collaborator') throw new HubError('只有已接受的协作者可以回传报告；人工转录限执行者或用户。', 'task/report-forbidden', 403);
            if (!this.taskDeliveryInfo(task).canPostReport) {
              throw new HubError('本次报告未归集：用户尚未授权“向本任务贴报告”；请在会话回复。', 'task/delivery-not-authorized', 403);
            }
          }
          return { role };
        case 'define_progress':
          if (!managesTask) throw new HubError('只有执行者或用户可以定义协作进度点和指定归属会话。', 'task/progress-forbidden', 403);
          return { role };
        case 'mark_progress': {
          const signal = Array.isArray(task.collaborationSignals)
            ? task.collaborationSignals.find((item) => item?.key === progressKey)
            : undefined;
          if (!managesTask) {
            if (role !== 'collaborator') throw new HubError('只有执行者、已接受协作者或用户可以标记进度到达。', 'task/progress-forbidden', 403);
            if (!this.taskDeliveryInfo(task).canMarkProgress) {
              throw new HubError('用户未授权“标记指定进度点”；未保存进度或附带的报告。', 'task/progress-mark-not-authorized', 403);
            }
            if (!signal || signal.ownerSessionId !== c.agent.id) {
              throw new HubError('协作者只能标记已存在且归属当前会话的进度点；请由执行者或用户定义并指定归属。', 'task/progress-forbidden', 403);
            }
            if (progressTitle && progressTitle !== signal.title) {
              throw new HubError('标记进度的授权不允许协作者修改进度点标题。', 'task/progress-forbidden', 403);
            }
          }
          return { role, signal };
        }
        default:
          throw new Error(`Unknown collaboration write action: ${action}`);
      }
    },

    sanitizeAgentName(raw, task) {
      const cleaned = cleanName(raw).toLowerCase();
      if (/^[a-z][a-z0-9-]{0,31}$/.test(cleaned) && cleaned !== 'lead') return cleaned;
      const num = String(task.id).toLowerCase().replace(/[^a-z0-9]/g, '');
      return `t-${num}-${crypto.randomBytes(2).toString('hex')}`.slice(0, 32);
    },

    async stopExecutor(c, task) {
      const executor = task.executor;
      if (!executor?.sessionId) return;
      try {
        if (executor.kind === 'session') {
          const agent = this.ctx.agents.get(executor.sessionId);
          if (agent && agent.status === 'running') agent.cancel({ kind: 'user' });
        } else if (executor.kind === 'subagent') {
          const subagents = this.ctx.get?.('subagents');
          subagents?.interrupt?.(executor.sessionId, { kind: 'user' });
        }
      } catch (error) {
        c.warnings.push(`停止执行会话失败：${error?.message || error}`);
      }
    },

    async git(args, cwd) {
      const { stdout } = await execFileAsync('git', args, {
        cwd,
        windowsHide: true,
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return stdout;
    },

    async createTaskWorktree(ws, task, agent) {
      const worktrees = this.ctx.get?.('worktrees');
      if (!worktrees?.create) throw new Error('worktree 服务未启用');
      const wsInfo = this.workspaceInfo(ws);
      if (!wsInfo.path) throw new Error('工作区没有可用的主目录');
      let baseBranch = '';
      let repositoryRoot = '';
      try {
        repositoryRoot = (await this.git(['rev-parse', '--show-toplevel'], wsInfo.path)).trim();
        baseBranch = (await this.git(['rev-parse', '--abbrev-ref', 'HEAD'], repositoryRoot)).trim();
      } catch {
        /* not a git repo; let the worktree service report */
      }
      const baseName = String(task.id).toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'task';
      let name = baseName;
      if (repositoryRoot) {
        for (let i = 1; i <= 50; i += 1) {
          const candidate = i === 1 ? baseName : `${baseName}-${i}`;
          let branchExists = false;
          try {
            await this.git(['show-ref', '--verify', '--quiet', `refs/heads/${candidate}`], repositoryRoot);
            branchExists = true;
          } catch {
            branchExists = false;
          }
          if (!branchExists) {
            name = candidate;
            break;
          }
        }
      }
      const created = await worktrees.create(agent, { name }, new AbortController().signal);
      const now = nowIso();
      return {
        path: created?.path || '',
        branch: created?.branch || name,
        baseCommit: created?.baseCommit || '',
        repositoryRoot: created?.repositoryRoot || repositoryRoot || wsInfo.path,
        baseBranch: baseBranch || 'HEAD',
        createdAt: now,
        cleanedAt: null,
      };
    },

    async enterTaskWorktree(task, agent) {
      const wt = task.worktree;
      if (!wt || wt.cleanedAt || !wt.path) return null;
      try {
        await fs.access(wt.path);
      } catch {
        return { missing: true };
      }
      const worktrees = this.ctx.get?.('worktrees');
      if (!worktrees?.enter) throw new Error('worktree 服务不支持进入既有 worktree');
      const name = path.basename(wt.path);
      const entered = await worktrees.enter(agent, { name }, new AbortController().signal);
      return {
        entered: true,
        path: entered?.path || wt.path,
        branch: entered?.branch || wt.branch,
      };
    },

    sharedWorktreeTasks(state, path) {
      return state.tasks.filter((t) => t.worktree && t.worktree.path === path);
    },

    patchSharedWorktree(state, path, patch) {
      for (const t of this.sharedWorktreeTasks(state, path)) {
        Object.assign(t.worktree, patch);
      }
    },

    async cleanupWorktreeForTask(state, task) {
      const wt = task.worktree;
      if (!wt || wt.cleanedAt) return { skip: 'none' };
      if (state.tasks.some((t) => t.id !== task.id && t.worktree?.path === wt.path && isDelegatedProtectedCompletion(t))) {
        return { skip: 'shared-delegated' };
      }
      const sharingOpen = state.tasks.some(
        (t) => t.id !== task.id && t.worktree?.path === wt.path && !isClosedStatus(t.status),
      );
      if (sharingOpen) return { skip: 'shared-open' };
      let exists = true;
      try {
        await fs.access(wt.path);
      } catch {
        exists = false;
      }
      if (!exists) {
        this.patchSharedWorktree(state, wt.path, { cleanedAt: nowIso(), cleanupResult: 'already-missing', cleanedByTaskId: task.id });
        return { cleaned: true, note: 'checkout 已不存在' };
      }
      try {
        const status = await this.git(['status', '--porcelain'], wt.path);
        if (status.trim().length > 0) {
          this.patchSharedWorktree(state, wt.path, { dirty: true });
          return { skip: 'dirty' };
        }
        this.patchSharedWorktree(state, wt.path, { dirty: false });
      } catch (error) {
        return { skip: 'git-failed', reason: error?.message || String(error) };
      }
      let safe = false;
      try {
        const tip = wt.branch ? (await this.git(['rev-parse', wt.branch], wt.repositoryRoot)).trim() : '';
        if (tip && wt.baseCommit && tip === wt.baseCommit) safe = true;
        if (!safe && wt.baseBranch && wt.branch) {
          try {
            await this.git(['merge-base', '--is-ancestor', wt.branch, wt.baseBranch], wt.repositoryRoot);
            safe = true;
          } catch {
            safe = false;
          }
        }
      } catch {
        safe = false;
      }
      if (!safe) {
        this.patchSharedWorktree(state, wt.path, { merged: false });
        return { skip: 'unmerged' };
      }
      this.patchSharedWorktree(state, wt.path, { merged: true });
      try {
        await this.git(['worktree', 'remove', wt.path], wt.repositoryRoot);
        this.patchSharedWorktree(state, wt.path, { cleanedAt: nowIso(), cleanupResult: 'removed', cleanedByTaskId: task.id });
        return { cleaned: true };
      } catch (error) {
        return { skip: 'remove-failed', reason: error?.message || String(error) };
      }
    },

    async cleanupTask(c, task, trigger) {
      const notes = [];
      const warnings = [];
      const manual = trigger === 'manual';
      if (isDelegatedProtectedCompletion(task)) return { notes: ['委托归集不作为清理文件或归档会话的授权'], warnings };
      if (task.status !== 'done' && !(manual && (task.status === 'cancelled' || task.status === 'failed'))) {
        return { notes: ['任务未完成，不清理'], warnings };
      }
      let worktreeKept = false;
      if (task.worktree && !task.worktree.cleanedAt) {
        const result = await this.cleanupWorktreeForTask(c.state, task);
        if (result.cleaned) {
          notes.push(`worktree 已清理（${result.note || '分支保留'}）`);
          this.log(c.state, { ...c, actor: { kind: 'system', label: '任务中心' } }, {
            type: 'cleanup',
            action: 'worktree-cleaned',
            level: 'key',
            label: '清理 · Worktree',
            title: `清理了 ${task.id} 的 worktree`,
            description: `分支 ${task.worktree.branch || ''} 保留`,
            taskId: task.id,
            requirementId: task.requirementId || undefined,
            moduleId: task.moduleId || undefined,
          });
        } else if (result.skip === 'none') {
          /* nothing to do */
        } else {
          worktreeKept = true;
          const labels = {
            'shared-open': '仍有共享该 worktree 的未完成任务',
            'shared-delegated': '同一 worktree 关联了委托归集，保留资源',
            dirty: '有未提交 / 未跟踪改动',
            unmerged: '分支尚未合并',
            'remove-failed': `移除失败：${result.reason || ''}`,
            'git-failed': `git 检查失败：${result.reason || ''}`,
          };
          notes.push(`worktree 保留（${labels[result.skip] || result.skip}）`);
          if (trigger === 'task.accept' && (result.skip === 'remove-failed' || result.skip === 'git-failed')) {
            warnings.push('验收已保存，但 worktree 自动清理失败。请查看清理提示。');
          }
        }
      }
      const executor = task.executor;
      if (executor?.kind === 'session' && executor.sessionId) {
        const sid = executor.sessionId;
        const sidTasks = c.state.tasks.filter((t) => t.executor?.kind === 'session' && t.executor?.sessionId === sid);
        const hubOwned = sidTasks.some((t) => t.executor?.createdByHub);
        if (!hubOwned) return { notes, warnings };
        const archived = (this.ctx.workspaceRegistry.archivedSessionIds || []).includes(sid);
        const protectedByReview = sidTasks.some((other) => other.id !== task.id && isDelegatedProtectedCompletion(other));
        const otherOpen = c.state.tasks.some(
          (t) => t.id !== task.id && t.executor?.sessionId === sid && !isClosedStatus(t.status),
        );
        if (archived) {
          for (const t of sidTasks) t.executor.archived = true;
        } else if (protectedByReview) {
          notes.push('同一会话关联了委托归集，未归档会话');
        } else if (otherOpen) {
          notes.push('同一会话还有其他未完成任务，未归档会话');
        } else if (worktreeKept) {
          notes.push('worktree 保留中，暂不归档任务会话');
        } else {
          try {
            await this.ctx.workspaceRegistry.archiveSession(sid, { stopActivity: true });
            for (const t of sidTasks) t.executor.archived = true;
            notes.push('任务会话已归档');
            this.log(c.state, { ...c, actor: { kind: 'system', label: '任务中心' } }, {
              type: 'cleanup',
              action: 'session-archived',
              level: 'key',
              label: '清理 · 会话',
              title: `归档了 ${task.id} 的任务会话`,
              description: executor.label || '',
              taskId: task.id,
              requirementId: task.requirementId || undefined,
              moduleId: task.moduleId || undefined,
            });
          } catch (error) {
            warnings.push(`归档会话失败：${error?.message || error}`);
          }
        }
      }
      return { notes, warnings };
    },

    async cleanupTasksForRequirement(c, req, tasks, trigger) {
      const notes = [];
      const warnings = [];
      for (const task of tasks) {
        if (task.status !== 'done') continue;
        const r = await this.cleanupTask(c, task, trigger);
        notes.push(...r.notes.map((n) => `${task.id}：${n}`));
        warnings.push(...r.warnings);
      }
      return { notes, warnings };
    },

    async restoreTaskSession(c, task) {
      const executor = task.executor;
      if (executor?.kind !== 'session' || !executor.sessionId) return;
      const sid = executor.sessionId;
      if ((this.ctx.workspaceRegistry.archivedSessionIds || []).includes(sid)) {
        try {
          await this.ctx.workspaceRegistry.unarchiveSession(sid);
          for (const t of c.state.tasks) {
            if (t.executor?.kind === 'session' && t.executor?.sessionId === sid) t.executor.archived = false;
          }
        } catch (error) {
          c.warnings.push(`恢复归档会话失败：${error?.message || error}`);
          return;
        }
      }
      const wt = task.worktree;
      if (wt) {
        let exists = true;
        try {
          await fs.access(wt.path);
        } catch {
          exists = false;
        }
        if (exists) {
          if (wt.cleanedAt) this.patchSharedWorktree(c.state, wt.path, { cleanedAt: null, cleanupResult: 'present' });
        } else {
          try {
          const worktrees = this.ctx.get?.('worktrees');
          if (worktrees?.restore) {
            const agent = await this.resolveAgentById(sid);
            await worktrees.restore(agent, {
              path: wt.path,
              branch: wt.branch,
              baseCommit: wt.baseCommit,
              repositoryRoot: wt.repositoryRoot,
            });
            this.patchSharedWorktree(c.state, wt.path, { cleanedAt: null, cleanupResult: 'restored' });
          } else {
            c.warnings.push('恢复 worktree 失败：worktree 服务不可用');
          }
          } catch (error) {
          c.warnings.push(`恢复 worktree 失败：${error?.message || error}`);
          }
        }
      }
    },

    // ---------------- misc ----------------
    splitLines,
    parseChecklist(value) {
      return splitLines(value);
    },
  });
}
