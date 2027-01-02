import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';

const prefix = 'wh-r10-policy-';
const tempParent = await realpath(tmpdir());
const root = await realpath(await mkdtemp(path.join(tempParent, prefix)));
const previousHome = process.env.DSH_HOME;
const profile = path.join(root, 'profile');
const dataRoot = path.join(profile, 'workspace-hub');
const databasePath = path.join(dataRoot, 'hub.sqlite');
let store;
let HubService;
let installHttpRoute;

after(async () => {
  try {
    store?.closeDatabase();
    const target = await realpath(root);
    assert.equal(target, root);
    assert.equal(path.dirname(target), tempParent);
    assert.ok(path.basename(target).startsWith(prefix));
    await rm(target, { recursive: true, force: true });
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
  }
});

before(async () => {
  await mkdir(dataRoot, { recursive: true });
  assert.equal(await realpath(dataRoot), dataRoot);
  process.env.DSH_HOME = profile;
  store = await import('../host/store.js');
  assert.equal(path.resolve(store.dataRoot()), dataRoot);
  ({ HubService } = await import('../host/service.js'));
  ({ installHttpRoute } = await import('../host/http.js'));
  await import('../host/index.js');
  await store.saveSettings({ autoCleanup: false });
});

// These are dispatcher outputs supplied to the registered handler, never request fields or credentials.
const ownerPeer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
const viewerPeer = { principal: { kind: 'viewer' }, signal: new AbortController().signal };

function http(response, status = 200) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.equal(response.body?.ok, status === 200);
  return response.body;
}

function refuses(response) {
  assert.ok(response.status >= 400 && response.status < 500, JSON.stringify(response));
  assert.equal(response.body?.ok, false);
}

async function fixture(name) {
  const workspaceId = `ws-r10-policy-${name}`;
  const workspaceDir = path.join(root, workspaceId);
  await mkdir(workspaceDir);
  const reviewerId = `session-r10-${name}-reviewer`;
  const cwdOnly = { id: `session-r10-${name}-cwd-only`, session: { header: { cwd: workspaceDir } } };
  const ws = {
    id: workspaceId, title: `隔离委托验收 · ${name}`, defaultEnvironmentId: `env-${name}`,
    sessionIds: [reviewerId], getSessionHeaders: () => [{ id: reviewerId, isSeeded: false, version: 2 }],
  };
  const notices = [];
  const ctx = {
    workspaceRegistry: {
      get: (id) => id === ws.id ? ws : undefined,
      list: () => [ws],
      resolveBySession: (id) => id === reviewerId ? ws : undefined,
      archivedSessionIds: [],
      findByMainDirectory: (cwd) => cwd === workspaceDir ? [ws] : [],
      resolveByPath: (cwd) => cwd === workspaceDir ? ws : undefined,
      environments: { mainDirectory: (id) => id === ws.defaultEnvironmentId ? workspaceDir : undefined },
    },
    agents: { get: (id) => id === cwdOnly.id ? cwdOnly : undefined },
  };
  let service;
  let route;
  function startService() {
    service = new HubService(ctx);
    service.sendToSession = async (...args) => { notices.push(args); };
    installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
    assert.equal(route.auth, 'required');
  }
  store.setWorkspaceModes({ [ws.id]: 'manual' });
  startService();

  async function request(suffix, action, payload = {}, {
    peer = ownerPeer, headers = { 'x-workspace-hub': '1' }, extra = {}, method = 'POST',
  } = {}) {
    const body = { workspaceId: ws.id, action, payload, ...extra };
    const req = Object.assign(Readable.from(method === 'POST' ? [Buffer.from(JSON.stringify(body))] : []), {
      url: route.path + suffix, method, headers,
    });
    const response = {};
    await route.handler(req, {
      writeHead(status, responseHeaders) { Object.assign(response, { status, headers: responseHeaders }); },
      end(value) { response.body = JSON.parse(value); },
    }, peer);
    return response;
  }

  const delegated = (action, payload, options) => request('/delegated-review', action, payload, options);
  const action = async (name, payload) => http(await request('/action', name, payload)).result;
  const requirement = async (label) => {
    const { requirement: req } = await action('requirement.create', { title: `隔离活动需求 · ${name} · ${label}` });
    await action('requirement.confirm', { id: req.id });
    const { requirement: active } = await action('requirement.start', { id: req.id });
    assert.equal(active.status, 'active');
    const { requirementScopes } = http(await delegated('policy'));
    const expectedScope = requirementScopes.find(({ id }) => id === active.id);
    assert.match(expectedScope?.token, /^[0-9a-f]{64}$/);
    return { ...active, expectedScope };
  };
  const createTask = async (req, label, overrides = {}) => (await action('task.create', {
    title: `隔离样本 · ${label}`, description: '编写清单帮助读者判断交付是否齐备', acceptance: '清单含可观察的交付项',
    type: 'docs', requirement_id: req.id, auto_dispatch: false, ...overrides,
  })).task;
  const enablePayload = (req, version = 0, overrides = {}) => ({
    expected_version: version, confirm: true, enabled: true,
    requirement_ids: [req.id], types: ['docs', 'research'], reviewer_session_ids: [reviewerId],
    expected_scopes: [{ id: req.id, token: req.expectedScope.token }],
    hard_rules: [{ expect: '清单有可观察项', evidence: 'summary' }], ...overrides,
  });
  return {
    ws, cwdOnly, request, delegated, action, requirement, createTask, enablePayload,
    notices,
    direct: (name, payload) => service.handleAction(ws.id, name, payload, { actor: { kind: 'user', label: '隔离通用操作' } }),
    policy: async () => http(await delegated('policy')).policy,
    state: () => store.loadState(ws.id),
    view: async () => http(await request(`/state?workspaceId=${encodeURIComponent(ws.id)}`, undefined, {}, { method: 'GET' })).state,
    restart() { store.closeDatabase(); startService(); },
  };
}

function taskById(state, task) {
  const row = state.tasks.find(({ id }) => id === task.id);
  assert.ok(row, `Missing task ${task.id}: ${task.title}`);
  return row;
}

async function manual(f, task, { allowAbsent = false } = {}) {
  const projection = taskById(await f.view(), task).delegatedReview;
  if (!allowAbsent || projection !== undefined) assert.equal(projection?.state, 'manual', task.title);
}

async function admission(f, task, version) {
  const stored = taskById(await f.state(), task);
  assert.equal(stored.delegatedReview?.admissionVersion ?? null, version, task.title);
  if (version === null) await manual(f, task, { allowAbsent: true });
  else {
    const publicState = await f.view();
    assert.equal(taskById(publicState, task).delegatedReview?.state, 'eligible', task.title);
    assert.equal(typeof stored.delegatedReview.generation, 'string');
    assert.ok(!JSON.stringify(publicState).includes(stored.delegatedReview.generation), 'Admission generation must stay private');
  }
}

async function setPolicy(f, payload, version, enabled) {
  http(await f.delegated('set_policy', payload));
  const policy = await f.policy();
  assert.equal(policy.version, version);
  assert.equal(policy.enabled, enabled);
  assert.equal(Object.hasOwn(policy, 'generation'), false);
  return policy;
}

test('policy defaults off and opting in alone does not admit a task', async () => {
  const f = await fixture('default');
  const req = await f.requirement('默认关闭');
  const policy = await f.policy();
  assert.equal(policy.version, 0);
  assert.equal(policy.enabled, false);
  const task = await f.createTask(req, '关闭时新建的文档任务', { delegated_review: true });
  assert.equal(task.status, 'unclaimed');
  await admission(f, task, null);
});

test('the dedicated owner route requires a UI marker and explicit confirmation, not a user actor or cwd', async () => {
  const f = await fixture('authority');
  const req = await f.requirement('配置身份');
  const payload = f.enablePayload(req);
  const before = await f.state();
  const initialPolicy = await f.policy();
  const picker = http(await f.delegated('policy'));
  assert.deepEqual(picker.eligibleReviewerIds, f.ws.sessionIds);
  assert.ok(!picker.eligibleReviewerIds.includes(f.cwdOnly.id));
  assert.equal(Object.hasOwn(await f.view(), 'eligibleReviewerIds'), false);
  const claimedIdentity = { principal: { kind: 'owner' }, actor: { kind: 'user' } };
  for (const peer of [null, viewerPeer]) {
    http(await f.delegated('policy', {}, { peer, extra: claimedIdentity }), 403);
    http(await f.delegated('set_policy', payload, { peer, extra: claimedIdentity }), 403);
  }
  http(await f.delegated('set_policy', payload, { headers: {} }), 403);
  for (const confirm of [undefined, false, 'true']) {
    http(await f.delegated('set_policy', { ...payload, confirm }), 400);
  }
  http(await f.request('/action', 'delegatedReview.setPolicy', payload), 403);
  await assert.rejects(f.direct('delegatedReview.setPolicy', payload), { code: 'delegated-review/owner-required' });
  refuses(await f.delegated('set_policy', { ...payload, reviewer_session_ids: [f.cwdOnly.id] }));
  assert.deepEqual(await f.policy(), initialPolicy);
  assert.deepEqual(await f.state(), before);
  await setPolicy(f, payload, 1, true);
  assert.equal(Object.hasOwn(await f.view(), 'delegatedReviewPolicies'), false);
});

test('a policy confirmation cannot authorize requirement content changed after it was read', async () => {
  const f = await fixture('scope-changed');
  const req = await f.requirement('已查看的范围');
  const old = f.enablePayload(req);
  await f.action('requirement.update', { id: req.id, description: '重新限定交付范围，必须重新查看。' });
  const before = await f.state();
  const failure = http(await f.delegated('set_policy', old), 409);
  assert.match(failure.error, /需求范围已变化/);
  assert.deepEqual(await f.state(), before);
  const fresh = http(await f.delegated('policy')).requirementScopes.find(({ id }) => id === req.id);
  assert.notEqual(fresh.token, req.expectedScope.token);
  await setPolicy(f, f.enablePayload({ ...req, expectedScope: fresh }), 1, true);
});

test('new eligible docs and research enter the configured scope by default, never retroactively', async () => {
  const f = await fixture('admission');
  const inScope = await f.requirement('纳入范围');
  const outOfScope = await f.requirement('范围之外');
  const old = await f.createTask(inScope, '启用前的旧任务');
  await setPolicy(f, f.enablePayload(inScope), 1, true);

  const admitted = await f.createTask(inScope, '新建文档');
  await admission(f, admitted, 1);
  await admission(f, await f.createTask(inScope, '新建调研', { type: 'research' }), 1);
  const agentCreated = await f.direct('task.create', { title: '工具新建文档', description: '只编写内联清单', acceptance: '可逐项查看', type: 'docs', requirement_id: inScope.id });
  await admission(f, agentCreated.task, 1);
  await admission(f, old, null);
  for (const [label, overrides] of [
    ['所有者明确选人工', { delegated_review: false }],
    ['不支持的类型', { type: 'feature' }],
    ['无描述', { description: ' ' }],
    ['无验收内容', { acceptance: '\n' }],
    ['仍需人工步骤', { acceptance_steps: [{ action: '打开清单', expect: '逐项核对' }] }],
    ['仍有人工验收说明', { acceptance_note: '请现场确认清单是否可用' }],
    ['没有关联需求', { requirement_id: null }],
  ]) {
    await admission(f, await f.createTask(inScope, label, overrides), null);
  }
  const opts = { title: '试图设置人工例外', description: '编写内联清单', acceptance: '摘要包含范围', type: 'docs',
    requirement_id: inScope.id, delegated_review: false };
  const beforeException = await f.state();
  await assert.rejects(() => f.direct('task.create', opts), { code: 'delegated-review/owner-required' });
  http(await f.request('/action', 'task.create', opts, { peer: viewerPeer }), 403);
  http(await f.request('/action', 'task.create', { ...opts, delegated_review: 'false' }), 400);
  assert.deepEqual(await f.state(), beforeException);

  const moved = await f.createTask(outOfScope, '创建后移入已有授权需求', { delegated_review: true });
  await admission(f, moved, null);
  const { task: movedIn } = await f.action('task.update', { id: moved.id, requirement_id: inScope.id, delegated_review: true });
  assert.equal(movedIn.requirementId, inScope.id);
  await admission(f, movedIn, null);

  await f.action('task.update', { id: admitted.id, requirement_id: outOfScope.id });
  await manual(f, admitted);
  await f.action('task.update', { id: admitted.id, requirement_id: inScope.id, delegated_review: true });
  await manual(f, admitted);
});

test('rule changes and policy revocation invalidate prior admission; CAS persists across a database reopen', async () => {
  const f = await fixture('versions');
  const req = await f.requirement('策略版次');
  await setPolicy(f, f.enablePayload(req), 1, true);
  const first = await f.createTask(req, '第一版任务');
  await admission(f, first, 1);

  const beforeNoop = await f.state();
  const noop = http(await f.delegated('set_policy', f.enablePayload(req, 1, { types: ['research', 'docs'] })));
  assert.equal(noop.unchanged, true);
  assert.equal(noop.policy.version, 1);
  assert.deepEqual(await f.state(), beforeNoop);
  await admission(f, first, 1);

  const competing = await Promise.all(['检查摘要中的条目', '检查摘要中的结论'].map((expect) =>
    f.delegated('set_policy', f.enablePayload(req, 1, { hard_rules: [{ expect, evidence: 'summary' }] }))));
  assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 409]);
  const v2 = await f.policy();
  assert.equal(v2.version, 2);
  assert.equal(v2.enabled, true);
  await manual(f, first);
  const second = await f.createTask(req, '第二版任务');
  await admission(f, second, 2);

  f.restart();
  assert.deepEqual(await f.policy(), v2);
  const beforeStale = await f.state();
  http(await f.delegated('set_policy', { expected_version: 1, confirm: true, enabled: false }), 409);
  assert.deepEqual(await f.policy(), v2);
  assert.deepEqual(await f.state(), beforeStale);
  await admission(f, second, 2);

  const revoked = await setPolicy(f, { expected_version: 2, confirm: true, enabled: false }, 3, false);
  await manual(f, second);
  const duringRevocation = await f.createTask(req, '撤销期间新建');
  await admission(f, duringRevocation, null);
  f.restart();
  assert.deepEqual(await f.policy(), revoked);
  http(await f.delegated('set_policy', f.enablePayload(req, 2)), 409);
  await setPolicy(f, f.enablePayload(req, 3), 4, true);
  await manual(f, first);
  await manual(f, second);
  await admission(f, duringRevocation, null);
  await admission(f, await f.createTask(req, '重新授权后的新任务'), 4);
});

test('leaving workspace management retires the grant and rejoining cannot revive old admission', async () => {
  const f = await fixture('management');
  const req = await f.requirement('取消纳管');
  const initial = await setPolicy(f, f.enablePayload(req), 1, true);
  const task = await f.createTask(req, '取消纳管前已获准入');
  await admission(f, task, 1);

  const setMode = async (mode) => http(await f.request('/workspace-modes', undefined, {}, {
    extra: { modes: { [f.ws.id]: mode } },
  }));
  await setMode(null);
  http(await f.delegated('policy'), 403);
  f.restart();
  await setMode('manual');
  const retired = await f.policy();
  assert.equal(retired.version, initial.version + 1);
  assert.equal(retired.enabled, false);
  await manual(f, task);

  http(await f.delegated('set_policy', f.enablePayload(req, initial.version)), 409);
  await setPolicy(f, f.enablePayload(req, retired.version), 3, true);
  await manual(f, task);
  await admission(f, await f.createTask(req, '重新纳管并获得新授权'), 3);
});

test('owner force_manual checks exact submission version and cannot be undone by ordinary task edits', async () => {
  const f = await fixture('manual');
  const req = await f.requirement('强制人工');
  const policy = await setPolicy(f, f.enablePayload(req), 1, true);
  const task = await f.createTask(req, '强制回到人工的任务');
  await admission(f, task, 1);
  const payload = { id: task.id, expected_submission_version: 0, confirm: true };
  const before = await f.state();
  http(await f.delegated('force_manual', payload, { peer: viewerPeer }), 403);
  http(await f.delegated('force_manual', { ...payload, confirm: undefined }), 400);
  http(await f.delegated('force_manual', { ...payload, expected_submission_version: 1 }), 409);
  http(await f.request('/action', 'delegatedReview.forceManual', payload), 403);
  await assert.rejects(f.direct('delegatedReview.forceManual', payload), { code: 'delegated-review/owner-required' });
  assert.deepEqual(await f.state(), before);
  http(await f.delegated('force_manual', payload));
  await manual(f, task);
  await f.action('task.update', { id: task.id, tags: '隔离标签', delegated_review: true });
  f.restart();
  await manual(f, task);
  assert.deepEqual(await f.policy(), policy);
  assert.equal(taskById(await f.state(), task).status, 'unclaimed');
  await admission(f, await f.createTask(req, '同策略下另一个任务'), 1);
});

test('SQLite audit insert failure rolls back policy and force_manual without partial events', async () => {
  const f = await fixture('atomic');
  const req = await f.requirement('事务回滚');
  assert.equal(await realpath(databasePath), databasePath);
  const sql = new DatabaseSync(databasePath);
  async function assertRollback(action, payload) {
    const before = await f.state();
    const beforePolicy = await f.policy();
    const noticeCount = f.notices.length;
    // ABORT in an AFTER trigger fails the statement after storage has attempted the audit insert.
    sql.exec(`CREATE TRIGGER r10_abort_policy_audit AFTER INSERT ON events
      WHEN NEW.workspace_id = 'ws-r10-policy-atomic'
      BEGIN SELECT RAISE(ABORT, 'isolated r10 audit write failure'); END`);
    try { http(await f.delegated(action, payload), 500); }
    finally { sql.exec('DROP TRIGGER r10_abort_policy_audit'); }
    f.restart();
    assert.deepEqual(await f.state(), before);
    assert.deepEqual(await f.policy(), beforePolicy);
    assert.equal(f.notices.length, noticeCount);
  }

  try {
    const enable = f.enablePayload(req);
    await assertRollback('set_policy', enable);
    const beforeEnable = (await f.state()).events.length;
    await setPolicy(f, enable, 1, true);
    assert.deepEqual((await f.state()).events.slice(beforeEnable).map(({ action }) => action), ['delegated-policy-changed']);

    const task = await f.createTask(req, '审计失败后不可半切换');
    const force = { id: task.id, expected_submission_version: 0, confirm: true };
    await assertRollback('force_manual', force);
    await admission(f, task, 1);
    const beforeForce = (await f.state()).events.length;
    http(await f.delegated('force_manual', force));
    await manual(f, task);
    assert.deepEqual((await f.state()).events.slice(beforeForce).map(({ action, taskId }) => [action, taskId]), [['delegated-manual', task.id]]);
  } finally {
    sql.close();
  }
});
