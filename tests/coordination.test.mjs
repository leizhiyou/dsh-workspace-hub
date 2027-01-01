import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-coordination-'));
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
  if (condition) {
    passed += 1;
    console.log('PASS', name);
  } else {
    failed += 1;
    console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}
async function expectError(name, fn, code) {
  let error = null;
  try {
    await fn();
  } catch (e) {
    error = e;
  }
  check(name, !!error && (!code || error.code === code), error ? { code: error.code, message: error.message } : 'no error thrown');
}

const W = {
  id: 'ws-coordination-test',
  title: 'coordination test workspace',
  defaultEnvironmentId: 'env-coordination',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const toolDefs = [];
const promptCalls = [];
const followupCalls = [];
const wakeOrder = [];
let failPromptFor = null;
function fakeAgent(id) {
  const agent = {
    id,
    sections: [],
    followup(message) { followupCalls.push({ id, message }); },
    session: { header: { origin: null, isSeeded: false, cwd: tempRoot } },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agentA = fakeAgent('session-coord-a');
const agentB = fakeAgent('session-coord-b');
const agentC = fakeAgent('session-coord-c');
const agentD = fakeAgent('session-coord-d');
const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: {
    get: (id) => (id === W.id ? W : undefined),
    list: () => [W],
    environments: { mainDirectory: () => tempRoot },
    resolveBySession: (id) => sessionWorkspace.get(id) || null,
    archivedSessionIds: [],
    archiveSession: async () => {},
  },
  sessionController: {
    create: async () => ({ sessionId: 'session-coord-unused' }),
    async prompt(request) {
      if (failPromptFor === request.sessionId) throw new Error('simulated wake failure');
      wakeOrder.push('prompt:' + request.sessionId);
      promptCalls.push(request);
      return { accepted: true };
    },
    resolveAgent: async (id) => {
      wakeOrder.push('resolve:' + id);
      return liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no active agent' } };
    },
    rename: async () => {},
  },
  agents: { get: (id) => liveAgents.get(id) || null },
  tools: { register: (definition) => { toolDefs.push(definition); return () => {}; }, restrict: () => {}, guard: () => {} },
  get: (name) => (name === 'worktrees' ? {} : null),
};
const service = new HubService(ctx);
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [W.id]: 'auto' });
const call = (action, payload = {}, agent = null) => service.handleAction(W.id, action, payload, agent ? { agent } : {});
const taskState = async (id) => {
  const state = await store.loadState(W.id);
  return { state, task: state.tasks.find((t) => t.id === id) };
};
const waitOf = (task, id) => (task.collaborationWaits || []).find((wait) => wait.id === id);
const signalOf = (task, key) => (task.collaborationSignals || []).find((signal) => signal.key === key);

const createdReq = await call('requirement.create', { title: '协同进度联调需求', description: '验证进度点、等待与单次唤醒。' });
const reqId = createdReq.requirement.id;
await call('requirement.confirm', { id: reqId });
await call('requirement.start', { id: reqId });
const made = await call('task.create', {
  title: '联调接口与回归',
  description: '任务目标\n1. 由执行者和协作者分别推进契约、实现与回归，通过进度点通知等待方。',
  requirement_id: reqId,
}, agentA);
const taskId = made.task.id;
await call('task.claim', { id: taskId }, agentA);
await call('task.update_node', { id: taskId, node: 'implement', note: '开始实现' }, agentA);
const nodesAfterStart = JSON.stringify((await taskState(taskId)).task.nodes);
await call('task.add_collaborator', { task_id: taskId, session_id: 'session-coord-b', reason: '负责接口调用' }, agentA);
await call('task.add_collaborator', { task_id: taskId, session_id: 'session-coord-c', reason: '负责回归' }, agentA);
await call('task.invite_collaborator', { task_id: taskId, session_id: 'session-coord-d', reason: '尚未回复的观察者' }, agentA);

// ---------------------------------------------------------------- permissions and non-blocking wait
await expectError('an outsider cannot register a wait', () => call('task.wait_for', { task_id: taskId, signals: ['api-ready'] }, agentD), 'task/wait-forbidden');
await expectError('a pending invitee cannot register a wait', () => call('task.wait_for', { task_id: taskId, signals: ['api-ready'] }, agentD), 'task/wait-forbidden');
await expectError('a wait requires at least one signal key', () => call('task.wait_for', { task_id: taskId, signals: [] }, agentB), 'task/wait-signals-required');
const defineFirst = await call('task.define_progress', {
  task_id: taskId,
  progress_key: 'api-ready',
  progress_title: '接口契约已确认',
  progress_description: '接口字段和错误码已写入共享文档，调用方可以开始对接。',
  owner_session_id: 'session-coord-a',
}, agentA);
check('the executor can define a task-scoped progress point owned by itself', defineFirst.created === true && defineFirst.signal.id.startsWith('SG-') && defineFirst.signal.status === 'pending' && defineFirst.signal.ownerSessionId === 'session-coord-a', defineFirst.signal);
await expectError('a collaborator cannot register a wait on behalf of another session', () => call('task.wait_for', { task_id: taskId, signals: ['api-ready'], session_id: 'session-coord-c' }, agentB), 'task/wait-forbidden');
const waitB1 = await call('task.wait_for', {
  task_id: taskId,
  signals: ['api-ready'],
  wait_mode: 'all',
  resume_hint: '拿到契约后补齐调用方适配并运行单元测试，不要重做已完成的契约确认。',
}, agentB);
check('a collaborator can register a non-blocking wait with one pending condition', waitB1.waiting === true && waitB1.wait?.id.startsWith('WT-') && waitB1.wait.status === 'waiting' && waitB1.signals.length === 1 && waitB1.signals[0].status === 'pending', waitB1);
{
  const { task } = await taskState(taskId);
  check('registering a wait does not change task status or create a task node', task.status === 'in_progress' && waitOf(task, waitB1.wait.id)?.status === 'waiting');
  check('registering a wait sends no prompt yet', promptCalls.length === 0, promptCalls);
}
const waitAgain = await call('task.wait_for', { task_id: taskId, signals: ['api-ready'] }, agentB);
check('the same session repeating wait_for returns the existing wait instead of stacking another', waitAgain.already === true && waitAgain.wait.id === waitB1.wait.id, waitAgain);
const briefWithWait = await call('session.turn', { messages: [{ id: 'm-b-brief-wait', text: '我当前在等什么？' }], turn: 1 }, agentB);
const briefText = briefWithWait.brief || '';
check('the waiting session memory brief shows the wait, condition state and resume hint', briefText.includes('本会话登记的协作等待') && briefText.includes(waitB1.wait.id) && briefText.includes('接口契约已确认') && briefText.includes('未到达') && briefText.includes('不要重做已完成的契约确认'), briefText);

// ---------------------------------------------------------------- ownership, single wake, duplicate signal
await call('task.set_delivery', { task_id: taskId, delivery_mode: 'task_delivery', allowed_actions: ['mark_progress'] });
await expectError('a collaborator cannot mark a progress point owned by the executor', () => call('task.signal_progress', { task_id: taskId, progress_key: 'api-ready', progress_note: '越权标记' }, agentB), 'task/progress-forbidden');
const defineUnknownForWait = await call('task.wait_for', {
  task_id: taskId,
  signals: ['b-part', 'c-part'],
  wait_mode: 'all',
  resume_hint: '等 B 与 C 都到位后统一回归。',
}, agentA);
check('a wait can auto-create missing pending signals and record a saved resume hint', defineUnknownForWait.waiting === true && defineUnknownForWait.signals.length === 2 && defineUnknownForWait.signals.every((signal) => signal.status === 'pending') && defineUnknownForWait.wait.resumeHint.includes('统一回归'), defineUnknownForWait);
const signalA = await call('task.signal_progress', {
  task_id: taskId,
  progress_key: 'API-READY',
  progress_note: '契约文档已发布到 docs/api.md，错误码与重试策略已确认。',
}, agentA);
check('marking the owned progress reached satisfies the wait and wakes it exactly once', signalA.signal.status === 'reached' && signalA.wakes.length === 1 && signalA.wakes[0].sessionId === 'session-coord-b' && signalA.wakes[0].ok === true && promptCalls.length === 1 && promptCalls[0].sessionId === 'session-coord-b', { signalA, promptCalls });
check('wake uses sessionController.prompt with queue mode and a text content part', promptCalls[0]?.mode === 'queue' && promptCalls[0]?.content?.[0]?.type === 'text' && typeof promptCalls[0]?.content?.[0]?.text === 'string' && promptCalls[0]?.requestId, promptCalls[0]);
check('wake explicitly resolves or resumes the target session before prompting it', wakeOrder.indexOf('resolve:session-coord-b') >= 0 && wakeOrder.indexOf('resolve:session-coord-b') < wakeOrder.indexOf('prompt:session-coord-b'), wakeOrder);
check('wake message carries the task title, reached progress, note and saved resume hint', promptCalls[0]?.content?.[0]?.text?.includes('接口契约已确认') && promptCalls[0].content[0].text.includes('docs/api.md') && promptCalls[0].content[0].text.includes('不要重做已完成的契约确认') && promptCalls[0].content[0].text.includes('联调接口与回归'), promptCalls[0]?.content?.[0]?.text);
{
  const { task } = await taskState(taskId);
  const wait = waitOf(task, waitB1.wait.id);
  check('the wait transitions waiting -> satisfied -> woken with one attempt and no error', wait.status === 'woken' && wait.wakeAttempts === 1 && wait.wokenAt && !wait.wakeError && wait.satisfiedAt, wait);
  check('the wake does not change task status, nodes, submit state or executor', task.status === 'in_progress' && task.executor.sessionId === 'session-coord-a' && task.submittedAt === null && JSON.stringify(task.nodes) === nodesAfterStart, { status: task.status, nodes: task.nodes });
  check('the wake event is logged for the task', (await taskState(taskId)).state.events.some((event) => event.action === 'collaboration-wake' && event.taskId === taskId && event.sessionId === 'session-coord-b'));
  const waitAgainAfterWake = await call('task.wait_for', { task_id: taskId, signals: ['api-ready'] }, agentB);
  check('waiting for an already-reached signal returns satisfiedImmediately without creating a wait or waking', waitAgainAfterWake.satisfiedImmediately === true && waitAgainAfterWake.wait === null && promptCalls.length === 1, waitAgainAfterWake);
}
const duplicateSignal = await call('task.signal_progress', { task_id: taskId, progress_key: 'api-ready', progress_note: '重复标记' }, agentA);
check('a duplicate progress signal is acknowledged without another wake', duplicateSignal.already === true && duplicateSignal.wakes.length === 0 && promptCalls.length === 1, duplicateSignal);
{
  const { task } = await taskState(taskId);
  check('duplicate signal leaves reached note and wake time from the first signal', signalOf(task, 'api-ready')?.reachedNote.includes('docs/api.md') && waitOf(task, waitB1.wait.id)?.wakeAttempts === 1);
}
const defineBOwned = await call('task.define_progress', { task_id: taskId, progress_key: 'b-part', progress_title: 'B 的调用适配已完成', progress_description: 'B 将调用方改完并跑通单测。', owner_session_id: 'session-coord-b' }, agentA);
check('a pending signal auto-created by wait_for can be completed by define_progress without duplicating it', defineBOwned.created === false && defineBOwned.signal.id && (await taskState(taskId)).task.collaborationSignals.filter((signal) => signal.key === 'b-part').length === 1, defineBOwned.signal);
const defineCOwned = await call('task.define_progress', { task_id: taskId, progress_key: 'c-part', progress_title: 'C 的回归用例已就绪', owner_session_id: 'session-coord-c' }, agentA);
check('the executor can assign a progress point to another collaborator session', defineCOwned.signal.ownerSessionId === 'session-coord-c', defineCOwned.signal);
const signalBPart = await call('task.signal_progress', { task_id: taskId, progress_key: 'b-part', progress_note: '调用方适配完成，单测通过。' }, agentB);
check('an all-mode wait does not wake after only one of two conditions is reached', signalBPart.wakes.length === 0 && promptCalls.length === 1, signalBPart);
{
  const { task } = await taskState(taskId);
  check('the all-mode wait remains waiting while one condition is missing', waitOf(task, defineUnknownForWait.wait.id)?.status === 'waiting');
}
const signalCPart = await call('task.signal_progress', { task_id: taskId, progress_key: 'c-part', progress_note: '回归用例已完成。' }, agentC);
check('the all-mode wait wakes once after the final condition is reached and includes both reached progress notes', signalCPart.wakes.length === 1 && signalCPart.wakes[0].sessionId === 'session-coord-a' && promptCalls.length === 2 && promptCalls[1].sessionId === 'session-coord-a' && promptCalls[1].content[0].text.includes('调用方适配完成') && promptCalls[1].content[0].text.includes('回归用例已完成') && promptCalls[1].content[0].text.includes('统一回归'), { signalCPart, promptCalls });

// ---------------------------------------------------------------- any mode
await call('task.define_progress', { task_id: taskId, progress_key: 'x1', progress_title: 'X1 已就绪', owner_session_id: 'session-coord-b' }, agentA);
await call('task.define_progress', { task_id: taskId, progress_key: 'x2', progress_title: 'X2 已就绪', owner_session_id: 'session-coord-c' }, agentA);
const waitAny = await call('task.wait_for', { task_id: taskId, signals: ['x1', 'x2'], wait_mode: 'any', resume_hint: '任一就绪就继续联调。' }, agentC);
check('an any-mode wait is registered as waiting with mode any', waitAny.wait?.mode === 'any' && waitAny.wait.status === 'waiting', waitAny);
const signalX1 = await call('task.signal_progress', { task_id: taskId, progress_key: 'x1', progress_note: 'X1 完成。' }, agentB);
check('an any-mode wait wakes on the first reached condition', signalX1.wakes.length === 1 && signalX1.wakes[0].sessionId === 'session-coord-c' && promptCalls.length === 3 && promptCalls[2].sessionId === 'session-coord-c', { signalX1, count: promptCalls.length });
const signalX2 = await call('task.signal_progress', { task_id: taskId, progress_key: 'x2', progress_note: 'X2 完成。' }, agentC);
check('a later condition for an already-woken any-mode wait does not wake again', signalX2.already === false && signalX2.wakes.length === 0 && promptCalls.length === 3, signalX2);

// ---------------------------------------------------------------- unconfirmed prompt and manual receipt recovery
const defineBReady = await call('task.define_progress', { task_id: taskId, progress_key: 'b-ready', progress_title: 'B 的实现已可联调', owner_session_id: 'session-coord-b' }, agentA);
check('a new progress point starts pending', defineBReady.signal.status === 'pending' && defineBReady.created === true, defineBReady.signal);
const waitC = await call('task.wait_for', { task_id: taskId, signals: ['b-ready'], resume_hint: 'B 的实现就绪后补齐回归数据并执行测试。' }, agentC);
failPromptFor = 'session-coord-c';
const signalBFail = await call('task.signal_progress', { task_id: taskId, progress_key: 'b-ready', progress_note: '实现已推送。' }, agentB);
check('when prompt throws the progress still reaches and returns an unconfirmed wake rather than throwing', signalBFail.signal.status === 'reached' && signalBFail.wakes.length === 1 && signalBFail.wakes[0].status === 'unknown' && signalBFail.wakes[0].ok === false, signalBFail);
{
  const { task, state } = await taskState(taskId);
  const wait = waitOf(task, waitC.wait.id);
  check('an unconfirmed wake keeps the wait satisfied with wakeError and attempt count 1', wait.status === 'satisfied' && wait.wakeOutcome === 'unknown' && wait.wakeAttempts === 1 && wait.wakeError.includes('simulated wake failure'), wait);
  check('an unconfirmed wake is logged separately from definite failure', state.events.some((event) => event.action === 'collaboration-wake-unknown' && event.taskId === taskId && event.sessionId === 'session-coord-c'));
  check('a failed prompt does not fall back to followup for the waiting session automatically', followupCalls.filter((entry) => entry.id === 'session-coord-c').length === 0, followupCalls);
  const failedWaitBrief = await call('session.turn', { messages: [{ id: 'm-c-brief-failed-wait', text: '我的等待为什么还没唤醒？' }], turn: 1 }, agentC);
  check('the unconfirmed wait remains visible in the waiting session brief', failedWaitBrief.brief.includes('条件已满足，唤醒接收待确认') && failedWaitBrief.brief.includes('simulated wake failure'), failedWaitBrief.brief);
  const repeatSignal = await call('task.signal_progress', { task_id: taskId, progress_key: 'b-ready' }, agentB);
  check('repeating the signal does not auto-retry a failed wake', repeatSignal.already === true && (await taskState(taskId)).task.collaborationWaits.find((item) => item.id === waitC.wait.id).wakeAttempts === 1 && promptCalls.length === 3, repeatSignal);
  await expectError('an outsider cannot retry a wake', () => call('task.retry_wake', { task_id: taskId, wait_id: waitC.wait.id }, agentD), 'task/wait-forbidden');
  failPromptFor = null;
  await expectError('a collaborator who is neither waiter nor executor cannot retry another session wait', () => call('task.retry_wake', { task_id: taskId, wait_id: waitC.wait.id }, agentB), 'task/wait-forbidden');
  const retried = await call('task.retry_wake', { task_id: taskId, wait_id: waitC.wait.id });
  check('retry_wake uses the original request ID and marks the wait woken on acceptance', retried.woken === true && retried.wait.status === 'woken' && retried.wait.wakeAttempts === 2 && promptCalls.length === 4 && promptCalls[3].sessionId === 'session-coord-c' && promptCalls[3].requestId === wait.wakeRequestId, { retried, count: promptCalls.length });
  const retriedAgain = await call('task.retry_wake', { task_id: taskId, wait_id: waitC.wait.id });
  check('retry_wake on an already woken wait is idempotent and sends nothing', retriedAgain.already === true && promptCalls.length === 4, retriedAgain);
}

// ---------------------------------------------------------------- cancel wait and permissions
const signalAfterCancel = await call('task.define_progress', { task_id: taskId, progress_key: 'never-arrives', progress_title: '迟到进度', owner_session_id: 'session-coord-a' }, agentA);
const waitCancel = await call('task.wait_for', { task_id: taskId, signals: ['never-arrives'], resume_hint: '等待一个不会到达的进度。' }, agentC);
await expectError('a collaborator cannot cancel another session wait', () => call('task.cancel_wait', { task_id: taskId, wait_id: waitCancel.wait.id, reason: '越权取消' }, agentB), 'task/wait-forbidden');
const cancelledByUser = await call('task.cancel_wait', { task_id: taskId, wait_id: waitCancel.wait.id, reason: '人工解除卡住的等待' });
check('the user can cancel a waiting wait and record the reason', cancelledByUser.wait.status === 'cancelled' && cancelledByUser.wait.cancelReason.includes('人工解除') && cancelledByUser.wait.cancelledAt, cancelledByUser.wait);
const cancelAgain = await call('task.cancel_wait', { task_id: taskId, wait_id: waitCancel.wait.id }, agentC);
check('cancelling an already cancelled wait is idempotent', cancelAgain.already === true);
const reachedAfterCancel = await call('task.signal_progress', { task_id: taskId, progress_key: 'never-arrives', progress_note: '取消后才到达' }, agentA);
check('a cancelled wait never wakes even if the progress later arrives', reachedAfterCancel.wakes.length === 0 && promptCalls.length === 4 && signalAfterCancel.signal.id && waitOf((await taskState(taskId)).task, waitCancel.wait.id)?.status === 'cancelled', { reachedAfterCancel, count: promptCalls.length });
await expectError('a woken wait cannot be cancelled', () => call('task.cancel_wait', { task_id: taskId, wait_id: waitB1.wait.id }, agentB), 'task/wait-already-woken');
await expectError('retry_wake rejects a still-waiting wait', () => call('task.retry_wake', { task_id: taskId, wait_id: waitCancel.wait.id }, agentA), 'task/wait-not-satisfied');

// ---------------------------------------------------------------- fallback when prompt is unavailable
await call('task.define_progress', { task_id: taskId, progress_key: 'fallback-ready', progress_title: '无 prompt 时的回退进度', owner_session_id: 'session-coord-a' }, agentA);
const waitFallback = await call('task.wait_for', { task_id: taskId, signals: ['fallback-ready'], resume_hint: '通过 followup 回退继续。' }, agentB);
const originalPrompt = ctx.sessionController.prompt;
ctx.sessionController.prompt = undefined;
try {
  const followupsBefore = followupCalls.filter((entry) => entry.id === 'session-coord-b').length;
  const signalFallback = await call('task.signal_progress', { task_id: taskId, progress_key: 'fallback-ready', progress_note: '回退路径就绪。' }, agentA);
  const fallbackWait = waitOf((await taskState(taskId)).task, waitFallback.wait.id);
  check('compatibility followup can be called once but its empty return is never an accepted receipt', signalFallback.wakes.length === 1 && signalFallback.wakes[0].ok === false && signalFallback.wakes[0].status === 'unknown' && fallbackWait.status === 'satisfied' && fallbackWait.wakeVia === 'agent.followup' && followupCalls.filter((entry) => entry.id === 'session-coord-b').length === followupsBefore + 1, { signalFallback, fallbackWait });
} finally {
  ctx.sessionController.prompt = originalPrompt;
}

// ---------------------------------------------------------------- waiting session retry/cancel permissions
await call('task.define_progress', {
  task_id: taskId,
  progress_key: 'waiter-retry-origin',
  progress_title: '等待者本人重试的进度',
  progress_description: '条件由协作者标记到达，唤醒投递失败后由等待者本人重试。',
  owner_session_id: 'session-coord-b',
}, agentA);
const waitSelfRetry = await call('task.wait_for', {
  task_id: taskId,
  signals: ['waiter-retry-origin'],
  resume_hint: '等待者本人重试后继续回归。',
}, agentC);
failPromptFor = 'session-coord-c';
await call('task.signal_progress', { task_id: taskId, progress_key: 'waiter-retry-origin', progress_note: '条件已到达。' }, agentB);
{
  const failed = waitOf((await taskState(taskId)).task, waitSelfRetry.wait.id);
  check('waiting session sees its unconfirmed wake as satisfied with one attempt',
    failed.status === 'satisfied' && failed.wakeOutcome === 'unknown' && failed.wakeAttempts === 1 && failed.wakeError.includes('simulated wake failure'), failed);
  failPromptFor = null;
  await expectError('an unrelated collaborator cannot retry the waiting session wait',
    () => call('task.retry_wake', { task_id: taskId, wait_id: waitSelfRetry.wait.id }, agentB), 'task/wait-forbidden');
  const retriedByWaiter = await call('task.retry_wake', { task_id: taskId, wait_id: waitSelfRetry.wait.id }, agentC);
  check('the waiting session itself can retry a failed wake and succeed once',
    retriedByWaiter.woken === true && retriedByWaiter.wait.status === 'woken' && retriedByWaiter.wait.wakeAttempts === 2 && !retriedByWaiter.wait.wakeError,
    retriedByWaiter.wait);
}
await call('task.define_progress', { task_id: taskId, progress_key: 'waiter-cancel-origin' }, agentA);
const waitSelfCancel = await call('task.wait_for', {
  task_id: taskId,
  signals: ['waiter-cancel-origin'],
  resume_hint: '等待者本人取消测试。',
}, agentC);
await expectError('an unrelated collaborator cannot cancel the waiting session wait',
  () => call('task.cancel_wait', { task_id: taskId, wait_id: waitSelfCancel.wait.id, reason: '越权取消' }, agentB), 'task/wait-forbidden');
const cancelledByWaiter = await call('task.cancel_wait', { task_id: taskId, wait_id: waitSelfCancel.wait.id, reason: '等待者本人取消' }, agentC);
check('the waiting session itself can cancel its own waiting wait',
  cancelledByWaiter.wait.status === 'cancelled' && cancelledByWaiter.wait.cancelReason === '等待者本人取消', cancelledByWaiter.wait);
await expectError('a cancelled wait cannot be retried by the waiting session',
  () => call('task.retry_wake', { task_id: taskId, wait_id: waitSelfCancel.wait.id }, agentC), 'task/wait-not-satisfied');

// ---------------------------------------------------------------- user marking, task state boundary, tool exposure
const defineUser = await call('task.define_progress', { task_id: taskId, progress_key: 'user-note', progress_title: '用户确认文案', owner_session_id: 'session-coord-c' }, agentA);
check('a user can mark any task progress reached without being a session', defineUser.signal.status === 'pending' && (await call('task.signal_progress', { task_id: taskId, progress_key: 'user-note', progress_note: '用户已确认' })).signal.reachedBy === 'user', defineUser.signal);
await call('task.submit', { id: taskId, result_summary: '联调完成，准备验收。', result_changes: '无代码变更（测试任务）', result_tests: '协调测试内提交' }, agentA);
await expectError('a task in review rejects new progress definitions', () => call('task.define_progress', { task_id: taskId, progress_key: 'late', progress_title: '太晚的进度' }, agentA), 'task/progress-not-active');
await expectError('a task in review rejects new waits', () => call('task.wait_for', { task_id: taskId, signals: ['late'] }, agentB), 'task/progress-not-active');

registerTools({ tools: ctx.tools, systemPrompt: { section: () => () => {} } }, service);
const hubTask = toolDefs.find((definition) => definition.name === 'hub_task');
check('hub_task exposes the five coordination actions with fields and guide', Boolean(hubTask)
  && ['define_progress', 'signal_progress', 'wait_for', 'cancel_wait', 'retry_wake'].every((action) => hubTask.description.includes(action))
  && ['progress_key', 'progress_title', 'progress_note', 'signals', 'wait_mode', 'resume_hint', 'wait_id', 'owner_session_id'].every((field) => Boolean(hubTask.parameters.properties[field]))
  && hubTask.description.toLowerCase().includes('no automatic timeout or deadlock detection') && hubTask.description.includes('end your turn'), hubTask?.parameters?.properties ? Object.keys(hubTask.parameters.properties) : null);
const promptSource = fs.readFileSync(path.join(process.cwd(), 'host', 'index.js'), 'utf8');
check('system prompt explains non-polling waits, committed coalesced wakes, safe retry and manual deadlock handling', promptSource.includes('协同进度点与等待唤醒') && promptSource.includes('结束本轮保持空闲') && promptSource.includes('待投递记录先落库') && promptSource.includes('每个仍有资格的会话合并发送一条队列消息') && promptSource.includes('仅以原请求标识安全恢复') && promptSource.includes('没有自动超时或死锁处理'));

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exitCode = failed > 0 ? 1 : 0;
