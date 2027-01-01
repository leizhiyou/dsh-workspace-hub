import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';

const sandbox = await mkdtemp(join(tmpdir(), 'wh-r09-artifacts-'));
const left = join(sandbox, 'workspace-a');
const right = join(sandbox, 'workspace-b');
await Promise.all([mkdir(left), mkdir(right)]);
process.env.DSH_HOME = join(sandbox, 'profile');

const store = await import('../host/store.js');
const { HubService } = await import('../host/service.js');
const { installHttpRoute } = await import('../host/http.js');
await import('../host/index.js');

const wsA = { id: 'w-r09-a', title: '隔离 A', defaultEnvironmentId: 'local-a', sessionIds: [], getSessionHeaders: () => [] };
const wsB = { id: 'w-r09-b', title: '隔离 B', defaultEnvironmentId: 'local-b', sessionIds: [], getSessionHeaders: () => [] };
const workspaces = new Map([[wsA.id, wsA], [wsB.id, wsB]]);
const directoryOf = new Map([['local-a', left], ['local-b', right]]);
const agents = new Map();
const attachmentScopes = new Map();
function makeAgent(label, assignedWs = wsA) {
  const id = `session-r09-${label}`;
  const rootDir = directoryOf.get(assignedWs.defaultEnvironmentId);
  const agent = { id, sections: [], workspace: assignedWs, session: { header: { cwd: rootDir } } };
  agents.set(id, agent);
  attachmentScopes.set(id, [{ host: { kind: 'local' }, rootDir }]);
  return agent;
}
const executor = makeAgent('executor');
const replacement = makeAgent('replacement');
const reviewer = makeAgent('reviewer');
const passerby = makeAgent('passerby');
const outside = makeAgent('outside', wsB);
const desktopCalls = [];
const notices = [];
const ctx = {
  workspaceRegistry: {
    get: (id) => workspaces.get(id), list: () => [...workspaces.values()],
    resolveBySession: (id) => agents.get(id)?.workspace,
    archivedSessionIds: [],
    environments: {
      mainDirectory: (id) => directoryOf.get(id),
      get: (id) => directoryOf.has(id) ? { id, resources: [{ kind: 'dir', path: directoryOf.get(id) }] } : undefined,
    },
  },
  agents: { get: (id) => agents.get(id) },
};
const wsFiles = { scopeOf: async (id) => attachmentScopes.has(id) ? { sessionId: id, roots: attachmentScopes.get(id) } : undefined };
const desktop = {
  canOpen: () => true,
  hostDesktop: () => ({ name: 'isolated test desktop', available: true, fileManager: 'explorer' }),
  async open(request) { desktopCalls.push(request); return { opened: true }; },
};
ctx.get = (name) => name === 'workspaceFiles' ? wsFiles : name === 'desktopFiles' ? desktop : undefined;
const service = new HubService(ctx);
service.sendToSession = async (...args) => { notices.push(args); };
await store.saveSettings({ autoCleanup: false });
store.setWorkspaceModes({ [wsA.id]: 'manual', [wsB.id]: 'manual' });
const sql = new DatabaseSync(join(store.dataRoot(), 'hub.sqlite'));
after(async () => {
  sql.close();
  store.closeDatabase();
  const target = await realpath(sandbox);
  if (dirname(target) === await realpath(tmpdir()) && basename(target).startsWith('wh-r09-artifacts-')) {
    await rm(target, { recursive: true, force: true });
  }
});

const owner = { artifactOwner: true };
const call = (action, payload = {}, c = {}, ws = wsA) => service.handleAction(ws.id, `task.${action}`, payload, c);
const byId = async (id, ws = wsA) => (await store.loadState(ws.id)).tasks.find((item) => item.id === id);
const asset = (action, taskId, payload = {}, context = owner, ws = wsA) => service.handleArtifactRequest(ws.id, action, { taskId, ...payload }, context);
const register = async (task, file, context = owner, name) => (await asset('register', task.id, { source: { kind: 'file', path: file }, name, purpose: '隔离样本' }, context)).item;
const submitted = (id, items, context = owner, extra = {}) => call('submit', {
  id, result_summary: '隔离交付结果', artifact_selection: items.map((item) => ({ id: item.id, draft_version: item.draftVersion })), ...extra,
}, context);
const published = (task, item, c = owner, view = 'submission') => asset('content', task.id, {
  artifactId: item.id, view, draftVersion: item.draftVersion, submissionVersion: task.result?.submissionVersion,
}, c);
const listing = (task, c = owner, view = 'submission') => asset('list', task.id, { view, submissionVersion: task.result?.submissionVersion ?? null }, c);

let runningNumber = 0;
async function fixture(who = executor, ws = wsA) {
  const { task } = await call('create', { title: `隔离的成果样本 ${++runningNumber}` }, { agent: who }, ws);
  await call('claim', { id: task.id }, { agent: who }, ws);
  const filename = `sample-${runningNumber}.txt`;
  const file = join(directoryOf.get(ws.defaultEnvironmentId), filename);
  await writeFile(file, 'first\n');
  return { task: await byId(task.id, ws), file, filename };
}

test('freeze v1/v2 and preserve authorized original when the source changes or disappears', async () => {
  const { task, file, filename } = await fixture();
  const draft = await register(task, filename, { agent: executor }, 'private-name-a');
  assert.equal(draft.capabilities.download, false);
  const { task: first } = await submitted(task.id, [draft], { agent: executor }, {
    result_delivery_disclosure: { notDelivered: '隔离项', unverified: '真实桌面', releaseDeclaration: 'not_deployed' },
  });
  assert.equal((await published(first, draft)).bytes.toString(), 'first\n');
  assert.deepEqual(first.result.deliveryDisclosure, { notDelivered: '隔离项', unverified: '真实桌面', releaseDeclaration: 'not_deployed' });
  const props = { view: 'submission', submissionVersion: first.result.submissionVersion, artifactId: draft.id };
  const local = { ...owner, artifactLocalDesktop: true };
  assert.equal((await listing(first, local)).items[0].capabilities.locate, true);
  assert.deepEqual(await asset('locate', first.id, props, local), { located: true });
  assert.equal(desktopCalls.at(-1).action, 'reveal');
  assert.equal((await listing(first)).items[0].capabilities.locate, false);
  await writeFile(file, 'second\n');
  assert.equal((await listing(first, local)).items[0].capabilities.locate, false);
  await assert.rejects(asset('locate', first.id, props, local), { code: 'artifact/draft-stale' });
  assert.equal((await published(first, draft)).bytes.toString(), 'first\n');
  await call('withdraw_submission', { id: task.id }, { agent: executor });
  await assert.rejects(submitted(task.id, [draft]), { status: 409 });
  const { item: next } = await asset('refresh', task.id, { artifactId: draft.id, draftVersion: draft.draftVersion }, { agent: executor });
  const { task: second } = await submitted(task.id, [next]);
  assert.equal(second.result.submissionVersion, 2);
  assert.equal(second.result.deliveryDisclosure, undefined);
  await unlink(file);
  assert.equal((await published(first, draft)).bytes.toString(), 'first\n');
  assert.equal((await published(second, next)).bytes.toString(), 'second\n');
  const publicState = JSON.stringify(await service.getFullState(wsA.id));
  assert.ok(!publicState.includes('private-name-a') && !publicState.includes(draft.id));
  const workspaceExport = JSON.stringify(await store.loadState(wsA.id));
  assert.ok(!workspaceExport.includes('private-name-a') && !workspaceExport.includes(draft.id));
});

test('only current scoped executor can change drafts, only owner can see saved copies', async () => {
  const { task, filename } = await fixture();
  await call('add_collaborator', { id: task.id, session_id: reviewer.id }, { agent: executor });
  const privateName = 'isolated-role-fixture';
  const draft = await register(task, filename, { agent: executor }, privateName);
  for (const other of [reviewer, passerby, outside]) {
    await assert.rejects(listing(task, { agent: other }, 'draft'), { code: 'artifact/unavailable' });
    await assert.rejects(register(task, filename, { agent: other }), { code: 'artifact/unavailable' });
  }
  await call('assign', { id: task.id, session_id: replacement.id });
  await call('claim', { id: task.id }, { agent: replacement });
  await assert.rejects(listing(task, { agent: executor }, 'draft'), { code: 'artifact/unavailable' });
  assert.equal((await listing(task, { agent: replacement }, 'draft')).items[0].name, privateName);
  const root = attachmentScopes.get(replacement.id);
  const sibling = join(left, 'allowed-sibling');
  await mkdir(sibling);
  try {
    for (const narrowerRoot of [right, sibling]) {
      attachmentScopes.set(replacement.id, [{ host: { kind: 'local' }, rootDir: narrowerRoot }]);
      assert.deepEqual((await listing(task, { agent: replacement }, 'draft')).items, []);
      await assert.rejects(submitted(task.id, [draft], { agent: replacement }), { code: 'artifact/unavailable' });
    }
  } finally { attachmentScopes.set(replacement.id, root); }
  await assert.rejects(submitted(task.id, [draft], {}), { code: 'artifact/unavailable' });
  const { task: review } = await submitted(task.id, [draft], { agent: replacement });
  for (const other of [executor, replacement, reviewer, passerby, outside]) {
    await assert.rejects(listing(review, { agent: other }), { code: 'artifact/unavailable' });
    await assert.rejects(published(review, draft, { agent: other }), { code: 'artifact/unavailable' });
  }
});

test('workspaces with the same task ID cannot see or revoke a foreign artifact; an old file request is rejected after revoke', async () => {
  const a = await fixture();
  const draft = await register(a.task, a.filename);
  const { task: review } = await submitted(a.task.id, [draft]);
  const bSeed = await store.loadState(wsB.id);
  bSeed.counters.T = Number(a.task.id.slice(2)) - 1;
  await store.saveState(bSeed);
  const foreign = await fixture(outside, wsB);
  const { task: b } = await call('submit', { id: foreign.task.id, result_summary: '无成果' }, { agent: outside }, wsB);
  assert.equal(b.id, review.id);
  const args = { artifactId: draft.id, view: 'submission', submissionVersion: b.result.submissionVersion };
  await assert.rejects(asset('content', b.id, args, owner, wsB), { code: 'artifact/unavailable' });
  await assert.rejects(asset('revoke', b.id, args, owner, wsB), { code: 'artifact/unavailable' });
  assert.equal((await published(review, draft)).bytes.toString(), 'first\n');
  const safeArgs = { ...args, submissionVersion: review.result.submissionVersion };
  assert.deepEqual(await asset('revoke', review.id, safeArgs), { revoked: true });
  assert.deepEqual((await listing(review)).items, []);
  await assert.rejects(published(review, draft), { code: 'artifact/unavailable' });
  await assert.rejects(asset('location', review.id, safeArgs), { code: 'artifact/unavailable' });
  assert.equal(sql.prepare('SELECT count(*) AS count FROM artifact_snapshots WHERE workspace_id = ? AND task_id = ?').get(wsA.id, review.id).count, 1);
  assert.equal((await byId(review.id)).result.submissionVersion, review.result.submissionVersion);
});

test('origin-workspace authority changes stop saved-file requests without deleting stored bytes', async () => {
  const { task, filename } = await fixture();
  const draft = await register(task, filename);
  const { task: review } = await submitted(task.id, [draft]);
  directoryOf.set(wsA.defaultEnvironmentId, right);
  try {
    assert.deepEqual((await listing(review)).items, []);
    await assert.rejects(published(review, draft), { code: 'artifact/unavailable' });
  } finally { directoryOf.set(wsA.defaultEnvironmentId, left); }
  store.setWorkspaceModes({ [wsA.id]: null });
  try { await assert.rejects(published(review, draft), { code: 'workspace/not-managed' }); }
  finally { store.setWorkspaceModes({ [wsA.id]: 'manual' }); }
  assert.equal((await published(review, draft)).bytes.toString(), 'first\n');
});

test('a shared workspace containing the profile data directory cannot expose private artifact storage', async () => {
  const { task, filename } = await fixture();
  directoryOf.set(wsB.defaultEnvironmentId, sandbox);
  try { await assert.rejects(register(task, filename), { code: 'artifact/storage-not-private' }); }
  finally { directoryOf.set(wsB.defaultEnvironmentId, right); }
  assert.equal((await listing(task, owner, 'draft')).items.length, 0);
});

test('selected snapshot database failure rolls back both bytes and submission, without notifications', async () => {
  const { task, filename } = await fixture();
  const draft = await register(task, filename);
  const before = await store.loadState(wsA.id);
  const baselineNotices = notices.length;
  sql.exec("CREATE TRIGGER r09_fail_private_blob BEFORE INSERT ON artifact_snapshots BEGIN SELECT RAISE(ABORT, 'isolated blob write failed'); END");
  try { await assert.rejects(submitted(task.id, [draft]), { code: 'hub/action-failed' }); }
  finally { sql.exec('DROP TRIGGER r09_fail_private_blob'); }
  assert.deepEqual(await store.loadState(wsA.id), before);
  assert.equal(notices.length, baselineNotices);
  assert.equal(sql.prepare('SELECT count(*) AS count FROM artifact_snapshots WHERE workspace_id = ? AND task_id = ?').get(wsA.id, task.id).count, 0);
  assert.equal((await listing(task, owner, 'draft')).items[0].draftVersion, draft.draftVersion);
});

test('route requires an authenticated peer, submits exact selections and delivers bounded attachment without cache', async () => {
  let route;
  const mockCtx = { webServer: { register(value) { route = value; return () => {}; }, getOrigin: () => 'http://127.0.0.1:12345' } };
  installHttpRoute(mockCtx, service);
  assert.equal(route.auth, 'required');
  const peer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
  const { task, filename } = await fixture();
  async function request(suffix, body, who, headers = { 'x-workspace-hub': '1' }) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      url: route.path + suffix,
      headers: { host: '127.0.0.1:12345', ...headers }, method: 'POST',
      socket: { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' },
    });
    const out = {};
    const res = { writeHead(status, fields) { out.status = status; out.headers = fields; }, end(bytes) { out.body = bytes; } };
    await route.handler(req, res, who);
    return out;
  }
  const registerBody = { workspaceId: wsA.id, action: 'register', payload: { taskId: task.id, source: { kind: 'file', path: filename }, name: '样本.txt' } };
  assert.equal((await request('/artifacts', registerBody, undefined)).status, 403);
  const registration = await request('/artifacts', registerBody, peer);
  assert.equal(registration.status, 200);
  const draft = JSON.parse(registration.body).item;
  const submission = await request('/action', { workspaceId: wsA.id, action: 'task.submit', payload: { id: task.id, result_summary: '隔离', artifact_selection: [{ id: draft.id, draft_version: draft.draftVersion }] } }, peer);
  assert.equal(submission.status, 200);
  const review = JSON.parse(submission.body).result.task;
  const contentBody = { workspaceId: wsA.id, payload: { taskId: task.id, artifactId: draft.id, view: 'submission', submissionVersion: review.result.submissionVersion } };
  assert.equal((await request('/artifacts/content', contentBody, undefined)).status, 403);
  const ok = await request('/artifacts/content', contentBody, peer);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['content-type'], 'application/octet-stream');
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.match(ok.headers['content-disposition'], /^attachment; filename=.*filename\*=UTF-8''/);
  assert.equal(ok.body.toString(), 'first\n');
  const throughProxy = await request('/artifacts', { ...contentBody, action: 'list' }, peer, { 'x-workspace-hub': '1', 'x-forwarded-for': '192.0.2.10' });
  assert.equal(JSON.parse(throughProxy.body).items[0].capabilities.locate, false);
  const directWeb = await request('/artifacts', { ...contentBody, action: 'list' }, peer);
  assert.equal(JSON.parse(directWeb.body).items[0].capabilities.locate, false);
  const before = desktopCalls.length;
  assert.equal((await request('/artifacts', { ...contentBody, action: 'locate', artifactLocalDesktop: true }, peer)).status, 409);
  assert.equal(desktopCalls.length, before);
  assert.equal((await request('/backup', {}, { ...peer, principal: { kind: 'viewer' } })).status, 403);
});
