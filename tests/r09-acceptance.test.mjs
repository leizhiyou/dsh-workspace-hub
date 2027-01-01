import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import vm from 'node:vm';

const root = await mkdtemp(path.join(tmpdir(), 'wh-r09-acceptance-'));
const workspaceDir = path.join(await realpath(root), 'workspace');
await mkdir(workspaceDir);
process.env.DSH_HOME = path.join(root, 'profile');
const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installHttpRoute } = await import('../host/http.js');
await import('../host/index.js');

const ws = { id: 'ws-r09-acceptance', title: '隔离人工验收', defaultEnvironmentId: 'env-r09', sessionIds: [], getSessionHeaders: () => [] };
const creator = { id: 'session-r09-creator', sections: [], session: { header: { cwd: root } } };
const runner = { id: 'session-r09-runner', sections: [], session: { header: { cwd: root } } };
const agents = new Map([[creator.id, creator], [runner.id, runner]]);
const cleanupCalls = [];
const messages = [];
const ctx = {
  workspaceRegistry: {
    get: (id) => id === ws.id ? ws : undefined,
    list: () => [ws], resolveBySession: (id) => agents.has(id) ? ws : undefined,
    environments: {
      mainDirectory: () => workspaceDir,
      get: (id) => id === ws.defaultEnvironmentId ? { id, resources: [{ kind: 'dir', path: workspaceDir }] } : undefined,
    },
    archivedSessionIds: [],
  },
  agents: { get: (id) => agents.get(id) },
};
const service = new HubService(ctx);
service.sendToSession = async (...args) => { messages.push(args); };
store.setWorkspaceModes({ [ws.id]: 'manual' });
await store.saveSettings({ autoCleanup: false });
const sql = new DatabaseSync(path.join(store.dataRoot(), 'hub.sqlite'));
after(async () => {
  sql.close();
  store.closeDatabase();
  const target = await realpath(root);
  if (path.dirname(target) === await realpath(tmpdir()) && path.basename(target).startsWith('wh-r09-acceptance-')) {
    await rm(target, { recursive: true, force: true });
  }
});

const taskFrom = (state, id) => state.tasks.find((task) => task.id === id);
const state = () => store.loadState(ws.id);
const stored = async (id) => taskFrom(await state(), id);
const call = (action, id, payload = {}, context = {}) => service.handleAction(ws.id, `task.${action}`, { id, ...payload }, context);
const step = (task, stepId, actorLabel = '你') => call('toggle_acceptance_step', task.id, { step_id: stepId }, { actor: { kind: 'user', label: actorLabel } });
const bulk = (task, ids, extra = {}, context = {}) => call('accept', task.id, {
  bulk_confirm_remaining: true,
  expected_remaining_step_ids: ids,
  expected_submission_version: task.result.submissionVersion,
  ...extra,
}, context);

async function fixture({ cleanup = false, submit = true } = {}) {
  const { task } = await call('create', null, {
    title: '隔离的确认步骤样本',
    acceptance_steps: ['第一项', '第二项', '第三项'].map((action) => ({ action, expect: '可观察' })),
  }, { agent: creator });
  const who = cleanup ? { ...runner, id: `session-r09-${task.id}-isolated` } : runner;
  if (who !== runner) agents.set(who.id, who);
  await call('claim', task.id, {}, { agent: who });
  if (cleanup) {
    const sandboxTree = path.join(root, `${task.id}-sample-tree`);
    await mkdir(sandboxTree);
    await writeFile(path.join(sandboxTree, 'specimen.txt'), 'isolated fixture\n');
    const draft = await state();
    const row = taskFrom(draft, task.id);
    row.worktree = { path: sandboxTree, repositoryRoot: root, branch: 'fixture', baseBranch: 'baseline', baseCommit: 'fixture-fixed' };
    row.executor.createdByHub = true;
    await store.saveState(draft);
  }
  if (!submit) return stored(task.id);
  return (await call('submit', task.id, { result_summary: '固定隔离提交', result_tests: '隔离证据，与步骤无关' }, { agent: who })).task;
}

async function unchanged(operation, expected) {
  const before = await state();
  const beforeMessages = messages.length;
  await assert.rejects(operation, expected);
  assert.deepEqual(await state(), before);
  assert.equal(messages.length, beforeMessages);
}

test('batch confirms only the viewed remaining steps and saves the user receipt and audit once', async () => {
  const task = await fixture();
  await step(task, 's1', '先前验收记录');
  const before = await stored(task.id);
  const { task: accepted } = await bulk(task, ['s3', 's2']); // Set, not display order.
  const done = await stored(task.id);
  assert.equal(accepted.status, 'done');
  assert.equal(done.status, 'done');
  assert.deepEqual(done.acceptanceSteps[0], before.acceptanceSteps[0]);
  assert.deepEqual(done.acceptanceSteps.slice(1).map(({ done, doneBy, doneAt }) => [done, doneBy, doneAt]), [
    [true, '你', done.completedAt], [true, '你', done.completedAt],
  ]);
  assert.deepEqual(done.acceptanceReceipt, { source: 'user', actorLabel: '你', at: done.completedAt, submissionVersion: 1 });
  assert.deepEqual(accepted.acceptanceReceipt, done.acceptanceReceipt);
  assert.deepEqual(done.result, before.result);
  const events = (await state()).events.filter((event) => event.taskId === task.id);
  assert.equal(events.filter((event) => event.action === 'accepted').length, 1);
  assert.equal(events.filter((event) => event.action === 'acceptance-batch').length, 1);
  await unchanged(bulk(task, ['s2', 's3']), { code: 'task/invalid-state' });
});

test('rejects stale masks, duplicates, absent or malformed versions, and empty disguised bulk; no partial ticks', async () => {
  const task = await fixture();
  await step(task, 's1');
  for (const ids of [['s2'], ['s2', 's2'], ['s1', 's2', 's3'], ['s2', 'other'], [], 's2,s3']) {
    await unchanged(bulk(task, ids), (error) => ['task/acceptance-bulk-invalid', 'task/acceptance-remaining-stale'].includes(error.code));
  }
  await unchanged(bulk(task, ['s2', 's3'], { expected_submission_version: 2 }), { code: 'task/submission-stale' });
  await unchanged(bulk(task, ['s2', 's3'], { expected_submission_version: undefined }), { code: 'task/acceptance-bulk-invalid' });
  await unchanged(bulk(task, ['s2', 's3'], { bulk_confirm_remaining: false }), { code: 'task/acceptance-bulk-invalid' });
  await unchanged(bulk(task, ['s2', 's3'], {}, { agent: runner }), { code: 'task/accept-user-only' });
  await step(task, 's2');
  await unchanged(bulk(task, ['s2', 's3']), { code: 'task/acceptance-remaining-stale' });
  assert.equal((await bulk(task, ['s3'])).task.status, 'done');
});

test('a changed submission or active attached task cannot be confirmed by the old window', async () => {
  const task = await fixture();
  await call('withdraw_submission', task.id, {}, { agent: runner });
  const { task: current } = await call('submit', task.id, { result_summary: '新的隔离提交' }, { agent: runner });
  await unchanged(bulk(task, ['s1', 's2', 's3']), { code: 'task/submission-stale' });
  const attached = await fixture({ submit: false });
  const configured = await state();
  taskFrom(configured, attached.id).attachedToTaskId = task.id;
  await store.saveState(configured);
  await unchanged(bulk(current, ['s1', 's2', 's3']), { code: 'task/attached-open' });
});

test('legacy acceptance never implicitly ticks; zero remaining still uses the regular action', async () => {
  const task = await fixture();
  const snapshot = await state();
  delete taskFrom(snapshot, task.id).result.submissionVersion;
  await store.saveState(snapshot);
  await unchanged(bulk(task, ['s1', 's2', 's3'], { expected_submission_version: null }), { code: 'task/acceptance-bulk-invalid' });
  const { task: legacy } = await call('accept', task.id, { expected_submission_version: null });
  assert.equal(legacy.status, 'done');
  assert.equal(legacy.acceptanceReceipt.submissionVersion, null);
  assert.ok(legacy.acceptanceSteps.every((item) => !item.done));
  const current = await fixture();
  for (const id of ['s1', 's2', 's3']) await step(current, id);
  const done = await call('accept', current.id, { expected_submission_version: current.result.submissionVersion });
  assert.equal(done.task.status, 'done');
  assert.equal(done.task.acceptanceReceipt.source, 'user');
});

test('an individual confirmation and a bulk acceptance cannot apply a stale remaining set', async () => {
  for (const first of ['individual', 'bulk']) {
    const task = await fixture();
    const actions = { individual: () => step(task, 's1'), bulk: () => bulk(task, ['s1', 's2', 's3']) };
    const second = first === 'individual' ? 'bulk' : 'individual';
    const results = await Promise.allSettled([actions[first](), actions[second]()]);
    assert.deepEqual(results.map((entry) => entry.status), ['fulfilled', 'rejected']);
    const current = await stored(task.id);
    if (first === 'individual') {
      assert.equal(results[1].reason.code, 'task/acceptance-remaining-stale');
      assert.deepEqual(current.acceptanceSteps.map((item) => item.done), [true, false, false]);
    } else {
      assert.equal(current.status, 'done');
      assert.ok(current.acceptanceSteps.every((item) => item.done));
    }
  }
});

test('a normal confirmation of an empty set fails if any step becomes unchecked before the request', async () => {
  const task = await fixture();
  for (const id of ['s1', 's2', 's3']) await step(task, id);
  const shown = { expected_submission_version: task.result.submissionVersion, expected_remaining_step_ids: [] };
  await step(task, 's2');
  await unchanged(call('accept', task.id, shown), { code: 'task/acceptance-remaining-stale' });
  await step(task, 's2');
  const { task: done } = await call('accept', task.id, shown);
  assert.equal(done.status, 'done');
  assert.ok(done.acceptanceSteps.every((item) => item.done));
});

test('old individual steps, late evidence, return and withdrawal cannot change a later submission', async () => {
  const first = await fixture();
  const stale = { expected_submission_version: first.result.submissionVersion };
  await call('withdraw_submission', first.id, stale, { agent: runner });
  const { task: next } = await call('submit', first.id, { result_summary: '另一个隔离提交' }, { agent: runner });
  for (const [action, extra, context] of [
    ['toggle_acceptance_step', { step_id: 's1' }, {}], ['add_evidence', { content: '旧补录' }, {}],
    ['return', { reason: '旧窗口退回' }, {}], ['withdraw_submission', {}, { agent: runner }],
  ]) await unchanged(call(action, first.id, { ...stale, ...extra }, context), { code: 'task/submission-stale' });
  const current = { expected_submission_version: next.result.submissionVersion };
  await unchanged(call('toggle_acceptance_step', next.id, { ...current, step_id: 's1' }, { agent: runner }), { code: 'task/accept-user-only' });
  await unchanged(call('toggle_acceptance_step', next.id, { ...current, step_id: 's1', expected_step_done: true }), { code: 'task/acceptance-remaining-stale' });
  await call('accept', next.id, current); // Traditional confirmation leaves unchecked steps alone.
  const { task: supplemented } = await call('add_evidence', next.id, { ...current, content: '当前版的独立补证' });
  assert.equal(supplemented.result.lateEvidence.at(-1).content, '当前版的独立补证');
  assert.ok(supplemented.acceptanceSteps.every((item) => !item.done));
});

function stubCleanup(task) {
  const assertAcceptedPersisted = async () => {
    const row = await stored(task.id);
    assert.equal(row.status, 'done');
    assert.ok(row.acceptanceReceipt);
    assert.ok(row.acceptanceSteps.every((item) => item.done));
  };
  ctx.workspaceRegistry.archiveSession = async (id) => {
    await assertAcceptedPersisted();
    cleanupCalls.push(['archive', id]);
  };
  service.git = async (args) => {
    await assertAcceptedPersisted();
    cleanupCalls.push(args);
    return args[0] === 'rev-parse' ? 'fixture-fixed' : '';
  };
}

test('failure of the first SQLite acceptance write leaves task, worktree and archive untouched', async () => {
  const task = await fixture({ cleanup: true });
  const sandboxTree = (await stored(task.id)).worktree.path;
  await store.saveSettings({ autoCleanup: true });
  stubCleanup(task);
  const beforeCalls = cleanupCalls.length;
  sql.exec("CREATE TRIGGER r09_abort_accept BEFORE UPDATE ON tasks WHEN NEW.status = 'done' BEGIN SELECT RAISE(ABORT, 'fixture primary save failure'); END");
  try { await unchanged(bulk(task, ['s1', 's2', 's3']), { code: 'hub/action-failed' }); }
  finally {
    sql.exec('DROP TRIGGER r09_abort_accept');
    await store.saveSettings({ autoCleanup: false });
  }
  assert.equal(cleanupCalls.length, beforeCalls);
  await access(path.join(sandboxTree, 'specimen.txt'));
});

test('cleanup after primary commit, and cleanup record failure does not undo the accepted result', async () => {
  const task = await fixture({ cleanup: true });
  await store.saveSettings({ autoCleanup: true });
  stubCleanup(task);
  const beforeCalls = cleanupCalls.length;
  sql.exec("CREATE TRIGGER r09_abort_cleanup BEFORE UPDATE ON tasks WHEN json_extract(NEW.data_json, '$.worktree.cleanedAt') IS NOT NULL BEGIN SELECT RAISE(ABORT, 'fixture cleanup record failure'); END");
  let response;
  try { response = await bulk(task, ['s1', 's2', 's3']); }
  finally {
    sql.exec('DROP TRIGGER r09_abort_cleanup');
    await store.saveSettings({ autoCleanup: false });
  }
  assert.equal(response.task.status, 'done');
  assert.match(response.warnings.join(' '), /验收已保存.*清理记录/);
  assert.equal(response.task.worktree.cleanedAt, undefined);
  assert.ok(cleanupCalls.slice(beforeCalls).some((call) => call[0] === 'worktree' && call[1] === 'remove'));
  assert.ok(cleanupCalls.slice(beforeCalls).some((call) => call[0] === 'archive'));
  assert.ok((await stored(task.id)).acceptanceReceipt);
  assert.equal((await state()).events.filter((event) => event.taskId === task.id && event.action === 'accepted').length, 1);
});

test('committed acceptance can remove the sample checkout without changing the frozen artifact bytes', async () => {
  const task = await fixture({ submit: false });
  const checkout = path.join(await realpath(root), 'artifact-checkout');
  const gitDir = path.join(workspaceDir, 'repo', '.git');
  const registration = path.join(gitDir, 'worktrees', 'artifact-checkout');
  await mkdir(registration, { recursive: true });
  await mkdir(checkout);
  await writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n');
  await writeFile(path.join(checkout, '.git'), `gitdir: ${registration}\n`);
  await writeFile(path.join(registration, 'commondir'), '../..\n');
  await writeFile(path.join(registration, 'gitdir'), `${path.join(checkout, '.git')}\n`);
  const sourcePath = path.join(checkout, 'worksheet.txt');
  await writeFile(sourcePath, 'first checkout bytes');
  const configured = await state();
  taskFrom(configured, task.id).worktree = { path: checkout, repositoryRoot: path.join(workspaceDir, 'repo'), branch: 'fixture', baseCommit: 'fixture-fixed' };
  await store.saveState(configured);
  const user = { artifactOwner: true };
  const { item } = await service.handleArtifactRequest(ws.id, 'register', { taskId: task.id, source: { kind: 'file', path: sourcePath } }, user);
  const { task: review } = await call('submit', task.id, { result_summary: '含固定成果的隔离提交', artifact_selection: [{ id: item.id, draft_version: item.draftVersion }] }, user);
  assert.equal(review.result.submissionVersion, 1);
  await store.saveSettings({ autoCleanup: true });
  const priorGit = service.git;
  service.git = async (args) => {
    assert.equal((await stored(task.id)).status, 'done');
    if (args[0] === 'rev-parse') return 'fixture-fixed';
    if (args[0] === 'worktree' && args[1] === 'remove') {
      const target = await realpath(args[2]);
      assert.equal(target, checkout);
      assert.equal(path.dirname(target), await realpath(root));
      // Emulate only Git's worktree removal in a dedicated temporary directory.
      await rm(target, { recursive: true });
    }
    return '';
  };
  try { assert.equal((await bulk(review, ['s1', 's2', 's3'])).task.status, 'done'); }
  finally { service.git = priorGit; await store.saveSettings({ autoCleanup: false }); }
  await assert.rejects(access(sourcePath), { code: 'ENOENT' });
  const snapshot = await service.handleArtifactRequest(ws.id, 'content', {
    taskId: task.id, view: 'submission', submissionVersion: 1, artifactId: item.id,
  }, user);
  assert.equal(snapshot.bytes.toString(), 'first checkout bytes');
  assert.ok((await stored(task.id)).worktree.cleanedAt);
});

test('if reloading the UI projection fails after a committed acceptance, HTTP still returns acceptance success', async () => {
  const task = await fixture();
  let route;
  installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
  const body = { workspaceId: ws.id, action: 'task.accept', payload: { id: task.id, bulk_confirm_remaining: true, expected_submission_version: 1, expected_remaining_step_ids: ['s1', 's2', 's3'] } };
  const request = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    url: route.path + '/action', method: 'POST', headers: { 'x-workspace-hub': '1' },
  });
  const response = {};
  const res = { writeHead(status) { response.status = status; }, end(value) { response.body = JSON.parse(value); } };
  const liveRead = service.getFullState;
  service.getFullState = async () => { throw new Error('isolated read-back fault'); };
  try { await route.handler(request, res, { principal: { kind: 'owner' } }); }
  finally { service.getFullState = liveRead; }
  assert.equal(response.status, 200);
  assert.equal(response.body.result.task.status, 'done');
  assert.match(response.body.result.warnings.join(' '), /验收已保存.*刷新/);
  assert.equal((await stored(task.id)).status, 'done');
});

test('Client helpers and the real Hub router share one artifact version and acceptance round trip', async () => {
  const task = await fixture({ submit: false });
  const filename = `${task.id}-wire.txt`;
  const sourcePath = path.join(workspaceDir, filename);
  await writeFile(sourcePath, 'visible original');
  let route;
  installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
  const peer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
  // Directly call the registered handler with an admitted-owner fixture. No listener,
  // installed plugin, browser render, or real business data is involved.
  async function transport(url, options) {
    const req = Object.assign(Readable.from([Buffer.from(options.body)]), { url, method: options.method, headers: options.headers });
    const value = {};
    await route.handler(req, {
      writeHead(status, headers) { value.status = status; value.headers = headers; },
      end(content) { value.content = content; },
    }, peer);
    return new Response(value.content, { status: value.status, headers: value.headers });
  }
  const post = async (suffix, body) => (await transport(route.path + suffix, {
    method: 'POST', headers: { 'x-workspace-hub': '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
  })).json();
  let factory;
  const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  vm.runInNewContext(clientSource, {
    window: { __ModuleLoader__: { load(def) { factory = def.factory; } } },
    fetch: transport, Blob, AbortController, TextDecoder,
  });
  const client = factory(() => ({})).__test;
  const draft = { workspaceId: ws.id, view: 'draft', taskId: task.id };
  const details = client.artifactRegistrationDetails({ kind: 'file', path: filename, name: '隔离成果', purpose: '验证固定版本' });
  const registered = await post('/artifacts', { workspaceId: ws.id, action: 'register', payload: { taskId: task.id, ...details } });
  assert.equal(registered.ok, true);
  const draftList = await client.fetchArtifactList(draft);
  assert.equal(draftList.items[0].id, registered.item.id);
  const extra = client.taskSubmissionExtras({ unverified: '真实桌面', releaseDeclaration: 'not_deployed' }, [
    { id: draftList.items[0].id, draft_version: draftList.items[0].draftVersion },
  ]);
  const view = await post('/action', { workspaceId: ws.id, action: 'task.submit', payload: { id: task.id, result_summary: '同一稿次的验证', ...extra } });
  const review = view.result.task;
  const submissionVersion = client.submissionVersionOf(review.result);
  await writeFile(sourcePath, 'edited source');
  const saved = { ...draft, view: 'submission', submissionVersion };
  const list = await client.fetchArtifactList(saved);
  const bytes = await client.fetchArtifactBytes(saved, list.items[0]);
  assert.equal(client.artifactPreviewValue(list.items[0], bytes).text, 'visible original');
  assert.deepEqual(review.result.deliveryDisclosure, { unverified: '真实桌面', releaseDeclaration: 'not_deployed' });
  const captured = client.captureAcceptanceSnapshot(review, ws.id);
  const accepted = await post('/action', { workspaceId: ws.id, action: 'task.accept', payload: client.acceptanceRequestOf(captured) });
  assert.equal(accepted.result.task.status, 'done');
  assert.equal(client.currentAcceptanceReceiptOf(accepted.result.task).submissionVersion, submissionVersion);
  assert.ok(accepted.result.task.acceptanceSteps.every((step) => step.done));
  const revoke = await post('/artifacts', { workspaceId: ws.id, action: 'revoke', payload: client.artifactAddress(saved, list.items[0]) });
  assert.equal(revoke.revoked, true);
  await assert.rejects(client.fetchArtifactBytes(saved, list.items[0]), { status: 404 });
});
