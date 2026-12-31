import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-t46-'));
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

const ws = {
  id: 'ws-t46-test',
  title: 'T-46 evidence test workspace',
  defaultEnvironmentId: 'env-test',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: {
    get: (id) => (id === ws.id ? ws : undefined),
    list: () => [ws],
    environments: { mainDirectory: () => tempRoot },
    resolveBySession: () => null,
    archivedSessionIds: [],
    archiveSession: async () => {},
  },
  sessionController: {
    create: async () => ({ sessionId: 'session-test' }),
    resolveAgent: async () => ({ error: { message: 'no agent in test' } }),
    rename: async () => {},
  },
  agents: { get: () => null },
  get: () => null,
};
const service = new HubService(ctx);
store.setWorkspaceModes({ [ws.id]: 'manual' });
await store.saveSettings({ autoCleanup: false });
const call = (action, payload = {}, agent = null) => service.handleAction(ws.id, action, payload, agent ? { agent } : {});
const agentA = { id: 'session-t46-a' };
const agentB = { id: 'session-t46-b' };

const created = await call('task.create', {
  title: '验证证据归属与人工步骤分离',
  acceptance_steps: [
    { action: '打开详情核对人工步骤与证据分区', expect: '人工步骤可勾选，证据区只读且不进入人工步骤计数' },
    { action: '查看历史与补录', expect: '当前提交、历史记录与提交后补录分开展示' },
  ],
});
const id = created.task.id;
await call('task.claim', { id }, agentA);

const first = await call('task.submit', {
  id,
  result_summary: '第一版结果摘要',
  result_key_points: '1. 第一版要点一\n2. 第一版要点二',
  result_changes: '修改 client.js 与 host 文件',
  result_tests: 'node tests/a.test.mjs 3/3 通过（模拟/组件替身）',
  result_risks: '未实机验证',
  result_next: '继续补充实机记录',
}, agentA);
const firstResult = first.task.result;
check('submit stores key points as submitted', firstResult.keyPoints === '1. 第一版要点一\n2. 第一版要点二', firstResult.keyPoints);
check('submit binds tests evidence to current submission', firstResult.tests.includes('3/3 通过') && firstResult.submissionVersion === 1, firstResult);
check('first submission has empty late evidence and history', Array.isArray(firstResult.lateEvidence) && firstResult.lateEvidence.length === 0 && Array.isArray(first.task.evidenceHistory) && first.task.evidenceHistory.length === 0);
check('submit returns review and existing acceptance steps remain manual/separate', first.task.status === 'review' && first.task.acceptanceSteps.length === 2 && first.task.acceptanceSteps.every((s) => s.done === false));

const submittedAt = firstResult.submittedAt;
const lateUser = await call('task.add_evidence', { id, content: '提交后补录：模拟环境复测 4/4；尚未实机。' });
check('user can append post-submission evidence', lateUser.task.result.lateEvidence.length === 1 && lateUser.task.result.lateEvidence[0].addedByRole === 'user', lateUser.task.result.lateEvidence);
check('late evidence does not rewrite bound tests or submit time', lateUser.task.result.tests === firstResult.tests && lateUser.task.result.submittedAt === submittedAt && lateUser.task.result.submissionVersion === 1);
check('late evidence does not enter acceptance step count', lateUser.task.acceptanceSteps.length === 2 && lateUser.task.acceptanceSteps.every((s) => s.done === false));

await expectError('non-executor cannot append post-submission evidence', () => call('task.add_evidence', { id, content: '越权补录' }, agentB), 'task/not-executor');
const lateExec = await call('task.add_evidence', { id, content: '执行者补录：人工环境复测通过。' }, agentA);
check('executor can append post-submission evidence', lateExec.task.result.lateEvidence.length === 2 && lateExec.task.result.lateEvidence[1].addedByRole === 'executor', lateExec.task.result.lateEvidence);

const returned = await call('task.return', { id, reason: '需要修订' });
check('return keeps result and late evidence, status back to in progress', returned.task.status === 'in_progress' && returned.task.result.lateEvidence.length === 2, returned.task.result);

const second = await call('task.submit', {
  id,
  result_summary: '第二版结果摘要',
  result_key_points: '第二版要点',
  result_tests: 'node tests/a.test.mjs 5/5 通过（实机环境）',
}, agentA);
const secondResult = second.task.result;
check('second submission gets next submission version', secondResult.submissionVersion === 2, secondResult.submissionVersion);
check('second submission starts with empty late evidence', Array.isArray(secondResult.lateEvidence) && secondResult.lateEvidence.length === 0);
check('previous submission is exposed in evidenceHistory with its evidence', Array.isArray(second.task.evidenceHistory) && second.task.evidenceHistory.length === 1
  && second.task.evidenceHistory[0].submissionVersion === 1
  && second.task.evidenceHistory[0].tests.includes('3/3 通过')
  && second.task.evidenceHistory[0].lateEvidence.length === 2, second.task.evidenceHistory);
check('current submission evidence stays separate from previous evidence', secondResult.tests.includes('5/5 通过') && !secondResult.tests.includes('3/3 通过'));
check('acceptance steps are not replaced by automation evidence', second.task.acceptanceSteps.length === 2 && second.task.acceptanceSteps.every((s) => s.done === false));

const task2 = await call('task.create', { title: '未提交任务不能补录' });
await call('task.claim', { id: task2.task.id }, agentA);
await expectError('add_evidence requires an existing submission', () => call('task.add_evidence', { id: task2.task.id, content: '未提交' }, agentA), 'task/result-required');

const accepted = await call('task.accept', { id });
check('accept still completes with manual steps unchecked and no fake evidence count', accepted.task.status === 'done');
const archived = await call('task.archive', { id });
check('archive keeps result and late evidence', archived.task.archivedAt && archived.task.result.tests.includes('5/5 通过'));
await expectError('archived task rejects post-submission evidence', () => call('task.add_evidence', { id, content: '归档后补录' }, agentA), 'task/archived');

const persisted = await store.loadState(ws.id);
const pTask = persisted.tasks.find((t) => t.id === id);
check('SQLite persists evidence history and submission versions', pTask.result.submissionVersion === 2 && pTask.submissions[0].submissionVersion === 1 && pTask.submissions[0].lateEvidence.length === 2, pTask.submissions.map((s) => s.submissionVersion));

const registered = [];
registerTools({ tools: { register: (def) => { registered.push(def); return () => {}; } } }, service);
const taskTool = registered.find((t) => t.name === 'hub_task');
const taskProps = (taskTool && taskTool.parameters && taskTool.parameters.properties) || {};
check('hub_task exposes add_evidence action and result_key_points property', /add_evidence/.test(taskTool.description) && taskProps.result_key_points && taskProps.result_key_points.type === 'string');
check('hub_task describes evidence binding and add_evidence', /result_tests is bound to the submission/.test(taskTool.description) && /add_evidence/.test(taskTool.description));

console.log(JSON.stringify({ passed, failed, tempRoot }));
if (failed > 0) process.exit(1);
