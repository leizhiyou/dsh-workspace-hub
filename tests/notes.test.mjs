import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-notes-'));
process.env.DSH_HOME = tempRoot;

const store = await import('../host/store.js');
const { splitReadableItems } = await import('../host/constants.js');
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
  id: 'ws-notes-test',
  title: 'notes test workspace',
  defaultEnvironmentId: 'env-notes',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const toolDefs = [];
function fakeAgent(id) {
  const agent = { id, sections: [], followup() {}, session: { header: { cwd: tempRoot } } };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agent1 = fakeAgent('session-notes-s1');
const agent2 = fakeAgent('session-notes-s2');
const agent3 = fakeAgent('session-notes-s3');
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
    create: async () => ({ sessionId: 'session-notes-unused' }),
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
const briefFor = async (sessionId) => service.sessionMemoryBrief(await store.loadState(W.id), sessionId);
const makeTask = async (title) => {
  const made = await call('task.create', { title, description: `用于验证共享笔记：${title}` }, agent1);
  await call('task.claim', { id: made.task.id }, agent1);
  return made.task.id;
};
const addCollaborators = async (taskId) => {
  await call('task.add_collaborator', { task_id: taskId, session_id: 'session-notes-s2' }, agent1);
  await call('task.add_collaborator', { task_id: taskId, session_id: 'session-notes-s3' }, agent1);
};
const grantReport = (taskId) => call('task.set_delivery', { task_id: taskId, delivery_mode: 'task_delivery', allowed_actions: ['post_report'] });
// Model historical reviewer notes without exposing a new way to write them.
const legacyCollaboratorNote = async (taskId, content, needsConfirmation = false) => {
  const { note } = await call('task.add_note', { task_id: taskId, content, needs_confirmation: needsConfirmation }, agent1);
  const legacy = await store.loadState(W.id);
  const row = legacy.taskNotes.find((item) => item.id === note.id);
  Object.assign(row, { source: 'collaborator', authorRole: 'collaborator', authorSessionId: agent2.id, authorLabel: '原协作者' });
  await store.saveState(legacy);
  return row;
};
const submit = (taskId) => call('task.submit', {
  id: taskId,
  result_summary: '完成任务并验证了主流程。补充了交接说明。',
  result_changes: '修改了导出模块；补充回滚脚本。',
  result_tests: 'tests pass；手工验证通过。',
  result_risks: '无已知风险',
  result_next: '上线后观察一次',
}, agent1);

// ---------------------------------------------------------------- note metadata, review state and visibility
const t1 = await makeTask('共享笔记元数据与审核');
await addCollaborators(t1);
const aiNote = (await call('task.add_note', { task_id: t1, content: '## 进展\n1. 执行者写了一条进展。' }, agent1)).note;
await grantReport(t1);
const collabNote = (await call('task.deliver_report', { task_id: t1, report: '## 发现\n1. 协作者回传了一条发现。' }, agent2)).note;
const pendingNote = await legacyCollaboratorNote(t1, 'SECRET-PENDING-T1：这条待确认笔记不应给其他协作者。', true);
await call('task.set_delivery', { task_id: t1, delivery_mode: 'read_only' });
const userNote = (await call('task.add_note', { task_id: t1, content: '用户补充：公开可见的用户笔记。' })).note;
check('executor and authorized collaborator reports remain visible with their respective sources after revocation', aiNote.visibility === 'visible' && aiNote.source === 'ai' && aiNote.authorRole === 'executor' && aiNote.auto === false
  && collabNote.visibility === 'visible' && collabNote.source === 'collaborator-report' && collabNote.authorRole === 'collaborator');
check('a user-written note records the user source', userNote.visibility === 'visible' && userNote.source === 'user' && userNote.authorRole === 'user');
check('a historical collaborator note marked pending retains its original review metadata', pendingNote.visibility === 'pending' && pendingNote.needsConfirmation === true && pendingNote.source === 'collaborator', pendingNote);
const execBrief = await briefFor('session-notes-s1');
const authorBrief = await briefFor('session-notes-s2');
const otherCollabBrief = await briefFor('session-notes-s3');
check('the executor and note author see a pending note with its review status', execBrief.includes('SECRET-PENDING-T1') && execBrief.includes('待确认') && authorBrief.includes('SECRET-PENDING-T1'), execBrief.slice(-800));
check('another collaborator does not see a pending note before it is confirmed', !otherCollabBrief.includes('SECRET-PENDING-T1') && otherCollabBrief.includes(aiNote.content.split('\n')[1].replace(/^1\.\s*/, '')) && otherCollabBrief.includes('用户补充：公开可见的用户笔记'), otherCollabBrief);
let current = await store.loadState(W.id);
check('the task detail snapshot keeps all notes with review metadata for the user UI', (current.taskNotes || []).filter((n) => n.taskId === t1).length === 4 && current.taskNotes.find((n) => n.id === pendingNote.id)?.visibility === 'pending');
check('the inbox surfaces the task as having notes to review', service.buildInbox(current).items.some((i) => i.kind === 'note-review' && i.taskId === t1 && i.noteIds.includes(pendingNote.id)));
const handoff = service.buildHandoff(current, current.tasks.find((t) => t.id === t1));
check('handoff includes pending notes for the executor with a review warning', handoff.includes('待确认，协作者暂不可见') && handoff.includes('SECRET-PENDING-T1'));
await expectError('a collaborator cannot confirm a shared note', () => call('task.confirm_note', { task_id: t1, note_id: pendingNote.id }, agent2), 'task/note-review-forbidden');
await expectError('another collaborator cannot reject a shared note', () => call('task.reject_note', { task_id: t1, note_id: pendingNote.id }, agent3), 'task/note-review-forbidden');
const confirmed = await call('task.confirm_note', { task_id: t1, note_id: pendingNote.id }, agent1);
check('the executor confirms a pending note and it becomes visible', confirmed.note?.visibility === 'confirmed' && confirmed.note?.confirmedAt && confirmed.note?.needsConfirmation === false);
const afterConfirmBrief = await briefFor('session-notes-s3');
check('after confirmation another collaborator can see the confirmed note', afterConfirmBrief.includes('SECRET-PENDING-T1') && afterConfirmBrief.includes('已确认'));
const hidden = await call('task.reject_note', { task_id: t1, note_id: userNote.id, reason: '包含不应共享的临时信息' }, agent1);
check('the executor can turn a visible note into hidden with a reason', hidden.note?.visibility === 'hidden' && hidden.note?.reviewReason === '包含不应共享的临时信息');
const afterHideBrief = await briefFor('session-notes-s3');
const handoffAfterHide = service.buildHandoff(await store.loadState(W.id), (await store.loadState(W.id)).tasks.find((t) => t.id === t1));
check('a hidden note is removed from other collaborators and from handoff', !afterHideBrief.includes('用户补充：公开可见的用户笔记') && !handoffAfterHide.includes('用户补充：公开可见的用户笔记'));

// ---------------------------------------------------------------- submit fallback + task memory aggregation
const t2 = await makeTask('提交兜底与任务记忆汇总');
const t2Pending = (await call('task.add_note', { task_id: t2, content: 'SECRET-PENDING-T2：待确认内容不应进入任务记忆。', needs_confirmation: true }, agent1)).note;
const submitted2 = await submit(t2);
current = await store.loadState(W.id);
const task2 = current.tasks.find((t) => t.id === t2);
const t2Notes = current.taskNotes.filter((n) => n.taskId === t2);
const fallback = t2Notes.find((n) => n.source === 'submit-fallback');
const tm2 = current.taskMemories.find((m) => m.taskId === t2);
const expectedFallback = [
  '## 结果',
  '1. 完成任务并验证了主流程。',
  '2. 补充了交接说明。',
  '',
  '## 交接',
  '1. 改动',
  '   1.1 修改了导出模块',
  '   1.2 补充回滚脚本。',
  '2. 验证',
  '   2.1 tests pass',
  '   2.2 手工验证通过。',
  '3. 风险',
  '   3.1 无已知风险',
  '4. 下一步',
  '   4.1 上线后观察一次',
].join('\n');
check('submitting without a visible shared note creates a structured result-and-handoff fallback note', submitted2.task?.status === 'review' && Boolean(fallback) && fallback.visibility === 'visible' && fallback.auto === true
  && fallback.content === expectedFallback, fallback && fallback.content);
const splitProtected = splitReadableItems('处理（保留；括号内的分号）并继续；查看 `a；b` 代码；done. 收尾。');
check('readable item splitting keeps clauses inside parentheses/inline code and splits independent sentences', splitProtected.length === 3
  && splitProtected[0] === '处理（保留；括号内的分号）并继续' && splitProtected[1] === '查看 `a；b` 代码' && splitProtected[2] === 'done. 收尾。', splitProtected);
const nestedHandoff = service.buildFallbackSharedNoteContent({
  summary: '完成界面与权限调整。\n补充回归测试。',
  changes: '改动：client.js（结构展示；窄屏返回）；host/service.js（权限过滤）；README.md、docs/DETAIL.md。旧数据未改写。',
  tests: '验证：13 个套件通过。\nclient.test.mjs 新增逐句断言。',
  risks: '未做手工界面走查。',
  nextSteps: '请复核共享笔记与结果区。',
});
check('fallback handoff follows T-47 style: flat result plus numbered categories with 1.x details',
  nestedHandoff.includes('## 交接\n1. 改动\n   1.1 client.js（结构展示；窄屏返回）\n   1.2 host/service.js（权限过滤）\n   1.3 README.md、docs/DETAIL.md。\n   1.4 旧数据未改写。\n2. 验证\n   2.1 13 个套件通过。\n   2.2 client.test.mjs 新增逐句断言。\n3. 风险\n   3.1 未做手工界面走查。\n4. 下一步\n   4.1 请复核共享笔记与结果区。'), nestedHandoff);
check('the fallback is logged as an automatic note event', current.events.some((e) => e.action === 'note-fallback' && e.taskId === t2));
check('task memory uses the confirmed labelled sections with one point per line', tm2.content.startsWith('## 结果\n1. 完成任务并验证了主流程。\n2. 补充了交接说明。')
  && tm2.content.includes('## 改动\n1. 修改了导出模块\n2. 补充回滚脚本。')
  && tm2.content.includes('## 验证\n1. tests pass\n2. 手工验证通过。')
  && tm2.content.includes('## 遗留\n1. 风险：无已知风险\n2. 下一步：上线后观察一次')
  && tm2.content.includes('## 协作笔记'), tm2.content);
check('task memory gains a 协作笔记 section containing the fallback but not the pending note', Boolean(tm2) && tm2.content.includes('## 协作笔记') && tm2.content.includes(fallback.id) && tm2.content.includes('完成任务并验证了主流程')
  && !tm2.content.includes('SECRET-PENDING-T2') && tm2.details?.sharedNoteIds?.includes(fallback.id), tm2 && tm2.content.slice(0, 600));
const confirmAfterSubmit = await call('task.confirm_note', { task_id: t2, note_id: t2Pending.id }, agent1);
current = await store.loadState(W.id);
const tm2Confirmed = current.taskMemories.find((m) => m.taskId === t2);
check('confirming a pending note after submission refreshes task memory with that note', confirmAfterSubmit.note?.visibility === 'confirmed' && tm2Confirmed.content.includes('SECRET-PENDING-T2') && tm2Confirmed.content.includes('已确认') && tm2Confirmed.details?.sharedNoteIds?.includes(t2Pending.id), tm2Confirmed.content.slice(-500));
const postSubmit = await call('task.add_note', { task_id: t2, content: '提交后补充的交接说明：保留回滚脚本。' }, agent1);
current = await store.loadState(W.id);
const tm2WithPost = current.taskMemories.find((m) => m.taskId === t2);
check('a new visible note added after submission is also merged into task memory', postSubmit.note?.visibility === 'visible' && tm2WithPost.content.includes('提交后补充的交接说明：保留回滚脚本。') && tm2WithPost.details?.sharedNoteIds?.includes(postSubmit.note.id));
const hideFallback = await call('task.reject_note', { task_id: t2, note_id: fallback.id, reason: '兜底内容已过时' }, agent1);
current = await store.loadState(W.id);
const tm2AfterHide = current.taskMemories.find((m) => m.taskId === t2);
check('hiding a note removes it from the refreshed task memory', hideFallback.note?.visibility === 'hidden' && !tm2AfterHide.content.includes(fallback.id) && !tm2AfterHide.details?.sharedNoteIds?.includes(fallback.id)
  && tm2AfterHide.content.includes('提交后补充的交接说明：保留回滚脚本。') && tm2AfterHide.content.includes('SECRET-PENDING-T2'), tm2AfterHide.content);
check('note review and fallback events are audited', current.events.some((e) => e.action === 'note-confirmed' && e.taskId === t2) && current.events.some((e) => e.action === 'note-hidden' && e.taskId === t2 && e.description.includes('兜底内容已过时')));

// ---------------------------------------------------------------- visible note at submit: no fallback, pending excluded
const t3 = await makeTask('已有可见笔记不生成兜底');
await addCollaborators(t3);
await grantReport(t3);
const visible3 = (await call('task.deliver_report', { task_id: t3, report: '## 进展\n1. 这条协作者进展可见并进入任务记忆。' }, agent2)).note;
const pending3 = (await call('task.add_note', { task_id: t3, content: 'SECRET-PENDING-T3：这条不进入任务记忆。', needs_confirmation: true }, agent1)).note;
await submit(t3);
current = await store.loadState(W.id);
const t3Notes = current.taskNotes.filter((n) => n.taskId === t3);
const tm3 = current.taskMemories.find((m) => m.taskId === t3);
check('an existing visible shared note prevents the fallback note from being generated', !t3Notes.some((n) => n.source === 'submit-fallback') && visible3.visibility === 'visible', t3Notes);
check('task memory includes the visible and confirmed notes and excludes pending/hidden notes', tm3.content.includes('## 协作笔记') && tm3.content.includes(visible3.content.split('\n')[1].replace(/^1\.\s*/, '')) && !tm3.content.includes('SECRET-PENDING-T3') && !tm3.content.includes(pending3.id), tm3.content.slice(-700));

// ---------------------------------------------------------------- private memory share stays opt-in and preserves the original
const t4 = await makeTask('私有记忆按需共享');
await addCollaborators(t4);
const privateNote = (await call('session.add_memory', { content: 'PRIVATE-SECRET-4：仅本会话私有的判断。', title: '私有判断', kind: 'finding' }, agent1)).memory;
const sharedPrivate = await call('session.share_memory', { id: privateNote.id, task_id: t4, needs_confirmation: true }, agent1);
current = await store.loadState(W.id);
const sharedNote = current.taskNotes.find((n) => n.id === sharedPrivate.note?.id);
const original = current.sessionMemories.find((m) => m.id === privateNote.id);
check('sharing a private note creates a shared-memory note pending review and keeps the original private note', sharedNote?.source === 'shared-memory' && sharedNote?.visibility === 'pending' && sharedNote?.fromSessionMemoryId === privateNote.id
  && original?.content === privateNote.content && original?.title === '私有判断' && original?.sharedToTaskId === t4, { sharedNote, original });
const execPrivatePendingBrief = await briefFor('session-notes-s1');
check('the executor sees a pending shared private note marked 待确认 in order to review it', execPrivatePendingBrief.includes('PRIVATE-SECRET-4') && execPrivatePendingBrief.includes('待确认'));
const otherBefore = await briefFor('session-notes-s3');
check('another collaborator cannot see an unconfirmed shared private note', !otherBefore.includes('PRIVATE-SECRET-4'));
const userConfirmed = await call('task.confirm_note', { task_id: t4, note_id: sharedNote.id });
check('the user can confirm a pending shared private note, with confirmedBy=user', userConfirmed.note?.visibility === 'confirmed' && userConfirmed.note?.confirmedBy === 'user');
const otherAfter = await briefFor('session-notes-s3');
current = await store.loadState(W.id);
check('after user confirmation a collaborator can see the shared private content while the original private memory is unchanged', otherAfter.includes('PRIVATE-SECRET-4') && current.sessionMemories.find((m) => m.id === privateNote.id)?.content === privateNote.content);
const privateNote2 = (await call('session.add_memory', { content: 'PRIVATE-VISIBLE-5：默认可显式共享的私有判断。', title: '默认可共享判断', kind: 'decision' }, agent1)).memory;
const sharedDefault = await call('session.share_memory', { id: privateNote2.id, task_id: t4 }, agent1);
check('explicit sharing without the review flag defaults to visible and still preserves the original', sharedDefault.note?.visibility === 'visible' && sharedDefault.note?.source === 'shared-memory' && (await briefFor('session-notes-s3')).includes('PRIVATE-VISIBLE-5'));
const privateToReviewer = (await call('session.add_memory', { content: '仅协作者会话自己的备注。', task_id: t4 }, agent2)).memory;
current = await store.loadState(W.id);
check('no private memory was automatically shared just because it belongs to a collaborator', !current.sessionMemories.find((m) => m.id === privateToReviewer.id)?.sharedToTaskId && !current.taskNotes.some((n) => n.fromSessionMemoryId === privateToReviewer.id));

// ---------------------------------------------------------------- tool + prompt guidance
registerTools({ tools: ctx.tools, systemPrompt: { section: () => () => {} } }, service);
const hubTask = toolDefs.find((d) => d.name === 'hub_task');
const hubSession = toolDefs.find((d) => d.name === 'hub_session');
check('shared-note tools expose confirm_note/reject_note and needs_confirmation', Boolean(hubTask) && Boolean(hubSession)
  && /confirm_note/.test(hubTask.description) && /reject_note/.test(hubTask.description) && /needs_confirmation/.test(hubTask.description)
  && /协作笔记/.test(hubTask.description) && /confirm_note/.test(hubSession.description)
  && Boolean(hubTask.parameters.properties.note_id) && Boolean(hubTask.parameters.properties.needs_confirmation)
  && Boolean(hubSession.parameters.properties.needs_confirmation));
const promptSource = fs.readFileSync(path.join(process.cwd(), 'host', 'index.js'), 'utf8');
check('system prompt asks for T-47/T-49/T-50 style H2 groups with numbered topics and 1.x details, and explains review',
  promptSource.includes('共享笔记：执行者与用户应在关键节点主动写结构化共享笔记')
  && promptSource.includes('共享笔记统一格式（七种来源同一规范，参考 T-47/T-49/T-50 的笔记）')
  && promptSource.includes('needs_confirmation=true') && promptSource.includes('协作笔记') && promptSource.includes('项目记忆候选仍需用户确认'));

// ---------------------------------------------------------------- T-47 note-level event filtering
const t5 = await makeTask('共享笔记事件的按笔记权限过滤');
await addCollaborators(t5);
await call('task.add_note', { task_id: t5, content: '## 可见\n1. T47-VISIBLE-OK 这条对协作者可见。' }, agent1);
const pending5 = await legacyCollaboratorNote(t5, '## 待确认\n1. T47-PENDING-SECRET 这条不应出现在其他协作者的事件正文里。', true);
const hiddenDraft5 = await legacyCollaboratorNote(t5, '## 不共享\n1. T47-HIDDEN-SECRET 这条撤回后不应出现在其他协作者的事件正文里。');
const hidden5 = await call('task.reject_note', { task_id: t5, note_id: hiddenDraft5.id, reason: '撤回共享' }, agent1);
await submit(t5);
const collaboratorEvents = await service.board(agent3, { view: 'task', id: t5 });
const collaboratorEventsJson = JSON.stringify(collaboratorEvents.events || []);
check('T-47 accepted collaborator sees visible note content but not pending/hidden note content in task events',
  collaboratorEventsJson.includes('T47-VISIBLE-OK') && !collaboratorEventsJson.includes('T47-PENDING-SECRET') && !collaboratorEventsJson.includes('T47-HIDDEN-SECRET'), collaboratorEvents.events);
check('T-47 redacted note events still show type/status/time fields instead of silently disappearing',
  (collaboratorEvents.events || []).some((e) => e.action === 'note-added' && e.noteId === pending5.id && /正文对当前会话不可见/.test(e.description || '')), collaboratorEvents.events);
const authorEvents = await service.board(agent2, { view: 'task', id: t5 });
const authorEventsJson = JSON.stringify(authorEvents.events || []);
check('T-47 the note author and executor retain visibility of their pending/hidden notes and events',
  authorEventsJson.includes('T47-PENDING-SECRET') && authorEventsJson.includes('T47-HIDDEN-SECRET') && collaboratorEventsJson.includes('T47-VISIBLE-OK'));
const timelineAgent3 = toolDefs.find((d) => d.name === 'hub_timeline');
const timelineNoLeak = JSON.parse(await timelineAgent3.execute({ level: 'all', task_id: t5, limit: 200 }, { agent: agent3 }));
check('T-47 hub_timeline does not leak pending/hidden shared-note content to another collaborator',
  !JSON.stringify(timelineNoLeak).includes('T47-PENDING-SECRET') && !JSON.stringify(timelineNoLeak).includes('T47-HIDDEN-SECRET'), timelineNoLeak);
const memoryToolT47 = toolDefs.find((d) => d.name === 'hub_memory');
const memorySearchAgent3 = JSON.parse(await memoryToolT47.execute({ action: 'search', query: 'T47' }, { agent: agent3 }));
check('T-47 hub_memory search exposes only visible/confirmed shared-note content through task memory',
  JSON.stringify(memorySearchAgent3).includes('T47-VISIBLE-OK') && !JSON.stringify(memorySearchAgent3).includes('T47-PENDING-SECRET') && !JSON.stringify(memorySearchAgent3).includes('T47-HIDDEN-SECRET'), memorySearchAgent3);
const legacyNoteEvents = await store.loadState(W.id);
for (const event of legacyNoteEvents.events) {
  if (event.taskId === t5) delete event.noteId;
}
await store.saveState(legacyNoteEvents);
const legacyRedacted = await service.board(agent3, { view: 'task', id: t5 });
const legacyRedactedJson = JSON.stringify(legacyRedacted.events || []);
check('T-47 old note events without noteId are still redacted by their title reference',
  legacyRedactedJson.includes('T47-VISIBLE-OK') && !legacyRedactedJson.includes('T47-PENDING-SECRET') && !legacyRedactedJson.includes('T47-HIDDEN-SECRET'), legacyRedacted.events);
const fullForUser = await service.getFullState(W.id);
check('T-47 the user UI snapshot still includes all shared notes and review metadata',
  fullForUser.state.taskNotes.filter((n) => n.taskId === t5).length === 3
  && fullForUser.state.taskNotes.find((n) => n.id === hidden5.note.id)?.visibility === 'hidden',
  fullForUser.state.taskNotes.filter((n) => n.taskId === t5).map((n) => ({ id: n.id, visibility: n.visibility })));

const legacyReformatTask = await makeTask('T-58 旧笔记格式整理');
const legacyFormattedNote = await call('task.add_note', { task_id: legacyReformatTask, content: '## 旧笔记\n1. 第一点。' }, agent1);
const legacyRawState = await store.loadState(W.id);
const legacyRawNote = legacyRawState.taskNotes.find((n) => n.id === legacyFormattedNote.note.id);
legacyRawNote.content = ['## 旧笔记', '### 交付范围', '1. 第一点。', '2. 第二点。', '### 验证', '1. 结果通过。'].join('\n');
await store.saveState(legacyRawState);
const reformatted = await call('task.reformat_notes', { task_id: legacyReformatTask }, agent1);
const reformattedState = await store.loadState(W.id);
const reformattedNote = reformattedState.taskNotes.find((n) => n.id === legacyFormattedNote.note.id);
check('T-58 reformat_notes rewrites legacy H3-format notes to T-47/T-49/T-50 H2 groups with numbered points and audits the change',
  reformatted.changed.includes(legacyFormattedNote.note.id)
  && reformattedNote.content === ['## 交付范围', '1. 第一点。', '2. 第二点。', '', '## 验证', '1. 结果通过。'].join('\n')
  && reformattedState.events.some((e) => e.taskId === legacyReformatTask && e.action === 'notes-formatted'),
  reformattedNote.content);
await expectError('reformat_notes rejects an unrelated session', () => call('task.reformat_notes', { task_id: legacyReformatTask }, agent2), 'task/not-executor');

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exit(failed ? 1 : 0);
