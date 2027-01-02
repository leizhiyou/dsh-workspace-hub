import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installRequirementActions } from '../host/actions-requirements.js';
import {
  REVIEW_CAPACITY, assignedReview, hasReviewConflict, reserveReview, reviewCoordinatorHistory, reviewReservations, sessionReadyForReview, transitionReview,
} from '../host/review-reservations.js';

const at = '2026-01-01T00:00:00.000Z';
const workspaceId = 'ws-fixture';
const idle = { active: true, running: false, queue: [], pendingInput: [] };
const policy = { id: 'development-policy', kind: 'policy', generation: 'g1' };
const unit = { id: 'delegated-development:T-01', kind: 'development-unit', primaryTaskId: 'T-01',
  requirementId: 'R-01', members: [{ id: 'T-01' }, { id: 'T-02' }] };

function fixture() {
  return {
    workspaceId,
    delegatedReviewPolicies: [structuredClone(policy), structuredClone(unit)],
    tasks: ['T-01', 'T-02', 'T-03'].map((id) => ({ id, requirementId: 'R-01', status: 'unclaimed',
      executor: null, delegatedReview: { executorSessionIds: [] } })),
    requirements: [{ id: 'R-01', sourceSessionId: 'req-origin', coordinatorSessionId: 'coordinator' }],
    sessionRecords: ['reviewer-a', 'reviewer-b', 'reviewer-c'].map((id) => ({ id, tracked: true })),
    sessionLinks: [], taskNotes: [], events: [],
  };
}

const work = (taskId, sessionId, overrides = {}) => ({ taskId, sessionId, generation: 'g1', phase: 'opening',
  key: `opening:${taskId}:criteria-1`, at, ...overrides });

test('checks roles and retained participation on every member without spreading conflicts to unrelated tasks', () => {
  const state = fixture();
  const [primary, member, other] = state.tasks;
  const groupConflict = (sid) => hasReviewConflict(state, primary, unit, sid);
  member.executor = { sessionId: 'executor', parentSessionId: 'parent' };
  member.delegatedReview.executorSessionIds = ['prior-executor'];
  member.delegatedReview.criteria = { proposedBySessionId: 'criteria-proposer' };
  member.delegatedReview.submission = { submitterSessionId: 'frozen-submitter' };
  member.sourceSessionId = 'member-origin';
  member.result = { submittedBySessionId: 'submitter' };
  member.submissions = [{ submittedBySessionId: 'previous-submitter' }];
  primary.collaborators = [{ sessionId: 'current-collaborator' }];
  member.collaborationInvites = [{ sessionId: 'left-invite', status: 'left' }, { sessionId: 'declined-invite', status: 'declined' }];
  member.collaborationWatches = [{ sessionId: 'removed-watch', status: 'removed' }];
  member.collaborationWaits = [{ sessionId: 'old-wait', status: 'cancelled' }];
  member.collaborationSignals = [{ ownerSessionId: 'progress-owner', reachedBy: 'progress-reporter' }];
  state.sessionLinks.push({ targetType: 'task', targetId: member.id, sessionId: 'old-link', relation: 'reference', active: false });
  state.taskNotes.push({ taskId: member.id, authorSessionId: 'note-author', archivedAt: at });
  const left = { type: 'task', action: 'collaboration-left', taskId: member.id, sessionId: 'left-event' };
  state.events.push(left, { ...left },
    { type: 'task', action: 'submitted', taskId: member.id, actor: { sessionId: 'submit-event' } },
    { type: 'requirement', action: 'coordinator-set', requirementId: 'R-01', sessionId: 'prior-coordinator' },
    { ...left, taskId: other.id, sessionId: 'unrelated' },
    { ...left, workspaceId: 'another-project', sessionId: 'outside-project' },
    { type: 'task', action: 'delegated-review-confirmed', taskId: primary.id, sessionId: 'opening-reviewer' });
  other.executor = { sessionId: 'unrelated' };
  for (const sid of ['executor', 'parent', 'prior-executor', 'criteria-proposer', 'frozen-submitter', 'member-origin',
    'submitter', 'previous-submitter', 'req-origin', 'coordinator', 'prior-coordinator', 'current-collaborator',
    'left-invite', 'declined-invite', 'removed-watch', 'old-wait', 'progress-owner', 'progress-reporter', 'old-link',
    'note-author', 'left-event', 'submit-event']) assert.equal(groupConflict(sid), true, sid);
  for (const sid of ['reviewer-a', 'unrelated', 'outside-project', 'opening-reviewer']) assert.equal(groupConflict(sid), false, sid);
});

test('rejects a unit whose primary, membership, requirement, or executor history cannot be verified', () => {
  const state = fixture();
  const [primary] = state.tasks;
  const conflict = (draft, group = unit) => hasReviewConflict(draft, primary, group, 'reviewer-a');
  assert.equal(conflict(state), false);
  assert.equal(conflict(state, { ...unit, primaryTaskId: undefined }), true);
  assert.equal(conflict(state, { ...unit, members: [{ id: 'T-02' }] }), true);
  assert.equal(conflict(state, { ...unit, members: [unit.members[0], ...unit.members] }), true);
  assert.equal(conflict({ ...state, tasks: [primary] }), true);
  assert.equal(conflict({ ...state, requirements: [] }), true);
  assert.equal(conflict({ ...state, tasks: [primary, { id: 'T-02', requirementId: 'R-01' }] }), true);
  assert.equal(conflict({ ...state, tasks: [primary, { ...state.tasks[1], requirementId: 'R-02' }] }), true);
});

test('keeps former coordinators out after the event feed rolls and does not guess missing legacy history', async () => {
  class RequirementActions {
    requireRequirement(state, id) { return state.requirements.find((req) => req.id === id); }
    async sessionInWorkspace() {}
    log(state, c, event) { state.events.push(event); }
    compactRequirement(state, req) { return req; }
  }
  installRequirementActions(RequirementActions);
  const api = new RequirementActions();
  const state = fixture();
  const [req] = state.requirements;
  // An initial coordinator distinct from the creator existed before the ledger.
  req.coordinatorAssignedAt = req.createdAt = at;
  const set = (session_id) => api.setRequirementCoordinator({ state, actor: { kind: 'user' }, payload: { id: req.id, session_id } });
  await set('next-coordinator');
  await set('current-coordinator');
  assert.deepEqual(reviewCoordinatorHistory(req), ['coordinator', 'next-coordinator', 'current-coordinator']);
  const restoredState = JSON.parse(JSON.stringify({ ...state, events: [] }));
  const conflict = (sid) => hasReviewConflict(restoredState, restoredState.tasks[0], unit, sid);
  assert.equal(conflict('coordinator'), true, 'the initial coordinator is not only in the source or event log');
  assert.equal(conflict('next-coordinator'), true, 'intermediate coordinator remains excluded');
  assert.equal(conflict('reviewer-a'), false);
  delete restoredState.requirements[0].reviewCoordinatorSessionIds;
  assert.equal(reviewCoordinatorHistory(restoredState.requirements[0]), null);
  assert.equal(conflict('reviewer-a'), true, 'an older replacement without the ledger must be handled manually');
});

test('standalone units require a common creator and use the same member participation checks', () => {
  const state = fixture();
  const [primary, member] = state.tasks;
  const group = { ...unit, requirementId: null };
  primary.requirementId = null;
  delete member.requirementId;
  primary.sourceSessionId = member.sourceSessionId = 'standalone-creator';
  member.collaborationInvites = [{ sessionId: 'standalone-former-collaborator', status: 'removed' }];
  state.events.push({ type: 'requirement', action: 'coordinator-set', requirementId: 'R-01', sessionId: 'reviewer-a' });
  const conflict = (sid) => hasReviewConflict(state, primary, group, sid);
  assert.equal(conflict('reviewer-a'), false);
  assert.equal(conflict('standalone-creator'), true);
  assert.equal(conflict('standalone-former-collaborator'), true);
  assert.equal(hasReviewConflict(state, primary, unit, 'reviewer-a'), true, 'a unit cannot mix scoped and standalone work');
  member.requirementId = 'R-01';
  assert.equal(conflict('reviewer-a'), true, 'a member cannot bring in a requirement');
  delete member.requirementId;
  member.sourceSessionId = 'other-creator';
  assert.equal(conflict('reviewer-a'), true);
  delete member.sourceSessionId;
  assert.equal(conflict('reviewer-a'), true);
});

test('requires known idle observations and rechecks actual Hub blockers and workspace', () => {
  const state = fixture();
  const sid = 'reviewer-a';
  const ready = (observation = idle) => sessionReadyForReview(state, sid, observation);
  assert.equal(ready(), true);
  for (const observation of [{ active: false }, { running: true }, { running: null }, { queue: null }, { queue: ['prompt'] },
    { pendingInput: undefined }, { pendingInput: ['input'] }, { workspaceId: 'another-project' }]) {
    assert.equal(ready({ ...idle, ...observation }), false, JSON.stringify(observation));
  }
  assert.equal(sessionReadyForReview(state, 'not-in-ledger', idle), false);
  assert.equal(sessionReadyForReview(state, 'not-in-ledger', { ...idle, workspaceId }), true);
  const [record] = state.sessionRecords;
  for (const flags of [{ queuePaused: true }, { archivedAt: at }, { ignored: true }, { tracked: false }, { workspaceId: 'foreign' }]) {
    state.sessionRecords[0] = { ...record, ...flags };
    assert.equal(ready({ ...idle, workspaceId }), false);
  }
  state.sessionRecords[0] = record;
  const task = state.tasks[2];
  task.executor = { sessionId: sid };
  for (const status of ['assigned', 'in_progress', 'blocked']) {
    task.status = status;
    assert.equal(ready(), false, status);
  }
  task.status = 'review';
  task.queueState = 'queued';
  assert.equal(ready(), false);
  task.queueState = null;
  assert.equal(ready(), true, 'awaiting acceptance is not business execution');
  for (const status of ['waiting', 'satisfied', 'cancelled']) {
    task.collaborationWaits = [{ sessionId: sid, status }];
    assert.equal(ready(), status === 'cancelled', status);
  }
  task.status = 'in_progress';
  task.archivedAt = at;
  assert.equal(ready(), true, 'archived work is not a live blocker');
});

test('rechecking a selected session for sending ignores its own review reservation but still checks its work', () => {
  const state = fixture();
  const sid = 'reviewer-a';
  assert.ok(reserveReview(state, work('T-01', sid)));
  assert.equal(sessionReadyForReview(state, sid, idle), true, 'the existing seat is not live work');
  assert.equal(reserveReview(state, work('T-02', sid)), null, 'readiness does not allow a second seat');
  assert.equal(sessionReadyForReview(state, sid, { ...idle, running: true }), false);
  state.tasks[2].executor = { sessionId: sid };
  state.tasks[2].status = 'assigned';
  assert.equal(sessionReadyForReview(state, sid, idle), false, 'ordinary assignments still prevent sending');
});

test('deduplicates across reviewers and grants only after recipient acknowledgement, not enqueue', () => {
  const state = fixture();
  const input = work('T-01', 'reviewer-a');
  const row = reserveReview(state, input);
  assert.match(row.id, /^development-review-reservation:/u);
  assert.equal(row.kind, 'development-review-reservation');
  assert.equal(row.id, `${row.kind}:${row.requestId}`);
  assert.equal(row.status, 'reserved');
  assert.equal(assignedReview(state, input), null);
  assert.equal(reserveReview(state, input), null);
  assert.equal(reserveReview(state, { ...input, sessionId: 'reviewer-b' }), null);
  assert.equal(transitionReview(state, row.id, 'queued', at), null, 'cannot skip the durable send gate');
  assert.equal(transitionReview(state, row.id, 'sending', at).requestId, row.requestId);
  assert.equal(transitionReview(state, row.id, 'sending', at), null, 'duplicate event never obtains a second send gate');
  assert.equal(assignedReview(state, input), null, 'sending alone is not a receipt');
  assert.equal(transitionReview(state, row.id, 'queued', at).status, 'queued');
  assert.equal(assignedReview(state, input), null, 'acceptance into the host queue is not acknowledgement');
  assert.equal(transitionReview(state, row.id, 'running', at).status, 'running');
  assert.equal(assignedReview(state, input).id, row.id);
  for (const overrides of [{ taskId: 'T-02' }, { key: 'criteria-2' }, { phase: 'submission' }, { generation: 'g2' }, { sessionId: 'reviewer-b' }]) {
    assert.equal(assignedReview(state, { ...input, ...overrides }), null);
  }
  assert.equal(assignedReview(state, input).status, 'running');
  assert.equal(transitionReview(state, row.id, 'done', at).status, 'done');
  assert.equal(assignedReview(state, input), null);
  assert.equal(reserveReview(state, { ...input, generation: 'g2', sessionId: 'reviewer-b' }), null, 'a terminal key cannot be replayed');
  assert.ok(reserveReview(state, work('T-01', 'reviewer-a', { phase: 'submission', key: 'bound-submission-1' })));
  assert.deepEqual(state.delegatedReviewPolicies.slice(0, 2), [policy, unit]);
});

test('holds a third review in the caller queue until a seat is released', () => {
  const state = fixture();
  const queue = [work('T-01', 'reviewer-a'), work('T-02', 'reviewer-b'), work('T-03', 'reviewer-c')];
  function drain() {
    const placed = [];
    while (queue.length) {
      const row = reserveReview(state, queue[0]);
      if (!row) break;
      placed.push(row);
      queue.shift();
    }
    return placed;
  }
  const first = drain();
  assert.equal(REVIEW_CAPACITY, 2);
  assert.equal(first.length, REVIEW_CAPACITY);
  assert.deepEqual(queue.map(({ taskId }) => taskId), ['T-03']);
  transitionReview(state, first[0].id, 'closed', at);
  assert.equal(drain()[0].taskId, 'T-03');
  assert.equal(queue.length, 0);
});

test('preserves unknown seats across version changes and only recovers the original delivery', () => {
  let state = fixture();
  const input = work('T-01', 'reviewer-a');
  const row = reserveReview(state, input);
  transitionReview(state, row.id, 'sending', at);
  transitionReview(state, row.id, 'unknown', at);
  state = JSON.parse(JSON.stringify(state));
  state.delegatedReviewPolicies[0].generation = 'g2';
  const newer = { generation: 'g2', key: 'criteria-2' };
  assert.equal(assignedReview(state, input), null);
  assert.equal(transitionReview(state, row.id, 'sending', at), null);
  assert.equal(transitionReview(state, row.id, 'done', at), null);
  assert.equal(reserveReview(state, work('T-01', 'reviewer-b', newer)), null, 'an unknown older version still owns the task');
  assert.equal(reserveReview(state, work('T-02', 'reviewer-a', newer)), null, 'an unknown older version still owns the session');
  assert.ok(reserveReview(state, work('T-02', 'reviewer-b', newer)));
  assert.equal(reserveReview(state, work('T-03', 'reviewer-c', newer)), null, 'unknown counts in capacity');
  const recovered = transitionReview(state, row.id, 'received', at); // Same recipient acknowledges an old request, without review access.
  assert.equal(recovered.requestId, row.requestId);
  assert.equal(assignedReview(state, input), null, 'a retired acknowledgement is not permission even for the old version');
  assert.equal(assignedReview(state, { ...input, ...newer }), null, 'recovery cannot confer access to the new version');
  assert.equal(transitionReview(state, row.id, 'running', at), null);
  assert.equal(reserveReview(state, work('T-03', 'reviewer-c', newer)), null, 'a retired receipt still occupies a seat until safe idle');
  transitionReview(state, row.id, 'closed', at);
  assert.equal(reserveReview(state, input), null);
  assert.ok(reserveReview(state, work('T-01', 'reviewer-a', newer)));
});

test('an explicit never-sent close permits repicking the same key without reopening the old request', () => {
  let state = fixture();
  const input = work('T-01', 'reviewer-a');
  const row = reserveReview(state, input);
  assert.equal(transitionReview(state, row.id, 'closed', at, { neverSent: true }).neverSent, true);
  const retry = reserveReview(state, input);
  assert.equal(retry.sessionId, row.sessionId, 'a fresh pass can select the only eligible session again');
  assert.notEqual(retry.requestId, row.requestId);
  transitionReview(state, retry.id, 'sending', at);
  // The caller persisted the send gate, but then confirmed it did not invoke delivery.
  assert.equal(transitionReview(state, retry.id, 'closed', at, { neverSent: true }).neverSent, true);
  state = JSON.parse(JSON.stringify(state));
  assert.equal(transitionReview(state, retry.id, 'sending', at), null, 'the old send gate cannot be restored');
  const third = reserveReview(state, { ...input, sessionId: 'reviewer-c' });
  assert.notEqual(third.requestId, retry.requestId);
  assert.equal(reviewReservations(state).length, 3, 'unsent attempts remain in history');
  transitionReview(state, third.id, 'sending', at);
  transitionReview(state, third.id, 'unknown', at);
  assert.equal(transitionReview(state, third.id, 'closed', at, { neverSent: true }), null, 'unknown cannot be recast as unsent');
  assert.equal(reserveReview(state, { ...input, generation: 'g3' }), null, 'unknown still occupies the task');
  const stopped = transitionReview(state, third.id, 'closed', at); // Caller instead knows it is no longer running.
  assert.notEqual(stopped.neverSent, true);
  assert.equal(reserveReview(state, { ...input, generation: 'g3', sessionId: 'reviewer-c' }), null);
  assert.equal(reserveReview(state, { ...input, generation: 'g3' }), null, 'ordinary close does not allow a replacement');
  const snapshots = reviewReservations(state);
  snapshots[0].status = 'running';
  assert.equal(reviewReservations(state)[0].status, 'closed');
});

test('concurrent callers using the same workspace lock cannot double-reserve or dispatch', async () => {
  let persisted = fixture();
  let lock = Promise.resolve();
  function transaction(change) {
    const operation = lock.then(async () => {
      const draft = structuredClone(persisted);
      const result = change(draft);
      await Promise.resolve(); // Persistence yields; the lock still owns the old snapshot.
      persisted = structuredClone(draft);
      return result;
    });
    lock = operation;
    return operation;
  }
  const requests = [work('T-01', 'reviewer-a'), work('T-01', 'reviewer-b'), work('T-02', 'reviewer-a'),
    work('T-02', 'reviewer-b'), work('T-03', 'reviewer-c')];
  const placements = await Promise.all(requests.map((input) => transaction((draft) => reserveReview(draft, input))));
  assert.deepEqual(placements.map((row) => row?.taskId ?? null), ['T-01', null, null, 'T-02', null]);
  const sameId = placements[0].id;
  const sends = await Promise.all(Array.from({ length: 8 }, () => transaction((draft) => transitionReview(draft, sameId, 'sending', at))));
  assert.deepEqual(sends.filter(Boolean).map((row) => row.requestId), [placements[0].requestId]);
  assert.equal(reviewReservations(persisted).length, REVIEW_CAPACITY);
});
