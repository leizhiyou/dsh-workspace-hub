import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { setImmediate as nextLoop, setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PREFIX = 'dsh-r12-review-integration-';
const profileKeys = ['DSH_HOME', 'DSH_PROFILE_DIR', 'DSH_DATA_DIR', 'DSH_SESSIONS_DIR', 'DSH_AGENTS_HOME'];
const previous = new Map(profileKeys.map((key) => [key, process.env[key]]));
let tempParent, scratch, store, HubService, installHttpRoute, registerTools, mountWorkspaceReviewDispatch, reviewReservations;

before(async () => {
  tempParent = await realpath(tmpdir());
  scratch = await realpath(await mkdtemp(path.join(tempParent, PREFIX)));
  for (const key of profileKeys) delete process.env[key];
  process.env.DSH_HOME = path.join(scratch, 'isolated-profile');
  const dataRoot = path.join(process.env.DSH_HOME, 'workspace-hub');
  await mkdir(dataRoot, { recursive: true });
  store = await import('../host/store.js');
  assert.equal(await realpath(store.dataRoot()), dataRoot);
  ({ HubService } = await import('../host/service.js'));
  ({ installHttpRoute } = await import('../host/http.js'));
  ({ registerTools } = await import('../host/tools.js'));
  ({ mountWorkspaceReviewDispatch } = await import('../host/workspace-review-dispatch.js'));
  ({ reviewReservations } = await import('../host/review-reservations.js'));
  await import('../host/index.js'); // Install the same HubService methods as the Host plugin.
});

after(async () => {
  try {
    store?.closeDatabase();
    if (scratch) {
      const target = await realpath(scratch);
      assert.equal(target, scratch);
      assert.equal(path.dirname(target), tempParent);
      assert.ok(path.basename(target).startsWith(PREFIX));
      await rm(target, { recursive: true, force: true });
    }
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

const mainProject = '合成模板与排程';
const adjacentProject = '未授权的邻近项目';
const templatePath = 'templates/layout.txt';
const planPath = 'plans/cadence.txt';
const manualPath = 'templates/access/labels.txt';
const unrelatedPath = 'unapproved/labels.txt';
const baselineFiles = { [templatePath]: 'layout=plain\n', [planPath]: 'cadence=weekly\n', [manualPath]: 'labels=unchanged\n' };
const improvement = { [templatePath]: 'layout=compact\n', [planPath]: 'cadence=daily\n' };
const chains = [
  { id: 'plans', title: '排程显示', paths: ['plans'], operations: ['更新排程显示频率'], taskTypes: ['feature', 'bug'] },
  { id: 'templates', title: '模板显示', paths: ['templates'], operations: ['更新模板布局'], taskTypes: ['feature', 'bug'] },
];
const operationList = (ids) => ids.map((chainId) => ({ chainId, names: chains.find(({ id }) => id === chainId).operations }));
const hardRules = [
  { expect: '摘要说明模板与排程的交付边界', evidence: 'summary' },
  { expect: '验证记录确实核对了同一固定整合稿', evidence: 'tests' },
];
const verificationPlan = {
  unchanged: '保留访问标签的原始内容。',
  success: '在固定稿核对预期模板布局与排程文本。',
  failure: '核对模板访问标签未随布局更改而变动。',
};
const submitSummary = '合成样本交付：更新声明中的显示文本，不修改访问标签。';

async function repository(directory, project) {
  await mkdir(directory);
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/iu.test(key))),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '',
  };
  const git = async (...args) => (await run('git', [
    '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'user.name=R12 Fixture',
    '-c', 'user.email=fixture@example.invalid', ...args,
  ], { cwd: directory, env, timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true })).stdout;
  await git('init', '--quiet', '--template=', '--initial-branch=sample', '--object-format=sha1');

  async function commit(title, files) {
    for (const [logical, value] of Object.entries(files)) {
      const file = path.join(directory, ...logical.split('/'));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, value);
    }
    await git('add', '--all');
    await git('commit', '--quiet', '-m', title);
    const head = (await git('rev-parse', 'HEAD')).trim();
    assert.match(head, /^[a-f0-9]{40}$/u);
    return head;
  }

  const declaration = { version: 1, project, chains, manualPaths: ['templates/access'], manualExceptions: ['变更访问标签'] };
  const baseline = await commit('Record the isolated declaration and baseline', {
    '.dsh-review-scope.json': `${JSON.stringify(declaration)}\n`, ...baselineFiles,
  });

  async function verify(head, files) {
    for (const [name, value] of Object.entries(files)) assert.equal(await git('show', `${head}:${name}`), value);
    return `固定稿 ${head} 的 ${Object.keys(files).length} 项预期文本已逐项核对。`;
  }

  async function integration(head, files) {
    await verify(head, files);
    const unchanged = await git('diff', '--name-only', baseline, head, '--', manualPath);
    assert.equal(unchanged, '');
    return { success: '固定稿中显示文本的值与预期一致。', failure: '固定稿没有生成任何访问标签差异。' };
  }
  return { directory, baseline, commit, verify, integration };
}

const rejection = (pending, code, status = 409) => assert.rejects(pending, { code: `delegated-review/${code}`, status });
const claimFor = (id, view) => ({ id, criteria_version: view.criteriaVersion, submission_version: view.submissionVersion });
const binding = (id, view) => ({ ...claimFor(id, view), claim_version: view.claimVersion });

function http(response, status = 200) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.equal(response.body.ok, status === 200);
  return response.body;
}

async function fixture(t, name, { multipleMembers = false } = {}) {
  const workspaceId = `ws-r12-${name}`;
  const directory = path.join(scratch, workspaceId);
  await mkdir(directory);
  const project = await repository(path.join(directory, 'approved'), mainProject);
  const adjacent = await repository(path.join(directory, 'adjacent'), adjacentProject);
  const roles = ['coordinator', 'executor', ...(multipleMembers ? ['member-executor'] : []),
    'wrong-project', 'wrong-file-scope', 'busy', 'reviewer', 'standby'];
  const deliveries = [], unsafeCalls = [], warnings = [];
  const agents = new Map();
  const byId = new Map();
  const locations = new Map();
  const state = () => store.loadState(workspaceId);
  const reservations = async () => reviewReservations(await state());

  // The only Host behavioral double is a set of already-live, ordinary sessions.
  // Its maintenance latch admits no turn while the handler persists its receipt.
  for (const [index, role] of roles.entries()) {
    const agent = {
      id: `session-r12-${name}-${index}-${role}`,
      status: 'idle', sections: [], inbox: { nextTurn: [], nextStep: [] },
      session: { header: { cwd: project.directory } },
    };
    // The session header is only a snapshot; the Host owns the live location.
    locations.set(agent.session, { cwd: role === 'wrong-project' ? adjacent.directory : project.directory, execHost: undefined });
    let inMaintenance = false;
    agent.runMaintenance = async (callback) => {
      if (inMaintenance || agent.status !== 'idle' || agent.inbox.nextTurn.length || agent.inbox.nextStep.length) {
        throw new Error('Synthetic Host could not acquire the idle phase');
      }
      inMaintenance = true;
      const prior = deliveries.length;
      try {
        await callback(new AbortController().signal);
        const appended = deliveries.slice(prior);
        if (appended.length) {
          const saved = await reservations();
          for (const dispatch of appended) dispatch.durableBeforeUnlock = saved.find((row) => row.requestId === dispatch.message.id)?.status;
        }
      } finally {
        inMaintenance = false;
      }
    };
    agent.followup = (message) => {
      deliveries.push({ role, message: structuredClone(message), inMaintenance });
      agent.inbox.nextTurn.push(message);
    };
    agents.set(role, agent);
    byId.set(agent.id, agent);
  }
  const agent = (role) => agents.get(role);
  agent('busy').inbox.nextStep.push({ id: 'ordinary-user-input', role: 'user' });
  // Live Agent presence, persisted workspace membership, and the event's
  // payload are deliberately independent sources in this fixture.
  const members = new Set(byId.keys());
  const ws = { id: workspaceId, title: `隔离开发评审 · ${name}`, defaultEnvironmentId: `env-${workspaceId}`,
    get sessionIds() { return [...members]; },
    getSessionHeaders: () => [...members].map((id) => ({ id, isSeeded: false, version: 2 })) };
  const workspaceRegistry = {
    get: (id) => id === workspaceId ? ws : undefined,
    list: () => [ws],
    resolveBySession: (id) => members.has(id) ? ws : undefined,
    archivedSessionIds: [],
    environments: {
      mainDirectory: (id) => id === ws.defaultEnvironmentId ? directory : undefined,
      get: (id) => id === ws.defaultEnvironmentId ? { id, resources: [{ kind: 'dir', path: directory }] } : undefined,
    },
  };
  const listeners = new Map();
  const forbidden = (method) => () => { unsafeCalls.push(method); throw new Error(`Fixture forbids ${method}`); };
  const service = new HubService({
    workspaceRegistry, agents: { get: (id) => byId.get(id) },
    workingDirectory: {
      get: (session) => locations.get(session)?.cwd,
      host: (session) => locations.get(session)?.execHost,
    },
    sessionController: {
      state: async ({ sessionId }) => ({ active: byId.has(sessionId), running: byId.get(sessionId)?.status === 'running', queue: [], pendingInput: [] }),
      create: forbidden('sessionController.create'), prompt: forbidden('sessionController.prompt'), resolveAgent: forbidden('sessionController.resolveAgent'),
    },
    workspaceFiles: { async scopeOf(sessionId) {
      return byId.has(sessionId) ? { sessionId, roots: [{ host: { kind: 'local' },
        rootDir: sessionId === agent('wrong-file-scope').id ? adjacent.directory : directory }] } : undefined;
    } },
    on(event, callback) { listeners.set(event, callback); return () => listeners.delete(event); },
    logger: { warn: (message) => warnings.push(message) },
  });
  // Ordinary task-assignment handoffs are not review dispatches or model turns.
  service.sendToSession = async (id) => assert.ok(byId.has(id), 'ordinary handoff must stay inside the fixture');

  store.setWorkspaceModes({ [workspaceId]: 'manual' });
  assert.ok((await stat(path.join(store.dataRoot(), 'hub.sqlite'))).isFile());
  const dispose = mountWorkspaceReviewDispatch(service.ctx, service);
  const emit = (event, payload) => {
    const listener = listeners.get(event);
    assert.equal(typeof listener, 'function', `expected Host subscription for ${event}`);
    return listener(payload);
  };
  const idle = (role) => emit('agent/status', { agent: agent(role), status: 'idle' });
  const setLive = (role, live) => live ? byId.set(agent(role).id, agent(role)) : byId.delete(agent(role).id);
  const setMember = (role, member) => member ? members.add(agent(role).id) : members.delete(agent(role).id);
  const membershipPut = (sessionIds) => emit('domain/changed', {
    domain: 'workspace', table: 'workspaces', operation: 'put', key: workspaceId, value: { sessionIds: [...sessionIds] },
  });
  const discard = (role, lane = 'nextTurn') => {
    const owner = agent(role);
    const message = owner.inbox[lane].shift();
    assert.ok(message, 'the discard event must follow actual input removal');
    emit('agent/inbox/discarded', { agent: owner, message });
    return message;
  };
  async function settled() {
    await nextLoop(); // Durable workspace changes trigger dispatch on the next loop turn.
    const deadline = performance.now() + 15_000;
    while (service.workspaceReviewDriver.pending.has(workspaceId) && performance.now() < deadline) await delay(10);
    assert.equal(service.workspaceReviewDriver.pending.has(workspaceId), false, 'isolated review scheduler did not settle');
    assert.deepEqual(warnings, [], 'Host review dispatch emitted a warning');
  }
  t.after(async () => {
    try { await settled(); }
    finally { dispose(); }
    assert.deepEqual(unsafeCalls, [], 'independent review must never create, resolve or prompt an Agent');
  });

  let route;
  installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
  assert.equal(route.auth, 'required');
  const tools = new Map();
  registerTools({ tools: { register(spec) { tools.set(spec.name, spec); return () => {}; } } }, service);
  const reviewArgs = tools.get('hub_delegated_review').parameters.properties;
  assert.equal(reviewArgs.unit.properties.operations.type, 'array');
  assert.equal(reviewArgs.code_observations.properties.observedOperations.type, 'array');

  async function request(suffix, action, payload = {}, kind = 'owner') {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ workspaceId, action, payload }))]), {
      url: `${route.path}${suffix}`, method: 'POST', headers: { 'x-workspace-hub': '1' },
    });
    const response = {};
    await route.handler(req, {
      writeHead(status) { response.status = status; },
      end(value) { response.body = JSON.parse(value); },
    }, { principal: { kind }, signal: new AbortController().signal });
    return response;
  }

  const ownerReview = async (action, payload) => http(await request('/delegated-review', action, payload));
  const ownerAction = async (action, payload) => http(await request('/action', action, payload)).result;
  const tool = async (name, role, action, args = {}) => JSON.parse(await tools.get(name).execute({ ...args, action }, { agent: agent(role) }));
  const review = (role, action, args) => tool('hub_delegated_review', role, action, args);
  const task = (role, action, args) => tool('hub_task', role, action, args);
  const { requirement } = await tool('hub_requirement', 'coordinator', 'create', {
    title: '核对同一合成显示功能', description: '在合成项目中核对模板和频率的显示方式。', acceptance: '逐项核对新显示文本。',
  });
  assert.equal(requirement.coordinatorSessionId, agent('coordinator').id);
  await ownerAction('requirement.confirm', { id: requirement.id });
  await ownerAction('requirement.start', { id: requirement.id });

  const create = async (title, { linked = true, type = 'feature' } = {}) => (await task('coordinator', 'create', {
    title, type, description: '限制在已声明显示操作的合成样本。', acceptance: '在固定稿核对文本和不变边界。',
    ...(linked ? { requirement_id: requirement.id } : {}), auto_dispatch: false,
  })).task;
  const policy = () => ownerReview('workspace_development_policy');
  async function enable(before = undefined) {
    const current = before ?? await policy();
    const selected_scopes = current.choices.filter((entry) => entry.project === mainProject)
      .map(({ id, confirmationToken: token }) => ({ id, token }));
    assert.equal(selected_scopes.length, chains.length);
    const enabled = await ownerReview('set_workspace_development_policy', {
      expected_version: current.policy.version, confirm: true, enabled: true, selected_scopes, hard_rules: hardRules,
    });
    assert.equal(enabled.policy.configuration, 'workspace');
    assert.equal(enabled.policy.enabled, true);
    assert.deepEqual(new Set(enabled.policy.selectedIds), new Set(selected_scopes.map(({ id }) => id)));
    return enabled.policy;
  }

  async function unitInput(id, chainIds, memberIds = [id]) {
    const observed = await review('coordinator', 'read', { id });
    assert.deepEqual(observed.developmentProjects.map(({ label }) => label), [mainProject]);
    const [source] = observed.developmentProjects;
    assert.match(source.id, /^[a-f0-9]{64}$/u);
    assert.deepEqual(new Set(source.chains.map(({ id }) => id)), new Set(chains.map(({ id }) => id)));
    return { projectId: source.id, expectedRevision: 0, baseline: project.baseline,
      impact: '只更改申报链路的合成显示文本。', risk: 'bounded', verificationPlan,
      memberIds, chainIds, operations: operationList(chainIds) };
  }
  const propose = (id, unit) => review('coordinator', 'propose_development_unit', { id, unit });
  const setChoice = (unit, choice) => ownerReview('decide_development_unit', {
    primaryTaskId: unit.primaryTaskId, expectedToken: unit.expectedToken, choice, confirm: true,
  });
  const criteria = (id, expected_criteria_version = 0) => review('coordinator', 'propose_criteria', { id, expected_criteria_version, items: [] });
  const assign = (id, role) => ownerAction('task.assign', { id, session_id: agent(role).id });
  const start = (id, role = 'executor', delegated_claim = 'preserve') => task(role, 'claim', { task_id: id, delegated_claim });
  async function submit(id, head, files, role = 'executor', primary = true) {
    const result_tests = await project.verify(head, files);
    const result = await task(role, 'submit', { task_id: id, code_commit: head, result_summary: submitSummary, result_tests,
      ...(primary ? { code_verification: await project.integration(head, files) } : {}),
      result_delivery_disclosure: { releaseDeclaration: 'not_applicable' } });
    assert.equal(result.task.status, 'review');
    return result_tests;
  }

  async function take(id, phase, index, withheld = []) {
    await settled();
    assert.equal(deliveries.length, index + 1);
    const dispatch = deliveries[index];
    assert.equal(dispatch.role, 'reviewer');
    assert.equal(dispatch.inMaintenance, true);
    assert.equal(dispatch.durableBeforeUnlock, 'queued');
    const { message } = dispatch;
    assert.deepEqual(Object.keys(message).sort(), ['content', 'id', 'role', 'source']);
    assert.equal(message.role, 'user');
    assert.deepEqual(message.source, { kind: 'workspace-hub' });
    assert.deepEqual(message.content.map(({ type }) => type), ['text']);
    const [{ text }] = message.content;
    assert.match(text, /\backnowledge_dispatch\b/u);
    assert.equal(text.match(/\brequest_id=([a-f0-9-]+)/u)?.[1], message.id);
    for (const value of [id, directory, mainProject, project.baseline, submitSummary, ...withheld]) assert.ok(!text.includes(value), value);
    const booking = (await reservations()).find((row) => row.requestId === message.id);
    assert.deepEqual([booking.taskId, booking.phase, booking.status, booking.sessionId], [id, phase, 'queued', agent('reviewer').id]);

    // Another idle event can rescan the same SQLite state, but cannot re-wake anyone for this binding.
    idle('standby');
    idle('reviewer');
    await settled();
    assert.equal(deliveries.length, index + 1);
    await rejection(review('standby', 'acknowledge_dispatch', { request_id: message.id }), 'stale-review-dispatch');
    // A queued notice is not authority, even when the recipient knows the
    // exact current task and versions from an independent fixture observation.
    const current = await review('coordinator', 'read', { id });
    assert.ok(!(await review('reviewer', 'list')).tasks.some((task) => task.id === id));
    await rejection(review('reviewer', 'read', { id }), 'reviewer-required', 403);
    if (phase === 'opening') {
      await rejection(review('reviewer', 'confirm_criteria', {
        ...binding(id, current), development_unit_key: current.developmentScope.expectedToken,
      }), 'reviewer-required', 403);
    } else await rejection(review('reviewer', 'claim', claimFor(id, current)), 'reviewer-required', 403);
    assert.equal(agent('reviewer').inbox.nextTurn.shift()?.id, message.id);
    agent('reviewer').status = 'running'; // Consume a synthetic turn; no model is ever invoked.
    assert.deepEqual(await review('reviewer', 'acknowledge_dispatch', { request_id: message.id }), { acknowledged: true, taskId: id, phase });
    return message.id;
  }

  async function endTurn() {
    agent('reviewer').status = 'idle';
    idle('reviewer');
    await settled();
  }

  async function opening(id, { withheld = [], checkHostChange = false } = {}) {
    await criteria(id);
    const requestId = await take(id, 'opening', 0, withheld);
    const view = await review('reviewer', 'read', { id });
    assert.equal(view.evidence, null);
    assert.equal(view.criteriaConfirmed, false);
    assert.equal(view.submissionVersion, 0);
    assert.equal(view.claimVersion, 0);
    const key = view.developmentScope.expectedToken;
    assert.match(key, /^[a-f0-9]{64}$/u);
    const payload = { ...binding(id, view), development_unit_key: key };
    await rejection(review('coordinator', 'confirm_criteria', payload), 'reviewer-required', 403);
    await rejection(review('executor', 'confirm_criteria', payload), 'reviewer-required', 403);
    await rejection(review('reviewer', 'confirm_criteria', { ...payload, development_unit_key: '0'.repeat(64) }), 'stale-development-unit');
    if (checkHostChange) {
      // The header still shows a local cwd, but the acknowledged session has
      // since switched execution hosts. The live Host result takes precedence.
      const location = locations.get(agent('reviewer').session);
      location.execHost = 'synthetic-exec-host';
      try {
        await rejection(review('reviewer', 'read', { id }), 'reviewer-required', 403);
        await rejection(review('reviewer', 'confirm_criteria', payload), 'reviewer-required', 403);
      } finally {
        location.execHost = undefined;
      }
    }
    assert.equal((await review('reviewer', 'confirm_criteria', payload)).criteriaConfirmed, true);
    await endTurn();
    assert.equal((await reservations()).find((row) => row.requestId === requestId).status, 'done');
    return { ...view, requestId };
  }

  return { project, adjacent, agent, deliveries, idle, emit, discard, setLive, setMember, membershipPut,
    memberIds: () => ws.sessionIds, settled, endTurn, request, ownerReview, policy, enable,
    create, review, task, unitInput, propose, assign, setChoice, criteria, start, submit, take, opening, state, reservations,
    stored: async (id) => (await state()).tasks.find((entry) => entry.id === id) };
}

test('workspace Owner authorization reuses an independent live Agent at opening and final review of one fixed multi-member commit', async (t) => {
  const f = await fixture(t, 'pass', { multipleMembers: true });
  const old = await f.create('规则启用前已有的合成任务');
  const preview = await f.policy();
  assert.equal(preview.policy.enabled, false);
  assert.deepEqual(new Set(preview.choices.map(({ project }) => project)), new Set([mainProject, adjacentProject]));
  assert.deepEqual(preview.routing, { limit: 2, reuseSupported: true, automaticCreation: false });
  assert.ok(!('requirementScopes' in preview) && !('eligibleReviewerIds' in preview));
  http(await f.request('/delegated-review', 'workspace_development_policy', {}, 'viewer'), 403);
  http(await f.request('/delegated-review', 'set_workspace_development_policy', {
    expected_version: preview.policy.version, confirm: true, enabled: true,
    selected_scopes: preview.choices.map(({ id, confirmationToken: token }) => ({ id, token })), hard_rules: hardRules,
  }, 'viewer'), 403);
  assert.equal((await f.policy()).policy.version, preview.policy.version);
  const policy = await f.enable(preview);

  assert.equal((await f.stored(old.id)).delegatedReview?.admissionVersion, undefined);
  assert.equal((await f.start(old.id, 'executor', 'ordinary')).task.status, 'in_progress');
  assert.equal((await f.task('executor', 'submit', { task_id: old.id, result_summary: '现有样本按旧流程提交。' })).task.status, 'review');
  await f.settled();
  assert.deepEqual(await f.reservations(), []);

  const main = await f.create('同时更新模板和排程的显示文本');
  const member = await f.create('核对配套排程显示', { type: 'bug' });
  const { id } = main;
  const planned = await f.unitInput(id, ['plans', 'templates'], [id, member.id]);
  await rejection(f.propose(id, { ...planned, baseline: f.adjacent.baseline }), 'development-baseline-unverified');
  const { unit } = await f.propose(id, planned);
  assert.equal(unit.projectId, planned.projectId);
  assert.equal(unit.requiresOwnerDecision, true);
  await rejection(f.criteria(id), 'development-owner-decision');
  await f.setChoice(unit, 'delegate');
  await f.assign(id, 'executor');
  await f.assign(member.id, 'member-executor');
  await rejection(f.start(id), 'claim-would-require-manual');
  assert.equal((await f.stored(id)).status, 'assigned');

  const opening = await f.opening(id, { withheld: [main.title, member.title], checkHostChange: true });
  assert.equal(opening.developmentScope.projectId, planned.projectId);
  assert.deepEqual(opening.developmentScope.memberIds, [id, member.id].sort());
  assert.equal((await f.start(id)).task.status, 'in_progress');
  assert.equal((await f.start(member.id, 'member-executor')).task.status, 'in_progress');
  for (const taskId of [id, member.id]) {
    const first = (await f.stored(taskId)).delegatedReview.firstStart;
    assert.equal(first.criteriaVersion, opening.criteriaVersion);
    assert.equal(first.confirmation.sessionId, f.agent('reviewer').id);
  }

  const head = await f.project.commit('Update both synthetic display files', improvement);
  const memberTests = await f.submit(member.id, head, { [planPath]: improvement[planPath] }, 'member-executor', false);
  await f.settled();
  assert.equal(f.deliveries.length, 1, 'a member must not receive a separate final review');
  const combinedTests = await f.submit(id, head, improvement);
  // Evidence must come from Git objects, never the current checkout.
  await writeFile(path.join(f.project.directory, ...templatePath.split('/')), 'mutable checkout must not leak\n');
  const finalRequest = await f.take(id, 'submission', 1, [head, templatePath, planPath, memberTests, combinedTests]);
  assert.notEqual(finalRequest, opening.requestId);
  const queued = await f.review('reviewer', 'read', { id });
  assert.equal(queued.task.delegatedReview.state, 'queued');
  assert.equal(queued.evidence, null);
  await rejection(f.review('standby', 'claim', claimFor(id, queued)), 'reviewer-required', 403);
  assert.equal((await f.review('reviewer', 'claim', claimFor(id, queued))).evidence, null);
  const seen = await f.review('reviewer', 'read', { id });
  assert.equal(seen.evidence.code.base, f.project.baseline);
  assert.equal(seen.evidence.code.head, head);
  assert.deepEqual(seen.evidence.code.files, Object.keys(improvement).sort().map((file) => ({
    path: file, change: 'modified', before: baselineFiles[file], after: improvement[file], beforeMode: '100644', afterMode: '100644',
  })));
  const material = seen.evidence.development;
  assert.deepEqual(material.operations, planned.operations);
  assert.deepEqual(new Map(material.members.map((entry) => [entry.id, entry.verification])), new Map([[id, combinedTests], [member.id, memberTests]]));
  assert.ok(material.members.every((entry) => entry.fixedFingerprint === seen.evidence.code.fingerprint));
  assert.equal((await f.review('reviewer', 'confirm_criteria', binding(id, seen))).criteriaConfirmed, true);

  const decision = {
    ...binding(id, seen), decision: 'passed', evidence_key: seen.evidenceKey,
    checks: seen.criteria.filter(({ required }) => required).map(({ id, evidence }) => ({ id, evidence,
      note: evidence === 'summary' ? '摘要写明显示文本交付并保留访问标签。' : '同版记录证实两个显示文件和未修改的访问标签。' })),
    code_observations: {
      scope: '固定差异只把模板改为紧凑式布局并把排程改为每日显示。',
      success: `核对正常情形：${material.verification.success}`, failure: `核对不变边界：${material.verification.failure}`,
      observedChainIds: planned.chainIds, observedOperations: planned.operations, manualBoundary: 'not_touched',
      members: material.members.map(({ id, verification }) => ({ id, note: `已核对成员同版记录：${verification}` })),
    },
  };
  await rejection(f.review('reviewer', 'decide', { ...decision, code_observations: {
    ...decision.code_observations, observedOperations: [{ chainId: 'plans', names: ['调整排程权限'] }, planned.operations[1]],
  } }), 'development-observed-boundary');
  assert.equal((await f.stored(id)).status, 'review');
  const result = await f.review('reviewer', 'decide', decision);
  await f.endTurn();
  for (const role of ['coordinator', 'reviewer', 'standby']) f.idle(role);
  await f.settled();
  assert.equal(f.deliveries.length, 2);
  assert.deepEqual((await f.reservations()).map(({ phase, status }) => [phase, status]), [['opening', 'done'], ['submission', 'done']]);
  const completed = await f.stored(id);
  assert.equal(completed.status, 'done');
  assert.equal(completed.acceptanceReceipt, undefined);
  assert.deepEqual(completed.result.delegatedReviewReceipt, result.receipt);
  assert.deepEqual([result.receipt.source, result.receipt.reviewerSessionId, result.receipt.policyVersion], ['delegated', f.agent('reviewer').id, policy.version]);
  const covered = await f.stored(member.id);
  assert.equal(covered.status, 'done');
  assert.equal(covered.delegatedReview.developmentCoverage.primaryTaskId, id);
  assert.equal(covered.result.delegatedReviewReceipt, undefined);
  const receiptLookup = { id, submission_version: seen.submissionVersion };
  http(await f.request('/delegated-review', 'development_receipt', receiptLookup, 'viewer'), 403);
  const audit = await f.ownerReview('development_receipt', receiptLookup);
  assert.deepEqual(audit.receipt.fixedCode, { base: f.project.baseline, head, fingerprint: seen.evidence.code.fingerprint });
  assert.equal((await f.state()).events.filter((event) => event.taskId === id && event.action === 'delegated-review-passed').length, 1);
  assert.equal((await f.stored(old.id)).status, 'review');
});

test('an actual fixed change outside the authorized directory remains manual and receives no final dispatch', async (t) => {
  const f = await fixture(t, 'outside-scope');
  await f.enable();
  const { id } = await f.create('只申报模板显示的独立合成任务', { linked: false });
  await f.propose(id, await f.unitInput(id, ['templates']));
  await f.assign(id, 'executor');
  await f.opening(id);
  assert.equal((await f.start(id)).task.status, 'in_progress');
  const files = { [templatePath]: improvement[templatePath], [unrelatedPath]: 'outside=modified\n' };
  const head = await f.project.commit('Change a declared file and an unrelated directory', files);
  await f.submit(id, head, files);
  f.idle('standby');
  await f.settled();
  const view = await f.review('coordinator', 'read', { id });
  assert.equal(view.task.status, 'review');
  assert.equal(view.task.delegatedReview.state, 'manual');
  assert.equal(view.task.delegatedReview.reason, 'development-evidence-outside-scope');
  assert.equal(view.evidence, null);
  assert.equal((await f.stored(id)).delegatedReview.codeEvidence, undefined);
  assert.deepEqual((await f.reservations()).map(({ phase }) => phase), ['opening']);
  assert.equal(f.deliveries.length, 1);
  assert.deepEqual((await f.review('reviewer', 'list')).tasks, []);
  http(await f.request('/delegated-review', 'development_receipt', { id, submission_version: view.submissionVersion }), 404);
});

test('an Owner choice to keep a cross-chain function manual survives a new scope revision under the same grant', async (t) => {
  const f = await fixture(t, 'manual-choice');
  await f.enable();
  const { id } = await f.create('保留模板与排程的联合人工验收', { linked: false });
  const input = await f.unitInput(id, ['plans', 'templates']);
  const { unit } = await f.propose(id, input);
  const manual = await f.setChoice(unit, 'manual');
  assert.equal(manual.unit.choice, 'manual');
  const { unit: revision } = await f.propose(id, { ...input, expectedRevision: unit.version, impact: '更明晰地记录两项显示修改。' });
  assert.equal(revision.projectId, unit.projectId);
  assert.notEqual(revision.expectedToken, unit.expectedToken);
  assert.equal(revision.choice, 'manual');
  assert.equal((await f.review('coordinator', 'read', { id })).task.delegatedReview.reason, 'development-manual');
  await rejection(f.criteria(id), 'development-manual');
  await rejection(f.start(id), 'claim-would-require-manual');
  assert.equal((await f.stored(id)).status, 'unclaimed');
  assert.equal((await f.start(id, 'executor', 'ordinary')).task.status, 'in_progress');
  f.idle('reviewer');
  await f.settled();
  assert.deepEqual(await f.reservations(), []);
  assert.deepEqual(f.deliveries, []);
});

for (const alternative of ['standby', 'reviewer']) {
  test(`ordinary input prevents followup; ${alternative === 'standby' ? 'another idle session can take over' : 'the sole reviewer can retry on a later idle pass'}`, async (t) => {
    const f = await fixture(t, `input-at-maintenance-${alternative}`);
    await f.enable();
    const { id } = await f.create('核对普通输入优先于派审');
    await f.propose(id, await f.unitInput(id, ['templates']));
    await f.assign(id, 'executor');
    await f.settled();

    const first = f.agent('reviewer');
    const next = f.agent(alternative);
    if (next === first) f.agent('standby').status = 'running';
    const runMaintenance = first.runMaintenance;
    const ordinary = { id: 'ordinary-input-at-maintenance', role: 'user' };
    let entries = 0;
    first.runMaintenance = (callback) => runMaintenance((signal) => {
      // The passive checks and Host idle lock have succeeded; input may now
      // park in the inbox before maintenance performs its live check.
      if (++entries === 1) first.inbox.nextTurn.push(ordinary);
      return callback(signal);
    });
    await f.criteria(id);
    await f.settled();

    assert.equal(entries, 1);
    assert.deepEqual(first.inbox.nextTurn, [ordinary]);
    const [skipped] = await f.reservations();
    assert.deepEqual([skipped.taskId, skipped.phase, skipped.sessionId, skipped.status, skipped.neverSent],
      [id, 'opening', first.id, 'closed', true]);
    if (next === first) {
      assert.deepEqual(await f.reservations(), [skipped]);
      assert.deepEqual(f.deliveries, []);
      assert.equal(f.discard('reviewer'), ordinary);
      await f.settled();
      assert.equal(entries, 2);
    }
    const rows = await f.reservations();
    assert.equal(rows.length, 2);
    const replacement = rows[1];
    assert.deepEqual([replacement.taskId, replacement.phase, replacement.key, replacement.sessionId, replacement.status],
      [id, 'opening', skipped.key, next.id, 'queued']);
    assert.notEqual(replacement.requestId, skipped.requestId);
    assert.deepEqual(f.deliveries.map((entry) => [entry.role, entry.message.id, entry.inMaintenance, entry.durableBeforeUnlock]),
      [[alternative, replacement.requestId, true, 'queued']]);
    await rejection(f.review('reviewer', 'acknowledge_dispatch', { request_id: skipped.requestId }), 'stale-review-dispatch');
    next.status = 'running';
    assert.equal(next.inbox.nextTurn.shift()?.id, replacement.requestId);
    assert.deepEqual(await f.review(alternative, 'acknowledge_dispatch', { request_id: replacement.requestId }),
      { acknowledged: true, taskId: id, phase: 'opening' });
  });
}

function loseNextReceipt(agent) {
  const enqueue = agent.followup;
  agent.followup = (message) => {
    agent.followup = enqueue;
    enqueue(message);
    throw new Error('Synthetic Host lost its delivery receipt after enqueue');
  };
}

test('an unconfirmed followup retains its original seat and only the recipient can acknowledge the delivered request', async (t) => {
  const f = await fixture(t, 'unknown-followup');
  await f.enable();
  const { id } = await f.create('核对派审回执不明时不重发');
  await f.propose(id, await f.unitInput(id, ['templates']));
  await f.assign(id, 'executor');

  const recipient = f.agent('reviewer');
  loseNextReceipt(recipient);
  await f.criteria(id);
  await f.settled();

  const [unknown] = await f.reservations();
  assert.deepEqual([unknown.taskId, unknown.phase, unknown.sessionId, unknown.status], [id, 'opening', recipient.id, 'unknown']);
  assert.deepEqual(f.deliveries.map((entry) => [entry.role, entry.message.id, entry.inMaintenance, entry.durableBeforeUnlock]),
    [['reviewer', unknown.requestId, true, 'unknown']]);
  // A message can be absent from the visible inbox after delivery; that is
  // not an acknowledgement and must not clear an unconfirmed reservation.
  const original = recipient.inbox.nextTurn.shift();
  assert.equal(original?.id, unknown.requestId);
  for (const role of ['reviewer', 'standby', 'reviewer']) {
    f.idle(role);
    await f.settled();
    assert.deepEqual(await f.reservations(), [unknown]);
    assert.equal(f.deliveries.length, 1);
  }

  const payload = { request_id: original.id };
  await rejection(f.review('standby', 'acknowledge_dispatch', payload), 'stale-review-dispatch');
  recipient.status = 'running';
  assert.deepEqual(await f.review('reviewer', 'acknowledge_dispatch', payload), { acknowledged: true, taskId: id, phase: 'opening' });
  assert.deepEqual((await f.reservations()).map(({ requestId, status }) => [requestId, status]), [[original.id, 'running']]);
  const observed = await f.review('reviewer', 'read', { id });
  assert.equal((await f.review('reviewer', 'confirm_criteria', {
    ...binding(id, observed), development_unit_key: observed.developmentScope.expectedToken,
  })).criteriaConfirmed, true);
  await f.endTurn();
  assert.deepEqual((await f.reservations()).map(({ requestId, status }) => [requestId, status]), [[original.id, 'done']]);
  assert.equal(f.deliveries.length, 1);
});

test('a rotated unknown notice can be acknowledged as retired without disclosing or authorizing the new scope', async (t) => {
  const f = await fixture(t, 'retired-unknown');
  await f.enable();
  const { id } = await f.create('核对换版后只确认旧派审送达');
  const input = await f.unitInput(id, ['templates']);
  const { unit } = await f.propose(id, input);
  await f.assign(id, 'executor');

  const recipient = f.agent('reviewer');
  loseNextReceipt(recipient);
  await f.criteria(id);
  await f.settled();
  const [unknown] = await f.reservations();
  assert.equal(unknown.status, 'unknown');
  const original = recipient.inbox.nextTurn.shift();
  assert.equal(original?.id, unknown.requestId);

  const before = await f.review('coordinator', 'read', { id });
  const { unit: nextUnit } = await f.propose(id, { ...input, expectedRevision: unit.version, impact: '固定稿只更新模板的紧凑布局。' });
  assert.notEqual(nextUnit.expectedToken, unit.expectedToken);
  await f.criteria(id, before.criteriaHeadVersion);
  await f.settled();
  assert.deepEqual(await f.reservations(), [unknown], 'an unconfirmed old notice still occupies its seat');
  assert.equal(f.deliveries.length, 1);

  recipient.status = 'running';
  const payload = { request_id: original.id };
  await rejection(f.review('standby', 'acknowledge_dispatch', payload), 'stale-review-dispatch');
  assert.deepEqual(await f.review('reviewer', 'acknowledge_dispatch', payload), { acknowledged: true, retired: true });
  assert.deepEqual((await f.reservations()).map(({ requestId, status }) => [requestId, status]), [[original.id, 'received']]);
  assert.deepEqual(await f.review('reviewer', 'acknowledge_dispatch', payload), { acknowledged: true, retired: true });
  await rejection(f.review('reviewer', 'read', { id }), 'reviewer-required', 403);
  const fresh = await f.review('coordinator', 'read', { id });
  await rejection(f.review('reviewer', 'confirm_criteria', {
    ...binding(id, fresh), development_unit_key: fresh.developmentScope.expectedToken,
  }), 'reviewer-required', 403);

  await f.endTurn();
  const [retired, replacement] = await f.reservations();
  assert.equal(retired.status, 'closed');
  assert.equal(replacement.status, 'queued');
  assert.notEqual(replacement.key, retired.key);
  assert.notEqual(replacement.requestId, retired.requestId);
  assert.deepEqual(f.deliveries.map(({ message }) => message.id), [original.id, replacement.requestId]);
  await rejection(f.review('reviewer', 'read', { id }), 'reviewer-required', 403);
});

for (const joinsBy of ['creation', 'membership']) {
  test(`an idle human-created session wakes pending review after ${joinsBy === 'creation' ? 'the Host creation event' : 'persisted membership becomes visible in the registry'}`, async (t) => {
    const f = await fixture(t, `live-join-${joinsBy}`);
    const recipient = f.agent('reviewer');
    f.setLive('reviewer', false);
    f.setMember('reviewer', false);
    f.agent('standby').status = 'running';
    await f.enable();
    const { id } = await f.create('有人工创建的空闲会话后再安排评审');
    await f.propose(id, await f.unitInput(id, ['templates']));
    await f.assign(id, 'executor');
    await f.criteria(id);
    await f.settled();
    assert.deepEqual(await f.reservations(), []);
    assert.deepEqual(f.deliveries, []);

    // Model an ordinary user-created session arriving through the Host, not a
    // Hub call to sessionController.create (forbidden by the fixture).
    f.setLive('reviewer', true);
    if (joinsBy === 'creation') {
      f.setMember('reviewer', true);
      await f.emit('agent/created', { agent: recipient });
    } else {
      await f.emit('agent/created', { agent: recipient });
      await f.settled();
      assert.deepEqual(await f.reservations(), []);

      const announcedIds = [...f.memberIds(), recipient.id];
      await f.membershipPut(announcedIds);
      await f.settled();
      assert.deepEqual(await f.reservations(), [], 'a storage event snapshot cannot grant membership');
      assert.deepEqual(f.deliveries, []);

      // The same correct payload now accompanies a durable write. Its actual
      // registry projection lags the event until the next loop turn.
      const projected = nextLoop().then(() => f.setMember('reviewer', true));
      const announced = f.membershipPut(announcedIds);
      assert.ok(!f.memberIds().includes(recipient.id));
      await projected;
      await announced;
    }
    await f.settled();
    const rows = await f.reservations();
    assert.equal(rows.length, 1);
    const [booking] = rows;
    assert.deepEqual([booking.taskId, booking.phase, booking.sessionId, booking.status], [id, 'opening', recipient.id, 'queued']);
    assert.deepEqual(f.deliveries.map(({ role, message }) => [role, message.id]), [['reviewer', booking.requestId]]);
  });
}

test('permanent session deletion releases only its seat, but temporary absence and foreign deletion must not', async (t) => {
  const f = await fixture(t, 'permanent-deletion');
  await f.enable();

  async function prepare(title) {
    const { id } = await f.create(title);
    await f.propose(id, await f.unitInput(id, ['templates']));
    await f.assign(id, 'executor');
    return id;
  }

  const old = await prepare('回执不明的原独立评审');
  const removed = f.agent('reviewer');
  loseNextReceipt(removed);
  await f.criteria(old);
  await f.settled();
  const retained = await prepare('应继续保留的另一席位');
  await f.criteria(retained);
  await f.settled();
  const [unknown, unaffected] = await f.reservations();
  assert.deepEqual([unknown.taskId, unknown.sessionId, unknown.status], [old, removed.id, 'unknown']);
  assert.deepEqual([unaffected.taskId, unaffected.sessionId, unaffected.status], [retained, f.agent('standby').id, 'queued']);

  // A cold/unloaded Agent disappears from live lookup while its persisted
  // membership and unknown notice remain. Neither proves actual deletion.
  f.setLive('reviewer', false);
  assert.ok(f.memberIds().includes(removed.id));
  f.discard('busy', 'nextStep');
  const waiting = await prepare('有空席才可派审的新功能');
  await f.criteria(waiting);
  await f.settled();
  assert.deepEqual(await f.reservations(), [unknown, unaffected]);
  assert.equal(f.deliveries.length, 2);

  await f.emit('workspace/session-deleted', { sessionIds: [`${removed.id}-other`] });
  await f.settled();
  assert.deepEqual(await f.reservations(), [unknown, unaffected]);

  f.setMember('reviewer', false); // Membership can already be removed when the terminal event arrives.
  await f.emit('workspace/session-deleted', { sessionIds: [removed.id] });
  await f.settled();
  const rows = await f.reservations();
  assert.equal(rows.length, 3);
  const [closed, stillQueued, replacement] = rows;
  assert.deepEqual([closed.id, closed.status, closed.key, closed.requestId], [unknown.id, 'closed', unknown.key, unknown.requestId]);
  assert.notEqual(closed.neverSent, true);
  assert.deepEqual(stillQueued, unaffected);
  const available = f.agent('busy');
  assert.deepEqual([replacement.taskId, replacement.sessionId, replacement.status], [waiting, available.id, 'queued']);
  assert.notEqual(replacement.key, unknown.key);
  assert.deepEqual(f.deliveries.map(({ message }) => message.id), [unknown.requestId, unaffected.requestId, replacement.requestId]);

  // Finish the replacement opening, so another free seat and idle session
  // exist. The already-delivered key still may not replay.
  available.status = 'running';
  assert.equal(available.inbox.nextTurn.shift()?.id, replacement.requestId);
  assert.deepEqual(await f.review('busy', 'acknowledge_dispatch', { request_id: replacement.requestId }),
    { acknowledged: true, taskId: waiting, phase: 'opening' });
  const observed = await f.review('busy', 'read', { id: waiting });
  await f.review('busy', 'confirm_criteria', { ...binding(waiting, observed), development_unit_key: observed.developmentScope.expectedToken });
  available.status = 'idle';
  f.idle('busy');
  await f.settled();
  assert.deepEqual((await f.reservations()).map(({ taskId, status }) => [taskId, status]),
    [[old, 'closed'], [retained, 'queued'], [waiting, 'done']]);
  assert.equal(f.deliveries.length, 3);
});
