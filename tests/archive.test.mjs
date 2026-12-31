import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-archive-'));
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
  id: 'ws-archive-test',
  title: 'archive test workspace',
  defaultEnvironmentId: 'env-archive',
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
    create: async () => ({ sessionId: 'session-archive-test' }),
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

const iso = () => new Date().toISOString();

async function setTaskStatus(taskId, status) {
  const state = await store.loadState(ws.id);
  const task = state.tasks.find((t) => t.id === taskId);
  task.status = status;
  task.updatedAt = iso();
  if (status === 'done') {
    task.completedAt = iso();
    task.result = task.result || {
      summary: '测试结果', changes: 'test', tests: 'test', risks: '', nextSteps: '', submittedAt: iso(), submittedByLabel: 'test',
    };
  }
  if (status === 'cancelled') task.cancelledAt = iso();
  await store.saveState(state);
}

async function createRequirement(title, taskSpecs = []) {
  const created = await call('requirement.create', { title });
  const reqId = created.requirement.id;
  await call('requirement.confirm', { id: reqId });
  await call('requirement.start', { id: reqId });
  const tasks = [];
  for (const spec of taskSpecs) {
    const made = await call('task.create', { title: spec.title, requirement_id: reqId });
    tasks.push(made.task);
  }
  for (let i = 0; i < taskSpecs.length; i += 1) {
    if (taskSpecs[i].status && taskSpecs[i].status !== 'unclaimed') await setTaskStatus(tasks[i].id, taskSpecs[i].status);
  }
  return { id: reqId, tasks };
}

// ---------- scenario 1: done requirement cascades its unarchived tasks ----------
const r1 = await createRequirement('归档联动需求', [
  { title: '任务一', status: 'done' },
  { title: '任务二', status: 'done' },
  { title: '已单独归档的任务', status: 'done' },
]);
await call('requirement.complete', { id: r1.id });
await call('task.archive', { id: r1.tasks[2].id });
const archived1 = await call('requirement.archive', { id: r1.id });
check('归档需求返回随需求归档的任务 ID', archived1.archivedTaskIds.join(',') === [r1.tasks[0].id, r1.tasks[1].id].join(','), archived1.archivedTaskIds);
check('归档需求会一并归档其下未归档任务', archived1.requirement.archivedAt && archived1.archivedTaskIds.length === 2, archived1.requirement);

let st = await store.loadState(ws.id);
let t1 = st.tasks.find((t) => t.id === r1.tasks[0].id);
let t2 = st.tasks.find((t) => t.id === r1.tasks[1].id);
let t3 = st.tasks.find((t) => t.id === r1.tasks[2].id);
check('随需求归档的任务带有来源标记', t1.archivedAt && t2.archivedAt && t1.archivedWithRequirementId === r1.id && t2.archivedWithRequirementId === r1.id, { t1, t2 });
check('之前单独归档的任务保持原有归档状态', !!t3.archivedAt && !t3.archivedWithRequirementId, t3);
check('compactTask 暴露随需求归档标记', service.compactTask(st, t1).archivedWithRequirementId === r1.id && service.compactTask(st, t3).archivedWithRequirementId === null);
const reqArchiveEvent = st.events.filter((e) => e.type === 'requirement' && e.action === 'archived' && e.requirementId === r1.id).at(-1);
check('需求归档事件记录同时归档的任务', !!reqArchiveEvent && reqArchiveEvent.description.includes(r1.tasks[0].id) && reqArchiveEvent.description.includes(r1.tasks[1].id), reqArchiveEvent && reqArchiveEvent.description);
const cascadeEvents = st.events.filter((e) => e.type === 'task' && e.action === 'archived' && e.requirementId === r1.id && String(e.description || '').includes('随需求'));
check('联动归档为每项任务记录事件', cascadeEvents.length >= 2 && cascadeEvents.some((e) => e.taskId === t1.id) && cascadeEvents.some((e) => e.taskId === t2.id), cascadeEvents.map((e) => e.taskId));

const restored1 = await call('requirement.restore', { id: r1.id });
check('恢复需求返回随需求恢复的任务 ID', restored1.restoredTaskIds.join(',') === [r1.tasks[0].id, r1.tasks[1].id].join(','), restored1.restoredTaskIds);
check('需求恢复后状态保留且已取消归档', !restored1.requirement.archivedAt && restored1.requirement.status === 'done');
st = await store.loadState(ws.id);
t1 = st.tasks.find((t) => t.id === r1.tasks[0].id);
t2 = st.tasks.find((t) => t.id === r1.tasks[1].id);
t3 = st.tasks.find((t) => t.id === r1.tasks[2].id);
check('随需求归档的任务随需求恢复', !t1.archivedAt && !t2.archivedAt && t1.status === 'done' && t2.status === 'done', { t1, t2 });
check('恢复需求时清除任务来源标记', t1.archivedWithRequirementId === null && t2.archivedWithRequirementId === null);
check('恢复需求不会恢复之前单独归档的任务', !!t3.archivedAt && !t3.archivedWithRequirementId, t3);
const reqRestoreEvent = st.events.filter((e) => e.type === 'requirement' && e.action === 'restored' && e.requirementId === r1.id).at(-1);
check('需求恢复事件记录同时恢复的任务', !!reqRestoreEvent && reqRestoreEvent.description.includes(r1.tasks[0].id) && reqRestoreEvent.description.includes(r1.tasks[1].id), reqRestoreEvent && reqRestoreEvent.description);
const restoredAgain = await call('requirement.restore', { id: r1.id });
check('恢复未归档需求为空操作', restoredAgain.restoredTaskIds.length === 0);

// ---------- scenario 2: individual restore breaks only that task's future cascade ----------
await call('requirement.archive', { id: r1.id });
st = await store.loadState(ws.id);
t1 = st.tasks.find((t) => t.id === r1.tasks[0].id);
await call('task.restore', { id: t1.id });
st = await store.loadState(ws.id);
t1 = st.tasks.find((t) => t.id === t1.id);
check('单独恢复随需求归档的任务会清除来源标记', !t1.archivedAt && !t1.archivedWithRequirementId, t1);
const restoreAfterIndividual = await call('requirement.restore', { id: r1.id });
check('恢复需求只恢复仍带有来源标记的任务', restoreAfterIndividual.restoredTaskIds.join(',') === r1.tasks[1].id, restoreAfterIndividual.restoredTaskIds);
st = await store.loadState(ws.id);
t1 = st.tasks.find((t) => t.id === r1.tasks[0].id);
t2 = st.tasks.find((t) => t.id === r1.tasks[1].id);
check('已单独恢复的任务不会被需求恢复重复处理', !t1.archivedAt && !t2.archivedAt, { t1, t2 });

// ---------- scenario 3: a done requirement with an unarchived cancelled task is blocked ----------
const r2 = await createRequirement('已完成需求含取消任务', [
  { title: '已验收任务', status: 'done' },
  { title: '已取消任务', status: 'cancelled' },
]);
await call('requirement.complete', { id: r2.id });
await expectError('归档已完成需求时拦截未验收的已在取消任务', () => call('requirement.archive', { id: r2.id }), 'requirement/unaccepted-tasks');
st = await store.loadState(ws.id);
check('归档被拒后需求与任务都不变', !st.requirements.find((r) => r.id === r2.id).archivedAt
  && !st.tasks.find((t) => t.id === r2.tasks[0].id).archivedAt
  && !st.tasks.find((t) => t.id === r2.tasks[1].id).archivedAt);
await call('task.archive', { id: r2.tasks[1].id });
const archived2 = await call('requirement.archive', { id: r2.id });
check('已取消任务单独归档后需求可以归档', !!archived2.requirement.archivedAt && archived2.archivedTaskIds.join(',') === r2.tasks[0].id, archived2.archivedTaskIds);
const restored2 = await call('requirement.restore', { id: r2.id });
check('恢复该需求只恢复随需求归档的已验收任务', restored2.restoredTaskIds.join(',') === r2.tasks[0].id, restored2.restoredTaskIds);
st = await store.loadState(ws.id);
check('恢复该需求后先前单独归档的取消任务保持归档', !!st.tasks.find((t) => t.id === r2.tasks[1].id).archivedAt && !st.tasks.find((t) => t.id === r2.tasks[0].id).archivedAt);

// ---------- scenario 4: cancelled requirement can be archived with its terminal tasks ----------
const r3 = await createRequirement('已取消需求', [
  { title: '已完成任务', status: 'done' },
  { title: '已取消任务', status: 'cancelled' },
]);
await call('requirement.cancel', { id: r3.id });
const archived3 = await call('requirement.archive', { id: r3.id });
check('已取消需求归档时同时归档其下任务', archived3.archivedTaskIds.length === 2 && archived3.archivedTaskIds.includes(r3.tasks[0].id) && archived3.archivedTaskIds.includes(r3.tasks[1].id), archived3.archivedTaskIds);
const restored3 = await call('requirement.restore', { id: r3.id });
check('恢复已取消需求时恢复其随需求归档的任务', restored3.restoredTaskIds.length === 2 && restored3.requirement.status === 'cancelled', restored3);

// ---------- scenario 5: active requirement still cannot archive ----------
const r4 = await createRequirement('进行中需求', [{ title: '已完成但需求未收口', status: 'done' }]);
await expectError('未完成的需求不能归档', () => call('requirement.archive', { id: r4.id }), 'requirement/invalid-state');

// ---------- scenario 6: no-task requirement archives cleanly ----------
const r5 = await createRequirement('无任务需求', []);
await call('requirement.complete', { id: r5.id });
const archived5 = await call('requirement.archive', { id: r5.id });
check('没有任务的已完成需求可以归档', !!archived5.requirement.archivedAt && archived5.archivedTaskIds.length === 0, archived5);

// ---------- tool documentation ----------
const registered = [];
registerTools({ tools: { register: (def) => { registered.push(def); return () => {}; } } }, service);
const reqTool = registered.find((t) => t.name === 'hub_requirement');
check('hub_requirement 说明需求归档会联动归档任务', !!reqTool && /archive/i.test(reqTool.description) && /archiv\w* (?:its|the) tasks|tasks? together|also archiving/i.test(reqTool.description), reqTool && reqTool.description);

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
