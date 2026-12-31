import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-v05-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');
const { installSessionActions } = await import('../host/actions-sessions.js');
const { registerTools } = await import('../host/tools.js');
for (const install of [installSharedActions, installRequirementActions, installTaskActions, installMemoryActions, installSessionActions]) install(HubService);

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
  id: 'ws-v05-test',
  title: 'v05 test workspace',
  defaultEnvironmentId: 'env-v05',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
let dispatchSeq = 0;

function fakeAgent(id) {
  const agent = {
    id,
    session: { header: { origin: 'ordinary', cwd: tempRoot }, inheritedEventCount: 0 },
    ctx: { systemPrompt: { section() { return () => {}; } } },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, ws);
  return agent;
}

const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: {
    get: (id) => (id === ws.id ? ws : undefined),
    list: () => [ws],
    environments: { mainDirectory: () => tempRoot },
    resolveBySession: (id) => sessionWorkspace.get(id) || null,
    archivedSessionIds: [],
    archiveSession: async () => {},
  },
  sessionController: {
    create: async () => {
      dispatchSeq += 1;
      return { sessionId: fakeAgent('session-v05-dispatch-' + dispatchSeq).id };
    },
    resolveAgent: async (id) => (liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no agent in test' } }),
    rename: async () => {},
  },
  agents: { get: (id) => liveAgents.get(id) || null },
  get: (name) => (name === 'worktrees' ? {} : null),
};

const service = new HubService(ctx);
store.setWorkspaceModes({ [ws.id]: 'auto' });
await store.saveSettings({ autoCleanup: false });
const call = (action, payload, agent) => service.handleAction(
  ws.id,
  action,
  payload,
  agent ? { agent, sessionId: agent.id } : {},
);
const iso = () => new Date().toISOString();

async function setTaskStatus(taskId, status) {
  const state = await store.loadState(ws.id);
  const task = state.tasks.find((t) => t.id === taskId);
  task.status = status;
  task.updatedAt = iso();
  if (status === 'done') {
    task.completedAt = iso();
    task.result = task.result || { summary: '测试结果', changes: 'test', tests: 'test', risks: '', nextSteps: '', submittedAt: iso(), submittedByLabel: 'test' };
  }
  if (status === 'cancelled') task.cancelledAt = iso();
  if (status === 'failed') task.failure = { reason: 'test failure', at: iso() };
  await store.saveState(state);
}

async function newTask(title, extra = {}) {
  const made = await call('task.create', { title, ...extra });
  return made.task;
}

// ---------------------------------------------------------------- T-14 batch archive/restore
const ta = await newTask('整理导出字段清单');
const tb = await newTask('给导出文件补上时间范围');
const tc = await newTask('导出结果按会话分组');
const td = await newTask('导出时保留失败的记录');
await setTaskStatus(ta.id, 'done');
await setTaskStatus(tb.id, 'cancelled');
await setTaskStatus(tc.id, 'in_progress');
await setTaskStatus(td.id, 'done');

await expectError('archive_many rejects mixed unfinished tasks atomically', () => call('task.archive_many', { ids: [ta.id, tc.id] }), 'task/invalid-state');
let state = await store.loadState(ws.id);
check('rejected batch archive leaves every task untouched', !state.tasks.find((t) => t.id === ta.id).archivedAt && !state.tasks.find((t) => t.id === tc.id).archivedAt);
await expectError('archive_many requires ids', () => call('task.archive_many', { ids: [] }), 'task/ids-required');

const archived = await call('task.archive_many', { ids: [ta.id, tb.id] });
check('archive_many archives several terminal tasks together', archived.archivedTaskIds.join(',') === [ta.id, tb.id].join(','), archived);
state = await store.loadState(ws.id);
check('batch-archived tasks keep no requirement marker', !state.tasks.find((t) => t.id === ta.id).archivedWithRequirementId && !state.tasks.find((t) => t.id === tb.id).archivedWithRequirementId);
check('batch archive writes summary and per-task events', state.events.some((e) => e.action === 'bulk_archived' && String(e.title).includes('2')) && state.events.some((e) => e.action === 'archived' && e.taskId === ta.id));

const again = await call('task.archive_many', { ids: [ta.id, tb.id] });
check('archive_many is idempotent for already archived tasks', again.archivedTaskIds.length === 0 && again.skippedTaskIds.join(',') === [ta.id, tb.id].join(','), again);
const restored = await call('task.restore_many', { ids: [ta.id, tb.id, td.id] });
check('restore_many restores archived tasks and skips active ones', restored.restoredTaskIds.join(',') === [ta.id, tb.id].join(',') && restored.skippedTaskIds.join(',') === td.id, restored);
state = await store.loadState(ws.id);
check('batch-restored tasks are active again', !state.tasks.find((t) => t.id === ta.id).archivedAt && !state.tasks.find((t) => t.id === tb.id).archivedAt);
const markerState = await store.loadState(ws.id);
const markerTask = markerState.tasks.find((t) => t.id === td.id);
markerTask.archivedAt = iso();
markerTask.archivedWithRequirementId = 'R-TEST';
await store.saveState(markerState);
const markerRestore = await call('task.restore_many', { ids: [td.id] });
check('batch restore clears the with-requirement marker', markerRestore.restoredTaskIds.join(',') === td.id
  && (await store.loadState(ws.id)).tasks.find((t) => t.id === td.id).archivedWithRequirementId === null);

// ---------------------------------------------------------------- T-15 manual fork parent
const parent = fakeAgent('session-v05-parent');
const forkTask = await newTask('整理备份恢复步骤', { description: '为备份恢复写一份人人都能照着做的步骤' });
await call('task.claim', { id: forkTask.id }, parent);
await call('session.add_memory', { content: '恢复步骤要写清先停写入再恢复', kind: 'decision' }, parent);
const child = fakeAgent('session-v05-fork');
state = await store.loadState(ws.id);
service.ensureSessionRecord(state, child.id, { workspaceId: ws.id, source: 'test', isFork: true, origin: 'fork' });
await store.saveState(state);

const forkRes = await call('session.resolve_fork', { session_id: child.id, parent_session_id: parent.id });
check('manual fork resolution records the chosen parent and source', forkRes.linked && forkRes.forkOf === parent.id && forkRes.resolvedBy === 'manual', forkRes);
state = await store.loadState(ws.id);
const childRec = state.sessionRecords.find((r) => r.id === child.id);
check('the fork record is marked as manually confirmed', childRec.forkOf === parent.id && childRec.forkResolvedBy === 'manual', childRec);
const parentNotes = state.sessionMemories.filter((m) => m.sessionId === parent.id && !m.archivedAt && m.kind !== 'summary');
const childCopies = state.sessionMemories.filter((m) => m.sessionId === child.id);
check('manual fork resolution copies the parent current private memories as writable child copies', parentNotes.length > 0 && parentNotes.every((m) => childCopies.some((c) => c.inheritedFromMemoryId === m.id && c.inheritedFrom === parent.id && c.kind === m.kind)));
check('manual fork resolution inherits task links read-only and not execution rights', state.sessionLinks.some((l) => l.sessionId === child.id && l.targetId === forkTask.id && l.relation === 'inherited')
  && state.tasks.find((t) => t.id === forkTask.id).executor.sessionId === parent.id
  && service.sessionRoleInTask(state.tasks.find((t) => t.id === forkTask.id), child.id) === null);
await call('session.add_memory', { content: '父会话后来才写下的私有补充', kind: 'note' }, parent);
state = await store.loadState(ws.id);
const childNotesAfter = state.sessionMemories.filter((m) => m.sessionId === child.id && m.inheritedFromMemoryId);
const parentNotesAfter = state.sessionMemories.filter((m) => m.sessionId === parent.id && m.kind !== 'summary');
check('parent private memories written after resolution do not sync into the fork', childNotesAfter.length === parentNotes.length && parentNotesAfter.length === parentNotes.length + 1
  && !childNotesAfter.some((c) => c.inheritedFromMemoryId === parentNotesAfter.at(-1).id));
const beforeReparent = childCopies.length;
const reparent = await call('session.resolve_fork', { session_id: child.id, parent_session_id: 'session-v05-not-a-parent' });
check('a resolved fork is not re-parented by another fork call', reparent.already === true && (await store.loadState(ws.id)).sessionMemories.filter((m) => m.sessionId === child.id).length === beforeReparent);

// ---------------------------------------------------------------- T-16 Hub-dispatched sessions enter the ledger
const dispatchTask = await newTask('把导出报告改成可读表格');
const dispatched = await call('task.dispatch_session', { id: dispatchTask.id });
check('dispatch_session returns a new independent session', Boolean(dispatched.sessionId) && dispatched.task.status === 'assigned' && dispatched.task.executor?.createdByHub === true, dispatched);
state = await store.loadState(ws.id);
const dispatchRec = state.sessionRecords.find((r) => r.id === dispatched.sessionId);
const dispatchLink = state.sessionLinks.find((l) => l.sessionId === dispatched.sessionId && l.targetId === dispatchTask.id);
check('a Hub-dispatched session has a ledger record and a source label', Boolean(dispatchRec) && dispatchRec.source === 'dispatch' && dispatchRec.title.includes(dispatchTask.title), dispatchRec);
check('a Hub-dispatched session is linked to its task once', Boolean(dispatchLink) && dispatchLink.relation === 'executing' && dispatchLink.source === 'dispatch' && state.sessionLinks.filter((l) => l.sessionId === dispatched.sessionId && l.targetId === dispatchTask.id).length === 1, dispatchLink);
const dispatchedAgent = liveAgents.get(dispatched.sessionId);
const countBeforeSkip = state.tasks.length;
const skipped = await call('session.auto_task', { session_id: dispatched.sessionId, description: '即使写入文件也不额外建任务' }, dispatchedAgent);
check('narrow B still skips a Hub-dispatched session', skipped.skipped === 'hub-dispatched' && (await store.loadState(ws.id)).tasks.length === countBeforeSkip, skipped);

// ---------------------------------------------------------------- T-17 session summary candidates
const worker = fakeAgent('session-v05-summary');
const summaryTask = await newTask('整理导出日志的字段说明', { description: '写清楚每个日志字段的含义，方便排查问题。' });
await call('task.claim', { id: summaryTask.id }, worker);
await call('session.add_memory', { content: '排查时最需要保留的是事件时间和会话编号', kind: 'decision' }, worker);
const submitted = await call('task.submit', { id: summaryTask.id, result_summary: '已补充字段含义说明和示例。' }, worker);
check('task submission still succeeds and reports the auto summary', submitted.task.status === 'review' && submitted.sessionSummary && submitted.sessionSummary.created === true, submitted.sessionSummary);
state = await store.loadState(ws.id);
let summaries = state.sessionMemories.filter((m) => m.sessionId === worker.id && m.kind === 'summary' && !m.archivedAt);
const summaryMemory = summaries[0];
check('task submission creates one session-private summary candidate for the executor', summaries.length === 1 && summaryMemory.autoSummary === true && summaryMemory.targetTaskId === summaryTask.id, summaries);
check('the summary candidate contains readable notes, task title, status and result', summaryMemory.content.includes('事件时间和会话编号') && summaryMemory.content.includes('整理导出日志的字段说明') && summaryMemory.content.includes('待验收') && summaryMemory.content.includes('已补充字段含义说明和示例'), summaryMemory.content);
check('the summary candidate is not shared or proposed automatically', summaryMemory.sharedToTaskId === null && summaryMemory.candidateMemoryId === null, summaryMemory);
const manualFirst = await call('session.summarize', {}, worker);
const manualAgain = await call('session.summarize', {}, worker);
check('manual summarize creates a session-focused summary and reuses it', manualFirst.created === true && manualFirst.memory.id !== summaryMemory.id && manualAgain.already === true && manualAgain.memory.id === manualFirst.memory.id, {
  auto: summaryMemory.id,
  manual: manualFirst.memory && manualFirst.memory.id,
  again: manualAgain.memory && manualAgain.memory.id,
});
state = await store.loadState(ws.id);
check('manual summarize with identical content does not add another memory', state.sessionMemories.filter((m) => m.sessionId === worker.id && m.kind === 'summary').length === 2);

const emptySession = fakeAgent('session-v05-empty');
state = await store.loadState(ws.id);
service.ensureSessionRecord(state, emptySession.id, { workspaceId: ws.id, source: 'test' });
await store.saveState(state);
await expectError('summarize reports an empty session clearly', () => call('session.summarize', {}, emptySession), 'session/summary-empty');

// ---------------------------------------------------------------- tools and prompt guidance
const registered = [];
registerTools({ tools: { register: (def) => { registered.push(def); return () => {}; } } }, service);
const reqTool = registered.find((t) => t.name === 'hub_requirement');
const taskTool = registered.find((t) => t.name === 'hub_task');
const sessionTool = registered.find((t) => t.name === 'hub_session');
check('hub_task exposes batch ids and both batch actions', Boolean(taskTool) && taskTool.parameters.properties.ids && taskTool.parameters.properties.ids.type === 'array' && /archive_many/.test(taskTool.description) && /restore_many/.test(taskTool.description));
check('task and requirement tool descriptions require human-readable structured writing', /numbered line/i.test(taskTool.description) && /numbered line/i.test(reqTool.description) && /not use bare ids/i.test(taskTool.description) && /not use bare ids/i.test(reqTool.description));
check('hub_session exposes the summarize action and summary kind', Boolean(sessionTool) && /summarize/.test(sessionTool.description) && /summary/.test(sessionTool.parameters.properties.kind.description));
const indexSource = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'host', 'index.js'), 'utf8');
check('the system prompt asks for structured numbered descriptions and explained references', /编号列表/.test(indexSource) && /引用编号时必须带上对象标题/.test(indexSource) && /每个要点单独一行/.test(indexSource));

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
