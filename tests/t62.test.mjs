import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tempRoot = mkdtempSync(path.join(tmpdir(), 'wh-t62-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');
const { installSessionActions } = await import('../host/actions-sessions.js');
const { registerTools } = await import('../host/tools.js');

installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);
installSessionActions(HubService);

const ws = { id: 'ws-t62-test', title: 'T-62 isolated fixture', sessionIds: [], getSessionHeaders: () => [] };
const agent = (name) => ({ id: `session-t62-${name}`, sections: [], session: { header: { cwd: tempRoot } } });
const executor = agent('executor');
const reviewer = agent('reviewer');
const otherReviewer = agent('other-reviewer');
const agents = new Map([executor, reviewer, otherReviewer].map((value) => [value.id, value]));
const tools = new Map();
const notices = [];
const ctx = {
  workspaceRegistry: {
    get: (id) => (id === ws.id ? ws : undefined), list: () => [ws], archivedSessionIds: [],
    resolveBySession: (id) => (agents.has(id) ? ws : undefined), environments: { mainDirectory: () => tempRoot },
  },
  agents: { get: (id) => agents.get(id) },
  tools: { register: (definition) => { tools.set(definition.name, definition); return () => {}; } },
};
const service = new HubService(ctx);
service.sendToSession = async (...args) => { notices.push(args); };
service.restoreTaskSession = async () => {}; // No real session or worktree operations.
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [ws.id]: 'manual' });
registerTools(ctx, service);

const call = (action, id, payload = {}, actor = null) => service.handleAction(ws.id, `task.${action}`, { id, task_id: id, ...payload }, actor
  ? { agent: actor, actor: { kind: 'agent', label: actor.id, sessionId: actor.id } }
  : {});
const persist = () => store.loadState(ws.id);
const byId = (state, id) => state.tasks.find((task) => task.id === id);
const get = async (id) => byId(await persist(), id);
const submit = (id) => call('submit', id, { result_summary: '已提交的隔离样本' }, executor);
const tick = (id) => call('toggle_acceptance_step', id, { step_id: 's1' });
const ref = (draft) => ({ draft_id: draft.id, draft_version: draft.version });
const agree = (id, draft, actor = reviewer) => call('review_consensus', id, { ...ref(draft), decision: 'agree' }, actor);

async function fixture({ required = true, reviewed = true, submitted = false } = {}) {
  const { task: { id } } = await call('create', null, {
    title: '隔离的验收稿件样本', acceptance_steps: [{ action: '查看实际提交', expect: '显示正确稿件' }],
  }, executor);
  await call('claim', id, {}, executor);
  let draft;
  if (required) {
    await call('add_collaborator', id, { session_id: reviewer.id }, executor);
    ({ consensus: { draft } } = await call('set_consensus', id, { required: true, draft_label: '原审阅稿' }, executor));
    if (reviewed) await agree(id, draft);
  }
  return { id, draft, result: submitted ? (await submit(id)).task.result : null };
}

async function rejectUnchanged(run, code) {
  const before = await persist();
  const noticeCount = notices.length;
  await assert.rejects(run, { code });
  assert.deepEqual(await persist(), before);
  assert.equal(notices.length, noticeCount);
}

async function setHistoricalRecord(id, mutate) {
  const state = await persist();
  mutate(byId(state, id));
  await store.saveState(state);
}

test('the tool forwards both actually reviewed draft fields for a read-only collaborator', async () => {
  const { id, draft } = await fixture({ reviewed: false });
  const tool = tools.get('hub_task');
  assert.equal(tool.parameters.properties.draft_id.type, 'string');
  assert.equal(tool.parameters.properties.draft_version.type, 'integer');
  assert.equal(tool.parameters.properties.draft_version.minimum, 1);
  const view = await service.board(reviewer, { view: 'task', id });
  assert.equal(view.task.delivery.mode, 'read_only');
  assert.equal(view.task.consensus.draft.id, draft.id);
  const raw = await tool.execute({ action: 'review_consensus', task_id: id, ...ref(draft), decision: 'agree' }, { agent: reviewer });
  const { review } = JSON.parse(raw);
  assert.deepEqual([review.draftId, review.draftVersion, review.explicitDraft], [draft.id, draft.version, true]);
});

test('both opinions require a real ref; missing, noninteger, stale ID or stale version writes nothing', async () => {
  const { id, draft } = await fixture({ reviewed: false });
  const review = (data) => call('review_consensus', id, { decision: 'agree', ...data }, reviewer);
  for (const data of [{ draft_id: draft.id }, { draft_version: draft.version }, { ...ref(draft), draft_version: '1' },
    { ...ref(draft), draft_version: 0 }, { ...ref(draft), draft_version: 1.5 }, { ...ref(draft), draft_id: '' }]) {
    await rejectUnchanged(() => review(data), 'task/consensus-draft-ref-required');
  }
  await rejectUnchanged(() => review({ ...ref(draft), draft_id: `${id}-D9` }), 'task/consensus-draft-stale');
  await rejectUnchanged(() => review({ ...ref(draft), draft_version: draft.version + 1, decision: 'changes_requested', comment: '旧意见' }), 'task/consensus-draft-stale');
  await review({ ...ref(draft), decision: 'changes_requested', comment: '针对实际看过的稿件' });
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
});

test('the required policy, draft and formal review freeze in review, keeping a verified snapshot', async () => {
  const { id, draft, result } = await fixture({ submitted: true });
  const { consensusBinding: binding } = result;
  assert.deepEqual([binding.required, binding.draftId, binding.draftVersion, binding.draftLabel], [true, draft.id, draft.version, draft.label]);
  assert.equal(binding.approvals.length, 1);
  assert.equal((await get(id)).consensus.reviews[0].id, binding.approvals[0].id);
  for (const data of [{ required: false }, { required: true }, { draft_label: '不能覆盖' }, { new_draft: true }]) {
    for (const actor of [null, executor]) await rejectUnchanged(() => call('set_consensus', id, data, actor), 'task/consensus-frozen');
  }
  await rejectUnchanged(() => agree(id, draft), 'task/consensus-frozen');
  await rejectUnchanged(() => call('review_consensus', id, { ...ref(draft), decision: 'changes_requested', comment: '待验收时的补充意见' }, reviewer), 'task/consensus-frozen');
  const full = await service.getFullState(ws.id);
  assert.equal(byId(full.state, id).consensus.submission.state, 'bound');
  assert.deepEqual(byId(full.state, id).result.consensusBinding, binding);
});

test('changing collaborators changes live eligibility but does not change submission evidence or acceptance', async () => {
  const { id, draft, result } = await fixture({ submitted: true });
  await call('remove_collaborator', id, { session_id: reviewer.id });
  await call('add_collaborator', id, { session_id: otherReviewer.id }, executor);
  const view = (await service.board(executor, { view: 'task', id })).task;
  assert.equal(view.consensus.ready, false);
  assert.equal(view.consensus.reviews[0].reviewerStillCollaborator, false);
  assert.deepEqual(view.consensus.submission.approvals, result.consensusBinding.approvals);
  await rejectUnchanged(() => agree(id, draft, otherReviewer), 'task/consensus-frozen');
  const accepted = await call('accept', id, { expected_submission_version: result.submissionVersion });
  assert.equal(accepted.task.status, 'done');
  assert.deepEqual(accepted.task.result.consensusBinding, result.consensusBinding);
});

test('a review lacking an explicit historical reference is visible but cannot authorize a new submission', async () => {
  const { id, draft } = await fixture();
  await setHistoricalRecord(id, (task) => { delete task.consensus.reviews[0].explicitDraft; });
  const view = (await service.board(executor, { view: 'task', id })).task;
  assert.equal(view.consensus.reviews.length, 1);
  assert.equal(view.consensus.ready, false);
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
  await agree(id, draft);
  assert.equal((await submit(id)).task.consensus.submission.state, 'bound');
});

test('an unbound legacy consensus submission recovers without inventing a historical binding', async () => {
  const { id, draft, result } = await fixture({ submitted: true });
  await tick(id);
  await setHistoricalRecord(id, (task) => {
    delete task.result.consensusBinding;
    task.consensus.required = false; // legacy review-time toggle left a draft behind
  });
  const view = (await service.board(executor, { view: 'task', id })).task;
  assert.equal(view.consensus.submission.state, 'unverifiable');
  assert.match(view.consensus.submission.blocker, /撤回或退回/);
  await rejectUnchanged(() => call('accept', id), 'task/consensus-submission-unverifiable');
  const withdrawn = await call('withdraw_submission', id, {}, executor);
  assert.equal(withdrawn.task.status, 'in_progress');
  assert.equal(withdrawn.task.consensus.required, true);
  assert.equal(withdrawn.task.consensus.draft.version, draft.version + 1);
  assert.equal(withdrawn.task.acceptanceSteps[0].done, false);
  await rejectUnchanged(() => agree(id, draft), 'task/consensus-draft-stale');
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
  await agree(id, withdrawn.task.consensus.draft);
  const resubmitted = await submit(id);
  assert.equal(resubmitted.task.result.submissionVersion, result.submissionVersion + 1);
  assert.equal(resubmitted.task.consensus.submission.state, 'bound');
  assert.equal(Object.hasOwn((await get(id)).submissions[0], 'consensusBinding'), false);
  assert.ok((await get(id)).consensus.reviews.some((review) => review.draftId === draft.id));
});

test('acceptance checks the bound draft ID, version, required policy and usable approvals under the lock', async () => {
  const mismatches = [
    (task) => { task.consensus.draft.draftId += '-different'; },
    (task) => { task.consensus.draft.draftVersion += 1; },
    (task) => { task.consensus.required = false; },
    (task) => { task.result.consensusBinding.approvals = []; },
  ];
  for (const mismatch of mismatches) {
    const { id } = await fixture({ submitted: true });
    await setHistoricalRecord(id, mismatch);
    await rejectUnchanged(() => call('accept', id), 'task/consensus-submission-unverifiable');
    const returned = await call('return', id, { reason: '需要重新确认' });
    assert.equal(returned.task.consensus.required, true);
    assert.equal(returned.task.consensus.ready, false);
  }
});

test('legacy and current ordinary tasks continue to use user-only acceptance without consensus', async () => {
  const modern = await fixture({ required: false, submitted: true });
  await rejectUnchanged(() => call('set_consensus', modern.id, { required: true }), 'task/consensus-frozen');
  assert.deepEqual(modern.result.consensusBinding, { required: false });
  assert.equal((await call('accept', modern.id)).task.status, 'done');
  const old = await fixture({ required: false, submitted: true });
  await setHistoricalRecord(old.id, (task) => {
    delete task.result.consensusBinding;
    delete task.result.submissionVersion;
  });
  assert.equal((await call('accept', old.id, { expected_submission_version: null })).task.status, 'done');
});

test('return and accepted-task reopen both open a fresh draft with ticks clear and old evidence intact', async () => {
  const { id, draft, result } = await fixture({ submitted: true });
  await tick(id);
  const returned = await call('return', id, { reason: '修改后重新复核' });
  assert.deepEqual(returned.task.result, result);
  assert.equal(returned.task.acceptanceSteps[0].done, false);
  assert.equal(returned.task.consensus.draft.version, draft.version + 1);
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
  await agree(id, returned.task.consensus.draft);
  const second = (await submit(id)).task.result;
  await tick(id);
  await call('accept', id);
  const reopened = await call('reopen', id);
  assert.deepEqual(reopened.task.result, second);
  assert.equal(reopened.task.status, 'in_progress');
  assert.equal(reopened.task.consensus.draft.version, draft.version + 2);
  assert.equal(reopened.task.acceptanceSteps[0].done, false);
  assert.deepEqual((await get(id)).submissions[0], result);
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
});

test('terminal reopen, retry, enqueue, and assignment cannot reuse an old confirmation', async () => {
  for (const [terminal, resume, payload] of [
    ['cancel', 'reopen', {}], ['fail', 'reopen', {}], ['fail', 'retry', {}],
    ['fail', 'assign', { session_id: executor.id }], ['fail', 'enqueue', { session_id: executor.id }],
  ]) {
    const { id, draft, result } = await fixture({ submitted: true });
    await tick(id);
    await call(terminal, id, { confirm: true });
    const resumed = await call(resume, id, payload);
    assert.equal(resumed.task.consensus.draft.version, draft.version + 1);
    assert.equal(resumed.task.acceptanceSteps[0].done, false);
    assert.equal(resumed.task.consensus.ready, false);
    const stored = await get(id);
    assert.deepEqual(stored.result || stored.submissions[0], result);
    await call('claim', id, {}, executor);
    await rejectUnchanged(() => submit(id), 'task/consensus-required');
  }
});

test('reassigning and enqueueing failed submissions rotate the draft and invalidate the replaced executor’s wait', async () => {
  for (const resume of ['assign', 'enqueue']) {
    const { id, draft } = await fixture();
    const progress_key = 'review-ready';
    await call('define_progress', id, { progress_key, owner_session_id: reviewer.id }, executor);
    const { wait } = await call('wait_for', id, { signals: [progress_key] }, executor);
    const { task: { result } } = await submit(id);
    await tick(id);
    await call('fail', id);
    const { task } = await call(resume, id, { session_id: otherReviewer.id });
    assert.equal(task.executor.sessionId, otherReviewer.id);
    assert.equal(task.consensus.draft.version, draft.version + 1);
    assert.equal(task.consensus.ready, false);
    assert.equal(task.acceptanceSteps[0].done, false);
    assert.deepEqual(task.result, result);
    assert.equal((await get(id)).collaborationWaits.find((item) => item.id === wait.id).status, 'cancelled');
    await call('set_delivery', id, { delivery_mode: 'task_delivery', allowed_actions: ['mark_progress'] });
    await call('signal_progress', id, { progress_key }, reviewer);
    const stored = await get(id);
    assert.equal(stored.collaborationSignals[0].status, 'reached');
    assert.equal(stored.collaborationWaits.find((item) => item.id === wait.id).status, 'cancelled');
    assert.equal(stored.collaborationWakeDeliveries?.length || 0, 0);
  }
});

test('re-enabling consensus in edit mode starts a new draft; a prior approval is not reused', async () => {
  const { id, draft } = await fixture();
  await call('set_consensus', id, { required: false }, executor);
  const enabled = await call('set_consensus', id, { required: true }, executor);
  assert.equal(enabled.consensus.draft.version, draft.version + 1);
  await rejectUnchanged(() => submit(id), 'task/consensus-required');
});

test('an old acceptance dialog cannot accept the new submission after explicit withdrawal', async () => {
  const { id, result } = await fixture({ submitted: true });
  const withdrawn = await call('withdraw_submission', id, {}, executor);
  await agree(id, withdrawn.task.consensus.draft);
  const current = (await submit(id)).task.result;
  await rejectUnchanged(() => call('accept', id, { expected_submission_version: result.submissionVersion }), 'task/submission-stale');
  assert.equal((await call('accept', id, { expected_submission_version: current.submissionVersion })).task.status, 'done');
});

test('accept and explicit withdrawal have one winner in each queue order for consensus and ordinary tasks', async () => {
  for (const required of [true, false]) {
    for (const expected of ['accept', 'withdraw']) {
      const { id, result } = await fixture({ required, submitted: true });
      await tick(id);
      const actions = { accept: () => call('accept', id, { expected_submission_version: result.submissionVersion }),
        withdraw: () => call('withdraw_submission', id, {}, executor) };
      const loser = expected === 'accept' ? 'withdraw' : 'accept';
      const both = await Promise.allSettled([actions[expected](), actions[loser]()]);
      assert.deepEqual(both.map((entry) => entry.status), ['fulfilled', 'rejected']);
      assert.equal(both[1].reason.code, 'task/invalid-state');
      const state = await persist();
      const task = byId(state, id);
      assert.deepEqual(task.result, result);
      assert.equal(task.status, expected === 'accept' ? 'done' : 'in_progress');
      assert.equal(task.acceptanceSteps[0].done, expected === 'accept');
      assert.deepEqual(state.events.filter((e) => e.taskId === id && ['accepted', 'withdrawn'].includes(e.action)).map((e) => e.action),
        [expected === 'accept' ? 'accepted' : 'withdrawn']);
    }
  }
});

test('both acceptance entry points use the displayed submission version and shared binding/recovery UI', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
  assert.match(source, /setDlg\(\{ type: 'accept', snapshot: captureAcceptanceSnapshot\(task, workspaceId, asArray\(state\.tasks\)\) \}\)/);
  assert.match(source, /setModal\(\{ type: 'accept', task: t, snapshot: captureAcceptanceSnapshot\(t, workspaceId, \[\.\.\.idx\.taskMap\.values\(\)\]\) \}\)/);
  assert.match(source, /h\(TaskAcceptanceDialog, \{ task, workspaceId, snapshot: dlg\.snapshot/);
  assert.match(source, /h\(TaskAcceptanceDialog, \{ task: latestTask, workspaceId, snapshot: modal\.snapshot/);
  const shared = source.slice(source.indexOf('function TaskAcceptanceDialog('), source.indexOf('function formatArtifactSize('));
  assert.match(shared, /acceptanceSnapshotMatches\(task, workspaceId, snapshot\)/);
  assert.match(shared, /const payload = acceptanceRequestOf\(snapshot\)/);
  assert.match(shared, /acceptanceConsensusOf\(task\)\?\.state === 'unverifiable'/);
  assert.match(shared, /!stale \? h\(AcceptanceConsensusNote, \{ task \}\) : null/);
  assert.match(source, /expected_submission_version: snapshot\.submissionVersion/);
  assert.match(source, /const consensusEditable = !task\.archivedAt && !\['review'/);
  assert.match(source, /提交时已同意/);
  assert.match(source, /历史提交的共识稿/);
});
