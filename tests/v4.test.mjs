import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-v4-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');
const { installSessionActions } = await import('../host/actions-sessions.js');
const { registerTools } = await import('../host/tools.js');
const { installSessionBridge, isWriteToolExecution, isTrackableSessionAgent, userMessagesForLedger } = await import('../host/session-bridge.js');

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

const W1 = {
  id: 'ws-v4-test', title: 'v4 test workspace', defaultEnvironmentId: 'env-v4',
  sessionIds: [], archivedSessionIds: [], getSessionHeaders: () => [],
};
const W2 = {
  id: 'ws-v4-unmanaged', title: 'unmanaged workspace', defaultEnvironmentId: 'env-u',
  sessionIds: [], archivedSessionIds: [], getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const promptSections = [];
const toolDefs = [];
const eventHandlers = new Map();
const sentMessages = [];

function eventPrefix(label) {
  return [{ id: `e-${label}-1`, type: 'header', label }, { id: `e-${label}-2`, type: 'message', label }];
}

function fakeAgent(id, options = {}) {
  const events = options.events || [];
  const agent = {
    id,
    sections: [],
    followup(message) { sentMessages.push({ id, message }); },
    session: {
      header: { origin: options.origin, isSeeded: Boolean(options.isSeeded), cwd: W1.id === 'ws-v4-test' ? tempRoot : '' },
      inheritedEventCount: options.isSeeded ? events.length : 0,
      snapshotEvents(from = 0, to = events.length) { return events.slice(from, to); },
    },
    ctx: {
      systemPrompt: {
        section(def) { agent.sections.push(def); return () => {}; },
      },
    },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W1);
  return agent;
}

const ctx = {
  logger: { warn: (...args) => console.warn('[plugin warning]', ...args) },
  workspaceRegistry: {
    get: (id) => (id === W1.id ? W1 : id === W2.id ? W2 : undefined),
    list: () => [W1, W2],
    environments: { mainDirectory: () => tempRoot },
    resolveBySession: (id) => sessionWorkspace.get(id) || null,
    archivedSessionIds: W1.archivedSessionIds,
    archiveSession: async (id) => {
      if (id && !W1.archivedSessionIds.includes(id)) W1.archivedSessionIds.push(id);
    },
    unarchiveSession: async (id) => {
      const index = W1.archivedSessionIds.indexOf(id);
      if (index >= 0) W1.archivedSessionIds.splice(index, 1);
    },
  },
  sessionController: {
    create: async () => ({ sessionId: 'session-unused' }),
    resolveAgent: async (id) => (liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no active agent' } }),
    rename: async () => {},
  },
  agents: { get: (id) => liveAgents.get(id) || null },
  tools: {
    register: (definition) => { toolDefs.push(definition); return () => {}; },
    restrict: () => {},
    guard: () => {},
  },
  get: (name) => {
    if (name === 'subagents') return null;
    if (name === 'sessionQuery') return null;
    if (name === 'worktrees') return {};
    return null;
  },
  on: (name, handler) => {
    const list = eventHandlers.get(name) || [];
    list.push(handler);
    eventHandlers.set(name, list);
    return () => {
      const current = eventHandlers.get(name) || [];
      eventHandlers.set(name, current.filter((x) => x !== handler));
    };
  },
};

const service = new HubService(ctx);
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [W1.id]: 'auto' });
const call = (ws, action, payload = {}, agent = null) => service.handleAction(ws.id, action, payload, agent ? { agent } : {});

// ---------------------------------------------------------------- workspace gating / modes
await expectError('unmanaged workspace actions are rejected', () => call(W2, 'task.create', { title: 'x' }), 'workspace/not-managed');
check('managed workspace list excludes unmanaged W2', service.managedWorkspaces().some((w) => w.id === W1.id) && !service.managedWorkspaces().some((w) => w.id === W2.id));
check('all workspaces expose modes', service.listWorkspaces().find((w) => w.id === W1.id)?.mode === 'auto' && service.listWorkspaces().find((w) => w.id === W2.id)?.mode === null);
service.setWorkspaceModes({ [W2.id]: 'manual' });
check('adding a workspace defaults to an explicit mode', service.managedWorkspaces().some((w) => w.id === W2.id && w.mode === 'manual'));
service.setWorkspaceModes({ [W2.id]: null });
check('removing management mode does not remove workspace data', !service.managedWorkspaces().some((w) => w.id === W2.id) && service.listWorkspaces().some((w) => w.id === W2.id && w.mode === null));

// ---------------------------------------------------------------- baseline data
const req = await call(W1, 'requirement.create', { title: 'v4 测试需求', description: '基线' });
await call(W1, 'requirement.confirm', { id: req.requirement.id });
await call(W1, 'requirement.start', { id: req.requirement.id });
const baseTask = await call(W1, 'task.create', { title: '基线任务', requirement_id: req.requirement.id });
const stateBefore = await store.loadState(W1.id);
const taskCountBefore = stateBefore.tasks.length;

// ---------------------------------------------------------------- session ledger + references
const parentEvents = eventPrefix('parent');
const s1 = 'session-v4-s1';
const agent1 = fakeAgent(s1, { events: parentEvents });
const first = await call(W1, 'session.turn', {
  messages: [{ id: 'u1', text: `${baseTask.task.id} 现在什么状态？顺便看下 ${req.requirement.id}。` }],
  turn: 1,
}, agent1);
let state = await store.loadState(W1.id);
let rec1 = state.sessionRecords.find((r) => r.id === s1);
const refTask = state.sessionLinks.find((l) => l.sessionId === s1 && l.targetType === 'task' && l.targetId === baseTask.task.id);
const refReq = state.sessionLinks.find((l) => l.sessionId === s1 && l.targetType === 'requirement' && l.targetId === req.requirement.id);
check('auto workspace records a session turn without creating a task', Boolean(rec1) && state.tasks.length === taskCountBefore && first.recorded === 1, { tasks: state.tasks.length, recorded: first.recorded });
check('T-/R- references create read-only links only', refTask?.relation === 'reference' && refReq?.relation === 'reference' && state.sessionLinks.filter((l) => l.sessionId === s1).length === 2);
check('session record derives a title from user text', rec1?.title?.includes('现在什么状态'));
await call(W1, 'session.turn', { messages: [{ id: 'u1', text: 'duplicate' }], turn: 1 }, agent1);
state = await store.loadState(W1.id);
check('duplicate message ids are not counted twice', state.sessionRecords.find((r) => r.id === s1)?.turnCount === 1);
check('reference turn does not create an executor link', !state.sessionLinks.some((l) => l.sessionId === s1 && l.targetType === 'task' && ['executing', 'created', 'collaborator'].includes(l.relation)));

// ---------------------------------------------------------------- memory brief + private memory
const activeMemory = await call(W1, 'memory.remember', { title: '导出互斥约定', content: '导出写操作必须互斥。', kind: 'convention' });
const memTurn = await call(W1, 'session.turn', { messages: [{ id: 'u2', text: '继续看看。' }], turn: 2 }, agent1);
check('memory brief includes active workspace memory', memTurn.brief.includes(activeMemory.memory.id) && memTurn.brief.includes('导出互斥约定'));
const privateNote = await call(W1, 'session.add_memory', { content: 'S1 私有发现：批次重复占用', kind: 'finding', task_id: baseTask.task.id }, agent1);
const privateNoteId = privateNote.memory.id;
const s2 = 'session-v4-s2';
const agent2 = fakeAgent(s2);
const fresh = 'session-v4-fresh';
const agentFresh = fakeAgent(fresh);
const freshTurn = await call(W1, 'session.turn', { messages: [{ id: 'uf1', text: '只是顺便问问。' }], turn: 1 }, agentFresh);
check('other sessions do not receive S1 private memory in their brief', !freshTurn.brief.includes('S1 私有发现') && !freshTurn.brief.includes(privateNoteId));
check('private memory is stored with SM id and session ownership', privateNote.memory.id.startsWith('SM-') && privateNote.memory.sessionId === s1);

// ---------------------------------------------------------------- A: agent creates + claims; links and source turn
const aTask = await call(W1, 'task.create', { title: 'A 触发任务：修复并发', description: '实际工作请求', requirement_id: req.requirement.id }, agent1);
state = await store.loadState(W1.id);
let createdLink = state.sessionLinks.find((l) => l.sessionId === s1 && l.targetId === aTask.task.id);
check('A: task.create records created relation and source session/turn', createdLink?.relation === 'created' && aTask.task.sourceSessionId === s1 && Number.isFinite(aTask.task.sourceTurn), { sourceTurn: aTask.task.sourceTurn, relation: createdLink?.relation });
await call(W1, 'task.claim', { id: aTask.task.id }, agent1);
state = await store.loadState(W1.id);
let execLink = state.sessionLinks.find((l) => l.sessionId === s1 && l.targetId === aTask.task.id);
const claimedA = state.tasks.find((t) => t.id === aTask.task.id);
check('A: claim upgrades the link and binds the same session', execLink?.relation === 'executing' && claimedA?.executor?.sessionId === s1 && claimedA?.status === 'in_progress');

// ---------------------------------------------------------------- C: register current work segment from UI
const cTurn = await call(W1, 'session.turn', { messages: [{ id: 'uc1', text: '整理导出日志字段说明。' }], turn: 1 }, agent2);
const cRes = await call(W1, 'session.register_task', {
  session_id: s2, title: '整理导出日志字段说明', description: '整理导出日志字段说明。',
  type: 'docs', priority: 'P2', new_requirement_title: '导出可观测性',
});
const cReq = cRes.newRequirementId ? (await store.loadState(W1.id)).requirements.find((r) => r.id === cRes.newRequirementId) : null;
let cTask = (await store.loadState(W1.id)).tasks.find((t) => t.id === cRes.task.id);
let cLink = (await store.loadState(W1.id)).sessionLinks.find((l) => l.sessionId === s2 && l.targetId === cRes.task.id);
check('C: registering a work segment creates a claimed task owned by that session', cRes.sessionId === s2 && cTask?.executor?.sessionId === s2 && cTask?.status === 'in_progress');
check('C: new requirement is created and linked only when explicitly requested', cReq && ['confirmed', 'active'].includes(cReq.status) && cTask?.requirementId === cReq.id, cReq && { status: cReq.status, req: cRes.newRequirementId });
check('C: task is linked to the session at the latest turn', cLink?.relation === 'executing' && cTask?.sourceTurn === cTurn.lastTurn, { turn: cTurn.lastTurn, sourceTurn: cTask?.sourceTurn });

// ---------------------------------------------------------------- B: first write fallback
const s3 = 'session-v4-bridge';
const agent3 = fakeAgent(s3);
const bTurn = await call(W1, 'session.turn', { messages: [{ id: 'ub1', text: '把并发回归用例补好。' }], turn: 1 }, agent3);
const countBeforeB = (await store.loadState(W1.id)).tasks.length;
const bRes = await call(W1, 'session.auto_task', { session_id: s3, description: '会话桥首次实际写入' }, agent3);
state = await store.loadState(W1.id);
const bTask = state.tasks.find((t) => t.id === bRes.task?.id);
const bLink = state.sessionLinks.find((l) => l.sessionId === s3 && l.targetId === bTask?.id);
check('narrow B creates and claims one task for the first unbound write', Boolean(bTask) && state.tasks.length === countBeforeB + 1 && bTask.executor?.sessionId === s3 && bTask.status === 'in_progress');
check('narrow B derives title from current session and anchors the turn', bTask?.title?.includes('把并发回归用例补好') && bTask?.sourceTurn === bTurn.lastTurn && bLink?.relation === 'executing', { title: bTask?.title, sourceTurn: bTask?.sourceTurn });
const bAgain = await call(W1, 'session.auto_task', { session_id: s3, description: '第二次写入' }, agent3);
check('narrow B does nothing once a work link exists', bAgain.skipped === 'already-linked' && (await store.loadState(W1.id)).tasks.length === countBeforeB + 1);

// ---------------------------------------------------------------- manual mode does not auto-record ordinary sessions; Hub task sessions do enter the ledger
service.setWorkspaceModes({ [W1.id]: 'manual' });
const s4 = 'session-v4-manual';
const agent4 = fakeAgent(s4);
const manualTurn = await call(W1, 'session.turn', { messages: [{ id: 'um1', text: '手动工作区里的普通对话' }], turn: 1 }, agent4);
state = await store.loadState(W1.id);
check('manual mode does not auto-record a new session turn', !state.sessionRecords.some((r) => r.id === s4) && manualTurn.recorded === 0);
const manualB = await call(W1, 'session.auto_task', { session_id: s4 }, agent4);
check('narrow B is disabled in manual mode', manualB.skipped === 'not-auto');
service.setWorkspaceModes({ [W1.id]: 'auto' });
const s5 = 'session-v4-hubtask';
const agent5 = fakeAgent(s5);
state = await store.loadState(W1.id);
state.tasks.push({ id: 'T-9001', title: 'Hub dispatched task', description: '', status: 'in_progress', type: 'feature', priority: 'P2', size: 'M', nodes: [], memoryRefs: { cited: [], produced: [] }, executor: { kind: 'session', sessionId: s5, label: 'Hub task', createdByHub: true }, sourceSessionId: s5 });
await store.saveState(state);
const hubTurn = await call(W1, 'session.turn', { messages: [{ id: 'uh1', text: 'Hub 派发会话的第一条消息' }], turn: 1 }, agent5);
state = await store.loadState(W1.id);
const hubRec = state.sessionRecords.find((r) => r.id === s5);
check('Hub-dispatched task sessions enter the ledger through backfill', !!hubRec && hubRec.source === 'dispatch' && hubRec.title === 'Hub task' && state.sessionLinks.some((l) => l.sessionId === s5 && l.targetId === 'T-9001' && l.relation === 'executing'), hubRec);
check('Hub-dispatched session turns are recorded without creating extra tasks', hubTurn.recorded === 1 && state.tasks.filter((t) => t.executor?.sessionId === s5).length === 1, { recorded: hubTurn.recorded });
const subAgent = fakeAgent('session-v4-sub', { origin: 'subagent' });
check('subagent sessions are excluded from session bridge', !isTrackableSessionAgent(subAgent) && isTrackableSessionAgent(agent1));
const filtered = userMessagesForLedger([
  { id: 'ok', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '真实用户消息' }] },
  { id: 'hub', role: 'user', source: { kind: 'workspace-hub' }, content: [{ type: 'text', text: 'Hub 注入' }] },
  { id: 'goal', role: 'user', source: { kind: 'goal' }, content: [{ type: 'text', text: '自动轮次' }] },
  { id: 'assistant', role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: '回复' }] },
]);
check('session bridge only feeds real user-authored messages into the ledger', filtered.length === 1 && filtered[0].id === 'ok');
check('write tool detection covers write/edit/patch but not read-only commands', isWriteToolExecution({ name: 'write', arguments: {} }) && isWriteToolExecution({ name: 'edit' }) && isWriteToolExecution({ name: 'apply_patch' }) && !isWriteToolExecution({ name: 'read_file' }) && !isWriteToolExecution({ name: 'str_replace_editor', arguments: { command: 'view' } }));
state = await store.loadState(W1.id);
state.tasks = state.tasks.filter((t) => t.id !== 'T-9001');
await store.saveState(state);

// ---------------------------------------------------------------- memory sharing, candidates, collaboration permissions
const s1Share = await call(W1, 'session.share_memory', { id: privateNoteId, task_id: aTask.task.id }, agent1);
check('executor can share a private note into task shared notes', s1Share.note?.taskId === aTask.task.id && s1Share.note?.authorRole === 'executor' && s1Share.memory?.sharedToTaskId === aTask.task.id);
const s2Private = await call(W1, 'session.add_memory', { content: 'S2 私有笔记：这边在补测试', kind: 'todo' }, agent2);
check('second session private note is separate and invisible to first', s2Private.memory?.sessionId === s2 && s2Private.memory.id !== privateNoteId);
const addCollab = await call(W1, 'task.add_collaborator', { task_id: aTask.task.id, session_id: s2 }, agent1);
check('executor can add a collaborator, stored on the task', addCollab.task?.collaborators?.some((c) => c.sessionId === s2));
const collabNote = await call(W1, 'task.add_note', { task_id: aTask.task.id, content: '协作者补充：增加重试边界用例。' }, agent2);
check('collaborator can append a shared task note', collabNote.note?.authorRole === 'collaborator' && collabNote.note?.authorSessionId === s2);
await expectError('collaborator cannot submit task result', () => call(W1, 'task.submit', { id: aTask.task.id, result_summary: '越权提交' }, agent2), 'task/not-executor');
const ownerBrief = await call(W1, 'session.turn', { messages: [{ id: 'u3', text: '整理一下进展。' }], turn: 3 }, agent1);
check('owner brief includes task shared notes and task memory context', ownerBrief.brief.includes('协作者补充') && ownerBrief.brief.includes(aTask.task.id), ownerBrief.brief.slice(0, 400));
const s1Unshared = await call(W1, 'session.add_memory', { content: 'S1 未共享的私有判断：待观察', kind: 'question' }, agent1);
const s2Brief = await call(W1, 'session.turn', { messages: [{ id: 'us2-2', text: '我这边还需要做什么？' }], turn: 2 }, agent2);
check('collaborator brief includes shared task notes but not S1 unshared private memory', s2Brief.brief.includes('协作者补充') && !s2Brief.brief.includes('S1 未共享的私有判断'));
await expectError('fork-like non-executor cannot share another session note', async () => {
  const collabShare = await call(W1, 'session.add_memory', { content: 'S2 想共享的私有笔记', task_id: aTask.task.id }, agent2);
  await call(W1, 'session.share_memory', { id: collabShare.memory.id, task_id: aTask.task.id }, agent2);
  // collaborator is allowed to share OWN note into the task; the negative case is an unrelated session:
  const unrelated = fakeAgent('session-v4-unrelated');
  await call(W1, 'session.turn', { messages: [{ id: 'unrel', text: '不相关会话' }], turn: 1 }, unrelated);
  const note = await call(W1, 'session.add_memory', { content: '不相关会话的私有笔记', task_id: aTask.task.id }, unrelated);
  await call(W1, 'session.share_memory', { id: note.memory.id, task_id: aTask.task.id }, unrelated);
}, 'task/note-forbidden');
const candidateNote = await call(W1, 'session.add_memory', { content: '导出日志需要结构化字段，便于审计。', kind: 'decision' }, agent1);
const proposed = await call(W1, 'session.propose_memory', { id: candidateNote.memory.id, title: '导出日志需要结构化字段', kind: 'convention' }, agent1);
check('session note can be proposed as a project candidate', proposed.memory?.status === 'candidate' && proposed.memory?.sourceSessionMemoryId === candidateNote.memory.id && proposed.memory?.sourceSessionId === s1);
const briefBeforeConfirm = await call(W1, 'session.turn', { messages: [{ id: 'u4', text: '检查候选状态。' }], turn: 4 }, agent1);
check('project candidate is not injected in the memory brief before confirmation', !briefBeforeConfirm.brief.includes(proposed.memory.id));
await call(W1, 'memory.confirm', { id: proposed.memory.id });
const briefAfterConfirm = await call(W1, 'session.turn', { messages: [{ id: 'u5', text: '现在生效了吗？' }], turn: 5 }, agent1);
check('confirmed project memory enters the brief for scope sessions', briefAfterConfirm.brief.includes(proposed.memory.id) && briefAfterConfirm.brief.includes('导出日志需要结构化字段'));
check('project memories are shared across sessions; private notes are not', briefAfterConfirm.brief.includes(activeMemory.memory.id) && !briefAfterConfirm.brief.includes('S2 私有笔记'));

// ---------------------------------------------------------------- project memory lifecycle: draft, confirm, supersede, archive/restore
const draftCandidate = await call(W1, 'memory.propose', {
  title: 'T-50 草稿候选', content: '草稿内容第一版', kind: 'convention', scope: 'workspace',
});
const editedDraft = await call(W1, 'memory.edit', {
  id: draftCandidate.memory.id, title: 'T-50 编辑后的草稿', content: '草稿内容第二版',
});
check('editing a candidate draft keeps it candidate and does not silently activate it',
  editedDraft.memory.status === 'candidate' && editedDraft.memory.title === 'T-50 编辑后的草稿'
  && !editedDraft.memory.confirmedAt
  && (await store.loadState(W1.id)).memories.find((m) => m.id === draftCandidate.memory.id)?.status === 'candidate',
  editedDraft.memory);
const briefDraft = await call(W1, 'session.turn', { messages: [{ id: 'u-t50-draft', text: '检查草稿候选。' }], turn: 7 }, agent1);
check('a candidate draft is not injected into the memory brief before confirmation',
  !briefDraft.brief.includes(draftCandidate.memory.id) && !briefDraft.brief.includes('草稿内容第二版'));
const confirmedDraft = await call(W1, 'memory.confirm', { id: draftCandidate.memory.id });
check('confirming a candidate activates the same memory with a confirmation timestamp',
  confirmedDraft.memory.id === draftCandidate.memory.id && confirmedDraft.memory.status === 'active' && Boolean(confirmedDraft.memory.confirmedAt),
  confirmedDraft.memory);
const briefConfirmed = await call(W1, 'session.turn', { messages: [{ id: 'u-t50-confirm', text: '确认后是否参与匹配？' }], turn: 8 }, agent1);
check('a confirmed memory enters matching and injection with its edited title',
  briefConfirmed.brief.includes(draftCandidate.memory.id) && briefConfirmed.brief.includes('T-50 编辑后的草稿'));

const oldRule = await call(W1, 'memory.remember', { title: 'T-50 旧结论（直接生效）', content: '旧结论正文：始终允许并发导出。', kind: 'decision' });
const candidateCountBeforeSupersede = (await store.loadState(W1.id)).memories.filter((m) => m.status === 'candidate').length;
const replacedRule = await call(W1, 'memory.supersede', {
  id: oldRule.memory.id, title: 'T-50 新结论（直接生效）', content: '新结论正文：导出必须串行执行。', kind: 'decision', scope: 'workspace',
});
state = await store.loadState(W1.id);
const oldAfterSupersede = state.memories.find((m) => m.id === oldRule.memory.id);
check('marking supersede immediately activates the new memory and keeps the old one as superseded history',
  replacedRule.memory.status === 'active' && Boolean(replacedRule.memory.confirmedAt)
  && replacedRule.memory.supersedes === oldRule.memory.id
  && oldAfterSupersede.status === 'superseded' && oldAfterSupersede.supersededBy === replacedRule.memory.id
  && oldAfterSupersede.title === 'T-50 旧结论（直接生效）' && oldAfterSupersede.content.includes('始终允许并发导出'),
  { new: replacedRule.memory, old: oldAfterSupersede });
check('marking supersede does not create a new candidate', state.memories.filter((m) => m.status === 'candidate').length === candidateCountBeforeSupersede,
  { before: candidateCountBeforeSupersede, after: state.memories.filter((m) => m.status === 'candidate').length });
const briefAfterSupersede = await call(W1, 'session.turn', { messages: [{ id: 'u-t50-supersede', text: '旧结论还参与匹配吗？' }], turn: 9 }, agent1);
check('superseded memory stops matching/injecting while the new active memory is injected',
  !briefAfterSupersede.brief.includes(oldRule.memory.id) && !briefAfterSupersede.brief.includes('T-50 旧结论（直接生效）')
  && briefAfterSupersede.brief.includes(replacedRule.memory.id) && briefAfterSupersede.brief.includes('T-50 新结论（直接生效）'));

const archiveCandidate = await call(W1, 'memory.propose', {
  title: 'T-50 待归档候选', content: '归档前候选正文：保留原文。', kind: 'convention',
});
const archivedCandidate = await call(W1, 'memory.archive', { id: archiveCandidate.memory.id });
state = await store.loadState(W1.id);
const archivedCandidateRaw = state.memories.find((m) => m.id === archiveCandidate.memory.id);
check('archiving a candidate records its previous status and keeps the original content',
  archivedCandidate.memory.status === 'archived' && archivedCandidateRaw.statusBeforeArchive === 'candidate'
  && Boolean(archivedCandidateRaw.archivedAt) && archivedCandidateRaw.content === '归档前候选正文：保留原文。',
  archivedCandidateRaw);
const restoredCandidate = await call(W1, 'memory.restore', { id: archiveCandidate.memory.id });
state = await store.loadState(W1.id);
const restoredCandidateRaw = state.memories.find((m) => m.id === archiveCandidate.memory.id);
check('restoring an archived candidate returns it to candidate without activating it',
  restoredCandidate.memory.status === 'candidate' && restoredCandidateRaw.archivedAt === null
  && restoredCandidateRaw.statusBeforeArchive === null && !restoredCandidateRaw.confirmedAt
  && restoredCandidateRaw.content === '归档前候选正文：保留原文。',
  restoredCandidateRaw);
const briefRestoredCandidate = await call(W1, 'session.turn', { messages: [{ id: 'u-t50-restored', text: '恢复后的候选生效了吗？' }], turn: 10 }, agent1);
check('a restored candidate stays out of matching and injection until confirmed',
  !briefRestoredCandidate.brief.includes(archiveCandidate.memory.id) && !briefRestoredCandidate.brief.includes('归档前候选正文：保留原文。'));

const archivedSuperseded = await call(W1, 'memory.archive', { id: oldRule.memory.id });
const restoredSuperseded = await call(W1, 'memory.restore', { id: oldRule.memory.id });
state = await store.loadState(W1.id);
const supersededAfterRestore = state.memories.find((m) => m.id === oldRule.memory.id);
check('restoring an archived superseded memory keeps it superseded and does not reactivate it',
  archivedSuperseded.memory.status === 'archived' && restoredSuperseded.memory.status === 'superseded'
  && supersededAfterRestore.status === 'superseded' && supersededAfterRestore.supersededBy === replacedRule.memory.id
  && supersededAfterRestore.archivedAt === null && supersededAfterRestore.statusBeforeArchive === null,
  supersededAfterRestore);
const briefAfterSupersededRestore = await call(W1, 'session.turn', { messages: [{ id: 'u-t50-superseded-restore', text: '恢复后的已替代条目参与匹配吗？' }], turn: 11 }, agent1);
check('a restored superseded memory still does not match or inject',
  !briefAfterSupersededRestore.brief.includes(oldRule.memory.id) && briefAfterSupersededRestore.brief.includes(replacedRule.memory.id));

const activeToArchive = await call(W1, 'memory.remember', { title: 'T-50 生效后归档', content: '生效正文保持不变。', kind: 'architecture' });
await call(W1, 'memory.archive', { id: activeToArchive.memory.id });
const restoredActive = await call(W1, 'memory.restore', { id: activeToArchive.memory.id });
check('restoring an archived active memory returns it to active with its original content',
  restoredActive.memory.status === 'active' && restoredActive.memory.title === 'T-50 生效后归档'
  && restoredActive.memory.content === '生效正文保持不变。' && Boolean(restoredActive.memory.confirmedAt));

// ---------------------------------------------------------------- fork inheritance
const forkEvents = parentEvents;
const sFork = 'session-v4-fork';
const childAgent = fakeAgent(sFork, { events: forkEvents, isSeeded: true });
check('fork child has its own header flag and inherited event count', childAgent.session.header.isSeeded === true && childAgent.session.inheritedEventCount === 2);
await call(W1, 'session.turn', { messages: [{ id: 'ufork', text: '在父会话基础上尝试用队列串行化。' }], turn: 1 }, childAgent);
const parentMemBefore = (await store.loadState(W1.id)).sessionMemories.filter((m) => m.sessionId === s1 && !m.archivedAt);
const forkRes = await call(W1, 'session.resolve_fork', { session_id: sFork }, childAgent);
state = await store.loadState(W1.id);
const forkRec = state.sessionRecords.find((r) => r.id === sFork);
const forkMems = state.sessionMemories.filter((m) => m.sessionId === sFork);
const forkLinks = state.sessionLinks.filter((l) => l.sessionId === sFork);
check('fork resolver finds the live parent by inherited prefix', forkRes.linked === true && forkRes.forkOf === s1 && forkRec?.forkOf === s1, forkRes);
check('fork copies private memories as a writable snapshot with provenance', forkMems.length === parentMemBefore.length && forkMems.every((m) => m.inheritedFrom === s1 && m.inheritedFromMemoryId && m.sharedToTaskId === null && m.candidateMemoryId === null), { parent: parentMemBefore.length, child: forkMems.length });
check('fork inherits task/requirement links as read-only references, not execution', forkLinks.length > 0 && forkLinks.every((l) => ['inherited', 'reference'].includes(l.relation)) && !forkLinks.some((l) => l.relation === 'executing') && state.tasks.find((t) => t.id === aTask.task.id)?.executor?.sessionId === s1);
const beforeForkMore = await call(W1, 'session.turn', { messages: [{ id: 'ufork2', text: '总结当前约束。' }], turn: 2 }, childAgent);
check('fork brief sees inherited private notes and live task notes', beforeForkMore.brief.includes('S1 私有发现') && beforeForkMore.brief.includes('协作者补充'));
const parentLater = await call(W1, 'session.add_memory', { content: '父会话在 fork 后新增的私有秘密', kind: 'question' }, agent1);
const childAfterParentAdd = await call(W1, 'session.turn', { messages: [{ id: 'ufork3', text: '再总结一次。' }], turn: 3 }, childAgent);
check('fork snapshot does not receive parent post-fork private memory', !childAfterParentAdd.brief.includes('父会话在 fork 后新增的私有秘密') && childAfterParentAdd.brief.includes('S1 私有发现'));
const parentAfterChildAdd = await call(W1, 'session.turn', { messages: [{ id: 'u6', text: '父会话检查。' }], turn: 6 }, agent1);
check('parent does not receive child post-fork private memories', !parentAfterChildAdd.brief.includes('在父会话基础上尝试用队列串行化'));
const forkShareNote = await call(W1, 'session.add_memory', { content: 'Fork 想共享的笔记', task_id: aTask.task.id }, childAgent);
await expectError('fork child cannot share note to inherited task', () => call(W1, 'session.share_memory', { id: forkShareNote.memory.id, task_id: aTask.task.id }, childAgent), 'task/note-forbidden');
const forkB = await call(W1, 'session.auto_task', { session_id: sFork }, childAgent);
check('fork child is not auto-registered by narrow B', forkB.skipped === 'fork');

// ---------------------------------------------------------------- tool surface
registerTools(ctx, service);
const hubSession = toolDefs.find((d) => d.name === 'hub_session');
const hubTask = toolDefs.find((d) => d.name === 'hub_task');
check('hub_session tool is registered with private/shared/propose actions', Boolean(hubSession) && /note/.test(hubSession.description) && /share/.test(hubSession.description) && /propose/.test(hubSession.description) && hubSession.parameters.properties.content);
check('hub_task captures shared task note content and collaboration actions', Boolean(hubTask) && Object.prototype.hasOwnProperty.call(hubTask.parameters.properties, 'content') && /add_note/.test(hubTask.description) && /add_collaborator/.test(hubTask.description));

// ---------------------------------------------------------------- bridge events (per-agent prompt section + A/C/B event wiring)
installSessionBridge(ctx, service);
const sBridge = 'session-v4-bridge-event';
const agentBridge = fakeAgent(sBridge, { events: [] });
sessionWorkspace.set(sBridge, W1);
await Promise.all((eventHandlers.get('agent/created') || []).map((h) => h({ agent: agentBridge, source: 'startup' })));
check('bridge registers one agent-scoped memory section for a top-level managed session', agentBridge.sections.length === 1 && typeof agentBridge.sections[0].text === 'function');
check('initial per-agent memory section carries active workspace memory', agentBridge.sections[0]?.text().includes(activeMemory.memory.id));
const preStep = eventHandlers.get('agent/pre-step')?.[0];
const next = async () => ({ kind: 'enter', messages: [] });
const decision = await preStep?.({
  agent: agentBridge, turn: 1, step: 1, signal: new AbortController().signal,
  messages: [{ id: 'ubridge1', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: `桥梁测试：先看 ${baseTask.task.id} 状态。` }] }],
}, next);
state = await store.loadState(W1.id);
const bridgeRec = state.sessionRecords.find((r) => r.id === sBridge);
check('pre-step bridge records the user message and updates the prompt brief', decision?.kind === 'enter' && Boolean(bridgeRec) && agentBridge.sections[0]?.text().includes(activeMemory.memory.id), { decision, rec: Boolean(bridgeRec) });
const countBeforeToolB = state.tasks.length;
const toolResult = eventHandlers.get('tools/result')?.[0];
toolResult?.({ name: 'write', arguments: { path: 'src/example.js' }, agent: agentBridge, parent: undefined }, { isError: false });
await new Promise((r) => setTimeout(r, 500));
state = await store.loadState(W1.id);
const toolBTasks = state.tasks.filter((t) => t.sourceSessionId === sBridge);
check('tools/result bridge narrow-B creates one bound task on first unbound write', state.tasks.length === countBeforeToolB + 1 && toolBTasks.length === 1 && toolBTasks[0].executor?.sessionId === sBridge, { total: state.tasks.length, bridge: toolBTasks.length });
toolResult?.({ name: 'edit', arguments: { path: 'src/example.js' }, agent: agentBridge, parent: undefined }, { isError: false });
await new Promise((r) => setTimeout(r, 350));
state = await store.loadState(W1.id);
check('tools/result bridge does not create another task after a work link exists', state.tasks.filter((t) => t.sourceSessionId === sBridge).length === 1);
const preStepAgain = await preStep?.({ agent: agentBridge, turn: 2, step: 2, signal: new AbortController().signal, messages: [] }, next);
check('next pre-step refreshes the brief with the auto-created task', Boolean(toolBTasks[0].id) && agentBridge.sections[0]?.text().includes(toolBTasks[0].id));

// excluded subagent
const subBridge = fakeAgent('session-v4-sub-bridge', { origin: 'subagent' });
await Promise.all((eventHandlers.get('agent/created') || []).map((h) => h({ agent: subBridge, source: 'startup' })));
check('bridge does not register prompt section or record for subagents', subBridge.sections.length === 0 && !(await store.loadState(W1.id)).sessionRecords.some((r) => r.id === subBridge.id));

// ---------------------------------------------------------------- T-51 archive snapshot, backfill, archive summary and session title sync
const t51Sid = 'session-t51-archive';
const t51Agent = fakeAgent(t51Sid);
sessionWorkspace.set(t51Sid, W1);
await call(W1, 'session.turn', { messages: [{ id: 'ut51-1', text: 'T-51 会话归档快照测试' }], turn: 1 }, t51Agent);
const t51Note = await call(W1, 'session.add_memory', {
  session_id: t51Sid,
  title: 'T-51 私有记忆标题',
  content: 'T-51 私有正文：用于确认快照与摘要都不会自动公开这段原文。',
  kind: 'decision',
  task_id: baseTask.task.id,
}, t51Agent);
const t51Todo = await call(W1, 'session.add_memory', {
  session_id: t51Sid,
  title: 'T-51 待办标题',
  content: 'T-51 待办正文：需要后续跟进。',
  kind: 'todo',
  task_id: baseTask.task.id,
}, t51Agent);
const t51Archived = await call(W1, 'session.set_archived', { session_id: t51Sid, archived: true });
const t51Snapshot = t51Archived.snapshot;
state = await store.loadState(W1.id);
const t51Rec = state.sessionRecords.find((r) => r.id === t51Sid);
check('archiving a session creates one private archive snapshot with time, source, links, issues and memory index',
  t51Archived.session.archivedAt && t51Snapshot && t51Snapshot.source === 'archive' && t51Snapshot.sourceLabel === '归档生成'
  && t51Snapshot.content.includes('## 归档快照') && t51Snapshot.content.includes('生成时间：')
  && t51Snapshot.content.includes(t51Snapshot.id) === false
  && t51Snapshot.content.includes('## 关联对象') && t51Snapshot.content.includes('## 私有记忆清单')
  && t51Snapshot.content.includes('T-51 私有记忆标题') && t51Snapshot.content.includes(t51Todo.memory.id)
  && t51Snapshot.issues.includes('T-51 待办标题') && t51Snapshot.memoryIndex.length >= 2,
  t51Snapshot);
check('archive snapshot lists private memory metadata without copying private memory bodies',
  !t51Snapshot.content.includes('T-51 私有正文：用于确认快照与摘要都不会自动公开这段原文。')
  && !t51Snapshot.content.includes('T-51 待办正文：需要后续跟进。')
  && t51Snapshot.summaryCandidateId === null);
const t51RepeatedArchive = await call(W1, 'session.set_archived', { session_id: t51Sid, archived: true });
check('repeated archive requests keep the same single snapshot',
  t51RepeatedArchive.snapshot.id === t51Snapshot.id && t51RepeatedArchive.snapshot.createdAt === t51Snapshot.createdAt
  && t51RepeatedArchive.snapshotCreated === false);

const legacySid = 'session-t51-legacy';
const legacyAgent = fakeAgent(legacySid);
sessionWorkspace.set(legacySid, W1);
await call(W1, 'session.turn', { messages: [{ id: 'ut51-legacy', text: 'T-51 旧归档补录测试' }], turn: 1 }, legacyAgent);
const legacyNote = await call(W1, 'session.add_memory', {
  session_id: legacySid,
  title: 'T-51 旧归档私有标题',
  content: 'T-51 旧归档私有正文：摘要不得复制这段原文。',
  kind: 'finding',
}, legacyAgent);
await call(W1, 'session.add_memory', {
  session_id: legacySid,
  title: 'T-51 旧归档待办',
  content: 'T-51 旧归档待办正文：后续处理。',
  kind: 'todo',
}, legacyAgent);
state = await store.loadState(W1.id);
const legacyRecRaw = state.sessionRecords.find((r) => r.id === legacySid);
legacyRecRaw.archivedAt = '2026-01-01T00:00:00.000Z';
legacyRecRaw.archiveSnapshot = null;
await store.saveState(state);
const legacyArchiveAgain = await call(W1, 'session.set_archived', { session_id: legacySid, archived: true });
check('old archived sessions are not auto-backfilled by repeated archive notifications',
  legacyArchiveAgain.snapshot === null && legacyArchiveAgain.snapshotCreated === false,
  { snapshot: legacyArchiveAgain.snapshot || null });
await expectError('archive summary proposal requires a snapshot first',
  () => call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent), 'session/snapshot-required');
const legacyBackfill = await call(W1, 'session.backfill_archive_snapshot', { session_id: legacySid }, legacyAgent);
check('old archived sessions support on-demand snapshot backfill with no candidate created',
  legacyBackfill.created === true && legacyBackfill.snapshot.source === 'backfill'
  && legacyBackfill.snapshot.sourceLabel === '按需补录' && legacyBackfill.snapshot.createdAt !== '2026-01-01T00:00:00.000Z'
  && legacyBackfill.snapshot.content.includes('T-51 旧归档私有标题')
  && !legacyBackfill.snapshot.content.includes('T-51 旧归档私有正文：摘要不得复制这段原文。')
  && legacyBackfill.snapshot.summaryCandidateId === null);
const backfillCountBefore = (await store.loadState(W1.id)).memories.length;
const legacyBackfillAgain = await call(W1, 'session.backfill_archive_snapshot', { session_id: legacySid }, legacyAgent);
check('reopening and repeating backfill returns the same snapshot and creates no candidate',
  legacyBackfillAgain.already === true && legacyBackfillAgain.snapshot.id === legacyBackfill.snapshot.id
  && (await store.loadState(W1.id)).memories.length === backfillCountBefore);
const legacyPreviewProposed = await call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent);
state = await store.loadState(W1.id);
const legacySnapshotAfter = state.sessionRecords.find((r) => r.id === legacySid).archiveSnapshot;
check('archive summary preview creates an editable-style candidate from source index and approved conclusions only',
  legacyPreviewProposed.already === false && legacyPreviewProposed.memory.status === 'candidate'
  && legacyPreviewProposed.memory.kind === 'summary' && legacyPreviewProposed.memory.title.startsWith('会话归档摘要：')
  && legacyPreviewProposed.memory.content.includes('## 来源索引') && legacyPreviewProposed.memory.content.includes('归档快照 ' + legacyBackfill.snapshot.id)
  && !legacyPreviewProposed.memory.content.includes('T-51 旧归档私有正文：摘要不得复制这段原文。')
  && !legacyPreviewProposed.memory.content.includes('T-51 旧归档待办正文：后续处理。')
  && legacyPreviewProposed.memory.tags.includes('会话归档摘要')
  && legacySnapshotAfter.summaryCandidateId === legacyPreviewProposed.memory.id
  && legacySnapshotAfter.content === legacyBackfill.snapshot.content,
  legacyPreviewProposed);
const candidateCountBeforeSummaryRetry = state.memories.filter((m) => m.status === 'candidate').length;
const legacySummaryAgain = await call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent);
check('a second archive summary proposal returns the same candidate instead of creating another',
  legacySummaryAgain.already === true && legacySummaryAgain.memory.id === legacyPreviewProposed.memory.id
  && (await store.loadState(W1.id)).memories.filter((m) => m.status === 'candidate').length === candidateCountBeforeSummaryRetry);
await call(W1, 'memory.confirm', { id: legacyPreviewProposed.memory.id });
const confirmedArchiveSummary = await call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent);
check('archive summary proposal reads back the project memory current status after confirmation',
  confirmedArchiveSummary.already === true && confirmedArchiveSummary.memory.id === legacyPreviewProposed.memory.id
  && confirmedArchiveSummary.memory.status === 'active');
await call(W1, 'memory.archive', { id: legacyPreviewProposed.memory.id });
const archivedSummaryStatus = await call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent);
await call(W1, 'memory.restore', { id: legacyPreviewProposed.memory.id });
const restoredSummaryStatus = await call(W1, 'session.propose_archive_summary', { session_id: legacySid }, legacyAgent);
check('archive summary link always resolves the current memory state (archived then restored)',
  archivedSummaryStatus.memory.status === 'archived' && restoredSummaryStatus.memory.status === 'active');

const taskStatusBeforeRestore = (await store.loadState(W1.id)).tasks.find((t) => t.id === baseTask.task.id).status;
const legacyRestore = await call(W1, 'session.restore', { session_id: legacySid }, legacyAgent);
state = await store.loadState(W1.id);
const legacyAfterRestore = state.sessionRecords.find((r) => r.id === legacySid);
check('restoring a session only restores availability and keeps snapshot, candidate state and related tasks intact',
  legacyRestore.session.archivedAt === null && legacyAfterRestore.archivedAt === null
  && legacyAfterRestore.archiveSnapshot && legacyAfterRestore.archiveSnapshot.id === legacyBackfill.snapshot.id
  && legacyAfterRestore.archiveSnapshot.summaryCandidateId === legacyPreviewProposed.memory.id
  && state.tasks.find((t) => t.id === baseTask.task.id).status === taskStatusBeforeRestore
  && state.memories.find((m) => m.id === legacyPreviewProposed.memory.id).status === 'active'
  && state.sessionMemories.some((m) => m.id === legacyNote.memory.id),
  legacyAfterRestore);
await expectError('an agent cannot backfill another session snapshot',
  () => call(W1, 'session.backfill_archive_snapshot', { session_id: legacySid }, agent1), 'session/other-session');
await expectError('an agent cannot propose an archive summary for another session',
  () => call(W1, 'session.propose_archive_summary', { session_id: legacySid }, agent1), 'session/other-session');
await expectError('an agent cannot restore another session',
  () => call(W1, 'session.restore', { session_id: legacySid }, agent1), 'session/other-session');
const otherBriefT51 = await call(W1, 'session.turn', { messages: [{ id: 'ut51-other', text: '看看有没有别的会话私有内容。' }], turn: 12 }, agent1);
check('other sessions do not receive private archive memory content through the brief',
  !otherBriefT51.brief.includes('T-51 旧归档私有正文') && !otherBriefT51.brief.includes('T-51 私有正文'));

// ---------------------------------------------------------------- T-53 C4 permission/index/read-only review fixes
check('session archive syncs the real host archive list and restore removes it',
  t51Archived.hostSynced === true && W1.archivedSessionIds.includes(t51Sid)
  && legacyRestore.hostSynced === true && !W1.archivedSessionIds.includes(legacySid));
check('archive summary preview does not copy private todo titles into the pending section',
  !legacyPreviewProposed.memory.content.includes('T-51 旧归档待办')
  && !legacyPreviewProposed.memory.content.includes('T-51 待办标题')
  && legacyPreviewProposed.memory.content.includes('## 遗留与边界'));
const offlineSid = 'session-offline-sample-c4';
const offlineAgent = fakeAgent(offlineSid);
await call(W1, 'session.turn', { messages: [{ id: 'u-offline-c4', text: '纯台账离线样本' }], turn: 1 }, offlineAgent);
sessionWorkspace.delete(offlineSid);
const offlineArchive = await call(W1, 'session.set_archived', { session_id: offlineSid, archived: true });
check('ledger-only samples do not claim a DSH host archive sync',
  offlineArchive.hostSynced === false && !W1.archivedSessionIds.includes(offlineSid)
  && Boolean(offlineArchive.snapshot) && Boolean(offlineArchive.session.archivedAt), offlineArchive);

const c4Sid = 'session-c4-owner';
const c4Agent = fakeAgent(c4Sid);
await call(W1, 'session.turn', { messages: [{ id: 'u-c4', text: 'C4 权限隔离样本' }], turn: 1 }, c4Agent);
const c4Private = await call(W1, 'session.add_memory', {
  session_id: c4Sid, title: 'C4-PRIVATE-TITLE', content: 'C4-PRIVATE-BODY 私有正文', kind: 'decision',
}, c4Agent);
const c4Candidate = await call(W1, 'session.propose_memory', {
  id: c4Private.memory.id, title: 'C4-CANDIDATE-TITLE', content: 'C4-CANDIDATE-BODY 候选正文', kind: 'convention',
}, c4Agent);
const c4Active = await call(W1, 'memory.remember', {
  kind: 'decision', title: 'C4-PUBLIC-ACTIVE', content: 'C4-PUBLIC-ACTIVE-BODY 已生效结论',
}, c4Agent);
const c4OtherEvents = await service.board(agent2, { view: 'events', level: 'all', limit: 500 });
const c4OwnerEvents = await service.board(c4Agent, { view: 'events', level: 'all', limit: 500 });
const c4OtherEventsJson = JSON.stringify(c4OtherEvents.events || []);
const c4OwnerEventsJson = JSON.stringify(c4OwnerEvents.events || []);
check('C4: private session-memory and derived-candidate events are redacted for other sessions but kept for the author',
  !c4OtherEventsJson.includes('C4-PRIVATE-TITLE') && !c4OtherEventsJson.includes('C4-PRIVATE-BODY')
  && !c4OtherEventsJson.includes('C4-CANDIDATE-TITLE') && !c4OtherEventsJson.includes('C4-CANDIDATE-BODY')
  && c4OwnerEventsJson.includes('C4-PRIVATE-TITLE') && c4OwnerEventsJson.includes('C4-CANDIDATE-TITLE'),
  { other: c4OtherEventsJson.slice(-1200), ownerLength: c4OwnerEventsJson.length });
const c4SharedNote = await call(W1, 'session.add_memory', {
  title: 'C4-SHARE-EVENT-TITLE', content: 'C4-SHARE-EVENT-BODY 待确认共享正文', kind: 'finding',
}, agent1);
await call(W1, 'session.share_memory', { id: c4SharedNote.memory.id, task_id: aTask.task.id, needs_confirmation: true }, agent1);
const c4ShareEventsOther = JSON.stringify((await service.board(agent2, { view: 'task', id: aTask.task.id })).events || []);
const c4ShareEventsOwner = JSON.stringify((await service.board(agent1, { view: 'task', id: aTask.task.id })).events || []);
check('C4: events for a private note shared to a task hide pending content from other collaborators while the author keeps access',
  !c4ShareEventsOther.includes('C4-SHARE-EVENT-BODY') && !c4ShareEventsOther.includes('C4-SHARE-EVENT-TITLE')
  && c4ShareEventsOther.includes('共享笔记状态：待确认；正文对当前会话不可见。')
  && c4ShareEventsOwner.includes('C4-SHARE-EVENT-BODY'),
  { other: c4ShareEventsOther.slice(-900) });
const c4OtherSummary = await service.board(agent2, { view: 'summary' });
const c4OwnerSummary = await service.board(c4Agent, { view: 'summary' });
const c4OtherSummaryJson = JSON.stringify(c4OtherSummary);
check('C4: another session cannot read an unconfirmed candidate through the board summary or inbox and cannot open its detail',
  !c4OtherSummaryJson.includes('C4-CANDIDATE-TITLE') && !c4OtherSummaryJson.includes('C4-CANDIDATE-BODY')
  && !(c4OtherSummary.inbox?.items || []).some((item) => item.kind === 'candidate' && item.memoryId === c4Candidate.memory.id)
  && (c4OwnerSummary.inbox?.items || []).some((item) => item.kind === 'candidate' && item.memoryId === c4Candidate.memory.id)
  && (c4OwnerSummary.memories || []).some((m) => m.id === c4Candidate.memory.id)
  && JSON.stringify(c4OwnerSummary.memories || []).includes('C4-CANDIDATE-TITLE'),
  { other: c4OtherSummaryJson.slice(-800) });
await expectError('C4: another session cannot open an unconfirmed candidate memory by id',
  () => service.board(agent2, { view: 'memory', id: c4Candidate.memory.id }), 'memory/candidate-forbidden');
const c4MemoryTool = toolDefs.find((definition) => definition.name === 'hub_memory');
const c4HistoryTool = toolDefs.find((definition) => definition.name === 'hub_history');
const c4MemoryOther = JSON.parse(await c4MemoryTool.execute({ action: 'search', query: 'C4-CANDIDATE' }, { agent: agent2 }));
const c4MemoryOwner = JSON.parse(await c4MemoryTool.execute({ action: 'search', query: 'C4-CANDIDATE' }, { agent: c4Agent }));
check('C4: hub_memory search hides an unconfirmed candidate from other sessions and keeps it for its source session',
  !JSON.stringify(c4MemoryOther).includes('C4-CANDIDATE') && JSON.stringify(c4MemoryOwner).includes('C4-CANDIDATE-TITLE'),
  { other: c4MemoryOther, ownerMatched: JSON.stringify(c4MemoryOwner).includes('C4-CANDIDATE-TITLE') });
const c4MemoryTask = await call(W1, 'task.create', { title: 'C4 任务派生记忆样本' }, agent1);
await call(W1, 'task.claim', { id: c4MemoryTask.task.id }, agent1);
state = await store.loadState(W1.id);
const c4MemoryTaskRaw = state.tasks.find((task) => task.id === c4MemoryTask.task.id);
c4MemoryTaskRaw.memoryRefs = {
  cited: [c4Candidate.memory.id, c4Active.memory.id],
  produced: [c4Candidate.memory.id, c4Active.memory.id],
};
await store.saveState(state);
const c4OtherTaskView = await service.board(agent2, { view: 'task', id: c4MemoryTask.task.id });
const c4OwnerTaskView = await service.board(c4Agent, { view: 'task', id: c4MemoryTask.task.id });
check('C4: task detail cited/produced memories hide unconfirmed candidate title and body from other sessions while approved memory remains visible',
  !JSON.stringify(c4OtherTaskView).includes('C4-CANDIDATE-TITLE')
  && !JSON.stringify(c4OtherTaskView).includes('C4-CANDIDATE-BODY')
  && JSON.stringify(c4OtherTaskView).includes('C4-PUBLIC-ACTIVE')
  && JSON.stringify(c4OwnerTaskView).includes('C4-CANDIDATE-TITLE'),
  { other: c4OtherTaskView.citedMemories, owner: c4OwnerTaskView.citedMemories });
await expectError('C4: a non-source session cannot edit a hidden unconfirmed candidate',
  () => call(W1, 'memory.edit', { id: c4Candidate.memory.id, title: '越权编辑' }, agent2), 'memory/candidate-forbidden');
await expectError('C4: a non-source session cannot archive a hidden unconfirmed candidate',
  () => call(W1, 'memory.archive', { id: c4Candidate.memory.id }, agent2), 'memory/candidate-forbidden');
await call(W1, 'memory.archive', { id: c4Candidate.memory.id });
await expectError('C4: a non-source session cannot restore a hidden archived candidate',
  () => call(W1, 'memory.restore', { id: c4Candidate.memory.id }, agent2), 'memory/candidate-forbidden');
await call(W1, 'memory.restore', { id: c4Candidate.memory.id });
await expectError('C4: an agent session cannot confirm a project candidate; activation stays with the user',
  () => call(W1, 'memory.confirm', { id: c4Candidate.memory.id }, c4Agent), 'memory/user-only');
await expectError('C4: an agent session cannot bypass user confirmation with direct supersede',
  () => call(W1, 'memory.supersede', { id: c4Candidate.memory.id, content: '越权替代' }, c4Agent), 'memory/user-only');
const originalGetForC4 = ctx.get;
ctx.get = (name) => (name === 'sessionSearch'
  ? {
      search: async () => ({
        complete: true, hasMore: false,
        items: [
          {
            sessionId: c4Sid, title: 'C4 hit', cwd: tempRoot,
            match: {
              field: 'tool-call',
              snippet: '工具调用参数：' + c4Private.memory.content + ' / ' + c4Candidate.memory.content,
              highlights: [c4Candidate.memory.title], time: '2027-01-01T01:00:00.000Z', seq: 1,
            },
          },
          {
            sessionId: s2, title: 'S2 own hit', cwd: tempRoot,
            match: {
              field: 'prompt', snippet: 'agent2 自己的公开检索片段', highlights: [], time: '2027-01-01T01:01:00.000Z', seq: 2,
            },
          },
        ],
      }),
    }
  : originalGetForC4(name));
try {
  const c4HistoryOther = JSON.parse(await c4HistoryTool.execute({ query: 'C4' }, { agent: agent2 }));
  const c4HistoryOwner = JSON.parse(await c4HistoryTool.execute({ query: 'C4' }, { agent: c4Agent }));
  const c4HistoryOtherJson = JSON.stringify(c4HistoryOther);
  const c4HistoryOwnerJson = JSON.stringify(c4HistoryOwner);
  check('C4: hub_history passes the viewer session and filters derived candidate memory titles in search relations',
    c4HistoryOtherJson.includes('C4-PUBLIC-ACTIVE') && !c4HistoryOtherJson.includes('C4-CANDIDATE')
    && c4HistoryOwnerJson.includes('C4-CANDIDATE-TITLE')
    && c4HistoryOther.items?.[0]?.relations?.memories?.some((m) => m.id === c4Active.memory.id)
    && !(c4HistoryOther.items?.[0]?.relations?.memories || []).some((m) => m.id === c4Candidate.memory.id),
    { other: c4HistoryOther, owner: c4HistoryOwner });
  const c4HistoryOwnOther = (c4HistoryOther.items || []).find((item) => item.sessionId === s2);
  const c4HistoryOwnOwner = (c4HistoryOwner.items || []).find((item) => item.sessionId === c4Sid);
  check('C4: hub_history withholds cross-session raw snippets and original-location coordinates from Agent viewers, while their own session hit remains visible',
    c4HistoryOther.items?.[0]?.match?.snippet === '[跨会话原文已按权限隐藏；请在对应会话中查看]'
    && c4HistoryOther.items?.[0]?.match?.field === 'redacted'
    && c4HistoryOther.items?.[0]?.match?.seq === null && c4HistoryOther.items?.[0]?.match?.time === null
    && !c4HistoryOtherJson.includes('C4-PRIVATE-BODY') && !c4HistoryOtherJson.includes('C4-CANDIDATE-BODY')
    && Array.isArray(c4HistoryOther.items?.[0]?.match?.highlights) && c4HistoryOther.items[0].match.highlights.length === 0
    && c4HistoryOwnOther?.match?.snippet === 'agent2 自己的公开检索片段'
    && c4HistoryOwnOwner?.match?.snippet?.includes('C4-PRIVATE-BODY')
    && c4HistoryOwnOwner?.match?.seq === 1,
    { otherMatch: c4HistoryOther.items?.[0]?.match, ownOther: c4HistoryOwnOther?.match, ownerMatch: c4HistoryOwnOwner?.match });
} finally {
  ctx.get = originalGetForC4;
}
const originalArchiveSession = ctx.workspaceRegistry.archiveSession;
const originalUnarchiveSession = ctx.workspaceRegistry.unarchiveSession;
const archiveFailSid = 'session-archive-fail-c4';
const archiveFailAgent = fakeAgent(archiveFailSid);
await call(W1, 'session.turn', { messages: [{ id: 'u-archive-fail', text: '归档失败分支样本' }], turn: 1 }, archiveFailAgent);
ctx.workspaceRegistry.archiveSession = async () => { throw new Error('archive write failed'); };
await expectError('T-53: host archive failure leaves the Hub ledger and snapshot unchanged',
  () => call(W1, 'session.set_archived', { session_id: archiveFailSid, archived: true }), 'session/host-archive-failed');
state = await store.loadState(W1.id);
let archiveFailRec = state.sessionRecords.find((rec) => rec.id === archiveFailSid);
check('T-53: after host archive failure the session is still unarchived with no snapshot in the Hub',
  !archiveFailRec.archivedAt && !archiveFailRec.archiveSnapshot && !W1.archivedSessionIds.includes(archiveFailSid),
  archiveFailRec);
ctx.workspaceRegistry.archiveSession = originalArchiveSession;
await call(W1, 'session.set_archived', { session_id: archiveFailSid, archived: true });
ctx.workspaceRegistry.unarchiveSession = async () => { throw new Error('restore write failed'); };
await expectError('T-53: host restore failure leaves the Hub ledger archived',
  () => call(W1, 'session.restore', { session_id: archiveFailSid }), 'session/host-restore-failed');
state = await store.loadState(W1.id);
archiveFailRec = state.sessionRecords.find((rec) => rec.id === archiveFailSid);
check('T-53: after host restore failure the Hub keeps the archived marker and preserved snapshot, matching the host list',
  Boolean(archiveFailRec.archivedAt) && Boolean(archiveFailRec.archiveSnapshot) && W1.archivedSessionIds.includes(archiveFailSid),
  archiveFailRec);
ctx.workspaceRegistry.unarchiveSession = originalUnarchiveSession;
const unarchivingHandler = (eventHandlers.get('workspace/session-unarchiving') || [])[0];
check('T-53: the pre-restore event has a reconciliation handler instead of clearing the ledger immediately',
  typeof unarchivingHandler === 'function');
if (typeof unarchivingHandler === 'function') {
  await unarchivingHandler({ sessionId: archiveFailSid });
  await new Promise((resolve) => setTimeout(resolve, 80));
  state = await store.loadState(W1.id);
  archiveFailRec = state.sessionRecords.find((rec) => rec.id === archiveFailSid);
  check('T-53: a pre-restore event while the host still reports archived leaves the Hub archived with its snapshot',
    Boolean(archiveFailRec.archivedAt) && Boolean(archiveFailRec.archiveSnapshot) && W1.archivedSessionIds.includes(archiveFailSid));
  // Simulate DSH's own successful unarchive: the durable host list drops the id,
  // and the deferred reconciliation must then clear the Hub ledger and keep the snapshot.
  const hostIndex = W1.archivedSessionIds.indexOf(archiveFailSid);
  if (hostIndex >= 0) W1.archivedSessionIds.splice(hostIndex, 1);
  await new Promise((resolve) => setTimeout(resolve, 320));
  state = await store.loadState(W1.id);
  archiveFailRec = state.sessionRecords.find((rec) => rec.id === archiveFailSid);
  const restoredEvents = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === archiveFailSid);
  check('T-53: after a DSH-originated restore becomes durable, the Hub ledger is reconciled to unarchived while the snapshot stays',
    !archiveFailRec.archivedAt && Boolean(archiveFailRec.archiveSnapshot && archiveFailRec.archiveSnapshot.id)
    && !W1.archivedSessionIds.includes(archiveFailSid) && restoredEvents.length === 1,
    { rec: archiveFailRec.archivedAt, restoredEvents: restoredEvents.length });

  // Slow host restore: the durable archive set may change well after 1.51s.
  const slowSid = 'session-slow-restore-c4';
  const slowAgent = fakeAgent(slowSid);
  await call(W1, 'session.turn', { messages: [{ id: 'u-slow-restore', text: '慢恢复样本' }], turn: 1 }, slowAgent);
  await call(W1, 'session.set_archived', { session_id: slowSid, archived: true });
  await unarchivingHandler({ sessionId: slowSid });
  await new Promise((resolve) => setTimeout(resolve, 1600));
  state = await store.loadState(W1.id);
  let slowRec = state.sessionRecords.find((rec) => rec.id === slowSid);
  check('T-53: a host restore still pending after 1.6s leaves the Hub archived with its snapshot',
    Boolean(slowRec.archivedAt) && W1.archivedSessionIds.includes(slowSid) && Boolean(slowRec.archiveSnapshot));
  const slowIndex = W1.archivedSessionIds.indexOf(slowSid);
  if (slowIndex >= 0) W1.archivedSessionIds.splice(slowIndex, 1);
  await new Promise((resolve) => setTimeout(resolve, 900));
  state = await store.loadState(W1.id);
  slowRec = state.sessionRecords.find((rec) => rec.id === slowSid);
  const slowRestoredEvents = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === slowSid);
  check('T-53: a host restore that becomes durable after 1.6s is reconciled later with one restored event and the snapshot retained',
    !slowRec.archivedAt && Boolean(slowRec.archiveSnapshot) && !W1.archivedSessionIds.includes(slowSid)
    && slowRestoredEvents.length === 1,
    { rec: slowRec.archivedAt, restoredEvents: slowRestoredEvents.length });

  // Even when no unarchive event/timer reaches completion, normal state refresh
  // reconciles against the durable host archive set.
  const refreshSid = 'session-refresh-restore-c4';
  const refreshAgent = fakeAgent(refreshSid);
  await call(W1, 'session.turn', { messages: [{ id: 'u-refresh-restore', text: '刷新对账样本' }], turn: 1 }, refreshAgent);
  await call(W1, 'session.set_archived', { session_id: refreshSid, archived: true });
  const refreshIndex = W1.archivedSessionIds.indexOf(refreshSid);
  if (refreshIndex >= 0) W1.archivedSessionIds.splice(refreshIndex, 1);
  await service.getFullState(W1.id);
  state = await store.loadState(W1.id);
  const refreshRec = state.sessionRecords.find((rec) => rec.id === refreshSid);
  const refreshRestoredEvents = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === refreshSid);
  check('T-53: normal state refresh reconciles a slow host restore from archivedSessionIds without losing the snapshot',
    !refreshRec.archivedAt && Boolean(refreshRec.archiveSnapshot && refreshRec.archiveSnapshot.id)
    && refreshRestoredEvents.length === 1,
    { rec: refreshRec.archivedAt, restoredEvents: refreshRestoredEvents.length });

  // Concurrent case: A is already restored in DSH while B is being restored
  // through the Hub and the host call is slow. A read-side reconciliation must
  // not run outside the workspace lock and save an old snapshot over B, nor
  // allow B's action to roll A back and duplicate A's restored event.
  const overlapA = 'session-overlap-a-c4';
  const overlapB = 'session-overlap-b-c4';
  const overlapAgentA = fakeAgent(overlapA);
  const overlapAgentB = fakeAgent(overlapB);
  await call(W1, 'session.turn', { messages: [{ id: 'u-overlap-a', text: '并发对账 A' }], turn: 1 }, overlapAgentA);
  await call(W1, 'session.turn', { messages: [{ id: 'u-overlap-b', text: '并发对账 B' }], turn: 1 }, overlapAgentB);
  await call(W1, 'session.set_archived', { session_id: overlapA, archived: true });
  await call(W1, 'session.set_archived', { session_id: overlapB, archived: true });
  const overlapAIndex = W1.archivedSessionIds.indexOf(overlapA);
  if (overlapAIndex >= 0) W1.archivedSessionIds.splice(overlapAIndex, 1);
  let releaseOverlapB;
  const overlapGate = new Promise((resolve) => { releaseOverlapB = resolve; });
  ctx.workspaceRegistry.unarchiveSession = async (id) => {
    if (id === overlapB) {
      await overlapGate;
      const idx = W1.archivedSessionIds.indexOf(id);
      if (idx >= 0) W1.archivedSessionIds.splice(idx, 1);
      return { archivedSessionIds: [...W1.archivedSessionIds] };
    }
    return originalUnarchiveSession(id);
  };
  const bRestorePromise = call(W1, 'session.restore', { session_id: overlapB });
  await new Promise((resolve) => setTimeout(resolve, 30));
  const overlapRefreshPromise = service.getFullState(W1.id);
  await new Promise((resolve) => setTimeout(resolve, 30));
  releaseOverlapB();
  await Promise.all([bRestorePromise, overlapRefreshPromise]);
  ctx.workspaceRegistry.unarchiveSession = originalUnarchiveSession;
  state = await store.loadState(W1.id);
  let overlapARec = state.sessionRecords.find((rec) => rec.id === overlapA);
  let overlapBRec = state.sessionRecords.find((rec) => rec.id === overlapB);
  let overlapRestoredA = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === overlapA);
  let overlapRestoredB = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === overlapB);
  check('T-53: overlapping host restore and read reconciliation serialize without rollback or duplicate restored events',
    !overlapARec.archivedAt && !overlapBRec.archivedAt
    && Boolean(overlapARec.archiveSnapshot && overlapARec.archiveSnapshot.id)
    && Boolean(overlapBRec.archiveSnapshot && overlapBRec.archiveSnapshot.id)
    && overlapRestoredA.length === 1 && overlapRestoredB.length === 1,
    { a: overlapARec.archivedAt, b: overlapBRec.archivedAt, restoredA: overlapRestoredA.length, restoredB: overlapRestoredB.length });
  await service.getFullState(W1.id);
  state = await store.loadState(W1.id);
  overlapARec = state.sessionRecords.find((rec) => rec.id === overlapA);
  overlapBRec = state.sessionRecords.find((rec) => rec.id === overlapB);
  overlapRestoredA = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === overlapA);
  overlapRestoredB = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === overlapB);
  check('T-53: a repeated refresh after the overlapping restore keeps both entries restored and neither restored event is rewritten',
    !overlapARec.archivedAt && !overlapBRec.archivedAt
    && overlapRestoredA.length === 1 && overlapRestoredB.length === 1,
    { restoredA: overlapRestoredA.length, restoredB: overlapRestoredB.length });

  // Timed bridge callback + read reconciliation + B's slow Hub restore.
  // A's pre-restore event schedules the real 60ms reconciliation timer while
  // the host still lists A as archived. B then takes the workspace lock; A is
  // removed from the host list and the UI refresh queues behind B. When the
  // timer fires, the bridge sees the stale Hub state and queues its restore
  // behind the refresh; releasing B must still leave A with exactly one
  // restored event (no second bridge-written audit entry).
  const bridgeA = 'session-overlap-bridge-a-c4';
  const bridgeB = 'session-overlap-bridge-b-c4';
  const bridgeAgentA = fakeAgent(bridgeA);
  const bridgeAgentB = fakeAgent(bridgeB);
  await call(W1, 'session.turn', { messages: [{ id: 'u-bridge-a', text: '计时桥接 A' }], turn: 1 }, bridgeAgentA);
  await call(W1, 'session.turn', { messages: [{ id: 'u-bridge-b', text: '计时桥接 B' }], turn: 1 }, bridgeAgentB);
  await call(W1, 'session.set_archived', { session_id: bridgeA, archived: true });
  await call(W1, 'session.set_archived', { session_id: bridgeB, archived: true });
  let releaseBridgeB;
  const bridgeGate = new Promise((resolve) => { releaseBridgeB = resolve; });
  ctx.workspaceRegistry.unarchiveSession = async (id) => {
    if (id === bridgeB) {
      await bridgeGate;
      const idx = W1.archivedSessionIds.indexOf(id);
      if (idx >= 0) W1.archivedSessionIds.splice(idx, 1);
      return { archivedSessionIds: [...W1.archivedSessionIds] };
    }
    return originalUnarchiveSession(id);
  };
  const bridgeBInit = await store.loadState(W1.id);
  const bridgeAInit = bridgeBInit.sessionRecords.find((rec) => rec.id === bridgeA);
  const bridgeBInitRec = bridgeBInit.sessionRecords.find((rec) => rec.id === bridgeB);
  const bridgeBInitEventsBefore = bridgeBInit.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === bridgeB).length;
  const bridgeRestorePromise = call(W1, 'session.restore', { session_id: bridgeB });
  await new Promise((resolve) => setTimeout(resolve, 20));
  // Schedule the real pre-restore handler while the host still lists A as archived.
  unarchivingHandler({ sessionId: bridgeA });
  const bridgeAIndex = W1.archivedSessionIds.indexOf(bridgeA);
  if (bridgeAIndex >= 0) W1.archivedSessionIds.splice(bridgeAIndex, 1);
  // Queue the read-side reconciliation behind B, then let the 60ms timer fire.
  const bridgeRefreshPromise = service.getFullState(W1.id);
  await new Promise((resolve) => setTimeout(resolve, 110));
  releaseBridgeB();
  await Promise.all([bridgeRestorePromise, bridgeRefreshPromise]);
  // Allow the bridge action already queued behind the refresh to finish.
  await new Promise((resolve) => setTimeout(resolve, 120));
  ctx.workspaceRegistry.unarchiveSession = originalUnarchiveSession;
  state = await store.loadState(W1.id);
  let bridgeARec = state.sessionRecords.find((rec) => rec.id === bridgeA);
  let bridgeBRec = state.sessionRecords.find((rec) => rec.id === bridgeB);
  let bridgeRestoredA = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === bridgeA);
  let bridgeRestoredB = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === bridgeB);
  const bridgeAEventId = bridgeRestoredA[0]?.id;
  const bridgeBEventId = bridgeRestoredB[0]?.id;
  check('T-53: a timed bridge restore queued behind a refresh and B restore writes only one restored event for each session',
    !bridgeARec.archivedAt && !bridgeBRec.archivedAt
    && bridgeARec.archiveSnapshot?.id === bridgeAInit.archiveSnapshot?.id
    && bridgeBRec.archiveSnapshot?.id === bridgeBInitRec.archiveSnapshot?.id
    && bridgeRestoredA.length === 1 && bridgeRestoredB.length === 1
    && bridgeBInitEventsBefore === 0,
    { a: bridgeARec.archivedAt, b: bridgeBRec.archivedAt, restoredA: bridgeRestoredA.length, restoredB: bridgeRestoredB.length });
  await service.getFullState(W1.id);
  state = await store.loadState(W1.id);
  bridgeARec = state.sessionRecords.find((rec) => rec.id === bridgeA);
  bridgeBRec = state.sessionRecords.find((rec) => rec.id === bridgeB);
  bridgeRestoredA = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === bridgeA);
  bridgeRestoredB = state.events.filter((ev) => ev.type === 'session' && ev.action === 'restored' && ev.sessionId === bridgeB);
  check('T-53: after a timed bridge overlap the restored event IDs stay stable and snapshots remain unchanged',
    !bridgeARec.archivedAt && !bridgeBRec.archivedAt
    && bridgeRestoredA.length === 1 && bridgeRestoredB.length === 1
    && bridgeRestoredA[0]?.id === bridgeAEventId && bridgeRestoredB[0]?.id === bridgeBEventId
    && bridgeARec.archiveSnapshot?.id === bridgeAInit.archiveSnapshot?.id
    && bridgeBRec.archiveSnapshot?.id === bridgeBInitRec.archiveSnapshot?.id,
    { eventA: bridgeAEventId, eventB: bridgeBEventId, restoredA: bridgeRestoredA.length, restoredB: bridgeRestoredB.length });
}
const c4Task = await call(W1, 'task.create', { title: 'C4 归档只读任务' }, agent1);
await call(W1, 'task.claim', { id: c4Task.task.id }, agent1);
state = await store.loadState(W1.id);
const c4ArchivedTaskRaw = state.tasks.find((task) => task.id === c4Task.task.id);
c4ArchivedTaskRaw.status = 'done';
c4ArchivedTaskRaw.completedAt = new Date().toISOString();
c4ArchivedTaskRaw.archivedAt = new Date().toISOString();
await store.saveState(state);
await expectError('C4: an archived task rejects adding a shared note at the host',
  () => call(W1, 'task.add_note', { task_id: c4Task.task.id, content: '归档后不能写共享笔记' }, agent1), 'task/archived');
const c4ShareToArchived = await call(W1, 'session.add_memory', { content: 'C4 归档任务共享样本' }, agent1);
await expectError('C4: an archived task rejects sharing a private note at the host',
  () => call(W1, 'session.share_memory', { id: c4ShareToArchived.memory.id, task_id: c4Task.task.id }, agent1), 'task/archived');

const originalGetForTitles = ctx.get;
const originalHeadersForTitles = W1.getSessionHeaders;
W1.getSessionHeaders = () => [{ id: s1, origin: 'ordinary', cwd: tempRoot }];
ctx.get = (name) => (name === 'sessionQuery'
  ? { readTitleSnapshots: async (ids) => ids.map((id) => ({ sessionId: id, status: 'fulfilled', value: { title: { title: 'T-51 改名后的当前标题' } } })) }
  : originalGetForTitles(name));
const fullWithLiveTitle = await service.getFullState(W1.id);
const rawStateForTitle = await store.loadState(W1.id);
const viewRecForTitle = fullWithLiveTitle.state.sessionRecords.find((r) => r.id === s1);
const rawRecForTitle = rawStateForTitle.sessionRecords.find((r) => r.id === s1);
check('session title sync uses the current live title without rewriting the stored ledger title',
  viewRecForTitle.title === 'T-51 改名后的当前标题' && viewRecForTitle.currentTitle === 'T-51 改名后的当前标题'
  && viewRecForTitle.ledgerTitle === rawRecForTitle.title && rawRecForTitle.title !== 'T-51 改名后的当前标题',
  { view: viewRecForTitle.title, stored: rawRecForTitle.title, live: fullWithLiveTitle.sessions.find((s) => s.id === s1)?.title });
ctx.get = (name) => (name === 'sessionQuery'
  ? { readTitleSnapshots: async (ids) => ids.map((id) => ({ sessionId: id, status: 'fulfilled', value: { title: { title: '' } } })) }
  : originalGetForTitles(name));
const fullWithoutLiveTitle = await service.getFullState(W1.id);
const fallbackRecForTitle = fullWithoutLiveTitle.state.sessionRecords.find((r) => r.id === s1);
check('session title sync falls back to the ledger title when no current title is available',
  fallbackRecForTitle.title === rawRecForTitle.title && fallbackRecForTitle.currentTitle === rawRecForTitle.title);
W1.getSessionHeaders = originalHeadersForTitles;
ctx.get = originalGetForTitles;

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
