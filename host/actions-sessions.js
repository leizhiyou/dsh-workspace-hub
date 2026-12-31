import * as store from './store.js';
import crypto from 'node:crypto';
import {
  SESSION_MEMORY_KINDS,
  SESSION_LINK_RELATIONS,
  TASK_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  MEMORY_KINDS,
  PROJECT_MEMORY_KINDS,
  HubError,
  nowIso,
} from './constants.js';

function has(obj, key) {
  return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function truncate(text, max = 600) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function shortSession(id) {
  const s = String(id || '');
  return s.startsWith('session-') ? s.slice(8, 16) : s.slice(0, 8);
}

function isSkippedAgent(agent) {
  if (!agent) return false;
  const origin = agent.session?.header?.origin;
  return origin === 'subagent' || origin === 'side' || origin === 'rewind';
}

const REL_STRENGTH = { reference: 0, inherited: 1, created: 2, collaborator: 3, executing: 4 };
const SESSION_ROLE_LABELS = { reference: '只读引用', created: '创建', executing: '执行者', collaborator: '协作者', inherited: '只读继承' };
const ENDED_TASK_STATUS = new Set(['done', 'cancelled', 'failed']);

function sessionTaskRoleLabel(link, task) {
  if (link?.relation === 'executing' && task && (task.archivedAt || ENDED_TASK_STATUS.has(task.status))) return '曾任执行者';
  return SESSION_ROLE_LABELS[link?.relation] || '只读引用';
}

const SESSION_MEMORY_TITLE_MAX = 60;
const SESSION_SUMMARY_MAX_CHARS = 2000;

function clipTitle(text, max = SESSION_MEMORY_TITLE_MAX) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function firstMemoryLine(content) {
  const line = String(content ?? '')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find(Boolean) || '';
  return line
    .replace(/^#{1,4}\s+/, '')
    .replace(/^\s*(?:[-*•·]|\d+[.、)])\s+/, '')
    .replace(/\*\*/g, '')
    .split(/[。！？；;]/)[0]
    .trim();
}

function deriveSessionMemoryTitle(memory, task = null) {
  const explicit = clean(memory?.title);
  if (explicit) return clipTitle(explicit);
  if (memory?.kind === 'summary') {
    if (task?.title) return clipTitle(`任务摘要：${task.title}`);
    const first = firstMemoryLine(memory?.content);
    if (first && !/^会话摘要候选/.test(first)) return clipTitle(first);
    return '会话摘要';
  }
  return clipTitle(firstMemoryLine(memory?.content) || '会话记忆', 48);
}

function memoryPoint(note) {
  const kind = SESSION_MEMORY_KINDS[note.kind] || note.kind || '笔记';
  const title = clean(note.title);
  return `${kind}：${title ? `「${clipTitle(title, 40)}」` : ''}${truncate(note.content, 150)}`;
}

function taskNextAction(task) {
  if (task.status === 'review') return `等待验收：${task.title}`;
  if (task.status === 'in_progress') return `继续推进并提交结果：${task.title}`;
  if (task.status === 'blocked') return `处理阻塞：${task.title}`;
  if (task.status === 'failed') return `处理失败并重试：${task.title}`;
  if (task.status === 'unclaimed' || task.status === 'assigned') return `认领并开始：${task.title}`;
  return `跟进任务：${task.title}`;
}

export function installSessionActions(HubService) {
  Object.assign(HubService.prototype, {
    // ---------------------------------------------------------------- session ledger helpers
    sessionRecord(state, sessionId) {
      const id = clean(sessionId);
      if (!id) return null;
      return (state.sessionRecords || []).find((r) => r.id === id) || null;
    },

    ensureSessionRecord(state, sessionId, opts = {}) {
      const id = clean(sessionId);
      if (!id) throw new HubError('需要会话 id', 'session/missing', 400);
      let rec = this.sessionRecord(state, id);
      if (rec) {
        if (!rec.title || /^会话\s+/i.test(rec.title)) {
          if (opts.title) rec.title = opts.title;
        }
        return rec;
      }
      const now = opts.createdAt || nowIso();
      rec = {
        id,
        title: opts.title || `会话 ${shortSession(id)}`,
        createdAt: now,
        updatedAt: now,
        lastActivityAt: now,
        modeAtStart: opts.mode || store.getWorkspaceMode(opts.workspaceId) || 'manual',
        source: opts.source || 'bridge',
        origin: opts.origin || 'ordinary',
        isFork: Boolean(opts.isFork),
        forkOf: opts.forkOf || null,
        tracked: true,
        ignored: false,
        archivedAt: null,
        turnCount: 0,
        lastTurn: 0,
        firstMessage: '',
        lastMessage: '',
        recordedMessageIds: [],
      };
      state.sessionRecords.push(rec);
      return rec;
    },

    sessionLinkId(sessionId, targetType, targetId) {
      return `${sessionId}|${targetType}:${targetId}`;
    },

    sessionLinkRecord(state, sessionId, targetType, targetId) {
      return (state.sessionLinks || []).find(
        (l) => l.sessionId === sessionId && l.targetType === targetType && l.targetId === targetId,
      ) || null;
    },

    ensureSessionLink(state, sessionId, targetType, targetId, relation, opts = {}) {
      if (!SESSION_LINK_RELATIONS.includes(relation)) throw new HubError(`未知会话关联类型：${relation}`, 'session/link-relation-invalid', 400);
      const id = this.sessionLinkId(sessionId, targetType, targetId);
      const now = opts.at || nowIso();
      const turn = Number.isFinite(Number(opts.turn)) ? Number(opts.turn) : null;
      let link = (state.sessionLinks || []).find((l) => l.id === id) || null;
      if (!link) {
        link = {
          id,
          sessionId,
          targetType,
          targetId,
          relation,
          anchorTurn: turn,
          turns: turn === null ? [] : [turn],
          active: true,
          source: opts.source || 'bridge',
          inheritedFromRelation: opts.inheritedFromRelation || null,
          createdAt: now,
          updatedAt: now,
        };
        state.sessionLinks.push(link);
        return link;
      }
      const oldStrength = REL_STRENGTH[link.relation] ?? -1;
      const newStrength = REL_STRENGTH[relation] ?? 0;
      if (opts.force || newStrength > oldStrength) {
        if (opts.inheritedFromRelation) link.inheritedFromRelation = opts.inheritedFromRelation;
        link.relation = relation;
        if (turn !== null && (link.anchorTurn === null || link.anchorTurn === undefined || opts.force)) link.anchorTurn = turn;
        link.source = opts.source || link.source;
      }
      if (turn !== null) {
        link.turns = Array.isArray(link.turns) ? link.turns : [];
        if (!link.turns.includes(turn)) link.turns.push(turn);
        if (link.turns.length > 40) link.turns = link.turns.slice(-40);
        if (link.anchorTurn === null || link.anchorTurn === undefined) link.anchorTurn = turn;
      }
      link.updatedAt = now;
      link.active = true;
      return link;
    },

    isTrackableAgent(agent) {
      return Boolean(agent) && !this.isSubagentAgent(agent) && !isSkippedAgent(agent);
    },

    recordTaskLink(c, task, relation, opts = {}) {
      if (!task || !task.id) return null;
      const state = c.state;
      const explicitOtherSession = Boolean(opts.sessionId && c.agent && opts.sessionId !== c.agent.id);
      if (c.agent && !this.isTrackableAgent(c.agent) && !explicitOtherSession) return null;
      const sessionId = clean(opts.sessionId) || c.agent?.id || c.sessionId || clean(c.payload?.session_id) || '';
      if (!sessionId) return null;
      const rec = this.ensureSessionRecord(state, sessionId, {
        workspaceId: c.ws.id,
        source: opts.source || 'task',
        title: opts.title || task.executor?.label || undefined,
      });
      this.ensureSessionLink(state, sessionId, 'task', task.id, relation, {
        turn: opts.turn ?? rec.lastTurn ?? null,
        source: opts.source || 'task',
      });
      if (relation === 'created') {
        if (!task.sourceTurn && rec.lastTurn) task.sourceTurn = rec.lastTurn;
        if (!task.sourceSessionTitle) task.sourceSessionTitle = rec.title;
      }
      if (relation === 'executing') {
        // One task has one current executor. Links of earlier executors remain
        // as read-only references instead of continuing to claim execution.
        for (const link of state.sessionLinks) {
          if (link.targetType === 'task' && link.targetId === task.id && link.sessionId !== sessionId && link.relation === 'executing') {
            link.relation = 'reference';
            link.updatedAt = nowIso();
          }
        }
        if (Array.isArray(task.collaborators)) {
          task.collaborators = task.collaborators.filter((x) => x.sessionId !== sessionId);
        }
      }
      return this.sessionLinkRecord(state, sessionId, 'task', task.id);
    },

    recordRequirementLink(c, req, relation, opts = {}) {
      if (!req || !req.id) return null;
      const state = c.state;
      if (c.agent && !this.isTrackableAgent(c.agent)) return null;
      const sessionId = clean(opts.sessionId) || c.agent?.id || c.sessionId || clean(c.payload?.session_id) || clean(req.sourceSessionId) || '';
      if (!sessionId) return null;
      const rec = this.ensureSessionRecord(state, sessionId, { workspaceId: c.ws.id, source: 'requirement' });
      this.ensureSessionLink(state, sessionId, 'requirement', req.id, relation, {
        turn: opts.turn ?? rec.lastTurn ?? null,
        source: opts.source || 'requirement',
      });
      return this.sessionLinkRecord(state, sessionId, 'requirement', req.id);
    },

    isHubDispatchedSession(state, sessionId) {
      if (sessionId && this.hubDispatchedSessions?.has(sessionId)) return true;
      return (state.tasks || []).some((t) => t.executor?.sessionId === sessionId && t.executor?.createdByHub);
    },

    hasWorkTaskLink(state, sessionId) {
      return (state.sessionLinks || []).some(
        (l) => l.sessionId === sessionId && l.targetType === 'task' && ['executing', 'created', 'collaborator'].includes(l.relation),
      );
    },

    /**
     * Compatibility pass for tasks that predate the session ledger or were
     * Hub-dispatched before dispatch recorded its own session. Subagent
     * executors are still excluded. Hub-dispatched top-level sessions are now
     * recorded with source "dispatch"; this never triggers narrow-B auto tasks.
     */
    backfillSessionLedger(state, workspaceId) {
      let changed = false;
      for (const task of state.tasks || []) {
        const ex = task.executor;
        if (!ex || ex.kind !== 'session' || !ex.sessionId) continue;
        const rec = this.sessionRecord(state, ex.sessionId);
        if (!rec) {
          this.ensureSessionRecord(state, ex.sessionId, {
            workspaceId,
            source: ex.createdByHub ? 'dispatch' : 'backfill',
            title: ex.label || undefined,
          });
          changed = true;
        }
        if (task.status !== 'cancelled' && task.status !== 'failed') {
          if (!this.sessionLinkRecord(state, ex.sessionId, 'task', task.id)) {
            this.ensureSessionLink(state, ex.sessionId, 'task', task.id, 'executing', { source: 'backfill' });
            changed = true;
          }
        }
      }
      return changed;
    },

    sessionRoleInTask(task, sessionId) {
      if (!task || !sessionId) return null;
      if (task.executor?.sessionId === sessionId) return 'executor';
      if (Array.isArray(task.collaborators) && task.collaborators.some((x) => x.sessionId === sessionId)) return 'collaborator';
      return null;
    },

    actorSessionId(c, p = {}, opts = {}) {
      if (c.agent?.id) {
        if (opts.allowUserOnly) throw new HubError('该操作需要你在界面中明确执行', 'session/user-only', 403);
        if (p.session_id && String(p.session_id) !== c.agent.id) throw new HubError('只能操作当前会话的记忆', 'session/other-session', 403);
        return c.agent.id;
      }
      const sid = clean(p.session_id) || c.sessionId || '';
      if (!sid) throw new HubError('需要指定会话（session_id）', 'session/missing', 400);
      return sid;
    },

    // ---------------------------------------------------------------- memory brief (prompt injection)
    sessionMemoryTitle(state, memory) {
      const task = memory?.targetTaskId ? this.findTask(state, memory.targetTaskId) : null;
      return deriveSessionMemoryTitle(memory, task);
    },

    sessionMemoryBrief(state, sessionId) {
      if (!sessionId) return '';
      const links = (state.sessionLinks || []).filter((l) => l.sessionId === sessionId && l.active !== false);
      const own = (state.sessionMemories || []).filter((m) => m.sessionId === sessionId && !m.archivedAt);
      const taskIds = [...new Set(links.filter((l) => l.targetType === 'task').map((l) => l.targetId))];
      const tasks = taskIds.map((id) => (state.tasks || []).find((t) => t.id === id)).filter(Boolean);
      const modules = new Set(tasks.map((t) => t.moduleId).filter(Boolean));
      const projectMemories = (state.memories || [])
        .filter((m) => m.status === 'active' && !m.archivedAt && (m.scope === 'workspace' || (m.scope === 'module' && modules.has(m.moduleId))))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 8);
      const lines = [];
      lines.push('[任务中心记忆简报] 以下只包含本会话私有记忆、已生效的项目记忆和关联任务记忆；不是全部记忆。候选项目记忆未生效，其他会话的私有记忆不可见。');
      if (own.length > 0) {
        lines.push('本会话私有记忆（仅当前会话）：');
        for (const m of own.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 10)) {
          lines.push(`- ${m.id} ${SESSION_MEMORY_KINDS[m.kind] || m.kind}「${this.sessionMemoryTitle(state, m)}」${m.targetTaskId ? '（关联 ' + m.targetTaskId + '）' : ''}：${truncate(m.content, 360)}${m.sharedToTaskId ? '（已共享到 ' + m.sharedToTaskId + '）' : ''}`);
        }
      }
      if (projectMemories.length > 0) {
        lines.push('生效中的项目记忆（按工作区/关联任务模块范围）：');
        for (const m of projectMemories) {
          lines.push(`- ${m.id} ${MEMORY_KINDS[m.kind] || m.kind}${m.scope === 'module' ? '（模块）' : '（工作区）'}：${m.title} — ${truncate(m.content, 460)}`);
        }
      }
      if (tasks.length > 0) {
        lines.push('本会话关联任务（共享记忆 / 当前状态）：');
        for (const task of tasks.slice(0, 6)) {
          const link = links.find((l) => l.targetType === 'task' && l.targetId === task.id);
          const tm = (state.taskMemories || []).find((m) => m.taskId === task.id);
          lines.push(`- ${task.id}「${task.title}」状态：${TASK_STATUS_LABELS[task.status] || task.status}；会话角色：${sessionTaskRoleLabel(link, task)}${task.requirementId ? '；需求 ' + task.requirementId : ''}`);
          if (tm?.content) lines.push(`  任务记忆 ${tm.id}：${truncate(tm.content, 700)}`);
          for (const note of (state.taskNotes || []).filter((n) => n.taskId === task.id).slice(-4)) {
            const who = note.authorSessionId ? shortSession(note.authorSessionId) : '你';
            lines.push(`  共享笔记 ${note.id}（${who}）：${truncate(note.content, 300)}`);
          }
          if (link?.relation === 'executing' && !task.archivedAt && !ENDED_TASK_STATUS.has(task.status)) {
            lines.push('  你是该任务执行者：完成后调用 hub_task action=submit 提交结果；可用 hub_task action=add_note 补充共享笔记。');
          }
        }
      }
      if (projectMemories.length > 0 || tasks.length > 0) {
        lines.push('使用方式：需要更多项目记忆时用 hub_memory search；把选中的会话私有笔记共享到任务、或提议为项目记忆候选；不要直接把其他会话的私有记忆当作事实。');
      }
      return lines.join('\n');
    },

    // ---------------------------------------------------------------- session.turn (bridge)
    async sessionTurn(c) {
      const state = c.state;
      const p = c.payload;
      const sessionId = clean(p.session_id) || c.agent?.id || c.sessionId || '';
      if (!sessionId) return { brief: '', recorded: 0 };
      if (c.agent && !this.isTrackableAgent(c.agent)) return { brief: '', recorded: 0 };
      const mode = store.getWorkspaceMode(c.ws.id);
      const hubDispatched = this.isHubDispatchedSession(state, sessionId);
      let rec = this.sessionRecord(state, sessionId);
      if (!rec) {
        if (mode !== 'auto' || hubDispatched) {
          return { brief: this.sessionMemoryBrief(state, sessionId), recorded: 0 };
        }
        rec = this.ensureSessionRecord(state, sessionId, {
          workspaceId: c.ws.id,
          mode,
          source: 'bridge',
          isFork: Boolean(c.agent?.session?.header?.isSeeded),
          origin: c.agent?.session?.header?.isSeeded ? 'fork' : 'ordinary',
        });
      }
      if (rec.ignored || rec.archivedAt || rec.tracked === false) {
        return { brief: this.sessionMemoryBrief(state, sessionId), recorded: 0 };
      }
      const now = nowIso();
      const messages = Array.isArray(p.messages) ? p.messages : [];
      if (!Array.isArray(rec.recordedMessageIds)) rec.recordedMessageIds = [];
      let recorded = 0;
      for (const msg of messages) {
        const id = clean(msg.id);
        const text = clean(msg.text);
        if (!id || !text) continue;
        if (rec.recordedMessageIds.includes(id)) continue;
        rec.recordedMessageIds.push(id);
        if (rec.recordedMessageIds.length > 100) rec.recordedMessageIds = rec.recordedMessageIds.slice(-100);
        const turn = Number.isFinite(Number(p.turn)) ? Number(p.turn) : (Number(rec.turnCount) || 0) + 1;
        rec.turnCount = (Number(rec.turnCount) || 0) + 1;
        rec.lastTurn = Math.max(Number(rec.lastTurn) || 0, turn);
        if (!rec.firstMessage) rec.firstMessage = truncate(text, 800);
        rec.lastMessage = truncate(text, 1200);
        if (!rec.title || /^会话\s+/i.test(rec.title)) rec.title = truncate(text, 48);
        rec.updatedAt = now;
        rec.lastActivityAt = now;
        recorded += 1;
        for (const match of text.matchAll(/\b([TR]-\d+)\b/gi)) {
          const targetId = match[1].toUpperCase();
          const targetType = targetId.startsWith('R-') ? 'requirement' : 'task';
          const exists = targetType === 'task' ? this.findTask(state, targetId) : this.findRequirement(state, targetId);
          if (!exists) continue;
          this.ensureSessionLink(state, sessionId, targetType, targetId, 'reference', { turn, source: 'bridge' });
        }
      }
      if (recorded > 0) {
        this.log(state, c, {
          type: 'session',
          action: 'recorded',
          level: 'detail',
          label: '会话 · 记录',
          title: `${sessionId} 会话追加 ${recorded} 条内容`,
          description: rec.title,
          sessionId,
          actor: { kind: 'system', label: '会话桥' },
        });
      }
      return {
        brief: this.sessionMemoryBrief(state, sessionId),
        recorded,
        sessionId,
        title: rec.title,
        turnCount: rec.turnCount,
        lastTurn: rec.lastTurn,
        isFork: Boolean(rec.isFork),
        forkOf: rec.forkOf || null,
        forkResolveAttempts: Number(rec.forkResolveAttempts) || 0,
      };
    },

    async ignoreSession(c) {
      const p = c.payload;
      const sessionId = clean(p.session_id) || c.agent?.id || c.sessionId;
      if (!sessionId) throw new HubError('需要指定会话', 'session/missing', 400);
      if (c.agent && c.agent.id !== sessionId) throw new HubError('只能停止跟踪当前会话', 'session/other-session', 403);
      const rec = this.sessionRecord(c.state, sessionId);
      if (!rec) throw new HubError('会话尚未进入任务中心台账', 'session/not-recorded', 404);
      rec.ignored = true;
      rec.updatedAt = nowIso();
      this.log(c.state, c, {
        type: 'session',
        action: 'ignored',
        level: 'key',
        label: '会话 · 不跟踪',
        title: `停止跟踪会话 ${shortSession(sessionId)}`,
        description: rec.title,
        sessionId,
      });
      return { session: { ...rec } };
    },

    async markSessionArchived(c) {
      const p = c.payload || {};
      const sessionId = clean(p.session_id) || c.agent?.id || '';
      if (!sessionId) throw new HubError('需要指定会话', 'session/missing', 400);
      const rec = this.sessionRecord(c.state, sessionId);
      if (!rec) return { archived: false, reason: 'not-recorded' };
      const archived = p.archived !== false && p.archived !== 'false';
      rec.archivedAt = archived ? (rec.archivedAt || nowIso()) : null;
      rec.updatedAt = nowIso();
      this.log(c.state, c, {
        type: 'session',
        action: archived ? 'archived' : 'restored',
        level: 'detail',
        label: archived ? '会话 · 归档' : '会话 · 恢复',
        title: `${archived ? '归档' : '恢复'}会话 ${shortSession(sessionId)}`,
        description: archived ? '归档后不再追加新内容，已有记录/关联/私有记忆保留。' : '会话重新可用',
        sessionId,
        actor: { kind: 'system', label: '会话桥' },
      });
      return { session: { ...rec } };
    },

    // ---------------------------------------------------------------- session memories
    sessionSummaryContent(state, sessionId, opts = {}) {
      const rec = this.sessionRecord(state, sessionId);
      if (!rec) return null;
      const notes = (state.sessionMemories || [])
        .filter((m) => m.sessionId === sessionId && !m.archivedAt && m.kind !== 'summary')
        .slice()
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const taskIds = [];
      for (const link of (state.sessionLinks || [])) {
        if (link.sessionId === sessionId && link.targetType === 'task' && !taskIds.includes(link.targetId)) taskIds.push(link.targetId);
      }
      const tasks = taskIds.map((id) => this.findTask(state, id)).filter(Boolean);
      const target = clean(opts.targetTaskId) ? this.findTask(state, opts.targetTaskId) : null;
      const lines = [];
      const pushSection = (heading, items) => {
        lines.push(heading);
        items.forEach((item, index) => lines.push(`${index + 1}. ${item}`));
        lines.push('');
      };

      if (target) {
        // 任务提交时生成的摘要只服务这次提交：目标任务的笔记 + 少量未归属任务的笔记。
        // 未归属任务的笔记必须是在这项任务开始之后写下的，避免把会话早期的旧笔记带进来。
        const taskStartedAt = String(target.createdAt || '');
        const candidates = notes
          .filter((note) => note.targetTaskId === target.id)
          .concat(notes.filter((note) => !note.targetTaskId && (!taskStartedAt || String(note.updatedAt || note.createdAt || '') >= taskStartedAt)));
        const pickedNotes = [];
        for (const note of candidates) {
          if (pickedNotes.length >= 2) break;
          if (!pickedNotes.includes(note)) pickedNotes.push(note);
        }
        const result = target.result || {};
        const overview = [
          `任务「${target.title}」已提交，当前状态：${TASK_STATUS_LABELS[target.status] || target.status}。`,
        ];
        if (result.summary) overview.push(`结果：${truncate(result.summary, 300)}`);
        else overview.push('任务已提交结果，暂无结果摘要。');
        if (result.changes) overview.push(`改动：${truncate(result.changes, 220)}`);
        const keyPoints = [];
        if (result.tests) keyPoints.push(`验证：${truncate(result.tests, 220)}`);
        for (const note of pickedNotes.filter((item) => item.kind !== 'todo')) keyPoints.push(memoryPoint(note));
        if (keyPoints.length === 0) keyPoints.push('本次任务没有补充的私有笔记。');
        const next = [];
        if (result.nextSteps) next.push(truncate(result.nextSteps, 260));
        if (result.risks) next.push(`风险 / 待确认：${truncate(result.risks, 220)}`);
        for (const note of pickedNotes.filter((item) => item.kind === 'todo')) next.push(memoryPoint(note));
        if (next.length === 0) next.push('等待验收并处理可能的修改意见。');
        pushSection('本轮概要', overview);
        pushSection('关键点', keyPoints.slice(0, 4));
        pushSection('下一步', next.slice(0, 4));
        return {
          title: clipTitle(`任务摘要：${target.title}`),
          content: lines.join('\n').trim().slice(0, SESSION_SUMMARY_MAX_CHARS),
          targetTaskId: target.id,
        };
      }

      if (notes.length === 0 && tasks.length === 0) return null;
      const activeTasks = tasks.filter((task) => !task.archivedAt && !ENDED_TASK_STATUS.has(task.status));
      const unarchivedTasks = tasks.filter((task) => !task.archivedAt);
      const focusPool = activeTasks.length > 0 ? activeTasks : (unarchivedTasks.length > 0 ? unarchivedTasks : tasks);
      const focusTasks = focusPool
        .slice()
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, activeTasks.length > 0 ? 3 : 2);
      const focusIds = new Set(focusTasks.map((task) => task.id));
      const relatedNotes = notes.filter((note) => !note.targetTaskId || focusIds.has(note.targetTaskId));
      const pickedNotes = relatedNotes.slice(0, 3);
      const overview = [];
      if (focusTasks.length > 0) {
        for (const task of focusTasks) {
          const label = activeTasks.length > 0 ? '当前任务' : (task.archivedAt ? '已归档任务' : '最近任务');
          overview.push(`${label}「${task.title}」：${TASK_STATUS_LABELS[task.status] || task.status}${task.archivedAt ? '（已归档）' : ''}`);
        }
      } else {
        overview.push(`会话「${rec.title || '未命名会话'}」：暂无关联任务。`);
      }
      const keyPoints = [];
      for (const note of pickedNotes.filter((item) => item.kind !== 'todo')) keyPoints.push(memoryPoint(note));
      if (keyPoints.length === 0) keyPoints.push('本会话暂时没有另外记录的私有要点。');
      const next = [];
      for (const task of focusTasks) {
        if (!task.archivedAt && !ENDED_TASK_STATUS.has(task.status)) next.push(taskNextAction(task));
      }
      for (const note of pickedNotes.filter((item) => item.kind === 'todo')) next.push(memoryPoint(note));
      if (next.length === 0) next.push('暂无待处理项；可把有价值的要点提炼为项目记忆。');
      pushSection('本轮概要', overview);
      pushSection('关键点', keyPoints.slice(0, 4));
      pushSection('下一步', next.slice(0, 4));
      const primary = focusTasks[0] || null;
      const recTitle = clean(rec.title);
      let base;
      if (activeTasks.length > 0 && primary) base = primary.title;
      else if (recTitle && !/^会话\s*/i.test(recTitle)) base = recTitle;
      else if (primary) base = primary.title;
      else base = '当前工作';
      return {
        title: clipTitle(`会话摘要：${base}`),
        content: lines.join('\n').trim().slice(0, SESSION_SUMMARY_MAX_CHARS),
        targetTaskId: primary ? primary.id : null,
      };
    },

    createSessionSummaryCandidate(c, opts = {}) {
      const state = c.state;
      const sessionId = clean(opts.sessionId) || c.agent?.id || c.sessionId || '';
      if (!sessionId) return { created: false, already: false, reason: 'no-session' };
      const rec = this.sessionRecord(state, sessionId);
      if (!rec) return { created: false, already: false, reason: 'not-recorded' };
      const planned = this.sessionSummaryContent(state, sessionId, opts);
      if (!planned) {
        if (opts.allowEmpty) return { created: false, already: false, reason: 'empty' };
        throw new HubError('当前会话还没有私有笔记或关联任务，没有可总结的内容。', 'session/summary-empty', 400);
      }
      const content = planned.content;
      const existing = (state.sessionMemories || []).find(
        (m) => m.sessionId === sessionId && m.kind === 'summary' && !m.archivedAt && m.content === content,
      );
      if (existing) {
        return { memory: { ...existing }, created: false, already: true, brief: this.sessionMemoryBrief(state, sessionId) };
      }
      const targetTaskId = planned.targetTaskId || clean(opts.targetTaskId) || null;
      const now = nowIso();
      const memory = {
        id: store.nextId(state, 'SM'),
        sessionId,
        kind: 'summary',
        title: planned.title,
        content,
        targetTaskId,
        sharedToTaskId: null,
        sharedAt: null,
        candidateMemoryId: null,
        inheritedFrom: null,
        inheritedFromMemoryId: null,
        sourceTurn: rec.lastTurn || null,
        autoSummary: Boolean(opts.auto),
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      state.sessionMemories.push(memory);
      rec.updatedAt = now;
      this.log(state, c, {
        type: 'session',
        action: 'summary',
        level: 'detail',
        label: '会话 · 摘要候选',
        title: `生成会话摘要候选 ${memory.id}：${memory.title}`,
        description: opts.auto && targetTaskId
          ? '任务提交时生成，聚焦本次任务、相关私有笔记与结果；仅本会话可见，未自动共享或提议。'
          : '按当前或最近的任务与私有笔记整理；仅本会话可见，未自动共享或提议。',
        sessionId,
        taskId: targetTaskId || undefined,
        actor: opts.actor || undefined,
      });
      return { memory: { ...memory }, created: true, already: false, brief: this.sessionMemoryBrief(state, sessionId) };
    },

    async summarizeSession(c) {
      const p = c.payload || {};
      const sid = this.actorSessionId(c, p);
      await this.sessionInWorkspace(c, sid);
      const result = this.createSessionSummaryCandidate(c, { sessionId: sid, auto: false });
      return { ...result, sessionId: sid };
    },

    async addSessionMemory(c) {
      const p = c.payload;
      const sid = this.actorSessionId(c, p);
      if (c.agent) await this.sessionInWorkspace(c, sid);
      else await this.sessionInWorkspace(c, sid);
      const state = c.state;
      const content = clean(p.content);
      if (!content) throw new HubError('会话记忆内容不能为空', 'session-memory/content-required', 400);
      if (content.length > 8000) throw new HubError('会话记忆内容过长（最多 8000 字）', 'session-memory/too-long', 400);
      const kind = clean(p.kind).toLowerCase() || 'note';
      if (!Object.prototype.hasOwnProperty.call(SESSION_MEMORY_KINDS, kind)) {
        throw new HubError(`会话记忆类型必须是 ${Object.keys(SESSION_MEMORY_KINDS).join(' / ')}`, 'session-memory/invalid-kind', 400);
      }
      let targetTask = null;
      let targetTaskId = null;
      if (clean(p.task_id)) {
        targetTask = this.requireTask(state, p.task_id);
        targetTaskId = targetTask.id;
      }
      const titleInput = clean(p.title);
      if (titleInput.length > SESSION_MEMORY_TITLE_MAX) throw new HubError(`会话记忆标题过长（最多 ${SESSION_MEMORY_TITLE_MAX} 字）`, 'session-memory/title-too-long', 400);
      const title = deriveSessionMemoryTitle({ kind, content, title: titleInput }, targetTask);
      const rec = this.sessionRecord(state, sid) || this.ensureSessionRecord(state, sid, { workspaceId: c.ws.id, source: 'memory' });
      const now = nowIso();
      const memory = {
        id: store.nextId(state, 'SM'),
        sessionId: sid,
        kind,
        title,
        content,
        targetTaskId,
        sharedToTaskId: null,
        sharedAt: null,
        candidateMemoryId: null,
        inheritedFrom: null,
        inheritedFromMemoryId: null,
        sourceTurn: rec.lastTurn || null,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      state.sessionMemories.push(memory);
      rec.updatedAt = now;
      this.log(state, c, {
        type: 'session',
        action: 'memory-added',
        level: 'detail',
        label: '会话 · 私有记忆',
        title: `${sid} 添加私有记忆 ${memory.id}：${memory.title}`,
        description: truncate(content, 400),
        sessionId: sid,
        taskId: targetTaskId || undefined,
      });
      return { memory: { ...memory }, brief: this.sessionMemoryBrief(state, sid) };
    },

    async proposeSessionMemory(c) {
      const p = c.payload;
      const sid = this.actorSessionId(c, p);
      if (c.agent) await this.sessionInWorkspace(c, sid);
      const state = c.state;
      const note = (state.sessionMemories || []).find((m) => m.id === String(p.id || '').toUpperCase() && m.sessionId === sid);
      if (!note) throw new HubError('找不到当前会话的这条私有记忆', 'session-memory/not-found', 404);
      if (note.archivedAt) throw new HubError('会话记忆已归档，不能提议', 'session-memory/archived', 400);
      if (note.candidateMemoryId) {
        const existing = state.memories.find((m) => m.id === note.candidateMemoryId);
        if (existing) return { memory: this.compactProjectMemory(existing), already: true, note: { ...note } };
      }
      const kindRaw = clean(p.kind).toLowerCase() || 'decision';
      if (!PROJECT_MEMORY_KINDS.includes(kindRaw)) throw new HubError(`记忆类型必须是 ${PROJECT_MEMORY_KINDS.join(' / ')}`, 'memory/invalid-kind', 400);
      const title = clean(p.title) || this.sessionMemoryTitle(state, note);
      if (!title) throw new HubError('记忆标题不能为空', 'memory/title-required', 400);
      const content = clean(p.content) || note.content;
      const scope = clean(p.scope) === 'module' ? 'module' : 'workspace';
      let moduleId = null;
      if (scope === 'module') {
        moduleId = this.resolveModuleId(state, p.module_id);
        if (!moduleId) throw new HubError('模块范围的记忆需要指定模块', 'memory/module-required', 400);
      }
      const rec = this.sessionRecord(state, sid);
      const projectTaskId = note.targetTaskId || null;
      const task = projectTaskId ? this.findTask(state, projectTaskId) : null;
      const memory = this.newProjectMemory(state, {
        kind: kindRaw,
        title,
        content,
        scope,
        moduleId,
        tags: ['会话记忆'],
        status: 'candidate',
        sourceSessionId: sid,
        sourceTaskId: task?.id || null,
        sourceRequirementId: task?.requirementId || null,
        sourceTurn: note.sourceTurn || rec?.lastTurn || null,
        sourceSessionMemoryId: note.id,
      });
      note.candidateMemoryId = memory.id;
      note.updatedAt = nowIso();
      this.log(state, c, {
        type: 'memory',
        action: 'candidate',
        level: 'key',
        label: '记忆 · 候选',
        title: `由会话记忆 ${note.id} 生成候选 ${memory.id}：${memory.title}`,
        description: truncate(memory.content, 500),
        memoryId: memory.id,
        sessionId: sid,
        taskId: memory.sourceTaskId || undefined,
        requirementId: memory.sourceRequirementId || undefined,
      });
      return { memory: this.compactProjectMemory(memory), note: { ...note }, brief: this.sessionMemoryBrief(state, sid) };
    },

    async shareSessionMemory(c) {
      const p = c.payload;
      const sid = this.actorSessionId(c, p);
      if (c.agent) await this.sessionInWorkspace(c, sid);
      const state = c.state;
      const note = (state.sessionMemories || []).find((m) => m.id === String(p.id || '').toUpperCase() && m.sessionId === sid);
      if (!note) throw new HubError('找不到当前会话的这条私有记忆', 'session-memory/not-found', 404);
      if (note.archivedAt) throw new HubError('会话记忆已归档，不能共享', 'session-memory/archived', 400);
      const task = this.requireTask(state, p.task_id || note.targetTaskId);
      const role = this.sessionRoleInTask(task, sid);
      if (!role) throw new HubError('只有该任务的执行者或协作者可以把会话笔记共享到任务', 'task/note-forbidden', 403);
      if (note.sharedToTaskId) {
        return { memory: { ...note }, already: true, taskId: task.id };
      }
      const taskNote = this.appendTaskNoteRecord(state, {
        task, authorSessionId: sid, authorRole: role, content: note.content, fromSessionMemoryId: note.id, actor: c.actor || c.agent,
      });
      note.sharedToTaskId = task.id;
      note.sharedAt = taskNote.createdAt;
      note.updatedAt = taskNote.createdAt;
      this.log(state, c, {
        type: 'session',
        action: 'shared',
        level: 'key',
        label: '会话 · 共享到任务',
        title: `会话记忆 ${note.id} 共享到 ${task.id}`,
        description: truncate(note.content, 400),
        sessionId: sid,
        taskId: task.id,
      });
      return { memory: { ...note }, note: { ...taskNote }, brief: this.sessionMemoryBrief(state, sid) };
    },

    appendTaskNoteRecord(state, { task, authorSessionId, authorRole, content, fromSessionMemoryId = null, actor }) {
      const now = nowIso();
      const note = {
        id: store.nextId(state, 'TN'),
        taskId: task.id,
        authorSessionId: authorSessionId || null,
        authorRole: authorRole || 'user',
        authorLabel: actor?.label || null,
        content,
        fromSessionMemoryId: fromSessionMemoryId || null,
        createdAt: now,
        updatedAt: now,
      };
      state.taskNotes.push(note);
      task.updatedAt = now;
      return note;
    },

    // ---------------------------------------------------------------- task shared notes / collaborators
    async addTaskNote(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      const content = clean(p.content);
      if (!content) throw new HubError('共享笔记内容不能为空', 'task-note/content-required', 400);
      if (content.length > 8000) throw new HubError('共享笔记内容过长（最多 8000 字）', 'task-note/too-long', 400);
      let sid = c.agent?.id || clean(p.session_id) || '';
      let role = 'user';
      if (sid) {
        if (c.agent) await this.sessionInWorkspace(c, sid);
        role = this.sessionRoleInTask(task, sid);
        if (!role) throw new HubError('只有该任务的执行者或协作者可以补充共享笔记', 'task/note-forbidden', 403);
        this.ensureSessionRecord(state, sid, { workspaceId: c.ws.id, source: 'task' });
      } else if (c.agent?.id) {
        sid = c.agent.id;
        role = this.sessionRoleInTask(task, sid);
        if (!role) throw new HubError('只有该任务的执行者或协作者可以补充共享笔记', 'task/note-forbidden', 403);
      }
      const note = this.appendTaskNoteRecord(state, { task, authorSessionId: sid || null, authorRole: role, content, actor: c.actor || c.agent });
      this.log(state, c, {
        type: 'task',
        action: 'note-added',
        level: 'detail',
        label: '任务 · 共享笔记',
        title: `${task.id} 新增共享笔记 ${note.id}`,
        description: truncate(content, 400),
        taskId: task.id,
        sessionId: sid || undefined,
      });
      if (sid) return { note: { ...note }, brief: this.sessionMemoryBrief(state, sid) };
      return { note: { ...note } };
    },

    async addTaskCollaborator(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      const sessionId = clean(p.session_id);
      if (!sessionId) throw new HubError('需要指定协作者会话（session_id）', 'task/session-required', 400);
      if (task.executor?.sessionId === sessionId) throw new HubError('该会话已经是任务执行者', 'task/already-executor', 400);
      if (c.agent) {
        if (!task.executor || task.executor.sessionId !== c.agent.id) throw new HubError('只有执行者或用户可以把会话加入协同', 'task/collaborator-forbidden', 403);
      } else if (c.actor?.kind !== 'user') {
        throw new HubError('只有执行者或用户可以把会话加入协同', 'task/collaborator-forbidden', 403);
      }
      await this.sessionInWorkspace(c, sessionId);
      task.collaborators = Array.isArray(task.collaborators) ? task.collaborators : [];
      if (task.collaborators.some((x) => x.sessionId === sessionId)) return { task: this.compactTask(state, task), already: true };
      const now = nowIso();
      task.collaborators.push({ sessionId, addedAt: now, addedBy: c.agent?.id || null });
      task.updatedAt = now;
      this.ensureSessionRecord(state, sessionId, { workspaceId: c.ws.id, source: 'collaborator' });
      this.ensureSessionLink(state, sessionId, 'task', task.id, 'collaborator', { turn: null, source: 'user' });
      this.log(state, c, {
        type: 'task',
        action: 'collaborator-added',
        level: 'key',
        label: '任务 · 加入协同',
        title: `会话 ${shortSession(sessionId)} 加入 ${task.id} 协作`,
        description: '可补充任务共享笔记；不可提交结果',
        taskId: task.id,
        sessionId,
      });
      return { task: this.compactTask(state, task), collaborator: { sessionId } };
    },

    async removeTaskCollaborator(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      const sessionId = clean(p.session_id);
      if (!sessionId) throw new HubError('需要指定协作者会话（session_id）', 'task/session-required', 400);
      if (c.agent && (!task.executor || task.executor.sessionId !== c.agent.id)) throw new HubError('只有执行者或用户可以移出协作者', 'task/collaborator-forbidden', 403);
      task.collaborators = (task.collaborators || []).filter((x) => x.sessionId !== sessionId);
      const link = this.sessionLinkRecord(state, sessionId, 'task', task.id);
      if (link && link.relation === 'collaborator') {
        state.sessionLinks = state.sessionLinks.filter((l) => l !== link);
      }
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'collaborator-removed',
        level: 'detail',
        label: '任务 · 移出协同',
        title: `会话 ${shortSession(sessionId)} 移出 ${task.id} 协作`,
        taskId: task.id,
        sessionId,
      });
      return { task: this.compactTask(state, task) };
    },

    // ---------------------------------------------------------------- create/claim work from a session (C and B)
    async registerWorkForSession(c, opts = {}) {
      const state = c.state;
      const sid = clean(opts.sessionId);
      if (!sid) throw new HubError('需要指定会话', 'session/missing', 400);
      if (!c.agent || c.agent.id !== sid) await this.sessionInWorkspace(c, sid);
      const targetAgent = c.agent && c.agent.id === sid ? c.agent : (this.ctx.agents?.get?.(sid) || null);
      const actor = targetAgent ? await this.actorForAgent(targetAgent) : (c.actor || { kind: 'user', label: '你' });
      const rec = this.sessionRecord(state, sid) || this.ensureSessionRecord(state, sid, { workspaceId: c.ws.id, source: opts.trigger || 'ui' });
      const sourceTurn = Number.isFinite(Number(opts.turn)) ? Number(opts.turn) : (rec.lastTurn || rec.turnCount || null);
      const base = {
        ...c,
        state,
        payload: c.payload,
        agent: targetAgent,
        sessionId: sid,
        actor,
        notifications: c.notifications || [],
        warnings: c.warnings || [],
        ws: c.ws,
        settings: c.settings,
      };
      let requirementId = opts.requirementId || null;
      let newRequirementId = null;
      if (requirementId) {
        const req = this.requireRequirement(state, requirementId);
        if (!['confirmed', 'active'].includes(req.status)) {
          throw new HubError(`需求 ${req.id} 当前是「${req.status}」，只有已确认或进行中的需求才能关联任务`, 'task/requirement-state', 400);
        }
      }
      if (opts.newRequirementTitle) {
        const reqC = { ...base, payload: { title: opts.newRequirementTitle, description: opts.newRequirementDescription || '', priority: opts.requirementPriority || 'P2', source_session_id: sid } };
        const createdReq = await this.createRequirement(reqC);
        const reqId = createdReq.requirement.id;
        await this.confirmRequirement({ ...reqC, payload: { id: reqId } });
        await this.startRequirement({ ...reqC, payload: { id: reqId } });
        requirementId = reqId;
        newRequirementId = reqId;
      }
      const title = clean(opts.title);
      if (!title) throw new HubError('任务标题不能为空', 'task/title-required', 400);
      const createPayload = {
        title,
        description: clean(opts.description),
        type: clean(opts.type) || 'feature',
        priority: clean(opts.priority) || 'P2',
        size: clean(opts.size) || 'M',
        requirement_id: requirementId || null,
        source_session_id: sid,
        acceptance_steps: opts.acceptanceSteps,
        acceptance_note: opts.acceptanceNote,
      };
      const created = await this.createTask({ ...base, payload: createPayload });
      const task = this.findTask(state, created.task.id);
      task.sourceTurn = sourceTurn;
      task.sourceSessionTitle = rec.title;
      const claimed = await this.claimTask({ ...base, payload: { id: task.id, session_id: sid } });
      return {
        task: claimed.task,
        requirementId: requirementId || null,
        newRequirementId,
        sessionId: sid,
        sourceTurn,
        record: { ...rec },
        brief: this.sessionMemoryBrief(state, sid),
      };
    },

    async registerSessionTask(c) {
      const p = c.payload;
      const sessionId = clean(p.session_id) || c.agent?.id || c.sessionId;
      if (!sessionId) throw new HubError('需要指定会话', 'session/missing', 400);
      if (c.agent && c.agent.id !== sessionId) throw new HubError('只能为当前会话登记工作', 'session/other-session', 403);
      return this.registerWorkForSession(c, {
        sessionId,
        title: clean(p.title),
        description: clean(p.description),
        type: clean(p.type) || 'feature',
        priority: clean(p.priority) || 'P2',
        size: clean(p.size) || 'M',
        requirementId: clean(p.requirement_id) || null,
        newRequirementTitle: clean(p.new_requirement_title) || '',
        newRequirementDescription: clean(p.new_requirement_description) || '',
        turn: p.turn,
        trigger: 'c',
      });
    },

    async bridgeAutoTask(c) {
      const state = c.state;
      const p = c.payload;
      const sid = clean(p.session_id) || c.agent?.id || '';
      if (!sid) return { skipped: 'no-session' };
      if (store.getWorkspaceMode(c.ws.id) !== 'auto') return { skipped: 'not-auto' };
      const rec = this.sessionRecord(state, sid);
      if (!rec || rec.ignored || rec.archivedAt || rec.tracked === false) return { skipped: 'not-tracked' };
      if (rec.isFork) return { skipped: 'fork' };
      if (this.isHubDispatchedSession(state, sid)) return { skipped: 'hub-dispatched' };
      if (c.agent && !this.isTrackableAgent(c.agent)) return { skipped: 'not-trackable' };
      if (this.hasWorkTaskLink(state, sid)) return { skipped: 'already-linked' };
      const title = clean(p.title) || truncate(rec.lastMessage || rec.title || '会话自动登记', 60);
      return this.registerWorkForSession(c, {
        sessionId: sid,
        title,
        description: clean(p.description) || rec.lastMessage || '',
        type: 'feature',
        priority: 'P2',
        size: 'M',
        turn: rec.lastTurn,
        trigger: 'b',
      });
    },

    // ---------------------------------------------------------------- fork inheritance
    forkPrefixHash(session, count) {
      if (!session || typeof session.snapshotEvents !== 'function' || count <= 0) return null;
      try {
        const events = session.snapshotEvents(0, count);
        if (!Array.isArray(events) || events.length !== count) return null;
        return crypto.createHash('sha1').update(JSON.stringify(events)).digest('hex');
      } catch {
        return null;
      }
    },

    async resolveForkLink(c) {
      const state = c.state;
      const p = c.payload || {};
      const childId = clean(p.session_id) || c.agent?.id || '';
      if (!childId) throw new HubError('需要 Fork 子会话 id', 'session/missing', 400);
      const childAgent = this.ctx.agents?.get?.(childId) || (c.agent?.id === childId ? c.agent : null);
      const childRec = this.sessionRecord(state, childId);
      if (!childRec) return { linked: false, reason: 'child-not-recorded' };
      if (childRec.forkOf) return { linked: true, already: true, forkOf: childRec.forkOf };
      if (!childRec.isFork) return { linked: false, reason: 'not-fork' };
      if (!childAgent) return { linked: false, reason: 'child-agent-unavailable' };
      childRec.forkResolveAttempts = (Number(childRec.forkResolveAttempts) || 0) + 1;
      let parentId = clean(p.parent_session_id) || null;
      const manualParent = Boolean(parentId);
      if (!parentId) {
        const count = Number(childAgent.session?.inheritedEventCount) || 0;
        if (count <= 0) return { linked: false, reason: 'no-inherited-events', attempts: childRec.forkResolveAttempts };
        const childHash = this.forkPrefixHash(childAgent.session, count);
        if (!childHash) return { linked: false, reason: 'no-prefix-access', attempts: childRec.forkResolveAttempts };
        const matched = [];
        for (const candidate of state.sessionRecords) {
          if (candidate.id === childId) continue;
          const live = this.ctx.agents?.get?.(candidate.id);
          if (!live) continue;
          const hash = this.forkPrefixHash(live.session, count);
          if (hash && hash === childHash) matched.push(candidate.id);
        }
        if (matched.length === 0) return { linked: false, reason: 'parent-not-found', attempts: childRec.forkResolveAttempts };
        if (matched.length > 1) return { linked: false, reason: 'parent-ambiguous', candidates: matched, attempts: childRec.forkResolveAttempts };
        parentId = matched[0];
      }
      const parentRec = this.sessionRecord(state, parentId);
      if (!parentRec) throw new HubError('找不到 Fork 来源会话的台账记录；父会话必须已被任务中心记录。', 'session/fork-parent-not-found', 404);
      if (parentId === childId) throw new HubError('Fork 来源不能是自身', 'session/fork-self', 400);
      const now = nowIso();
      const parentMemories = (state.sessionMemories || []).filter((m) => m.sessionId === parentId && !m.archivedAt);
      const copied = [];
      for (const mem of parentMemories) {
        const copy = {
          ...mem,
          id: store.nextId(state, 'SM'),
          sessionId: childId,
          inheritedFrom: parentId,
          inheritedFromMemoryId: mem.id,
          candidateMemoryId: null,
          sharedToTaskId: null,
          sharedAt: null,
          createdAt: now,
          updatedAt: now,
          archivedAt: null,
        };
        state.sessionMemories.push(copy);
        copied.push(copy.id);
      }
      let inheritedLinks = 0;
      for (const link of (state.sessionLinks || []).filter((l) => l.sessionId === parentId && l.active !== false)) {
        const added = this.ensureSessionLink(state, childId, link.targetType, link.targetId, 'inherited', {
          turn: link.anchorTurn ?? null,
          source: 'fork',
          inheritedFromRelation: link.relation,
        });
        if (added) inheritedLinks += 1;
      }
      childRec.forkOf = parentId;
      childRec.forkResolvedBy = manualParent ? 'manual' : 'auto';
      childRec.isFork = true;
      childRec.forkLinkedAt = now;
      childRec.forkInheritedMemoryCount = copied.length;
      childRec.forkInheritedLinkCount = inheritedLinks;
      childRec.updatedAt = now;
      this.log(state, c, {
        type: 'session',
        action: 'fork-inherited',
        level: 'key',
        label: '会话 · Fork 继承',
        title: `Fork 会话 ${shortSession(childId)} 继承自 ${shortSession(parentId)}`,
        description: `${manualParent ? '人工确认父会话' : '自动识别父会话'}；私有会话记忆副本 ${copied.length} 条；任务/需求只读关联 ${inheritedLinks} 项；不继承执行权`,
        sessionId: childId,
        actor: { kind: 'system', label: '会话桥' },
      });
      return {
        linked: true,
        forkOf: parentId,
        resolvedBy: manualParent ? 'manual' : 'auto',
        copiedMemoryIds: copied,
        inheritedLinks,
        brief: this.sessionMemoryBrief(state, childId),
      };
    },
  });
}
