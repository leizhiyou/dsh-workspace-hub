import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-t45-'));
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
  id: 'ws-t45-test',
  title: 'T-45 test workspace',
  defaultEnvironmentId: 'env-t45',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const toolDefs = [];
const promptCalls = [];
function fakeAgent(id) {
  const agent = {
    id,
    sections: [],
    followup() {},
    session: { header: { origin: null, isSeeded: false, cwd: tempRoot } },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agentA = fakeAgent('session-t45-a');
const agentB = fakeAgent('session-t45-b');
const agentD = fakeAgent('session-t45-d');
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
    create: async () => ({ sessionId: 'session-t45-unused' }),
    async prompt(request) {
      promptCalls.push(request);
      return { accepted: true };
    },
    resolveAgent: async (id) => (liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no active agent' } }),
    rename: async () => {},
  },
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
const hoursAgo = (n) => new Date(Date.now() - n * 3600 * 1000).toISOString();

const hubTask = toolDefs.find((d) => d.name === 'hub_task');
check('hub_task exposes next-step fields and guidance', !!hubTask
  && !!hubTask.parameters.properties.next_step
  && !!hubTask.parameters.properties.next_owner
  && !!hubTask.parameters.properties.waiting_for
  && /set_next_step/.test(hubTask.description), hubTask && Object.keys(hubTask.parameters.properties));

// ---------------------------------------------------------------- claim → missing step is possibly stalled
const made = await call('task.create', {
  title: '推进状态与停滞提示验证',
  description: '验证下一步、负责人、等待对象、最近推进时间与可能停滞提示。',
}, agentA);
const t1 = made.task.id;
const claimed = await call('task.claim', { id: t1 }, agentA);
check('claiming a task starts a recent-progress clock and flags a missing next step as possibly stalled',
  claimed.task.status === 'in_progress'
  && claimed.task.progress.state === 'possibly_stalled'
  && claimed.task.progress.stateLabel === '可能停滞'
  && claimed.task.progress.stalled === true
  && claimed.task.progress.stalledReasons.some((r) => r.code === 'missing_next_step')
  && !!claimed.task.progress.lastProgressAt,
  claimed.task.progress);
{
  const full = await service.getFullState(W.id);
  const fullTask = full.state.tasks.find((t) => t.id === t1);
  check('the full UI state includes derived progress and nextStep for task list, board and detail rendering',
    fullTask && fullTask.progress && fullTask.progress.state === 'possibly_stalled'
    && fullTask.progress.stateLabel === '可能停滞' && fullTask.nextStep === null,
    fullTask && { progress: fullTask.progress, nextStep: fullTask.nextStep });
}

// ---------------------------------------------------------------- explicit next step + permissions + persistence
const setStep = await call('task.set_next_step', {
  id: t1,
  next_step: '补齐错误分支的自动化测试并提交结果',
  next_owner: '会话 A',
  waiting_for: 'none',
}, agentA);
check('executor can record the next step, owner and no waiting object; the task is on track',
  setStep.task.progress.state === 'in_progress' && setStep.task.progress.stateLabel === '进行中'
  && setStep.task.progress.stalled === false
  && setStep.task.progress.nextStep.text === '补齐错误分支的自动化测试并提交结果'
  && setStep.task.progress.nextStep.owner === '会话 A'
  && setStep.task.progress.nextStep.waitingFor === ''
  && setStep.task.progress.nextStep.source === 'explicit',
  setStep.task.progress);
{
  const { state, task } = await rawTask(t1);
  const event = state.events.filter((e) => e.taskId === t1 && e.action === 'next-step').slice(-1)[0];
  check('next step is persisted on the task and audited as a task event without changing status or executor',
    task.nextStep?.text === '补齐错误分支的自动化测试并提交结果' && task.nextStep?.owner === '会话 A'
    && task.status === 'in_progress' && task.executor?.sessionId === agentA.id
    && !!event && event.level === 'key',
    { nextStep: task.nextStep, event });
}
await call('task.add_collaborator', { task_id: t1, session_id: agentB.id }, agentA);
await expectError('a collaborator cannot update the next step', () => call('task.set_next_step', { id: t1, next_step: '协作者越权' }, agentB), 'task/not-executor');
await expectError('an unrelated session is not allowed to update the next step', () => call('task.set_next_step', { id: t1, next_step: '外人越权' }, agentD), 'task/not-executor');
await expectError('set_next_step rejects an empty payload', () => call('task.set_next_step', { id: t1 }, agentA), 'task/progress-empty');
await expectError('set_next_step rejects an unknown waiting object', () => call('task.set_next_step', { id: t1, waiting_for: 'somebody' }, agentA), 'task/progress-invalid');

// ---------------------------------------------------------------- waiting object: user / collaborator / external
const waitUser = await call('task.set_next_step', {
  id: t1,
  next_step: '确认是否采用新的收件箱布局',
  next_owner: '产品负责人',
  waiting_for: 'user',
}, agentA);
check('waiting_for=user shows 等待用户 and remains non-blocking',
  waitUser.task.progress.state === 'waiting_user' && waitUser.task.progress.stateLabel === '等待用户'
  && waitUser.task.progress.waiting?.kind === 'user' && waitUser.task.progress.stalled === false,
  waitUser.task.progress);
await call('task.define_progress', {
  task_id: t1,
  progress_key: 'review-a-ready',
  progress_title: '协同复核意见已回传',
  owner_session_id: agentB.id,
}, agentA);
const waitCollab = await call('task.wait_for', {
  task_id: t1,
  signals: ['review-a-ready'],
  resume_hint: '读取复核意见后处理阻断',
}, agentB);
{
  const view = await viewTask(t1);
  const p = view.progress;
  check('an active collaboration wait shows 等待协同复核 with the waiting session and condition title',
    p.state === 'waiting_collaborator' && p.stateLabel === '等待协同复核'
    && p.waiting?.kind === 'collaborator'
    && p.waiting.detail.includes('协同复核意见已回传')
    && p.stalled === false,
    p);
}
const cancelled = await call('task.cancel_wait', { task_id: t1, wait_id: waitCollab.wait.id, reason: '改为等待用户确认' }, agentB);
check('cancelling the wait falls back to the stored waiting user without rewriting the explicit next step',
  cancelled.task.progress.state === 'waiting_user'
  && cancelled.task.progress.nextStep.text === '确认是否采用新的收件箱布局'
  && cancelled.task.progress.waiting?.kind === 'user',
  cancelled.task.progress);
const waitExternal = await call('task.set_next_step', { id: t1, next_step: '等待外部环境恢复后复测', next_owner: '外部值班人员', waiting_for: 'external' }, agentA);
check('waiting_for=external shows 等待外部',
  waitExternal.task.progress.state === 'waiting_external' && waitExternal.task.progress.stateLabel === '等待外部'
  && waitExternal.task.progress.waiting?.kind === 'external',
  waitExternal.task.progress);
const clearStep = await call('task.set_next_step', { id: t1, next_step: '', next_owner: '', waiting_for: 'none' }, agentA);
check('empty next_step with waiting_for=none clears the stored next step',
  clearStep.nextStep === null && clearStep.task.nextStep === null && clearStep.task.progress.nextStep === null,
  clearStep);

// ---------------------------------------------------------------- stale next step → possibly stalled; refresh clears
await call('task.remove_collaborator', { task_id: t1, session_id: agentB.id }, agentA);
await call('task.set_next_step', { id: t1, next_step: '继续补充测试并准备提交', next_owner: '会话 A', waiting_for: 'none' }, agentA);
{
  const { state, task } = await rawTask(t1);
  task.lastProgressAt = hoursAgo(5);
  await store.saveState(state);
}
const staleView = await viewTask(t1);
check('an in-progress task with no wait/collaborator and five hours without progress shows 可能停滞',
  staleView.status === 'in_progress'
  && staleView.progress.state === 'possibly_stalled'
  && staleView.progress.stalled === true
  && staleView.progress.stalledReasons.some((r) => r.code === 'no_recent_progress')
  && staleView.progress.stalledReasons.every((r) => r.code !== 'missing_next_step')
  && staleView.progress.nextStep.text === '继续补充测试并准备提交',
  staleView.progress);
{
  const { task } = await rawTask(t1);
  check('the stall hint is display-only: status, executor and stored next step are untouched and no wake was sent',
    task.status === 'in_progress' && task.executor?.sessionId === agentA.id
    && task.nextStep?.text === '继续补充测试并准备提交' && promptCalls.length === 0,
    { task: { status: task.status, executor: task.executor, nextStep: task.nextStep }, promptCalls });
}
const refreshed = await call('task.set_next_step', { id: t1, next_step: '继续补充测试并准备提交', next_owner: '会话 A', waiting_for: 'none' }, agentA);
check('recording progress again clears the stale hint and refreshes lastProgressAt',
  refreshed.task.progress.state === 'in_progress' && refreshed.task.progress.stalled === false
  && refreshed.task.progress.stalledReasons.length === 0,
  refreshed.task.progress);

// ---------------------------------------------------------------- block / unblock / submit auto next steps
const blocked = await call('task.block', { id: t1, reason: '等待外部依赖恢复' }, agentA);
check('block automatically exposes the unblock next step and blocked state',
  blocked.task.status === 'blocked' && blocked.task.progress.state === 'blocked'
  && blocked.task.progress.stalled === false
  && blocked.task.progress.nextStep.source === 'block'
  && blocked.task.progress.nextStep.text.includes('等待外部依赖恢复')
  && blocked.task.progress.waiting?.kind === 'blocked',
  blocked.task.progress);
const unblocked = await call('task.unblock', { id: t1 });
check('unblocking returns to in_progress and the stored explicit next step is shown again',
  unblocked.task.status === 'in_progress'
  && unblocked.task.progress.state === 'in_progress'
  && unblocked.task.progress.nextStep.source === 'explicit'
  && unblocked.task.progress.nextStep.text === '继续补充测试并准备提交',
  unblocked.task.progress);
const submitted = await call('task.submit', {
  id: t1,
  result_summary: '完成验证并补充回归',
  result_tests: '自动化测试通过',
}, agentA);
check('submit automatically shows 等待用户验收 and clears the stored in-progress next step',
  submitted.task.status === 'review'
  && submitted.task.progress.state === 'waiting_user'
  && submitted.task.progress.stateLabel === '等待用户验收'
  && submitted.task.progress.nextStep.source === 'submit'
  && submitted.task.progress.nextStep.owner === '用户'
  && submitted.task.progress.stalled === false,
  submitted.task.progress);
{
  const { task } = await rawTask(t1);
  check('submitted task no longer carries a stale explicit nextStep field', task.nextStep === null, task.nextStep);
}

// ---------------------------------------------------------------- legacy and user updates
const made2 = await call('task.create', { title: '旧任务兼容与用户更新' }, agentA);
const t2 = made2.task.id;
await call('task.claim', { id: t2 }, agentA);
{
  const { state, task } = await rawTask(t2);
  delete task.nextStep;
  delete task.lastProgressAt;
  delete task.startedAt;
  task.status = 'in_progress';
  task.updatedAt = hoursAgo(6);
  await store.saveState(state);
}
const legacyView = await viewTask(t2);
check('legacy tasks without progress fields fall back to updatedAt and report both missing step and stale progress',
  legacyView.progress.lastProgressAt === legacyView.updatedAt
  && legacyView.progress.state === 'possibly_stalled'
  && legacyView.progress.stalledReasons.some((r) => r.code === 'missing_next_step')
  && legacyView.progress.stalledReasons.some((r) => r.code === 'no_recent_progress'),
  legacyView.progress);
const userStep = await call('task.set_next_step', { id: t2, next_step: '由用户安排下一步复测', next_owner: '你', waiting_for: 'none' });
check('the user can record a next step without being the executor',
  userStep.task.progress.state === 'in_progress' && userStep.task.progress.nextStep.owner === '你',
  userStep.task.progress);
await expectError('set_next_step is rejected after a task is archived', async () => {
  await call('task.cancel', { id: t2, confirm: true, reason: '测试归档拒绝' });
  await call('task.archive', { id: t2 });
  await call('task.set_next_step', { id: t2, next_step: '不应写入' }, agentA);
}, 'task/archived');

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
