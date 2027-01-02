import { randomUUID } from 'node:crypto';

export const REVIEW_CAPACITY = 2;

const KIND = 'development-review-reservation';
const PREFIX = `${KIND}:`;
const PHASES = new Set(['opening', 'submission']);
const ACTIVE_TASK = new Set(['assigned', 'in_progress', 'blocked']);
const ACTIVE_WAIT = new Set(['waiting', 'satisfied']);
const PARTICIPATION_EVENTS = new Set(['created', 'claimed', 'assigned', 'dispatched', 'attached', 'released',
  'queued', 'queue-notified', 'submitted', 'note-added', 'report-delivered', 'progress-defined', 'progress-reached']);
const TRANSITIONS = new Map([
  ['reserved', ['sending', 'closed']],
  ['sending', ['queued', 'unknown', 'running', 'received', 'closed']],
  ['unknown', ['queued', 'running', 'received', 'closed']],
  ['queued', ['running', 'received', 'closed']],
  ['running', ['done', 'received', 'closed']],
  ['received', ['closed']],
]);

const text = (value) => typeof value === 'string' && value.length > 0 && value.trim() === value;
const list = (value) => Array.isArray(value) ? value : [];
const local = (state, row) => row && (row.workspaceId == null || row.workspaceId === state.workspaceId);
const occupies = (row) => row.status !== 'done' && row.status !== 'closed';
const executorIs = (task, sid) => task.executor?.sessionId === sid || task.executor?.parentSessionId === sid;

/** A known list is durable. Do not infer missing former coordinators from the capped event feed. */
export function reviewCoordinatorHistory(requirement) {
  if (!requirement) return null;
  const current = requirement.coordinatorSessionId || requirement.sourceSessionId;
  if (Object.hasOwn(requirement, 'reviewCoordinatorSessionIds')) {
    const history = requirement.reviewCoordinatorSessionIds;
    return Array.isArray(history) && history.every(text) && (!current || history.includes(current)) ? history : null;
  }
  if (requirement.coordinatorAssignedAt != null
    ? requirement.coordinatorAssignedAt !== requirement.createdAt : requirement.coordinatorAssignedBy != null) return null;
  return text(current) ? [current] : [];
}

function participated(task, sid) {
  const review = task.delegatedReview;
  // Admitted development tasks start with this ledger, including before the first claim.
  return !Array.isArray(review?.executorSessionIds) || review.executorSessionIds.includes(sid) || executorIs(task, sid)
    || task.sourceSessionId === sid || review.criteria?.proposedBySessionId === sid
    || task.result?.submittedBySessionId === sid || review.submission?.submitterSessionId === sid
    || list(task.submissions).some((old) => old?.submittedBySessionId === sid)
    || [task.collaborators, task.collaborationInvites, task.collaborationWatches, task.collaborationWaits]
      .some((rows) => list(rows).some((row) => row?.sessionId === sid))
    || list(task.collaborationSignals).some((row) => row?.ownerSessionId === sid || row?.reachedBy === sid);
}

/** Check participation only in the supplied workspace and unit. This is not an identity or ACL check. */
export function hasReviewConflict(state, task, unit, sid) {
  if (!text(state?.workspaceId) || !text(sid) || !local(state, task) || !local(state, unit)
    || !text(task.id) || !text(unit.primaryTaskId) || !Array.isArray(unit.members)) return true;
  const ids = new Set(Array.from(unit.members, (member) => member?.id));
  if (ids.size !== unit.members.length || ![...ids].every(text) || !ids.has(unit.primaryTaskId) || !ids.has(task.id)) return true;
  const members = list(state.tasks).filter((row) => local(state, row) && ids.has(row.id));
  const requirementId = task.requirementId ?? null;
  if (members.length !== ids.size || new Set(members.map((member) => member.id)).size !== ids.size
    || (unit.requirementId ?? null) !== requirementId
    || members.some((member) => (member.requirementId ?? null) !== requirementId || participated(member, sid))
    || participated(task, sid)) return true;

  if (requirementId === null) {
    // The caller verifies the workspace subject; a standalone unit must also
    // have a known common creator, who already conflicts via participated().
    const creator = members.find((member) => member.id === unit.primaryTaskId)?.sourceSessionId;
    if (!text(creator) || task.sourceSessionId !== creator || members.some((member) => member.sourceSessionId !== creator)) return true;
  } else {
    if (!text(requirementId)) return true;
    const requirements = list(state.requirements).filter((row) => local(state, row) && row.id === requirementId);
    if (requirements.length !== 1) return true;
    const [req] = requirements;
    const coordinators = reviewCoordinatorHistory(req);
    if (!coordinators || coordinators.includes(sid) || [req.sourceSessionId, req.coordinatorAssignedBy].includes(sid)) return true;
    if (list(state.inboxMessages).some((row) => local(state, row) && row.requirementId === requirementId
      && row.coordinatorSessionId === sid)) return true;
  }
  // Earlier executor links can be downgraded to reference; inactive links still count.
  if (list(state.sessionLinks).some((link) => local(state, link) && link.sessionId === sid
    && ((link.targetType === 'task' && ids.has(link.targetId))
      || (requirementId !== null && link.targetType === 'requirement' && link.targetId === requirementId
        && link.relation === 'created')))) return true;
  if (list(state.taskNotes).some((note) => local(state, note) && ids.has(note.taskId)
    && note.authorSessionId === sid)) return true;
  return list(state.events).some((event) => {
    if (!local(state, event) || (event.sessionId !== sid && event.actor?.sessionId !== sid)) return false;
    if (requirementId !== null && event.type === 'requirement' && event.requirementId === requirementId) {
      return event.action === 'created' || event.action === 'coordinator-set';
    }
    return event.type === 'task' && ids.has(event.taskId) && (PARTICIPATION_EVENTS.has(event.action)
      || (typeof event.action === 'string' && /^collaborat(?:ion|or)-/u.test(event.action)));
  });
}

/** Fresh live and Hub work checks only. reserveReview arbitrates the seats separately. */
export function sessionReadyForReview(state, sid, observation) {
  if (!text(state?.workspaceId) || !text(sid) || observation?.active !== true || observation.running !== false
    || !Array.isArray(observation.queue) || observation.queue.length || !Array.isArray(observation.pendingInput)
    || observation.pendingInput.length || !Array.isArray(state.tasks) || !Array.isArray(state.sessionRecords)
    || !local(state, observation)) return false;
  const records = state.sessionRecords.filter((row) => row?.id === sid);
  // For an untracked live session the caller can provide the verified workspace in the observation.
  if (records.length > 1 || (!records.length && observation.workspaceId !== state.workspaceId)) return false;
  const [record] = records;
  if (record && (!local(state, record) || record.archivedAt || record.hostArchived || record.ignored
    || record.queuePaused || record.tracked === false)) return false;
  return !state.tasks.some((task) => local(state, task) && !task.archivedAt
    && ((executorIs(task, sid) && (ACTIVE_TASK.has(task.status) || task.queueState === 'queued'))
      || list(task.collaborationWaits).some((wait) => wait?.sessionId === sid && ACTIVE_WAIT.has(wait.status))));
}

function reservationRows(state) {
  return list(state?.delegatedReviewPolicies).filter((row) => row?.kind === KIND
    && typeof row.id === 'string' && row.id.startsWith(PREFIX));
}

/** Includes terminal records and every generation. The returned snapshots are not writable authority. */
export function reviewReservations(state) {
  return reservationRows(state).map((row) => ({ ...row }));
}

const validBinding = (binding) => text(binding?.taskId) && text(binding.generation) && PHASES.has(binding.phase)
  && text(binding.key) && text(binding.sessionId);
const sameWork = (a, b) => a.taskId === b.taskId && a.phase === b.phase && a.key === b.key;

/** Synchronous state change only. Caller checks scope, identity, ACL and idleness and saves under the workspace lock. */
export function reserveReview(state, input) {
  if (!text(state?.workspaceId) || !Array.isArray(state.delegatedReviewPolicies) || !validBinding(input) || !text(input.at)) return null;
  const { taskId, generation, phase, key, sessionId, at } = input;
  const rows = reservationRows(state);
  const active = rows.filter(occupies);
  if (active.length >= REVIEW_CAPACITY || active.some((row) => row.taskId === taskId || row.sessionId === sessionId)) return null;
  // Records are appended and never reordered by transitions. A finished (or
  // potentially delivered) key never wakes anyone again. An explicitly unsent
  // attempt may be reselected on a later scheduling pass with a new request ID.
  const earlier = rows.filter((row) => sameWork(row, input));
  if (earlier.some((row) => row.status !== 'closed' || row.neverSent !== true)) return null;
  const requestId = randomUUID();
  const id = `${PREFIX}${requestId}`;
  if (state.delegatedReviewPolicies.some((row) => row?.id === id)) return null;
  const row = { id, kind: KIND, taskId, generation, phase, key, sessionId, requestId, status: 'reserved', createdAt: at, updatedAt: at };
  state.delegatedReviewPolicies = [...state.delegatedReviewPolicies, row];
  return { ...row };
}

/**
 * A changed row is the only success; a duplicate/invalid transition returns null.
 * Persist reserved -> sending before a single dispatch. For sending/unknown,
 * the caller must verify the session and original requestId before recording
 * queued/running. Never treat a timeout, rotation or lost receipt as a close:
 * after sending, close only when proven undelivered or known no longer running.
 * Explicit neverSent certifies that the caller did not invoke external delivery.
 */
export function transitionReview(state, id, status, at, options) {
  if (!text(id) || !text(at)) return null;
  const matches = reservationRows(state).filter((row) => row.id === id);
  if (matches.length !== 1) return null;
  const [previous] = matches;
  if (!TRANSITIONS.get(previous.status)?.includes(status)) return null;
  const neverSent = options?.neverSent === true;
  if (neverSent && (status !== 'closed' || (previous.status !== 'reserved' && previous.status !== 'sending'))) return null;
  const row = { ...previous, status, updatedAt: at, ...(neverSent ? { neverSent: true } : {}) };
  state.delegatedReviewPolicies = state.delegatedReviewPolicies.map((entry) => entry === previous ? row : entry);
  return { ...row };
}

/** Only a target that acknowledged its original dispatch can act; queue acceptance is not a review grant. */
export function assignedReview(state, binding) {
  if (!validBinding(binding)) return null;
  const active = reservationRows(state).filter(occupies);
  const forTask = active.filter((row) => row.taskId === binding.taskId);
  if (forTask.length !== 1) return null;
  const [row] = forTask;
  return row.status === 'running' && sameWork(row, binding)
    && row.generation === binding.generation && row.sessionId === binding.sessionId
    && !active.some((other) => other !== row && other.sessionId === binding.sessionId) ? { ...row } : null;
}
