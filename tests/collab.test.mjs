import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-collab-'));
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
const iso = () => new Date().toISOString();

const W = {
  id: 'ws-collab-test',
  title: 'collaboration test workspace',
  defaultEnvironmentId: 'env-collab',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const sentMessages = [];
const toolDefs = [];
function fakeAgent(id, options = {}) {
  const agent = {
    id,
    sections: [],
    followup(message) { sentMessages.push({ id, message }); },
    session: { header: { origin: options.origin || null, isSeeded: false, cwd: tempRoot } },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agent1 = fakeAgent('session-collab-s1');
const agent2 = fakeAgent('session-collab-s2');
const agent3 = fakeAgent('session-collab-s3');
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
    create: async () => ({ sessionId: 'session-collab-unused' }),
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
const call = (action, payload = {}, agent = null) => service.handleAction(W.id, action, payload, agent ? { agent } : {});
const taskState = async (id) => {
  const state = await store.loadState(W.id);
  return { state, task: state.tasks.find((t) => t.id === id) };
};
const addTaskMemory = async (taskId, content) => {
  const state = await store.loadState(W.id);
  state.taskMemories.push({
    id: store.nextId(state, 'TM'),
    taskId,
    title: '测试任务记忆',
    content,
    details: null,
    finalizedAt: null,
    createdAt: iso(),
    updatedAt: iso(),
  });
  await store.saveState(state);
};

// ---------------------------------------------------------------- fixtures
const createdReq = await call('requirement.create', { title: '协同联调需求', description: '同需求会话应在候选里' });
const reqId = createdReq.requirement.id;
await call('requirement.confirm', { id: reqId });
await call('requirement.start', { id: reqId });

const madeT1 = await call('task.create', { title: '协同联调任务', description: '任务目标摘要：只应在接受前展示目标，不展示共享正文。', requirement_id: reqId }, agent1);
const t1 = madeT1.task.id;
await call('task.claim', { id: t1 }, agent1);
await call('task.add_note', { task_id: t1, content: 'SECRET-NOTE-T1：共享笔记正文不应在待回复时出现。' }, agent1);
await addTaskMemory(t1, 'SECRET-TASK-MEMORY-T1：任务记忆正文不应在待回复时出现。');

// s2 has an explicit read-only reference to T1/R1, and also executes a task under the same requirement.
const turn2 = await call('session.turn', { messages: [{ id: 'm-s2', text: `我先看一下 ${t1} 和 ${reqId} 的安排。` }], turn: 1 }, agent2);
check('a reference session gets read-only links to the task and requirement', turn2.recorded === 1 && turn2.brief.includes(t1), turn2.brief.slice(0, 300));
const madeT2 = await call('task.create', { title: '同需求另一任务', description: '供候选原因使用', requirement_id: reqId }, agent2);
const t2 = madeT2.task.id;
await call('task.claim', { id: t2 }, agent2);
await call('task.add_note', { task_id: t2, content: 'SECRET-NOTE-T2：第二任务共享笔记。' }, agent2);
await addTaskMemory(t2, 'SECRET-TASK-MEMORY-T2：第二任务记忆。');
await call('session.turn', { messages: [{ id: 'm-s3', text: '我稍后也可以参与协同吗？' }], turn: 1 }, agent3);

// ---------------------------------------------------------------- candidates
const candidates1 = await call('task.collaboration_candidates', { task_id: t1 }, agent1);
const candS2 = candidates1.candidates.find((c) => c.sessionId === 'session-collab-s2');
const candS3 = candidates1.candidates.find((c) => c.sessionId === 'session-collab-s3');
check('candidate discovery lists related sessions with reasons', Boolean(candS2) && Boolean(candS3) && candS2.reasons.some((r) => r.includes('同需求任务')) && candS2.reasons.some((r) => r.includes('显式关联')) && candS3.reasons.includes('同工作区会话'), candidates1.candidates);
check('candidate discovery excludes the current executor', !candidates1.candidates.some((c) => c.sessionId === 'session-collab-s1'));
check('collaboration tools expose invite, watch, response and exit actions', (() => {
  registerTools({ tools: ctx.tools, systemPrompt: { section: () => () => {} } }, service);
  const hubTask = toolDefs.find((d) => d.name === 'hub_task');
  const hubSession = toolDefs.find((d) => d.name === 'hub_session');
  return Boolean(hubTask) && Boolean(hubSession)
    && /invite_collaborator/.test(hubTask.description) && /watch_collaborator/.test(hubTask.description)
    && /accept_invite/.test(hubTask.description)
    && /accept_invite/.test(hubSession.description)
    && /decide autonomously whether to accept or decline/.test(hubTask.description)
    && /task-scoped read-only collaboration grant/.test(hubTask.description)
    && Boolean(hubTask.parameters.properties.invite_id) && Boolean(hubTask.parameters.properties.watch_id)
    && Boolean(hubSession.parameters.properties.invite_id) && Boolean(hubSession.parameters.properties.reason);
})(), toolDefs.map((d) => d.name));
const promptSource = fs.readFileSync(path.join(process.cwd(), 'host', 'index.js'), 'utf8');
check('system prompt explains invitation visibility, autonomous accept-or-decline without manual confirmation, and collaborator limits',
  promptSource.includes('AI 协同') && promptSource.includes('待回复期间只能看到任务标题')
  && promptSource.includes('根据任务标题、目标摘要、邀请原因与自身职责分析是否参与')
  && promptSource.includes('自主选择接受') && promptSource.includes('或拒绝')
  && promptSource.includes('无需等待用户在界面点击') && promptSource.includes('accept_invite') && promptSource.includes('decline_invite')
  && promptSource.includes('任务级只读协作授权') && promptSource.includes('不代表用户验收')
  && promptSource.includes('不要只向用户询问是否接受')
  && promptSource.includes('协同权限') && promptSource.includes('不能提交结果'));

// ---------------------------------------------------------------- invite with executor: no leak before accept
const invite1 = await call('task.invite_collaborator', { task_id: t1, session_id: 'session-collab-s2', reason: '需要一起核对导出日志与测试边界' }, agent1);
const inv1 = invite1.invite;
check('executor invite creates a pending invitation for the candidate', inv1?.status === 'pending' && inv1.sessionId === 'session-collab-s2' && inv1.reason.includes('测试边界') && invite1.watching === false, invite1);
const inviteNotice = sentMessages
  .filter((entry) => entry.id === 'session-collab-s2')
  .map((entry) => ((entry.message && entry.message.content) || []).map((part) => part.text || '').join('\n'))
  .find((text) => text.includes(inv1.id)) || '';
check('invitation notification lets the invitee session analyze and choose accept or decline on its own without waiting for a manual click',
  inviteNotice.includes('自行判断并回复')
  && inviteNotice.includes('根据任务标题、目标摘要、邀请原因与自身职责分析是否应参与')
  && inviteNotice.includes('自主选择：接受') && inviteNotice.includes('或拒绝')
  && inviteNotice.includes('无需等待用户在界面点击')
  && inviteNotice.includes('任务级只读协作授权') && inviteNotice.includes('不代表用户验收')
  && inviteNotice.includes('不会修改代码、提交结果或改变任务状态')
  && inviteNotice.includes(`hub_task action=accept_invite task_id=${t1} invite_id=${inv1.id}`)
  && inviteNotice.includes(`hub_task action=decline_invite task_id=${t1} invite_id=${inv1.id} reason="原因"`)
  && inviteNotice.includes('decline_invite') && inviteNotice.includes('不要只询问用户是否接受'),
  inviteNotice);
{
  const { state, task } = await taskState(t1);
  check('a pending invite does not add a collaborator or shared-content link yet', task.collaborators.length === 0 && !state.sessionLinks.some((l) => l.sessionId === 'session-collab-s2' && l.targetId === t1 && l.relation === 'collaborator'));
  check('inviting logs a key collaboration event', state.events.some((e) => e.action === 'collaboration-invited' && e.taskId === t1 && e.sessionId === 'session-collab-s2'));
  check('the workspace inbox surfaces the pending invitation', service.buildInbox(state).items.some((i) => i.kind === 'invite' && i.taskId === t1));
}
const pendingBrief = await call('session.turn', { messages: [{ id: 'm-s2-pending', text: '我收到了什么协同邀请？' }], turn: 2 }, agent2);
check('the invitee brief shows a pending invitation summary and reason', pendingBrief.brief.includes('待回复的协同邀请') && pendingBrief.brief.includes(inv1.id) && pendingBrief.brief.includes('任务目标摘要') && pendingBrief.brief.includes('测试边界'), pendingBrief.brief);
check('the invitee brief discloses neither shared notes nor task memory before accepting', !pendingBrief.brief.includes('SECRET-NOTE-T1') && !pendingBrief.brief.includes('SECRET-TASK-MEMORY-T1') && pendingBrief.brief.includes('接受前不展示共享笔记与任务记忆正文'), pendingBrief.brief);
const pendingTaskView = await service.board(agent2, { view: 'task', id: t1 });
check('a pending invitee task view is restricted to a minimal summary without shared content', pendingTaskView.restricted === true && pendingTaskView.task?.id === t1 && pendingTaskView.events?.length === 0 && !JSON.stringify(pendingTaskView).includes('SECRET-NOTE-T1') && !JSON.stringify(pendingTaskView).includes('SECRET-TASK-MEMORY-T1'), pendingTaskView);
const pendingRequirementView = await service.board(agent2, { view: 'requirement', id: reqId });
check('a pending invitee requirement view redacts restricted task content and events', !JSON.stringify(pendingRequirementView).includes('SECRET-NOTE-T1') && !JSON.stringify(pendingRequirementView).includes('SECRET-TASK-MEMORY-T1') && pendingRequirementView.tasks?.some((task) => task.id === t1 && task.restricted === true), pendingRequirementView);
const pendingSummary = await service.board(agent2, { view: 'summary' });
check('a pending invitee summary redacts restricted task compact data', !JSON.stringify(pendingSummary).includes('SECRET-NOTE-T1') && !JSON.stringify(pendingSummary).includes('SECRET-TASK-MEMORY-T1') && pendingSummary.tasks?.some((task) => task.id === t1 && task.restricted === true), pendingSummary);
const pendingEventsView = await service.board(agent2, { view: 'events', level: 'all', task_id: t1, limit: 200 });
check('a pending invitee event view omits restricted task note events', pendingEventsView.events?.length === 0 && !JSON.stringify(pendingEventsView).includes('SECRET-NOTE-T1'), pendingEventsView);
const collabStateForTm = await taskState(t1);
const tm1 = collabStateForTm.state.taskMemories.find((memory) => memory.taskId === t1);
await expectError('a pending invitee cannot read restricted task memory through the memory view', () => service.board(agent2, { view: 'memory', id: tm1.id }), 'task/memory-forbidden');
const memoryTool = toolDefs.find((definition) => definition.name === 'hub_memory');
const memorySearchBeforeAccept = JSON.parse(await memoryTool.execute({ action: 'search', query: 'SECRET' }, { agent: agent2 }));
check('hub_memory search hides task memories of restricted tasks before acceptance', !JSON.stringify(memorySearchBeforeAccept).includes('SECRET-TASK-MEMORY-T1') && !JSON.stringify(memorySearchBeforeAccept).includes('SECRET-NOTE-T1'), memorySearchBeforeAccept);
const timelineTool = toolDefs.find((definition) => definition.name === 'hub_timeline');
const timelineBeforeAccept = JSON.parse(await timelineTool.execute({ level: 'all', task_id: t1, limit: 200 }, { agent: agent2 }));
check('hub_timeline omits restricted task events containing shared notes', !JSON.stringify(timelineBeforeAccept).includes('SECRET-NOTE-T1') && !timelineBeforeAccept.events?.some((event) => event.taskId === t1), timelineBeforeAccept);
await expectError('a pending invitee cannot add a shared note', () => call('task.add_note', { task_id: t1, content: '越权笔记' }, agent2), 'task/note-forbidden');
await expectError('a pending invitee cannot share a private note to the task', async () => {
  const note = await call('session.add_memory', { content: '越权私有笔记', task_id: t1 }, agent2);
  await call('session.share_memory', { id: note.memory.id, task_id: t1 }, agent2);
}, 'task/note-forbidden');
const candAfterInvite = await call('task.collaboration_candidates', { task_id: t1 }, agent1);
check('a pending invitee is shown as invited, not as an available duplicate', candAfterInvite.candidates.find((c) => c.sessionId === 'session-collab-s2')?.status === 'invited' && candAfterInvite.candidates.find((c) => c.sessionId === 'session-collab-s2')?.inviteId === inv1.id, candAfterInvite.candidates);
await expectError('another session cannot accept an invitation addressed elsewhere', () => call('task.accept_invite', { task_id: t1, invite_id: inv1.id }, agent3), 'task/invite-forbidden');

// ---------------------------------------------------------------- accept: read shared content, add notes, cannot submit
const accepted = await call('task.accept_invite', { task_id: t1, invite_id: inv1.id }, agent2);
check('the invitee can accept and becomes a collaborator with invite provenance', accepted.invite?.status === 'accepted' && accepted.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s2' && c.mode === 'invite' && c.inviteId === inv1.id), accepted);
const acceptedTaskView = await service.board(agent2, { view: 'task', id: t1 });
const acceptedTaskMemoryView = await service.board(agent2, { view: 'memory', id: tm1.id });
check('after accepting, the collaborator regains the full task view and task memory', acceptedTaskView.restricted !== true && JSON.stringify(acceptedTaskView).includes('SECRET-NOTE-T1') && JSON.stringify(acceptedTaskMemoryView).includes('SECRET-TASK-MEMORY-T1'), { acceptedTaskView, acceptedTaskMemoryView });
const acceptedBrief = await call('session.turn', { messages: [{ id: 'm-s2-accepted', text: '接受后我该做什么？' }], turn: 3 }, agent2);
check('after accepting, the collaborator can see shared notes and task memory', acceptedBrief.brief.includes('SECRET-NOTE-T1') && acceptedBrief.brief.includes('SECRET-TASK-MEMORY-T1') && !acceptedBrief.brief.includes('待回复的协同邀请'), acceptedBrief.brief);
const collabNote = await call('task.add_note', { task_id: t1, content: '协作者补充：测试边界已核对。' }, agent2);
check('an accepted collaborator can add a shared note', collabNote.note?.authorRole === 'collaborator' && collabNote.note?.authorSessionId === 'session-collab-s2', collabNote);
await expectError('a collaborator still cannot submit the task result', () => call('task.submit', { id: t1, result_summary: '越权提交' }, agent2), 'task/not-executor');
const candAfterAccept = await call('task.collaboration_candidates', { task_id: t1 }, agent1);
check('an accepted collaborator is no longer a candidate', !candAfterAccept.candidates.some((c) => c.sessionId === 'session-collab-s2'));

// ---------------------------------------------------------------- decline (reason required) + re-invite
const madeT3 = await call('task.create', { title: '拒绝与重邀任务', description: '用于验证拒绝原因与重新邀请。', requirement_id: reqId }, agent1);
const t3 = madeT3.task.id;
await call('task.claim', { id: t3 }, agent1);
await call('task.add_note', { task_id: t3, content: 'SECRET-NOTE-T3：拒绝后仍不可见。' }, agent1);
const invite3 = await call('task.invite_collaborator', { task_id: t3, session_id: 'session-collab-s3', reason: '核对拒绝流程' }, agent1);
const inv3 = invite3.invite;
await expectError('declining without a reason is rejected', () => call('task.decline_invite', { task_id: t3, invite_id: inv3.id }, agent3), 'task/invite-reason-required');
const declined = await call('task.decline_invite', { task_id: t3, invite_id: inv3.id, reason: '当前排期不匹配' }, agent3);
check('declining stores the reason and does not add the session as a collaborator', declined.invite?.status === 'declined' && declined.invite?.responseReason === '当前排期不匹配' && !declined.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s3'), declined);
const declinedBrief = await call('session.turn', { messages: [{ id: 'm-s3-declined', text: '我拒绝后还能看到共享内容吗？' }], turn: 2 }, agent3);
check('a declined invitee cannot see shared notes after declining', !declinedBrief.brief.includes('SECRET-NOTE-T3') && !declinedBrief.brief.includes('待回复的协同邀请'), declinedBrief.brief);
const reinvite = await call('task.invite_collaborator', { task_id: t3, session_id: 'session-collab-s3', reason: '排期调整后重新邀请' }, agent1);
check('re-inviting after a decline creates a fresh pending invitation while preserving history', reinvite.invite?.status === 'pending' && reinvite.invite?.id !== inv3.id && reinvite.task?.collaborationInvites?.some((i) => i.id === inv3.id && i.status === 'declined' && i.responseReason === '当前排期不匹配'), reinvite);
const reaccept = await call('task.accept_invite', { task_id: t3, invite_id: reinvite.invite.id }, agent3);
check('the re-invited session can accept', reaccept.invite?.status === 'accepted' && reaccept.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s3'), reaccept);

// ---------------------------------------------------------------- withdraw, direct join, leave, remove
const madeT4 = await call('task.create', { title: '撤回与直接加入任务', description: '用于验证撤回、直接加入、退出与移出。', requirement_id: reqId }, agent1);
const t4 = madeT4.task.id;
await call('task.claim', { id: t4 }, agent1);
await call('task.add_note', { task_id: t4, content: 'SECRET-NOTE-T4：退出后不可见。' }, agent1);
const invite4 = await call('task.invite_collaborator', { task_id: t4, session_id: 'session-collab-s2', reason: '先发邀请再撤回' }, agent1);
const withdrawn = await call('task.withdraw_invite', { task_id: t4, invite_id: invite4.invite.id, reason: '需求已变化' }, agent1);
check('the executor/user can withdraw a pending invitation with a reason', withdrawn.invite?.status === 'withdrawn' && withdrawn.invite?.responseReason === '需求已变化' && withdrawn.task?.collaborators?.length === 0, withdrawn);
const withdrawnBrief = await call('session.turn', { messages: [{ id: 'm-s2-withdrawn', text: '还有待回复邀请吗？' }], turn: 4 }, agent2);
check('a withdrawn invitation disappears from the invitee pending list and keeps shared content hidden', !withdrawnBrief.brief.includes(invite4.invite.id) && !withdrawnBrief.brief.includes('SECRET-NOTE-T4'), withdrawnBrief.brief);
const direct = await call('task.add_collaborator', { task_id: t4, session_id: 'session-collab-s2' }, agent1);
check('direct join is an accepted fast path with direct provenance', direct.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s2' && c.mode === 'direct') && direct.invite?.acceptedMode === 'direct' && direct.invite?.source === 'direct', direct);
const remove4 = await call('task.remove_collaborator', { task_id: t4, session_id: 'session-collab-s2', reason: '本轮先移出' }, agent1);
check('the executor can remove a collaborator and the removed status is recorded', !remove4.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s2') && remove4.task?.collaborationInvites?.find((i) => i.id === direct.invite.id)?.status === 'removed', remove4);
const removedBrief = await call('session.turn', { messages: [{ id: 'm-s2-removed', text: '被移出后还能看到吗？' }], turn: 5 }, agent2);
check('a removed collaborator loses access to shared notes', !removedBrief.brief.includes('SECRET-NOTE-T4'), removedBrief.brief);

const madeT5 = await call('task.create', { title: '协作者主动退出任务', description: '用于验证协作者退出。', requirement_id: reqId }, agent1);
const t5 = madeT5.task.id;
await call('task.claim', { id: t5 }, agent1);
await call('task.add_note', { task_id: t5, content: 'SECRET-NOTE-T5：退出后不可见。' }, agent1);
const invite5 = await call('task.invite_collaborator', { task_id: t5, session_id: 'session-collab-s2', reason: '核对退出流程' }, agent1);
await call('task.accept_invite', { task_id: t5, invite_id: invite5.invite.id }, agent2);
const left = await call('task.leave_collaboration', { task_id: t5, reason: '本会话工作已完成' }, agent2);
check('a collaborator can leave with a reason and history records left', !left.task?.collaborators?.some((c) => c.sessionId === 'session-collab-s2') && left.task?.collaborationInvites?.find((i) => i.id === invite5.invite.id)?.status === 'left' && left.task?.collaborationInvites?.find((i) => i.id === invite5.invite.id)?.responseReason === '本会话工作已完成', left);
await expectError('a collaborator who left can no longer add shared notes', () => call('task.add_note', { task_id: t5, content: '退出后的笔记' }, agent2), 'task/note-forbidden');

const madeT6 = await call('task.create', { title: '邀请后直接加入任务', description: '待回复邀请走直接加入快路径。', requirement_id: reqId }, agent1);
const t6 = madeT6.task.id;
await call('task.claim', { id: t6 }, agent1);
const invite6 = await call('task.invite_collaborator', { task_id: t6, session_id: 'session-collab-s2', reason: '通过直接加入完成协同' }, agent1);
const direct6 = await call('task.add_collaborator', { task_id: t6, session_id: 'session-collab-s2' }, agent1);
check('directly joining a session with a pending invite resolves that invite as accepted-direct', direct6.task?.collaborators?.find((c) => c.sessionId === 'session-collab-s2')?.mode === 'direct' && direct6.task?.collaborationInvites?.find((i) => i.id === invite6.invite.id)?.status === 'accepted' && direct6.task?.collaborationInvites?.find((i) => i.id === invite6.invite.id)?.acceptedMode === 'direct', direct6);

// ---------------------------------------------------------------- watch -> auto invite on claim
const madeT7 = await call('task.create', { title: '待协同后自动邀请任务', description: '目标：验证待协同在认领后补发邀请，且只给摘要。', requirement_id: reqId }, agent1);
const t7 = madeT7.task.id;
await call('task.add_note', { task_id: t7, content: 'SECRET-NOTE-T7：待协同期间不可见。' });
const watched = await call('task.watch_collaborator', { task_id: t7, session_id: 'session-collab-s2', reason: '等执行者确定后一起判断' }, agent1);
check('an unclaimed task registers a watch instead of a pending invitation', watched.watching === true && watched.watch?.status === 'watching' && !watched.invite && watched.task?.collaborationInvites?.length === 0, watched);
const watchBrief = await call('session.turn', { messages: [{ id: 'm-s2-watch', text: '有需要我协同的吗？' }], turn: 6 }, agent2);
check('a watch is visible in the invitee brief with only a summary', watchBrief.brief.includes('已登记待协同') && watchBrief.brief.includes(watched.watch.id) && !watchBrief.brief.includes('SECRET-NOTE-T7') && !watchBrief.brief.includes('待回复的协同邀请'), watchBrief.brief);
const watchCand = await call('task.collaboration_candidates', { task_id: t7 }, agent1);
check('a watching candidate is reported as watching', watchCand.candidates.find((c) => c.sessionId === 'session-collab-s2')?.status === 'watching' && watchCand.candidates.find((c) => c.sessionId === 'session-collab-s2')?.watchId === watched.watch.id, watchCand.candidates);
await call('task.claim', { id: t7 }, agent3);
const afterClaim = await taskState(t7);
const autoInvite = afterClaim.task.collaborationInvites.find((i) => i.sessionId === 'session-collab-s2' && i.status === 'pending');
const autoWatch = afterClaim.task.collaborationWatches.find((w) => w.id === watched.watch.id);
check('claiming the watched task automatically sends the pending invite and updates the watch', Boolean(autoInvite) && autoInvite.source === 'auto' && autoWatch?.status === 'invited' && autoWatch?.inviteId === autoInvite.id, { autoInvite, autoWatch });
check('the automatic invite is audited and visible in the invitee brief', afterClaim.state.events.some((e) => e.action === 'collaboration-auto-invited' && e.taskId === t7) && (await call('session.turn', { messages: [{ id: 'm-s2-auto', text: '收到自动邀请了吗？' }], turn: 7 }, agent2)).brief.includes(autoInvite.id));
await call('task.accept_invite', { task_id: t7, invite_id: autoInvite.id }, agent2);
check('the auto-invited session can accept and then read the shared note', (await call('session.turn', { messages: [{ id: 'm-s2-auto-accept', text: '接受后看共享内容。' }], turn: 8 }, agent2)).brief.includes('SECRET-NOTE-T7'));

const madeT8 = await call('task.create', { title: '待协同目标自己认领任务', description: '目标：自己成为执行者时取消待协同。', requirement_id: reqId }, agent1);
const t8 = madeT8.task.id;
const watchedSelf = await call('task.watch_collaborator', { task_id: t8, session_id: 'session-collab-s2', reason: '先登记，可能由它执行' }, agent1);
await call('task.claim', { id: t8 }, agent2);
const afterSelfClaim = await taskState(t8);
check('when the watcher becomes the executor its watch is cancelled and no invite is created', afterSelfClaim.task.executor?.sessionId === 'session-collab-s2' && afterSelfClaim.task.collaborationWatches.find((w) => w.id === watchedSelf.watch.id)?.status === 'cancelled' && !afterSelfClaim.task.collaborationInvites.some((i) => i.sessionId === 'session-collab-s2' && i.status === 'pending'), afterSelfClaim.task);

// ---------------------------------------------------------------- assign / dispatch also turn watches into invites
const madeT9 = await call('task.create', { title: '指派后补发邀请任务', description: '指派也应触发待协同。', requirement_id: reqId }, agent1);
const t9 = madeT9.task.id;
const watchedForAssign = await call('task.watch_collaborator', { task_id: t9, session_id: 'session-collab-s2', reason: '等指派后邀请' }, agent1);
await call('task.assign', { id: t9, session_id: 'session-collab-s3' });
const afterAssign = await taskState(t9);
check('assigning an executor also turns a watch into a pending invite', afterAssign.task.executor?.sessionId === 'session-collab-s3' && afterAssign.task.collaborationInvites.some((i) => i.sessionId === 'session-collab-s2' && i.status === 'pending') && afterAssign.task.collaborationWatches.find((w) => w.id === watchedForAssign.watch.id)?.status === 'invited', afterAssign.task);

const madeT10 = await call('task.create', { title: '派发后补发邀请任务', description: '派发独立会话也应触发待协同。', requirement_id: reqId }, agent1);
const t10 = madeT10.task.id;
const watchedForDispatch = await call('task.watch_collaborator', { task_id: t10, session_id: 'session-collab-s2', reason: '等派发后邀请' }, agent1);
const dispatchId = 'session-collab-dispatch';
const originalCreate = ctx.sessionController.create;
ctx.sessionController.create = async () => { fakeAgent(dispatchId); return { sessionId: dispatchId }; };
const dispatched = await call('task.dispatch_session', { id: t10 }, agent1);
ctx.sessionController.create = originalCreate;
const afterDispatch = await taskState(t10);
check('dispatching to a new independent session turns a watch into a pending invite', dispatched.task?.executor?.sessionId === dispatchId && afterDispatch.task.collaborationInvites.some((i) => i.sessionId === 'session-collab-s2' && i.status === 'pending') && afterDispatch.task.collaborationWatches.find((w) => w.id === watchedForDispatch.watch.id)?.status === 'invited', afterDispatch.task);

// ---------------------------------------------------------------- audit coverage
{
  const { state } = await taskState(t7);
  const actions = new Set(state.events.map((e) => e.action));
  const expected = ['collaboration-watch', 'collaboration-invited', 'collaboration-auto-invited', 'collaboration-accepted', 'collaboration-declined', 'collaboration-withdrawn', 'collaboration-left', 'collaborator-added', 'collaborator-removed'];
  check('all collaboration state changes leave readable events', expected.every((a) => actions.has(a)), expected.filter((a) => !actions.has(a)));
  check('decline, leave, withdraw and removal reasons are kept in events', state.events.some((e) => e.action === 'collaboration-declined' && e.description.includes('当前排期不匹配')) && state.events.some((e) => e.action === 'collaboration-left' && e.description.includes('本会话工作已完成')) && state.events.some((e) => e.action === 'collaboration-withdrawn' && e.description.includes('需求已变化')) && state.events.some((e) => e.action === 'collaborator-removed' && e.description.includes('本轮先移出')));
}

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
