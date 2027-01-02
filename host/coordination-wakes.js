import { randomUUID } from 'node:crypto';
import { nowIso } from './constants.js';
import { recordDelegatedExecutor } from './delegated-policy.js';
import { saveState } from './store.js';

const PROMPT = 'sessionController.prompt';
const FOLLOWUP = 'agent.followup';
const ACTIVE = new Set(['assigned', 'in_progress', 'blocked']);
const ACTIVE_WAIT = new Set(['waiting', 'satisfied']);

function conditionMet(wait, reached) {
  const keys = Array.isArray(wait.conditions) ? wait.conditions : [];
  return keys.length > 0 && (wait.mode === 'any'
    ? keys.some((key) => reached.has(key))
    : keys.every((key) => reached.has(key)));
}

function reachedKeys(task) {
  return new Set((task.collaborationSignals || []).filter((signal) => signal?.status === 'reached').map((signal) => signal.key));
}

export function satisfyCoordinationWaits(task, now) {
  const result = [];
  const reached = reachedKeys(task);
  for (const wait of task.collaborationWaits || []) {
    if (wait?.status !== 'waiting' || !conditionMet(wait, reached)) continue;
    Object.assign(wait, { status: 'satisfied', satisfiedAt: now, updatedAt: now });
    result.push(wait);
  }
  return result;
}

export function cancelCoordinationWaits(task, sessionId, reason, now, waitIds = null) {
  if (!sessionId) return;
  const changedRequests = new Set();
  for (const wait of task.collaborationWaits || []) {
    if (wait?.sessionId !== sessionId || !ACTIVE_WAIT.has(wait.status) || (waitIds && !waitIds.includes(wait.id))) continue;
    Object.assign(wait, { status: 'cancelled', cancelledAt: now, cancelReason: reason, updatedAt: now });
    if (wait.wakeRequestId) changedRequests.add(wait.wakeRequestId);
  }
  for (const delivery of task.collaborationWakeDeliveries || []) {
    if (!changedRequests.has(delivery.requestId) || delivery.status === 'accepted' || delivery.closedAt) continue;
    if (task.collaborationWaits.some((wait) => wait?.wakeRequestId === delivery.requestId && wait.status === 'satisfied')) continue;
    const uncertain = delivery.status === 'sending' || delivery.status === 'unknown';
    Object.assign(delivery, { status: uncertain ? 'unknown' : 'not_needed', closedAt: now, closedReason: reason, updatedAt: now });
  }
}

export function replaceCoordinationExecutor(task, executor, now = nowIso()) {
  const oldId = task.executor?.sessionId;
  recordDelegatedExecutor(task, task.executor);
  recordDelegatedExecutor(task, executor);
  task.executor = executor;
  if (oldId && oldId !== executor?.sessionId && !(task.collaborators || []).some((item) => item?.sessionId === oldId)) {
    cancelCoordinationWaits(task, oldId, '会话不再是任务执行者或协作者；原等待已失效。', now);
  }
}

export function stageCoordinationWakes(task, waits, { noteId = null, progressKey = null } = {}) {
  const groups = new Map();
  for (const wait of waits) {
    if (!wait?.sessionId || wait.status !== 'satisfied' || wait.wakeRequestId) continue;
    if (!groups.has(wait.sessionId)) groups.set(wait.sessionId, []);
    groups.get(wait.sessionId).push(wait);
  }
  const requestIds = [];
  for (const [sessionId, group] of groups) {
    const requestId = randomUUID();
    const now = nowIso();
    const deliveries = task.collaborationWakeDeliveries ||= [];
    deliveries.push({ requestId, sessionId, waitIds: group.map((wait) => wait.id).sort(), noteId, progressKey, status: 'pending', via: null, createdAt: now, updatedAt: now });
    for (const wait of group) Object.assign(wait, { wakeRequestId: requestId, wakeOutcome: 'pending' });
    requestIds.push(requestId);
  }
  return requestIds;
}

export function coordinationDeliveryForWait(task, wait) {
  return task.collaborationWakeDeliveries?.find((delivery) => delivery.requestId === wait.wakeRequestId
    && delivery.sessionId === wait.sessionId && delivery.waitIds.includes(wait.id));
}

function eligibleWaits(service, c, task, delivery) {
  const sid = delivery.sessionId;
  if (task.archivedAt || !ACTIVE.has(task.status) || !service.sessionRoleInTask(task, sid)) return [];
  const registry = service.ctx.workspaceRegistry;
  try {
    if (registry.archivedSessionIds?.includes(sid) || c.ws.archivedSessionIds?.includes(sid)
      || c.state.sessionRecords?.some((rec) => rec.id === sid && rec.archivedAt)) return [];
    let workspace = registry.resolveBySession(sid);
    if (!workspace) {
      const live = service.ctx.agents?.get?.(sid);
      const parent = live?.parentId || live?.parentSessionId;
      if (parent) workspace = registry.resolveBySession(parent);
    }
    if (workspace?.id !== c.ws.id) return [];
  } catch {
    return [];
  }
  const reached = reachedKeys(task);
  const byId = new Map(task.collaborationWaits.map((wait) => [wait?.id, wait]));
  return delivery.waitIds.map((id) => byId.get(id)).filter((wait) => wait?.taskId === task.id
    && wait.sessionId === sid && wait.status === 'satisfied' && wait.wakeRequestId === delivery.requestId
    && conditionMet(wait, reached));
}

// Keep the last known committed snapshot in c.state. A failed receipt write must
// not look successful or be inadvertently persisted by the next group's write.
async function saveWakeChange(service, c, taskId, requestId, change) {
  const task = structuredClone(service.requireTask(c.state, taskId));
  const draft = { ...c.state, tasks: c.state.tasks.map((item) => item.id === taskId ? task : item), counters: { ...c.state.counters }, events: [...c.state.events] };
  const delivery = task.collaborationWakeDeliveries.find((item) => item.requestId === requestId);
  change(draft, task, delivery);
  await saveState(draft);
  c.state = draft;
  return delivery;
}

function receipt(delivery, status, { error = '', waitIds = delivery.waitIds, retryable = false, previousOutcome } = {}) {
  return { requestId: delivery.requestId, noteId: delivery.noteId, sessionId: delivery.sessionId, waitIds, status, ok: status === 'accepted', via: delivery.via, retryable, ...(error ? { error } : {}), ...(previousOutcome ? { previousOutcome } : {}) };
}

async function attemptWake(service, c, taskId, requestId) {
  let task = service.requireTask(c.state, taskId);
  let delivery = task.collaborationWakeDeliveries.find((item) => item.requestId === requestId);
  if (delivery.status === 'accepted' || delivery.status === 'not_needed') return receipt(delivery, delivery.status, { error: delivery.error });
  if (delivery.closedAt) return receipt(delivery, 'not_needed', { error: delivery.closedReason, previousOutcome: 'unknown' });

  const controller = service.ctx.sessionController;
  const via = typeof controller?.prompt === 'function' ? PROMPT : FOLLOWUP;
  const wasUnconfirmed = delivery.status === 'sending' || delivery.status === 'unknown';
  let eligible = eligibleWaits(service, c, task, delivery);
  let status = 'not_needed';
  let error = '等待已失效，或目标会话已失去接收资格。';

  if (eligible.length > 0) {
    // DSH 0.4.0-rc.2 prompt recovers acceptance from the same session's durable
    // RPC log using requestId. A followup message ID is not that receipt.
    if (wasUnconfirmed && (delivery.via !== PROMPT || via !== PROMPT)) {
      return receipt(delivery, 'unknown', { error: '上次投递结果待确认；当前没有可安全恢复原回执的渠道，不重发。' });
    }
    const ids = eligible.map((wait) => wait.id);
    try {
      delivery = await saveWakeChange(service, c, taskId, requestId, (_state, draftTask, draftDelivery) => {
        const now = nowIso();
        Object.assign(draftDelivery, { status: 'sending', via, updatedAt: now });
        for (const wait of draftTask.collaborationWaits) {
          if (!ids.includes(wait?.id)) continue;
          Object.assign(wait, {
            wakeAttempts: (Number(wait.wakeAttempts) || 0) + 1,
            lastWakeAt: now, updatedAt: now, wakeVia: via, wakeOutcome: 'unknown', wakeRetryable: via === PROMPT,
            wakeError: '投递尝试已登记，接收回执尚未确认。',
          });
        }
      });
    } catch (saveError) {
      service.warn(`cannot persist coordination wake attempt ${requestId}: ${saveError?.message || saveError}`);
      return receipt(delivery, wasUnconfirmed ? 'unknown' : delivery.status, {
        error: '无法保存投递尝试，本次没有调用唤醒。', waitIds: ids, retryable: !wasUnconfirmed || delivery.via === PROMPT,
      });
    }

    let invoked = false;
    try {
      task = service.requireTask(c.state, taskId);
      eligible = eligibleWaits(service, c, task, delivery);
      let agent = null;
      if (eligible.length > 0 && typeof controller?.resolveAgent === 'function') {
        const resolved = await controller.resolveAgent(delivery.sessionId);
        if (resolved?.error || !resolved?.agent) throw new Error(`目标会话不可用：${resolved?.error?.message || resolved?.error?.code || '没有可用的 Agent'}`);
        agent = resolved.agent;
      }
      // A Host session can move or be archived outside this workspace lock.
      // Re-check live eligibility after the asynchronous resolve, before handing off content.
      task = service.requireTask(c.state, taskId);
      eligible = eligibleWaits(service, c, task, delivery);
      if (eligible.length > 0) {
        const text = service.buildCoordinationWakeText(task, eligible);
        const parts = [{ type: 'text', text }];
        if (via === PROMPT) {
          if (typeof controller.prompt !== 'function') throw new Error('会话投递接口已不可用。');
          const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30000) : new AbortController().signal;
          invoked = true;
          const ack = await controller.prompt({ requestId, sessionId: delivery.sessionId, mode: 'queue', content: parts }, signal);
          if (ack?.accepted !== true) throw new Error('会话服务没有确认接收唤醒。');
          status = 'accepted';
          error = '';
        } else {
          if (typeof agent?.followup !== 'function') throw new Error('目标会话不支持接收唤醒消息。');
          invoked = true;
          await agent.followup({ id: requestId, role: 'user', content: parts, source: { kind: 'workspace-hub' } });
          status = 'unknown';
          error = '已调用兼容会话接口，但没有可核对的接收回执。';
        }
      }
    } catch (sendError) {
      status = invoked || wasUnconfirmed ? 'unknown' : 'failed';
      error = String(sendError?.message || sendError).slice(0, 500);
    }
  }

  const eligibleIds = eligible.map((wait) => wait.id);
  const retryable = status === 'failed' || (status === 'unknown' && delivery.via === PROMPT);
  const skippedAfterUnconfirmed = status === 'not_needed' && wasUnconfirmed;
  try {
    delivery = await saveWakeChange(service, c, taskId, requestId, (state, draftTask, draftDelivery) => {
      const now = nowIso();
      const ignored = draftDelivery.waitIds.filter((id) => !eligibleIds.includes(id));
      cancelCoordinationWaits(draftTask, draftDelivery.sessionId, '等待已失效，或目标会话已失去接收资格。', now, ignored);
      Object.assign(draftDelivery, {
        status: skippedAfterUnconfirmed ? 'unknown' : status,
        error: skippedAfterUnconfirmed ? draftDelivery.error || '此前投递接收结果待确认。' : error,
        updatedAt: now,
        ...(status === 'not_needed' ? { closedAt: now, closedReason: error } : {}),
        ...(status === 'accepted' ? { acceptedWaitIds: eligibleIds } : {}),
      });
      for (const wait of draftTask.collaborationWaits) {
        if (!eligibleIds.includes(wait?.id)) continue;
        Object.assign(wait, { wakeOutcome: status, wakeError: error, wakeRetryable: retryable, updatedAt: now });
        if (status === 'accepted') Object.assign(wait, { status: 'woken', wokenAt: now });
      }
      const event = {
        accepted: ['collaboration-wake', '已接收唤醒'],
        failed: ['collaboration-wake-failed', '唤醒失败'],
        unknown: ['collaboration-wake-unknown', '唤醒接收待确认'],
        not_needed: ['collaboration-wake-skipped', '无需投递唤醒'],
      }[status];
      service.log(state, c, {
        type: 'task', action: event[0], label: `任务 · ${event[1]}`,
        title: `${taskId} ${event[1]}`, description: `等待 ${draftDelivery.waitIds.join('、')}，投递标识 ${requestId}。${error || '会话已接收队列消息，不表示已经开始运行。'}${skippedAfterUnconfirmed ? ' 此前尝试的接收结果仍待确认。' : ''}`,
        taskId, sessionId: draftDelivery.sessionId, noteId: draftDelivery.noteId, requirementId: draftTask.requirementId,
      });
    });
  } catch (saveError) {
    service.warn(`cannot persist coordination wake outcome ${requestId}: ${saveError?.message || saveError}`);
    if (status === 'not_needed') return receipt(delivery, status, {
      error: '本次未投递，但无法保存终止回执。', previousOutcome: skippedAfterUnconfirmed ? 'unknown' : undefined,
    });
    const unconfirmed = delivery.status === 'sending' || wasUnconfirmed;
    return receipt(delivery, unconfirmed ? 'unknown' : status, {
      error: '无法保存唤醒回执；报告及原投递记录不受影响。', retryable: unconfirmed && delivery.via === PROMPT,
    });
  }
  return receipt(delivery, status, { error, waitIds: eligibleIds, retryable, previousOutcome: skippedAfterUnconfirmed ? 'unknown' : undefined });
}

// Only handleAction runs this callback, after saving the staged records and
// still within the workspace lock. Initial and retry calls use the same gate.
export function afterCoordinationCommit(service, c, task, requestIds, finish) {
  if (requestIds.length === 0) return finish(task, []);
  const taskId = task.id;
  c.afterCommit = async () => {
    const wakes = [];
    for (const id of requestIds) wakes.push(await attemptWake(service, c, taskId, id));
    return finish(service.requireTask(c.state, taskId), wakes);
  };
  return undefined;
}
