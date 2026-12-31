import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-inbox-'));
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
  id: 'ws-inbox-test',
  title: 'inbox test workspace',
  defaultEnvironmentId: 'env-inbox',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const followups = [];
const toolDefs = [];
function fakeAgent(id) {
  const agent = {
    id,
    sections: [],
    followup(message) { followups.push({ id, message }); },
    session: { header: { origin: null, isSeeded: false, cwd: tempRoot } },
  };
  liveAgents.set(id, agent);
  sessionWorkspace.set(id, W);
  return agent;
}
const agentS1 = fakeAgent('session-inbox-s1');
const agentS2 = fakeAgent('session-inbox-s2');
const agentS3 = fakeAgent('session-inbox-s3');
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
    create: async () => ({ sessionId: 'session-inbox-unused' }),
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
const stateNow = async () => store.loadState(W.id);
const findMessage = (state, pred) => (state.inboxMessages || []).find(pred);
const followupsTo = (id) => followups.filter((entry) => entry.id === id);

// ---------------------------------------------------------------- default coordinator
const created = await call('requirement.create', {
  title: '协调汇报联调需求',
  description: '任务目标\n1. 验证任务里程碑进入汇报并通知协调者。',
}, agentS1);
const reqId = created.requirement.id;
check('a session-created requirement defaults its creator to coordinator', created.requirement.coordinatorSessionId === 'session-inbox-s1' && created.requirement.sourceSessionId === 'session-inbox-s1' && created.requirement.coordinatorLabel.includes('会话'), created.requirement);
await call('requirement.confirm', { id: reqId });
await call('requirement.start', { id: reqId });
const madeT1 = await call('task.create', { title: '实现接口', description: '任务目标\n1. 由另一会话执行并提交。', requirement_id: reqId }, agentS1);
const t1 = madeT1.task.id;
await call('task.claim', { id: t1 }, agentS2);
check('the requirement source is not automatically the task executor', madeT1.task.executor === null && (await stateNow()).tasks.find((t) => t.id === t1).executor.sessionId === 'session-inbox-s2');
await call('task.update_node', { id: t1, node: 'implement', note: '开始实现' }, agentS2);

// ---------------------------------------------------------------- submit -> inbox milestone + coordinator notification
const submitted = await call('task.submit', { id: t1, result_summary: '接口已实现并通过单元测试。', result_tests: '单元测试 8/8' }, agentS2);
check('submitting a task returns normally while a milestone message is recorded', submitted.task.status === 'review');
let st = await stateNow();
let submitMsg = findMessage(st, (m) => m.kind === 'requirement-milestone' && m.event === 'submitted' && m.taskId === t1);
check('task submit creates a persistent unread milestone report for the requirement', Boolean(submitMsg) && submitMsg.id.startsWith('IM-') && submitMsg.requirementId === reqId && submitMsg.coordinatorSessionId === 'session-inbox-s1' && submitMsg.readAt === null && submitMsg.sourceEventId && submitMsg.summary.includes('接口已实现'), submitMsg);
check('submit notification reaches the coordinator with reporting instructions', followupsTo('session-inbox-s1').some((entry) => String(entry.message.content?.[0]?.text || '').includes('你是需求协调者') && String(entry.message.content?.[0]?.text || '').includes('hub_requirement action=report')), followupsTo('session-inbox-s1'));
const inboxAfterSubmit = service.buildInbox(st);
check('buildInbox exposes messages, unread count and attention count without changing pending items', inboxAfterSubmit.messages.length === 1 && inboxAfterSubmit.unreadMessageCount === 1 && inboxAfterSubmit.attentionCount === inboxAfterSubmit.items.length + 1 && inboxAfterSubmit.pendingCount === inboxAfterSubmit.items.length, inboxAfterSubmit);

// ---------------------------------------------------------------- accept -> second milestone
const accepted = await call('task.accept', { id: t1 });
check('accepting the task completes it', accepted.task.status === 'done');
st = await stateNow();
const acceptMsg = findMessage(st, (m) => m.kind === 'requirement-milestone' && m.event === 'accepted' && m.taskId === t1);
check('task acceptance creates an accepted milestone message', Boolean(acceptMsg) && acceptMsg.title.includes('已验收完成') && acceptMsg.coordinatorSessionId === 'session-inbox-s1', acceptMsg);
check('coordinator notifications include both submit and acceptance events', followupsTo('session-inbox-s1').filter((entry) => String(entry.message.content?.[0]?.text || '').includes('里程碑')).length >= 2, followupsTo('session-inbox-s1').length);

// ---------------------------------------------------------------- report permissions and content
await expectError('a non-coordinator session cannot submit a requirement report', () => call('requirement.report', { id: reqId, report_title: '冒充汇报', report_content: '不应写入' }, agentS2), 'requirement/report-forbidden');
const report = await call('requirement.report', { id: reqId, report_title: '接口任务阶段汇报', report_content: '接口任务已完成并验收，单元测试 8/8；其余任务继续推进。' }, agentS1);
check('the coordinator can post a report message with body and author', report.message.kind === 'requirement-report' && report.message.source === 'coordinator' && report.message.authorSessionId === 'session-inbox-s1' && report.message.body.includes('单元测试 8/8') && report.message.readAt === null, report.message);

// ---------------------------------------------------------------- blocked + failed milestones, cancel cleanup
const madeT2 = await call('task.create', { title: '回归验证', description: '任务目标\n1. 验证阻塞与失败消息。', requirement_id: reqId }, agentS1);
const t2 = madeT2.task.id;
await call('task.claim', { id: t2 }, agentS2);
await call('task.block', { id: t2, reason: '等待测试环境' }, agentS2);
st = await stateNow();
const blockMsg = findMessage(st, (m) => m.kind === 'requirement-milestone' && m.event === 'blocked' && m.taskId === t2);
check('blocking a task creates a blocked milestone for the coordinator', Boolean(blockMsg) && blockMsg.summary.includes('等待测试环境'), blockMsg);
await call('task.unblock', { id: t2 }, agentS2);
await call('task.fail', { id: t2, reason: '测试环境不可用' });
st = await stateNow();
const failMsg = findMessage(st, (m) => m.kind === 'requirement-milestone' && m.event === 'failed' && m.taskId === t2);
check('failing a task creates a failed milestone with the reason', Boolean(failMsg) && failMsg.summary.includes('测试环境不可用'), failMsg);
await call('task.cancel', { id: t2, confirm: true, reason: '环境永久不可用，取消本任务' });
st = await stateNow();
check('cancelling failed work does not delete the milestone history', findMessage(st, (m) => m.kind === 'requirement-milestone' && m.event === 'failed' && m.taskId === t2)?.id === failMsg.id);

// ---------------------------------------------------------------- dedupe by source event
const submittedEvent = st.events.find((event) => event.action === 'submitted' && event.taskId === t1);
const duplicate = service.emitRequirementMilestone({ state: st, ws: W, agent: agentS2, notifications: [], warnings: [] }, st.tasks.find((task) => task.id === t1), submittedEvent);
check('re-emitting the same source event returns the existing message instead of duplicating', duplicate?.id === submitMsg.id && st.inboxMessages.filter((m) => m.sourceEventId === submittedEvent.id).length === 1, { duplicate, count: st.inboxMessages.length });

// ---------------------------------------------------------------- requirement completion milestone
const completed = await call('requirement.complete', { id: reqId });
check('the requirement can complete after its tasks are done or cancelled', completed.requirement.status === 'done');
st = await stateNow();
const completeMsg = findMessage(st, (m) => m.kind === 'requirement-complete' && m.requirementId === reqId);
check('requirement completion creates a final report message for the coordinator', Boolean(completeMsg) && completeMsg.title.includes('已收口') && completeMsg.summary.includes('完成 1 个任务') && completeMsg.summary.includes('取消 1 个'), completeMsg);
check('completion notification reaches the coordinator with summary-candidate caveat', followupsTo('session-inbox-s1').some((entry) => String(entry.message.content?.[0]?.text || '').includes('已收口') && String(entry.message.content?.[0]?.text || '').includes('最终汇总汇报')), followupsTo('session-inbox-s1').slice(-3));
st = await stateNow();
check('all milestone messages are persisted and ordered with newest first', st.inboxMessages.length >= 6 && service.buildInbox(st).messages[0].createdAt >= service.buildInbox(st).messages[1].createdAt, { count: st.inboxMessages.length });
const beforeRead = service.buildInbox(st);
const firstUnread = beforeRead.messages.find((m) => !m.readAt);
const marked = await call('inbox.mark_read', { id: firstUnread.id });
st = await stateNow();
check('inbox.mark_read marks one message read and reduces unread/attention counts', marked.message.readAt && service.buildInbox(st).unreadMessageCount === beforeRead.unreadMessageCount - 1 && service.buildInbox(st).attentionCount === beforeRead.attentionCount - 1, { before: beforeRead.unreadMessageCount, after: service.buildInbox(st).unreadMessageCount });
const markedAll = await call('inbox.mark_all_read', {});
st = await stateNow();
check('inbox.mark_all_read clears all unread report messages', markedAll.marked >= 1 && service.buildInbox(st).unreadMessageCount === 0 && service.buildInbox(st).messages.every((m) => m.readAt), markedAll.marked);
const dismissTarget = service.buildInbox(st).messages[0];
await expectError('an agent cannot dismiss an inbox report on the user\'s behalf', () => call('inbox.dismiss', { id: dismissTarget.id }, agentS1), 'inbox/user-only');
const dismissed = await call('inbox.dismiss', { id: dismissTarget.id });
st = await stateNow();
check('the user can dismiss a report and it disappears from the inbox while remaining in state history', dismissed.message.dismissedAt && !service.buildInbox(st).messages.some((m) => m.id === dismissTarget.id) && st.inboxMessages.some((m) => m.id === dismissTarget.id), dismissed.message);

// ---------------------------------------------------------------- coordinator reassignment
const req2 = await call('requirement.create', { title: '改派协调者测试', description: '验证协调会话改派与权限。' }, agentS1);
const r2 = req2.requirement.id;
await expectError('a non-coordinator session cannot reassign the coordinator', () => call('requirement.set_coordinator', { id: r2, coordinator_session_id: 'session-inbox-s2' }, agentS2), 'requirement/coordinator-forbidden');
const reassigned = await call('requirement.set_coordinator', { id: r2, coordinator_session_id: 'session-inbox-s3' }, agentS1);
check('the current coordinator can reassign the coordinator session', reassigned.requirement.coordinatorSessionId === 'session-inbox-s3' && reassigned.requirement.sourceSessionId === 'session-inbox-s1', reassigned.requirement);
await expectError('the previous coordinator can no longer report after reassignment', () => call('requirement.report', { id: r2, report_content: '旧协调者不应再汇报' }, agentS1), 'requirement/report-forbidden');
const report3 = await call('requirement.report', { id: r2, report_content: '新协调者已接手，当前没有任务。' }, agentS3);
check('the new coordinator can report after reassignment', report3.message.coordinatorSessionId === 'session-inbox-s3' && report3.message.authorSessionId === 'session-inbox-s3', report3.message);
const userReassign = await call('requirement.set_coordinator', { id: r2, coordinator_session_id: 'session-inbox-s2' });
check('the user can reassign the coordinator to another session', userReassign.requirement.coordinatorSessionId === 'session-inbox-s2' && userReassign.requirement.coordinatorAssignedBy === 'user', userReassign.requirement);
const loaded = await stateNow();
check('inbox messages persist across a fresh state load', loaded.inboxMessages.length === (await stateNow()).inboxMessages.length && loaded.inboxMessages.some((m) => m.id === report.message.id));

// ---------------------------------------------------------------- T-48 pending state sync and dismissed history
const req3 = await call('requirement.create', {
  title: '收件箱待处理同步与历史回查',
  description: '任务目标\n1. 验证待处理列表随验收步骤、笔记与候选状态同步，移出后保留历史。',
}, agentS1);
const r3 = req3.requirement.id;
await call('requirement.confirm', { id: r3 });
await call('requirement.start', { id: r3 });
const madeT3 = await call('task.create', {
  title: '人工验收步骤同步测试',
  description: '任务目标\n1. 确认人工步骤全勾后仍保留待验收待办，实际验收成功后才移除。',
  requirement_id: r3,
  acceptance_steps: [
    { action: '核对第一项', expect: '看到第一项结果' },
    { action: '核对第二项', expect: '看到第二项结果' },
  ],
}, agentS1);
const t3 = madeT3.task.id;
await call('task.claim', { id: t3 }, agentS2);
await call('task.submit', { id: t3, result_summary: '已提交验收同步测试结果。', result_tests: 'tests 1/1' }, agentS2);
let reviewTodo = service.buildInbox(await stateNow()).items.find((item) => item.kind === 'review' && item.taskId === t3);
check('a submitted task exposes its manual acceptance progress in the inbox detail', reviewTodo && reviewTodo.acceptanceDone === 0 && reviewTodo.acceptanceTotal === 2 && reviewTodo.detail.includes('2 项人工验收步骤未确认'), reviewTodo);
const step1 = await call('task.toggle_acceptance_step', { id: t3, step_id: 's1' });
check('a user action returns a fresh inbox even when the action itself does not build one', step1.inbox && step1.inbox.items.find((item) => item.kind === 'review' && item.taskId === t3)?.acceptanceDone === 1, step1.inbox);
await call('task.toggle_acceptance_step', { id: t3, step_id: 's2' });
const allDoneTodo = service.buildInbox(await stateNow()).items.find((item) => item.kind === 'review' && item.taskId === t3);
check('checking every manual step keeps the review todo and changes its wording to awaiting user acceptance',
  allDoneTodo && allDoneTodo.acceptanceDone === 2 && allDoneTodo.acceptanceTotal === 2 && allDoneTodo.acceptanceAllDone === true
  && allDoneTodo.detail.includes('人工步骤已全部确认，待用户验收') && allDoneTodo.detail.includes('待用户验收'), allDoneTodo);
await call('task.accept', { id: t3 });
const afterAcceptInbox = service.buildInbox(await stateNow());
check('only actual user acceptance removes the review todo', !afterAcceptInbox.items.some((item) => item.kind === 'review' && item.taskId === t3));

const madeT4 = await call('task.create', {
  title: '待确认笔记同步测试',
  description: '任务目标\n1. 确认或拒绝共享笔记后，待确认笔记待办应立即移除。',
  requirement_id: r3,
}, agentS1);
const t4 = madeT4.task.id;
await call('task.claim', { id: t4 }, agentS2);
const pendingNote4 = (await call('task.add_note', { task_id: t4, content: '## 待确认\n1. 这条笔记等待用户确认。', needs_confirmation: true }, agentS2)).note;
check('a pending shared note appears as a note-review todo with its detail text',
  service.buildInbox(await stateNow()).items.some((item) => item.kind === 'note-review' && item.taskId === t4 && item.noteIds.includes(pendingNote4.id) && item.detail.includes('待确认共享笔记')));
const confirmedNote4 = await call('task.confirm_note', { task_id: t4, note_id: pendingNote4.id });
const noteInboxAfter = service.buildInbox(await stateNow());
check('confirming a shared note removes its pending todo and returns a synced inbox on the same user action',
  !noteInboxAfter.items.some((item) => item.kind === 'note-review' && item.taskId === t4)
  && confirmedNote4.inbox && !confirmedNote4.inbox.items.some((item) => item.kind === 'note-review' && item.taskId === t4), confirmedNote4.inbox);

const proposed = await call('memory.propose', {
  kind: 'decision', title: '待确认候选同步测试', content: '## 决定\n1. 候选确认后应立即移出待办。', scope: 'workspace',
}, agentS1);
const proposedId = proposed.memory.id;
check('a candidate memory appears in the pending inbox with direct-review guidance',
  service.buildInbox(await stateNow()).items.some((item) => item.kind === 'candidate' && item.memoryId === proposedId && item.detail.includes('确认生效')));
const confirmedCandidate = await call('memory.confirm', { id: proposedId });
const candidateInboxAfter = service.buildInbox(await stateNow());
check('confirming a candidate removes its todo and returns the synced inbox immediately',
  !candidateInboxAfter.items.some((item) => item.kind === 'candidate' && item.memoryId === proposedId)
  && confirmedCandidate.inbox && !confirmedCandidate.inbox.items.some((item) => item.kind === 'candidate' && item.memoryId === proposedId), confirmedCandidate.inbox);

const historyReport = await call('requirement.report', {
  id: r3, report_title: '历史回查测试汇报', report_content: '## 汇报时进度\n1. 第一轮完成。\n2. 第二轮继续。',
}, agentS1);
const historyId = historyReport.message.id;
const beforeHistoryDismiss = service.buildInbox(await stateNow());
const dismissedHistory = await call('inbox.dismiss', { id: historyId });
const historyState = await stateNow();
const historyInbox = service.buildInbox(historyState);
const storedHistory = historyState.inboxMessages.find((item) => item.id === historyId);
check('dismissing an unread report moves it into dismissed history while preserving unread state and full body',
  dismissedHistory.message.dismissedAt && storedHistory && storedHistory.readAt === null
  && storedHistory.body.includes('第二轮继续')
  && !historyInbox.messages.some((item) => item.id === historyId)
  && historyInbox.dismissedMessages.some((item) => item.id === historyId && item.body.includes('第二轮继续') && item.readAt === null)
  && historyInbox.unreadMessageCount === historyInbox.messages.filter((item) => !item.readAt).length
  && historyInbox.unreadMessageCount === beforeHistoryDismiss.unreadMessageCount - 1, { storedHistory, historyInbox: { unread: historyInbox.unreadMessageCount, dismissed: historyInbox.dismissedMessages.length } });
const historyRead = await call('inbox.mark_read', { id: historyId });
const historyInboxRead = service.buildInbox(await stateNow());
check('a dismissed history report can still be opened and marked read without returning to active messages',
  historyRead.message.readAt && historyInboxRead.dismissedMessages.find((item) => item.id === historyId)?.readAt
  && !historyInboxRead.messages.some((item) => item.id === historyId), historyInboxRead.dismissedMessages.find((item) => item.id === historyId));

// ---------------------------------------------------------------- tool and prompt exposure
registerTools({ tools: ctx.tools, systemPrompt: { section: () => () => {} } }, service);
const hubReq = toolDefs.find((definition) => definition.name === 'hub_requirement');
check('hub_requirement exposes coordinator and report actions and fields', Boolean(hubReq)
  && hubReq.description.includes('set_coordinator') && hubReq.description.includes('report (')
  && Boolean(hubReq.parameters.properties.coordinator_session_id) && Boolean(hubReq.parameters.properties.report_title) && Boolean(hubReq.parameters.properties.report_content)
  && hubReq.description.includes('milestone reports are messages, not project-memory candidates'), hubReq?.parameters ? Object.keys(hubReq.parameters.properties) : null);
const promptSource = fs.readFileSync(path.join(process.cwd(), 'host', 'index.js'), 'utf8');
check('system prompt explains coordinator duties, reporting facts and non-blocking behavior', promptSource.includes('需求协调与汇报') && promptSource.includes('汇报必须以任务实际结果、状态和事件为依据') && promptSource.includes('协调者离线或唤醒失败不会阻塞任务执行与验收'));

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exitCode = failed > 0 ? 1 : 0;
