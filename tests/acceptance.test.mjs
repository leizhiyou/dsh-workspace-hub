import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-acceptance-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');
const { registerTools } = await import('../host/tools.js');
installSharedActions(HubService);
installRequirementActions(HubService);
installTaskActions(HubService);
installMemoryActions(HubService);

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
  id: 'ws-acceptance-test',
  title: 'acceptance test workspace',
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
  get: (name) => (name === 'worktrees' ? {} : null),
};
const service = new HubService(ctx);
store.setWorkspaceModes({ [ws.id]: 'manual' });
const call = (action, payload) => service.handleAction(ws.id, action, payload, {});
await store.saveSettings({ autoCleanup: false });

// ---------- requirement + task creation ----------
const reqRes = await call('requirement.create', {
  title: '验收步骤测试需求',
  description: '用于验证验收指引数据与状态规则',
  acceptance: '验收步骤可创建、勾选、锁定、退回清空并持久化',
  acceptance_guide: '初始整体说明',
});
const reqId = reqRes.requirement.id;
check('requirement has acceptanceGuide', reqRes.requirement.acceptanceGuide === '初始整体说明', reqRes.requirement.acceptanceGuide);
check('new requirement has empty acceptanceOrder', Array.isArray(reqRes.requirement.acceptanceOrder) && reqRes.requirement.acceptanceOrder.length === 0);
await call('requirement.confirm', { id: reqId });
await call('requirement.start', { id: reqId });

const tA = await call('task.create', {
  title: '任务 A：带验收步骤',
  requirement_id: reqId,
  acceptance_steps: [
    { action: '打开设置页', expect: '显示 SQLite 与 schema 版本', note: '仅测试数据' },
    { action: '点击导出', expect: '出现新的 JSON 文件' },
  ],
  acceptance_note: '任务级注意事项',
});
const taskA = tA.task;
check('task.create initializes acceptance steps', taskA.acceptanceSteps.length === 2, taskA.acceptanceSteps);
check('task.create assigns stable step ids', taskA.acceptanceSteps[0].id === 's1' && taskA.acceptanceSteps[1].id === 's2');
check('task.create keeps step action/expect/note', taskA.acceptanceSteps[0].action === '打开设置页' && taskA.acceptanceSteps[0].expect === '显示 SQLite 与 schema 版本' && taskA.acceptanceSteps[0].note === '仅测试数据');
check('task.create starts steps unchecked', taskA.acceptanceSteps.every((s) => s.done === false && s.doneAt === null && s.doneBy === null));
check('task.create stores acceptanceNote', taskA.acceptanceNote === '任务级注意事项', taskA.acceptanceNote);

const tB = await call('task.create', { title: '任务 B：无验收步骤', requirement_id: reqId });
const tC = await call('task.create', { title: '任务 C：用于排序', requirement_id: reqId });
check('task.create defaults acceptance steps to empty', Array.isArray(tB.task.acceptanceSteps) && tB.task.acceptanceSteps.length === 0);
check('task.create defaults acceptanceNote to empty', tB.task.acceptanceNote === '');

// ---------- unclaimed editing ----------
const editedA = await call('task.update', {
  id: taskA.id,
  acceptance_steps: [
    { action: '打开设置页并核对持久化信息', expect: '显示 SQLite、hub.sqlite 与 schema v2', note: '已更新' },
    { action: '点击导出并展开文件', expect: '新增 workspace JSON，含 tasks/requirements/events' },
    { action: '检查迁移痕迹', expect: 'workspaces 为空且存在 legacy-json 备份' },
  ],
  acceptance_note: '更新后的任务级注意事项',
});
check('task.update edits acceptance steps while unclaimed', editedA.task.acceptanceSteps.length === 3 && editedA.task.acceptanceSteps[0].action === '打开设置页并核对持久化信息', editedA.task.acceptanceSteps);
check('task.update replaces stable ids/order', editedA.task.acceptanceSteps.map((s) => s.id).join(',') === 's1,s2,s3');
check('task.update edits acceptanceNote', editedA.task.acceptanceNote === '更新后的任务级注意事项');
await expectError('task.update rejects malformed acceptance steps', () => call('task.update', { id: taskA.id, acceptance_steps: [{ action: '只有操作' }] }), 'task/acceptance-invalid');
await expectError('task.update rejects non-array acceptance steps', () => call('task.update', { id: taskA.id, acceptance_steps: 'not-json' }), 'task/acceptance-invalid');
await expectError('task.update rejects too many acceptance steps', () => call('task.update', { id: taskA.id, acceptance_steps: Array.from({ length: 51 }, (_, i) => ({ action: 'a' + i, expect: 'e' + i })) }), 'task/acceptance-invalid');

// ---------- setAcceptance in unclaimed state ----------
const setB = await call('task.set_acceptance', {
  id: tB.task.id,
  acceptance_steps: [{ action: '把整张表填完', expect: '每一行都有操作、预期与备注' }],
  acceptance_note: '通过专用动作保存',
});
check('set_acceptance works before submission', setB.task.acceptanceSteps.length === 1 && setB.task.acceptanceSteps[0].action === '把整张表填完', setB.task.acceptanceSteps);
check('set_acceptance stores note', setB.task.acceptanceNote === '通过专用动作保存');
const clearedB = await call('task.set_acceptance', { id: tB.task.id, acceptance_steps: [], acceptance_note: '' });
check('set_acceptance can clear steps and note', clearedB.task.acceptanceSteps.length === 0 && clearedB.task.acceptanceNote === '');
await expectError('set_acceptance requires fields', () => call('task.set_acceptance', { id: tB.task.id }), 'task/acceptance-empty');

// restore steps for B
await call('task.set_acceptance', {
  id: tB.task.id,
  acceptance_steps: [{ action: 'B 操作', expect: 'B 预期' }],
  acceptance_note: 'B 备注',
});

// ---------- requirement guide and order ----------
const orderUpdate = await call('requirement.update', {
  id: reqId,
  acceptance_guide: '按 B → A → C 顺序验收；演示完成后清理演示数据。',
  acceptance_order: [tB.task.id, taskA.id],
});
check('requirement.update stores acceptanceGuide', orderUpdate.requirement.acceptanceGuide.startsWith('按 B → A → C'), orderUpdate.requirement.acceptanceGuide);
check('requirement.update normalizes and appends missing tasks', orderUpdate.requirement.acceptanceOrder.join(',') === [tB.task.id, taskA.id, tC.task.id].join(','), orderUpdate.requirement.acceptanceOrder);
const reorder = await call('requirement.update', { id: reqId, acceptance_order: [tC.task.id, tB.task.id, taskA.id] });
check('requirement.update can reorder acceptance steps', reorder.requirement.acceptanceOrder.join(',') === [tC.task.id, tB.task.id, taskA.id].join(','));
await expectError('requirement.update rejects unknown task in acceptance order', () => call('requirement.update', { id: reqId, acceptance_order: [taskA.id, 'T-999'] }), 'requirement/acceptance-order-invalid');
await expectError('requirement.update rejects duplicate task in acceptance order', () => call('requirement.update', { id: reqId, acceptance_order: [taskA.id, taskA.id] }), 'requirement/acceptance-order-invalid');

// ---------- locked states and reviewer ticking ----------
await expectError('toggle step rejects unclaimed task', () => call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's1' }), 'task/invalid-state');

async function setStatus(taskId, status, extra = {}) {
  const state = await store.loadState(ws.id);
  const task = state.tasks.find((t) => t.id === taskId);
  if (status === 'review' && !task.result) {
    task.result = { summary: '测试提交结果', changes: 'test', tests: 'test', risks: '', nextSteps: '', submittedAt: new Date().toISOString(), submittedByLabel: 'test' };
  }
  task.status = status;
  Object.assign(task, extra);
  await store.saveState(state);
}
await setStatus(taskA.id, 'review');

await expectError('set_acceptance rejects reviewing task', () => call('task.set_acceptance', { id: taskA.id, acceptance_note: 'x' }), 'task/acceptance-locked');
await expectError('task.update rejects acceptance edits in review', () => call('task.update', { id: taskA.id, acceptance_steps: [] }), 'task/acceptance-locked');

const tick1 = await call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's1' });
check('toggle ticks first step', tick1.task.acceptanceSteps[0].done === true, tick1.task.acceptanceSteps[0]);
check('tick records doneAt and doneBy', typeof tick1.task.acceptanceSteps[0].doneAt === 'string' && tick1.task.acceptanceSteps[0].doneBy === '你', tick1.task.acceptanceSteps[0]);
check('other steps stay unchecked', tick1.task.acceptanceSteps.filter((s) => s.done).length === 1);
const tick2 = await call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's2' });
check('toggle ticks second step independently', tick2.task.acceptanceSteps.filter((s) => s.done).length === 2);
const untick = await call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's1' });
check('toggle can untick a step', untick.task.acceptanceSteps[0].done === false && untick.task.acceptanceSteps[1].done === true);
check('untick clears doneAt and doneBy', untick.task.acceptanceSteps[0].doneAt === null && untick.task.acceptanceSteps[0].doneBy === null);
await expectError('toggle rejects unknown step id', () => call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's999' }), 'task/acceptance-step-not-found');

// ---------- return clears ticks, resubmit, accept keeps remaining ticks ----------
const returned = await call('task.return', { id: taskA.id, reason: '请调整验收步骤' });
check('return sets task back to in_progress', returned.task.status === 'in_progress', returned.task.status);
check('return clears all acceptance ticks', returned.task.acceptanceSteps.every((s) => s.done === false && s.doneAt === null && s.doneBy === null), returned.task.acceptanceSteps);
check('return keeps step definitions', returned.task.acceptanceSteps.length === 3 && returned.task.acceptanceSteps[0].action === '打开设置页并核对持久化信息');

await setStatus(taskA.id, 'review');
await call('task.toggle_acceptance_step', { id: taskA.id, step_id: 's2' });
const accepted = await call('task.accept', { id: taskA.id });
check('accept moves task to done with one step still unchecked', accepted.task.status === 'done' && accepted.task.acceptanceSteps.filter((s) => s.done).length === 1, accepted.task.acceptanceSteps.map((s) => s.done));
check('accept preserves checked step', accepted.task.acceptanceSteps[1].done === true && accepted.task.acceptanceSteps[1].doneAt);
check('accept leaves unchecked steps unchecked', accepted.task.acceptanceSteps.filter((s) => !s.done).length === 2);
check('accepted step retains reviewer marker', accepted.task.acceptanceSteps[1].doneBy === '你');

const reopened = await call('task.reopen', { id: taskA.id, reason: '需要继续修改' });
check('reopen from done moves to in_progress', reopened.task.status === 'in_progress', reopened.task.status);
check('reopen clears acceptance ticks', reopened.task.acceptanceSteps.every((s) => s.done === false && s.doneAt === null && s.doneBy === null));

// cancelled/failed -> unclaimed reopen also clears any recorded ticks
await setStatus(taskA.id, 'failed', { failure: { reason: 'test failure', at: new Date().toISOString() } });
const stateForTick = await store.loadState(ws.id);
const failedTask = stateForTick.tasks.find((t) => t.id === taskA.id);
failedTask.acceptanceSteps[0].done = true;
await store.saveState(stateForTick);
const revived = await call('task.reopen', { id: taskA.id, reason: '重试' });
check('reopen failed task returns to unclaimed', revived.task.status === 'unclaimed', revived.task.status);
check('reopen failed task clears ticks', revived.task.acceptanceSteps.every((s) => s.done === false && s.doneAt === null && s.doneBy === null));

// ---------- persistence ----------
const persisted = await store.loadState(ws.id);
const pReq = persisted.requirements.find((r) => r.id === reqId);
const pA = persisted.tasks.find((t) => t.id === taskA.id);
const pB = persisted.tasks.find((t) => t.id === tB.task.id);
check('SQLite persists requirement guide', pReq.acceptanceGuide.startsWith('按 B → A → C'), pReq.acceptanceGuide);
check('SQLite persists requirement acceptance order', pReq.acceptanceOrder.join(',') === [tC.task.id, tB.task.id, taskA.id].join(','), pReq.acceptanceOrder);
check('SQLite persists task acceptance steps', pA.acceptanceSteps.length === 3 && pA.acceptanceSteps[1].action === '点击导出并展开文件', pA.acceptanceSteps);
check('SQLite persists task acceptance note and other task steps', pA.acceptanceNote === '更新后的任务级注意事项' && pB.acceptanceSteps.length === 1 && pB.acceptanceNote === 'B 备注');
check('acceptance events are logged', persisted.events.some((e) => e.action === 'acceptance_step') && persisted.events.some((e) => e.action === 'acceptance_updated'));

const exported = await store.exportWorkspaceJson(ws.id);
const exportedJson = JSON.parse(fs.readFileSync(exported.file, 'utf8'));
check('workspace export includes acceptance guide', exportedJson.requirements.find((r) => r.id === reqId).acceptanceGuide.startsWith('按 B → A → C'));
check('workspace export includes task acceptance steps', exportedJson.tasks.find((t) => t.id === taskA.id).acceptanceSteps.length === 3);

// ---------- agent tools expose the new fields ----------
const registered = [];
registerTools({ tools: { register: (def) => { registered.push(def); return () => {}; } } }, service);
const taskTool = registered.find((t) => t.name === 'hub_task');
const reqTool = registered.find((t) => t.name === 'hub_requirement');
const taskProps = (taskTool && taskTool.parameters && taskTool.parameters.properties) || {};
const reqProps = (reqTool && reqTool.parameters && reqTool.parameters.properties) || {};
check('hub_task exposes acceptance_steps schema', taskProps.acceptance_steps && taskProps.acceptance_steps.type === 'array');
check('hub_task exposes acceptance_note and step_id', !!taskProps.acceptance_note && !!taskProps.step_id);
check('hub_task documents new actions', /set_acceptance/.test(taskTool.description) && /toggle_acceptance_step/.test(taskTool.description));
check('hub_requirement exposes guide and order', !!reqProps.acceptance_guide && reqProps.acceptance_order && reqProps.acceptance_order.type === 'array');

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
