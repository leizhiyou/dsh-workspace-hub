import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const tempRoot = mkdtempSync(path.join(tmpdir(), 'wh-t60-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installSessionActions } = await import('../host/actions-sessions.js');
const { registerTools } = await import('../host/tools.js');

installSharedActions(HubService);
installTaskActions(HubService);
installSessionActions(HubService);

const workspace = { id: 'ws-t60-test', title: 'T-60 isolated policy', defaultEnvironmentId: 'local', sessionIds: [], getSessionHeaders: () => [] };
const makeAgent = (id) => ({ id: 'session-t60-' + id, sections: [], session: { header: { cwd: tempRoot } } });
const executor = makeAgent('executor');
const reviewer = makeAgent('reviewer');
const peer = makeAgent('peer');
const invitee = makeAgent('invitee');
const outsider = makeAgent('outsider');
const sessionIds = new Set([executor, reviewer, peer, invitee, outsider].map((agent) => agent.id));
const toolDefs = new Map();
const ctx = {
  workspaceRegistry: {
    get: (id) => (id === workspace.id ? workspace : undefined),
    list: () => [workspace], environments: { mainDirectory: () => tempRoot },
    resolveBySession: (id) => (sessionIds.has(id) ? workspace : undefined), archivedSessionIds: [],
  },
  tools: { register: (def) => { toolDefs.set(def.name, def); return () => {}; } },
};
const service = new HubService(ctx);
let wakeAttempts = 0;
service.deliverCoordinationWake = () => { wakeAttempts++; throw new Error('This suite must not send wakes'); };
service.sendToSession = async () => {}; // invitation/review notices stay inside the fixture
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [workspace.id]: 'auto' });
registerTools(ctx, service);

let passed = 0;
const pass = (name) => { passed++; console.log('PASS', name); };
const call = (action, data = {}, agent = null) => service.handleAction(workspace.id, action, data, agent ? { agent } : {});
const { task: { id } } = await call('task.create', { title: '本地隔离的协作授权样本' }, executor);
await call('task.claim', { id }, executor);
const taskAction = (action, data = {}, agent = null) => call(`task.${action}`, { task_id: id, id, ...data }, agent);
const load = () => store.loadState(workspace.id);
const taskFrom = (state) => state.tasks.find((task) => task.id === id);
const deny = async (name, run, code) => {
  const before = await load();
  await assert.rejects(run, { code });
  assert.deepEqual(await load(), before, `Rejected ${name} must not alter the database`);
  assert.equal(wakeAttempts, 0);
  pass(name);
};
const define = (key, owner = reviewer) => taskAction('define_progress', { progress_key: key, owner_session_id: owner.id }, executor);
const grant = (...actions) => taskAction('set_delivery', { delivery_mode: 'task_delivery', allowed_actions: actions });
const report = (data = {}, agent = reviewer) => taskAction('deliver_report', { report: '## 复核\n1. 记录已核对。', ...data }, agent);
const mark = (key, agent = reviewer) => taskAction('signal_progress', { progress_key: key, progress_note: '样本条件已达成' }, agent);
const privateReviewer = (await call('session.add_memory', { content: '隔离样本的会话私记', task_id: id }, reviewer)).memory;
await taskAction('add_note', { content: '现存共享材料' }, executor);

const invitation = await taskAction('invite_collaborator', { session_id: reviewer.id, reason: '读取共享材料并复核' }, executor);
const pendingInvitation = await taskAction('invite_collaborator', { session_id: invitee.id, reason: '待确认本地样本' }, executor);
await taskAction('add_collaborator', { session_id: peer.id }, executor);
assert.ok((await service.board(reviewer, { view: 'task', id })).restricted);
await deny('pending invitation does not grant delivery', () => report(), 'task/report-forbidden');
await taskAction('accept_invite', { invite_id: invitation.invite.id }, reviewer);
const reviewView = await service.board(reviewer, { view: 'task', id });
assert.ok(!reviewView.restricted && JSON.stringify(reviewView).includes('现存共享材料'));
assert.equal(reviewView.task.delivery.mode, 'read_only');
pass('accepting an invitation allows reading but leaves delivery read-only');

await define('review-owned');
await define('review-second');
await define('peer-owned', peer);
await define('hold');
await deny('default read-only rejects report', () => report(), 'task/delivery-not-authorized');
await deny('default read-only rejects an ordinary task note',
  () => taskAction('add_note', { content: '本地样本记录' }, reviewer), 'task/note-forbidden');
await deny('default read-only rejects the hub_session task_note tool',
  () => toolDefs.get('hub_session').execute({ action: 'task_note', task_id: id, content: '本地样本记录' }, { agent: reviewer }), 'task/note-forbidden');
await deny('default read-only leaves the reviewer private memory private',
  () => call('session.share_memory', { id: privateReviewer.id, task_id: id }, reviewer), 'task/note-forbidden');
await deny('default read-only cannot mark an assigned progress point', () => mark('review-owned'), 'task/progress-mark-not-authorized');
await deny('default read-only cannot define a task progress point',
  () => taskAction('define_progress', { progress_key: 'another-progress' }, reviewer), 'task/progress-forbidden');
await deny('reviewer wait cannot create a missing task progress point',
  () => taskAction('wait_for', { signals: ['not-yet-planned'] }, reviewer), 'task/wait-unknown-progress');
const wait = await taskAction('wait_for', { signals: ['hold'] }, reviewer);
const cancelled = await taskAction('cancel_wait', { wait_id: wait.wait.id }, reviewer);
assert.equal(cancelled.wait.status, 'cancelled');
pass('read-only reviewer may register and cancel its own wait on an existing point');

await deny('executor cannot grant delivery',
  () => taskAction('set_delivery', { delivery_mode: 'task_delivery', allowed_actions: ['post_report'] }, executor), 'task/delivery-needs-user');
await deny('reviewer cannot grant delivery',
  () => taskAction('set_delivery', { delivery_mode: 'task_delivery', allowed_actions: ['post_report'] }, reviewer), 'task/delivery-needs-user');
const postGrant = await grant('post_report');
assert.deepEqual(postGrant.delivery.allowedActions, ['post_report']);
assert.equal(postGrant.delivery.grantedBy.sessionId, null);
const first = await report();
assert.equal(first.note.source, 'collaborator-report');
assert.equal(first.note.authorSessionId, reviewer.id);
assert.equal(first.receipt.wakes, 0);
pass('user grant of post_report authorizes attributed report delivery alone');
await deny('post_report alone cannot also mark progress in a report',
  () => report({ progress_key: 'review-owned' }), 'task/progress-mark-not-authorized');
await deny('post_report alone cannot directly mark progress', () => mark('review-owned'), 'task/progress-mark-not-authorized');
await deny('post_report is not permission to append arbitrary shared notes',
  () => taskAction('add_note', { content: '本地样本记录', needs_confirmation: true }, reviewer), 'task/note-forbidden');
await deny('post_report is not permission to share a private memory',
  () => call('session.share_memory', { id: privateReviewer.id, task_id: id }, reviewer), 'task/note-forbidden');
await deny('user cannot record a reviewer private memory as a generic shared task note',
  () => call('session.share_memory', { id: privateReviewer.id, task_id: id, session_id: reviewer.id }), 'task/note-forbidden');
await deny('a collaborator cannot transcribe reports on behalf of another session',
  () => report({ reported_session_id: peer.id }), 'task/report-forbidden');
await deny('a task grant does not authorize a pending invitee', () => report({}, invitee), 'task/report-forbidden');
await deny('a task grant does not authorize an unrelated session', () => mark('review-owned', outsider), 'task/progress-forbidden');
const declined = await taskAction('decline_invite', { invite_id: pendingInvitation.invite.id, reason: '样本无需再次复核' }, invitee);
assert.equal(declined.invite.status, 'declined');
pass('declining an invitation still records the legitimate response');

for (const [payload, code] of [
  [{ delivery_mode: 'other' }, 'task/delivery-invalid'],
  [{}, 'task/delivery-invalid'],
  [{ delivery_mode: 'task_delivery', allowed_actions: [] }, 'task/delivery-actions-required'],
  [{ delivery_mode: 'task_delivery', allowed_actions: 'post_report' }, 'task/delivery-action-invalid'],
  [{ delivery_mode: 'task_delivery', allowed_actions: ['post_report', 'comment'] }, 'task/delivery-action-invalid'],
  [{ delivery_mode: 'read_only', allowed_actions: ['post_report'] }, 'task/delivery-action-invalid'],
  [{ delivery_mode: 'read_only', allowed_actions: null }, 'task/delivery-action-invalid'],
]) {
  await deny(`invalid policy ${JSON.stringify(payload)} preserves the prior grant and audit`, () => taskAction('set_delivery', payload), code);
}

await grant('mark_progress');
await deny('mark_progress alone does not authorize a report', () => report(), 'task/delivery-not-authorized');
await deny('direct marking is limited to the actual assigned reviewer', () => mark('peer-owned'), 'task/progress-forbidden');
await deny('direct marking cannot create an unspecified progress point', () => mark('new-point'), 'task/progress-forbidden');
await deny('marking does not authorize editing progress-point metadata',
  () => taskAction('signal_progress', { progress_key: 'review-owned', progress_title: '改变目标名称' }, reviewer), 'task/progress-forbidden');
const marked = await mark('review-owned');
assert.equal(marked.signal.reachedBy, reviewer.id);
assert.equal(marked.signal.ownerSessionId, reviewer.id);
assert.deepEqual(marked.wakes, []);
pass('mark_progress alone authorizes marking the installed task point, without filing a report');

await grant('post_report', 'mark_progress');
await deny('report plus foreign progress is rejected before appending the report', () => report({ progress_key: 'peer-owned' }), 'task/progress-forbidden');
await deny('report cannot implicitly create a progress point for its author', () => report({ progress_key: 'new-point' }), 'task/progress-forbidden');
await deny('a report plus progress does not authorize changing the progress title',
  () => report({ progress_key: 'review-second', progress_title: '改变目标名称' }), 'task/progress-forbidden');
const combined = await report({ progress_key: ' REVIEW-SECOND ' });
assert.ok(combined.receipt.progressMarked);
assert.equal(combined.receipt.progressKey, 'review-second');
assert.equal(combined.receipt.wakes, 0);
assert.equal(taskFrom(await load()).collaborationSignals.find((item) => item.key === 'review-second').reachedBy, reviewer.id);
pass('report plus progress uses both grants and the same normalized owned-point check');
await deny('authorized delivery does not authorize submission', () => taskAction('submit', { result_summary: '本地样本结果' }, reviewer), 'task/not-executor');
await deny('authorized delivery does not authorize acceptance', () => taskAction('accept', {}, reviewer), 'task/accept-user-only');
await deny('authorized delivery does not authorize reassignment', () => taskAction('assign', { session_id: peer.id }, reviewer), 'task/assignment-forbidden');
await deny('authorized delivery does not authorize claiming as executor', () => taskAction('claim', {}, reviewer), 'task/assignment-forbidden');

await taskAction('remove_collaborator', { session_id: peer.id }, executor);
await deny('ownership of an existing point is not sufficient after membership ends', () => mark('peer-owned', peer), 'task/progress-forbidden');
await taskAction('set_delivery', { delivery_mode: 'read_only' }, executor);
await deny('revocation immediately blocks new reports', () => report(), 'task/delivery-not-authorized');
await deny('revocation immediately blocks future marks even on an owned point', () => mark('hold'), 'task/progress-mark-not-authorized');
const stateAfterRevoke = await load();
assert.ok(stateAfterRevoke.taskNotes.some((note) => note.id === first.note.id));
assert.equal(taskFrom(stateAfterRevoke).collaborationSignals.find((item) => item.key === 'review-owned').status, 'reached');
assert.ok(stateAfterRevoke.events.filter((event) => event.taskId === id && event.action === 'delivery-policy').length >= 4);
pass('revoking delivery keeps prior reports, progress and policy audit records');

await deny('plain executor report requires explicit source for a manual transcription', () => report({}, executor), 'task/report-source-required');
const transcription = await report({ reported_session_id: reviewer.id }, executor);
assert.equal(transcription.note.source, 'manual-transcription');
assert.equal(transcription.note.reportedFromSessionId, reviewer.id);
assert.equal(transcription.note.authorSessionId, executor.id);
assert.equal(transcription.note.authorRole, 'executor');
assert.ok(transcription.note.transcribedByLabel);
const userTranscription = await report({ reported_session_id: reviewer.id }, null);
assert.equal(userTranscription.note.authorRole, 'user');
assert.equal(userTranscription.note.authorSessionId, null);
assert.equal(userTranscription.note.reportedFromSessionId, reviewer.id);
pass('executor and user retain explicit source-attributed manual transcription in read-only mode');
const execPrivate = (await call('session.add_memory', { task_id: id, content: '执行者自己的私记' }, executor)).memory;
const execShared = await call('session.share_memory', { id: execPrivate.id, task_id: id }, executor);
assert.equal(execShared.note.authorSessionId, executor.id);
assert.equal(execShared.note.fromSessionMemoryId, execPrivate.id);
assert.equal((await mark('hold', null)).signal.reachedBy, 'user');
assert.equal((await mark('peer-owned', executor)).signal.reachedBy, executor.id);
pass('legitimate execution/user notes, private sharing and progress work without any collaborator grant');

const { consensus: { draft } } = await taskAction('set_consensus', { required: true }, executor);
const seenDraft = { draft_id: draft.id, draft_version: draft.version };
await deny('a non-collaborator cannot review the current draft',
  () => taskAction('review_consensus', { ...seenDraft, decision: 'agree' }, outsider), 'task/consensus-forbidden');
const review = await taskAction('review_consensus', { ...seenDraft, decision: 'agree' }, reviewer);
assert.equal(review.review.decision, 'agree');
assert.equal(review.review.reviewerSessionId, reviewer.id);
assert.equal(review.task.status, 'in_progress');
pass('read-only reviewer may register a valid decision under its own identity');
await deny('unknown review decision leaves the earlier review and audit intact',
  () => taskAction('review_consensus', { ...seenDraft, decision: 'comment' }, reviewer), 'task/consensus-decision-invalid');
await deny('missing review decision is not treated as a default',
  () => taskAction('review_consensus', seenDraft, reviewer), 'task/consensus-decision-invalid');

const historical = await load();
const historicalPolicy = { mode: 'task_delivery', allowedActions: ['post_report', 'legacy_action'], grantedBy: { sessionId: null, label: '用户' }, grantedAt: new Date().toISOString() };
taskFrom(historical).delivery = historicalPolicy;
await store.saveState(historical);
const oldPolicyView = await service.board(reviewer, { view: 'task', id });
assert.equal(oldPolicyView.task.delivery.canPostReport, false);
assert.deepEqual(taskFrom(await load()).delivery, historicalPolicy);
pass('malformed historical policy cannot confer permissions and is not rewritten');

assert.equal(wakeAttempts, 0);
console.log(JSON.stringify({ passed, failed: 0, tempRoot }));
