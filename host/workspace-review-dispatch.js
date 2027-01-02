import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { nowIso } from './constants.js';
import { developmentUnitFor } from './delegated-development.js';
import { developmentPolicyOf, trustedOrdinarySession } from './delegated-policy.js';
import { checkWorkspaceReviewReader, reviewerIndependent, waitingWorkspaceReview, workspaceReviewBinding } from './delegated-review.js';
import { reserveReview, REVIEW_CAPACITY, reviewReservations, sessionReadyForReview, transitionReview } from './review-reservations.js';
import { isWorkspaceReviewPolicy, workspaceProjectForReview } from './review-workspace-policy.js';
import { loadState, saveState } from './store.js';

const terminal = (row) => ['done', 'closed'].includes(row.status);
const same = (entry, binding) => entry.taskId === binding.taskId && entry.generation === binding.generation
  && entry.phase === binding.phase && entry.key === binding.key;
const within = (root, candidate) => {
  const diff = path.relative(root, candidate);
  return diff === '' || (!path.isAbsolute(diff) && diff !== '..' && !diff.startsWith('..' + path.sep));
};

function liveReady(service, ws, state, agent, observation) {
  return Boolean(agent && service.ctx.agents.get(agent.id) === agent && trustedOrdinarySession(service, ws, agent.id)
    && agent.status === 'idle' && Array.isArray(agent.inbox?.nextTurn) && agent.inbox.nextTurn.length === 0
    && Array.isArray(agent.inbox?.nextStep) && agent.inbox.nextStep.length === 0
    && sessionReadyForReview(state, agent.id, { ...observation, workspaceId: ws.id }));
}

function agentCanRunReview(agent) {
  return typeof agent?.runMaintenance === 'function' && typeof agent.followup === 'function';
}

async function sameProject(agent, project) {
  const cwd = agent?.session?.header?.cwd;
  const root = project?.anchor.repositoryRoot;
  if (!cwd || !root || !path.isAbsolute(cwd) || !within(root, cwd)) return false;
  try { return within(root, await realpath(cwd)); }
  catch { return false; }
}

async function passiveState(service, id, signal) {
  try { return await service.ctx.sessionController.state({ sessionId: id }, signal); }
  catch { return null; }
}

/** Only the caller owns the workspace lock. A real Host runMaintenance guard is required, never cold-start or steer. */
export async function deliverWorkspaceReview(service, ws, state, task, booking, agent, signal) {
  const policy = developmentPolicyOf(state);
  const eligible = () => {
    const binding = waitingWorkspaceReview(service, ws, state, task);
    return !signal.aborted && binding && same(booking, binding) && agent.id === booking.sessionId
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
      // Maintenance owns the idle phase, but ordinary user input can park in
      // the inbox. Check it again, then enqueue synchronously without awaiting
      // any other operation. A busy/paused/waiting Agent never receives evidence.
      if (!ready()) return closeUnsent();
      service.requireManagedWorkspace(ws.id);
      try {
        agent.followup({ id: booking.requestId, role: 'user', source: { kind: 'workspace-hub' }, content: [{ type: 'text',
          text: `[任务中心] 有一项独立开发评审。先调用 hub_delegated_review action=acknowledge_dispatch，request_id=${booking.requestId}，再按返回的当前主任务和阶段读取准则。如果派发失效或证据不可核对就停止或报告证据不足。你是评审方，不要接管实施、改源文件、发布或替用户签收。`,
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
  if (signal.aborted || !service.supportsWorkspaceReviewReuse()) return;
  return service.withLock(ws.id, async () => {
    if (signal.aborted) return;
    service.requireManagedWorkspace(ws.id);
    const state = await loadState(ws.id);
    const policy = developmentPolicyOf(state);
    const byTask = new Map(state.tasks.map((task) => [task.id, task]));

    // A crash before 'sending' means nothing was attempted. Release obsolete
    // never-sent bookings, and retry only the original still-current booking.
    for (const booking of reviewReservations(state).filter((row) => row.status === 'reserved')) {
      const task = byTask.get(booking.taskId);
      const current = waitingWorkspaceReview(service, ws, state, task);
      if (!current || !same(booking, current)) {
        if (transitionReview(state, booking.id, 'closed', nowIso(), { neverSent: true })) await saveState(state, null, true);
        continue;
      }
      const agent = service.ctx.agents.get(booking.sessionId);
      const unit = developmentUnitFor(state, task.id);
      const project = workspaceProjectForReview(policy, unit?.projectId);
      if (!agent || !await sameProject(agent, project) || !await checkWorkspaceReviewReader(service, ws, state, task, agent, current)) {
        if (transitionReview(state, booking.id, 'closed', nowIso(), { neverSent: true })) await saveState(state, null, true);
        continue;
      }
      await deliverWorkspaceReview(service, ws, state, task, booking, agent, signal);
    }

    // If a known delivery is no longer queued or running, release the seat
    // without automatically replaying that review. Unknown deliveries are
    // deliberately excluded: queue absence alone is not a receipt.
    for (const booking of reviewReservations(state).filter((row) => row.status === 'queued' || row.status === 'running')) {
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
      && trustedOrdinarySession(service, ws, id) && service.ctx.agents.get(id)))].sort().slice(0, 64);
    const candidates = state.tasks.filter((row) => row.delegatedReview?.configuration === 'workspace')
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
    let checked = 0;
    for (const task of candidates) {
      const binding = waitingWorkspaceReview(service, ws, state, task);
      if (!binding) continue;
      if (++checked > 32 || signal.aborted) break;
      const bookings = reviewReservations(state);
      const active = bookings.filter((entry) => !terminal(entry));
      if (active.length >= REVIEW_CAPACITY) break;
      if (active.some(({ taskId }) => taskId === task.id) || bookings.some((row) => same(row, binding) && terminal(row) && !row.neverSent)) continue;
      const unit = developmentUnitFor(state, task.id);
      const project = workspaceProjectForReview(policy, unit?.projectId);
      if (!project) continue;
      for (const sid of liveIds) {
        if (signal.aborted) return;
        const agent = service.ctx.agents.get(sid);
        if (active.some(({ sessionId }) => sessionId === sid) || !agentCanRunReview(agent)
          || !reviewerIndependent(service, ws, task, policy, sid, state) || !await sameProject(agent, project)) continue;
        const observation = await passiveState(service, sid, signal);
        if (!liveReady(service, ws, state, agent, observation)
          || !await checkWorkspaceReviewReader(service, ws, state, task, agent, binding)) continue;
        const current = waitingWorkspaceReview(service, ws, state, task);
        if (!current || !same(binding, current)) break;
        const booking = reserveReview(state, { ...binding, sessionId: sid, at: nowIso() });
        if (!booking) continue;
        await saveState(state, null, true);
        await deliverWorkspaceReview(service, ws, state, task, booking, agent, signal);
        const result = reviewReservations(state).find(({ id }) => id === booking.id);
        if (!result?.neverSent) break;
      }
    }
  });
}

export function installWorkspaceReviewDispatch(HubService) {
  Object.assign(HubService.prototype, {
    supportsWorkspaceReviewReuse() {
      return typeof this.ctx.sessionController?.state === 'function' && typeof this.ctx.agents?.get === 'function';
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
          if (run.again && !driver.controller.signal.aborted) this.scheduleWorkspaceDevelopmentReviews(workspaceId);
        }
      });
    },
  });
}

/** Rerun eligibility after legitimate Host changes, not by acquiring cold Agents or polling the UI. */
export function mountWorkspaceReviewDispatch(ctx, service) {
  const controller = new AbortController();
  service.workspaceReviewDriver = { controller, pending: new Map() };
  const disposeIdle = ctx.on('agent/status', (event) => {
    if (event?.status !== 'idle' || controller.signal.aborted) return;
    try {
      const ws = ctx.workspaceRegistry.resolveBySession(event.agent?.id);
      if (ws) service.scheduleWorkspaceDevelopmentReviews(ws.id);
    } catch { /* no reliable workspace while the host is changing */ }
  });
  return () => { controller.abort(); disposeIdle?.(); service.workspaceReviewDriver = null; };
}
