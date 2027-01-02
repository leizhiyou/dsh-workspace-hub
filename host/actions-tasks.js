import crypto from 'node:crypto';
import * as store from './store.js';
import { consensusSubmissionInfo, isPositiveVersion, makeConsensusBinding } from './consensus-submission.js';
import { normalizeSharedNoteFormat, noteText } from './note-format.js';
import { afterCoordinationCommit, replaceCoordinationExecutor, satisfyCoordinationWaits, stageCoordinationWakes } from './coordination-wakes.js';
import { normalizeDeliveryDisclosure, prepareArtifactFreeze } from './artifact-actions.js';
import { admitDelegatedTask, requireDelegatedOwner } from './delegated-policy.js';
import { assertPreservedDelegatedClaim, isDelegatedProtectedCompletion, markDelegatedStart, preserveDelegatedFirstClaim, requiresDelegatedClaimChoice, stageDelegatedSubmission } from './delegated-review.js';
import { developmentAcceptanceSnapshot, developmentPrimaryForMember } from './delegated-development.js';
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
  REQUIREMENT_STATUS_LABELS,
  TASK_NOTE_VISIBILITIES,
  taskNoteVisibility,
  HubError,
  nowIso,
  isClosedStatus,
} from './constants.js';

function has(obj, key) {
  return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key);
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function checkObservedSubmission(task, payload) {
  const submitted = Number(task.result?.submissionVersion);
  const version = isPositiveVersion(submitted) ? submitted : null;
  if (has(payload, 'expected_submission_version') && payload.expected_submission_version !== version) {
    throw new HubError('提交版本已变化。请关闭窗口并重新核对本次提交。', 'task/submission-stale', 409);
  }
  return version;
}

function asBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase())) return true;
    if (['false', '0', 'no', 'off'].includes(value.trim().toLowerCase())) return false;
  }
  if (value === 1) return true;
  return fallback;
}

function splitTags(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/[\n,，、;；]+/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function short(id) {
  const s = String(id ?? '');
  return (s.startsWith('session-') ? s.slice(8) : s).slice(0, 8);
}

function clipText(value, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

function descList(tasks) {
  return tasks.map((t) => `${t.id}（${TASK_STATUS_LABELS[t.status] || t.status}）`).join('、');
}

function taskIdList(value) {
  const raw = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[\s,，、;；]+/) : []);
  const ids = [];
  for (const item of raw) {
    const id = clean(item).toUpperCase();
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function cleanAcceptanceNote(value) {
  return clean(value).slice(0, 4000);
}

function parseAcceptanceStepsInput(value) {
  let raw = value;
  if (raw === undefined || raw === null) return [];
  if (typeof raw === 'string') {
    if (!raw.trim()) return [];
    try {
      raw = JSON.parse(raw);
    } catch {
      throw new HubError('验收步骤需要是数组（每项包含 action、expect，可选 note）。', 'task/acceptance-invalid', 400);
    }
  }
  if (!Array.isArray(raw)) {
    throw new HubError('验收步骤需要是数组（每项包含 action、expect，可选 note）。', 'task/acceptance-invalid', 400);
  }
  if (raw.length > 50) throw new HubError('验收步骤不能超过 50 条', 'task/acceptance-invalid', 400);
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new HubError(`第 ${i + 1} 个验收步骤格式不正确`, 'task/acceptance-invalid', 400);
    }
    const action = clean(item.action ?? item.text ?? '').slice(0, 4000);
    const expect = clean(item.expect ?? item.expected ?? '').slice(0, 4000);
    const note = clean(item.note ?? '').slice(0, 2000);
    if (!action) throw new HubError(`第 ${i + 1} 个验收步骤缺少「操作」内容。`, 'task/acceptance-invalid', 400);
    if (!expect) throw new HubError(`第 ${i + 1} 个验收步骤缺少「应看到」内容。`, 'task/acceptance-invalid', 400);
    out.push({ action, expect, note });
  }
  return out;
}

function buildAcceptanceSteps(value) {
  return parseAcceptanceStepsInput(value).map((step, index) => ({
    id: `s${index + 1}`,
    action: step.action,
    expect: step.expect,
    note: step.note,
    done: false,
    doneAt: null,
    doneBy: null,
  }));
}

function clearAcceptanceTicks(task) {
  if (!Array.isArray(task.acceptanceSteps)) return;
  for (const step of task.acceptanceSteps) {
    step.done = false;
    step.doneAt = null;
    step.doneBy = null;
  }
}

function preservePreviousSubmission(task) {
  const prior = Array.isArray(task.submissions) ? task.submissions : [];
  let highest = prior.reduce((max, item) => Math.max(max, Number(item?.submissionVersion) || 0), 0);
  if (!task.result) {
    task.submissions = prior;
    return highest;
  }
  const version = Number(task.result.submissionVersion);
  const previous = isPositiveVersion(version) ? task.result : {
    ...task.result,
    submissionVersion: Math.max(prior.length + 1, highest + 1),
  };
  highest = Math.max(highest, Number(previous.submissionVersion));
  task.submissions = [...prior, previous].slice(-20);
  return highest;
}

function assertConsensusEditable(task) {
  if (task.status === 'review') {
    throw new HubError('待验收期间不能调整稿件、双方确认要求或登记新复核。请先撤回或退回修改。', 'task/consensus-frozen', 409);
  }
  if (isClosedStatus(task.status) || task.status === 'failed') {
    throw new HubError('任务已结束，不能调整共识稿或登记新复核。请先重开或重试任务。', 'task/consensus-frozen', 409);
  }
}

export function installTaskActions(HubService) {
  Object.assign(HubService.prototype, {
    // ---------------- dispatch / queue helpers ----------------

    queuedTasksForSession(state, sessionId) {
      if (!sessionId) return [];
      return (state.tasks || [])
        .filter((task) => task && !task.archivedAt && task.status === 'assigned' && task.queueState === 'queued' && task.executor?.sessionId === sessionId)
        .slice()
        .sort((a, b) => String(a.queueEnteredAt || a.createdAt || '').localeCompare(String(b.queueEnteredAt || b.createdAt || ''))
          || (Number(String(a.id).replace(/\D/g, '')) - Number(String(b.id).replace(/\D/g, ''))));
    },

    sessionHasQueueBlocker(state, sessionId) {
      if (!sessionId) return false;
      const active = (state.tasks || []).some((task) => task && !task.archivedAt
        && task.executor?.sessionId === sessionId
        && ['in_progress', 'blocked'].includes(task.status));
      if (active) return true;
      return (state.tasks || []).some((task) => task && !task.archivedAt
        && (task.collaborationWaits || []).some((wait) => wait.sessionId === sessionId && ['waiting', 'satisfied'].includes(wait.status)));
    },

    async wakeQueueIfReady(c, sessionId, reason = '', opts = {}) {
      const state = c.state;
      if (!sessionId) return null;
      const record = (state.sessionRecords || []).find((item) => item.id === sessionId);
      if (record?.queuePaused) return null;
      if (this.sessionHasQueueBlocker(state, sessionId)) return null;
      const queued = this.queuedTasksForSession(state, sessionId);
      if (queued.length === 0) return null;
      const next = queued[0];
      if (next.queueNotifiedAt && !opts.force) return null;
      next.queueNotifiedAt = nowIso();
      this.queueNotify(
        c,
        sessionId,
        `[任务中心] 队列下一项：${next.id}「${next.title}」${reason ? `（${reason}）` : ''}。请用 hub_task action=claim 接取并继续；当前会话队列还有 ${queued.length} 项。`,
        { allowSelf: true },
      );
      this.log(state, c, {
        type: 'task',
        action: 'queue-notified',
        level: 'detail',
        label: '任务 · 队列唤醒',
        title: `通知会话处理队列下一项 ${next.id}`,
        description: `${reason ? reason + '；' : ''}队列共 ${queued.length} 项；当前项：${next.id} ${next.title}`,
        taskId: next.id,
        requirementId: next.requirementId || undefined,
        sessionId,
      });
      return next;
    },

    async placeTaskInQueue(c, task, sessionId, opts = {}) {
      const state = c.state;
      const sid = clean(sessionId);
      if (!sid) throw new HubError('加入队列需要指定目标会话（session_id）', 'task/session-required', 400);
      if (sid !== c.agent?.id) await this.sessionInWorkspace(c, sid);
      if (task.worktree && !task.worktree.cleanedAt && task.executor?.sessionId !== sid) {
        try {
          const targetAgent = c.agent && c.agent.id === sid ? c.agent : await this.resolveAgentById(sid);
          const reuse = await this.enterTaskWorktree(task, targetAgent);
          if (!reuse || reuse.missing) throw new Error('原 worktree 目录缺失');
        } catch (error) {
          throw new HubError(`目标会话无法进入任务既有 worktree：${error?.message || error}`, 'task/worktree-reuse-failed', 400);
        }
      }
      const now = nowIso();
      const label = clean(opts.label) || (task.executor?.sessionId === sid ? task.executor?.label : '') || `会话 ${short(sid)}`;
      const newDraft = this.resumeFailedSubmission(c, task, now);
      replaceCoordinationExecutor(task, { kind: 'session', sessionId: sid, label, createdByHub: false }, now);
      task.attachedToTaskId = null;
      task.blocked = null;
      task.status = 'assigned';
      task.queueState = 'queued';
      task.queueEnteredAt = now;
      task.queueNotifiedAt = null;
      task.dispatchLock = opts.locked === true;
      task.dispatchSource = opts.source || 'queue';
      task.dispatchReason = clean(opts.reason) || '加入会话队列';
      task.updatedAt = now;
      if (task.nodes?.[0] && task.nodes[0].status === 'pending') {
        task.nodes[0].status = 'active';
        task.nodes[0].startedAt = now;
      }
      if (typeof this.recordTaskLink === 'function') {
        this.recordTaskLink(c, task, 'executing', { sessionId: sid, turn: null, source: opts.source || 'queue' });
      }
      this.citeMemoriesForTask(state, task);
      const position = this.queuedTasksForSession(state, sid).findIndex((item) => item.id === task.id) + 1;
      this.log(state, c, {
        type: 'task',
        action: opts.logAction || 'queued',
        level: 'key',
        label: opts.logLabel || '任务 · 加入队列',
        title: opts.logTitle || `${task.id} 加入会话 ${short(sid)} 的队列`,
        description: `${opts.description || task.dispatchReason}；队列位置：第 ${position || 1} 位${newDraft ? `；已发布修改稿 ${newDraft.draftId}，旧稿同意不继承。` : ''}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
        sessionId: sid,
      });
      if (opts.autoInvite !== false && typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'queue');
      }
      return { task: this.compactTask(state, task), sessionId: sid, queuePosition: position || null };
    },

    async autoDispatchTask(c, task) {
      if (!task || task.archivedAt || task.executor || !['unclaimed', 'failed'].includes(task.status)) return null;
      if (task.autoDispatch === false || task.dispatchLock === true) return null;
      const mode = this.dispatchModeFor(c.settings, c.ws.id);
      if (mode === 'suggest') return { mode, action: 'suggest', reason: '工作区派发模式为仅建议；未改派执行者。' };
      const state = c.state;
      const req = task.requirementId ? state.requirements.find((item) => item.id === task.requirementId) : null;

      if (mode === 'auto' && task.allowSubagentDelegation === true) {
        const parentId = task.sourceSessionId || req?.coordinatorSessionId || null;
        const parentAgent = parentId ? this.ctx.agents?.get?.(parentId) || null : null;
        const activeSubagents = parentId
          ? (state.tasks || []).filter((item) => !item.archivedAt && item.executor?.kind === 'subagent'
            && item.executor.parentSessionId === parentId && ['assigned', 'in_progress', 'blocked'].includes(item.status))
          : [];
        const subagents = this.ctx.get?.('subagents');
        if (parentAgent && subagents?.startActivation && activeSubagents.length < 1) {
          try {
            const res = await this.dispatchSubagentTask({ ...c, payload: { id: task.id, parent_session: parentId } });
            task.dispatchSource = 'auto';
            task.dispatchReason = `自动派发：父会话 ${short(parentId)} 明确允许委派子代理（当前并发上限 1）。`;
            task.dispatchLock = false;
            task.queueState = null;
            task.queueEnteredAt = null;
            task.queueNotifiedAt = null;
            task.updatedAt = nowIso();
            this.log(state, c, {
              type: 'task',
              action: 'auto-dispatched',
              level: 'key',
              label: '任务 · 自动派发',
              title: `${task.id} 自动派发给子代理`,
              description: task.dispatchReason,
              taskId: task.id,
              requirementId: task.requirementId || undefined,
              sessionId: res.childId,
            });
            return { mode, action: 'subagent', sessionId: res.childId, reason: task.dispatchReason, candidates: [] };
          } catch (error) {
            if (Array.isArray(c.warnings)) c.warnings.push(`自动派发子代理失败：${error?.message || error}；继续尝试其他路由。`);
          }
        }
      }

      const candidates = this.dispatchCandidates(state, task);
      if (candidates.length > 0) {
        const pick = candidates[0];
        const reason = `${mode === 'queue' ? '自动入队' : '自动派发'}：${pick.reasons.join('；')}。目标会话 ${pick.label}，当前已有 ${pick.queueLength} 项排队。`;
        await this.placeTaskInQueue(c, task, pick.sessionId, {
          reason,
          source: mode === 'queue' ? 'auto-queue' : 'auto-dispatch',
          locked: false,
          logAction: mode === 'queue' ? 'auto-queued' : 'auto-dispatched',
          logLabel: mode === 'queue' ? '任务 · 自动入队' : '任务 · 自动派发',
          logTitle: `${task.id} ${mode === 'queue' ? '自动加入' : '自动派发到'} ${pick.label} 的队列`,
          description: reason,
        });
        let woke = null;
        if (mode === 'auto') {
          const rec = (state.sessionRecords || []).find((item) => item.id === pick.sessionId);
          if (!rec?.queuePaused && !this.sessionHasQueueBlocker(state, pick.sessionId)) {
            woke = await this.wakeQueueIfReady(c, pick.sessionId, '自动派发');
          }
        }
        return { mode, action: mode === 'queue' ? 'queued' : (woke ? 'woke' : 'queued'), sessionId: pick.sessionId, reason, candidates: candidates.slice(0, 3) };
      }

      if (mode === 'queue') {
        task.dispatchReason = '自动入队：没有可复用的相关会话，任务留在待认领池（自动入队模式不新建会话）。';
        task.dispatchSource = 'auto';
        task.updatedAt = nowIso();
        this.log(state, c, {
          type: 'task',
          action: 'auto-dispatch-skipped',
          level: 'detail',
          label: '任务 · 自动入队跳过',
          title: `${task.id} 留在待认领池`,
          description: task.dispatchReason,
          taskId: task.id,
          requirementId: task.requirementId || undefined,
        });
        return { mode, action: 'pool', reason: task.dispatchReason, candidates: [] };
      }

      try {
        const res = await this.dispatchSessionTask({ ...c, payload: { id: task.id, worktree: false } });
        task.dispatchSource = 'auto';
        task.dispatchReason = '自动派发：没有可复用的相关会话，创建新的独立会话。';
        task.dispatchLock = false;
        task.queueState = 'queued';
        task.queueEnteredAt = nowIso();
        task.queueNotifiedAt = nowIso();
        task.updatedAt = nowIso();
        this.log(state, c, {
          type: 'task',
          action: 'auto-dispatched',
          level: 'key',
          label: '任务 · 自动派发',
          title: `${task.id} 自动派发到新会话`,
          description: task.dispatchReason,
          taskId: task.id,
          requirementId: task.requirementId || undefined,
          sessionId: res.sessionId,
        });
        return { mode, action: 'new-session', sessionId: res.sessionId, reason: task.dispatchReason, candidates: [] };
      } catch (error) {
        task.dispatchReason = `自动派发失败：${error?.message || error}；任务留在待认领池。`;
        task.dispatchSource = 'auto';
        task.updatedAt = nowIso();
        if (Array.isArray(c.warnings)) c.warnings.push(`自动派发 ${task.id} 失败：${error?.message || error}`);
        this.log(state, c, {
          type: 'task',
          action: 'auto-dispatch-failed',
          level: 'key',
          label: '任务 · 自动派发失败',
          title: `${task.id} 自动派发失败`,
          description: task.dispatchReason,
          taskId: task.id,
          requirementId: task.requirementId || undefined,
        });
        return { mode, action: 'failed', reason: task.dispatchReason, candidates: [] };
      }
    },

    async enqueueTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id || p.task_id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (!['unclaimed', 'assigned', 'failed'].includes(task.status)) {
        throw new HubError(`只有待认领、已分派或失败的任务可以加入队列；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const sid = clean(p.session_id);
      if (!sid) throw new HubError('加入队列需要指定目标会话（session_id）', 'task/session-required', 400);
      const reason = clean(p.reason) || '手动加入会话队列';
      await this.placeTaskInQueue(c, task, sid, {
        reason,
        source: 'manual-queue',
        locked: true,
        logAction: 'queued',
        logLabel: '任务 · 加入队列',
        logTitle: `${task.id} 加入会话 ${short(sid)} 的队列`,
        description: reason,
      });
      const rec = (state.sessionRecords || []).find((item) => item.id === sid);
      let notified = null;
      if (!rec?.queuePaused && !this.sessionHasQueueBlocker(state, sid)) {
        notified = await this.wakeQueueIfReady(c, sid, '手动入队');
      }
      return { task: this.compactTask(state, task), sessionId: sid, notifiedTaskId: notified?.id || null };
    },

    async pauseSessionQueue(c) {
      const state = c.state;
      const p = c.payload;
      const sid = clean(p.session_id || p.id);
      if (!sid) throw new HubError('需要指定会话（session_id）', 'task/session-required', 400);
      if (c.agent && c.agent.id !== sid) throw new HubError('只有该会话本身或用户可以暂停它的队列', 'task/queue-forbidden', 403);
      const record = this.ensureSessionRecord
        ? this.ensureSessionRecord(state, sid, { workspaceId: c.ws.id, source: 'queue' })
        : (state.sessionRecords || []).find((item) => item.id === sid);
      if (!record) throw new HubError('未找到该会话记录', 'task/session-not-found', 404);
      const now = nowIso();
      record.queuePaused = true;
      record.queuePausedAt = now;
      record.queuePausedBy = c.agent?.id || 'user';
      record.updatedAt = now;
      this.log(state, c, {
        type: 'routing',
        action: 'queue-paused',
        level: 'key',
        label: '任务 · 暂停队列',
        title: `会话 ${short(sid)} 的任务队列已暂停`,
        description: '暂停后不自动接取队列中的下一项；已在执行的任务不受影响。',
        sessionId: sid,
      });
      return { sessionId: sid, queuePaused: true, queuedTaskIds: this.queuedTasksForSession(state, sid).map((task) => task.id) };
    },

    async resumeSessionQueue(c) {
      const state = c.state;
      const p = c.payload;
      const sid = clean(p.session_id || p.id);
      if (!sid) throw new HubError('需要指定会话（session_id）', 'task/session-required', 400);
      if (c.agent && c.agent.id !== sid) throw new HubError('只有该会话本身或用户可以恢复它的队列', 'task/queue-forbidden', 403);
      const record = (state.sessionRecords || []).find((item) => item.id === sid);
      if (!record) throw new HubError('未找到该会话记录', 'task/session-not-found', 404);
      const now = nowIso();
      record.queuePaused = false;
      record.queueResumedAt = now;
      record.queueResumedBy = c.agent?.id || 'user';
      record.updatedAt = now;
      this.log(state, c, {
        type: 'routing',
        action: 'queue-resumed',
        level: 'key',
        label: '任务 · 恢复队列',
        title: `会话 ${short(sid)} 的任务队列已恢复`,
        description: this.sessionHasQueueBlocker(state, sid) ? '会话当前仍有执行中/阻塞任务或等待中的进度；队列暂不自动推进。' : '若存在排队任务，将通知会话接取下一项。',
        sessionId: sid,
      });
      const notified = await this.wakeQueueIfReady(c, sid, '队列已恢复', { force: true });
      return { sessionId: sid, queuePaused: false, notifiedTaskId: notified?.id || null, queuedTaskIds: this.queuedTasksForSession(state, sid).map((task) => task.id) };
    },

    async clearSessionQueue(c) {
      const state = c.state;
      const p = c.payload;
      const sid = clean(p.session_id || p.id);
      if (!sid) throw new HubError('需要指定会话（session_id）', 'task/session-required', 400);
      if (c.agent && c.agent.id !== sid) throw new HubError('只有该会话本身或用户可以清空它的队列', 'task/queue-forbidden', 403);
      const queued = this.queuedTasksForSession(state, sid);
      const now = nowIso();
      for (const task of queued) {
        task.status = 'unclaimed';
        replaceCoordinationExecutor(task, null, now);
        task.attachedToTaskId = null;
        task.blocked = null;
        task.queueState = null;
        task.queueEnteredAt = null;
        task.queueNotifiedAt = null;
        task.dispatchLock = false;
        task.dispatchSource = 'queue-cleared';
        task.dispatchReason = '会话队列被清空，退回待认领池。';
        task.updatedAt = now;
        this.resetNodes(task, 'unclaimed');
        this.log(state, c, {
          type: 'task',
          action: 'queue-cleared',
          level: 'key',
          label: '任务 · 清空队列',
          title: `${task.id} 从会话队列退回待认领池`,
          description: clean(p.reason) || '会话队列被清空。',
          taskId: task.id,
          requirementId: task.requirementId || undefined,
          sessionId: sid,
        });
      }
      return { sessionId: sid, releasedTaskIds: queued.map((task) => task.id) };
    },

    // ---------------- create / update ----------------

    async createTask(c, { allowDelegatedDefault = false } = {}) {
      const state = c.state;
      const p = c.payload;
      const title = clean(p.title);
      if (!title) throw new HubError('任务标题不能为空', 'task/title-required', 400);
      const type = has(p, 'type') ? clean(p.type).toLowerCase() || 'feature' : 'feature';
      if (!TASK_TYPES[type]) {
        throw new HubError(`未知任务类型：${type}；可选：${TASK_TYPE_KEYS.join('、')}`, 'task/invalid-type', 400);
      }
      const priority = has(p, 'priority') ? clean(p.priority).toUpperCase() || 'P2' : 'P2';
      if (!PRIORITIES.includes(priority)) throw new HubError(`优先级必须是 ${PRIORITIES.join(' / ')}`, 'task/invalid-priority', 400);
      const size = has(p, 'size') ? clean(p.size).toUpperCase() : 'M';
      if (size && !SIZES.includes(size)) throw new HubError(`大小必须是 ${SIZES.join(' / ')}`, 'task/invalid-size', 400);
      let req = null;
      let requirementId = null;
      if (has(p, 'requirement_id') && clean(p.requirement_id)) {
        req = this.requireRequirement(state, p.requirement_id);
        if (!['confirmed', 'active'].includes(req.status)) {
          throw new HubError(`需求 ${req.id} 当前是「${req.status}」，只有已确认或进行中的需求才能关联任务。`, 'task/requirement-state', 400);
        }
        requirementId = req.id;
      }
      let moduleId = null;
      if (has(p, 'module_id') || has(p, 'module')) {
        moduleId = this.resolveModuleId(state, has(p, 'module_id') ? p.module_id : p.module);
      } else if (req?.moduleId) {
        moduleId = req.moduleId;
      }
      const tags = has(p, 'tags') ? splitTags(p.tags) : [];
      const checklistLines = this.parseChecklist(p.checklist ?? []);
      const checklist = [];
      for (const line of checklistLines.slice(0, 100)) checklist.push({ id: `c${checklist.length + 1}`, text: line, done: false });
      const acceptanceSteps = has(p, 'acceptance_steps') ? buildAcceptanceSteps(p.acceptance_steps) : [];
      const acceptanceNote = has(p, 'acceptance_note') ? cleanAcceptanceNote(p.acceptance_note) : '';
      const now = nowIso();
      const fromAgent = Boolean(c.agent?.id || c.sessionId);
      const autoDispatch = has(p, 'auto_dispatch')
        ? asBool(p.auto_dispatch, true)
        : (Boolean(requirementId) || !c.agent);
      const task = {
        id: store.nextId(state, 'T'),
        title,
        description: clean(p.description),
        acceptance: clean(p.acceptance),
        type,
        priority,
        size,
        tags,
        moduleId,
        requirementId,
        relatedTo: null,
        status: 'unclaimed',
        nodes: this.newNodes(type),
        checklist,
        checklistSeq: checklist.length,
        acceptanceSteps,
        acceptanceNote,
        executor: null,
        queueState: null,
        queueEnteredAt: null,
        dispatchLock: false,
        dispatchReason: '',
        dispatchSource: null,
        autoDispatch,
        allowSubagentDelegation: has(p, 'allow_subagent') ? asBool(p.allow_subagent, false) : false,
        worktree: null,
        attachedToTaskId: null,
        result: null,
        memoryRefs: { cited: [], produced: [] },
        sourceSessionId: fromAgent ? (c.agent?.id || c.sessionId) : (clean(p.source_session_id) || null),
        sourceLabel: fromAgent ? (c.actor?.label || null) : null,
        sourceTurn: null,
        sourceSessionTitle: null,
        collaborators: [],
        sourceTurn: null,
        sourceSessionTitle: null,
        collaborators: [],
        blocked: null,
        collaborationInvites: [],
        collaborationWatches: [],
        collaborationSignals: [],
        collaborationWaits: [],
        failure: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        submittedAt: null,
        completedAt: null,
        cancelledAt: null,
        archivedAt: null,
      };
      if (allowDelegatedDefault) admitDelegatedTask(c, task);
      state.tasks.push(task);
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'created',
        level: 'key',
        label: '任务 · 创建',
        title: `${task.id} 新建任务：${task.title}`,
        description: [TASK_TYPES[type].label, requirementId ? `需求 ${requirementId}` : ''].filter(Boolean).join(' · '),
        taskId: task.id,
        requirementId: task.requirementId || undefined,
        moduleId: task.moduleId || undefined,
      });
      if (task.sourceSessionId && typeof this.recordTaskLink === 'function') {
        this.recordTaskLink(c, task, 'created', { sessionId: task.sourceSessionId, source: 'task' });
      }
      let dispatchDecision = null;
      try {
        dispatchDecision = await this.autoDispatchTask(c, task);
      } catch (error) {
        c.warnings.push(`自动派发检查失败：${error?.message || error}`);
      }
      return { task: this.compactTask(state, task), dispatchDecision };
    },

    async reportRegression(c) {
      const state = c.state;
      const p = c.payload;
      const source = this.requireTask(state, p.id);
      if (source.archivedAt) throw new HubError(`原任务 ${source.id} 已归档，请先恢复后再报告回归。`, 'task/archived', 400);
      if (source.status !== 'done') {
        throw new HubError(`只有已完成（验收通过）的任务可以报告回归；${source.id} 当前是「${TASK_STATUS_LABELS[source.status]}」。`, 'task/invalid-state', 400);
      }
      const title = clean(p.title) || `[回归] ${source.title}`;
      if (!title) throw new HubError('关联缺陷标题不能为空', 'task/title-required', 400);
      const priority = has(p, 'priority') ? clean(p.priority).toUpperCase() || source.priority || 'P2' : (source.priority || 'P2');
      if (!PRIORITIES.includes(priority)) throw new HubError(`优先级必须是 ${PRIORITIES.join(' / ')}`, 'task/invalid-priority', 400);
      const rawSize = has(p, 'size') ? clean(p.size).toUpperCase() : (source.size || 'S');
      const size = rawSize || '';
      if (size && !SIZES.includes(size)) throw new HubError(`大小必须是 ${SIZES.join(' / ')}`, 'task/invalid-size', 400);
      const now = nowIso();
      const req = source.requirementId ? state.requirements.find((r) => r.id === source.requirementId) || null : null;
      if (req) {
        if (req.archivedAt) throw new HubError(`需求 ${req.id} 已归档，请先恢复需求再报告回归。`, 'requirement/archived', 400);
        if (req.status === 'cancelled') throw new HubError(`需求 ${req.id} 已取消，请先重新打开需求再报告回归。`, 'requirement/reopen-required', 400);
        if (req.status === 'on_hold' || req.status === 'draft') {
          throw new HubError(`需求 ${req.id} 当前是「${REQUIREMENT_STATUS_LABELS[req.status] || req.status}」，请先恢复或确认需求再报告回归。`, 'requirement/invalid-state', 400);
        }
        if (req.status === 'done') {
          req.status = 'active';
          req.completedAt = null;
          req.updatedAt = now;
          this.log(state, c, {
            type: 'requirement',
            action: 'reopened',
            level: 'key',
            label: '需求 · 自动重开',
            title: `${req.id} 因任务 ${source.id} 报告回归而恢复进行中`,
            requirementId: req.id,
            taskId: source.id,
          });
        }
      }
      let moduleId = source.moduleId || null;
      if (has(p, 'module_id')) moduleId = p.module_id ? this.resolveModuleId(state, p.module_id) : null;
      const tags = has(p, 'tags') ? splitTags(p.tags) : [...new Set([...(source.tags || []), 'regression'])];
      const sourceSummary = source.result && source.result.summary ? `\n原任务结果摘要：${source.result.summary}` : '';
      const description = has(p, 'description')
        ? clean(p.description)
        : `回归自 ${source.id}「${source.title}」。${sourceSummary}\n\n现象 / 复现步骤：\n期望结果：\n实际结果：\n环境 / 版本：\n影响范围：`;
      const acceptance = has(p, 'acceptance')
        ? clean(p.acceptance)
        : '回归缺陷修复并验证通过；相关回归测试结果已提交。';
      const checklistLines = this.parseChecklist(p.checklist ?? []);
      const checklist = [];
      for (const line of checklistLines.slice(0, 100)) checklist.push({ id: `c${checklist.length + 1}`, text: line, done: false });
      const fromAgent = Boolean(c.agent?.id || c.sessionId);
      const task = {
        id: store.nextId(state, 'T'),
        title,
        description,
        acceptance,
        type: 'bug',
        priority,
        size,
        tags,
        moduleId,
        requirementId: req ? req.id : null,
        relatedTo: source.id,
        status: 'unclaimed',
        nodes: this.newNodes('bug'),
        checklist,
        checklistSeq: checklist.length,
        acceptanceSteps: [],
        acceptanceNote: '',
        executor: null,
        worktree: null,
        attachedToTaskId: null,
        result: null,
        memoryRefs: { cited: [], produced: [] },
        sourceSessionId: fromAgent ? (c.agent?.id || c.sessionId) : (clean(p.source_session_id) || null),
        sourceLabel: fromAgent ? (c.actor?.label || null) : null,
        blocked: null,
        failure: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        submittedAt: null,
        completedAt: null,
        cancelledAt: null,
        archivedAt: null,
      };
      state.tasks.push(task);
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'regression',
        level: 'key',
        label: '任务 · 回归',
        title: `${source.id} 报告回归，新建关联缺陷 ${task.id}：${task.title}`,
        description: `回归自 ${source.id}「${source.title}」`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
        moduleId: task.moduleId || undefined,
      });
      this.log(state, c, {
        type: 'task',
        action: 'regression_reported',
        level: 'key',
        label: '任务 · 回归报告',
        title: `${source.id} 被报告回归 → ${task.id}「${task.title}」`,
        description: `关联缺陷 ${task.id} 已创建，原任务历史保留`,
        taskId: source.id,
        requirementId: source.requirementId || undefined,
        moduleId: source.moduleId || undefined,
      });
      await this.activateRequirementIfConfirmed(state, c, task);
      if (task.sourceSessionId && typeof this.recordTaskLink === 'function') {
        this.recordTaskLink(c, task, 'created', { sessionId: task.sourceSessionId, source: 'task' });
      }
      return { task: this.compactTask(state, task), source: this.compactTask(state, source) };
    },

    async updateTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再编辑', 'task/archived', 400);
      const reviewScopeFields = { title: task.title, description: task.description, acceptance: task.acceptance,
        type: task.type, module_id: task.moduleId, module: task.moduleId, requirement_id: task.requirementId, requirement: task.requirementId };
      if (isDelegatedProtectedCompletion(task) && Object.entries(reviewScopeFields).some(([key, value]) => has(p, key) && clean(p[key]) !== clean(value))) {
        throw new HubError('委托评审已按原范围归集。请先重开，再修改任务内容或归属。', 'delegated-review/collected-frozen', 409);
      }
      if (has(p, 'title')) {
        const title = clean(p.title);
        if (!title) throw new HubError('任务标题不能为空', 'task/title-required', 400);
        task.title = title;
      }
      if (has(p, 'description')) task.description = clean(p.description);
      if (has(p, 'acceptance')) task.acceptance = clean(p.acceptance);
      if (has(p, 'priority')) {
        const priority = clean(p.priority).toUpperCase();
        if (!PRIORITIES.includes(priority)) throw new HubError(`优先级必须是 ${PRIORITIES.join(' / ')}`, 'task/invalid-priority', 400);
        task.priority = priority;
      }
      if (has(p, 'size')) {
        const size = clean(p.size).toUpperCase();
        if (size && !SIZES.includes(size)) throw new HubError(`大小必须是 ${SIZES.join(' / ')}`, 'task/invalid-size', 400);
        task.size = size || null;
      }
      if (has(p, 'type')) {
        const type = clean(p.type).toLowerCase();
        if (!TASK_TYPES[type]) throw new HubError(`未知任务类型：${type}`, 'task/invalid-type', 400);
        if (task.type !== type) {
          if (task.status !== 'unclaimed') {
            throw new HubError('任务已经开始流转，不能改类型；请新建一个任务。', 'task/type-locked', 400);
          }
          task.type = type;
          task.nodes = this.newNodes(type);
        }
      }
      if (has(p, 'tags')) task.tags = splitTags(p.tags);
      if (has(p, 'auto_dispatch')) task.autoDispatch = asBool(p.auto_dispatch, task.autoDispatch !== false);
      if (has(p, 'allow_subagent')) task.allowSubagentDelegation = asBool(p.allow_subagent, false);
      if (has(p, 'acceptance_steps') || has(p, 'acceptance_note')) {
        if (['review', 'done'].includes(task.status)) {
          throw new HubError('验收步骤在任务提交后已锁定；请先退回修改或重新打开任务后再编辑。', 'task/acceptance-locked', 400);
        }
        if (has(p, 'acceptance_steps')) task.acceptanceSteps = buildAcceptanceSteps(p.acceptance_steps);
        if (has(p, 'acceptance_note')) task.acceptanceNote = cleanAcceptanceNote(p.acceptance_note);
      }
      if (has(p, 'module_id') || has(p, 'module')) {
        task.moduleId = this.resolveModuleId(state, has(p, 'module_id') ? p.module_id : p.module);
      }
      if (has(p, 'requirement_id') || has(p, 'requirement')) {
        const raw = has(p, 'requirement_id') ? p.requirement_id : p.requirement;
        if (raw === null || raw === undefined || clean(raw) === '') {
          task.requirementId = null;
        } else {
          const req = this.requireRequirement(state, raw);
          if (!['confirmed', 'active'].includes(req.status)) {
            throw new HubError(`只能关联已确认或进行中的需求；${req.id} 当前是「${req.status}」。`, 'task/requirement-state', 400);
          }
          task.requirementId = req.id;
          if (!has(p, 'module_id') && !has(p, 'module') && !task.moduleId && req.moduleId) task.moduleId = req.moduleId;
        }
      }
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'updated',
        level: 'detail',
        label: '任务 · 更新',
        title: `更新任务 ${task.id}：${task.title}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
        moduleId: task.moduleId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    // ---------------- claim / share ----------------

    async claimTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const delegatedClaim = p.delegated_claim === 'ordinary' ? undefined : p.delegated_claim;
      if (delegatedClaim != null && !['preserve', 'manual'].includes(delegatedClaim)) {
        throw new HubError('不支持的委托认领方式。', 'delegated-review/invalid-claim-mode', 400);
      }
      if (delegatedClaim === 'manual' || (delegatedClaim === 'preserve' && !c.agent)) requireDelegatedOwner(c.delegatedOwner, c.agent);
      if ((!c.agent || task.delegatedReview?.lane === 'development') && !delegatedClaim && requiresDelegatedClaimChoice(state, task)) {
        throw new HubError('请明确选择保留委托资格或按人工认领。', 'delegated-review/claim-mode-required', 409);
      }
      if (delegatedClaim === 'manual' && (task.startedAt || !task.delegatedReview?.admissionVersion)) {
        throw new HubError('任务已不是待首次开工的委托候选。请返回核对。', 'delegated-review/stale-claim-mode', 409);
      }
      const sessionId = c.agent?.id || clean(p.session_id) || c.sessionId;
      if (!sessionId) throw new HubError('认领任务需要会话身份（session_id）', 'task/session-required', 400);
      if (task.status === 'in_progress' && task.executor?.sessionId === sessionId) {
        if (delegatedClaim === 'preserve') {
          assertPreservedDelegatedClaim(this, c, task);
          c.skipStateSave = true;
        }
        return { task: this.compactTask(state, task), already: true };
      }
      if (task.status !== 'unclaimed' && task.status !== 'assigned') {
        throw new HubError(`任务 ${task.id} 当前是「${TASK_STATUS_LABELS[task.status]}」，不能被认领。`, 'task/invalid-state', 400);
      }
      if (task.executor?.sessionId && task.executor.sessionId !== sessionId) {
        throw new HubError(`任务已分派给 ${task.executor.label || task.executor.sessionId}；请先改派或退回认领池。`, 'task/assigned-elsewhere', 400);
      }
      if (!c.agent || c.agent.id !== sessionId) await this.sessionInWorkspace(c, sessionId);
      if (delegatedClaim === 'preserve' && task.worktree) {
        throw new HubError('任务关联了工作树，不能保留委托资格。请返回核对，或明确选择人工验收。', 'delegated-review/claim-would-require-manual', 409);
      }
      if (task.worktree && !task.worktree.cleanedAt) {
        try {
          const targetAgent = c.agent && c.agent.id === sessionId ? c.agent : await this.resolveAgentById(sessionId);
          const reuse = await this.enterTaskWorktree(task, targetAgent);
          if (!reuse || reuse.missing) throw new Error('原 worktree 目录缺失');
        } catch (error) {
          throw new HubError(`认领任务需要进入其既有 worktree，但失败：${error?.message || error}。请先恢复或清理该 worktree。`, 'task/worktree-reuse-failed', 400);
        }
      }
      let label = clean(p.session_label) || task.executor?.label || '';
      let executor;
      if (task.executor && task.executor.sessionId === sessionId) {
        executor = { ...task.executor, label: task.executor.label || label || `会话 ${short(sessionId)}` };
      } else {
        let subagent = false;
        let parentSessionId;
        let agentName;
        if (c.agent && c.agent.id === sessionId && this.isSubagentAgent(c.agent)) {
          subagent = true;
          try {
            const names = this.ctx.get?.('subagents')?.namesOf?.(c.agent);
            agentName = names?.self;
            parentSessionId = c.agent?.parentId;
            if (!parentSessionId) {
              const root = this.ctx.get?.('subagents')?.rootOf?.(c.agent);
              parentSessionId = root?.id;
            }
          } catch {
            /* ignore */
          }
        }
        executor = {
          kind: subagent ? 'subagent' : 'session',
          sessionId,
          label: label || (subagent && agentName ? `子代理 ${agentName}` : c.actor?.kind === 'agent' ? c.actor.label : `会话 ${short(sessionId)}`),
          createdByHub: false,
          ...(subagent ? { agentName, parentSessionId } : {}),
        };
      }
      const assertPreserved = delegatedClaim === 'preserve' ? preserveDelegatedFirstClaim(this, c, task, executor) : null;
      const now = nowIso();
      if (delegatedClaim === 'manual') task.delegatedReview.manualReason ||= 'claim-manual';
      replaceCoordinationExecutor(task, executor, now);
      if (!task.startedAt && task.delegatedReview?.admissionVersion) markDelegatedStart(this, c, task);
      if (assertPreserved) {
        const previous = c.beforeDelegatedCommit;
        c.beforeDelegatedCommit = () => { previous?.(); assertPreserved(); };
      }
      task.status = 'in_progress';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.startedAt = task.startedAt || now;
      task.blocked = null;
      task.lastProgressAt = now;
      task.updatedAt = now;
      if (typeof this.recordTaskLink === 'function') {
        this.recordTaskLink(c, task, 'executing', { sessionId, turn: null, source: 'claim' });
      }
      this.claimNodes(task);
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'claimed',
        level: 'key',
        label: '任务 · 接取',
        title: `${task.id} 已接取：${task.title}`,
        description: `执行者：${executor.label}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      await this.activateRequirementIfConfirmed(state, c, task);
      if (typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'claim');
      }
      if (!c.agent || c.agent.id !== sessionId) {
        this.queueNotify(c, sessionId, this.buildHandoff(state, task));
      }
      return { task: this.compactTask(state, task), executor };
    },

    async assignTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (['done', 'cancelled'].includes(task.status)) {
        throw new HubError(`任务已处于「${TASK_STATUS_LABELS[task.status]}」；请先重新打开或重试。`, 'task/invalid-state', 400);
      }
      if (task.status === 'review') {
        throw new HubError('任务正在待验收；请先退回修改或验收后再改派。', 'task/review', 400);
      }
      const sessionId = clean(p.session_id);
      if (!sessionId) throw new HubError('指派需要指定目标会话（session_id）', 'task/session-required', 400);
      if (c.agent?.id !== sessionId) await this.sessionInWorkspace(c, sessionId);
      const label = clean(p.session_label) || (task.executor?.sessionId === sessionId ? task.executor.label : '') || `会话 ${short(sessionId)}`;
      const now = nowIso();
      if (task.executor?.sessionId === sessionId && task.status === 'in_progress') {
        task.executor.label = task.executor.label || label;
        task.updatedAt = now;
        this.queueNotify(c, sessionId, this.buildHandoff(state, task));
        return { task: this.compactTask(state, task), warnings: ['该会话已经在执行此任务；已发送提醒而不是重复改派。'] };
      }
      if (task.worktree && !task.worktree.cleanedAt) {
        try {
          const targetAgent = c.agent && c.agent.id === sessionId ? c.agent : await this.resolveAgentById(sessionId);
          const reuse = await this.enterTaskWorktree(task, targetAgent);
          if (!reuse || reuse.missing) throw new Error('原 worktree 目录缺失');
        } catch (error) {
          throw new HubError(`目标会话无法进入任务既有 worktree：${error?.message || error}。请先恢复或清理该 worktree。`, 'task/worktree-reuse-failed', 400);
        }
      }
      const newDraft = this.resumeFailedSubmission(c, task, now);
      replaceCoordinationExecutor(task, { kind: 'session', sessionId, label, createdByHub: false }, now);
      task.attachedToTaskId = null;
      task.blocked = null;
      task.nextStep = null;
      task.status = 'assigned';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = true;
      task.dispatchSource = 'manual';
      task.dispatchReason = clean(p.reason) || '手动指派/改派，锁定执行者';
      task.lastProgressAt = now;
      task.updatedAt = now;
      if (typeof this.recordTaskLink === 'function') {
        this.recordTaskLink(c, task, 'executing', { sessionId, turn: null, source: 'assign' });
      }
      if (task.nodes[0] && task.nodes[0].status === 'pending') {
        task.nodes[0].status = 'active';
        task.nodes[0].startedAt = now;
      }
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'assigned',
        level: 'key',
        label: '任务 · 指派',
        title: `${task.id} 指派给 ${label}`,
        description: `执行者：${label}${newDraft ? `；已发布修改稿 ${newDraft.draftId}，旧稿同意不继承。` : ''}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      if (typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'assign');
      }
      this.queueNotify(c, sessionId, this.buildHandoff(state, task));
      return { task: this.compactTask(state, task) };
    },

    async dispatchSessionTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (task.status !== 'unclaimed' && task.status !== 'assigned') {
        throw new HubError(`只有待认领或已分派的任务可以新建独立会话派发；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const warnings = [];
      const title = `${task.id} · ${task.title}`;
      let created;
      try {
        created = await this.ctx.sessionController.create({ workspaceId: c.ws.id });
      } catch (error) {
        throw new HubError(`创建独立会话失败：${error?.message || error}`, 'task/session-create-failed', 400);
      }
      const sessionId = created.sessionId;
      let agent = this.ctx.agents.get(sessionId);
      if (!agent) {
        try {
          agent = await this.resolveAgentById(sessionId);
        } catch (error) {
          try {
            await this.ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: false });
          } catch {
            /* best effort cleanup of the blank session */
          }
          throw new HubError(`会话已创建但无法获取 Agent：${error?.message || error}`, 'task/session-unavailable', 400);
        }
      }
      let renamed = false;
      try {
        const sessionTitle = this.ctx.get?.('sessionTitle');
        if (sessionTitle?.rename) {
          sessionTitle.rename(agent.session, title);
          renamed = true;
        }
      } catch {
        /* ignore */
      }
      if (!renamed) {
        try {
          await this.ctx.sessionController.rename({ sessionId, title });
        } catch {
          /* title is cosmetic */
        }
      }
      let worktree = null;
      if (task.worktree && !task.worktree.cleanedAt) {
        try {
          const reuse = await this.enterTaskWorktree(task, agent);
          if (!reuse || reuse.missing) throw new Error('原 worktree 目录缺失');
          worktree = { ...task.worktree, path: reuse.path || task.worktree.path, branch: reuse.branch || task.worktree.branch };
          warnings.push(`已复用既有 worktree（${worktree.branch}）`);
        } catch (error) {
          try { await this.ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity: false }); } catch { /* best effort */ }
          throw new HubError(`复用既有 worktree 失败：${error?.message || error}。请先恢复或清理该 worktree 后再派发。`, 'task/worktree-reuse-failed', 400);
        }
      } else if (asBool(p.worktree, false)) {
        try {
          worktree = await this.createTaskWorktree(c.ws, task, agent);
          if (!worktree.path) {
            warnings.push('worktree 服务没有返回目录；任务会话仍创建成功');
            worktree = null;
          }
        } catch (error) {
          warnings.push(`worktree 创建失败：${error?.message || error}；已改为在工作区目录执行`);
        }
      }
      const now = nowIso();
      replaceCoordinationExecutor(task, { kind: 'session', sessionId, label: title, createdByHub: true, archived: false }, now);
      if (worktree) task.worktree = worktree;
      task.attachedToTaskId = null;
      task.blocked = null;
      task.status = 'assigned';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = true;
      task.dispatchSource = 'manual';
      task.dispatchReason = clean(p.reason) || '手动派发到新会话，锁定执行者';
      task.updatedAt = now;
      if (typeof this.recordTaskLink === 'function') {
        // Hub-dispatched sessions are task-linked from the start. They belong in
        // the session ledger, but narrow-B must still skip them because they
        // already have a dispatched task.
        this.recordTaskLink(c, task, 'executing', { sessionId, turn: null, source: 'dispatch', title });
      }
      if (task.nodes[0] && task.nodes[0].status === 'pending') {
        task.nodes[0].status = 'active';
        task.nodes[0].startedAt = now;
      }
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'dispatched',
        level: 'key',
        label: '任务 · 派发',
        title: `${task.id} 派发到独立会话`,
        description: `会话 ${title}${worktree ? ` · worktree ${worktree.branch}` : ''}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      if (typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'dispatch_session');
      }
      this.queueNotify(c, sessionId, this.buildHandoff(state, task));
      return { task: this.compactTask(state, task), sessionId, worktree, warnings };
    },

    async dispatchSubagentTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (task.status !== 'unclaimed' && task.status !== 'assigned') {
        throw new HubError(`只有待认领或已分派的任务可以派给子代理；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const subagents = this.ctx.get?.('subagents');
      if (!subagents?.startActivation) throw new HubError('子代理服务未启用，无法派给子代理。', 'task/subagent-unavailable', 400);
      let parent = c.agent || null;
      const parentId = clean(p.parent_session);
      if (parentId && (!c.agent || parentId !== c.agent.id)) {
        if (c.agent?.id !== parentId) await this.sessionInWorkspace(c, parentId);
        parent = await this.resolveAgentById(parentId);
      }
      if (!parent) throw new HubError('派给子代理需要指定一个活跃的父会话（parent_session）。', 'task/parent-required', 400);
      const name = this.sanitizeAgentName(p.name, task);
      const handoff = this.buildHandoff(state, task);
      let activation;
      try {
        activation = await subagents.startActivation({
          provider: 'spawn',
          label: `${task.id} · ${task.title}`,
          name,
          prompt: [{ type: 'text', text: handoff }],
          parent,
          signal: new AbortController().signal,
          delivery: 'parent',
        });
      } catch (error) {
        throw new HubError(`派给子代理失败：${error?.message || error}`, 'task/subagent-failed', 400);
      }
      const childId = activation?.childId || activation?.id;
      if (!childId) throw new HubError('子代理已启动但未返回会话标识', 'task/subagent-failed', 500);
      const now = nowIso();
      replaceCoordinationExecutor(task, {
        kind: 'subagent',
        sessionId: childId,
        parentSessionId: parent.id,
        agentName: activation.name || name,
        label: `子代理 ${activation.name || name}`,
        createdByHub: true,
      }, now);
      task.attachedToTaskId = null;
      task.blocked = null;
      task.status = 'in_progress';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = true;
      task.dispatchSource = 'manual';
      task.dispatchReason = clean(p.reason) || '手动派发给子代理，锁定执行者';
      task.startedAt = task.startedAt || now;
      task.updatedAt = now;
      this.claimNodes(task);
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'dispatched',
        level: 'key',
        label: '任务 · 派发',
        title: `${task.id} 派发给子代理 ${task.executor.agentName}`,
        description: `父会话 ${short(parent.id)} · 子代理已启动，视为已接取`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      await this.activateRequirementIfConfirmed(state, c, task);
      if (typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'dispatch_subagent');
      }
      return { task: this.compactTask(state, task), childId, name: task.executor.agentName };
    },

    async attachTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      const host = this.requireTask(state, p.host_task_id);
      if (task.id === host.id) throw new HubError('任务不能并入自己', 'task/attach-self', 400);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (!['unclaimed', 'assigned'].includes(task.status)) {
        throw new HubError('只有待认领或已分派的任务可以并入活跃任务。', 'task/invalid-state', 400);
      }
      if (task.worktree && !task.worktree.cleanedAt) throw new HubError('该任务已绑定自己的 worktree，不能并入其它任务。', 'task/attach-worktree', 400);
      if (host.archivedAt || !['assigned', 'in_progress', 'blocked', 'review'].includes(host.status)) {
        throw new HubError('只能并入已分派/进行中/阻塞/待验收中的活跃任务。', 'task/host-not-active', 400);
      }
      if (host.executor?.kind !== 'session' || !host.executor?.sessionId) {
        throw new HubError('宿主任务必须有一个独立会话（当前宿主执行者不是独立会话）。', 'task/host-no-session', 400);
      }
      await this.sessionInWorkspace(c, host.executor.sessionId);
      const now = nowIso();
      replaceCoordinationExecutor(task, { ...host.executor, archived: false }, now);
      if (host.worktree) task.worktree = JSON.parse(JSON.stringify(host.worktree));
      task.attachedToTaskId = host.id;
      task.blocked = null;
      task.status = 'assigned';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = true;
      task.dispatchSource = 'manual';
      task.dispatchReason = '并入活跃任务会话，锁定执行者';
      task.updatedAt = now;
      if (task.nodes[0] && task.nodes[0].status === 'pending') {
        task.nodes[0].status = 'active';
        task.nodes[0].startedAt = now;
      }
      this.citeMemoriesForTask(state, task);
      this.log(state, c, {
        type: 'task',
        action: 'attached',
        level: 'key',
        label: '任务 · 并入',
        title: `${task.id} 并入 ${host.id} 的会话`,
        description: `宿主任务：${host.id} ${host.title}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      if (typeof this.autoInviteWatchingCollaborators === 'function') {
        this.autoInviteWatchingCollaborators(c, task, 'attach');
      }
      this.queueNotify(
        c,
        host.executor.sessionId,
        this.buildHandoff(state, task, { extra: `本任务并入你正在处理的 ${host.id}「${host.title}」所在会话；请分别认领、推进并提交结果。` }),
      );
      return { task: this.compactTask(state, task), hostTaskId: host.id };
    },

    async releaseTask(c) {
      const state = c.state;
      const task = this.requireTask(state, c.payload.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (task.status !== 'assigned') {
        throw new HubError(`只有已分派·待接取的任务可以退回认领池；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      replaceCoordinationExecutor(task, null);
      task.attachedToTaskId = null;
      task.blocked = null;
      task.nextStep = null;
      task.status = 'unclaimed';
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = false;
      this.resetNodes(task, 'unclaimed');
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'released',
        level: 'key',
        label: '任务 · 退回池',
        title: `${task.id} 退回认领池`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    async blockTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (!['assigned', 'in_progress'].includes(task.status)) {
        throw new HubError(`只有已分派或进行中的任务可以标记阻塞；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const reason = clean(p.reason);
      if (!reason) throw new HubError('标记阻塞需要填写原因', 'task/block-reason-required', 400);
      const now = nowIso();
      task.blocked = { reason, since: now, previousStatus: task.status };
      task.status = 'blocked';
      task.lastProgressAt = now;
      task.updatedAt = now;
      const blockedEvent = this.log(state, c, {
        type: 'task',
        action: 'blocked',
        level: 'key',
        label: '任务 · 阻塞',
        title: `${task.id} 阻塞：${reason}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      this.emitRequirementMilestone(c, task, blockedEvent, { reason });
      return { task: this.compactTask(state, task) };
    },

    async unblockTask(c) {
      const task = this.requireTask(c.state, c.payload.id);
      if (task.status !== 'blocked') throw new HubError('任务没有处于阻塞状态', 'task/invalid-state', 400);
      const now = nowIso();
      task.status = task.blocked?.previousStatus || 'in_progress';
      task.blocked = null;
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.log(c.state, c, {
        type: 'task',
        action: 'unblocked',
        level: 'key',
        label: '任务 · 解除阻塞',
        title: `${task.id} 解除阻塞`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(c.state, task) };
    },

    async reformatTaskNotes(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再整理共享笔记', 'task/archived', 400);
      this.assertExecutor(c, task, '整理共享笔记格式');
      const noteId = clean(p.note_id);
      const notes = (state.taskNotes || []).filter((n) => n.taskId === task.id && (!noteId || n.id === noteId));
      if (notes.length === 0) throw new HubError('未找到要整理的共享笔记', 'task/note-not-found', 404);
      const now = nowIso();
      const changed = [];
      for (const note of notes) {
        const normalized = normalizeSharedNoteFormat(note.content);
        if (normalized === note.content) continue;
        note.content = normalized;
        note.updatedAt = now;
        changed.push(note.id);
      }
      if (changed.length > 0) {
        if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);
        this.log(state, c, {
          type: 'task',
          action: 'notes-formatted',
          level: 'key',
          label: '任务 · 笔记格式',
          title: `${task.id} 整理共享笔记格式：${changed.join('、')}`,
          description: '仅对可安全识别的结构整理共享笔记，不改原始措辞与结论；如有派生任务记忆则同步刷新。',
          taskId: task.id,
          requirementId: task.requirementId || undefined,
        });
      }
      return { task: this.compactTask(state, task), changed, unchangedCount: notes.length - changed.length };
    },

    rotateConsensusDraft(task, label, now, actor) {
      const raw = task.consensus && typeof task.consensus === 'object' ? task.consensus : { required: false, reviews: [] };
      const reviews = Array.isArray(raw.reviews) ? raw.reviews : [];
      const submissions = Array.isArray(task.submissions) ? task.submissions : [];
      const versions = [raw.draft?.draftVersion, task.result?.consensusBinding?.draftVersion,
        ...reviews.map((review) => review?.draftVersion),
        ...submissions.map((result) => result?.consensusBinding?.draftVersion)];
      const previousVersion = versions.reduce((max, v) => isPositiveVersion(Number(v)) ? Math.max(max, Number(v)) : max, 0);
      const version = previousVersion + 1;
      if (!isPositiveVersion(version)) throw new HubError('共识稿版本已达到上限，不能发布新稿。', 'task/consensus-version-limit', 409);
      const draft = {
        draftId: `${task.id}-D${version}`,
        draftVersion: version,
        draftLabel: clean(label).slice(0, 120) || `第 ${version} 稿`,
        createdAt: now,
        createdBy: actor || null,
      };
      raw.draft = draft;
      raw.reviews = reviews;
      task.consensus = raw;
      return draft;
    },

    openConsensusRevision(c, task, label, now) {
      const { required, draft } = this.taskConsensusInfo(task);
      if (!required && !(task.result && consensusSubmissionInfo(task, required, draft).state === 'unverifiable')) return null;
      // An ambiguous legacy submission can't establish that it was ordinary
      // when submitted. Give it a fresh draft rather than guessing a binding.
      task.consensus = { ...task.consensus, required: true };
      return this.rotateConsensusDraft(task, label, now, { sessionId: c.agent?.id || null, label: c.actor?.label || '你' });
    },

    resumeFailedSubmission(c, task, now) {
      if (task.status !== 'failed') return null;
      if (task.result) clearAcceptanceTicks(task);
      return this.openConsensusRevision(c, task, '失败后修改稿', now);
    },

    async setTaskDelivery(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再修改交付授权', 'task/archived', 400);
      const mode = has(p, 'delivery_mode') ? p.delivery_mode : p.mode;
      if (typeof mode !== 'string' || !has(TASK_DELIVERY_MODES, mode) || (has(p, 'mode') && p.mode !== mode)) {
        throw new HubError('交付方式只能是 read_only（只读，在会话回复）或 task_delivery（任务内交付）', 'task/delivery-invalid', 400);
      }
      const isUser = !c.agent && c.actor?.kind === 'user';
      if (mode === 'task_delivery' && !isUser) {
        throw new HubError('只有用户可明确允许任务内交付；执行者或协作者不能替用户扩大授权。', 'task/delivery-needs-user', 403);
      }
      if (mode === 'read_only') {
        if (!isUser && !c.agent?.id) throw new HubError('只有执行者或用户可以设为只读交付。', 'task/delivery-forbidden', 403);
        this.assertExecutor(c, task, '设置只读交付');
      }
      const rawActions = has(p, 'allowed_actions') ? p.allowed_actions : [];
      if (!Array.isArray(rawActions) || [...rawActions].some((action) => typeof action !== 'string' || !has(TASK_DELIVERY_ACTIONS, action))) {
        throw new HubError('允许动作必须是仅包含 post_report、mark_progress 的数组。', 'task/delivery-action-invalid', 400);
      }
      if (mode === 'read_only' && rawActions.length > 0) throw new HubError('只读交付不得同时授予动作。', 'task/delivery-action-invalid', 400);
      if (mode === 'task_delivery' && rawActions.length === 0) throw new HubError('任务内交付需要明确选择 post_report 或 mark_progress。', 'task/delivery-actions-required', 400);
      const allowedActions = [...new Set(rawActions)];
      const now = nowIso();
      task.delivery = {
        mode,
        allowedActions,
        grantedBy: c.agent ? { sessionId: c.agent.id, label: c.actor?.label || '执行者' } : { sessionId: null, label: '你' },
        grantedAt: now,
      };
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'delivery-policy',
        level: 'key',
        label: '任务 · 交付授权',
        title: `${task.id} 交付方式：${TASK_DELIVERY_MODES[mode]}`,
        description: mode === 'task_delivery'
          ? `用户明确允许：${allowedActions.map((a) => TASK_DELIVERY_ACTIONS[a]).join('、')}；授权仅覆盖这些动作，不包含其他写入或状态变更。`
          : '只读模式：协作者在会话回复；任务内不归集协作者报告，除非用户或执行者人工转录并注明来源。',
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), delivery: this.taskDeliveryInfo(task) };
    },

    async deliverTaskReport(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再回传报告', 'task/archived', 400);
      if (!['assigned', 'in_progress', 'blocked', 'review'].includes(task.status)) {
        throw new HubError(`任务当前为「${TASK_STATUS_LABELS[task.status]}」，不能回传复核报告。`, 'task/invalid-state', 400);
      }
      const content = noteText(p.report ?? p.content);
      if (!content) throw new HubError('回传报告内容不能为空（report）', 'task/report-required', 400);
      if (content.length > 8000) throw new HubError('回传报告过长（最多 8000 字）', 'task/report-too-long', 400);
      const { role } = this.assertTaskCollaborationWrite(c, task, 'post_report');
      const agentId = c.agent?.id || null;
      const reportedSessionId = clean(p.reported_session_id);
      const isManual = role !== 'collaborator';
      if (isManual && !reportedSessionId) {
        throw new HubError('人工转录必须填写来源会话（reported_session_id）并注明转录人', 'task/report-source-required', 400);
      }
      if (!isManual && (reportedSessionId || clean(p.reported_from_label))) {
        throw new HubError('只有执行者或用户可以人工转录协作者报告。协作者回传会记录当前会话为来源。', 'task/report-forbidden', 403);
      }
      if (p.progress_key !== undefined && typeof p.progress_key !== 'string') {
        throw new HubError('进度点标识（progress_key）必须是字符串。', 'task/progress-key-required', 400);
      }
      const progressKey = this.progressKeyOf(p.progress_key);
      const progressTitle = clean(p.progress_title || p.title).slice(0, 120);
      let signal;
      if (progressKey) {
        if (!['assigned', 'in_progress', 'blocked'].includes(task.status)) {
          throw new HubError('只有进行中的协同任务可以标记进度点；待验收或终态任务不登记进度。', 'task/progress-inactive', 400);
        }
        ({ signal } = this.assertTaskCollaborationWrite(c, task, 'mark_progress', { progressKey, progressTitle }));
      }
      const now = nowIso();
      const actor = c.actor || c.agent || { kind: 'user', label: '你' };
      let note;
      if (isManual) {
        const sourceRec = (state.sessionRecords || []).find((r) => r.id === reportedSessionId);
        const sourceLabel = clean(p.reported_from_label) || (sourceRec && sourceRec.title) || `会话 ${short(reportedSessionId)}`;
        note = this.appendTaskNoteRecord(state, {
          task,
          authorSessionId: agentId || null,
          authorRole: role,
          content,
          actor,
          source: 'manual-transcription',
          reportedFromSessionId: reportedSessionId,
          reportedFromLabel: sourceLabel,
          transcribedByLabel: actor.label || (agentId ? `会话 ${short(agentId)}` : '你'),
        });
      } else {
        note = this.appendTaskNoteRecord(state, {
          task,
          authorSessionId: agentId,
          authorRole: 'collaborator',
          content,
          actor,
          source: 'collaborator-report',
        });
      }
      note.visibility = 'visible';
      task.updatedAt = now;
      if (typeof this.refreshTaskMemoryFromNotes === 'function') this.refreshTaskMemoryFromNotes(state, task);

      let progressMarked = false;
      let progressAlreadyReached = false;
      let satisfied = [];
      if (progressKey) {
        this.ensureTaskProgressLists(task);
        if (signal && signal.status === 'reached') {
          progressAlreadyReached = true;
        } else {
          if (!signal) {
            signal = {
              id: store.nextId(state, 'SG'),
              taskId: task.id,
              key: progressKey,
              title: progressTitle || progressKey,
              description: clean(p.progress_description || p.description).slice(0, 1000),
              ownerSessionId: null,
              createdBy: agentId || 'user',
              createdByLabel: actor.label || '',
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
          signal.status = 'reached';
          signal.reachedAt = now;
          signal.reachedBy = agentId || 'user';
          signal.reachedByLabel = actor.label || '';
          signal.reachedNote = clean(p.progress_note || p.note).slice(0, 2000) || `报告已回传 ${note.id}`;
          signal.updatedAt = now;
          progressMarked = true;
          satisfied = satisfyCoordinationWaits(task, now);
          task.lastProgressAt = now;
          task.updatedAt = now;
        }
      }
      this.log(state, c, {
        type: 'task',
        action: 'report-delivered',
        level: 'key',
        label: isManual ? '任务 · 人工转录报告' : '任务 · 协作者回传',
        title: isManual
          ? `${task.id} 人工转录报告 ${note.id}（来源 ${note.reportedFromLabel}）`
          : `${task.id} 收到协作者回传 ${note.id}`,
        description: [
          isManual ? `来源会话：${note.reportedFromLabel}；转录人：${note.transcribedByLabel}` : `回传会话：${actor.label || agentId}`,
          progressKey ? `标记进度点：${progressKey}` : '未标记进度点',
          `已保存为任务共享笔记 ${note.id}`,
        ].join('；'),
        taskId: task.id,
        sessionId: agentId || note.reportedFromSessionId || undefined,
        noteId: note.id,
        requirementId: task.requirementId || undefined,
      });
      if (progressMarked) {
        this.log(state, c, {
          type: 'task',
          action: 'progress-reached',
          level: 'key',
          label: '任务 · 进度到达',
          title: `${task.id} 进度点「${signal.title}」已到达`,
          description: `${isManual ? '人工转录报告' : '协作者回传报告'} ${note.id}${progressKey ? `；标记：${progressKey}` : ''}${satisfied.length ? `；满足等待 ${satisfied.map((w) => w.id).join('、')}` : '；当前没有等待，不需要唤醒'}`,
          taskId: task.id,
          sessionId: agentId || undefined,
          requirementId: task.requirementId || undefined,
        });
      }
      const requests = stageCoordinationWakes(task, satisfied, { noteId: note.id, progressKey });
      return afterCoordinationCommit(this, c, task, requests, (current, wakes) => {
        const counts = { accepted: 0, failed: 0, pending: 0, unknown: 0, not_needed: 0 };
        for (const wake of wakes) counts[wake.status] += 1;
        const notNeeded = wakes.length === 0 || counts.not_needed === wakes.length;
        const progress = progressMarked ? `已标记进度 ${progressKey}` : progressAlreadyReached ? `进度 ${progressKey} 此前已到达` : '未标记进度';
        const outcome = notNeeded ? '本次无需投递，不自动开启会话。' : [
          counts.accepted ? `会话已接收 ${counts.accepted} 条唤醒（仅表示入队接收）` : '',
          counts.failed ? `投递失败 ${counts.failed} 条` : '',
          counts.pending ? `待投递 ${counts.pending} 条` : '',
          counts.unknown ? `接收待确认 ${counts.unknown} 条` : '',
          counts.not_needed ? `无需投递 ${counts.not_needed} 条` : '',
        ].filter(Boolean).join('；') + '。';
        return {
          task: this.compactTask(c.state, current), note: { ...note }, wakes,
          receipt: { saved: true, noteId: note.id, progressKey: progressKey || null, progressMarked, progressAlreadyReached, waitsSatisfied: satisfied.length, wakes: counts.accepted, notNeeded, deliveryCounts: counts },
          message: `报告已保存为任务记录 ${note.id}；${progress}；${outcome}`,
        };
      });
    },

    async setTaskConsensus(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再调整双方确认', 'task/archived', 400);
      this.assertExecutor(c, task, '设置双方确认');
      assertConsensusEditable(task);
      const hasAny = has(p, 'required') || has(p, 'new_draft') || has(p, 'draft_label');
      if (!hasAny) throw new HubError('需要提供 required（是否要求双方确认）、new_draft（是否发布新稿）或 draft_label（稿件名称）', 'task/consensus-empty', 400);
      const now = nowIso();
      const raw = task.consensus && typeof task.consensus === 'object' ? task.consensus : { required: false, reviews: [] };
      const wasRequired = raw.required === true;
      raw.reviews = Array.isArray(raw.reviews) ? raw.reviews : [];
      if (has(p, 'required')) raw.required = asBool(p.required, false);
      task.consensus = raw;
      const actor = { sessionId: c.agent?.id || null, label: c.actor?.label || '你' };
      let createdDraft = null;
      if (asBool(p.new_draft, false)) {
        createdDraft = this.rotateConsensusDraft(task, p.draft_label, now, actor);
      } else if (raw.required && (!raw.draft || !wasRequired)) {
        createdDraft = this.rotateConsensusDraft(task, p.draft_label || (raw.draft ? '重新要求确认稿' : '初稿'), now, actor);
      } else if (has(p, 'draft_label') && raw.draft) {
        raw.draft.draftLabel = clean(p.draft_label).slice(0, 120) || raw.draft.draftLabel;
        task.consensus = raw;
      } else {
        task.consensus = raw;
      }
      task.lastProgressAt = now;
      task.updatedAt = now;
      const info = this.taskConsensusInfo(task);
      this.log(state, c, {
        type: 'task',
        action: 'consensus-updated',
        level: 'key',
        label: '任务 · 双方确认',
        title: `${task.id} ${info.required ? '要求双方确认' : '取消双方确认强制'}${createdDraft ? `，发布新稿「${createdDraft.draftLabel}」（${createdDraft.draftId}）` : ''}`,
        description: info.draft
          ? `当前稿：${info.draft.label}（${info.draft.id}，版本 ${info.draft.version}）；状态：${info.stateLabel}${createdDraft ? '；新稿不继承此前稿件同意，需重新复核' : ''}`
          : '当前未建立稿件；普通任务默认不要求双方确认。',
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), consensus: this.taskConsensusInfo(task), newDraft: createdDraft ? { ...createdDraft } : null };
    },

    async reviewTaskConsensus(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，不能提交复核意见', 'task/archived', 400);
      if (!c.agent) throw new HubError('只有已接受的协作者会话可以登记复核意见；用户不能代替协作者确认。', 'task/consensus-reviewer-required', 403);
      if (this.sessionRoleInTask(task, c.agent.id) !== 'collaborator') {
        throw new HubError('只有该任务已接受的协作者可以提交复核意见；执行者或无关会话不能代替复核。', 'task/consensus-forbidden', 403);
      }
      assertConsensusEditable(task);
      const info = this.taskConsensusInfo(task);
      if (!info.required) throw new HubError('任务未要求双方确认，无需登记共识复核。', 'task/consensus-not-required', 400);
      if (!info.draft) throw new HubError('尚未建立当前稿，无法登记复核意见。', 'task/consensus-no-draft', 400);
      const decision = p.decision;
      if (typeof decision !== 'string' || !has(CONSENSUS_DECISIONS, decision)) throw new HubError('复核结论只能是 agree（同意）或 changes_requested（要求修改）', 'task/consensus-decision-invalid', 400);
      const comment = clean(p.comment || p.note).slice(0, 2000);
      if (decision === 'changes_requested' && !comment) throw new HubError('要求修改需要填写意见（comment）', 'task/consensus-comment-required', 400);
      if (typeof p.draft_id !== 'string' || !p.draft_id.trim() || !isPositiveVersion(p.draft_version)) {
        throw new HubError('请提供实际审阅的稿件标识（draft_id）和正整数版本（draft_version）。', 'task/consensus-draft-ref-required', 400);
      }
      if (p.draft_id !== info.draft.id || p.draft_version !== info.draft.version) {
        throw new HubError('复核所指稿件已不是当前稿。本次意见未登记；请先重新查看并复核当前稿。', 'task/consensus-draft-stale', 409);
      }
      const now = nowIso();
      const raw = task.consensus && typeof task.consensus === 'object' ? task.consensus : { required: true, draft: null, reviews: [] };
      raw.reviews = Array.isArray(raw.reviews) ? raw.reviews : [];
      const review = {
        id: store.nextId(state, 'RV'),
        draftId: p.draft_id,
        draftVersion: p.draft_version,
        explicitDraft: true,
        decision,
        comment,
        reviewerSessionId: c.agent.id,
        reviewerLabel: c.actor?.label || `会话 ${short(c.agent.id)}`,
        createdAt: now,
      };
      raw.reviews.push(review);
      task.consensus = raw;
      task.lastProgressAt = now;
      task.updatedAt = now;
      const after = this.taskConsensusInfo(task);
      this.log(state, c, {
        type: 'task',
        action: 'consensus-review',
        level: 'key',
        label: '任务 · 共识复核',
        title: `${task.id} 复核意见：${CONSENSUS_DECISIONS[decision]}（${info.draft.label} ${info.draft.id}）`,
        description: `确认人：${review.reviewerLabel}；稿件：${info.draft.label}（${info.draft.id}，版本 ${info.draft.version}）${comment ? `；意见：${comment.slice(0, 300)}` : ''}；当前状态：${after.stateLabel}`,
        taskId: task.id,
        sessionId: c.agent.id,
        requirementId: task.requirementId || undefined,
      });
      if (decision === 'changes_requested') {
        const target = task.executor?.sessionId || (task.executor?.kind === 'subagent' ? task.executor.parentSessionId : null);
        if (target) {
          this.queueNotify(c, target, `[任务中心] ${task.id}「${task.title}」当前稿 ${info.draft.label}（${info.draft.id}）被协作者要求修改：${comment}。请处理并发布新稿；协作者不能直接改变任务状态。`);
        }
      }
      return { task: this.compactTask(state, task), consensus: after, review: { ...review } };
    },

    async withdrawSubmission(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      this.assertExecutor(c, task, '撤回待验收提交');
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再撤回提交', 'task/archived', 400);
      if (task.status !== 'review') {
        throw new HubError(`只有待验收的任务可以撤回提交；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      if (!task.result) throw new HubError('任务没有待撤回的提交结果', 'task/no-result', 400);
      checkObservedSubmission(task, p);
      const now = nowIso();
      const withdrawnVersion = Number(task.result.submissionVersion) || (Array.isArray(task.submissions) ? task.submissions.length + 1 : 1);
      const newDraft = this.openConsensusRevision(c, task, '撤回后修改稿', now);
      clearAcceptanceTicks(task);
      task.status = 'in_progress';
      task.completedAt = null;
      task.submittedAt = null;
      task.blocked = null;
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.returnNodes(task);
      this.log(state, c, {
        type: 'task',
        action: 'withdrawn',
        level: 'key',
        label: '任务 · 撤回提交',
        title: `${task.id} 执行者撤回待验收提交（原第 ${withdrawnVersion} 稿）`,
        description: `撤回原因：${clean(p.reason) || '执行者主动撤回'}；上一稿内容与提交快照保留在历史中，本次人工验收勾选已清空，任务回到进行中${newDraft ? `；双方确认稿已转为「${newDraft.draftLabel}」（${newDraft.draftId}），旧稿同意不继承` : ''}。`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), withdrawnVersion, newDraft: newDraft ? { ...newDraft } : null };
    },

    async setTaskNextStep(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.task_id || p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再更新下一步', 'task/archived', 400);
      this.assertExecutor(c, task, '更新下一步与推进信息');
      if (!['assigned', 'in_progress', 'blocked'].includes(task.status)) {
        throw new HubError(`只有已分派、进行中或阻塞的任务可以更新下一步；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const hasAny = has(p, 'next_step') || has(p, 'next_owner') || has(p, 'waiting_for');
      if (!hasAny) throw new HubError('需要提供下一步（next_step）、负责人（next_owner）或等待对象（waiting_for）', 'task/progress-empty', 400);
      const existing = task.nextStep && typeof task.nextStep === 'object' ? task.nextStep : null;
      let text = existing && typeof existing.text === 'string' ? existing.text : '';
      let owner = existing && typeof existing.owner === 'string' ? existing.owner : '';
      let waitingFor = existing && TASK_NEXT_WAITING_FOR.includes(existing.waitingFor) ? existing.waitingFor : '';
      if (has(p, 'next_step')) text = clean(p.next_step).slice(0, 500);
      if (has(p, 'next_owner')) owner = clean(p.next_owner).slice(0, 120);
      if (has(p, 'waiting_for')) {
        const rawWaiting = clean(p.waiting_for).toLowerCase();
        if (['', 'none', '无'].includes(rawWaiting)) waitingFor = '';
        else if (TASK_NEXT_WAITING_FOR.includes(rawWaiting)) waitingFor = rawWaiting;
        else throw new HubError(`等待对象只能是 ${TASK_NEXT_WAITING_FOR.join(' / ')} 或 none`, 'task/progress-invalid', 400);
      }
      const now = nowIso();
      if (!text && !waitingFor) {
        task.nextStep = null;
      } else {
        if (!owner) {
          if (waitingFor === 'user') owner = '用户';
          else if (waitingFor === 'external') owner = '外部';
          else owner = task.executor?.label || '执行者';
        }
        task.nextStep = {
          text,
          owner,
          waitingFor,
          updatedAt: now,
          updatedBy: { sessionId: c.agent?.id || null, label: c.actor?.label || task.executor?.label || '你' },
        };
      }
      task.lastProgressAt = now;
      task.updatedAt = now;
      const waitLabel = waitingFor ? TASK_NEXT_WAITING_FOR_LABELS[waitingFor] : '';
      this.log(state, c, {
        type: 'task',
        action: 'next-step',
        level: 'key',
        label: '任务 · 下一步',
        title: `${task.id} 更新推进信息`,
        description: [
          task.nextStep ? `下一步：${task.nextStep.text || '（未填写）'}` : '已清空下一步',
          task.nextStep ? `由谁：${task.nextStep.owner}` : '',
          waitLabel ? `等待对象：${waitLabel}` : '',
        ].filter(Boolean).join('；'),
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), nextStep: task.nextStep ? { ...task.nextStep } : null };
    },

    // ---------------- node / submit / accept ----------------

    async updateTaskNode(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertExecutor(c, task, '推进节点');
      if (task.status !== 'in_progress') {
        throw new HubError(`只有进行中的任务可以推进节点；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      const node = this.findNode(task, p.node);
      const index = task.nodes.indexOf(node);
      if (index === 0) throw new HubError('「认领」节点由接取自动完成，不需要手动推进。', 'task/node-fixed', 400);
      if (index === task.nodes.length - 1) throw new HubError('「验收」节点由提交结果和验收自动推进，不能手动设置。', 'task/node-fixed', 400);
      this.progressNodeTo(task, index);
      if (has(p, 'note')) node.note = clean(p.note);
      task.lastProgressAt = nowIso();
      task.updatedAt = task.lastProgressAt;
      this.log(state, c, {
        type: 'task',
        action: 'node',
        level: 'detail',
        label: '任务 · 节点',
        title: `${task.id} 到达节点「${node.name}」`,
        description: node.note || '',
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      await this.activateRequirementIfConfirmed(state, c, task);
      return { task: this.compactTask(state, task), node: { ...node } };
    },

    async submitTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertExecutor(c, task, '提交结果');
      if (task.status !== 'in_progress') {
        throw new HubError(`任务当前是「${TASK_STATUS_LABELS[task.status]}」，请先接取并进入进行中再提交结果。`, 'task/invalid-state', 400);
      }
      const summary = noteText(p.result_summary ?? p.summary);
      if (!summary) throw new HubError('提交结果需要填写摘要（result_summary）', 'task/result-required', 400);
      const consensus = this.taskConsensusInfo(task);
      if (consensus.required && !consensus.ready) {
        throw new HubError(consensus.blocker || '当前稿尚未获得协作者同意，不能提交用户验收。', 'task/consensus-required', 409);
      }
      const deliveryDisclosure = normalizeDeliveryDisclosure(p.result_delivery_disclosure);
      const now = nowIso();
      const highestSubmissionVersion = preservePreviousSubmission(task);
      const submissionVersion = Math.max(highestSubmissionVersion + 1, (task.submissions.length || 0) + 1);
      c.artifactWrite = await prepareArtifactFreeze(this, c, task, p.artifact_selection, submissionVersion);
      const result = {
        summary,
        keyPoints: clean(p.result_key_points ?? p.result_keypoints ?? p.result_keyPoints),
        changes: noteText(p.result_changes),
        tests: noteText(p.result_tests),
        risks: noteText(p.result_risks),
        nextSteps: noteText(p.result_next),
        ...(deliveryDisclosure ? { deliveryDisclosure } : {}),
        submittedAt: now,
        submissionVersion,
        consensusBinding: makeConsensusBinding(consensus),
        submittedBySessionId: c.agent?.id || c.sessionId || task.executor?.sessionId || null,
        submittedByLabel: c.actor?.label || task.executor?.label || null,
        lateEvidence: [],
      };
      task.result = result;
      task.status = 'review';
      task.submittedAt = now;
      task.blocked = null;
      task.nextStep = null;
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.submitNodes(task);
      if (task.delegatedReview?.admissionVersion) await stageDelegatedSubmission(this, c, task);
      const visibleSharedNotes = (state.taskNotes || []).filter(
        (note) => note.taskId === task.id && ['visible', 'confirmed'].includes(taskNoteVisibility(note)),
      );
      if (visibleSharedNotes.length === 0) {
        const fallbackContent = this.buildFallbackSharedNoteContent(result);
        const fallbackNote = this.appendTaskNoteRecord(state, {
          task,
          authorSessionId: task.executor?.sessionId || null,
          authorRole: 'executor',
          content: fallbackContent,
          actor: c.actor || c.agent,
          source: 'submit-fallback',
          visibility: 'visible',
          auto: true,
        });
        this.log(state, c, {
          type: 'task',
          action: 'note-fallback',
          level: 'detail',
          label: '任务 · 兜底共享笔记',
          title: `${task.id} 提交时自动生成结果与交接`,
          description: `没有可见共享笔记，已生成 ${fallbackNote.id} 并汇入任务记忆。`,
          taskId: task.id,
          sessionId: task.executor?.sessionId || undefined,
        });
      }
      const taskMemory = this.finalizeTaskMemory(state, task, result);
      const candidates = this.parseCandidates(p.memory_candidates ?? p.memoryCandidates);
      const newMemories = [];
      for (const item of candidates.slice(0, 12)) {
        const scope = item.scope === 'module' && task.moduleId ? 'module' : 'workspace';
        let mem = state.memories.find(
          (m) =>
            m.sourceTaskId === task.id &&
            m.title === item.title &&
            m.content === item.content &&
            (m.status === 'candidate' || m.status === 'active'),
        );
        if (!mem) {
          mem = this.newProjectMemory(state, {
            kind: item.kind,
            title: item.title,
            content: item.content,
            scope,
            moduleId: scope === 'module' ? task.moduleId : null,
            status: 'candidate',
            sourceTaskId: task.id,
            sourceRequirementId: task.requirementId || null,
            sourceSessionId: task.executor?.sessionId || null,
            tags: ['任务产出'],
          });
        }
        if (!newMemories.some((m) => m.id === mem.id)) newMemories.push(mem);
        task.memoryRefs = task.memoryRefs || { cited: [], produced: [] };
        task.memoryRefs.produced = [...new Set([...(task.memoryRefs.produced || []), mem.id])];
      }
      const submittedEvent = this.log(state, c, {
        type: 'task',
        action: 'submitted',
        level: 'key',
        label: '任务 · 提交结果',
        title: `${task.id} 提交了结果，进入待验收`,
        description: summary,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      this.emitRequirementMilestone(c, task, submittedEvent);
      for (const mem of newMemories) {
        this.log(state, c, {
          type: 'memory',
          action: 'candidate',
          level: 'key',
          label: '记忆 · 候选',
          title: `${task.id} 产出候选记忆 ${mem.id}：${mem.title}`,
          description: mem.content.slice(0, 400),
          memoryId: mem.id,
          taskId: task.id,
          requirementId: task.requirementId || undefined,
        });
      }
      await this.activateRequirementIfConfirmed(state, c, task);
      let sessionSummary = null;
      if (typeof this.createSessionSummaryCandidate === 'function'
        && task.executor?.kind === 'session' && task.executor?.sessionId) {
        try {
          sessionSummary = this.createSessionSummaryCandidate(c, {
            sessionId: task.executor.sessionId,
            auto: true,
            targetTaskId: task.id,
            allowEmpty: true,
            actor: { kind: 'system', label: '会话摘要' },
          });
        } catch (error) {
          if (Array.isArray(c.warnings)) c.warnings.push(`自动生成会话摘要失败：${error?.message || error}`);
        }
      }
      const notice = `[任务中心] ${task.id}「${task.title}」提交了结果，等待验收。摘要：${summary.slice(0, 1000)}`;
      const skip = [task.executor?.sessionId];
      const card = {
        type: 'task-result',
        workspaceId: state.workspaceId || c.ws.id,
        taskId: task.id,
        title: task.title,
        requirementId: task.requirementId || null,
        status: 'review',
        summary,
        keyPoints: result.keyPoints,
        changes: result.changes,
        tests: result.tests,
        risks: result.risks,
        nextSteps: result.nextSteps,
        submittedAt: now,
        submittedByLabel: result.submittedByLabel,
        submissionVersion: result.submissionVersion || null,
      };
      const req = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
      const targets = [];
      if (task.sourceSessionId) targets.push(task.sourceSessionId);
      if (req?.sourceSessionId && req.sourceSessionId !== task.sourceSessionId) targets.push(req.sourceSessionId);
      for (const target of targets) {
        this.queueNotify(c, target, notice, { skip, meta: card });
      }
      if (task.executor?.sessionId) {
        await this.wakeQueueIfReady(c, task.executor.sessionId, '当前任务已提交');
      }
      return {
        task: this.compactTask(state, task),
        taskMemory: this.compactTaskMemory(taskMemory),
        candidates: newMemories.map((m) => this.compactProjectMemory(m)),
        sessionSummary: sessionSummary && sessionSummary.memory
          ? { memory: sessionSummary.memory, created: sessionSummary.created, already: sessionSummary.already }
          : null,
      };
    },

    async addTaskEvidence(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id || p.task_id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复后再补录验证证据。', 'task/archived', 400);
      this.assertExecutor(c, task, '补录验证证据');
      if (!task.result) throw new HubError('任务尚未提交结果，不能补录提交后的验证证据。', 'task/result-required', 400);
      if (has(p, 'expected_submission_version') && !['review', 'done'].includes(task.status)) {
        throw new HubError('该提交已不再是本次交付。请关闭补录窗口并重新核对。', 'task/submission-stale', 409);
      }
      checkObservedSubmission(task, p);
      const content = clean(p.content ?? p.text);
      if (!content) throw new HubError('请填写补录的验证证据内容。', 'task/evidence-required', 400);
      const now = nowIso();
      task.result.lateEvidence = Array.isArray(task.result.lateEvidence) ? task.result.lateEvidence : [];
      const evidence = {
        id: 'EV-L' + String(task.result.lateEvidence.length + 1),
        content: content.slice(0, 12000),
        addedAt: now,
        addedBySessionId: c.agent?.id || null,
        addedByLabel: c.actor?.label || (c.agent ? '执行者' : '用户'),
        addedByRole: c.agent ? 'executor' : 'user',
      };
      task.result.lateEvidence.push(evidence);
      task.updatedAt = now;
      this.log(state, c, {
        type: 'task',
        action: 'evidence-added',
        level: 'detail',
        label: '任务 · 验证证据补录',
        title: `${task.id} 补录提交后的验证证据`,
        description: clipText(evidence.content, 1600),
        taskId: task.id,
        requirementId: task.requirementId || undefined,
        sessionId: task.executor?.sessionId || undefined,
      });
      return { task: this.compactTask(state, task), evidence: { ...evidence } };
    },

    async acceptTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (c.agent || c.actor?.kind !== 'user') throw new HubError('验收只能由用户执行；执行者或协作者不能代替用户验收。', 'task/accept-user-only', 403);
      if (task.status !== 'review') {
        throw new HubError(`只有待验收的任务可以验收；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const primary = developmentPrimaryForMember(state, task);
      if (primary) throw new HubError(`此成员须随整功能签收，请打开 ${primary.id} 核对。`, 'delegated-review/development-member-only', 409);
      if (this.delegatedInfo(state, task)?.reason === 'development-owner-decision') {
        throw new HubError('请先到设置 → 委托评审 → 功能开发，为该整功能选择保留人工验收或允许委托。', 'delegated-review/development-owner-decision', 409);
      }
      const bulk = p.bulk_confirm_remaining === true;
      const compareRemaining = bulk || has(p, 'expected_remaining_step_ids');
      const seenIds = p.expected_remaining_step_ids;
      const invalidBulk = () => new HubError('批量确认需要本次提交的有效版本与明确列出的余项。请关闭窗口并重新核对。', 'task/acceptance-bulk-invalid', 400);
      if (has(p, 'bulk_confirm_remaining') && typeof p.bulk_confirm_remaining !== 'boolean') throw invalidBulk();
      if (compareRemaining && (!isPositiveVersion(p.expected_submission_version) || !Array.isArray(seenIds)
          || (bulk ? !seenIds.length : seenIds.length !== 0) || seenIds.length > 50
          || seenIds.some((id) => typeof id !== 'string' || !id || id.length > 128) || new Set(seenIds).size !== seenIds.length)) throw invalidBulk();
      const version = checkObservedSubmission(task, p);
      const feature = developmentAcceptanceSnapshot(state, task);
      if (feature || has(p, 'expected_development_group_key')) {
        if (!c.artifactOwner) throw new HubError('整功能验收需要经过认证的工作区用户。', 'task/accept-user-only', 403);
        if (!feature || !isPositiveVersion(p.expected_submission_version) || p.expected_development_group_key !== feature.key) {
          throw new HubError('整功能成员或提交已变化，请返回后重新核对。', 'delegated-review/stale-development-unit', 409);
        }
        if (feature.pending) throw new HubError('还有功能成员未就绪或包含须先确认的人工步骤。', 'delegated-review/development-members-pending', 409);
        c.manageDelegated = true;
      }
      const submission = this.taskConsensusInfo(task).submission;
      if (submission.state === 'unverifiable') {
        throw new HubError(submission.blocker, 'task/consensus-submission-unverifiable', 409);
      }
      const blocking = state.tasks.filter((t) => t.attachedToTaskId === task.id && !isClosedStatus(t.status));
      if (blocking.length > 0) {
        throw new HubError(
          `还有并入任务未处理：${descList(blocking)}；请先完成、转出或取消这些并入任务，再验收宿主任务。`,
          'task/attached-open',
          400,
        );
      }
      const remaining = compareRemaining && Array.isArray(task.acceptanceSteps) ? task.acceptanceSteps.filter((step) => !step.done) : [];
      if (compareRemaining) {
        const seen = new Set(seenIds);
        const actual = new Set(remaining.map((step) => step.id));
        if (remaining.length !== seen.size || actual.size !== remaining.length || remaining.some((step) => !seen.has(step.id))) {
          throw new HubError('待确认的验收步骤已变化。请关闭验收窗口并重新核对剩余步骤。', 'task/acceptance-remaining-stale', 409);
        }
      }
      const now = nowIso();
      const actorLabel = clean(c.actor.label) || '你';
      for (const step of remaining) {
        step.done = true;
        step.doneBy = actorLabel;
        step.doneAt = now;
      }
      if (task.acceptanceReceipt) {
        const earlier = Array.isArray(task.acceptanceReceiptHistory) ? task.acceptanceReceiptHistory : [];
        task.acceptanceReceiptHistory = [...earlier, task.acceptanceReceipt].slice(-20);
      }
      const receipt = { source: 'user', actorLabel, at: now, submissionVersion: version,
        ...(feature ? { development: { scopeVersion: feature.scopeVersion,
          members: feature.subjects.map(({ id, version, excluded }) => ({ id, submissionVersion: version, excluded })) } } : {}) };
      task.acceptanceReceipt = receipt;
      task.status = 'done';
      task.completedAt = now;
      task.blocked = null;
      task.updatedAt = now;
      this.completeNodes(task);
      for (const subject of feature?.subjects || []) {
        if (subject.excluded) continue;
        const member = state.tasks.find(({ id }) => id === subject.id);
        if (member.status !== 'review') continue;
        member.delegatedReview.developmentCoverage = { source: 'user', primaryTaskId: task.id,
          primarySubmissionVersion: version, memberSubmissionVersion: subject.version, at: now };
        member.status = 'done';
        member.completedAt = now;
        member.updatedAt = now;
        member.lastProgressAt = now;
        member.nextStep = null;
        this.completeNodes(member);
        this.log(state, c, { type: 'task', action: 'development-member-covered', level: 'key', label: '任务 · 随整功能归集',
          title: `${member.id} 随整功能人工验收归集`, taskId: member.id, requirementId: member.requirementId || undefined });
      }
      if (bulk) {
        this.log(state, c, {
          type: 'task', action: 'acceptance-batch', level: 'detail', label: '任务 · 批量确认验收步骤',
          title: `${task.id} 确认剩余 ${remaining.length} 项人工验收步骤`,
          description: `提交版本 ${version}：${remaining.map((step) => step.id).join('、')}`,
          taskId: task.id, requirementId: task.requirementId || undefined,
        });
      }
      const acceptedEvent = this.log(state, c, {
        type: 'task',
        action: 'accepted',
        level: 'key',
        label: '任务 · 验收通过',
        title: `${task.id} 验收通过：${task.title}`,
        description: task.result?.summary || '',
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      this.emitRequirementMilestone(c, task, acceptedEvent);
      const notice = `[任务中心] ${task.id}「${task.title}」已验收通过并归集。摘要：${(task.result?.summary || '').slice(0, 800)}`;
      const skip = [task.executor?.sessionId];
      const req = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
      const targets = [];
      if (task.sourceSessionId) targets.push(task.sourceSessionId);
      if (req?.sourceSessionId && req.sourceSessionId !== task.sourceSessionId) targets.push(req.sourceSessionId);
      for (const target of targets) this.queueNotify(c, target, notice, { skip });
      const emptyCleanup = { notes: [], warnings: [] };
      const acceptedTask = this.compactTask(state, task);
      const waitForCleanup = (task.worktree && !task.worktree.cleanedAt) || (
        task.executor?.kind === 'session' && task.executor.sessionId
        && state.tasks.some((entry) => entry.executor?.sessionId === task.executor.sessionId && entry.executor.createdByHub)
      );
      if (!feature && c.settings.autoCleanup && waitForCleanup) {
        // handleAction holds the workspace lock and calls this only after saveState commits.
        // Cleanup works on a separate state so a later save error cannot pollute the accepted reply.
        c.afterCommit = async () => {
          let cleanup = { notes: [], warnings: [] };
          try {
            const latest = await store.loadState(c.ws.id);
            const current = latest.tasks.find((entry) => entry.id === task.id);
            c.state = latest;
            if (!current || current.archivedAt || current.status !== 'done' || current.acceptanceReceipt?.at !== receipt.at
                || current.acceptanceReceipt?.submissionVersion !== version
                || (isPositiveVersion(Number(current.result?.submissionVersion)) ? Number(current.result.submissionVersion) : null) !== version) {
              cleanup.notes.push('验收后任务或稿件已变化，未执行自动清理。');
            } else {
              const forCleanup = structuredClone(latest);
              const candidate = forCleanup.tasks.find((entry) => entry.id === task.id);
              cleanup = await this.cleanupTask({ ...c, state: forCleanup }, candidate, 'task.accept');
              try {
                await store.saveState(forCleanup);
                c.state = forCleanup;
              } catch {
                cleanup.warnings.push('验收已保存，但清理记录未能保存。请刷新任务核对实际清理状态。');
              }
            }
          } catch {
            cleanup.warnings.push('验收已保存，但未能完成自动清理。请刷新任务核对。');
          }
          for (const warning of cleanup.warnings) c.warnings.push(warning);
          const current = c.state.tasks.find((entry) => entry.id === task.id);
          return { task: current ? this.compactTask(c.state, current) : acceptedTask, cleanup };
        };
      }
      return { task: acceptedTask, cleanup: emptyCleanup };
    },

    async returnTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (c.agent && task.executor?.sessionId !== c.agent.id) {
        throw new HubError('协作者不能直接退回任务或改变状态；请在会话中提醒执行者或用户。', 'task/return-forbidden', 403);
      }
      if (task.status !== 'review') {
        throw new HubError(`只有待验收的任务可以退回修改；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再退回修改。', 'task/archived', 400);
      checkObservedSubmission(task, p);
      const reason = clean(p.reason) || '需要修改';
      const now = nowIso();
      const newDraft = this.openConsensusRevision(c, task, '退回后修改稿', now);
      clearAcceptanceTicks(task);
      task.status = 'in_progress';
      task.completedAt = null;
      task.lastProgressAt = now;
      task.updatedAt = now;
      this.returnNodes(task);
      this.log(state, c, {
        type: 'task',
        action: 'returned',
        level: 'key',
        label: '任务 · 退回修改',
        title: `${task.id} 退回修改：${reason}`,
        description: newDraft ? `双方确认稿已转为 ${newDraft.draftId}，旧稿同意不继承。` : undefined,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      const notice = `[任务中心] ${task.id}「${task.title}」被退回修改：${reason}。请调整后重新提交结果。`;
      if (task.executor?.kind === 'session' && task.executor.sessionId) {
        this.queueNotify(c, task.executor.sessionId, notice);
      } else if (task.executor?.kind === 'subagent' && task.executor.parentSessionId) {
        this.queueNotify(c, task.executor.parentSessionId, notice);
      }
      return { task: this.compactTask(state, task), newDraft };
    },

    async reopenTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再重新打开', 'task/archived', 400);
      if (!['done', 'cancelled', 'failed'].includes(task.status)) {
        throw new HubError(`任务当前是「${TASK_STATUS_LABELS[task.status]}」，不需要重新打开。`, 'task/invalid-state', 400);
      }
      const reason = clean(p.reason);
      const now = nowIso();
      clearAcceptanceTicks(task);
      const linkedReq = task.requirementId ? state.requirements.find((r) => r.id === task.requirementId) : null;
      if (linkedReq) {
        if (linkedReq.archivedAt) {
          throw new HubError(`需求 ${linkedReq.id} 已归档，请先恢复需求再重开任务。`, 'requirement/archived', 400);
        }
        if (linkedReq.status === 'cancelled') {
          throw new HubError(`需求 ${linkedReq.id} 已取消，请先重新打开需求，再重开任务。`, 'requirement/reopen-required', 400);
        }
        if (linkedReq.status === 'done') {
          linkedReq.status = 'active';
          linkedReq.completedAt = null;
          linkedReq.updatedAt = now;
          this.log(state, c, {
            type: 'requirement',
            action: 'reopened',
            level: 'key',
            label: '需求 · 自动重开',
            title: `${linkedReq.id} 因任务 ${task.id} 重开而恢复进行中`,
            requirementId: linkedReq.id,
            taskId: task.id,
          });
        }
      }
      const newDraft = this.openConsensusRevision(c, task, '重开后修改稿', now);
      const auditReason = newDraft ? `${reason ? `${reason}；` : ''}双方确认稿已转为 ${newDraft.draftId}，旧稿同意不继承。` : reason;
      if (task.status === 'done') {
        task.status = 'in_progress';
        task.completedAt = null;
        task.lastProgressAt = now;
        task.updatedAt = now;
        this.submitNodes(task);
        await this.restoreTaskSession(c, task);
        this.log(state, c, {
          type: 'task',
          action: 'reopened',
          level: 'key',
          label: '任务 · 重开',
          title: `${task.id} 重新打开：${task.title}`,
          description: auditReason,
          taskId: task.id,
          requirementId: task.requirementId || undefined,
        });
        if (task.executor?.kind === 'session' && task.executor.sessionId) {
          this.queueNotify(c, task.executor.sessionId, `[任务中心] ${task.id}「${task.title}」已被重新打开，请继续处理后重新提交结果。${reason ? `原因：${reason}` : ''}`);
        }
        return { task: this.compactTask(state, task) };
      }
      task.status = 'unclaimed';
      replaceCoordinationExecutor(task, null, now);
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = false;
      task.attachedToTaskId = null;
      task.blocked = null;
      task.failure = null;
      task.cancelledAt = null;
      if (task.result) preservePreviousSubmission(task);
      task.result = null;
      task.submittedAt = null;
      task.completedAt = null;
      task.updatedAt = now;
      this.resetNodes(task, 'unclaimed');
      this.log(state, c, {
        type: 'task',
        action: 'reopened',
        level: 'key',
        label: '任务 · 重开',
        title: `${task.id} 重新打开，回到待认领`,
        description: auditReason,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    // ---------------- cancel / fail / retry / archive ----------------

    async cancelTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      if (task.status === 'done' || task.status === 'cancelled') {
        throw new HubError(`任务已经是「${TASK_STATUS_LABELS[task.status]}」，不能再取消。`, 'task/invalid-state', 400);
      }
      if (!asBool(p.confirm, false)) throw new HubError('取消任务需要确认（confirm=true）', 'task/confirm-required', 400);
      const blocking = state.tasks.filter((t) => t.attachedToTaskId === task.id && !isClosedStatus(t.status));
      if (blocking.length > 0) {
        throw new HubError(`还有并入任务未处理：${descList(blocking)}；请先完成、转出或取消它们。`, 'task/attached-open', 400);
      }
      const reason = clean(p.reason);
      const now = nowIso();
      task.status = 'cancelled';
      task.cancelledAt = now;
      task.blocked = null;
      task.updatedAt = now;
      if (asBool(p.stop_session, false)) await this.stopExecutor(c, task);
      this.markMemoriesForReview(state, (m) => m.sourceTaskId === task.id, '来源任务已取消');
      this.log(state, c, {
        type: 'task',
        action: 'cancelled',
        level: 'key',
        label: '任务 · 取消',
        title: `${task.id} 已取消：${task.title}`,
        description: reason,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    async failTask(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (['done', 'cancelled', 'failed'].includes(task.status)) {
        throw new HubError(`任务已处于「${TASK_STATUS_LABELS[task.status]}」`, 'task/invalid-state', 400);
      }
      const reason = clean(p.reason) || '执行失败';
      const now = nowIso();
      task.status = 'failed';
      task.failure = { reason, at: now };
      task.blocked = null;
      task.updatedAt = now;
      const failedEvent = this.log(state, c, {
        type: 'task',
        action: 'failed',
        level: 'key',
        label: '任务 · 失败',
        title: `${task.id} 执行失败：${reason}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      this.emitRequirementMilestone(c, task, failedEvent, { reason });
      const notice = `[任务中心] ${task.id}「${task.title}」执行失败：${reason}。可重试、重新派发或取消。`;
      this.queueNotify(c, task.sourceSessionId, notice);
      return { task: this.compactTask(state, task) };
    },

    async retryTask(c) {
      const state = c.state;
      const task = this.requireTask(state, c.payload.id);
      this.assertTaskAssignmentAllowed(c, task);
      if (task.status !== 'failed') throw new HubError('只有失败的任务可以重试', 'task/invalid-state', 400);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const now = nowIso();
      const newDraft = this.resumeFailedSubmission(c, task, now);
      task.status = 'unclaimed';
      task.failure = null;
      replaceCoordinationExecutor(task, null, now);
      task.queueState = null;
      task.queueEnteredAt = null;
      task.queueNotifiedAt = null;
      task.dispatchLock = false;
      task.attachedToTaskId = null;
      task.blocked = null;
      task.updatedAt = now;
      this.resetNodes(task, 'unclaimed');
      this.log(state, c, {
        type: 'task',
        action: 'retried',
        level: 'key',
        label: '任务 · 重试',
        title: `${task.id} 重试，回到待认领`,
        description: newDraft ? `双方确认稿已转为 ${newDraft.draftId}，旧稿同意不继承。` : undefined,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      try {
        await this.autoDispatchTask(c, task);
      } catch (error) {
        c.warnings.push(`重试后的自动派发检查失败：${error?.message || error}`);
      }
      return { task: this.compactTask(state, task) };
    },

    async archiveTask(c) {
      const state = c.state;
      const task = this.requireTask(state, c.payload.id);
      if (task.archivedAt) return { task: this.compactTask(state, task) };
      if (!['done', 'cancelled', 'failed'].includes(task.status)) {
        throw new HubError('只有已完成、已取消或失败的任务可以归档', 'task/invalid-state', 400);
      }
      task.archivedAt = nowIso();
      task.archivedWithRequirementId = null;
      task.updatedAt = task.archivedAt;
      this.log(state, c, {
        type: 'task',
        action: 'archived',
        level: 'key',
        label: '任务 · 归档',
        title: `${task.id} 已归档：${task.title}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    async restoreTask(c) {
      const state = c.state;
      const task = this.requireTask(state, c.payload.id);
      if (!task.archivedAt) return { task: this.compactTask(state, task) };
      task.archivedAt = null;
      task.archivedWithRequirementId = null;
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'restored',
        level: 'detail',
        label: '任务 · 恢复',
        title: `${task.id} 已恢复：${task.title}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    async archiveTasks(c) {
      const state = c.state;
      const ids = taskIdList(c.payload.ids ?? c.payload.task_ids);
      if (ids.length === 0) throw new HubError('请选择要归档的任务', 'task/ids-required', 400);
      if (ids.length > 200) throw new HubError('一次最多归档 200 个任务', 'task/ids-too-many', 400);
      const tasks = ids.map((id) => this.requireTask(state, id));
      const blocking = tasks.filter((t) => !t.archivedAt && !['done', 'cancelled', 'failed'].includes(t.status));
      if (blocking.length > 0) {
        throw new HubError(`以下任务尚未结束，不能归档：${descList(blocking)}。请先完成、取消或等待任务结束。`, 'task/invalid-state', 400);
      }
      const now = nowIso();
      const archived = [];
      const skipped = [];
      for (const task of tasks) {
        if (task.archivedAt) {
          skipped.push(task.id);
          continue;
        }
        task.archivedAt = now;
        task.archivedWithRequirementId = null;
        task.updatedAt = now;
        archived.push(task);
      }
      if (archived.length > 0) {
        this.log(state, c, {
          type: 'task',
          action: 'bulk_archived',
          level: 'key',
          label: '任务 · 批量归档',
          title: `批量归档 ${archived.length} 个任务`,
          description: archived.map((t) => `${t.id}「${t.title}」`).join('、'),
        });
        for (const task of archived) {
          this.log(state, c, {
            type: 'task',
            action: 'archived',
            level: 'detail',
            label: '任务 · 归档',
            title: `${task.id} 已归档：${task.title}`,
            description: '批量归档',
            taskId: task.id,
            requirementId: task.requirementId || undefined,
          });
        }
      }
      return { archivedTaskIds: archived.map((t) => t.id), skippedTaskIds: skipped };
    },

    async restoreTasks(c) {
      const state = c.state;
      const ids = taskIdList(c.payload.ids ?? c.payload.task_ids);
      if (ids.length === 0) throw new HubError('请选择要恢复的任务', 'task/ids-required', 400);
      if (ids.length > 200) throw new HubError('一次最多恢复 200 个任务', 'task/ids-too-many', 400);
      const tasks = ids.map((id) => this.requireTask(state, id));
      const now = nowIso();
      const restored = [];
      const skipped = [];
      for (const task of tasks) {
        if (!task.archivedAt) {
          skipped.push(task.id);
          continue;
        }
        task.archivedAt = null;
        task.archivedWithRequirementId = null;
        task.updatedAt = now;
        restored.push(task);
      }
      if (restored.length > 0) {
        this.log(state, c, {
          type: 'task',
          action: 'bulk_restored',
          level: 'key',
          label: '任务 · 批量恢复',
          title: `批量恢复 ${restored.length} 个任务`,
          description: restored.map((t) => `${t.id}「${t.title}」`).join('、'),
        });
        for (const task of restored) {
          this.log(state, c, {
            type: 'task',
            action: 'restored',
            level: 'detail',
            label: '任务 · 恢复',
            title: `${task.id} 已恢复：${task.title}`,
            description: '批量恢复',
            taskId: task.id,
            requirementId: task.requirementId || undefined,
          });
        }
      }
      return { restoredTaskIds: restored.map((t) => t.id), skippedTaskIds: skipped };
    },

    async cleanupTaskAction(c) {
      const task = this.requireTask(c.state, c.payload.id);
      if (!['done', 'cancelled', 'failed'].includes(task.status)) {
        throw new HubError('只有已完成、已取消或失败的任务可以手动清理安全项；取消/失败的任务不会自动清理。', 'task/invalid-state', 400);
      }
      const cleanup = await this.cleanupTask(c, task, 'manual');
      for (const warning of cleanup.warnings) c.warnings.push(warning);
      return { task: this.compactTask(c.state, task), cleanup };
    },

    // ---------------- acceptance steps ----------------

    async setAcceptance(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再编辑', 'task/archived', 400);
      if (['review', 'done'].includes(task.status)) {
        throw new HubError('验收步骤在任务提交后已锁定；请先退回修改或重新打开任务后再编辑。', 'task/acceptance-locked', 400);
      }
      if (!has(p, 'acceptance_steps') && !has(p, 'acceptance_note')) {
        throw new HubError('缺少验收步骤或验收注意事项', 'task/acceptance-empty', 400);
      }
      if (has(p, 'acceptance_steps')) task.acceptanceSteps = buildAcceptanceSteps(p.acceptance_steps);
      if (has(p, 'acceptance_note')) task.acceptanceNote = cleanAcceptanceNote(p.acceptance_note);
      const now = nowIso();
      task.updatedAt = now;
      const steps = Array.isArray(task.acceptanceSteps) ? task.acceptanceSteps : [];
      this.log(state, c, {
        type: 'task',
        action: 'acceptance_updated',
        level: 'detail',
        label: '任务 · 验收步骤',
        title: `更新 ${task.id} 验收步骤：${steps.length} 步`,
        description: steps.map((s) => `${s.action} → ${s.expect}`).join('；').slice(0, 800),
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task) };
    },

    async toggleAcceptanceStep(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (c.agent || c.actor?.kind !== 'user') throw new HubError('人工验收步骤只能由用户确认。', 'task/accept-user-only', 403);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复再操作', 'task/archived', 400);
      if (task.status !== 'review') {
        throw new HubError(`只有待验收的任务可以确认验收步骤；当前是「${TASK_STATUS_LABELS[task.status]}」。`, 'task/invalid-state', 400);
      }
      checkObservedSubmission(task, p);
      const steps = Array.isArray(task.acceptanceSteps) ? task.acceptanceSteps : [];
      const stepId = clean(p.step_id ?? p.stepId ?? '');
      const step = steps.find((s) => s.id === stepId);
      if (!step) throw new HubError('找不到验收步骤', 'task/acceptance-step-not-found', 404);
      if (has(p, 'expected_step_done') && p.expected_step_done !== Boolean(step.done)) {
        throw new HubError('此验收步骤的确认状态已变化。请刷新后重新核对。', 'task/acceptance-remaining-stale', 409);
      }
      const now = nowIso();
      step.done = !step.done;
      step.doneAt = step.done ? now : null;
      step.doneBy = step.done ? (c.actor?.label || '你') : null;
      task.updatedAt = now;
      const index = steps.indexOf(step);
      this.log(state, c, {
        type: 'task',
        action: 'acceptance_step',
        level: 'detail',
        label: '任务 · 验收步骤',
        title: `${task.id} ${step.done ? '确认' : '取消确认'}验收步骤 ${index + 1}：${step.action.slice(0, 100)}`,
        taskId: task.id,
        requirementId: task.requirementId || undefined,
      });
      return { task: this.compactTask(state, task), step: { ...step } };
    },

    // ---------------- checklist ----------------

    async addChecklist(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const text = clean(p.text);
      if (!text) throw new HubError('检查项内容不能为空', 'task/checklist-required', 400);
      if (!Array.isArray(task.checklist)) task.checklist = [];
      if (task.checklist.length >= 100) throw new HubError('检查项不能超过 100 条', 'task/checklist-limit', 400);
      task.checklistSeq = Number(task.checklistSeq) || task.checklist.length;
      const item = { id: `c${++task.checklistSeq}`, text, done: false };
      task.checklist.push(item);
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'checklist',
        level: 'detail',
        label: '任务 · 检查项',
        title: `${task.id} 添加检查项「${text}」`,
        taskId: task.id,
      });
      return { task: this.compactTask(state, task), item };
    },

    async toggleChecklist(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const item = (task.checklist || []).find((entry) => entry.id === clean(p.item_id));
      if (!item) throw new HubError(`找不到检查项：${p.item_id}`, 'task/checklist-item-not-found', 404);
      item.done = !item.done;
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'checklist',
        level: 'detail',
        label: '任务 · 检查项',
        title: `${task.id} ${item.done ? '勾选' : '取消勾选'}检查项「${item.text}」`,
        taskId: task.id,
      });
      return { task: this.compactTask(state, task), item };
    },

    async removeChecklist(c) {
      const state = c.state;
      const p = c.payload;
      const task = this.requireTask(state, p.id);
      if (task.archivedAt) throw new HubError('任务已归档，请先恢复', 'task/archived', 400);
      const index = (task.checklist || []).findIndex((entry) => entry.id === clean(p.item_id));
      if (index < 0) throw new HubError(`找不到检查项：${p.item_id}`, 'task/checklist-item-not-found', 404);
      const [removed] = task.checklist.splice(index, 1);
      task.updatedAt = nowIso();
      this.log(state, c, {
        type: 'task',
        action: 'checklist',
        level: 'detail',
        label: '任务 · 检查项',
        title: `${task.id} 移除检查项「${removed.text}」`,
        taskId: task.id,
      });
      return { task: this.compactTask(state, task) };
    },
  });
}
