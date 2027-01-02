import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';

const prefix = 'wh-r10-review-';
const tempParent = await realpath(tmpdir());
const root = await realpath(await mkdtemp(path.join(tempParent, prefix)));
const previousHome = process.env.DSH_HOME;
const profile = path.join(root, 'profile');
const dataRoot = path.join(profile, 'workspace-hub');
const database = path.join(dataRoot, 'hub.sqlite');
let store, HubService, installHttpRoute, registerTools;

before(async () => {
  await mkdir(dataRoot, { recursive: true });
  assert.equal(await realpath(dataRoot), dataRoot);
  process.env.DSH_HOME = profile;
  store = await import('../host/store.js');
  assert.equal(path.resolve(store.dataRoot()), dataRoot);
  ({ HubService } = await import('../host/service.js'));
  ({ installHttpRoute } = await import('../host/http.js'));
  ({ registerTools } = await import('../host/tools.js'));
  await import('../host/index.js');
  // Exercise cleanup with automatic cleanup enabled; every effect is a local call recorder.
  await store.saveSettings({ autoCleanup: true });
});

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

// Transport-supplied principals, never user-provided request fields or service actor overrides.
const ownerPeer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
const viewerPeer = { principal: { kind: 'viewer' }, signal: new AbortController().signal };
const hardRules = [
  { expect: '摘要列出两个已核对的条目', evidence: 'summary' },
  { expect: '验证记录显示清单检查通过', evidence: 'tests' },
];
const extraCriteria = [
  { expect: '摘要说明未覆盖的边界', evidence: 'summary', required: true },
  { expect: '摘要可附下一步建议', evidence: 'summary', required: false },
];
const summaryText = '隔离清单：条目甲、条目乙均已核对；仅覆盖文档内容。建议以后复核措辞。';
const testsText = '隔离验算：清单条目数 = 2，检查通过。';
const passEvent = 'delegated-review-passed';

function http(response, expected = 200) {
  assert.equal(response.status, expected, JSON.stringify(response.body));
  assert.equal(response.body.ok, expected === 200);
  return response.body;
}

const taskRow = (state, id) => state.tasks.find((row) => row.id === id);
const receiptOf = (task) => task.result?.delegatedReviewReceipt;

async function fixture(name, { pool = ['reviewer', 'replacement'] } = {}) {
  const workspaceId = `ws-r10-review-${name}`;
  const directory = path.join(root, workspaceId);
  await mkdir(directory);
  const roles = ['coordinator', 'executor', 'previous', 'reviewer', 'replacement', 'outsider', ...pool];
  const agents = new Map([...new Set(roles)].map((role) => [role, {
    id: `session-r10-${name}-${role}`, sections: [], session: { header: { cwd: directory } },
  }]));
  const byId = new Map([...agents.values()].map((agent) => [agent.id, agent]));
  const members = new Set(byId.keys());
  const headers = new Map([...members].map((id) => [id, { id, isSeeded: false, version: 2 }]));
  const archived = [];
  const effects = [];
  const notices = [];
  const ws = {
    id: workspaceId, title: `隔离委托评审 · ${name}`, defaultEnvironmentId: `env-${name}`,
    get sessionIds() { return [...members]; },
    getSessionHeaders: () => [...headers.values()],
  };
  const registry = {
    get: (id) => id === ws.id ? ws : undefined,
    list: () => [ws],
    resolveBySession: (id) => members.has(id) ? ws : undefined,
    findByMainDirectory: (cwd) => cwd === directory ? [ws] : [],
    resolveByPath: (cwd) => cwd === directory ? ws : undefined,
    environments: {
      mainDirectory: (id) => id === ws.defaultEnvironmentId ? directory : undefined,
      get: (id) => id === ws.defaultEnvironmentId ? { id, resources: [{ kind: 'dir', path: directory }] } : undefined,
    },
    archivedSessionIds: archived,
    async archiveSession(id) {
      effects.push(['archive', id]);
      if (!archived.includes(id)) archived.push(id);
    },
    async unarchiveSession(id) { effects.push(['unarchive', id]); },
  };
  let service, route, tools;
  const state = () => store.loadState(ws.id);
  const stored = async (id) => {
    const task = taskRow(await state(), id);
    assert.ok(task, `missing fixture task ${id}`);
    return task;
  };
  function start() {
    service = new HubService({ workspaceRegistry: registry, agents: { get: (id) => byId.get(id) },
      workspaceFiles: { async scopeOf(id) {
        return members.has(id) ? { sessionId: id, roots: [{ host: { kind: 'local' }, rootDir: directory }] } : undefined;
      } },
    });
    service.git = async (args, cwd) => {
      effects.push(['git', ...args, cwd]);
      return args[0] === 'rev-parse' ? 'fixture-fixed' : '';
    };
    service.sendToSession = async (sessionId, text) => {
      const passed = (await state()).events.filter((event) => event.action === passEvent).map((event) => event.id);
      notices.push({ sessionId, text, passed });
    };
    installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
    assert.equal(route.auth, 'required');
    tools = new Map();
    registerTools({ tools: { register(tool) { tools.set(tool.name, tool); return () => {}; } } }, service);
  }
  store.setWorkspaceModes({ [ws.id]: 'manual' });
  start();

  async function request(suffix, action, payload, peer = ownerPeer) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ workspaceId, action, payload }))]), {
      url: route.path + suffix, method: 'POST', headers: { 'x-workspace-hub': '1' },
    });
    const response = {};
    await route.handler(req, {
      writeHead(status) { response.status = status; },
      end(value) { response.body = JSON.parse(value); },
    }, peer);
    return response;
  }

  const agent = (role) => {
    assert.ok(agents.has(role), `unknown fixture role ${role}`);
    return agents.get(role);
  };
  const agentAction = (role, action, payload) => service.handleAction(null, action, payload, { agent: agent(role) });
  const ownerAction = async (action, payload) => http(await request('/action', action, payload)).result;
  const ownerReview = async (action, payload) => http(await request('/delegated-review', action, payload));
  const review = (role, op, payload) => service.handleDelegatedReview(agent(role), op, payload);

  const { requirement } = await agentAction('coordinator', 'requirement.create', {
    title: `核对隔离交付的可见证据 · ${name}`, description: '用于核对内联文档和调研清单。', acceptance: '留存证据和明确的验收来源。',
  });
  assert.equal(requirement.coordinatorSessionId, agent('coordinator').id);
  await ownerAction('requirement.confirm', { id: requirement.id });
  await ownerAction('requirement.start', { id: requirement.id });
  const { requirementScopes } = await ownerReview('policy');
  const scope = requirementScopes.find(({ id }) => id === requirement.id);
  const { policy } = await ownerReview('set_policy', {
    expected_version: 0, confirm: true, enabled: true,
    requirement_ids: [requirement.id], types: ['docs', 'research'], reviewer_session_ids: pool.map((role) => agent(role).id),
    expected_scopes: [{ id: scope.id, token: scope.token }],
    hard_rules: hardRules,
  });
  assert.equal(policy.version, 1);

  const create = async (label, overrides = {}) => (await ownerAction('task.create', {
    title: label, description: '编写可逐项核对的内联文档清单。', acceptance: '摘要含清单条目和文档范围，且记录检查结果。',
    type: 'docs', requirement_id: requirement.id, auto_dispatch: false, ...overrides,
  })).task;
  const submitPayload = (id, overrides = {}) => ({
    id, result_summary: summaryText, result_tests: testsText,
    result_delivery_disclosure: { releaseDeclaration: 'not_applicable' }, ...overrides,
  });
  const submit = async (id, overrides, role = 'executor') => (
    await agentAction(role, 'task.submit', submitPayload(id, overrides))
  ).task;
  const view = (role, id) => review(role, 'read', { id });
  const propose = (id, version = 0, items = extraCriteria) => review('coordinator', 'propose_criteria', {
    id, expected_criteria_version: version, items,
  });
  const confirm = (role, id, seen) => review(role, 'confirm_criteria', {
    id, criteria_version: seen.criteriaVersion, submission_version: seen.submissionVersion, claim_version: seen.claimVersion,
  });
  const startTask = async (label, { executor = 'executor', beforeClaim } = {}) => {
    const task = await create(label);
    await propose(task.id);
    const seen = await view('reviewer', task.id);
    assert.equal(seen.submissionVersion, 0);
    assert.equal(seen.claimVersion, 0);
    await confirm('reviewer', task.id, seen);
    if (beforeClaim) await beforeClaim(task);
    const { task: active } = await agentAction(executor, 'task.claim', { id: task.id });
    assert.equal(active.status, 'in_progress');
    return active;
  };
  const claim = async (role, id) => {
    const seen = await view(role, id);
    const result = await review(role, 'claim', { id, submission_version: seen.submissionVersion, criteria_version: seen.criteriaVersion });
    const claimed = await view(role, id);
    assert.ok(claimed.claimVersion > 0);
    assert.equal(claimed.claimVersion, result.claimVersion);
    assert.ok(claimed.evidenceKey);
    return claimed;
  };
  const prepare = async (label, { submission, role = 'reviewer', ...options } = {}) => {
    const { id } = await startTask(label, options);
    const task = await submit(id, submission, options.executor);
    assert.equal(task.status, 'review');
    const seen = await claim(role, id);
    await confirm(role, id, seen);
    return { task, seen, role };
  };

  return {
    ws, directory, requirement, agent, headers, members, archived, effects, notices, state, stored,
    request, ownerReview, ownerAction, agentAction, review, view, propose, confirm, claim, startTask, submit, submitPayload, prepare, create,
    full: () => service.getFullState(ws.id),
    direct: (action, payload) => service.handleAction(ws.id, action, payload),
    reviewTool: async (role, action, payload) => JSON.parse(await tools.get('hub_delegated_review').execute({ ...payload, action }, { agent: agent(role) })),
    get service() { return service; },
    restart() { store.closeDatabase(); start(); },
  };
}

function claimPayload(id, view) {
  return { id, submission_version: view.submissionVersion, criteria_version: view.criteriaVersion };
}

function decisionPayload(id, view, overrides = {}) {
  return {
    ...claimPayload(id, view), claim_version: view.claimVersion, evidence_key: view.evidenceKey, decision: 'passed',
    checks: view.criteria.filter(({ required }) => required).map(({ id, evidence }) => ({
      id, evidence, note: evidence === 'summary' ? '摘要可核对条目甲、条目乙，范围只覆盖文档。' : '验证记录显示隔离清单检查通过。',
    })),
    ...overrides,
  };
}

function rejectsReview(operation) {
  return assert.rejects(operation, (error) => {
    assert.match(error.code, /^delegated-review\//);
    assert.ok(error.status >= 400 && error.status < 500, `${error.code} (HTTP ${error.status})`);
    return true;
  });
}

async function unchanged(f, verify) {
  const snapshot = await f.state();
  const counts = [f.notices.length, f.effects.length];
  await verify();
  assert.deepEqual(await f.state(), snapshot);
  assert.deepEqual([f.notices.length, f.effects.length], counts);
}

async function pending(f, id, expectedStatus = 'review') {
  const state = await f.state();
  const task = taskRow(state, id);
  assert.equal(task.status, expectedStatus);
  assert.equal(receiptOf(task), undefined);
  assert.equal(task.acceptanceReceipt, undefined);
  assert.equal(state.events.filter((event) => event.taskId === id && event.action === passEvent).length, 0);
  return task;
}

async function collected(f, id, view, role = 'reviewer') {
  const state = await f.state();
  const task = taskRow(state, id);
  assert.equal(task.status, 'done');
  assert.ok(task.nodes.length > 0 && task.nodes.every((node) => node.status === 'done'));
  assert.deepEqual(task.acceptanceSteps, []);
  assert.equal(task.acceptanceReceipt, undefined);
  const receipt = receiptOf(task);
  assert.ok(receipt, 'independent review has a durable receipt');
  assert.equal(receipt.source, 'delegated');
  assert.equal(receipt.submissionVersion, view.submissionVersion);
  assert.equal(receipt.criteriaVersion, view.criteriaVersion);
  assert.equal(receipt.reviewerSessionId, f.agent(role).id);
  assert.equal(receipt.at, task.completedAt);
  assert.equal(receipt.evidenceKey, view.evidenceKey);
  assert.deepEqual(receipt.criteria, view.criteria);
  assert.deepEqual(receipt.checks, decisionPayload(id, view).checks);
  assert.ok(receipt.observedRefs.inlineFingerprint);
  assert.deepEqual(receipt.observedRefs.supplementIds, view.evidence.lateEvidence.map(({ id }) => id));
  const events = state.events.filter((event) => event.taskId === id);
  assert.ok(!events.some((event) => ['accepted', 'acceptance-batch'].includes(event.action)));
  const passed = events.filter((event) => event.action === passEvent);
  assert.equal(passed.length, 1);
  return { task, receipt, event: passed[0] };
}

test('registered reviewer tool exposes only claimed materials and writes a distinct receipt, audit and inbox entry', async () => {
  const f = await fixture('sources');
  const { task: agentCreated } = await f.agentAction('coordinator', 'task.create', {
    title: '会话创建符合默认准入的调研', description: '只核对任务内联文字', acceptance: '摘要给出核对结论',
    type: 'research', requirement_id: f.requirement.id,
  });
  assert.equal(agentCreated.delegatedReview.state, 'eligible');
  assert.equal(agentCreated.delegatedReview.admissionVersion, 1);
  const { id } = await f.startTask('交付内联清单');
  const changes = '只更新清单中的文本说明。';
  const risks = '只验证当前清单，没有执行外部步骤。';
  const task = await f.submit(id, { result_changes: changes, result_risks: risks });
  const queued = await f.reviewTool('reviewer', 'list');
  assert.ok(queued.tasks.some((row) => row.id === id && row.status === 'review'));
  assert.ok(!JSON.stringify(queued).includes(summaryText));
  assert.ok(!JSON.stringify(queued).includes(testsText));
  const unclaimed = await f.reviewTool('reviewer', 'read', { id });
  assert.equal(unclaimed.evidence, null);
  assert.equal(unclaimed.evidenceKey, null);
  assert.equal(unclaimed.scope, null);
  assert.equal(unclaimed.submissionVersion, task.result.submissionVersion);
  assert.ok((await f.full()).inbox.items.some((entry) => entry.taskId === id && entry.kind === 'delegated-review'));

  await f.reviewTool('reviewer', 'claim', claimPayload(id, unclaimed));
  const seen = await f.reviewTool('reviewer', 'read', { id });
  assert.equal(seen.evidence.summary, summaryText);
  assert.equal(seen.evidence.tests, testsText);
  assert.equal(seen.scope.changes, changes);
  assert.equal(seen.scope.risks, risks);
  assert.equal(seen.scope.deliveryDisclosure.releaseDeclaration, 'not_applicable');
  assert.equal((await f.view('replacement', id)).evidence, null);
  await f.confirm('reviewer', id, seen);
  const noticeCount = f.notices.length;
  await f.reviewTool('reviewer', 'decide', decisionPayload(id, seen));
  const { receipt, event } = await collected(f, id, seen);
  const state = await f.state();
  assert.equal(state.requirements.find((req) => req.id === f.requirement.id).status, 'active');
  const messages = state.inboxMessages.filter((entry) => entry.taskId === id);
  assert.ok(!messages.some((entry) => entry.event === 'accepted'));
  assert.ok(messages.some((entry) => entry.sourceEventId === event.id && entry.event === passEvent
    && entry.coordinatorSessionId === f.requirement.coordinatorSessionId));
  assert.ok(f.notices.slice(noticeCount).every(({ passed }) => passed.includes(event.id)));
  const projected = taskRow((await f.full()).state, id);
  assert.deepEqual(receiptOf(projected), receipt);
  assert.equal(projected.acceptanceReceipt, undefined);
  assert.deepEqual(f.effects, []);
});

test('current and prior executors, unrelated, archived and untrusted sessions cannot claim', async () => {
  const pool = ['reviewer', 'executor', 'previous', 'child', 'fork', 'side', 'archived', 'missing', 'cwd-only'];
  const f = await fixture('identity', { pool });
  const { id } = await f.startTask('限制同一执行链', {
    beforeClaim: async (task) => {
      await f.ownerAction('task.assign', { id: task.id, session_id: f.agent('previous').id });
      await f.agentAction('previous', 'task.claim', { id: task.id });
      await f.ownerAction('task.assign', { id: task.id, session_id: f.agent('executor').id });
    },
  });
  await f.submit(id);
  const executorId = f.agent('executor').id;
  // Start as pool members, then vary trusted registry facts. A matching cwd does not substitute for membership.
  Object.assign(f.headers.get(f.agent('child').id), { parentSession: executorId });
  Object.assign(f.headers.get(f.agent('fork').id), { origin: { kind: 'fork', sessionId: executorId } });
  Object.assign(f.headers.get(f.agent('side').id), { origin: { kind: 'side-talk' } });
  f.archived.push(f.agent('archived').id);
  f.headers.delete(f.agent('missing').id);
  f.members.delete(f.agent('cwd-only').id);
  const offered = claimPayload(id, await f.view('reviewer', id));
  await unchanged(f, async () => {
    for (const role of [...pool.slice(1), 'outsider']) await rejectsReview(() => f.review(role, 'claim', offered));
  });
  const actual = await f.claim('reviewer', id);
  await f.confirm('reviewer', id, actual);
  const payload = decisionPayload(id, actual);
  await unchanged(f, async () => {
    await rejectsReview(() => f.review('executor', 'decide', payload));
    f.archived.push(f.agent('reviewer').id);
    try { await rejectsReview(() => f.review('reviewer', 'decide', payload)); }
    finally { f.archived.pop(); }
  });
  await f.review('reviewer', 'decide', payload);
  await collected(f, id, actual);
});

test('release invalidates confirmation on same-session re-claim and on reviewer replacement', async () => {
  const f = await fixture('handoff');
  const { task, seen } = await f.prepare('本稿冻结准则必须由接单人确认');
  const { id } = task;
  const first = decisionPayload(id, seen);
  const release = (role, view) => f.review(role, 'release', { ...claimPayload(id, view), claim_version: view.claimVersion });
  await unchanged(f, () => rejectsReview(() => release('replacement', seen)));
  await unchanged(f, () => rejectsReview(() => f.review('replacement', 'claim', claimPayload(id, seen))));
  await release('reviewer', seen);
  assert.equal((await f.view('reviewer', id)).evidenceKey, null);
  const again = await f.claim('reviewer', id);
  assert.ok(again.claimVersion > seen.claimVersion);
  await unchanged(f, async () => {
    await rejectsReview(() => f.review('reviewer', 'decide', first));
    await rejectsReview(() => f.review('reviewer', 'decide', decisionPayload(id, again)));
  });
  await f.confirm('reviewer', id, again);
  await release('reviewer', again);
  const next = await f.claim('replacement', id);
  assert.ok(next.claimVersion > again.claimVersion);
  await unchanged(f, async () => {
    await rejectsReview(() => f.confirm('reviewer', id, next));
    await rejectsReview(() => f.review('replacement', 'decide', decisionPayload(id, next)));
  });
  await f.confirm('replacement', id, next);
  await f.review('replacement', 'decide', decisionPayload(id, next));
  await collected(f, id, next, 'replacement');
});

test('withdrawal permits revising criteria but stale submission, criteria and evidence cannot pass', async () => {
  const f = await fixture('versions');
  const { task, seen } = await f.prepare('按新准则复审第二稿');
  const { id } = task;
  const first = decisionPayload(id, seen);
  assert.deepEqual(seen.criteria.filter(({ required }) => required).map(({ expect }) => expect), [
    ...hardRules.map(({ expect }) => expect), extraCriteria[0].expect,
  ]);
  await unchanged(f, () => rejectsReview(() => f.propose(id, seen.criteriaVersion, [])));
  await f.agentAction('executor', 'task.withdraw_submission', { id, expected_submission_version: seen.submissionVersion });
  await unchanged(f, () => rejectsReview(() => f.review('reviewer', 'decide', first)));
  await f.propose(id, seen.criteriaVersion, []);
  const revised = await f.view('reviewer', id);
  assert.ok(revised.criteriaVersion > seen.criteriaVersion);
  assert.deepEqual(revised.criteria.map(({ expect, evidence, required }) => ({ expect, evidence, required })),
    hardRules.map((rule) => ({ ...rule, required: true })));
  await unchanged(f, () => rejectsReview(() => f.propose(id, seen.criteriaVersion, extraCriteria)));
  await f.confirm('reviewer', id, revised);
  const newSummary = `${summaryText} 第二稿增加措辞修订。`;
  const second = await f.submit(id, { result_summary: newSummary });
  assert.ok(second.result.submissionVersion > seen.submissionVersion);
  const current = await f.claim('reviewer', id);
  assert.equal(current.evidence.summary, newSummary);
  await f.confirm('reviewer', id, current);
  await unchanged(f, async () => {
    for (const stale of [first, { ...decisionPayload(id, current), criteria_version: seen.criteriaVersion }]) {
      await rejectsReview(() => f.review('reviewer', 'decide', stale));
    }
  });
  const content = '补录：对第二稿重复隔离验算，条目总数仍为 2。';
  await f.agentAction('executor', 'task.add_evidence', { id, expected_submission_version: current.submissionVersion, content });
  await unchanged(f, () => rejectsReview(() => f.review('reviewer', 'decide', decisionPayload(id, current))));
  const fresh = await f.view('reviewer', id);
  assert.equal(fresh.submissionVersion, current.submissionVersion);
  assert.notEqual(fresh.evidenceKey, current.evidenceKey);
  assert.ok(fresh.evidence.lateEvidence.some((entry) => entry.content === content));
  await f.review('reviewer', 'decide', decisionPayload(id, fresh));
  const { task: done } = await collected(f, id, fresh);
  assert.ok(done.submissions.some((entry) => entry.submissionVersion === seen.submissionVersion && entry.summary === summaryText));
});

test('late evidence cannot substitute for a required verification bound to the submission', async () => {
  const f = await fixture('missing-evidence');
  const { task, seen } = await f.prepare('本稿没有必过验证记录', { submission: { result_tests: '' } });
  const { id } = task;
  const pass = decisionPayload(id, seen);
  const optional = seen.criteria.find(({ required }) => !required);
  assert.ok(optional);
  assert.equal(seen.evidence.tests, '');
  await unchanged(f, async () => {
    await assert.rejects(() => f.review('reviewer', 'decide', pass), { code: 'delegated-review/evidence-missing' });
    await assert.rejects(() => f.review('reviewer', 'decide', {
      ...pass, checks: [...pass.checks.filter((check) => check.evidence !== 'tests'),
        { id: optional.id, evidence: optional.evidence, note: '摘要中确有后续建议。' }],
    }), { code: 'delegated-review/required-checks-missing' });
    await rejectsReview(() => f.review('reviewer', 'decide', { ...pass, decision: 'insufficient_evidence', checks: [], comment: ' ' }));
  });
  const content = '评审期间补录：条目数 = 2，但这一条不属于提交时绑定的检查。';
  await f.agentAction('executor', 'task.add_evidence', { id, expected_submission_version: seen.submissionVersion, content });
  const latest = await f.view('reviewer', id);
  assert.notEqual(latest.evidenceKey, seen.evidenceKey);
  assert.ok(latest.evidence.lateEvidence.some((record) => record.content === content));
  assert.equal(latest.evidence.tests, '');
  const refreshed = decisionPayload(id, latest);
  await unchanged(f, () => assert.rejects(() => f.review('reviewer', 'decide', refreshed), { code: 'delegated-review/evidence-missing' }));
  const missing = '清单检查记录缺失，无法确认条目计数。';
  await f.review('reviewer', 'decide', { ...refreshed, decision: 'insufficient_evidence', checks: [], comment: missing });
  await pending(f, id);
  const incomplete = taskRow((await f.full()).state, id);
  assert.equal(incomplete.delegatedReview.state, 'insufficient_evidence');
  assert.equal(incomplete.delegatedReview.outcomeComment, missing);

  const next = await f.prepare('证据可读，但内容需要修改');
  const valid = decisionPayload(next.task.id, next.seen);
  const [first, ...rest] = valid.checks;
  await unchanged(f, async () => {
    for (const invalid of [{ ...first, note: '' }, { ...first, evidence: 'tests' }]) {
      await rejectsReview(() => f.review('reviewer', 'decide', { ...valid, checks: [invalid, ...rest] }));
    }
    await rejectsReview(() => f.review('reviewer', 'decide', { ...valid, checks: [...valid.checks, first] }));
  });
  await f.review('reviewer', 'decide', {
    ...valid, decision: 'changes_requested', checks: [], comment: '请在摘要中明确清单仅覆盖本项目文档。',
  });
  await pending(f, next.task.id);
  assert.ok(!(await f.state()).events.some((event) => event.taskId === next.task.id && event.action === 'returned'));
});

test('missing pre-work confirmation, implicit submitter, release declaration and owner-only artifacts route to manual', async () => {
  const f = await fixture('manual-exceptions');
  const noConfirm = await f.create('开工前未确认准则');
  await unchanged(f, () => rejectsReview(() => f.review('reviewer', 'propose_criteria', {
    id: noConfirm.id, expected_criteria_version: 0, items: extraCriteria,
  })));
  await f.propose(noConfirm.id);
  await f.agentAction('executor', 'task.claim', { id: noConfirm.id });
  const declared = await f.startTask('未声明为内联的交付');
  const indirect = await f.startTask('未由可信执行会话提交');
  const external = await f.startTask('交付绑定只对所有者可见的成果');
  const filename = path.join(f.directory, 'owner-only.md');
  await writeFile(filename, 'owner-only isolated artifact\n');
  const { item } = http(await f.request('/artifacts', 'register', { taskId: external.id, source: { kind: 'file', path: filename } }));
  const tasks = [
    await f.submit(noConfirm.id),
    await f.submit(declared.id, { result_delivery_disclosure: { releaseDeclaration: 'not_deployed' } }),
    (await f.ownerAction('task.submit', f.submitPayload(indirect.id))).task,
    await f.submit(external.id, { artifact_selection: [{ id: item.id, draft_version: item.draftVersion }] }),
  ];
  const queue = await f.review('reviewer', 'list');
  const publicState = (await f.full()).state;
  for (const task of tasks) {
    await pending(f, task.id);
    assert.equal(taskRow(publicState, task.id).delegatedReview.state, 'manual', task.title);
    assert.ok(!queue.tasks.some((row) => row.id === task.id), task.title);
  }
  await assert.rejects(() => f.service.handleArtifactRequest(f.ws.id, 'content', {
    taskId: external.id, view: 'submission', submissionVersion: tasks.at(-1).result.submissionVersion, artifactId: item.id,
  }, { agent: f.agent('reviewer') }), { code: 'artifact/unavailable' });
  const { task: accepted } = await f.ownerAction('task.accept', {
    id: external.id, expected_submission_version: tasks.at(-1).result.submissionVersion,
  });
  assert.equal(accepted.acceptanceReceipt.source, 'user');
  assert.equal(receiptOf(await f.stored(external.id)), undefined);
});

test('a coordinator in the pool cannot confirm the same criteria they proposed', async () => {
  const f = await fixture('criteria-author', { pool: ['coordinator', 'reviewer'] });
  const { id } = await f.create('准则由另一位会话核对');
  await f.propose(id);
  const criteria = await f.view('reviewer', id);
  await unchanged(f, () => rejectsReview(() => f.confirm('coordinator', id, criteria)));
  await f.confirm('reviewer', id, criteria);
  await f.agentAction('executor', 'task.claim', { id });
  const result = await f.submit(id);
  assert.equal(result.delegatedReview.state, 'queued');
});

test('first claim cannot silently lose delegation when the claiming session confirmed the criteria', async () => {
  const f = await fixture('first-claim');
  const { id } = await f.create('认领时不能让确认准则的人执行');
  await f.propose(id);
  const criteria = await f.view('reviewer', id);
  await f.confirm('reviewer', id, criteria);
  const { task } = await f.view('reviewer', id);
  assert.equal(task.delegatedReview.state, 'eligible');
  assert.equal(task.delegatedReview.reason, null);
  const viaUi = { id, session_id: f.agent('reviewer').id };
  await unchanged(f, async () => {
    http(await f.request('/action', 'task.claim', viaUi), 409);
    const blocked = http(await f.request('/action', 'task.claim', { ...viaUi, delegated_claim: 'preserve' }), 409);
    assert.match(blocked.error, /不能保留委托资格/);
    http(await f.request('/action', 'task.claim', { ...viaUi, delegated_claim: 'manual' }, viewerPeer), 403);
    await assert.rejects(() => f.agentAction('reviewer', 'task.claim', { id, delegated_claim: 'preserve' }),
      { code: 'delegated-review/claim-would-require-manual' });
  });
  const cite = f.service.citeMemoriesForTask;
  f.service.citeMemoriesForTask = function (...args) {
    cite.apply(this, args);
    if (args[1]?.id === id && args[1]?.status === 'in_progress') f.archived.push(f.agent('reviewer').id);
  };
  try {
    await unchanged(f, async () => {
      http(await f.request('/action', 'task.claim', { id, session_id: f.agent('executor').id, delegated_claim: 'preserve' }), 409);
    });
  } finally {
    f.service.citeMemoriesForTask = cite;
    f.archived.length = 0;
  }
  const { task: assigned } = await f.ownerAction('task.claim', { id, session_id: f.agent('executor').id, delegated_claim: 'preserve' });
  assert.equal(assigned.status, 'in_progress');
  assert.equal(assigned.delegatedReview.state, 'eligible');
  await unchanged(f, async () => {
    const repeated = await f.ownerAction('task.claim', { id, session_id: f.agent('executor').id, delegated_claim: 'preserve' });
    assert.equal(repeated.already, true);
    assert.equal(repeated.task.delegatedReview.state, 'eligible');
  });
  assert.equal((await f.submit(id)).delegatedReview.state, 'queued');
});

test('a changed opening criterion blocks a preserving claim but an Owner can explicitly choose manual', async () => {
  const f = await fixture('claim-confirmation-race');
  const { id } = await f.create('认领前准则已变化');
  await f.propose(id);
  await f.confirm('reviewer', id, await f.view('reviewer', id));
  await f.propose(id, 1, [{ expect: '摘要注明重新核对后的范围', evidence: 'summary', required: true }]);
  const payload = { id, session_id: f.agent('executor').id };
  await unchanged(f, () => assert.rejects(() => f.agentAction('executor', 'task.claim', { id, delegated_claim: 'preserve' }),
    { code: 'delegated-review/claim-would-require-manual' }));
  const { task } = await f.ownerAction('task.claim', { ...payload, delegated_claim: 'manual' });
  assert.equal(task.status, 'in_progress');
  assert.equal(task.delegatedReview.reason, 'claim-manual');
  await unchanged(f, async () => {
    http(await f.request('/action', 'task.claim', { ...payload, delegated_claim: 'preserve' }), 409);
  });
  assert.equal((await f.submit(id)).delegatedReview.state, 'manual');
});

test('a task with existing bilateral consensus remains claimable through the ordinary path', async () => {
  const f = await fixture('ordinary-after-consensus');
  const { id } = await f.create('双方确认任务由普通路径认领');
  await f.ownerAction('task.set_consensus', { id, required: true });
  const before = taskRow((await f.full()).state, id);
  assert.equal(before.delegatedReview.reason, 'consensus-required');
  const { task } = await f.ownerAction('task.claim', { id, session_id: f.agent('executor').id });
  assert.equal(task.status, 'in_progress');
  assert.equal(task.delegatedReview.reason, 'consensus-required');
});

test('reopened work retains the first independent receipt in history and later user acceptance stays separate', async () => {
  const f = await fixture('receipt-history');
  const { task, seen } = await f.prepare('第一稿由独立会话评审');
  const { id } = task;
  await f.review('reviewer', 'decide', decisionPayload(id, seen));
  const { receipt } = await collected(f, id, seen);
  await f.agentAction('executor', 'task.add_evidence', { id, expected_submission_version: seen.submissionVersion, content: '完成后的独立补充。' });
  assert.deepEqual(receiptOf(await f.stored(id)), receipt);
  await f.ownerAction('task.reopen', { id, reason: '隔离复核历史回执' });
  const latest = await f.submit(id, { result_summary: '第二稿转人工确认措辞变更。' });
  assert.ok(latest.result.submissionVersion > seen.submissionVersion);
  await f.ownerAction('task.accept', { id, expected_submission_version: latest.result.submissionVersion });
  const stored = await f.stored(id);
  const prior = stored.submissions.find((item) => item.submissionVersion === seen.submissionVersion);
  assert.deepEqual(prior?.delegatedReviewReceipt, receipt);
  assert.equal(receiptOf(stored), undefined);
  assert.equal(stored.acceptanceReceipt.source, 'user');
  assert.equal(stored.acceptanceReceipt.submissionVersion, latest.result.submissionVersion);
});

// Observe each participant enter the real lock before releasing it; starting
// promises alone does not order the asynchronous Owner HTTP body reads.
async function orderedRace(f, first, second) {
  const { service } = f;
  const lock = service.withLock;
  const gate = Promise.withResolvers();
  const blocker = lock.call(service, f.ws.id, () => gate.promise);
  let enter;
  service.withLock = function (id, attempt) {
    const pending = lock.call(this, id, attempt);
    if (id === f.ws.id) enter?.();
    return pending;
  };
  const outcomes = [];
  const enqueue = async (op) => {
    const entered = Promise.withResolvers();
    enter = entered.resolve;
    const outcome = Promise.resolve().then(op).then(
      (value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }),
    );
    outcomes.push(outcome);
    await Promise.race([entered.promise, outcome.then((result) => {
      throw new Error('Race participant returned before entering workspace lock', { cause: result.reason ?? result.value });
    })]);
    enter = undefined;
  };
  try {
    await enqueue(first);
    await enqueue(second);
    gate.resolve();
    return await Promise.all(outcomes);
  } finally {
    service.withLock = lock;
    gate.resolve();
    await blocker;
    await Promise.all(outcomes);
  }
}

for (const other of ['revoke', 'manual', 'withdraw', 'owner-accept']) {
  test(`append-only receipt and completion survive both orders against ${other}`, { timeout: 10_000 }, async () => {
    for (const passFirst of [false, true]) {
      const f = await fixture(`race-${other}-${passFirst}`);
      const { task, seen } = await f.prepare('在途评审与用户或执行者操作竞争');
      const { id } = task;
      const expected = { id, expected_submission_version: seen.submissionVersion };
      const decide = () => f.review('reviewer', 'decide', decisionPayload(id, seen));
      const alternate = {
        revoke: () => f.request('/delegated-review', 'set_policy', { expected_version: 1, confirm: true, enabled: false }),
        manual: () => f.request('/delegated-review', 'force_manual', { ...expected, confirm: true }),
        withdraw: () => f.agentAction('executor', 'task.withdraw_submission', expected),
        'owner-accept': () => f.request('/action', 'task.accept', expected),
      }[other];
      const [first, second] = await orderedRace(f, ...(passFirst ? [decide, alternate] : [alternate, decide]));
      assert.equal(first.status, 'fulfilled', String(first.reason ?? ''));
      if (passFirst) {
        if (other === 'withdraw') {
          assert.equal(second.status, 'rejected');
          assert.equal(second.reason.code, 'task/invalid-state');
        } else {
          assert.equal(second.status, 'fulfilled');
          http(second.value, { revoke: 200, manual: 409, 'owner-accept': 400 }[other]);
        }
        const { receipt } = await collected(f, id, seen);
        await unchanged(f, () => rejectsReview(decide));
        assert.deepEqual(receiptOf(await f.stored(id)), receipt);
        assert.equal(taskRow((await f.full()).state, id).delegatedReview.state, 'passed');
      } else {
        assert.equal(second.status, 'rejected');
        assert.match(second.reason.code, /^delegated-review\//);
        if (other !== 'withdraw') http(first.value);
        if (other === 'owner-accept') {
          const accepted = await f.stored(id);
          assert.equal(accepted.status, 'done');
          assert.equal(accepted.acceptanceReceipt.source, 'user');
          assert.equal(receiptOf(accepted), undefined);
          const actions = (await f.state()).events.filter((event) => event.taskId === id).map((event) => event.action);
          assert.equal(actions.filter((action) => action === 'accepted').length, 1);
          assert.ok(!actions.includes(passEvent));
        } else {
          await pending(f, id, other === 'withdraw' ? 'in_progress' : 'review');
        }
      }
      assert.deepEqual(f.effects, []);
    }
  });
}

test('audit insertion fault rolls back status, receipt and notices, then the same claim can commit', async () => {
  const f = await fixture('commit-fault');
  const { task, seen } = await f.prepare('评审归集事务故障注入');
  const decide = () => f.review('reviewer', 'decide', decisionPayload(task.id, seen));
  const snapshot = await f.state();
  const noticeCount = f.notices.length;
  assert.equal(await realpath(database), database);
  const sql = new DatabaseSync(database);
  try {
    sql.exec(`CREATE TRIGGER r10_abort_review_audit AFTER INSERT ON events
      WHEN NEW.action = 'delegated-review-passed' AND NEW.workspace_id = 'ws-r10-review-commit-fault'
      BEGIN SELECT RAISE(ABORT, 'isolated delegated audit failure'); END`);
    try { await assert.rejects(decide, { code: 'hub/action-failed', message: /isolated delegated audit failure/ }); }
    finally { sql.exec('DROP TRIGGER r10_abort_review_audit'); }
  } finally { sql.close(); }
  f.restart();
  assert.deepEqual(await f.state(), snapshot);
  assert.equal(f.notices.length, noticeCount);
  assert.deepEqual(f.effects, []);
  await pending(f, task.id);
  await decide();
  const { receipt } = await collected(f, task.id, seen);
  f.restart();
  assert.deepEqual((await collected(f, task.id, seen)).receipt, receipt);
});

test('new attachment or newly discovered shared resources after claim block delegated completion', async () => {
  const f = await fixture('late-resources');
  const first = await f.prepare('接单后有任务并入此宿主');
  const child = await f.create('并入的独立对照', { delegated_review: false });
  await f.ownerAction('task.attach', { id: child.id, host_task_id: first.task.id });
  await unchanged(f, () => rejectsReview(() => f.review('reviewer', 'decide', decisionPayload(first.task.id, first.seen))));
  await pending(f, first.task.id);

  const second = await f.prepare('接单后发现共享会话资源', { executor: 'outsider' });
  const peer = await f.create('同执行会话的另一份任务', { delegated_review: false });
  await f.agentAction('outsider', 'task.claim', { id: peer.id });
  const snapshot = await f.state();
  // Add an isolated relation without invoking a worktree or session side effect.
  taskRow(snapshot, peer.id).worktree = { path: f.directory, repositoryRoot: f.directory, branch: 'fixture' };
  await store.saveState(snapshot);
  await unchanged(f, () => rejectsReview(() => f.review('reviewer', 'decide', decisionPayload(second.task.id, second.seen))));
  await pending(f, second.task.id);
  assert.deepEqual(f.effects, []);
});

test('only Owner can close or archive a mixed requirement, and protected cleanup stays inert', async () => {
  const f = await fixture('downstream');
  const { task, seen } = await f.prepare('独立评审完成，不授权清理');
  await f.review('reviewer', 'decide', decisionPayload(task.id, seen));
  const { receipt } = await collected(f, task.id, seen);
  const manual = await f.create('共享资源的人工验收对照', {
    delegated_review: false, acceptance_steps: [{ action: '打开清单', expect: '看到两个条目' }],
  });
  await f.agentAction('executor', 'task.claim', { id: manual.id });
  const manualResult = await f.submit(manual.id);
  const control = await f.create('不受委托保护的普通清理对照', { delegated_review: false });
  await f.agentAction('outsider', 'task.claim', { id: control.id });
  const controlResult = await f.submit(control.id, undefined, 'outsider');

  const draft = await f.state();
  const shared = path.join(f.directory, 'shared-checkout');
  const separate = path.join(f.directory, 'ordinary-checkout');
  await mkdir(shared);
  await mkdir(separate);
  for (const [id, checkout] of [[task.id, shared], [manual.id, shared], [control.id, separate]]) {
    const row = taskRow(draft, id);
    row.worktree = { path: checkout, repositoryRoot: f.directory, branch: 'fixture', baseCommit: 'fixture-fixed' };
    row.executor.createdByHub = true;
  }
  await store.saveState(draft);
  const { task: userAccepted } = await f.ownerAction('task.accept', {
    id: manual.id, expected_submission_version: manualResult.result.submissionVersion,
    bulk_confirm_remaining: true, expected_remaining_step_ids: ['s1'],
  });
  assert.equal(userAccepted.acceptanceReceipt.source, 'user');
  assert.equal(userAccepted.acceptanceSteps[0].done, true);
  assert.equal(receiptOf(await f.stored(manual.id)), undefined);
  await f.ownerAction('task.cleanup', { id: task.id });
  assert.deepEqual(f.effects, []);
  assert.equal((await f.stored(task.id)).worktree.cleanedAt, undefined);

  await f.ownerAction('task.accept', { id: control.id, expected_submission_version: controlResult.result.submissionVersion });
  assert.ok(f.effects.some(([kind, action, verb, checkout]) => kind === 'git' && action === 'worktree' && verb === 'remove' && checkout === separate));
  assert.deepEqual(f.effects.filter(([kind]) => kind === 'archive'), [['archive', f.agent('outsider').id]]);
  const effectCount = f.effects.length;
  assert.equal(await realpath(shared), shared);
  assert.equal(await realpath(separate), separate);

  const payload = { id: f.requirement.id };
  const refuseNonOwners = (action) => unchanged(f, async () => {
    http(await f.request('/action', action, payload, viewerPeer), 403);
    await assert.rejects(() => f.direct(action, payload), { code: 'delegated-review/owner-required' });
    await assert.rejects(() => f.agentAction('coordinator', action, payload), { code: 'delegated-review/owner-required' });
  });
  await refuseNonOwners('requirement.complete');
  const { requirement: done } = await f.ownerAction('requirement.complete', payload);
  assert.equal(done.status, 'done');
  assert.ok((await f.state()).memories.some((item) => item.sourceRequirementId === payload.id && item.content.includes('不是用户签收')));
  await refuseNonOwners('requirement.archive');
  const archived = await f.ownerAction('requirement.archive', payload);
  assert.ok(archived.requirement.archivedAt);
  assert.deepEqual(new Set(archived.archivedTaskIds), new Set([task.id, manual.id, control.id]));
  assert.deepEqual(receiptOf(await f.stored(task.id)), receipt);
  assert.equal(f.effects.length, effectCount);
});

test('a requirement with only legacy user acceptance still follows the ordinary close and archive paths', async () => {
  const f = await fixture('legacy-close');
  const { id } = await f.create('存量式人工验收，不加入委托', { delegated_review: false });
  await f.agentAction('executor', 'task.claim', { id });
  const task = await f.submit(id, { result_delivery_disclosure: undefined });
  await f.ownerAction('task.accept', { id, expected_submission_version: task.result.submissionVersion });
  const payload = { id: f.requirement.id };
  const { requirement: closed } = await f.direct('requirement.complete', payload);
  assert.equal(closed.status, 'done');
  const { requirement: archived } = await f.direct('requirement.archive', payload);
  assert.ok(archived.archivedAt);
  assert.equal((await f.stored(id)).acceptanceReceipt.source, 'user');
  assert.deepEqual(f.effects, []);
});
