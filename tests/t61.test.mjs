import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'wh-t61-'));
process.env.DSH_HOME = tempRoot;
const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installSharedActions } = await import('../host/actions-shared.js');
const { installRequirementActions } = await import('../host/actions-requirements.js');
const { installTaskActions } = await import('../host/actions-tasks.js');
const { installMemoryActions } = await import('../host/actions-memory.js');
const { installSessionActions } = await import('../host/actions-sessions.js');
for (const install of [installSharedActions, installRequirementActions, installTaskActions, installMemoryActions, installSessionActions]) install(HubService);

const W = { id: 'ws-t61-isolated', title: 'T-61 isolated', defaultEnvironmentId: 'env-t61', sessionIds: [], archivedSessionIds: [], getSessionHeaders: () => [] };
const agents = new Map();
const sessionWorkspaces = new Map();
const resolutionCalls = [];
const promptCalls = [];
const followupCalls = [];
const inbox = new Map(); // Models durable prompt RPC receipts across HubService instances.
const warnings = [];
let onResolve;
let afterAdmission;
let onFollowup;
function agent(name) {
  const id = `session-t61-${name}`;
  const value = {
    id, sections: [], session: { header: { origin: null, isSeeded: false, cwd: tempRoot } },
    followup(message) { followupCalls.push({ id, message }); return onFollowup?.(id, message); },
  };
  agents.set(id, value);
  sessionWorkspaces.set(id, W);
  return value;
}
const a = agent('executor');
const b = agent('reporter');
const c = agent('waiter-c');
const d = agent('waiter-d');
const ctx = {
  logger: { warn: (message) => warnings.push(message) },
  workspaceRegistry: {
    get: (id) => id === W.id ? W : undefined, list: () => [W], resolveBySession: (id) => sessionWorkspaces.get(id),
    environments: { mainDirectory: () => tempRoot }, archivedSessionIds: W.archivedSessionIds,
  },
  sessionController: {
    async resolveAgent(id) {
      resolutionCalls.push(id);
      return (await onResolve?.(id)) || { agent: agents.get(id) };
    },
    async prompt(request) {
      promptCalls.push(request);
      const key = JSON.stringify([request.sessionId, request.requestId]);
      if (inbox.has(key)) return { accepted: true };
      inbox.set(key, request);
      return afterAdmission ? afterAdmission(request) : { accepted: true };
    },
  },
  agents: { get: (id) => agents.get(id) },
  get: () => null,
};
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [W.id]: 'auto' });
let service = new HubService(ctx);
const sql = new DatabaseSync(path.join(store.dataRoot(), 'hub.sqlite'));
const taskRow = sql.prepare('SELECT data_json FROM tasks WHERE workspace_id = ? AND id = ?');
const notesRows = sql.prepare('SELECT data_json FROM task_notes WHERE workspace_id = ? AND task_id = ?');
const taskOf = (id) => JSON.parse(taskRow.get(W.id, id).data_json);
const notesOf = (id) => notesRows.all(W.id, id).map((row) => JSON.parse(row.data_json));
const waitOf = (id, wait) => taskOf(id).collaborationWaits.find((row) => row.id === wait.id);
const deliveryOf = (id, requestId) => taskOf(id).collaborationWakeDeliveries?.find((row) => row.requestId === requestId);
const call = (action, payload, actor) => service.handleAction(W.id, action, payload, actor ? { agent: actor } : {});
const report = (id, extra = {}) => call('task.deliver_report', { task_id: id, report: '## 复核报告\n1. 隔离样本可继续。', progress_key: ' READY ', ...extra }, b);
const retry = (id, wait, actor) => call('task.retry_wake', { task_id: id, wait_id: wait.id }, actor);
const waitFor = async (id, who, hint) => (await call('task.wait_for', { task_id: id, signals: ['ready'], resume_hint: hint }, who)).wait;
const add = (id, who) => call('task.add_collaborator', { task_id: id, session_id: who.id }, a);
const unavailable = { error: { code: 'session/agent-busy', message: '替身在调用投递前不可用' } };
const cover = async (label, verify) => {
  try { await verify(); console.log('PASS', label); passed += 1; }
  catch (error) { console.error('FAIL', label, error); failed += 1; }
};
let passed = 0;
let failed = 0;

async function fixture(title, waiters = [c]) {
  const { task } = await call('task.create', { title }, a);
  const id = task.id;
  await call('task.claim', { id }, a);
  await add(id, b);
  for (const who of waiters) if (who !== a) await add(id, who);
  await call('task.set_delivery', { task_id: id, delivery_mode: 'task_delivery', allowed_actions: ['post_report', 'mark_progress'] });
  await call('task.define_progress', { task_id: id, progress_key: 'ready', owner_session_id: b.id }, a);
  const waits = [];
  for (const who of waiters) waits.push(await waitFor(id, who, `resume ${who.id}`));
  return { id, waits };
}

function failWakeStatus(status, sessionId) {
  // Only the test process and its temporary database see this trigger.
  const target = sessionId === c.id ? 'session-t61-waiter-c' : 'session-t61-waiter-d';
  sql.exec(`CREATE TRIGGER reject_wake_status BEFORE UPDATE ON tasks
    WHEN EXISTS (SELECT 1 FROM json_each(NEW.data_json, '$.collaborationWakeDeliveries')
      WHERE json_extract(value, '$.status') = '${status}' AND json_extract(value, '$.sessionId') = '${target}')
    BEGIN SELECT RAISE(ABORT, 'isolated wake write failed'); END`);
  return () => sql.exec('DROP TRIGGER reject_wake_status');
}

try {
  await cover('verbatim report commits before any resolve, and two waits for one session share a durable ID', async () => {
    const { id, waits: [first, second] } = await fixture('普通回传和历史合并', [c, d]);
    const fixtureState = await store.loadState(W.id);
    const task = fixtureState.tasks.find((item) => item.id === id);
    // The public API permits only one active wait per session; cover a merged historical fixture.
    const parallelWait = { ...first, id: 'WT-fixture-coalesced', resumeHint: '第二条继续提示' };
    task.collaborationWaits.push(parallelWait);
    await store.saveState(fixtureState);
    const verbatimReport = '\r\n## 复核报告 2026\r\n```md\r\n### 围栏内标题\r\n1. 3.14 及尾部空格  \r\n```\r\n';
    const before = promptCalls.length;
    let observed = 0;
    onResolve = (sid) => {
      const pending = taskOf(id).collaborationWakeDeliveries;
      if ([c.id, d.id].includes(sid)) {
        assert.equal(pending.length, 2);
        assert.equal(notesOf(id)[0].id, pending[0].noteId);
        assert.equal(notesOf(id)[0].content, verbatimReport);
        assert.equal(pending.find((item) => item.sessionId === sid).status, 'sending');
        observed += 1;
      }
    };
    const result = await report(id, { report: verbatimReport }).finally(() => { onResolve = null; });
    assert.equal(observed, 2);
    assert.equal(result.note.content, verbatimReport);
    assert.equal(result.receipt.saved, true);
    assert.equal(result.receipt.progressKey, 'ready');
    assert.equal(result.receipt.wakes, 2);
    assert.equal(result.receipt.waitsSatisfied, 3);
    assert.match(result.message, /仅表示入队接收/);
    assert.equal(promptCalls.length - before, 2);
    const firstCall = promptCalls.slice(before).find((item) => item.sessionId === c.id);
    const secondCall = promptCalls.slice(before).find((item) => item.sessionId === d.id);
    assert.notEqual(firstCall.requestId, secondCall.requestId);
    assert.deepEqual(deliveryOf(id, firstCall.requestId).waitIds, [first.id, parallelWait.id].sort());
    assert.match(firstCall.content[0].text, /第二条继续提示/);
    for (const wait of [first, parallelWait, second]) assert.equal(waitOf(id, wait).status, 'woken');
    const duplicate = await report(id);
    assert.equal(duplicate.receipt.notNeeded, true);
    assert.equal(duplicate.receipt.progressAlreadyReached, true);
    assert.equal((await retry(id, parallelWait)).already, true);
    assert.equal(promptCalls.length - before, 2);
  });

  await cover('failed initial SQLite write rolls back note, progress and outbox without any transport call', async () => {
    const { id, waits: [wait] } = await fixture('首次落库失败');
    const resolves = resolutionCalls.length;
    const prompts = promptCalls.length;
    const fallbacks = followupCalls.length;
    sql.exec("CREATE TRIGGER reject_note BEFORE INSERT ON task_notes BEGIN SELECT RAISE(ABORT, 'isolated note write failed'); END");
    try { await assert.rejects(report(id), (error) => error.code === 'hub/action-failed' && error.message.includes('isolated note write failed')); }
    finally { sql.exec('DROP TRIGGER reject_note'); }
    assert.equal(resolutionCalls.length, resolves);
    assert.equal(promptCalls.length, prompts);
    assert.equal(followupCalls.length, fallbacks);
    assert.equal(notesOf(id).length, 0);
    assert.equal(taskOf(id).collaborationWakeDeliveries, undefined);
    assert.equal(taskOf(id).collaborationSignals[0].status, 'pending');
    assert.equal(waitOf(id, wait).status, 'waiting');
  });

  await cover('failure to reserve transport retains pending work, no resolution, and retries with original ID', async () => {
    const { id, waits: [wait] } = await fixture('投递尝试写入失败');
    const before = resolutionCalls.length;
    const clear = failWakeStatus('sending', c.id);
    let response;
    try { response = await report(id); } finally { clear(); }
    assert.equal(resolutionCalls.length, before);
    assert.equal(response.receipt.saved, true);
    assert.equal(response.receipt.deliveryCounts.pending, 1);
    const pending = response.wakes[0];
    assert.equal(deliveryOf(id, pending.requestId).status, 'pending');
    const recovered = await retry(id, wait);
    assert.equal(recovered.wakes[0].requestId, pending.requestId);
    assert.equal(recovered.woken, true);
  });

  await cover('post-admission save failure leaves durable in-flight state; a fresh Hub recovers acceptance once', async () => {
    const { id, waits: [wait, other] } = await fixture('回执保存失败', [c, d]);
    const before = inbox.size;
    const clear = failWakeStatus('accepted', c.id);
    let result;
    try { result = await report(id); } finally { clear(); }
    const original = result.wakes.find((entry) => entry.sessionId === c.id);
    assert.equal(original.status, 'unknown');
    assert.equal(result.receipt.wakes, 1);
    assert.equal(result.receipt.deliveryCounts.unknown, 1);
    assert.equal(waitOf(id, wait).status, 'satisfied');
    assert.equal(waitOf(id, other).status, 'woken');
    assert.equal(deliveryOf(id, original.requestId).status, 'sending');
    assert.equal(notesOf(id)[0].id, result.note.id);
    assert.equal(inbox.size, before + 2);
    service = new HubService(ctx);
    const recovered = await retry(id, wait, c);
    assert.equal(recovered.wakes[0].requestId, original.requestId);
    assert.equal(recovered.woken, true);
    assert.equal(deliveryOf(id, original.requestId).status, 'accepted');
    assert.equal(inbox.size, before + 2);
  });

  await cover('mixed successful and definite pre-send failure outcomes keep the report and exclude failures from success', async () => {
    const { id, waits: [wait] } = await fixture('混合回执', [c, d]);
    onResolve = (sid) => sid === c.id ? unavailable : null;
    const result = await report(id).finally(() => { onResolve = null; });
    const outcome = result.wakes.find((entry) => entry.sessionId === c.id);
    assert.equal(outcome.status, 'failed');
    assert.equal(result.receipt.wakes, 1);
    assert.equal(result.receipt.deliveryCounts.failed, 1);
    assert.match(result.message, /投递失败 1 条/);
    assert.equal(notesOf(id)[0].id, result.note.id);
    assert.equal(waitOf(id, wait).wakeOutcome, 'failed');
    const retried = await retry(id, wait);
    assert.equal(retried.wakes[0].requestId, outcome.requestId);
    assert.equal(retried.woken, true);
  });

  await cover('missing explicit prompt acknowledgement is unconfirmed; retry uses same ID and never downgrades', async () => {
    const { id, waits: [wait] } = await fixture('现代回执不明');
    const before = inbox.size;
    afterAdmission = () => ({ accepted: false });
    const result = await report(id).finally(() => { afterAdmission = null; });
    const original = result.wakes[0];
    assert.equal(original.status, 'unknown');
    assert.equal(result.receipt.wakes, 0);
    assert.match(result.message, /接收待确认/);
    const prompt = ctx.sessionController.prompt;
    ctx.sessionController.prompt = undefined;
    const fallbackCount = followupCalls.length;
    try { assert.equal((await retry(id, wait)).wakes[0].status, 'unknown'); }
    finally { ctx.sessionController.prompt = prompt; }
    assert.equal(followupCalls.length, fallbackCount);
    assert.equal((await retry(id, wait)).wakes[0].requestId, original.requestId);
    assert.equal(inbox.size, before + 1);
  });

  await cover('unconfirmed compatibility followup is not re-sent through any channel', async () => {
    const { id, waits: [wait] } = await fixture('兼容接口不明');
    const prompt = ctx.sessionController.prompt;
    ctx.sessionController.prompt = undefined;
    onFollowup = () => { throw new Error('替身接到消息后丢失回执'); };
    let result;
    try { result = await report(id); }
    finally { onFollowup = null; ctx.sessionController.prompt = prompt; }
    assert.equal(result.wakes[0].status, 'unknown');
    assert.equal(result.wakes[0].via, 'agent.followup');
    assert.equal(result.wakes[0].retryable, false);
    assert.equal(waitOf(id, wait).wakeOutcome, 'unknown');
    const before = [resolutionCalls.length, promptCalls.length, followupCalls.length];
    assert.equal((await retry(id, wait)).woken, false);
    assert.deepEqual([resolutionCalls.length, promptCalls.length, followupCalls.length], before);
  });

  await cover('cancel, collaborator removal/rejoin, and manual report never revive old waits', async () => {
    const { id, waits: [first, second] } = await fixture('旧等待不得复活', [c, d]);
    await call('task.cancel_wait', { task_id: id, wait_id: first.id }, c);
    await call('task.remove_collaborator', { task_id: id, session_id: d.id }, a);
    await add(id, d);
    const before = promptCalls.length;
    const manual = await call('task.deliver_report', { task_id: id, report: '## 人工转录\n1. 保留来源。', reported_session_id: b.id, progress_key: 'ready' }, a);
    assert.equal(manual.receipt.notNeeded, true);
    assert.equal(manual.note.reportedFromSessionId, b.id);
    assert.equal(manual.note.authorSessionId, a.id);
    assert.ok(manual.note.transcribedByLabel);
    assert.equal(waitOf(id, second).status, 'cancelled');
    assert.equal(promptCalls.length, before);
    await assert.rejects(retry(id, second, d), { code: 'task/wait-not-satisfied' });
  });

  await cover('actual collaborator exit and executor reassignment invalidate already-satisfied waits', async () => {
    const { id, waits: [wait, oldExecutor] } = await fixture('角色变化', [c, a]);
    onResolve = () => unavailable;
    await report(id).finally(() => { onResolve = null; });
    const requestId = waitOf(id, wait).wakeRequestId;
    await call('task.leave_collaboration', { task_id: id }, c);
    await add(id, c);
    await call('task.assign', { id, session_id: d.id });
    await call('task.assign', { id, session_id: a.id });
    const before = promptCalls.length;
    assert.equal(deliveryOf(id, requestId).status, 'not_needed');
    assert.equal(waitOf(id, oldExecutor).status, 'cancelled');
    await assert.rejects(retry(id, wait), { code: 'task/wait-not-satisfied' });
    await assert.rejects(retry(id, oldExecutor), { code: 'task/wait-not-satisfied' });
    assert.equal(promptCalls.length, before);
  });

  await cover('direct marking uses the same post-commit gate and rechecks archive after session resolution', async () => {
    const { id, waits: [wait] } = await fixture('宿主会话在解析时归档');
    const before = promptCalls.length;
    let committed = false;
    onResolve = (sid) => {
      if (sid === c.id) {
        committed = taskOf(id).collaborationSignals[0].status === 'reached' && waitOf(id, wait).status === 'satisfied';
        W.archivedSessionIds.push(sid);
      }
    };
    let result;
    try { result = await call('task.signal_progress', { task_id: id, progress_key: 'ready' }, b); }
    finally { onResolve = null; W.archivedSessionIds.length = 0; }
    assert.equal(committed, true);
    assert.equal(result.wakes[0].status, 'not_needed');
    assert.equal(waitOf(id, wait).status, 'cancelled');
    assert.equal(promptCalls.length, before);
  });

  await cover('retry after workspace movement or task review skips the original delivery', async () => {
    for (const change of ['workspace', 'review']) {
      const { id, waits: [wait] } = await fixture(`重试的状态变化 ${change}`);
      onResolve = () => unavailable;
      await report(id).finally(() => { onResolve = null; });
      if (change === 'workspace') sessionWorkspaces.set(c.id, { id: 'other-isolated-workspace' });
      else await call('task.submit', { id, result_summary: '隔离样本进入待验收。' }, a);
      const before = resolutionCalls.length;
      try { assert.equal((await retry(id, wait)).wakes[0].status, 'not_needed'); }
      finally { sessionWorkspaces.set(c.id, W); }
      assert.equal(resolutionCalls.length, before);
    }
  });

  await cover('closing an unconfirmed delivery does not rewrite possible earlier acceptance', async () => {
    for (const cancel of [false, true]) {
      const { id, waits: [wait] } = await fixture('未确认接收后永久阻止再投递');
      afterAdmission = () => { throw new Error('接收后丢失本次回执'); };
      const result = await report(id).finally(() => { afterAdmission = null; });
      const { requestId } = result.wakes[0];
      assert.equal(result.wakes[0].status, 'unknown');
      const before = [resolutionCalls.length, promptCalls.length, inbox.size];
      if (cancel) {
        await call('task.cancel_wait', { task_id: id, wait_id: wait.id }, c);
        await assert.rejects(retry(id, wait), { code: 'task/wait-not-satisfied' });
      } else {
        W.archivedSessionIds.push(c.id);
        try {
          const attempt = await retry(id, wait);
          assert.equal(attempt.wakes[0].status, 'not_needed');
          assert.equal(attempt.wakes[0].previousOutcome, 'unknown');
          assert.match(attempt.message, /此前尝试的接收结果仍待确认/);
        } finally { W.archivedSessionIds.length = 0; }
      }
      assert.equal(deliveryOf(id, requestId).status, 'unknown');
      assert.ok(deliveryOf(id, requestId).closedAt);
      assert.match(deliveryOf(id, requestId).error, /接收后丢失本次回执/);
      assert.equal(waitOf(id, wait).status, 'cancelled');
      assert.deepEqual([resolutionCalls.length, promptCalls.length, inbox.size], before);
    }
  });

  await cover('merged retry retains the ID, omits a cancelled member and admits at most once under concurrent retry', async () => {
    const { id, waits: [wait] } = await fixture('合并等待中一条取消');
    const snapshot = await store.loadState(W.id);
    const removed = { ...wait, id: 'WT-cancelled-fixture', resumeHint: '不得在重试消息中再次发出的继续提示' };
    snapshot.tasks.find((task) => task.id === id).collaborationWaits.push(removed);
    await store.saveState(snapshot);
    afterAdmission = () => { throw new Error('首次入队后回执丢失'); };
    const delivered = await report(id).finally(() => { afterAdmission = null; });
    const original = delivered.wakes[0];
    assert.equal(original.status, 'unknown');
    assert.equal(original.waitIds.length, 2);
    await call('task.cancel_wait', { task_id: id, wait_id: removed.id }, c);
    const before = [promptCalls.length, inbox.size];
    const receipts = await Promise.all([retry(id, wait), retry(id, wait)]);
    assert.deepEqual(receipts.map((item) => item.already).sort(), [false, true]);
    assert.equal(promptCalls.length, before[0] + 1);
    const resumed = promptCalls.at(-1);
    assert.equal(resumed.requestId, original.requestId);
    assert.doesNotMatch(resumed.content[0].text, /不得在重试消息中再次发出的继续提示/);
    assert.equal(waitOf(id, removed).status, 'cancelled');
    assert.equal(inbox.size, before[1]);
  });

  await cover('legacy attempt without a saved request identifier cannot be presumed unsent', async () => {
    const { id, waits: [wait] } = await fixture('旧等待无可恢复标识');
    const snapshot = await store.loadState(W.id);
    const stored = snapshot.tasks.find((task) => task.id === id).collaborationWaits.find((row) => row.id === wait.id);
    Object.assign(stored, { status: 'satisfied', wakeAttempts: 1, wakeError: '旧版未能确认结果' });
    await store.saveState(snapshot);
    const before = resolutionCalls.length;
    assert.equal((await retry(id, wait)).wakes[0].status, 'unknown');
    assert.equal(waitOf(id, wait).wakeRetryable, false);
    assert.equal(resolutionCalls.length, before);
  });
} finally {
  sql.close();
}
console.log(JSON.stringify({ passed, failed, tempRoot }));
if (failed) process.exitCode = 1;
