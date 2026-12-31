import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-v06-'));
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

const ws = {
  id: 'ws-v06-test',
  title: 'v06 session-memory test workspace',
  defaultEnvironmentId: 'env-v06',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();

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
    create: async () => ({ sessionId: fakeAgent('session-v06-dispatch').id }),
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
async function newTask(title, extra = {}) {
  const made = await call('task.create', { title, ...extra });
  return made.task;
}

// ---------------------------------------------------------------- fixtures: an old untitled note, an old task, and the current task
const worker = fakeAgent('session-v06-memory');
const oldTask = await newTask('重建历史索引');
await call('task.claim', { id: oldTask.id }, worker);
let state = await store.loadState(ws.id);
const OLD_CONTENT = '历史笔记第一句。历史笔记第二句。';
state.sessionMemories.push({
  id: 'SM-OLD-01',
  sessionId: worker.id,
  kind: 'note',
  content: OLD_CONTENT,
  targetTaskId: null,
  sharedToTaskId: null,
  sharedAt: null,
  candidateMemoryId: null,
  inheritedFrom: null,
  inheritedFromMemoryId: null,
  sourceTurn: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
});
await store.saveState(state);

const oldNote = await call('session.add_memory', {
  title: '旧任务的排查笔记',
  kind: 'finding',
  content: '事实：旧任务曾使用重建索引。\n依据：仅与旧任务相关。\n影响：不应进入新任务摘要。',
  task_id: oldTask.id,
}, worker);
await call('task.submit', {
  id: oldTask.id,
  result_summary: '旧任务在归档前完成了重建索引。',
  result_changes: '修改旧索引。',
  result_tests: '旧任务测试通过。',
  result_risks: '无已知风险。',
  result_next: '归档旧任务。',
}, worker);

const currentTask = await newTask('整理导出日志字段说明', { description: '写清楚每个日志字段的含义，方便排查问题。' });
await call('task.claim', { id: currentTask.id }, worker);
const titledNote = await call('session.add_memory', {
  title: '日志需保留事件时间和会话编号',
  kind: 'decision',
  content: '决定：日志保留事件时间与会话编号。\n原因：便于追查一次导出来源。',
  task_id: currentTask.id,
}, worker);
const untitledNote = await call('session.add_memory', {
  kind: 'finding',
  content: '结论：导出前需要检查必填字段。\n依据：缺字段会导致下游失败。\n影响：导出流程要先做校验。',
}, worker);
const todoNote = await call('session.add_memory', {
  title: '导出前检查必填字段',
  kind: 'todo',
  content: '要做：在导出前检查必填字段。\n条件：发布前完成。\n下一步：补一条校验用例。',
}, worker);

// ---------------------------------------------------------------- title + structure for manually written notes
check('session memory accepts a readable title', titledNote.memory.title === '日志需保留事件时间和会话编号' && titledNote.memory.kind === 'decision', titledNote.memory);
check('a missing title is derived from the first meaningful sentence', untitledNote.memory.title === '结论：导出前需要检查必填字段', untitledNote.memory.title);
check('the agent brief shows the memory title and type', titledNote.brief.includes('SM-') && titledNote.brief.includes('决策') && titledNote.brief.includes('日志需保留事件时间和会话编号'), titledNote.brief);
check('a todo note keeps its own title', todoNote.memory.title === '导出前检查必填字段' && todoNote.memory.kind === 'todo');

// ---------------------------------------------------------------- auto summary: task-focused, short, structured
await call('task.submit', {
  id: currentTask.id,
  result_summary: '已补充字段含义说明和示例。',
  result_changes: '补全日志字段表并增加两条示例。',
  result_tests: '字段说明示例已补充。',
  result_risks: '旧日志中的历史字段暂未覆盖。',
  result_next: '等待验收；按反馈补历史字段。',
}, worker);
state = await store.loadState(ws.id);
const autoSummaries = state.sessionMemories.filter((m) => m.sessionId === worker.id && m.kind === 'summary' && m.autoSummary);
const currentSummary = autoSummaries.find((m) => m.targetTaskId === currentTask.id);
const oldSummary = autoSummaries.find((m) => m.targetTaskId === oldTask.id);
check('each task submission creates a task-focused auto summary', Boolean(currentSummary) && Boolean(oldSummary), { current: currentSummary?.id, old: oldSummary?.id });
check('the auto summary has a human title', currentSummary.title === '任务摘要：整理导出日志字段说明', currentSummary.title);
check('the auto summary is organized into overview, key points and next steps', /^本轮概要\n1\. /.test(currentSummary.content) && /\n\n关键点\n1\. /.test(currentSummary.content) && /\n\n下一步\n1\. /.test(currentSummary.content), currentSummary.content.slice(0, 300));
check('the auto summary contains the submitted task, result, decision note and todo note', currentSummary.content.includes('整理导出日志字段说明') && currentSummary.content.includes('待验收') && currentSummary.content.includes('已补充字段含义说明和示例') && currentSummary.content.includes('日志保留事件时间与会话编号') && currentSummary.content.includes('导出前检查必填字段'), currentSummary.content);
check('the auto summary keeps the verification and next step', currentSummary.content.includes('字段说明示例已补充') && currentSummary.content.includes('历史字段暂未覆盖') && currentSummary.content.includes('等待验收'), currentSummary.content);
check('the auto summary excludes the old task, its result and its notes', !currentSummary.content.includes('重建历史索引') && !currentSummary.content.includes('旧任务在归档前完成了重建索引') && !currentSummary.content.includes('旧任务曾使用重建索引'), currentSummary.content);
check('the auto summary ignores older untargeted notes from earlier work', !oldSummary.content.includes('历史笔记第一句') && !oldSummary.content.includes('历史笔记第二句'), oldSummary.content);
check('the auto summary is bounded instead of a wall of all history', currentSummary.content.length < 2000, { length: currentSummary.content.length });
check('the auto summary is private and is not shared or proposed', currentSummary.sharedToTaskId === null && currentSummary.candidateMemoryId === null);
check('an auto summary also records the readable task title', currentSummary.title && oldSummary.title === '任务摘要：重建历史索引', oldSummary.title);

// ---------------------------------------------------------------- manual summary: current/recent work, no archived history
state = await store.loadState(ws.id);
const oldTaskRecord = state.tasks.find((t) => t.id === oldTask.id);
oldTaskRecord.status = 'done';
oldTaskRecord.archivedAt = iso();
oldTaskRecord.updatedAt = iso();
await store.saveState(state);
const manualFirst = await call('session.summarize', {}, worker);
const manualSummary = manualFirst.memory;
const manualAgain = await call('session.summarize', {}, worker);
check('manual summarize creates a current-work summary with a readable title', manualFirst.created === true && manualSummary.id !== currentSummary.id && manualSummary.title === '会话摘要：整理导出日志字段说明' && manualSummary.targetTaskId === currentTask.id, manualSummary);
check('manual summary has the same readable section structure', /^本轮概要\n1\. /.test(manualSummary.content) && /\n\n关键点\n1\. /.test(manualSummary.content) && /\n\n下一步\n1\. /.test(manualSummary.content), manualSummary.content.slice(0, 300));
check('manual summary includes the current task and recent notes', manualSummary.content.includes('整理导出日志字段说明') && manualSummary.content.includes('日志保留事件时间与会话编号') && manualSummary.content.includes('导出前需要检查必填字段'), manualSummary.content);
check('manual summary excludes archived tasks and their notes/results', !manualSummary.content.includes('重建历史索引') && !manualSummary.content.includes('旧任务在归档前完成了重建索引') && !manualSummary.content.includes('旧任务曾使用重建索引'), manualSummary.content);
check('manual summary stays bounded and does not repeat the old mega-summary preamble', manualSummary.content.length < 2000 && !manualSummary.content.includes('会话摘要候选（由系统整理'), { length: manualSummary.content.length });
check('manual summarize reuses an identical manual candidate', manualAgain.already === true && manualAgain.memory.id === manualSummary.id, { first: manualSummary.id, again: manualAgain.memory?.id });
check('summaries remain private to the session', state.sessionMemories.filter((m) => m.kind === 'summary' && m.sessionId === worker.id).every((m) => m.sharedToTaskId === null && m.candidateMemoryId === null));

// ---------------------------------------------------------------- old memories are not rewritten
const finalState = await store.loadState(ws.id);
const oldMemoryAfter = finalState.sessionMemories.find((m) => m.id === 'SM-OLD-01');
check('old private memories keep their original content and lack a stored title', Boolean(oldMemoryAfter) && oldMemoryAfter.content === OLD_CONTENT && oldMemoryAfter.title === undefined, oldMemoryAfter);
check('the server derives a readable title for an old untitled memory at read time', service.sessionMemoryTitle(finalState, oldMemoryAfter) === '历史笔记第一句', service.sessionMemoryTitle(finalState, oldMemoryAfter));

// ---------------------------------------------------------------- tool and prompt guidance
const registered = [];
registerTools({ tools: { register: (def) => { registered.push(def); return () => {}; } } }, service);
const sessionTool = registered.find((t) => t.name === 'hub_session');
check('hub_session explains titles and the section format for private notes', Boolean(sessionTool) && /short readable title/i.test(sessionTool.description) && /本轮概要 \/ 关键点 \/ 下一步/.test(sessionTool.description) && /short readable title/i.test(sessionTool.parameters.properties.title.description));
check('hub_session content guidance asks for short sections and numbered points', /short section headings and numbered points/i.test(sessionTool.parameters.properties.content.description));
const indexSource = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'host', 'index.js'), 'utf8');
check('the system prompt adds a session-memory writing standard', /会话私有记忆写法/.test(indexSource) && /短标题/.test(indexSource) && /本轮概要 \/ 关键点 \/ 下一步/.test(indexSource) && /不要把全部旧任务和旧笔记都塞进来/.test(indexSource));

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
