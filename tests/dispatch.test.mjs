import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-dispatch-'));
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
  id: 'ws-dispatch-test',
  title: 'dispatch test workspace',
  defaultEnvironmentId: 'env-dispatch',
  sessionIds: [],
  archivedSessionIds: [],
  getSessionHeaders: () => [],
};
const liveAgents = new Map();
const sessionWorkspace = new Map();
const followups = [];
const toolDefs = [];
const createdSessions = [];
let newSessionSeq = 0;
let subagentSeq = 0;
function makeAgent(id) {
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
const agentS1 = makeAgent('session-dispatch-s1');
const agentS2 = makeAgent('session-dispatch-s2');
const agentS3 = makeAgent('session-dispatch-s3');
const subagentActivations = [];
const fakeSubagents = {
  async startActivation(spec) {
    subagentSeq += 1;
    const childId = `session-dispatch-child-${subagentSeq}`;
    subagentActivations.push({ childId, spec });
    return { childId, id: childId, name: spec.name || 'dispatch-child' };
  },
};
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
    async create() {
      newSessionSeq += 1;
      const sessionId = `session-dispatch-new-${newSessionSeq}`;
      createdSessions.push(sessionId);
      makeAgent(sessionId);
      return { sessionId };
    },
    resolveAgent: async (id) => (liveAgents.has(id) ? { agent: liveAgents.get(id) } : { error: { message: 'no active agent' } }),
    rename: async () => {},
  },
  agents: { get: (id) => liveAgents.get(id) || null },
  tools: { register: (definition) => { toolDefs.push(definition); return () => {}; }, restrict: () => {}, guard: () => {} },
  get: (name) => {
    if (name === 'worktrees') return {};
    if (name === 'subagents') return fakeSubagents;
    return null;
  },
};
const service = new HubService(ctx);
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [W.id]: 'auto' });
const call = (action, payload = {}, agent = null) => service.handleAction(W.id, action, payload, agent ? { agent } : {});
const stateNow = () => store.loadState(W.id);
const taskNow = async (id) => (await stateNow()).tasks.find((task) => task.id === id);
const followupsTo = (id) => followups.filter((entry) => entry.id === id);
const followupTexts = (id) => followupsTo(id).map((entry) => String(entry.message.content?.[0]?.text || ''));
const setMode = async (mode) => call('settings.update', { auto_cleanup: false, dispatch_mode: mode });
const createReq = async (title) => {
  const made = await call('requirement.create', { title, description: `验证${title}` }, agentS1);
  await call('requirement.confirm', { id: made.requirement.id });
  await call('requirement.start', { id: made.requirement.id });
  return made.requirement.id;
};

// ---------------------------------------------------------------- default mode is suggest
const defaultSettings = await store.loadSettings();
check('dispatch mode defaults to suggest when no workspace override exists', defaultSettings.dispatchModes?.[W.id] === undefined && service.dispatchModeFor(defaultSettings, W.id) === 'suggest');
const r1 = await createReq('队列路由主需求');
const madeT10 = await call('task.create', { title: '同需求已完成任务', requirement_id: r1, description: '作为相关会话来源' }, agentS1);
const t10 = madeT10.task.id;
check('suggest mode leaves a new requirement task unclaimed and returns a suggest decision', madeT10.task.status === 'unclaimed' && madeT10.task.executor === null && madeT10.dispatchDecision?.mode === 'suggest' && madeT10.dispatchDecision?.action === 'suggest', madeT10);
const claimT10 = await call('task.claim', { id: t10 }, agentS3);
check('another session can still manually claim a task in suggest mode', claimT10.task.status === 'in_progress' && claimT10.task.executor.sessionId === agentS3.id);
await call('task.submit', { id: t10, result_summary: '已完成同需求前置任务。' }, agentS3);
check('manual claim clears queue state and leaves the session available with a related review task', (await taskNow(t10)).status === 'review' && (await taskNow(t10)).queueState === null);

// ---------------------------------------------------------------- queue mode: enqueue linked session, no wake
await setMode('queue');
const followupsToS3BeforeQueue = followupsTo(agentS3.id).length;
const madeT11 = await call('task.create', { title: '自动入队任务A', requirement_id: r1, description: '应进入已参与同需求会话的队列' }, agentS1);
const t11 = madeT11.task.id;
check('queue mode auto-enqueues a requirement task to an existing related session', madeT11.dispatchDecision?.mode === 'queue' && madeT11.dispatchDecision?.action === 'queued' && madeT11.task.executor?.sessionId === agentS3.id && madeT11.task.queueState === 'queued' && madeT11.task.dispatchSource === 'auto-queue' && madeT11.task.dispatchLock === false && madeT11.task.queuePosition === 1, madeT11);
check('auto-enqueue explains the decision and records the chosen session', madeT11.task.dispatchReason.includes('自动入队') && madeT11.task.dispatchReason.includes('已在需求') && madeT11.task.dispatchReason.includes('目标会话'), madeT11.task.dispatchReason);
check('queue mode does not wake an idle session merely to enqueue', followupsTo(agentS3.id).length === followupsToS3BeforeQueue, followupsTo(agentS3.id).length);
check('the requirement coordinator/source is not auto-selected as executor', madeT11.task.executor?.sessionId !== agentS1.id && followupsTo(agentS1.id).every((entry) => !String(entry.message.content?.[0]?.text || '').includes('队列下一项')), { executor: madeT11.task.executor, s1: followupTexts(agentS1.id) });

// ---------------------------------------------------------------- claim + queue ordering + submit wake
const claimedT11 = await call('task.claim', { id: t11 }, agentS3);
check('claiming a queued task makes it active and clears queue state', claimedT11.task.status === 'in_progress' && claimedT11.task.queueState === null && claimedT11.task.queuePosition === null);
const madeT12 = await call('task.create', { title: '自动入队任务B', requirement_id: r1 }, agentS1);
const t12 = madeT12.task.id;
check('a second queued task is appended behind the active work and not woken while the session is busy', madeT12.task.executor?.sessionId === agentS3.id && madeT12.task.queueState === 'queued' && madeT12.task.queuePosition === 1 && followupsTo(agentS3.id).filter((entry) => String(entry.message.content?.[0]?.text || '').includes(t12)).length === 0, madeT12);
const followupsBeforeT11Submit = followupsTo(agentS3.id).length;
await call('task.submit', { id: t11, result_summary: '任务A完成，准备接取队列下一项。' }, agentS3);
const afterT11 = await taskNow(t11);
check('submitting the active task notifies the same session about the next queued task exactly once', afterT11.status === 'review' && followupsTo(agentS3.id).length === followupsBeforeT11Submit + 1 && followupTexts(agentS3.id).some((text) => text.includes('队列下一项') && text.includes(t12)), followupTexts(agentS3.id).slice(-3));
const submittedFollowupCount = followupsTo(agentS3.id).length;
const madeT13 = await call('task.create', { title: '自动入队任务C', requirement_id: r1 }, agentS1);
const t13 = madeT13.task.id;
check('a new task queued behind an already-notified next task does not send a duplicate wake', madeT13.task.executor?.sessionId === agentS3.id && madeT13.task.queuePosition === 2 && followupsTo(agentS3.id).length === submittedFollowupCount, { position: madeT13.task.queuePosition, before: submittedFollowupCount, after: followupsTo(agentS3.id).length });

// ---------------------------------------------------------------- pause / resume / reassign / clear
await call('task.queue_pause', { session_id: agentS3.id, reason: '暂停队列测试' });
let st = await stateNow();
check('the user can pause a session queue and the queue pause is persisted', st.sessionRecords.find((record) => record.id === agentS3.id)?.queuePaused === true && st.events.some((event) => event.action === 'queue-paused' && event.sessionId === agentS3.id));
const pauseFollowups = followupsTo(agentS3.id).length;
await call('task.queue_resume', { session_id: agentS3.id });
check('resuming an idle session queue re-notifies the first queued task', followupsTo(agentS3.id).length === pauseFollowups + 1 && followupTexts(agentS3.id).slice(-1)[0].includes(t12), followupTexts(agentS3.id).slice(-2));
const moved = await call('task.enqueue', { id: t13, session_id: agentS2.id, reason: '把任务C移到另一会话队列' });
check('a queued task can be reassigned to another session queue with the manual lock recorded', moved.task.executor?.sessionId === agentS2.id && moved.task.queueState === 'queued' && moved.task.dispatchLock === true && moved.task.dispatchSource === 'manual-queue' && moved.task.queuePosition === 1, moved.task);
check('moving a queued task does not leave it in the old session queue', !(await stateNow()).tasks.some((task) => task.id === t13 && task.executor?.sessionId === agentS3.id && task.queueState === 'queued'));
const cleared = await call('task.queue_clear', { session_id: agentS2.id, reason: '清空队列测试' });
st = await stateNow();
check('clearing a session queue releases queued tasks to the claim pool and records them', cleared.releasedTaskIds.includes(t13) && st.tasks.find((task) => task.id === t13).status === 'unclaimed' && st.tasks.find((task) => task.id === t13).executor === null && st.tasks.find((task) => task.id === t13).queueState === null && st.events.some((event) => event.action === 'queue-cleared' && event.taskId === t13), { released: cleared.releasedTaskIds, task: st.tasks.find((task) => task.id === t13) });

// ---------------------------------------------------------------- pause blocks auto wake after submit, resume re-delivers
const t12Claim = await call('task.claim', { id: t12 }, agentS3);
const madeT14 = await call('task.create', { title: '暂停期间排队任务D', requirement_id: r1 }, agentS1);
const t14 = madeT14.task.id;
check('an active session can hold a queued next task while executing', t12Claim.task.status === 'in_progress' && madeT14.task.executor?.sessionId === agentS3.id && madeT14.task.queuePosition === 1, madeT14);
await call('task.queue_pause', { session_id: agentS3.id });
const followupsBeforePausedSubmit = followupsTo(agentS3.id).length;
await call('task.submit', { id: t12, result_summary: '暂停队列时提交，不应唤醒下一项。' }, agentS3);
check('a paused queue does not deliver the next task after submit', followupsTo(agentS3.id).length === followupsBeforePausedSubmit && (await taskNow(t14)).queueState === 'queued', followupTexts(agentS3.id).slice(-2));
await call('task.queue_resume', { session_id: agentS3.id });
check('resuming the queue delivers the pending next task once', followupsTo(agentS3.id).length === followupsBeforePausedSubmit + 1 && followupTexts(agentS3.id).slice(-1)[0].includes(t14), followupTexts(agentS3.id).slice(-2));
await call('task.queue_clear', { session_id: agentS3.id, reason: '清理测试队列' });

// ---------------------------------------------------------------- auto mode: existing session + wake
await setMode('suggest');
const r2 = await createReq('自动派发测试需求');
const madeT20 = await call('task.create', { title: '自动派发需求的前置任务', requirement_id: r2 }, agentS1);
const t20 = madeT20.task.id;
await call('task.claim', { id: t20 }, agentS2);
await call('task.submit', { id: t20, result_summary: '前置任务完成，会话空闲。' }, agentS2);
await setMode('auto');
const followupsBeforeT21 = followupsTo(agentS2.id).length;
const madeT21 = await call('task.create', { title: '自动派发任务E', requirement_id: r2 }, agentS1);
const t21 = madeT21.task.id;
check('auto mode enqueues to a related idle session, wakes it, and records the decision', madeT21.dispatchDecision?.mode === 'auto' && ['woke', 'queued'].includes(madeT21.dispatchDecision?.action) && madeT21.task.executor?.sessionId === agentS2.id && madeT21.task.queueState === 'queued' && madeT21.task.dispatchSource === 'auto-dispatch' && followupsTo(agentS2.id).length === followupsBeforeT21 + 1 && followupTexts(agentS2.id).slice(-1)[0].includes('队列下一项') && followupTexts(agentS2.id).slice(-1)[0].includes(t21), { task: madeT21.task, decision: madeT21.dispatchDecision, followup: followupTexts(agentS2.id).slice(-1) });
const madeT22 = await call('task.create', { title: '自动派发任务F', requirement_id: r2 }, agentS1);
const t22 = madeT22.task.id;
check('auto mode appends a second task to the queue without duplicating the first wake', madeT22.task.executor?.sessionId === agentS2.id && madeT22.task.queueState === 'queued' && madeT22.task.queuePosition === 2 && followupsTo(agentS2.id).length === followupsBeforeT21 + 1, { task: madeT22.task, followups: followupsTo(agentS2.id).length });
const claimedT21 = await call('task.claim', { id: t21 }, agentS2);
check('the session can claim the auto-queued next task and queue state clears', claimedT21.task.status === 'in_progress' && claimedT21.task.queueState === null);
const followupsBeforeT21Submit = followupsTo(agentS2.id).length;
await call('task.submit', { id: t21, result_summary: '自动派发任务E完成。' }, agentS2);
check('after submit the next auto-queued task is delivered to the session', followupsTo(agentS2.id).length === followupsBeforeT21Submit + 1 && followupTexts(agentS2.id).slice(-1)[0].includes(t22), followupTexts(agentS2.id).slice(-2));

// ---------------------------------------------------------------- manual assign locks / reopen unlocks
await setMode('suggest');
const madeLock = await call('task.create', { title: '手动锁定测试任务', requirement_id: r2, auto_dispatch: false }, agentS1);
const tLock = madeLock.task.id;
const assigned = await call('task.assign', { id: tLock, session_id: agentS2.id, reason: '显式锁定给会话' });
check('manual assignment locks the executor and records manual provenance', assigned.task.dispatchLock === true && assigned.task.dispatchSource === 'manual' && assigned.task.queueState === null && assigned.task.dispatchReason.includes('显式锁定'), assigned.task);
await call('task.release', { id: tLock });
check('releasing a manually assigned task clears the executor lock and queue fields', (await taskNow(tLock)).dispatchLock === false && (await taskNow(tLock)).status === 'unclaimed' && (await taskNow(tLock)).queueState === null);

// ---------------------------------------------------------------- queue mode without candidates stays in pool
const r3 = await createReq('无候选自动入队需求');
await setMode('queue');
const madePool = await call('task.create', { title: '无相关会话的自动入队任务', requirement_id: r3 }, agentS1);
check('queue mode leaves a task in the claim pool when no reusable related session exists and never creates a session', madePool.dispatchDecision?.action === 'pool' && madePool.task.status === 'unclaimed' && madePool.task.dispatchReason.includes('留在待认领池') && createdSessions.length === 0, { task: madePool.task, decision: madePool.dispatchDecision, createdSessions });

// ---------------------------------------------------------------- auto mode creates a new independent session only when allowed
const r4 = await createReq('自动新建会话需求');
await setMode('auto');
const sessionsBeforeAutoNew = createdSessions.length;
const madeNew = await call('task.create', { title: '没有相关会话时自动新建会话', requirement_id: r4 }, agentS1);
const tNew = madeNew.task.id;
check('auto mode creates a new independent session when no eligible related session exists', madeNew.dispatchDecision?.action === 'new-session' && createdSessions.length === sessionsBeforeAutoNew + 1 && madeNew.task.executor?.sessionId === createdSessions.at(-1) && madeNew.task.executor?.createdByHub === true && madeNew.task.queueState === 'queued' && madeNew.task.dispatchLock === false && madeNew.task.dispatchReason.includes('独立会话'), { task: madeNew.task, decision: madeNew.dispatchDecision, createdSessions });
check('the newly created session receives the handoff notification', followupTexts(createdSessions.at(-1)).some((text) => text.includes(tNew)), followupTexts(createdSessions.at(-1)).slice(-2));
check('the coordinator/source session still is not chosen as executor when auto-creating', madeNew.task.executor?.sessionId !== agentS1.id);

// ---------------------------------------------------------------- explicit auto_dispatch=false opt-out
const madeOptOut = await call('task.create', { title: '显式不自动派发任务', requirement_id: r4, auto_dispatch: false }, agentS1);
check('auto_dispatch=false leaves a task unclaimed in auto mode and returns no dispatch decision', madeOptOut.task.status === 'unclaimed' && madeOptOut.dispatchDecision === null && madeOptOut.task.autoDispatch === false, madeOptOut);

// ---------------------------------------------------------------- explicit subagent opt-in and concurrency cap
const r5 = await createReq('子代理自动委派需求');
const madeSub = await call('task.create', { title: '允许子代理委派的任务', requirement_id: r5, allow_subagent: true }, agentS1);
const tSub = madeSub.task.id;
check('auto mode can delegate to a subagent only when the task explicitly allows it', madeSub.dispatchDecision?.action === 'subagent' && madeSub.task.executor?.kind === 'subagent' && madeSub.task.executor?.parentSessionId === agentS1.id && madeSub.task.status === 'in_progress' && madeSub.task.queueState === null && madeSub.task.dispatchSource === 'auto' && subagentActivations.length === 1, { task: madeSub.task, decision: madeSub.dispatchDecision, activations: subagentActivations.length });
const madeSub2 = await call('task.create', { title: '父会话已有一个子代理的第二任务', requirement_id: r5, allow_subagent: true }, agentS1);
check('a second auto subagent task for the same parent falls back to a normal route because of the concurrency cap', subagentActivations.length === 1 && madeSub2.task.executor?.kind === 'session' && madeSub2.dispatchDecision?.action === 'new-session', { task: madeSub2.task, decision: madeSub2.dispatchDecision, activations: subagentActivations.length });
const madeNoSub = await call('task.create', { title: '未允许子代理的需求任务', requirement_id: r5 }, agentS1);
check('without allow_subagent, auto dispatch never uses a subagent', madeNoSub.task.executor?.kind !== 'subagent' && subagentActivations.length === 1, madeNoSub.task);

// ---------------------------------------------------------------- tool and prompt exposure
registerTools({ tools: ctx.tools, systemPrompt: { section: () => () => {} } }, service);
const hubTask = toolDefs.find((definition) => definition.name === 'hub_task');
check('hub_task exposes queue actions and dispatch fields with the dispatch guide', Boolean(hubTask)
  && ['enqueue', 'queue_pause', 'queue_resume', 'queue_clear'].every((action) => hubTask.description.includes(action))
  && Boolean(hubTask.parameters.properties.auto_dispatch) && Boolean(hubTask.parameters.properties.allow_subagent)
  && hubTask.description.includes('Automatic routing excludes the requirement coordinator/source and the task creator')
  && hubTask.description.includes('one active child per parent') && hubTask.description.includes('never automatically splits requirements'), hubTask?.parameters ? Object.keys(hubTask.parameters.properties) : null);
const promptSource = fs.readFileSync(path.join(process.cwd(), 'host', 'index.js'), 'utf8');
check('system prompt explains three dispatch modes, queue ordering, coordinator exclusion and manual locks', promptSource.includes('分派与会话队列') && promptSource.includes('仅建议（默认') && promptSource.includes('自动路由排除需求协调者/发起会话和任务创建会话') && promptSource.includes('当前任务提交后再通知下一项') && promptSource.includes('不追溯批量改派') && promptSource.includes('任务中心不自动拆分需求'));

console.log(JSON.stringify({ passed, failed, tempRoot }));
process.exitCode = failed > 0 ? 1 : 0;
