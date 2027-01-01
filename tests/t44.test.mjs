import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-t44-'));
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

let passed = 0;
let failed = 0;
function check(name, condition, extra) {
  if (condition) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); }
}
async function expectError(name, fn, code) {
  let error = null;
  try { await fn(); } catch (e) { error = e; }
  check(name, !!error && (!code || error.code === code), error ? { code: error.code, message: error.message } : 'no error thrown');
}

const W = { id: 'ws-t44-test', title: 'T-44 test workspace', defaultEnvironmentId: 'env-t44', sessionIds: [], archivedSessionIds: [], getSessionHeaders: () => [] };
const liveAgents = new Map();
const sessionWorkspace = new Map();
const toolDefs = [];
const promptCalls = [];
const followups = [];
function fakeAgent(id) {
  const agent = { id, sections: [], followup(message) { followups.push({ id, message }); }, session: { header: { origin: null, isSeeded: false, cwd: tempRoot } } };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agentA = fakeAgent('session-t44-a');
const agentB = fakeAgent('session-t44-b');
const agentD = fakeAgent('session-t44-d');
const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: { get: (id) => (id === W.id ? W : undefined), list: () => [W], environments: { mainDirectory: () => tempRoot }, resolveBySession: (id) => sessionWorkspace.get(id) || null, archivedSessionIds: [], archiveSession: async () => {} },
  sessionController: { create: async () => ({ sessionId: 'unused' }), async prompt(request) { promptCalls.push(request); return { accepted: true }; }, resolveAgent: async (id) => (liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no active agent' } }), rename: async () => {} },
  agents: { get: (id) => liveAgents.get(id) || null },
  tools: { register: (definition) => { toolDefs.push(definition); return () => {}; }, restrict: () => {}, guard: () => {} },
  get: (name) => (name === 'worktrees' ? {} : null),
};
const service = new HubService(ctx);
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [W.id]: 'auto' });
registerTools(ctx, service);
const call = (action, payload = {}, agent = null) => service.handleAction(W.id, action, payload, agent ? { agent } : {});
const rawTask = async (id) => {
  const state = await store.loadState(W.id);
  return { state, task: state.tasks.find((t) => t.id === id) };
};
const viewTask = async (id, agent = agentA) => (await service.board(agent, { view: 'task', id })).task;

// ---------------------------------------------------------------- A1 authorization + A2 delivery
const hubTask = toolDefs.find((d) => d.name === 'hub_task');
check('hub_task exposes collaborative delivery, consensus and self-withdraw fields',
  !!hubTask && !!hubTask.parameters.properties.delivery_mode && !!hubTask.parameters.properties.allowed_actions
  && !!hubTask.parameters.properties.report && !!hubTask.parameters.properties.decision && !!hubTask.parameters.properties.new_draft
  && /set_delivery/.test(hubTask.description) && /deliver_report/.test(hubTask.description)
  && /withdraw_submission/.test(hubTask.description) && /review_consensus/.test(hubTask.description),
  hubTask && Object.keys(hubTask.parameters.properties));

const made = await call('task.create', {
  title: '协同交付与共识验证',
  description: '验证 A1–A4 协同交付授权、回传、共识确认与自撤回。',
  acceptance_steps: [{ action: '打开任务详情核对交付方式与共识状态', expect: '显示只读/任务内交付、当前稿与复核意见' }],
}, agentA);
const t1 = made.task.id;
await call('task.claim', { id: t1 }, agentA);
await call('task.add_collaborator', { task_id: t1, session_id: agentB.id }, agentA);
await call('task.add_collaborator', { task_id: t1, session_id: agentD.id }, agentA);
{
  const view = await viewTask(t1);
  check('a task defaults to read-only delivery and does not require bilateral confirmation',
    view.delivery?.mode === 'read_only' && view.delivery?.isExplicit === false
    && view.consensus?.required === false && view.consensus?.ready === true,
    { delivery: view.delivery, consensus: view.consensus });
}
await expectError('a collaborator cannot write a task report while delivery is read-only',
  () => call('task.deliver_report', { task_id: t1, report: '只读会话试图写入报告' }, agentB), 'task/delivery-not-authorized');
{
  const { state } = await rawTask(t1);
  check('a rejected read-only report leaves no note, progress or wake behind',
    state.taskNotes.filter((n) => n.taskId === t1).length === 0 && promptCalls.length === 0);
}
await expectError('the executor cannot grant task-internal delivery on the user behalf',
  () => call('task.set_delivery', { task_id: t1, delivery_mode: 'task_delivery', allowed_actions: ['post_report'] }, agentA), 'task/delivery-needs-user');
const grantPost = await call('task.set_delivery', { task_id: t1, delivery_mode: 'task_delivery', allowed_actions: ['post_report'] });
check('the user can explicitly allow only posting reports; policy is audited',
  grantPost.delivery.mode === 'task_delivery' && grantPost.delivery.allowedActionLabels.join(',') === '向本任务贴报告',
  grantPost.delivery);
{
  const { state } = await rawTask(t1);
  check('delivery authorization is recorded as an auditable key event',
    state.events.some((e) => e.taskId === t1 && e.action === 'delivery-policy' && e.level === 'key' && e.description.includes('向本任务贴报告')));
}
await expectError('posting a report plus marking progress is rejected before saving when mark_progress was not granted',
  () => call('task.deliver_report', { task_id: t1, report: '报告不应保存', progress_key: 'review-ready' }, agentB), 'task/progress-mark-not-authorized');
{
  const { state } = await rawTask(t1);
  check('an unauthorized progress marker does not save a partial report', state.taskNotes.filter((n) => n.taskId === t1).length === 0);
}
const delivered1 = await call('task.deliver_report', { task_id: t1, report: '## 复核报告\n1. 初稿结构清楚，建议补充错误分支。' }, agentB);
{
  const { state, task } = await rawTask(t1);
  const note = state.taskNotes.find((n) => n.id === delivered1.note.id);
  check('an authorized collaborator report is saved as a visible shared note with collaborator-report source',
    !!note && note.source === 'collaborator-report' && note.visibility === 'visible' && note.authorSessionId === agentB.id
    && note.content.includes('复核报告') && delivered1.receipt.wakes === 0 && promptCalls.length === 0
    && task.status === 'in_progress',
    { note, receipt: delivered1.receipt });
}
const grantBoth = await call('task.set_delivery', { task_id: t1, delivery_mode: 'task_delivery', allowed_actions: ['post_report', 'mark_progress'] });
check('the user can extend the delivery policy to specific report and progress actions',
  grantBoth.delivery.canPostReport === true && grantBoth.delivery.canMarkProgress === true);
await call('task.define_progress', { task_id: t1, progress_key: 'review-ready', progress_title: '协同复核完成', owner_session_id: agentB.id }, agentA);
const waitD = await call('task.wait_for', { task_id: t1, signals: ['review-ready'], resume_hint: '读取复核报告并继续修改' }, agentD);
const delivered2 = await call('task.deliver_report', {
  task_id: t1,
  report: '## 复核报告\n1. 已复核修订稿，结论可进入下一步。',
  progress_key: 'review-ready',
  progress_title: '协同复核完成',
  progress_note: '复核报告已回传',
}, agentB);
check('report delivery saves the note first, marks the authorized progress point and wakes a valid waiting collaborator once',
  delivered2.receipt.progressMarked === true && delivered2.receipt.waitsSatisfied >= 1 && delivered2.receipt.wakes === 1
  && promptCalls.length === 1 && promptCalls[0].sessionId === agentD.id,
  { receipt: delivered2.receipt, promptCalls });
const duplicate = await call('task.deliver_report', { task_id: t1, report: '重复回传同一进度不应再次唤醒', progress_key: 'review-ready' }, agentB);
check('repeating the same progress delivery returns a receipt without a second wake',
  duplicate.receipt.progressAlreadyReached === true && duplicate.receipt.wakes === 0 && promptCalls.length === 1,
  duplicate.receipt);
await call('task.set_delivery', { task_id: t1, delivery_mode: 'read_only' });
await expectError('switching back to read-only blocks further collaborator reports',
  () => call('task.deliver_report', { task_id: t1, report: '只读后不得写入' }, agentB), 'task/delivery-not-authorized');
const manual = await call('task.deliver_report', {
  task_id: t1,
  report: '## 人工转录记录\n1. 协作者在会话中回复：同意当前方向，请补齐回归。',
  reported_session_id: agentB.id,
}, agentA);
check('an executor can manually transcribe a collaborator report with source session and transcriber recorded',
  manual.note.source === 'manual-transcription' && manual.note.reportedFromSessionId === agentB.id
  && !!manual.note.reportedFromLabel && manual.note.transcribedByLabel === '会话 t44-a'
  && manual.receipt.wakes === 0,
  manual.note);
const fullState = await service.getFullState(W.id);
check('full UI state includes derived delivery and consensus projections for task list/detail',
  fullState.state.tasks.find((t) => t.id === t1)?.delivery?.mode === 'read_only'
  && fullState.state.tasks.find((t) => t.id === t1)?.consensus?.required === false,
  fullState.state.tasks.find((t) => t.id === t1)?.delivery);

// ---------------------------------------------------------------- normal task default flow unchanged
const made2 = await call('task.create', { title: '普通任务默认流程' }, agentA);
const t2 = made2.task.id;
await call('task.claim', { id: t2 }, agentA);
const normalSubmit = await call('task.submit', { id: t2, result_summary: '普通任务无需双方确认即可提交' }, agentA);
check('a normal task with no bilateral requirement submits to review exactly as before',
  normalSubmit.task.status === 'review' && normalSubmit.task.consensus.required === false, normalSubmit.task.status);

// ---------------------------------------------------------------- A3 consensus required
const draft1 = await call('task.set_consensus', { task_id: t1, required: true, draft_label: '合并稿 v1' }, agentA);
const seenDraft1 = { draft_id: draft1.consensus.draft.id, draft_version: draft1.consensus.draft.version };
check('requiring bilateral confirmation creates a current draft and blocks submission until reviewed',
  draft1.consensus.required === true && draft1.consensus.draft?.version === 1 && draft1.consensus.draft?.label === '合并稿 v1'
  && draft1.consensus.ready === false && draft1.consensus.state === 'pending',
  draft1.consensus);
await expectError('submission is blocked when the current draft has no collaborator agreement',
  () => call('task.submit', { id: t1, result_summary: '尚未达成共识就提交' }, agentA), 'task/consensus-required');
await expectError('a changes_requested review requires a comment',
  () => call('task.review_consensus', { task_id: t1, ...seenDraft1, decision: 'changes_requested' }, agentB), 'task/consensus-comment-required');
const changes = await call('task.review_consensus', { task_id: t1, ...seenDraft1, decision: 'changes_requested', comment: '请补充失败分支与回滚说明' }, agentB);
check('a collaborator change request is bound to the current draft and leaves task status unchanged',
  changes.review.draftId === draft1.consensus.draft.id && changes.review.draftVersion === 1
  && changes.consensus.state === 'changes_requested' && changes.consensus.ready === false
  && (await rawTask(t1)).task.status === 'in_progress',
  changes.review);
const agree1 = await call('task.review_consensus', { task_id: t1, ...seenDraft1, decision: 'agree', comment: '同意当前稿' }, agentB);
check('a later agreement on the same draft makes consensus ready when no reviewer still requests changes',
  agree1.consensus.state === 'agreed' && agree1.consensus.ready === true && agree1.consensus.agreedCount === 1,
  agree1.consensus);
const submit1 = await call('task.submit', { id: t1, result_summary: '合并稿 v1 已获协作者同意，提交验收', result_tests: 't44 测试' }, agentA);
check('the executor can submit after the current draft is agreed',
  submit1.task.status === 'review' && submit1.task.consensus.draft.version === 1, submit1.task.status);
// mark an acceptance tick before withdrawal so clearing can be observed
await call('task.toggle_acceptance_step', { id: t1, step_id: 's1' });

// ---------------------------------------------------------------- A4 collaborator restrictions + self-withdraw
await expectError('a collaborator cannot withdraw a submission', () => call('task.withdraw_submission', { task_id: t1 }, agentB), 'task/not-executor');
await expectError('a collaborator cannot return a task to change its state', () => call('task.return', { id: t1, reason: '协作者不能退回' }, agentB), 'task/return-forbidden');
await expectError('a collaborator cannot accept a task on the user behalf', () => call('task.accept', { id: t1 }, agentB), 'task/accept-user-only');
const withdrawn = await call('task.withdraw_submission', { task_id: t1, reason: '补充回滚说明后再提交' }, agentA);
{
  const { state, task } = await rawTask(t1);
  const tick = task.acceptanceSteps.find((s) => s.id === 's1');
  check('executor self-withdraw returns the task to in_progress, clears acceptance ticks and preserves the previous draft',
    withdrawn.task.status === 'in_progress' && task.result && task.result.summary.includes('合并稿 v1')
    && !tick.done && task.submittedAt === null, { status: task.status, tick, result: !!task.result });
  check('withdrawal creates a new draft and old agreements are not inherited',
    task.consensus.draft.draftVersion === 2 && task.consensus.draft.draftId !== draft1.consensus.draft.id
    && withdrawn.newDraft?.draftVersion === 2
    && withdrawn.task.consensus.ready === false && withdrawn.task.consensus.reviews.length === 0
    && withdrawn.task.consensus.latestReviews.length === 0
    && task.consensus.reviews.some((r) => r.draftVersion === 1 && r.decision === 'agree'),
    { draft: task.consensus.draft, ready: withdrawn.task.consensus.ready });
  check('withdrawal is audited and retains the previous submission version in history',
    state.events.some((e) => e.taskId === t1 && e.action === 'withdrawn' && e.level === 'key')
    && withdrawn.withdrawnVersion === 1,
    { event: state.events.filter((e) => e.action === 'withdrawn').slice(-1)[0], withdrawnVersion: withdrawn.withdrawnVersion });
}
await expectError('the resubmission after withdrawal is blocked until the new draft is reviewed',
  () => call('task.submit', { id: t1, result_summary: '新稿未复核直接再次提交' }, agentA), 'task/consensus-required');
const agree2 = await call('task.review_consensus', { task_id: t1, draft_id: withdrawn.newDraft.draftId, draft_version: withdrawn.newDraft.draftVersion, decision: 'agree', comment: '同意新稿' }, agentB);
check('the new draft has its own independent review and agreement',
  agree2.consensus.draft.version === 2 && agree2.consensus.state === 'agreed' && agree2.consensus.ready === true
  && agree2.review.draftId === agree2.consensus.draft.id,
  { draft: agree2.consensus.draft, review: agree2.review });
const submit2 = await call('task.submit', { id: t1, result_summary: '按新稿补充回滚说明后重新提交', result_tests: 't44 全量' }, agentA);
check('the executor can resubmit after the new draft receives its own agreement',
  submit2.task.status === 'review' && submit2.task.consensus.ready === true, submit2.task.status);
const accepted = await call('task.accept', { id: t1 });
check('the user can accept the resubmitted task; normal acceptance still completes it',
  accepted.task.status === 'done', accepted.task.status);
const acceptedNormal = await call('task.accept', { id: t2 });
check('a normal task is still accepted under the unchanged default flow', acceptedNormal.task.status === 'done');

// ---------------------------------------------------------------- A4 concurrent accept vs withdraw: exactly one wins
const made3 = await call('task.create', { title: '验收与撤回并发样本' }, agentA);
const t3 = made3.task.id;
await call('task.claim', { id: t3 }, agentA);
await call('task.submit', { id: t3, result_summary: '并发测试提交' }, agentA);
const race = await Promise.allSettled([
  call('task.accept', { id: t3 }),
  call('task.withdraw_submission', { task_id: t3, reason: '并发撤回' }, agentA),
]);
{
  const fulfilled = race.filter((r) => r.status === 'fulfilled').length;
  const rejected = race.filter((r) => r.status === 'rejected').length;
  const { task } = await rawTask(t3);
  check('concurrent user acceptance and executor withdrawal have exactly one winner and a matching final state',
    fulfilled === 1 && rejected === 1
    && ((task.status === 'done' && race[0].status === 'fulfilled')
      || (task.status === 'in_progress' && race[1].status === 'fulfilled')),
    { fulfilled, rejected, status: task.status, errors: race.map((r) => (r.status === 'rejected' ? r.reason?.code : 'ok')) });
}

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
