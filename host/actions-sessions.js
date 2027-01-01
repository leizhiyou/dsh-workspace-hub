import * as store from './store.js';
import { normalizeSharedNoteFormat, noteText } from './note-format.js';
import crypto from 'node:crypto';
import {
  SESSION_MEMORY_KINDS,
  SESSION_LINK_RELATIONS,
  TASK_STATUS_LABELS,
  REQUIREMENT_STATUS_LABELS,
  MEMORY_KINDS,
  PROJECT_MEMORY_KINDS,
  TASK_NOTE_VISIBILITIES,
  TASK_NOTE_SOURCES,
  taskNoteVisibility,
  taskNoteSource,
  taskNoteVisibleToSession,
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
const PROGRESS_WAIT_STATUS_LABELS = { waiting: '等待中', satisfied: '条件已满足（待唤醒或唤醒失败）', woken: '已唤醒', cancelled: '已取消' };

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
      const pendingInvites = [];
      const pendingWatches = [];
      const myWaits = [];
      for (const task of state.tasks || []) {
        if (task.archivedAt) continue;
        for (const invite of task.collaborationInvites || []) {
          if (invite.sessionId === sessionId && invite.status === 'pending') pendingInvites.push({ task, invite });
        }
        for (const watch of task.collaborationWatches || []) {
          if (watch.sessionId === sessionId && watch.status === 'watching') pendingWatches.push({ task, watch });
        }
        for (const wait of task.collaborationWaits || []) {
          if (wait.sessionId === sessionId && ['waiting', 'satisfied'].includes(wait.status)) myWaits.push({ task, wait });
        }
      }
      if (pendingInvites.length > 0) {
        lines.push('待回复的协同邀请（接受前只看摘要，不含共享笔记 / 任务记忆正文）：');
        for (const { task, invite } of pendingInvites.slice(0, 8)) {
          lines.push(`- 邀请 ${invite.id}：${task.id}「${task.title}」；状态：${TASK_STATUS_LABELS[task.status] || task.status}；邀请方：${invite.invitedByLabel || '用户'}；原因：${invite.reason || '未填写'}；任务目标摘要：${truncate(task.description, 240) || '（未填写描述）'}。接受用 hub_task action=accept_invite task_id=${task.id} invite_id=${invite.id}；拒绝用 action=decline_invite 并填写 reason。接受后才可查看共享笔记和任务记忆。`);
        }
      }
      if (pendingWatches.length > 0) {
        lines.push('已登记待协同（任务有执行者后系统会自动补发邀请；当前不展示共享笔记 / 任务记忆正文）：');
        for (const { task, watch } of pendingWatches.slice(0, 8)) {
          lines.push(`- 待协同 ${watch.id}：${task.id}「${task.title}」；当前状态：${TASK_STATUS_LABELS[task.status] || task.status}；登记原因：${watch.reason || '未填写'}。`);
        }
      }
      if (myWaits.length > 0) {
        lines.push('本会话登记的协作等待（等待期间保持空闲即可，不轮询、不会自动超时；条件满足后 Hub 会发送一次唤醒消息）：');
        for (const { task, wait } of myWaits.slice(0, 8)) {
          const signals = new Map((task.collaborationSignals || []).map((signal) => [signal.key, signal]));
          const conditions = (wait.conditions || []).map((key) => {
            const signal = signals.get(key);
            return `「${signal?.title || key}」${signal?.status === 'reached' ? '已到达' : '未到达'}`;
          });
          const stateLabel = wait.status === 'waiting'
            ? '等待中'
            : `条件已满足但尚未成功唤醒${wait.wakeError ? `：${wait.wakeError}` : ''}（可让用户或执行者 retry_wake，或 cancel_wait）`;
          lines.push(`- 等待 ${wait.id}：${task.id}「${task.title}」；状态：${stateLabel}；条件（${wait.mode === 'any' ? '任一到达' : '全部到达'}）：${conditions.join('、')}${wait.resumeHint ? `；继续提示：${wait.resumeHint}` : ''}。条件满足前不要重复查询进度；收到唤醒后从继续提示处接着做。`);
        }
      }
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
          const role = this.sessionRoleInTask(task, sessionId);
          const restricted = !role && (
            (task.collaborationInvites || []).some((invite) => invite.sessionId === sessionId)
            || (task.collaborationWatches || []).some((watch) => watch.sessionId === sessionId)
          );
          const hasPendingInvite = (task.collaborationInvites || []).some((invite) => invite.sessionId === sessionId && invite.status === 'pending');
          const hasPendingWatch = (task.collaborationWatches || []).some((watch) => watch.sessionId === sessionId && watch.status === 'watching');
          const tm = (state.taskMemories || []).find((m) => m.taskId === task.id);
          lines.push(`- ${task.id}「${task.title}」状态：${TASK_STATUS_LABELS[task.status] || task.status}；会话角色：${sessionTaskRoleLabel(link, task)}${task.requirementId ? '；需求 ' + task.requirementId : ''}`);
          if (restricted) {
            if (hasPendingInvite) lines.push('  协同邀请待回复：接受前不展示共享笔记与任务记忆正文。');
            else if (hasPendingWatch) lines.push('  已登记待协同：任务有执行者后会补发邀请；当前不展示共享笔记与任务记忆正文。');
          } else {
            if (tm?.content) lines.push(`  任务记忆 ${tm.id}：${truncate(tm.content, 700)}`);
            const visibleNotes = (state.taskNotes || []).filter((n) => {
              if (n.taskId !== task.id) return false;
              if (role === 'executor' || role === 'collaborator') return taskNoteVisibleToSession(n, role, sessionId);
              return ['visible', 'confirmed'].includes(taskNoteVisibility(n));
            }).slice(-6);
            for (const note of visibleNotes) {
              const who = note.authorSessionId ? shortSession(note.authorSessionId) : '你';
              const visibility = taskNoteVisibility(note);
              const source = taskNoteSource(note);
              const label = TASK_NOTE_VISIBILITIES[visibility] || visibility;
              lines.push(`  共享笔记 ${note.id}（${who}，${TASK_NOTE_SOURCES[source] || source}，${label}）：${truncate(note.content, 400)}`);
            }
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

    sessionArchiveDisplayTitle(rec) {
      const title = clean(rec && rec.title);
      return title || `会话 ${shortSession(rec && rec.id)}`;
    },

    buildSessionArchiveSnapshot(state, rec, source, at) {
      const generatedAt = at || nowIso();
      const sourceKey = source === 'backfill' ? 'backfill' : 'archive';
      const sourceLabel = sourceKey === 'backfill' ? '按需补录' : '归档生成';
      const title = this.sessionArchiveDisplayTitle(rec);
      const links = (state.sessionLinks || []).filter((l) => l.sessionId === rec.id && l.active !== false);
      const taskIds = [];
      const reqIds = [];
      for (const link of links) {
        if (link.targetType === 'task' && !taskIds.includes(link.targetId)) taskIds.push(link.targetId);
        if (link.targetType === 'requirement' && !reqIds.includes(link.targetId)) reqIds.push(link.targetId);
      }
      const tasks = taskIds.map((id) => this.findTask(state, id)).filter(Boolean);
      const requirements = reqIds.map((id) => this.findRequirement(state, id)).filter(Boolean);
      for (const task of tasks) {
        if (task.requirementId && !reqIds.includes(task.requirementId)) {
          const req = (state.requirements || []).find((r) => r.id === task.requirementId);
          if (req) { requirements.push(req); reqIds.push(req.id); }
        }
      }
      const taskIndex = tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        statusLabel: TASK_STATUS_LABELS[task.status] || task.status,
        archived: Boolean(task.archivedAt),
        summary: truncate(task.result?.summary || '', 220),
      }));
      const requirementIndex = requirements.map((req) => ({
        id: req.id,
        title: req.title,
        status: req.status,
        statusLabel: REQUIREMENT_STATUS_LABELS[req.status] || req.status,
        archived: Boolean(req.archivedAt),
      }));
      const notes = (state.sessionMemories || [])
        .filter((m) => m.sessionId === rec.id && !m.archivedAt)
        .slice()
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const memoryStatusLabels = { candidate: '待确认', active: '生效中', archived: '已归档', superseded: '已替代' };
      const memoryIndex = notes.map((note) => {
        const candidate = note.candidateMemoryId ? (state.memories || []).find((m) => m.id === note.candidateMemoryId) : null;
        let status = '仅私有';
        if (candidate) status = `已提议项目记忆候选 ${candidate.id}（${memoryStatusLabels[candidate.status] || candidate.status}）`;
        else if (note.candidateMemoryId) status = `已提议项目记忆候选 ${note.candidateMemoryId}`;
        else if (note.sharedToTaskId) status = `已共享到 ${note.sharedToTaskId}`;
        return {
          id: note.id,
          title: this.sessionMemoryTitle(state, note),
          kind: note.kind || 'note',
          status,
          candidateMemoryId: note.candidateMemoryId || null,
          sharedToTaskId: note.sharedToTaskId || null,
          targetTaskId: note.targetTaskId || null,
        };
      });
      const issueNotes = notes.filter((m) => ['question', 'todo'].includes(m.kind)).map((m) => this.sessionMemoryTitle(state, m));
      const decisionNotes = notes.filter((m) => ['decision', 'finding'].includes(m.kind)).map((m) => this.sessionMemoryTitle(state, m));
      const pendingTasks = taskIndex.filter((task) => !['done', 'cancelled', 'failed'].includes(task.status));
      const lines = [];
      lines.push('## 归档快照');
      lines.push(`1. 生成时间：${generatedAt}`);
      lines.push(`2. 来源：${sourceLabel}`);
      lines.push(`3. 会话：${title}`);
      lines.push(`4. 关联：任务 ${taskIndex.length} 个 · 需求 ${requirementIndex.length} 个 · 私有记忆 ${memoryIndex.length} 条`);
      lines.push('');
      lines.push('## 做了什么');
      let seq = 0;
      for (const task of taskIndex) {
        seq += 1;
        lines.push(`${seq}. 任务 ${task.id}「${task.title}」：${task.statusLabel}${task.summary ? '；结果：' + task.summary : ''}`);
      }
      for (const req of requirementIndex) {
        seq += 1;
        lines.push(`${seq}. 需求 ${req.id}「${req.title}」：${req.statusLabel}`);
      }
      if (seq === 0) lines.push('1. 暂无关联任务或需求结果。');
      lines.push('');
      lines.push('## 处理的问题');
      if (issueNotes.length) issueNotes.slice(0, 8).forEach((text, index) => lines.push(`${index + 1}. ${text}`));
      else lines.push('1. 暂无记录待处理的问题。');
      lines.push('');
      lines.push('## 关键决定');
      if (decisionNotes.length) decisionNotes.slice(0, 8).forEach((text, index) => lines.push(`${index + 1}. ${text}`));
      else lines.push('1. 暂无可回看的决定或发现。');
      lines.push('');
      lines.push('## 遗留');
      let pendingSeq = 0;
      for (const task of pendingTasks) {
        pendingSeq += 1;
        lines.push(`${pendingSeq}. 未结束任务 ${task.id}「${task.title}」：${task.statusLabel}`);
      }
      for (const note of notes.filter((m) => ['todo', 'question'].includes(m.kind))) {
        pendingSeq += 1;
        lines.push(`${pendingSeq}. ${this.sessionMemoryTitle(state, note)}`);
      }
      if (pendingSeq === 0) lines.push('1. 暂无遗留项。');
      lines.push('');
      lines.push('## 关联对象');
      if (taskIndex.length || requirementIndex.length) {
        let linkSeq = 0;
        for (const task of taskIndex) {
          linkSeq += 1;
          lines.push(`${linkSeq}. 任务 ${task.id}「${task.title}」：${task.statusLabel}${task.archived ? '（已归档）' : ''}`);
        }
        for (const req of requirementIndex) {
          linkSeq += 1;
          lines.push(`${linkSeq}. 需求 ${req.id}「${req.title}」：${req.statusLabel}${req.archived ? '（已归档）' : ''}`);
        }
      } else {
        lines.push('1. 暂无关联对象。');
      }
      lines.push('');
      lines.push('## 私有记忆清单');
      if (memoryIndex.length) memoryIndex.forEach((mem, index) => lines.push(`${index + 1}. ${mem.id} · ${mem.title} · ${mem.status}`));
      else lines.push('1. 暂无私有记忆。');
      lines.push('');
      lines.push('## 来源索引');
      lines.push('1. 会话台账记录、关联任务/需求、已提议候选与私有记忆清单（仅本会话与用户可见）。');
      lines.push('2. 本快照不自动公开私有记忆正文；归档摘要仅引用来源索引与已获准结论。');
      return {
        id: store.nextId(state, 'AS'),
        sessionId: rec.id,
        createdAt: generatedAt,
        source: sourceKey,
        sourceLabel,
        title,
        content: lines.join('\n'),
        taskIndex,
        requirementIndex,
        issues: issueNotes.slice(0, 12),
        decisions: decisionNotes.slice(0, 12),
        pending: pendingTasks.map((task) => `${task.id}「${task.title}」：${task.statusLabel}`).concat(
          notes.filter((m) => ['todo', 'question'].includes(m.kind)).map((m) => this.sessionMemoryTitle(state, m)),
        ).slice(0, 12),
        memoryIndex,
        summaryCandidateId: null,
      };
    },

    ensureSessionArchiveSnapshot(state, rec, source, at) {
      if (rec.archiveSnapshot) return { snapshot: rec.archiveSnapshot, created: false };
      const snapshot = this.buildSessionArchiveSnapshot(state, rec, source, at);
      rec.archiveSnapshot = snapshot;
      return { snapshot, created: true };
    },

    buildSessionArchiveSummaryPreview(state, rec) {
      const snapshot = rec.archiveSnapshot || null;
      const title = clipTitle(`会话归档摘要：${this.sessionArchiveDisplayTitle(rec)}`, 80);
      const lines = ['## 来源索引'];
      let seq = 0;
      if (snapshot) {
        seq += 1;
        lines.push(`${seq}. 归档快照 ${snapshot.id}（${snapshot.sourceLabel}，${snapshot.createdAt}）。`);
        for (const task of snapshot.taskIndex || []) {
          seq += 1;
          lines.push(`${seq}. 任务 ${task.id}「${task.title}」：${task.statusLabel}`);
        }
        for (const req of snapshot.requirementIndex || []) {
          seq += 1;
          lines.push(`${seq}. 需求 ${req.id}「${req.title}」：${req.statusLabel}`);
        }
      } else {
        lines.push('1. 尚未生成归档快照。');
      }
      lines.push('');
      lines.push('## 已获准结论');
      const conclusions = [];
      for (const memory of (state.memories || [])) {
        if (memory.sourceSessionId === rec.id && memory.status === 'active' && !memory.archivedAt) {
          conclusions.push(`${memory.id}「${memory.title}」：${truncate(memory.content, 180)}`);
        }
      }
      for (const task of snapshot?.taskIndex || []) {
        if (task.status === 'done' && task.summary) conclusions.push(`${task.id}「${task.title}」结果：${task.summary}`);
      }
      if (conclusions.length) conclusions.slice(0, 8).forEach((text, index) => lines.push(`${index + 1}. ${text}`));
      else lines.push('1. 暂无已获准结论，请根据来源索引人工补充，不要直接复制私有记忆正文。');
      lines.push('');
      lines.push('## 遗留与边界');
      // The private snapshot may list private todo/question titles, but a
      // project-memory summary candidate may only cite the task source index
      // and approved conclusions. Derive pending tasks from the task index so
      // old snapshots cannot leak private note titles into the editable preview.
      const pending = (snapshot?.taskIndex || [])
        .filter((task) => task && !['done', 'cancelled', 'failed'].includes(task.status))
        .map((task) => `${task.id}「${task.title}」：${task.statusLabel || task.status}`)
        .slice(0, 6);
      if (pending.length) pending.forEach((text, index) => lines.push(`${index + 1}. ${text}`));
      else lines.push('1. 暂无遗留项；如无需补充可精简内容后创建候选。');
      lines.push(`${pending.length + 1}. 本候选为待确认状态，不自动生效、不覆盖已生效的需求/项目总结；私有记忆正文不在本摘要中。`);
      return { title, content: lines.join('\n').slice(0, SESSION_SUMMARY_MAX_CHARS), snapshotId: snapshot?.id || null };
    },

    async markSessionArchived(c, restoredOnly) {
      const p = c.payload || {};
      const sessionId = clean(p.session_id) || c.agent?.id || '';
      if (!sessionId) throw new HubError('需要指定会话', 'session/missing', 400);
      const rec = this.sessionRecord(c.state, sessionId);
      if (!rec) return { archived: false, reason: 'not-recorded' };
      if (c.agent && c.agent.id !== sessionId) {
        throw new HubError('只能归档或恢复当前会话', 'session/other-session', 403);
      }
      const archived = restoredOnly ? false : (p.archived !== false && p.archived !== 'false');
      const fromHost = p.host_synced === true;
      const registry = this.ctx.workspaceRegistry;
      let hostKnown = fromHost;
      if (!hostKnown && registry) {
        if ((registry.archivedSessionIds || []).includes(sessionId)) hostKnown = true;
        else {
          try {
            hostKnown = Boolean(registry.resolveBySession(sessionId));
          } catch {
            hostKnown = false;
          }
        }
      }
      let hostSynced = fromHost;
      if (!fromHost && hostKnown) {
        try {
          if (archived) {
            if (!(registry.archivedSessionIds || []).includes(sessionId)) {
              if (typeof registry.archiveSession !== 'function') throw new Error('宿主未提供归档接口');
              const hostResult = await registry.archiveSession(sessionId, { stopActivity: true });
              const hostIds = hostResult && Array.isArray(hostResult.archivedSessionIds)
                ? hostResult.archivedSessionIds
                : (registry.archivedSessionIds || null);
              if (Array.isArray(hostIds) && !hostIds.includes(sessionId)) throw new Error('宿主未确认归档状态');
            }
          } else if ((registry.archivedSessionIds || []).includes(sessionId)) {
            if (typeof registry.unarchiveSession !== 'function') throw new Error('宿主未提供恢复接口');
            const hostResult = await registry.unarchiveSession(sessionId);
            const hostIds = hostResult && Array.isArray(hostResult.archivedSessionIds)
              ? hostResult.archivedSessionIds
              : (registry.archivedSessionIds || null);
            if (Array.isArray(hostIds) && hostIds.includes(sessionId)) throw new Error('宿主未确认恢复状态');
          }
          hostSynced = true;
        } catch (error) {
          throw new HubError(
            `${archived ? '归档' : '恢复'}会话失败：${error?.message || error}`,
            archived ? 'session/host-archive-failed' : 'session/host-restore-failed',
            400,
          );
        }
      }
      const wasArchived = Boolean(rec.archivedAt);
      // A bridge restore that was pre-checked outside the workspace lock can
      // arrive after a read-side reconciliation already restored the entry.
      // Inside the lock it is a no-op: keep updatedAt, snapshots and audit
      // events untouched so a restore is recorded exactly once.
      if (!archived && fromHost && !wasArchived) {
        return {
          session: { ...rec },
          snapshot: rec.archiveSnapshot || null,
          snapshotCreated: false,
          hostSynced,
          hostKnown,
          already: true,
        };
      }
      let snapshotCreated = false;
      if (archived) {
        rec.archivedAt = rec.archivedAt || nowIso();
        rec.hostArchived = hostSynced === true;
        if (!wasArchived) {
          const result = this.ensureSessionArchiveSnapshot(c.state, rec, 'archive', rec.archivedAt);
          snapshotCreated = result.created;
        }
      } else {
        rec.archivedAt = null;
        rec.hostArchived = false;
      }
      rec.updatedAt = nowIso();
      this.log(c.state, c, {
        type: 'session',
        action: archived ? 'archived' : 'restored',
        level: 'detail',
        label: archived ? '会话 · 归档' : '会话 · 恢复',
        title: `${archived ? '归档' : '恢复'}会话 ${shortSession(sessionId)}`,
        description: archived
          ? '归档后不再追加新内容，已有记录/关联/私有记忆保留。' + (snapshotCreated ? ' 已生成私有归档快照 ' + rec.archiveSnapshot.id + '。' : '')
          : '会话重新可用；不重开关联任务、不改变项目记忆/候选状态，已有归档快照与提议记录保留。',
        sessionId,
        actor: { kind: 'system', label: '会话桥' },
      });
      return { session: { ...rec }, snapshot: rec.archiveSnapshot || null, snapshotCreated, hostSynced, hostKnown };
    },

    async backfillSessionArchiveSnapshot(c) {
      const p = c.payload || {};
      const sid = this.actorSessionId(c, p);
      if (c.agent) await this.sessionInWorkspace(c, sid);
      const rec = this.sessionRecord(c.state, sid);
      if (!rec) throw new HubError('会话尚未进入任务中心台账', 'session/not-recorded', 404);
      if (!rec.archivedAt) throw new HubError('只有已归档会话可以补录归档快照', 'session/not-archived', 400);
      if (rec.archiveSnapshot) {
        return { session: { ...rec }, snapshot: rec.archiveSnapshot, already: true, created: false };
      }
      const now = nowIso();
      const result = this.ensureSessionArchiveSnapshot(c.state, rec, 'backfill', now);
      rec.updatedAt = now;
      this.log(c.state, c, {
        type: 'session',
        action: 'snapshot-backfilled',
        level: 'detail',
        label: '会话 · 归档快照补录',
        title: `${shortSession(sid)} 按需补录归档快照 ${result.snapshot.id}`,
        description: '按需补录一份仅本会话与用户可见的私有归档快照；不创建项目记忆候选，不覆盖已有快照。',
        sessionId: sid,
      });
      return { session: { ...rec }, snapshot: result.snapshot, already: false, created: true };
    },

    async proposeSessionArchiveSummary(c) {
      const p = c.payload || {};
      const sid = this.actorSessionId(c, p);
      if (c.agent) await this.sessionInWorkspace(c, sid);
      const state = c.state;
      const rec = this.sessionRecord(state, sid);
      if (!rec) throw new HubError('会话尚未进入任务中心台账', 'session/not-recorded', 404);
      if (!rec.archivedAt) throw new HubError('只有已归档会话可以提议归档摘要', 'session/not-archived', 400);
      const snapshot = rec.archiveSnapshot;
      if (!snapshot) throw new HubError('旧归档尚未生成归档快照，请先按需补录归档快照', 'session/snapshot-required', 400);
      if (snapshot.summaryCandidateId) {
        const existing = (state.memories || []).find((m) => m.id === snapshot.summaryCandidateId);
        if (existing) {
          return { memory: this.compactProjectMemory(existing), snapshot, already: true, session: { ...rec } };
        }
      }
      const kindRaw = clean(p.kind).toLowerCase() || 'summary';
      const kind = PROJECT_MEMORY_KINDS.includes(kindRaw) ? kindRaw : 'summary';
      const preview = this.buildSessionArchiveSummaryPreview(state, rec);
      const title = clipTitle(clean(p.title) || preview.title, 80);
      const content = clean(p.content) || preview.content;
      if (!title) throw new HubError('归档摘要候选标题不能为空', 'memory/title-required', 400);
      if (!content) throw new HubError('归档摘要候选内容不能为空', 'memory/content-required', 400);
      if (content.length > 8000) throw new HubError('归档摘要候选内容过长（最多 8000 字）', 'memory/too-long', 400);
      const memory = this.newProjectMemory(state, {
        kind,
        title,
        content,
        scope: 'workspace',
        moduleId: null,
        tags: ['会话归档摘要'],
        status: 'candidate',
        sourceSessionId: sid,
        sourceTurn: rec.lastTurn || null,
      });
      snapshot.summaryCandidateId = memory.id;
      rec.updatedAt = nowIso();
      this.log(state, c, {
        type: 'memory',
        action: 'candidate',
        level: 'key',
        label: '记忆 · 候选',
        title: `由归档会话快照 ${snapshot.id} 生成候选 ${memory.id}：${memory.title}`,
        description: truncate(memory.content, 500),
        memoryId: memory.id,
        sessionId: sid,
      });
      return { memory: this.compactProjectMemory(memory), snapshot, already: false, session: { ...rec } };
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
      const content = noteText(p.content);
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
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const role = this.sessionRoleInTask(task, sid);
      if (!role) throw new HubError('只有该任务的执行者或协作者可以把会话笔记共享到任务', 'task/note-forbidden', 403);
      if (note.sharedToTaskId) {
        return { memory: { ...note }, already: true, taskId: task.id };
      }
      const taskNote = this.appendTaskNoteRecord(state, {
        task, authorSessionId: sid, authorRole: role, content: note.content, fromSessionMemoryId: note.id, actor: c.actor || c.agent,
        needsConfirmation: p.needs_confirmation === true || p.needsConfirmation === true,
      });
      note.sharedToTaskId = task.id;
      note.sharedAt = taskNote.createdAt;
      note.updatedAt = taskNote.createdAt;
      if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);
      this.log(state, c, {
        type: 'session',
        action: 'shared',
        level: 'key',
        label: '会话 · 共享到任务',
        title: `会话记忆 ${note.id} 共享到 ${task.id}`,
        description: `共享状态：${TASK_NOTE_VISIBILITIES[taskNote.visibility]}；${truncate(note.content, 400)}`,
        sessionId: sid,
        taskId: task.id,
        noteId: taskNote.id,
      });
      return { memory: { ...note }, note: { ...taskNote }, brief: this.sessionMemoryBrief(state, sid) };
    },

    appendTaskNoteRecord(state, { task, authorSessionId, authorRole, content, fromSessionMemoryId = null, actor, source = null, visibility = null, needsConfirmation = false, auto = false, reportedFromSessionId = null, reportedFromLabel = null, transcribedByLabel = null, reportDraftId = null, reportDraftVersion = null }) {
      const now = nowIso();
      let resolvedSource = clean(source);
      if (!TASK_NOTE_SOURCES[resolvedSource]) {
        if (fromSessionMemoryId) resolvedSource = 'shared-memory';
        else if (authorRole === 'collaborator') resolvedSource = 'collaborator';
        else if (authorRole === 'user') resolvedSource = 'user';
        else resolvedSource = 'ai';
      }
      let resolvedVisibility = clean(visibility);
      if (!TASK_NOTE_VISIBILITIES[resolvedVisibility]) resolvedVisibility = needsConfirmation ? 'pending' : 'visible';
      const pendingReview = resolvedVisibility === 'pending';
      const note = {
        id: store.nextId(state, 'TN'),
        taskId: task.id,
        authorSessionId: authorSessionId || null,
        authorRole: authorRole || 'user',
        authorLabel: actor?.label || null,
        content: normalizeSharedNoteFormat(content),
        fromSessionMemoryId: fromSessionMemoryId || null,
        source: resolvedSource,
        visibility: resolvedVisibility,
        auto: !!auto,
        needsConfirmation: pendingReview,
        confirmedAt: null,
        confirmedBy: null,
        hiddenAt: null,
        hiddenBy: null,
        reviewReason: '',
        ...(reportedFromSessionId ? { reportedFromSessionId, reportedFromLabel: reportedFromLabel || null } : {}),
        ...(transcribedByLabel ? { transcribedByLabel } : {}),
        ...(reportDraftId ? { reportDraftId, reportDraftVersion: reportDraftVersion || null } : {}),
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
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const content = noteText(p.content);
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
      const note = this.appendTaskNoteRecord(state, {
        task, authorSessionId: sid || null, authorRole: role, content, actor: c.actor || c.agent,
        needsConfirmation: p.needs_confirmation === true || p.needsConfirmation === true,
      });
      if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'note-added',
        level: 'detail',
        label: '任务 · 共享笔记',
        title: `${task.id} 新增共享笔记 ${note.id}`,
        description: `共享状态：${TASK_NOTE_VISIBILITIES[note.visibility]}；${truncate(content, 400)}`,
        taskId: task.id,
        noteId: note.id,
        sessionId: sid || undefined,
      });
      if (sid) return { note: { ...note }, brief: this.sessionMemoryBrief(state, sid) };
      return { note: { ...note } };
    },

    assertCanReviewTaskNotes(c, task) {
      if (c.agent) {
        if (!task.executor || task.executor.sessionId !== c.agent.id) {
          throw new HubError('只有任务执行者或用户可以确认或不共享共享笔记', 'task/note-review-forbidden', 403);
        }
      } else if (c.actor?.kind !== 'user') {
        throw new HubError('只有任务执行者或用户可以确认或不共享共享笔记', 'task/note-review-forbidden', 403);
      }
    },

    requireTaskNote(state, task, noteId) {
      const id = clean(noteId);
      if (!id) throw new HubError('需要指定共享笔记（note_id）', 'task-note/id-required', 400);
      const note = (state.taskNotes || []).find((n) => n.taskId === task.id && n.id === id) || null;
      if (!note) throw new HubError('找不到这条任务共享笔记', 'task-note/not-found', 404);
      return note;
    },

    async confirmTaskNote(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const note = this.requireTaskNote(state, task, p.note_id || p.noteId);
      this.assertCanReviewTaskNotes(c, task);
      const visibility = taskNoteVisibility(note);
      if (visibility === 'visible' || visibility === 'confirmed') {
        return { task: this.compactTask(state, task), note: { ...note }, already: true };
      }
      if (visibility === 'hidden') throw new HubError('这条共享笔记已标记为不共享，不能直接确认', 'task/note-hidden', 400);
      const now = nowIso();
      note.visibility = 'confirmed';
      note.needsConfirmation = false;
      note.confirmedAt = now;
      note.confirmedBy = c.agent?.id || 'user';
      note.reviewReason = '';
      note.updatedAt = now;
      task.updatedAt = now;
      if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'note-confirmed',
        level: 'key',
        label: '任务 · 共享笔记确认',
        title: `${task.id} 确认共享笔记 ${note.id}`,
        description: `确认后协作者可见；来源：${TASK_NOTE_SOURCES[taskNoteSource(note)] || taskNoteSource(note)}；${truncate(note.content, 300)}`,
        taskId: task.id,
        noteId: note.id,
        sessionId: note.authorSessionId || undefined,
      });
      this.queueNotify(c, note.authorSessionId, `[任务中心] 共享笔记 ${note.id} 已由执行者/用户确认，现在协作者可见，并会汇入任务记忆。`);
      return { task: this.compactTask(state, task), note: { ...note } };
    },

    async rejectTaskNote(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const note = this.requireTaskNote(state, task, p.note_id || p.noteId);
      this.assertCanReviewTaskNotes(c, task);
      if (taskNoteVisibility(note) === 'hidden') {
        return { task: this.compactTask(state, task), note: { ...note }, already: true };
      }
      const reason = clean(p.reason) || '未共享';
      const now = nowIso();
      note.visibility = 'hidden';
      note.needsConfirmation = false;
      note.reviewReason = reason;
      note.hiddenAt = now;
      note.hiddenBy = c.agent?.id || 'user';
      note.updatedAt = now;
      task.updatedAt = now;
      if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'note-hidden',
        level: 'key',
        label: '任务 · 共享笔记不共享',
        title: `${task.id} 将共享笔记 ${note.id} 标记为不共享`,
        description: `原因：${reason}；不再对协作者或任务记忆可见；${truncate(note.content, 300)}`,
        taskId: task.id,
        noteId: note.id,
        sessionId: note.authorSessionId || undefined,
      });
      this.queueNotify(c, note.authorSessionId, `[任务中心] 共享笔记 ${note.id} 已被执行者/用户标记为不共享（${reason}），协作者不可见，也不会汇入任务记忆。`);
      return { task: this.compactTask(state, task), note: { ...note } };
    },

    canManageTaskCollaboration(c, task) {
      if (!c.agent) return c.actor?.kind === 'user';
      if (task.executor?.sessionId === c.agent.id) return true;
      if (task.sourceSessionId && task.sourceSessionId === c.agent.id) return true;
      if (task.requirementId) {
        const req = (c.state.requirements || []).find((r) => r.id === task.requirementId);
        if (req?.sourceSessionId === c.agent.id) return true;
      }
      return false;
    },

    assertCanManageTaskCollaboration(c, task) {
      if (!this.canManageTaskCollaboration(c, task)) {
        throw new HubError('只有用户、任务创建会话或当前执行者可以发起或撤回协同邀请', 'task/collaborator-forbidden', 403);
      }
    },

    notifyTaskInvite(c, task, invite) {
      const summary = truncate(task.description, 260) || '（任务未填写描述）';
      this.queueNotify(
        c,
        invite.sessionId,
        `[任务中心] 协同邀请 ${invite.id}：${task.id}「${task.title}」\n邀请方：${invite.invitedByLabel || '用户'}\n邀请原因：${invite.reason || '未填写'}\n任务目标摘要：${summary}\n当前状态：待回复。接受前你只能看到摘要，看不到共享笔记和任务记忆正文。\n接受：hub_task action=accept_invite task_id=${task.id} invite_id=${invite.id}；拒绝：hub_task action=decline_invite task_id=${task.id} invite_id=${invite.id} reason="原因"。接受后你成为协作者：可读共享笔记/任务记忆并补充共享笔记，但不能提交结果或修改任务状态。【自行判断并回复】收到本通知后，请先根据任务标题、目标摘要、邀请原因与自身职责分析是否应参与本任务，无需等待用户在界面点击「接受协同」或再次确认。你可以自主选择：接受——直接调用 hub_task action=accept_invite task_id=${task.id} invite_id=${invite.id}（接受只是任务级只读协作授权，不代表用户验收，不会修改代码、提交结果或改变任务状态），随后读取共享笔记/任务记忆并按邀请原因继续协作；或拒绝——调用 hub_task action=decline_invite task_id=${task.id} invite_id=${invite.id} reason="原因" 并说明理由。请把决定直接落实为上述工具调用并继续或结束，不要只询问用户是否接受。`,
      );
    },

    createTaskInvite(state, c, task, sessionId, opts = {}) {
      task.collaborationInvites = Array.isArray(task.collaborationInvites) ? task.collaborationInvites : [];
      const existing = task.collaborationInvites.find((i) => i.sessionId === sessionId && i.status === 'pending');
      if (existing) return { invite: existing, already: true };
      const now = nowIso();
      const invite = {
        id: store.nextId(state, 'INV'),
        taskId: task.id,
        sessionId,
        status: 'pending',
        reason: clean(opts.reason) || '相关会话协同',
        invitedAt: now,
        invitedBy: c.agent?.id || null,
        invitedByLabel: c.actor?.label || (c.agent ? `会话 ${shortSession(c.agent.id)}` : '用户'),
        source: opts.source === 'auto' ? 'auto' : 'invite',
        watchId: opts.watchId || null,
        respondedAt: null,
        respondedBy: null,
        responseReason: '',
        acceptedMode: null,
      };
      task.collaborationInvites.push(invite);
      task.updatedAt = now;
      if (opts.watchId) {
        const watch = (task.collaborationWatches || []).find((w) => w.id === opts.watchId);
        if (watch) {
          watch.status = 'invited';
          watch.inviteId = invite.id;
          watch.updatedAt = now;
        }
      }
      this.log(state, c, {
        type: 'task',
        action: opts.source === 'auto' ? 'collaboration-auto-invited' : 'collaboration-invited',
        level: 'key',
        label: opts.source === 'auto' ? '任务 · 待协同转邀请' : '任务 · 协同邀请',
        title: `${task.id} 邀请会话 ${shortSession(sessionId)} 协同`,
        description: `原因：${invite.reason}；任务状态：${TASK_STATUS_LABELS[task.status] || task.status}；${opts.trigger ? '触发：' + opts.trigger : '来源：主动邀请'}`,
        taskId: task.id,
        sessionId,
        requirementId: task.requirementId || undefined,
      });
      this.notifyTaskInvite(c, task, invite);
      return { invite, already: false };
    },

    /** Called after task.claim / assign / dispatch / attach: watching sessions get a pending invite. */
    autoInviteWatchingCollaborators(c, task, trigger) {
      const state = c.state;
      const executorId = task.executor?.sessionId;
      if (!executorId) return [];
      task.collaborationWatches = Array.isArray(task.collaborationWatches) ? task.collaborationWatches : [];
      task.collaborationInvites = Array.isArray(task.collaborationInvites) ? task.collaborationInvites : [];
      task.collaborators = Array.isArray(task.collaborators) ? task.collaborators : [];
      const now = nowIso();
      const sent = [];
      for (const watch of task.collaborationWatches) {
        if (watch.status !== 'watching') continue;
        if (watch.sessionId === executorId) {
          watch.status = 'cancelled';
          watch.cancelReason = '该会话已成为任务执行者';
          watch.updatedAt = now;
          continue;
        }
        if (task.collaborators.some((x) => x.sessionId === watch.sessionId)) {
          watch.status = 'direct';
          watch.updatedAt = now;
          continue;
        }
        let invite = task.collaborationInvites.find((i) => i.sessionId === watch.sessionId && i.status === 'pending');
        if (!invite) {
          invite = this.createTaskInvite(state, c, task, watch.sessionId, {
            reason: watch.reason,
            source: 'auto',
            watchId: watch.id,
            trigger: trigger || 'executor-ready',
          }).invite;
        }
        watch.status = 'invited';
        watch.inviteId = invite.id;
        watch.updatedAt = now;
        if (!sent.includes(invite.id)) sent.push(invite.id);
      }
      for (const invite of task.collaborationInvites) {
        if (invite.status === 'pending' && invite.sessionId === executorId) {
          invite.status = 'withdrawn';
          invite.responseReason = '该会话已成为任务执行者';
          invite.respondedAt = now;
        }
      }
      return sent;
    },

    collaborationCandidates(c) {
      const state = c.state;
      const task = this.requireTask(state, c.payload.task_id || c.payload.id);
      const req = task.requirementId ? this.findRequirement(state, task.requirementId) : null;
      const records = new Map((state.sessionRecords || []).map((r) => [r.id, r]));
      const found = new Map();
      const add = (sessionId, reason, score) => {
        const sid = clean(sessionId);
        if (!sid || sid === task.executor?.sessionId) return;
        const rec = records.get(sid) || {};
        let item = found.get(sid);
        if (!item) {
          item = { sessionId: sid, title: rec.title || '', reasons: [], score: 0, lastActiveAt: rec.updatedAt || null };
          found.set(sid, item);
        }
        if (reason && !item.reasons.includes(reason)) item.reasons.push(reason);
        item.score = Math.max(item.score, score || 0);
      };
      for (const rec of state.sessionRecords || []) {
        if (rec.archivedAt || rec.ignored) continue;
        add(rec.id, '同工作区会话', 1);
      }
      add(task.sourceSessionId, '创建了该任务', 90);
      if (req) add(req.sourceSessionId, `发起了需求 ${req.id}「${req.title}」`, 80);
      for (const link of state.sessionLinks || []) {
        if (link.active === false) continue;
        if (link.targetType === 'task' && link.targetId === task.id) add(link.sessionId, `已显式关联任务 ${task.id}`, 70);
        if (req && link.targetType === 'requirement' && link.targetId === req.id) add(link.sessionId, `关联了需求 ${req.id}「${req.title}」`, 60);
      }
      if (req) {
        for (const other of state.tasks || []) {
          if (other.id === task.id || other.requirementId !== req.id || other.archivedAt) continue;
          const reason = `参与同需求任务 ${other.id}「${other.title}」`;
          if (other.executor?.sessionId) add(other.executor.sessionId, reason, 50);
          for (const collab of other.collaborators || []) add(collab.sessionId, reason, 50);
        }
      }
      const collaborators = new Set((task.collaborators || []).map((x) => x.sessionId));
      const candidates = [];
      for (const item of found.values()) {
        if (collaborators.has(item.sessionId)) continue;
        const pendingInvite = [...(task.collaborationInvites || [])].reverse().find((i) => i.sessionId === item.sessionId && i.status === 'pending') || null;
        const watching = [...(task.collaborationWatches || [])].reverse().find((w) => w.sessionId === item.sessionId && w.status === 'watching') || null;
        candidates.push({
          sessionId: item.sessionId,
          title: item.title || (records.get(item.sessionId) || {}).title || '',
          reasons: item.reasons,
          status: pendingInvite ? 'invited' : watching ? 'watching' : 'available',
          inviteId: pendingInvite ? pendingInvite.id : null,
          watchId: watching ? watching.id : null,
          lastActiveAt: item.lastActiveAt,
          score: item.score,
        });
      }
      candidates.sort((a, b) => (b.score - a.score) || String(b.lastActiveAt || '').localeCompare(String(a.lastActiveAt || '')) || a.sessionId.localeCompare(b.sessionId));
      for (const item of candidates) delete item.score;
      return { taskId: task.id, taskState: TASK_STATUS_LABELS[task.status] || task.status, candidates };
    },

    async watchTaskCollaborator(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const sessionId = clean(p.session_id);
      if (!sessionId) throw new HubError('需要指定要邀请的会话（session_id）', 'task/session-required', 400);
      if (task.executor?.sessionId === sessionId) throw new HubError('该会话已经是任务执行者', 'task/already-executor', 400);
      this.assertCanManageTaskCollaboration(c, task);
      await this.sessionInWorkspace(c, sessionId);
      task.collaborators = Array.isArray(task.collaborators) ? task.collaborators : [];
      task.collaborationInvites = Array.isArray(task.collaborationInvites) ? task.collaborationInvites : [];
      task.collaborationWatches = Array.isArray(task.collaborationWatches) ? task.collaborationWatches : [];
      if (task.collaborators.some((x) => x.sessionId === sessionId)) {
        return { task: this.compactTask(state, task), already: true, watching: false, collaborator: true };
      }
      const pending = [...task.collaborationInvites].reverse().find((i) => i.sessionId === sessionId && i.status === 'pending');
      if (pending) return { task: this.compactTask(state, task), invite: { ...pending }, already: true, watching: false };
      const now = nowIso();
      const reason = clean(p.reason) || '相关会话协同';
      let watch = [...task.collaborationWatches].reverse().find((w) => w.sessionId === sessionId && w.status === 'watching');
      if (!watch) {
        watch = {
          id: store.nextId(state, 'CW'),
          taskId: task.id,
          sessionId,
          reason,
          status: 'watching',
          inviteId: null,
          createdAt: now,
          createdBy: c.agent?.id || null,
          createdByLabel: c.actor?.label || (c.agent ? `会话 ${shortSession(c.agent.id)}` : '用户'),
          updatedAt: now,
        };
        task.collaborationWatches.push(watch);
        this.log(state, c, {
          type: 'task',
          action: 'collaboration-watch',
          level: 'key',
          label: '任务 · 登记待协同',
          title: `${task.id} 登记待协同会话 ${shortSession(sessionId)}`,
          description: `原因：${reason}；${task.executor?.sessionId ? '任务已有执行者，随后立即生成邀请' : '任务尚无执行者，将在认领/派发/并入后自动补发邀请'}`,
          taskId: task.id,
          sessionId,
          requirementId: task.requirementId || undefined,
        });
      } else if (reason !== watch.reason) {
        watch.reason = reason;
        watch.updatedAt = now;
      }
      let invite = null;
      if (task.executor?.sessionId) {
        const made = this.createTaskInvite(state, c, task, sessionId, {
          reason,
          source: 'invite',
          watchId: watch.id,
          trigger: 'invite',
        });
        invite = made.invite;
        watch.status = 'invited';
        watch.inviteId = invite.id;
        watch.updatedAt = nowIso();
      }
      return {
        task: this.compactTask(state, task),
        watch: { ...watch },
        invite: invite ? { ...invite } : null,
        watching: watch.status === 'watching',
        already: false,
      };
    },

    async inviteTaskCollaborator(c) {
      return this.watchTaskCollaborator(c);
    },

    async withdrawTaskInvite(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.assertCanManageTaskCollaboration(c, task);
      const now = nowIso();
      const inviteId = clean(p.invite_id);
      const sessionId = clean(p.session_id);
      let invite = null;
      if (inviteId) {
        invite = (task.collaborationInvites || []).find((i) => i.id === inviteId && i.status === 'pending') || null;
      } else if (sessionId) {
        invite = [...(task.collaborationInvites || [])].reverse().find((i) => i.sessionId === sessionId && i.status === 'pending') || null;
      }
      if (invite) {
        invite.status = 'withdrawn';
        invite.respondedAt = now;
        invite.respondedBy = c.agent?.id || 'user';
        invite.responseReason = clean(p.reason) || '邀请方撤回邀请';
        const watch = (task.collaborationWatches || []).find((w) => w.inviteId === invite.id);
        if (watch) {
          watch.status = 'cancelled';
          watch.cancelReason = invite.responseReason;
          watch.updatedAt = now;
        }
        task.updatedAt = now;
        this.log(state, c, {
          type: 'task',
          action: 'collaboration-withdrawn',
          level: 'key',
          label: '任务 · 撤回邀请',
          title: `${task.id} 撤回对会话 ${shortSession(invite.sessionId)} 的邀请`,
          description: `原因：${invite.responseReason}；任务状态：${TASK_STATUS_LABELS[task.status] || task.status}`,
          taskId: task.id,
          sessionId: invite.sessionId,
          requirementId: task.requirementId || undefined,
        });
        return { task: this.compactTask(state, task), invite: { ...invite } };
      }
      const watchId = clean(p.watch_id);
      let watch = null;
      if (watchId) watch = (task.collaborationWatches || []).find((w) => w.id === watchId && w.status === 'watching') || null;
      else if (sessionId) watch = [...(task.collaborationWatches || [])].reverse().find((w) => w.sessionId === sessionId && w.status === 'watching') || null;
      if (watch) {
        watch.status = 'cancelled';
        watch.cancelReason = clean(p.reason) || '邀请方取消待协同';
        watch.updatedAt = now;
        task.updatedAt = now;
        this.log(state, c, {
          type: 'task',
          action: 'collaboration-watch-cancelled',
          level: 'key',
          label: '任务 · 取消待协同',
          title: `${task.id} 取消会话 ${shortSession(watch.sessionId)} 的待协同`,
          description: `原因：${watch.cancelReason}`,
          taskId: task.id,
          sessionId: watch.sessionId,
          requirementId: task.requirementId || undefined,
        });
        return { task: this.compactTask(state, task), watch: { ...watch } };
      }
      throw new HubError('找不到可撤回的待回复邀请或待协同记录', 'task/invite-not-found', 404);
    },

    findTaskInviteForResponse(c, task, p) {
      const inviteId = clean(p.invite_id);
      if (inviteId) {
        const invite = (task.collaborationInvites || []).find((i) => i.id === inviteId) || null;
        if (!invite) throw new HubError('找不到这条协同邀请', 'task/invite-not-found', 404);
        return invite;
      }
      const sessionId = c.agent?.id || clean(p.session_id);
      if (!sessionId) throw new HubError('需要指定协同邀请（invite_id 或 session_id）', 'task/invite-required', 400);
      const invite = [...(task.collaborationInvites || [])].reverse().find((i) => i.sessionId === sessionId) || null;
      if (!invite) throw new HubError('找不到发给该会话的协同邀请', 'task/invite-not-found', 404);
      return invite;
    },

    assertCanRespondToInvite(c, invite) {
      if (c.agent) {
        if (invite.sessionId !== c.agent.id) throw new HubError('只能回应发给当前会话的协同邀请', 'task/invite-forbidden', 403);
      } else if (c.actor?.kind !== 'user') {
        throw new HubError('只有被邀请会话或用户可以回应协同邀请', 'task/invite-forbidden', 403);
      }
    },

    async acceptTaskInvite(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const invite = this.findTaskInviteForResponse(c, task, p);
      this.assertCanRespondToInvite(c, invite);
      if (invite.status !== 'pending') throw new HubError(`邀请当前是「${invite.status}」，不能重复处理`, 'task/invite-not-pending', 400);
      if (task.executor?.sessionId === invite.sessionId) throw new HubError('该会话已经是任务执行者，无需接受协同邀请', 'task/already-executor', 400);
      const now = nowIso();
      task.collaborators = Array.isArray(task.collaborators) ? task.collaborators : [];
      let collaborator = task.collaborators.find((x) => x.sessionId === invite.sessionId) || null;
      if (!collaborator) {
        collaborator = {
          sessionId: invite.sessionId,
          addedAt: now,
          addedBy: invite.invitedBy || null,
          acceptedAt: now,
          inviteId: invite.id,
          mode: 'invite',
        };
        task.collaborators.push(collaborator);
      } else {
        collaborator.inviteId = invite.id;
        collaborator.acceptedAt = collaborator.acceptedAt || now;
        collaborator.mode = collaborator.mode || 'invite';
      }
      this.ensureSessionRecord(state, invite.sessionId, { workspaceId: c.ws.id, source: 'collaborator' });
      this.ensureSessionLink(state, invite.sessionId, 'task', task.id, 'collaborator', { turn: null, source: 'invite' });
      invite.status = 'accepted';
      invite.respondedAt = now;
      invite.respondedBy = c.agent?.id || 'user';
      invite.responseReason = '';
      invite.acceptedMode = 'invite';
      const watch = (task.collaborationWatches || []).find((w) => w.inviteId === invite.id || (w.sessionId === invite.sessionId && w.status === 'invited'));
      if (watch) {
        watch.status = 'accepted';
        watch.updatedAt = now;
      }
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaboration-accepted',
        level: 'key',
        label: '任务 · 接受协同',
        title: `会话 ${shortSession(invite.sessionId)} 接受 ${task.id} 的协同邀请`,
        description: `邀请 ${invite.id}；原因：${invite.reason}；现在可读共享笔记/任务记忆并补充共享笔记，但不能提交结果`,
        taskId: task.id,
        sessionId: invite.sessionId,
        requirementId: task.requirementId || undefined,
      });
      const notice = `[任务中心] 会话 ${shortSession(invite.sessionId)} 已接受 ${task.id}「${task.title}」的协同邀请。现在可查看该任务的共享笔记与任务记忆，并可补充共享笔记；协作者不能提交结果或修改任务状态。`;
      this.queueNotify(c, task.executor?.sessionId, notice);
      if (task.sourceSessionId) this.queueNotify(c, task.sourceSessionId, notice);
      return { task: this.compactTask(state, task), invite: { ...invite }, brief: this.sessionMemoryBrief(state, invite.sessionId) };
    },

    async declineTaskInvite(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      const invite = this.findTaskInviteForResponse(c, task, p);
      this.assertCanRespondToInvite(c, invite);
      if (invite.status !== 'pending') throw new HubError(`邀请当前是「${invite.status}」，不能重复处理`, 'task/invite-not-pending', 400);
      const reason = clean(p.reason);
      if (!reason) throw new HubError('拒绝协同需要填写原因', 'task/invite-reason-required', 400);
      const now = nowIso();
      invite.status = 'declined';
      invite.respondedAt = now;
      invite.respondedBy = c.agent?.id || 'user';
      invite.responseReason = reason;
      const watch = (task.collaborationWatches || []).find((w) => w.inviteId === invite.id || (w.sessionId === invite.sessionId && w.status === 'invited'));
      if (watch) {
        watch.status = 'declined';
        watch.updatedAt = now;
      }
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaboration-declined',
        level: 'key',
        label: '任务 · 拒绝协同',
        title: `会话 ${shortSession(invite.sessionId)} 拒绝 ${task.id} 的协同邀请`,
        description: `原因：${reason}；拒绝后仍不可访问共享笔记和任务记忆正文`,
        taskId: task.id,
        sessionId: invite.sessionId,
        requirementId: task.requirementId || undefined,
      });
      const notice = `[任务中心] 会话 ${shortSession(invite.sessionId)} 拒绝了 ${task.id}「${task.title}」的协同邀请。原因：${reason}`;
      this.queueNotify(c, task.executor?.sessionId, notice);
      if (task.sourceSessionId) this.queueNotify(c, task.sourceSessionId, notice);
      return { task: this.compactTask(state, task), invite: { ...invite } };
    },

    async leaveTaskCollaboration(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const sessionId = c.agent?.id || clean(p.session_id);
      if (!sessionId) throw new HubError('需要当前协作者会话身份（session_id）', 'task/session-required', 400);
      if (c.agent && clean(p.session_id) && clean(p.session_id) !== c.agent.id) throw new HubError('只能让当前会话退出协同', 'task/collaborator-forbidden', 403);
      if (!c.agent && c.actor?.kind !== 'user') throw new HubError('只有协作者或用户可以退出协同', 'task/collaborator-forbidden', 403);
      if (task.executor?.sessionId === sessionId) throw new HubError('执行者不能退出协同；请改用改派或退回认领池', 'task/is-executor', 400);
      const index = (task.collaborators || []).findIndex((x) => x.sessionId === sessionId);
      if (index < 0) throw new HubError('当前会话不是该任务的协作者', 'task/collaborator-not-found', 404);
      const reason = clean(p.reason) || '未填写原因';
      const now = nowIso();
      task.collaborators.splice(index, 1);
      const invite = [...(task.collaborationInvites || [])].reverse().find((i) => i.sessionId === sessionId && i.status === 'accepted');
      if (invite) {
        invite.status = 'left';
        invite.responseReason = reason;
        invite.respondedAt = now;
        invite.respondedBy = c.agent?.id || 'user';
      }
      const watch = [...(task.collaborationWatches || [])].reverse().find((w) => w.sessionId === sessionId && w.status === 'accepted');
      if (watch) watch.status = 'left';
      const link = this.sessionLinkRecord(state, sessionId, 'task', task.id);
      if (link && link.relation === 'collaborator') state.sessionLinks = state.sessionLinks.filter((l) => l !== link);
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaboration-left',
        level: 'key',
        label: '任务 · 退出协同',
        title: `会话 ${shortSession(sessionId)} 退出 ${task.id} 协作`,
        description: `原因：${reason}；退出后不再显示共享笔记/任务记忆，也不能再补充共享笔记`,
        taskId: task.id,
        sessionId,
        requirementId: task.requirementId || undefined,
      });
      const notice = `[任务中心] 会话 ${shortSession(sessionId)} 退出了 ${task.id}「${task.title}」的协同。原因：${reason}`;
      this.queueNotify(c, task.executor?.sessionId, notice);
      if (task.sourceSessionId) this.queueNotify(c, task.sourceSessionId, notice);
      return { task: this.compactTask(state, task) };
    },

    async addTaskCollaborator(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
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
      task.collaborationInvites = Array.isArray(task.collaborationInvites) ? task.collaborationInvites : [];
      const pending = [...task.collaborationInvites].reverse().find((i) => i.sessionId === sessionId && i.status === 'pending');
      let invite = pending || null;
      if (invite) {
        invite.status = 'accepted';
        invite.respondedAt = now;
        invite.respondedBy = c.agent?.id || 'user';
        invite.responseReason = '直接加入';
        invite.acceptedMode = 'direct';
      } else {
        invite = {
          id: store.nextId(state, 'INV'),
          taskId: task.id,
          sessionId,
          status: 'accepted',
          reason: '直接加入（快速路径）',
          invitedAt: now,
          invitedBy: c.agent?.id || null,
          invitedByLabel: c.actor?.label || (c.agent ? `会话 ${shortSession(c.agent.id)}` : '用户'),
          source: 'direct',
          watchId: null,
          respondedAt: now,
          respondedBy: c.agent?.id || 'user',
          responseReason: '直接加入',
          acceptedMode: 'direct',
        };
        task.collaborationInvites.push(invite);
      }
      task.collaborators.push({ sessionId, addedAt: now, addedBy: c.agent?.id || null, acceptedAt: now, inviteId: invite.id, mode: 'direct' });
      const watch = [...(task.collaborationWatches || [])].reverse().find((w) => w.sessionId === sessionId && ['watching', 'invited'].includes(w.status));
      if (watch) {
        watch.status = 'accepted';
        watch.inviteId = invite.id;
        watch.updatedAt = now;
      }
      task.updatedAt = now;
      this.ensureSessionRecord(state, sessionId, { workspaceId: c.ws.id, source: 'collaborator' });
      this.ensureSessionLink(state, sessionId, 'task', task.id, 'collaborator', { turn: null, source: 'direct' });
      this.log(state, c, {
        type: 'task',
        action: 'collaborator-added',
        level: 'key',
        label: '任务 · 直接加入协同',
        title: `会话 ${shortSession(sessionId)} 直接加入 ${task.id} 协作`,
        description: `来源：${pending ? '待回复邀请直接加入' : '执行者/用户直接加入'}；可补充任务共享笔记；不可提交结果`,
        taskId: task.id,
        sessionId,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), collaborator: { sessionId, mode: 'direct' }, invite: { ...invite } };
    },

    async removeTaskCollaborator(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      const sessionId = clean(p.session_id);
      if (!sessionId) throw new HubError('需要指定协作者会话（session_id）', 'task/session-required', 400);
      if (c.agent && (!task.executor || task.executor.sessionId !== c.agent.id)) throw new HubError('只有执行者或用户可以移出协作者', 'task/collaborator-forbidden', 403);
      const now = nowIso();
      const reason = clean(p.reason) || '执行者移出协作者';
      task.collaborators = (task.collaborators || []).filter((x) => x.sessionId !== sessionId);
      const invite = [...(task.collaborationInvites || [])].reverse().find((i) => i.sessionId === sessionId && i.status === 'accepted');
      if (invite) {
        invite.status = 'removed';
        invite.responseReason = reason;
        invite.respondedAt = now;
        invite.respondedBy = c.agent?.id || 'user';
      }
      const watch = [...(task.collaborationWatches || [])].reverse().find((w) => w.sessionId === sessionId && ['accepted', 'invited'].includes(w.status));
      if (watch) watch.status = 'removed';
      const link = this.sessionLinkRecord(state, sessionId, 'task', task.id);
      if (link && link.relation === 'collaborator') {
        state.sessionLinks = state.sessionLinks.filter((l) => l !== link);
      }
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaborator-removed',
        level: 'key',
        label: '任务 · 移出协同',
        title: `会话 ${shortSession(sessionId)} 移出 ${task.id} 协作`,
        description: `原因：${reason}`,
        taskId: task.id,
        sessionId,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    // ---------------------------------------------------------------- progress signals / waits / wake
    progressKeyOf(value) {
      return clean(value).toLowerCase().slice(0, 80);
    },

    ensureTaskProgressLists(task) {
      task.collaborationSignals = Array.isArray(task.collaborationSignals) ? task.collaborationSignals : [];
      task.collaborationWaits = Array.isArray(task.collaborationWaits) ? task.collaborationWaits : [];
    },

    assertTaskProgressActive(task) {
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (!['assigned', 'in_progress', 'blocked'].includes(task.status)) {
        throw new HubError(`任务当前是「${TASK_STATUS_LABELS[task.status] || task.status}」，只有执行中的任务可以登记或处理协作进度`, 'task/progress-not-active', 400);
      }
    },

    assertTaskProgressParticipant(c, task, sessionId) {
      if (!c.agent) {
        if (c.actor?.kind !== 'user') throw new HubError('只有任务执行者、已接受协作者或用户可以操作协作进度', 'task/progress-forbidden', 403);
        return 'user';
      }
      if (!sessionId || c.agent.id !== sessionId) throw new HubError('只能以当前会话身份操作协作进度', 'task/progress-forbidden', 403);
      const role = this.sessionRoleInTask(task, sessionId);
      if (!role) throw new HubError('只有任务执行者或已接受协作者可以操作协作进度', 'task/progress-forbidden', 403);
      return role;
    },

    actorLabelForProgress(c, sessionId) {
      return c.actor?.label || (c.agent ? `会话 ${shortSession(sessionId || c.agent.id)}` : '用户');
    },

    buildCoordinationWakeText(task, waits) {
      const signals = new Map((task.collaborationSignals || []).map((signal) => [signal.key, signal]));
      const lines = ['[任务中心] 你等待的协作进度已满足，请继续之前的工作：'];
      for (const wait of waits) {
        lines.push(`- 任务 ${task.id}「${task.title}」的等待 ${wait.id}（${wait.mode === 'any' ? '任一条件到达' : '全部条件到达'}）`);
        const conditions = (wait.conditions || []).map((key) => {
          const signal = signals.get(key);
          return `「${signal?.title || key}」${signal?.status === 'reached' ? '已到达' : '未到达'}`;
        });
        lines.push(`  条件：${conditions.join('、')}`);
        for (const key of wait.conditions || []) {
          const signal = signals.get(key);
          if (signal?.status !== 'reached') continue;
          const who = signal.reachedByLabel || (signal.reachedBy ? `会话 ${shortSession(signal.reachedBy)}` : '用户');
          lines.push(`  已到达进度：${signal.title || signal.key}${signal.reachedNote ? `：${signal.reachedNote}` : ''}（${who}）`);
        }
        if (wait.resumeHint) lines.push(`  继续提示：${wait.resumeHint}`);
      }
      lines.push('请在原会话上下文中只处理这些进度解锁的未完成工作，不要重复已完成部分；如还需要新的进度，请重新用 wait_for 登记。本次唤醒只发送一次，无需回复确认。');
      return lines.join('\n');
    },

    async deliverCoordinationWake(sessionId, text, requestId) {
      const controller = this.ctx.sessionController;
      if (!controller) throw new HubError('会话服务不可用，无法唤醒等待会话', 'task/wake-unavailable', 400);
      const canPrompt = typeof controller.prompt === 'function';
      let resolvedAgent = null;
      if (typeof controller.resolveAgent === 'function') {
        const result = await controller.resolveAgent(sessionId);
        if (result?.error || !result?.agent) {
          throw new HubError(`目标会话不可用：${result?.error?.message || result?.error?.code || '没有可用的 Agent'}`, 'task/wake-unavailable', 400);
        }
        resolvedAgent = result.agent;
      }
      if (canPrompt) {
        const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(30000)
          : new AbortController().signal;
        await controller.prompt({
          requestId,
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text }],
        }, signal);
        return { via: 'sessionController.prompt' };
      }
      if (!resolvedAgent) throw new HubError('当前 DSH 版本不支持唤醒普通会话', 'task/wake-unavailable', 400);
      if (typeof resolvedAgent.followup !== 'function') throw new HubError('目标会话不支持接收唤醒消息', 'task/wake-unavailable', 400);
      resolvedAgent.followup({ id: requestId, role: 'user', content: [{ type: 'text', text }], source: { kind: 'workspace-hub' } });
      return { via: 'agent.followup' };
    },

    async deliverTaskWakes(c, task, waits) {
      const state = c.state;
      const groups = new Map();
      for (const wait of waits || []) {
        if (!wait?.sessionId || wait.status !== 'satisfied') continue;
        if (!groups.has(wait.sessionId)) groups.set(wait.sessionId, []);
        groups.get(wait.sessionId).push(wait);
      }
      const results = [];
      for (const [sessionId, group] of groups) {
        const now = nowIso();
        for (const wait of group) {
          wait.wakeAttempts = (Number(wait.wakeAttempts) || 0) + 1;
          wait.lastWakeAt = now;
        }
        const requestId = crypto.randomUUID();
        const text = this.buildCoordinationWakeText(task, group);
        try {
          const delivery = await this.deliverCoordinationWake(sessionId, text, requestId);
          for (const wait of group) {
            wait.status = 'woken';
            wait.wokenAt = now;
            wait.updatedAt = now;
            wait.wakeError = '';
            wait.wakeRequestId = requestId;
            wait.wakeVia = delivery.via;
          }
          this.log(state, c, {
            type: 'task',
            action: 'collaboration-wake',
            level: 'key',
            label: '任务 · 唤醒等待会话',
            title: `${task.id} 唤醒会话 ${shortSession(sessionId)}`,
            description: `等待 ${group.map((wait) => wait.id).join('、')} 条件已满足；通过 ${delivery.via} 投递；继续提示：${group.map((wait) => wait.resumeHint).filter(Boolean).join(' / ') || '无'}`,
            taskId: task.id,
            sessionId,
            requirementId: task.requirementId || undefined,
          });
          results.push({ sessionId, waitIds: group.map((wait) => wait.id), ok: true, via: delivery.via });
        } catch (error) {
          const message = error?.message || String(error);
          for (const wait of group) {
            wait.updatedAt = now;
            wait.wakeError = message;
          }
          this.log(state, c, {
            type: 'task',
            action: 'collaboration-wake-failed',
            level: 'key',
            label: '任务 · 唤醒失败',
            title: `${task.id} 唤醒会话 ${shortSession(sessionId)} 失败`,
            description: `等待 ${group.map((wait) => wait.id).join('、')} 条件已满足，但唤醒失败：${message}。状态保留为已满足，等待人工重试或取消。`,
            taskId: task.id,
            sessionId,
            requirementId: task.requirementId || undefined,
          });
          if (Array.isArray(c.warnings)) c.warnings.push(`唤醒会话 ${shortSession(sessionId)} 失败：${message}`);
          results.push({ sessionId, waitIds: group.map((wait) => wait.id), ok: false, error: message });
        }
      }
      return results;
    },

    async defineTaskProgress(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.assertTaskProgressActive(task);
      this.ensureTaskProgressLists(task);
      const key = this.progressKeyOf(p.progress_key || p.key || p.signal);
      if (!key) throw new HubError('需要进度点标识（progress_key），例如 api-contract-ready', 'task/progress-key-required', 400);
      const sid = c.agent?.id || clean(p.session_id) || '';
      this.assertTaskProgressParticipant(c, task, sid);
      const title = (clean(p.progress_title || p.title) || key).slice(0, 120);
      const description = clean(p.progress_description || p.description).slice(0, 1000);
      let ownerId = clean(p.owner_session_id);
      if (ownerId) {
        if (c.agent && ownerId !== c.agent.id && task.executor?.sessionId !== c.agent.id) {
          throw new HubError('只有执行者或用户可以指定其他会话负责该进度点', 'task/progress-forbidden', 403);
        }
        if (ownerId !== c.agent?.id) await this.sessionInWorkspace(c, ownerId);
      }
      const now = nowIso();
      let signal = task.collaborationSignals.find((item) => item.key === key);
      if (signal) {
        const canManage = !c.agent || task.executor?.sessionId === c.agent.id || signal.ownerSessionId === c.agent.id || !signal.ownerSessionId;
        if (!canManage) throw new HubError('只有执行者、进度点归属会话或用户可以修改这个进度点', 'task/progress-forbidden', 403);
        if (clean(p.progress_title || p.title)) signal.title = title;
        if (description) signal.description = description;
        if (ownerId && !signal.ownerSessionId) signal.ownerSessionId = ownerId;
        else if (!signal.ownerSessionId && c.agent) signal.ownerSessionId = c.agent.id;
        signal.updatedAt = now;
        task.lastProgressAt = now;
        task.updatedAt = now;
        return { task: this.compactTask(state, task), signal: { ...signal }, created: false };
      }
      signal = {
        id: store.nextId(state, 'SG'),
        taskId: task.id,
        key,
        title,
        description,
        ownerSessionId: ownerId || (c.agent?.id || null),
        createdBy: c.agent?.id || 'user',
        createdByLabel: this.actorLabelForProgress(c, sid),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        reachedAt: null,
        reachedBy: null,
        reachedByLabel: '',
        reachedNote: '',
      };
      task.collaborationSignals.push(signal);
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'progress-defined',
        level: 'key',
        label: '任务 · 定义协作进度点',
        title: `${task.id} 定义进度点「${signal.title}」`,
        description: `进度标识：${key}${signal.ownerSessionId ? `；归属：会话 ${shortSession(signal.ownerSessionId)}` : ''}${description ? `；说明：${truncate(description, 240)}` : ''}`,
        taskId: task.id,
        sessionId: signal.ownerSessionId || undefined,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), signal: { ...signal }, created: true };
    },

    async signalTaskProgress(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.assertTaskProgressActive(task);
      this.ensureTaskProgressLists(task);
      const key = this.progressKeyOf(p.progress_key || p.key || p.signal);
      if (!key) throw new HubError('需要进度点标识（progress_key）', 'task/progress-key-required', 400);
      if (c.agent) this.assertTaskProgressParticipant(c, task, c.agent.id);
      else if (c.actor?.kind !== 'user') throw new HubError('只有任务执行者、已接受协作者或用户可以标记进度到达', 'task/progress-forbidden', 403);
      const note = clean(p.note || p.progress_note).slice(0, 2000);
      const now = nowIso();
      let signal = task.collaborationSignals.find((item) => item.key === key);
      if (!signal) {
        const ownerId = c.agent?.id || clean(p.owner_session_id) || null;
        signal = {
          id: store.nextId(state, 'SG'),
          taskId: task.id,
          key,
          title: (clean(p.progress_title || p.title) || key).slice(0, 120),
          description: clean(p.progress_description || p.description).slice(0, 1000),
          ownerSessionId: ownerId,
          createdBy: c.agent?.id || 'user',
          createdByLabel: this.actorLabelForProgress(c, c.agent?.id || ''),
          status: 'pending',
          createdAt: now,
          updatedAt: now,
          reachedAt: null,
          reachedBy: null,
          reachedByLabel: '',
          reachedNote: '',
        };
        task.collaborationSignals.push(signal);
      }
      const canSignal = !c.agent || task.executor?.sessionId === c.agent.id || signal.ownerSessionId === c.agent.id;
      if (!canSignal) throw new HubError('只有执行者、该进度点的归属会话或用户可以标记到达；协作者请先用 define_progress 认领这个进度点', 'task/progress-forbidden', 403);
      if (signal.status === 'reached') {
        return { task: this.compactTask(state, task), signal: { ...signal }, already: true, wakes: [] };
      }
      if (clean(p.progress_title || p.title)) signal.title = (clean(p.progress_title || p.title)).slice(0, 120);
      signal.status = 'reached';
      signal.reachedAt = now;
      signal.reachedBy = c.agent?.id || 'user';
      signal.reachedByLabel = this.actorLabelForProgress(c, c.agent?.id || '');
      signal.reachedNote = note;
      signal.updatedAt = now;
      task.lastProgressAt = now;
      task.updatedAt = now;

      const satisfied = [];
      for (const wait of task.collaborationWaits) {
        if (wait.status !== 'waiting') continue;
        const conditions = Array.isArray(wait.conditions) ? wait.conditions : [];
        const states = conditions.map((conditionKey) => task.collaborationSignals.find((item) => item.key === conditionKey)?.status === 'reached');
        const reached = wait.mode === 'any' ? states.some(Boolean) : states.length > 0 && states.every(Boolean);
        if (!reached) continue;
        wait.status = 'satisfied';
        wait.satisfiedAt = now;
        wait.updatedAt = now;
        satisfied.push(wait);
      }

      this.log(state, c, {
        type: 'task',
        action: 'progress-reached',
        level: 'key',
        label: '任务 · 协作进度到达',
        title: `${task.id} 进度点「${signal.title}」已到达`,
        description: `${note ? `说明：${truncate(note, 300)}；` : ''}标记：${signal.reachedByLabel}${satisfied.length > 0 ? `；满足等待 ${satisfied.map((wait) => wait.id).join('、')}` : '；当前没有等待因此不需要唤醒'}`,
        taskId: task.id,
        sessionId: c.agent?.id || undefined,
        requirementId: task.requirementId || undefined,
      });
      const wakes = satisfied.length > 0 ? await this.deliverTaskWakes(c, task, satisfied) : [];
      return { task: this.compactTask(state, task), signal: { ...signal }, already: false, wakes };
    },

    async waitTaskProgress(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.assertTaskProgressActive(task);
      this.ensureTaskProgressLists(task);
      if (!c.agent) throw new HubError('等待进度只能由任务执行者或已接受协作者会话登记', 'task/wait-forbidden', 403);
      const sid = c.agent.id;
      if (clean(p.session_id) && clean(p.session_id) !== sid) throw new HubError('只能为当前会话登记等待', 'task/wait-forbidden', 403);
      if (!this.sessionRoleInTask(task, sid)) throw new HubError('只有任务执行者或已接受协作者可以登记等待', 'task/wait-forbidden', 403);
      const raw = Array.isArray(p.signals) ? p.signals : (typeof p.signals === 'string' ? p.signals.split(/[\s,，;；]+/) : []);
      const keys = [...new Set(raw.map((value) => this.progressKeyOf(value)).filter(Boolean))].slice(0, 20);
      if (keys.length === 0) throw new HubError('需要至少一个等待的进度点（signals 数组）', 'task/wait-signals-required', 400);
      const mode = clean(p.wait_mode).toLowerCase() === 'any' ? 'any' : 'all';
      const resumeHint = clean(p.resume_hint || p.resumeHint || '').slice(0, 1000) || '请根据已到达的进度继续之前未完成的工作。';
      const existing = task.collaborationWaits.find((wait) => wait.sessionId === sid && ['waiting', 'satisfied'].includes(wait.status));
      if (existing) {
        return {
          task: this.compactTask(state, task),
          wait: { ...existing },
          already: true,
          waiting: existing.status === 'waiting',
          message: existing.status === 'satisfied'
            ? '本会话在该任务已有一条条件满足但尚未成功唤醒的等待；可请用户或执行者 retry_wake，或 cancel_wait 后重新登记。'
            : '本会话在该任务已有一条等待中的登记；条件满足后会自动唤醒，不会重复登记。',
        };
      }
      const now = nowIso();
      for (const key of keys) {
        if (task.collaborationSignals.some((item) => item.key === key)) continue;
        task.collaborationSignals.push({
          id: store.nextId(state, 'SG'),
          taskId: task.id,
          key,
          title: key,
          description: '',
          ownerSessionId: null,
          createdBy: sid,
          createdByLabel: this.actorLabelForProgress(c, sid),
          status: 'pending',
          createdAt: now,
          updatedAt: now,
          reachedAt: null,
          reachedBy: null,
          reachedByLabel: '',
          reachedNote: '',
        });
      }
      const conditions = keys.map((key) => task.collaborationSignals.find((item) => item.key === key));
      const reachedStates = conditions.map((signal) => signal.status === 'reached');
      const satisfiedNow = mode === 'any' ? reachedStates.some(Boolean) : reachedStates.every(Boolean);
      const signalViews = conditions.map((signal) => ({ key: signal.key, title: signal.title, status: signal.status }));
      if (satisfiedNow) {
        task.lastProgressAt = now;
        task.updatedAt = now;
        this.log(state, c, {
          type: 'task',
          action: 'collaboration-wait-already-satisfied',
          level: 'detail',
          label: '任务 · 等待条件已满足',
          title: `会话 ${shortSession(sid)} 检查等待条件时已满足`,
          description: `任务 ${task.id} 的等待条件（${mode === 'any' ? '任一' : '全部'}）：${conditions.map((signal) => `${signal.title}（${signal.status === 'reached' ? '已到达' : '未到达'}）`).join('、')}；不创建等待，也不自我唤醒。`,
          taskId: task.id,
          sessionId: sid,
          requirementId: task.requirementId || undefined,
        });
        return {
          task: this.compactTask(state, task),
          wait: null,
          already: false,
          waiting: false,
          satisfiedImmediately: true,
          signals: signalViews,
          message: '等待条件已经满足，无需登记等待；请直接继续当前工作。',
        };
      }
      const wait = {
        id: store.nextId(state, 'WT'),
        taskId: task.id,
        sessionId: sid,
        mode,
        conditions: keys,
        status: 'waiting',
        resumeHint,
        createdAt: now,
        createdBy: sid,
        createdByLabel: this.actorLabelForProgress(c, sid),
        updatedAt: now,
        satisfiedAt: null,
        wokenAt: null,
        cancelledAt: null,
        cancelReason: '',
        wakeAttempts: 0,
        wakeError: '',
        lastWakeAt: null,
      };
      task.collaborationWaits.push(wait);
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaboration-wait',
        level: 'key',
        label: '任务 · 登记协作等待',
        title: `会话 ${shortSession(sid)} 在 ${task.id} 登记等待`,
        description: `等待条件（${mode === 'any' ? '任一到达' : '全部到达'}）：${signalViews.map((signal) => `${signal.title}（${signal.status === 'reached' ? '已到达' : '未到达'}）`).join('、')}；继续提示：${resumeHint}`,
        taskId: task.id,
        sessionId: sid,
        requirementId: task.requirementId || undefined,
      });
      return {
        task: this.compactTask(state, task),
        wait: { ...wait },
        already: false,
        waiting: true,
        satisfiedImmediately: false,
        signals: signalViews,
        message: '已登记等待。等待期间保持空闲即可，不要轮询；条件满足后 Hub 会唤醒本会话，不会自动超时或处理死锁。',
      };
    },

    async cancelTaskWait(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.ensureTaskProgressLists(task);
      const waitId = clean(p.wait_id || p.id);
      if (!waitId) throw new HubError('需要指定等待记录（wait_id）', 'task/wait-id-required', 400);
      const wait = task.collaborationWaits.find((item) => item.id === waitId);
      if (!wait) throw new HubError('未找到该等待记录', 'task/wait-not-found', 404);
      if (c.agent) {
        const allowed = wait.sessionId === c.agent.id || task.executor?.sessionId === c.agent.id;
        if (!allowed) throw new HubError('只有等待者本人、执行者或用户可以取消这个等待', 'task/wait-forbidden', 403);
      } else if (c.actor?.kind !== 'user') {
        throw new HubError('只有等待者本人、执行者或用户可以取消这个等待', 'task/wait-forbidden', 403);
      }
      if (wait.status === 'cancelled') return { task: this.compactTask(state, task), wait: { ...wait }, already: true };
      if (wait.status === 'woken') throw new HubError('该等待已经唤醒完成，不能取消', 'task/wait-already-woken', 400);
      const now = nowIso();
      const reason = clean(p.reason).slice(0, 300) || (c.agent ? `由会话 ${shortSession(c.agent.id)} 取消` : '由用户取消');
      wait.status = 'cancelled';
      wait.cancelledAt = now;
      wait.cancelReason = reason;
      wait.updatedAt = now;
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'collaboration-wait-cancelled',
        level: 'key',
        label: '任务 · 取消协作等待',
        title: `取消等待 ${wait.id}（${task.id}）`,
        description: `等待会话：会话 ${shortSession(wait.sessionId)}；原因：${reason}；取消后不会再唤醒该次等待。`,
        taskId: task.id,
        sessionId: wait.sessionId,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), wait: { ...wait } };
    },

    async retryTaskWake(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.ensureTaskProgressLists(task);
      const waitId = clean(p.wait_id || p.id);
      if (!waitId) throw new HubError('需要指定等待记录（wait_id）', 'task/wait-id-required', 400);
      const wait = task.collaborationWaits.find((item) => item.id === waitId);
      if (!wait) throw new HubError('未找到该等待记录', 'task/wait-not-found', 404);
      if (c.agent) {
        const allowed = wait.sessionId === c.agent.id || task.executor?.sessionId === c.agent.id;
        if (!allowed) throw new HubError('只有等待者本人、执行者或用户可以重试唤醒', 'task/wait-forbidden', 403);
      } else if (c.actor?.kind !== 'user') {
        throw new HubError('只有等待者本人、执行者或用户可以重试唤醒', 'task/wait-forbidden', 403);
      }
      if (wait.status === 'woken') return { task: this.compactTask(state, task), wait: { ...wait }, already: true, woken: true };
      if (wait.status !== 'satisfied') throw new HubError('只有条件已满足但尚未唤醒的等待可以重试', 'task/wait-not-satisfied', 400);
      const wakes = await this.deliverTaskWakes(c, task, [wait]);
      task.lastProgressAt = nowIso();
      task.updatedAt = task.lastProgressAt;
      return { task: this.compactTask(state, task), wait: { ...wait }, already: false, woken: wait.status === 'woken', wakes };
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
