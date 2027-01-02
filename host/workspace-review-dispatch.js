import { realpath } from 'node:fs/promises';
import { nowIso } from './constants.js';
import { developmentUnitFor } from './delegated-development.js';
import { developmentPolicyOf, trustedOrdinarySession } from './delegated-policy.js';
import { checkWorkspaceReviewReader, reviewerIndependent, waitingWorkspaceReview, workspaceReviewBinding } from './delegated-review.js';
import { reserveReview, REVIEW_CAPACITY, reviewReservations, sessionReadyForReview, transitionReview } from './review-reservations.js';
import { isWorkspaceReviewPolicy, workspaceProjectForReview } from './review-workspace-policy.js';
import { getWorkspaceMode, loadState, reviewSeatsForDeletedSessions, saveState } from './store.js';
import { currentLocalReviewDirectory, withinReviewProject } from './review-session-location.js';

const terminal = (row) => ['done', 'closed'].includes(row.status);
const same = (entry, binding) => entry.taskId === binding.taskId && entry.generation === binding.generation
  && entry.phase === binding.phase && entry.key === binding.key;

function liveReady(service, ws, state, agent, observation) {
  return Boolean(agent && service.ctx.agents.get(agent.id) === agent && trustedOrdinarySession(service, ws, agent.id)
    && agent.status === 'idle' && Array.isArray(agent.inbox?.nextTurn) && agent.inbox.nextTurn.length === 0
    && Array.isArray(agent.inbox?.nextStep) && agent.inbox.nextStep.length === 0
    && sessionReadyForReview(state, agent.id, { ...observation, workspaceId: ws.id }));
}

function agentCanRunReview(agent) {
  return typeof agent?.runMaintenance === 'function' && typeof agent.followup === 'function';
}

async function sameProject(service, agent, project) {
  const cwd = currentLocalReviewDirectory(service, agent);
  const root = project?.anchor.repositoryRoot;
  if (!withinReviewProject(root, cwd)) return false;
  try { return withinReviewProject(root, await realpath(cwd)) && cwd === currentLocalReviewDirectory(service, agent); }
  catch { return false; }
}

async function passiveState(service, id, signal) {
  try { return await service.ctx.sessionController.state({ sessionId: id }, signal); }
  catch { return null; }
}

/** Only the caller owns the workspace lock. A real Host runMaintenance guard is required, never cold-start or steer. */
export async function deliverWorkspaceReview(service, ws, state, task, booking, agent, signal) {
  const policy = developmentPolicyOf(state);
  const directory = currentLocalReviewDirectory(service, agent);
  const root = developmentUnitFor(state, task.id)?.baselineStamp?.repositoryRoot;
  const eligible = () => {
    const binding = waitingWorkspaceReview(service, ws, state, task);
    return !signal.aborted && binding && same(booking, binding) && agent.id === booking.sessionId
      && withinReviewProject(root, directory) && directory === currentLocalReviewDirectory(service, agent)
      && reviewerIndependent(service, ws, task, policy, agent.id, state);
  };
  const closeUnsent = async () => {
    if (transitionReview(state, booking.id, 'closed', nowIso(), { neverSent: true })) await saveState(state, null, true);
  };
  if (!agentCanRunReview(agent) || !eligible()) return closeUnsent();
  const observation = await passiveState(service, agent.id, signal);
  if (!liveReady(service, ws, state, agent, observation) || !eligible()) return closeUnsent();
  let started = false;
  try {
    await agent.runMaintenance(async (maintenanceSignal) => {
      started = true;
      const ready = () => !maintenanceSignal.aborted && eligible()
        && liveReady(service, ws, state, agent, observation);
      if (!ready()) return closeUnsent();
      service.requireManagedWorkspace(ws.id);
      if (!transitionReview(state, booking.id, 'sending', nowIso())) return;
      await saveState(state, null, true);
      if (!await checkWorkspaceReviewReader(service, ws, state, task, agent, booking)) return closeUnsent();
      // Maintenance owns the idle phase, but ordinary user input can park in
      // the inbox. Check it again, then enqueue synchronously without awaiting
      // any other operation. A busy/paused/waiting Agent never receives evidence.
      if (!ready()) return closeUnsent();
      service.requireManagedWorkspace(ws.id);
      try {
        agent.followup({ id: booking.requestId, role: 'user', source: { kind: 'workspace-hub' }, content: [{ type: 'text',
          text: `[任务中心] 有一项独立开发评审。先调用 hub_delegated_review action=acknowledge_dispatch，request_id=${booking.requestId}。若返回 retired=true 或无当前任务，立即停止；否则按返回的主任务和阶段读取准则。证据不可核对时报告缺证。你是评审方，不要接管实施、改源文件、发布或替用户签收。`,
        }] });
      } catch {
        if (transitionReview(state, booking.id, 'unknown', nowIso())) await saveState(state, null, true);
        return;
      }
      // Waking input is latched behind this maintenance activity. Write the
      // acknowledgement before its turn can run. A crash leaves `sending`
      // for the original recipient's acknowledgement, never for a resend.
      if (transitionReview(state, booking.id, 'queued', nowIso())) await saveState(state, null, true);
    });
  } catch (error) {
    if (!started) return closeUnsent();
    // It may already have been sent. The durable sending row retains its seat.
    throw error;
  }
}

export async function scheduleWorkspaceReviews(service, ws, signal) {
  if (signal.aborted || !ws?.id || !service.supportsWorkspaceReviewReuse() || !getWorkspaceMode(ws.id)) return;
  return service.withLock(ws.id, async () => {
    if (signal.aborted) return;
    service.requireManagedWorkspace(ws.id);
    const state = await loadState(ws.id);
    const policy = developmentPolicyOf(state);
    const byTask = new Map(state.tasks.map((task) => [task.id, task]));
    const attempted = new Set();
    const attemptKey = (taskId, sessionId) => JSON.stringify([taskId, sessionId]);

    // A crash before 'sending' means nothing was attempted. Release obsolete
    // never-sent bookings, and retry only the original still-current booking.
    for (const booking of reviewReservations(state).filter((row) => row.status === 'reserved')) {
      attempted.add(attemptKey(booking.taskId, booking.sessionId));
      const task = byTask.get(booking.taskId);
      const current = waitingWorkspaceReview(service, ws, state, task);
      if (!current || !same(booking, current)) {
        if (transitionReview(state, booking.id, 'closed', nowIso(), { neverSent: true })) await saveState(state, null, true);
        continue;
      }
      const agent = service.ctx.agents.get(booking.sessionId);
      const unit = developmentUnitFor(state, task.id);
      const project = workspaceProjectForReview(policy, unit?.projectId);
      if (!agent || !await sameProject(service, agent, project) || !await checkWorkspaceReviewReader(service, ws, state, task, agent, current)) {
        if (transitionReview(state, booking.id, 'closed', nowIso(), { neverSent: true })) await saveState(state, null, true);
        continue;
      }
      await deliverWorkspaceReview(service, ws, state, task, booking, agent, signal);
    }

    // If a known delivery is no longer queued or running, release the seat
    // without automatically replaying that review. Unknown deliveries are
    // deliberately excluded: queue absence alone is not a receipt.
    for (const booking of reviewReservations(state).filter((row) => ['queued', 'running', 'received'].includes(row.status))) {
      const agent = service.ctx.agents.get(booking.sessionId);
      if (signal.aborted || !agentCanRunReview(agent) || !trustedOrdinarySession(service, ws, agent.id)) continue;
      const observation = await passiveState(service, agent.id, signal);
      if (observation?.active !== true || observation.running !== false || !Array.isArray(observation.queue)
        || observation.queue.length || !Array.isArray(observation.pendingInput) || observation.pendingInput.length) continue;
      let entered = false;
      try {
        await agent.runMaintenance(async (maintenanceSignal) => {
          entered = true;
          if (signal.aborted || maintenanceSignal.aborted || service.ctx.agents.get(agent.id) !== agent || agent.status !== 'idle'
            || !Array.isArray(agent.inbox?.nextTurn) || agent.inbox.nextTurn.length
            || !Array.isArray(agent.inbox?.nextStep) || agent.inbox.nextStep.length) return;
          if (transitionReview(state, booking.id, 'closed', nowIso())) await saveState(state, null, true);
        });
      } catch (error) { if (entered) throw error; }
    }

    if (signal.aborted || !isWorkspaceReviewPolicy(policy) || policy.enabled !== true) return;
    const headers = ws.getSessionHeaders?.();
    if (!Array.isArray(headers)) return;
    const liveIds = [...new Set(headers.map((row) => row?.id).filter((id) => typeof id === 'string'
      && trustedOrdinarySession(service, ws, id, headers) && agentCanRunReview(service.ctx.agents.get(id))))].sort();
    // Registered units already have a per-generation upper bound. Excluding
    // unopened and terminal keys before scanning avoids starving later tasks
    // or sessions behind the same truncated prefix on every event.
    const unitIds = new Set(state.delegatedReviewPolicies.filter((row) => row.kind === 'development-unit'
      && row.generation === policy.generation).map(({ primaryTaskId }) => primaryTaskId));
    const candidates = state.tasks.filter((row) => unitIds.has(row.id) && row.delegatedReview?.configuration === 'workspace')
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
    const projectMatches = new Map();
    for (const task of candidates) {
      const binding = waitingWorkspaceReview(service, ws, state, task);
      if (!binding) continue;
      if (signal.aborted) break;
      const bookings = reviewReservations(state);
      const active = bookings.filter((entry) => !terminal(entry));
      if (active.length >= REVIEW_CAPACITY) break;
      if (active.some(({ taskId }) => taskId === task.id) || bookings.some((row) => same(row, binding) && terminal(row) && !row.neverSent)) continue;
      const unit = developmentUnitFor(state, task.id);
      const project = workspaceProjectForReview(policy, unit?.projectId);
      if (!project) continue;
      for (const sid of liveIds) {
        if (signal.aborted) return;
        if (attempted.has(attemptKey(task.id, sid))) continue;
        const agent = service.ctx.agents.get(sid);
        if (active.some(({ sessionId }) => sessionId === sid) || !agentCanRunReview(agent) || agent.status !== 'idle'
          || !reviewerIndependent(service, ws, task, policy, sid, state)) continue;
        const projectKey = JSON.stringify([project.id, sid, currentLocalReviewDirectory(service, agent)]);
        if (!projectMatches.has(projectKey)) projectMatches.set(projectKey, await sameProject(service, agent, project));
        if (!projectMatches.get(projectKey)) continue;
        const observation = await passiveState(service, sid, signal);
        if (!liveReady(service, ws, state, agent, observation)
          || !await checkWorkspaceReviewReader(service, ws, state, task, agent, binding)) continue;
        const current = waitingWorkspaceReview(service, ws, state, task);
        if (!current || !same(binding, current)) break;
        const booking = reserveReview(state, { ...binding, sessionId: sid, at: nowIso() });
        if (!booking) continue;
        attempted.add(attemptKey(task.id, sid));
        await saveState(state, null, true);
        await deliverWorkspaceReview(service, ws, state, task, booking, agent, signal);
        const result = reviewReservations(state).find(({ id }) => id === booking.id);
        if (!result?.neverSent) break;
      }
    }
  });
}

async function closeDeletedSessionSeats(service, sessionIds, signal) {
  if (signal.aborted || !Array.isArray(sessionIds)) return;
  const gone = new Set(sessionIds.filter((id) => typeof id === 'string' && id.length > 0));
  if (!gone.size) return;
  const matches = new Map();
  for (const row of reviewSeatsForDeletedSessions([...gone])) {
    if (!matches.has(row.workspaceId)) matches.set(row.workspaceId, new Set());
    matches.get(row.workspaceId).add(row.id);
  }
  for (const [workspaceId, ids] of matches) {
    if (signal.aborted) return;
    // A permanent Host deletion proves that this exact original recipient is
    // no longer running, not whether the message was ever delivered. Keep
    // closed records as tombstones; never replay a potentially received key.
    const changed = await service.withLock(workspaceId, async () => {
      if (signal.aborted || !getWorkspaceMode(workspaceId)) return false;
      const state = await loadState(workspaceId);
      let dirty = false;
      for (const row of reviewReservations(state)) {
        if (ids.has(row.id) && gone.has(row.sessionId) && !terminal(row)) {
          dirty = Boolean(transitionReview(state, row.id, 'closed', nowIso())) || dirty;
        }
      }
      if (dirty) await saveState(state, null, true);
      return dirty;
    });
    if (changed && !signal.aborted && service.ctx.workspaceRegistry.get(workspaceId)) {
      service.scheduleWorkspaceDevelopmentReviews(workspaceId);
    }
  }
}

export function installWorkspaceReviewDispatch(HubService) {
  Object.assign(HubService.prototype, {
    supportsWorkspaceReviewReuse() {
      try {
        const dirs = this.ctx.get?.('workingDirectory') ?? this.ctx.workingDirectory;
        return typeof this.ctx.sessionController?.state === 'function' && typeof this.ctx.agents?.get === 'function'
          && typeof dirs?.get === 'function' && typeof dirs.host === 'function';
      } catch { return false; }
    },
    scheduleWorkspaceDevelopmentReviews(workspaceId) {
      const driver = this.workspaceReviewDriver;
      if (!driver || driver.controller.signal.aborted || !workspaceId) return;
      const existing = driver.pending.get(workspaceId);
      if (existing) { existing.again = true; return; }
      const run = { again: false };
      driver.pending.set(workspaceId, run);
      queueMicrotask(async () => {
        try { await scheduleWorkspaceReviews(this, this.findWorkspace(workspaceId), driver.controller.signal); }
        catch (error) { this.warn(`Development review scheduling paused: ${error?.code || error?.name || 'unknown'}`); }
        finally {
          driver.pending.delete(workspaceId);
          if (run.again && this.workspaceReviewDriver === driver && !driver.controller.signal.aborted) this.scheduleWorkspaceDevelopmentReviews(workspaceId);
        }
      });
    },
  });
}

/** Rerun eligibility after legitimate Host changes, not by acquiring cold Agents or polling the UI. */
export function mountWorkspaceReviewDispatch(ctx, service) {
  const controller = new AbortController();
  service.workspaceReviewDriver = { controller, pending: new Map() };
  const schedule = (event) => {
    if (!event?.agent?.id || controller.signal.aborted) return;
    try {
      const ws = ctx.workspaceRegistry.resolveBySession(event.agent?.id);
      if (ws) service.scheduleWorkspaceDevelopmentReviews(ws.id);
    } catch { /* no reliable workspace while the host is changing */ }
  };
  const disposeIdle = ctx.on('agent/status', (event) => { if (event?.status === 'idle') schedule(event); });
  const disposeNew = ctx.on('agent/created', schedule);
  const disposeResume = ctx.on('agent/resumed', schedule);
  const disposeDiscard = ctx.on('agent/inbox/discarded', (event) => {
    const agent = event?.agent;
    if (agent?.status === 'idle' && agent.inbox?.nextStep?.length === 0 && agent.inbox.nextTurn?.length === 0) schedule(event);
  });
  const disposeMembership = ctx.on('domain/changed', (event) => {
    if (controller.signal.aborted || event?.domain !== 'workspace' || event.table !== 'workspaces' || event.operation !== 'put'
      || typeof event.key !== 'string' || !Array.isArray(event.value?.sessionIds)) return;
    // The durable storage event can precede the in-memory workspace projection.
    // Observe actual membership on the following event-loop turn, not the payload.
    setImmediate(() => { if (!controller.signal.aborted) service.scheduleWorkspaceDevelopmentReviews(event.key); });
  });
  const disposeDelete = ctx.on('workspace/session-deleted', ({ sessionIds } = {}) =>
    closeDeletedSessionSeats(service, sessionIds, controller.signal));
  return () => {
    controller.abort();
    disposeIdle?.(); disposeNew?.(); disposeResume?.(); disposeDiscard?.(); disposeMembership?.(); disposeDelete?.();
    service.workspaceReviewDriver = null;
  };
}
