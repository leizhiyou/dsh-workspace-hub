import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);
const prefix = 'wh-r11-development-review-';
const previousHome = process.env.DSH_HOME;
let tempParent, root, store, HubService, installHttpRoute, registerTools;

before(async () => {
  tempParent = await realpath(tmpdir());
  root = await realpath(await mkdtemp(path.join(tempParent, prefix)));
  const profile = path.join(root, 'profile');
  const dataRoot = path.join(profile, 'workspace-hub');
  await mkdir(dataRoot, { recursive: true });
  process.env.DSH_HOME = profile;
  store = await import('../host/store.js');
  assert.equal(await realpath(store.dataRoot()), dataRoot);
  ({ HubService } = await import('../host/service.js'));
  ({ installHttpRoute } = await import('../host/http.js'));
  ({ registerTools } = await import('../host/tools.js'));
  await import('../host/index.js');
});

after(async () => {
  try {
    store?.closeDatabase();
    if (root) {
      const target = await realpath(root);
      assert.equal(target, root);
      assert.equal(path.dirname(target), tempParent);
      assert.ok(path.basename(target).startsWith(prefix));
      await rm(target, { recursive: true, force: true });
    }
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
  }
});

const peer = (kind) => ({ principal: { kind }, signal: new AbortController().signal });
const local = (rootDir) => ({ host: { kind: 'local' }, rootDir });
const passEvent = 'delegated-review-passed';
const choiceEvent = 'delegated-development-decision';
const summary = '隔离样本交付：更新声明中的模板或排程文本。';
const hardRules = [
  { expect: '提交摘要说明合成功能的交付范围', evidence: 'summary' },
  { expect: '当前提交包含同版固定内容的验证结果', evidence: 'tests' },
];
const templateFile = 'templates/render.mjs';
const planFile = 'plans/queue.mjs';
const baselineFiles = {
  [templateFile]: 'export const template = "plain";\n',
  [planFile]: 'export const queue = "weekly";\n',
};
const newTemplate = 'export const template = "compact";\n';
const newPlan = 'export const queue = "daily";\n';
const integratedFiles = { [templateFile]: newTemplate, [planFile]: newPlan };
const verificationPlan = { unchanged: '保持访问控制和其他路径不变。', success: '读取当前整合版本并核对模板及声明的排程效果。',
  failure: '验证无配套记录的模板不引起其他业务或访问控制目录变化。' };

function http(response, expected = 200) {
  assert.equal(response.status, expected, JSON.stringify(response.body));
  assert.equal(response.body.ok, expected === 200);
  return response.body;
}

const rejectReview = (operation, reason, status = 409) =>
  assert.rejects(operation, { code: `delegated-review/${reason}`, status });
const claimPayload = (id, seen) => ({ id, submission_version: seen.submissionVersion, criteria_version: seen.criteriaVersion });
const claimBinding = (id, seen) => ({ ...claimPayload(id, seen), claim_version: seen.claimVersion });

function decisionPayload(id, seen) {
  return {
    ...claimBinding(id, seen), evidence_key: seen.evidenceKey, decision: 'passed',
    checks: seen.criteria.filter(({ required }) => required).map(({ id, evidence }) => ({
      id, evidence, note: evidence === 'summary' ? '摘要说明隔离的模板与排程范围。' : '同版验证记录证实固定文件内容。',
    })),
    code_observations: {
      scope: `固定差异中观察到这些文件：${seen.evidence.code.files.map(({ path }) => path).join('、')}。`,
      success: '核对了正常情形：' + seen.evidence.development.verification.success,
      failure: '核对了不应改动的边界：' + seen.evidence.development.verification.failure,
      observedChainIds: seen.evidence.development.chainIds, manualBoundary: 'not_touched',
      members: seen.evidence.development.members.map(({ id, verification }) => ({ id, note: `核对到同版记录：${verification}` })),
    },
  };
}

async function repository(directory) {
  const repo = path.join(directory, 'project');
  await mkdir(repo);
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/iu.test(key))),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '',
  };
  const git = async (...args) => (await run('git', [
    '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Development Fixture', '-c', 'user.email=fixture@example.invalid', ...args,
  ], { cwd: repo, env, timeout: 10_000, maxBuffer: 64 * 1024, windowsHide: true })).stdout;
  await git('init', '--quiet', '--template=', '--initial-branch=sample', '--object-format=sha1');

  async function commit(label, files) {
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(repo, ...name.split('/'));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, content);
    }
    await git('add', '--all');
    await git('commit', '--quiet', '-m', label);
    const head = (await git('rev-parse', 'HEAD')).trim();
    assert.match(head, /^[0-9a-f]{40}$/u);
    return head;
  }

  async function verify(head, files) {
    for (const [name, content] of Object.entries(files)) assert.equal(await git('show', `${head}:${name}`), content);
    return `固定提交 ${head} 的 ${Object.keys(files).length} 项合成内容已核对通过。`;
  }

  const baseline = await commit('Baseline for synthetic business sample', baselineFiles);
  async function verifyIntegration(head) {
    const changed = (await git('diff', '--name-only', baseline, head)).trim().split(/\r?\n/u);
    assert.ok(changed.some((name) => name === templateFile || name === planFile));
    const protectedChanges = await git('diff', '--name-only', baseline, head, '--', 'templates/access');
    assert.equal(protectedChanges.trim(), '');
    return { success: `读取到固定稿完整合成变更：${changed.join('、')}。`, failure: '核对访问控制目录无修改。' };
  }
  return { repo, commit, verify, baseline, verifyIntegration };
}

async function fixture(name) {
  const workspaceId = `ws-r11-development-${name}`;
  const directory = path.join(root, workspaceId);
  await mkdir(directory);
  const source = await repository(directory);
  const roles = ['coordinator', 'executor', 'template-worker', 'plan-worker', 'reviewer', 'limited', 'outsider'];
  const agents = new Map(roles.map((role) => [role, {
    id: `session-r11-${name}-${role}`, sections: [], session: { header: { cwd: directory } },
  }]));
  const agent = (role) => agents.get(role);
  const byId = new Map([...agents.values()].map((value) => [value.id, value]));
  const headers = [...byId.keys()].map((id) => ({ id, isSeeded: false, version: 2 }));
  const scopes = new Map([...byId.keys()].map((id) => [id, [local(directory)]]));
  scopes.set(agent('limited').id, [local(path.join(source.repo, 'templates'))]);
  const ws = {
    id: workspaceId, title: `隔离开发委托 · ${name}`, defaultEnvironmentId: `env-${workspaceId}`,
    sessionIds: [...byId.keys()], getSessionHeaders: () => headers,
  };
  const registry = {
    get: (id) => id === workspaceId ? ws : undefined,
    list: () => [ws],
    resolveBySession: (id) => byId.has(id) ? ws : undefined,
    findByMainDirectory: (cwd) => cwd === directory ? [ws] : [],
    resolveByPath: (cwd) => cwd === directory ? ws : undefined,
    archivedSessionIds: [],
    environments: {
      mainDirectory: (id) => id === ws.defaultEnvironmentId ? directory : undefined,
      get: (id) => id === ws.defaultEnvironmentId ? { id, resources: [{ kind: 'dir', path: directory }] } : undefined,
    },
  };
  const service = new HubService({
    workspaceRegistry: registry, agents: { get: (id) => byId.get(id) },
    workspaceFiles: { async scopeOf(id) { return scopes.has(id) ? { sessionId: id, roots: scopes.get(id) } : undefined; } },
  });
  service.sendToSession = async (id) => assert.ok(byId.has(id), 'only synthetic sessions may receive delivery');
  let route;
  installHttpRoute({ webServer: { register(spec) { route = spec; return () => {}; } } }, service);
  assert.equal(route.auth, 'required');
  const tools = new Map();
  registerTools({ tools: { register(tool) { tools.set(tool.name, tool); return () => {}; } } }, service);
  store.setWorkspaceModes({ [workspaceId]: 'manual' });

  async function request(suffix, action, payload, principal = peer('owner'), method = 'POST') {
    const body = method === 'GET' ? [] : [Buffer.from(JSON.stringify({ workspaceId, action, payload }))];
    const req = Object.assign(Readable.from(body), {
      url: route.path + suffix + (method === 'GET' ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''),
      method, headers: { 'x-workspace-hub': '1' },
    });
    const response = {};
    await route.handler(req, {
      writeHead(status) { response.status = status; },
      end(value) { response.body = JSON.parse(value); },
    }, principal);
    return response;
  }

  const action = (role, name, payload) => service.handleAction(null, name, payload, { agent: agent(role) });
  const ownerAction = async (name, payload) => http(await request('/action', name, payload)).result;
  const ownerReview = async (name, payload) => http(await request('/delegated-review', name, payload));
  const stateAs = async (kind) => http(await request('/state', null, null, peer(kind), 'GET'));
  const board = (role, id) => service.boardForWorkspace(ws, { view: 'task', id }, { sessionId: agent(role).id });
  const review = (role, op, payload) => service.handleDelegatedReview(agent(role), op, payload);
  const reviewTool = async (role, op, payload) => JSON.parse(await tools.get('hub_delegated_review')
    .execute({ ...payload, action: op }, { agent: agent(role) }));
  const view = (id, role = 'reviewer') => review(role, 'read', { id });
  const list = async () => (await reviewTool('reviewer', 'list', {})).tasks.map(({ id }) => id);
  const state = () => store.loadState(workspaceId);
  const stored = async (id) => {
    const task = (await state()).tasks.find((entry) => entry.id === id);
    assert.ok(task, `missing task ${id}`);
    return task;
  };

  const { requirement } = await action('coordinator', 'requirement.create', {
    title: `整理模板及排程 · ${name}`, description: '验证隔离仓库中的合成模板和排程。', acceptance: '逐项核对固定文本。',
  });
  assert.equal(requirement.coordinatorSessionId, agent('coordinator').id);
  await ownerAction('requirement.confirm', { id: requirement.id });
  await ownerAction('requirement.start', { id: requirement.id });
  const current = await ownerReview('development_policy');
  const scope = current.requirementScopes.find(({ id }) => id === requirement.id);
  assert.ok(scope);
  assert.equal(current.policy.enabled, false);
  assert.deepEqual(current.units, []);
  const reviewerIds = ['reviewer', 'limited'].map((role) => agent(role).id);
  assert.ok(reviewerIds.every((id) => current.eligibleReviewerIds.includes(id)));
  const { policy } = await ownerReview('set_development_policy', {
    expected_version: current.policy.version, confirm: true, enabled: true, requirement_ids: [requirement.id],
    expected_scopes: [{ id: scope.id, token: scope.token }], types: ['feature', 'bug'],
    reviewer_session_ids: reviewerIds, hard_rules: hardRules,
    development_scopes: [{ requirementId: requirement.id, repository: 'project', chains: [
      { id: 'templates', title: '模板管理', paths: ['templates'] }, { id: 'plans', title: '排程管理', paths: ['plans'] },
    ], manualPaths: ['templates/access'] }],
  });
  assert.equal(policy.enabled, true);
  assert.equal((await ownerReview('policy')).policy.enabled, false);

  const create = async (title, type = 'feature') => (await action('coordinator', 'task.create', {
    title, type, description: '只修改范围内的合成文件。', acceptance: '当前提交须核对固定件。',
    requirement_id: requirement.id, auto_dispatch: false,
  })).task;
  const propose = (id, { memberIds = [id], chainIds = ['templates'] } = {}) =>
    review('coordinator', 'propose_development_unit', {
      id, unit: { expectedRevision: 0, baseline: source.baseline, impact: '只改变声明链路上的合成文本。',
        risk: 'bounded', verificationPlan, memberIds, chainIds },
    });
  const criteria = (id) => review('coordinator', 'propose_criteria', {
    id, expected_criteria_version: 0, items: [{ expect: '摘要中的影响与整功能一致', evidence: 'summary', required: true }],
  });
  const prepare = async (id) => {
    await criteria(id);
    const opening = await view(id);
    assert.equal(opening.submissionVersion, 0);
    assert.equal(opening.claimVersion, 0);
    assert.equal(opening.criteriaConfirmed, false);
    assert.match(opening.developmentScope.expectedToken, /^[0-9a-f]{64}$/u);
    const bound = claimBinding(id, opening);
    await rejectReview(review('reviewer', 'confirm_criteria', bound), 'stale-development-unit');
    const confirmed = await review('reviewer', 'confirm_criteria', {
      ...bound, development_unit_key: opening.developmentScope.expectedToken,
    });
    assert.equal(confirmed.criteriaConfirmed, true);
    return opening;
  };
  const start = async (id, role = 'executor', delegated_claim = 'preserve') => (await action(role, 'task.claim', {
    id, delegated_claim,
  })).task;
  const submit = async (id, head, tests, role = 'executor', options = {}) => (await action(role, 'task.submit', {
    id, code_commit: head, result_summary: summary, result_tests: tests,
    ...(options.omitIntegrated ? {} : { code_verification: await source.verifyIntegration(head) }),
    result_delivery_disclosure: { releaseDeclaration: 'not_applicable' },
  })).task;
  const getClaim = async (id) => {
    const pending = await view(id);
    assert.equal(pending.task.delegatedReview.state, 'queued');
    assert.equal(pending.evidence, null);
    const claimed = await review('reviewer', 'claim', claimPayload(id, pending));
    assert.ok(claimed.claimVersion > 0);
    assert.equal(claimed.evidence, null);
    const seen = await reviewTool('reviewer', 'read', { id });
    assert.equal(seen.claimVersion, claimed.claimVersion);
    assert.equal(seen.criteriaConfirmed, false);
    assert.match(seen.evidenceKey, /^[0-9a-f]{64}$/u);
    assert.ok(seen.evidence.code.files.length > 0);
    const confirmed = await review('reviewer', 'confirm_criteria', claimBinding(id, seen));
    assert.equal(confirmed.criteriaConfirmed, true);
    return seen;
  };
  const pass = async (id, seen) => {
    const response = await review('reviewer', 'decide', decisionPayload(id, seen));
    const task = await stored(id);
    assert.equal(task.status, 'done');
    assert.ok(task.nodes.length && task.nodes.every((node) => node.status === 'done'));
    assert.equal(task.acceptanceReceipt, undefined);
    assert.deepEqual(task.result.delegatedReviewReceipt, response.receipt);
    assert.equal(response.receipt.source, 'delegated');
    assert.equal(response.receipt.reviewerSessionId, agent('reviewer').id);
    assert.equal(response.receipt.evidenceKey, seen.evidenceKey);
    assert.equal(response.receipt.observedRefs.code.fingerprint, seen.evidence.code.fingerprint);
    assert.equal(response.receipt.observedRefs.code.members, seen.evidence.development.members.length);
    assert.equal(response.receipt.observedRefs.code.base, undefined);
    assert.equal(response.receipt.checks[0].note, undefined);
    const snapshot = await state();
    assert.equal(snapshot.events.filter((event) => event.taskId === id && event.action === passEvent).length, 1);
    assert.ok(snapshot.inboxMessages.some((item) => item.taskId === id && item.event === passEvent
      && item.coordinatorSessionId === agent('coordinator').id));
  };
  const decidePayload = (unit, choice = 'delegate') => ({
    primaryTaskId: unit.primaryTaskId, expectedToken: unit.expectedToken, choice, confirm: true,
  });
  return {
    ...source, agent, scopes, directory, request, ownerReview, ownerAction, action, review, view, list, state, stored, stateAs, board,
    create, propose, criteria, prepare, start, submit, getClaim, pass, decidePayload, full: () => service.getFullState(ws.id),
    decideUnit: async (unit, choice) => (await ownerReview('decide_development_unit', decidePayload(unit, choice))).unit,
  };
}

async function stillManual(f, id, reason) {
  const seen = await f.view(id);
  assert.equal(seen.task.status, 'review');
  assert.equal(seen.task.delegatedReview.state, 'manual');
  assert.equal(seen.task.delegatedReview.reason, reason);
  assert.equal(seen.evidence, null);
  assert.equal(seen.evidenceKey, null);
  await rejectReview(f.review('reviewer', 'claim', claimPayload(id, seen)), reason);
  assert.ok(!(await f.list()).includes(id));
  assert.equal((await f.stored(id)).result.delegatedReviewReceipt, undefined);
  assert.ok(!(await f.state()).events.some((event) => event.taskId === id && event.action === passEvent));
}

test('bounded single-chain change needs no task-specific Owner approval and shows the pinned Git text', async () => {
  const f = await fixture('single');
  const { id, delegatedReview } = await f.create('调整模板展示');
  assert.equal(delegatedReview.lane, 'development');
  assert.equal(delegatedReview.reason, 'development-unit-missing');
  const { unit } = await f.propose(id);
  assert.equal(unit.choice, null);
  await rejectReview(f.start(id), 'claim-would-require-manual');
  await rejectReview(f.start(id, 'executor', 'ordinary'), 'claim-mode-required');
  assert.equal((await f.stored(id)).status, 'unclaimed');
  await f.prepare(id);
  assert.equal((await f.start(id)).status, 'in_progress');

  const files = { [templateFile]: newTemplate };
  const head = await f.commit('Update template rendering', files);
  const tests = await f.verify(head, files);
  assert.equal((await f.submit(id, head, tests)).status, 'review');
  const pending = await f.view(id, 'limited');
  assert.equal(pending.task.delegatedReview.state, 'queued');
  assert.equal(pending.evidence, null);
  await rejectReview(f.review('limited', 'claim', claimPayload(id, pending)), 'development-evidence-missing');
  await rejectReview(f.view(id, 'outsider'), 'reviewer-required', 403);
  await writeFile(path.join(f.repo, ...templateFile.split('/')), 'mutable checkout is not review evidence\n');
  const seen = await f.getClaim(id);
  assert.equal(seen.evidence.tests, tests);
  assert.equal(seen.evidence.code.base, f.baseline);
  assert.equal(seen.evidence.code.head, head);
  assert.deepEqual(seen.evidence.code.files, [{ path: templateFile, change: 'modified', before: baselineFiles[templateFile],
    after: newTemplate, beforeMode: '100644', afterMode: '100644' }]);
  assert.deepEqual(seen.evidence.development.members.map(({ id, verification }) => [id, verification]), [[id, tests]]);
  assert.equal((await f.view(id, 'limited')).evidence, null);
  assert.ok(!JSON.stringify(seen.evidence).includes(JSON.stringify(f.directory).slice(1, -1)));
  await f.pass(id, seen);
  const publicState = JSON.stringify(await f.full());
  assert.ok(!publicState.includes('developmentReceiptHistory') && !publicState.includes('repositoryIdentity'));
  assert.ok(!publicState.includes('这个成员的同版验证观察'));
  const lookup = { id, submission_version: seen.submissionVersion };
  http(await f.request('/delegated-review', 'development_receipt', lookup, peer('viewer')), 403);
  const audit = (await f.ownerReview('development_receipt', lookup)).receipt;
  assert.equal(audit.members.length, 1);
  assert.deepEqual(audit.fixedCode, { base: f.baseline, head, fingerprint: seen.evidence.code.fingerprint });
  assert.deepEqual(audit.scope.verificationPlan, verificationPlan);
  assert.deepEqual(audit.verification, seen.evidence.development.verification);
  assert.equal((await f.state()).events.filter((event) => event.action === choiceEvent).length, 0);
  await f.ownerAction('task.reopen', { id, reason: '验证旧稿回执独立于重开后的提交' });
  await f.submit(id, head, tests);
  assert.equal((await f.stored(id)).delegatedReview.codeEvidence, undefined);
  assert.deepEqual((await f.ownerReview('development_receipt', lookup)).receipt, audit);
});

test('one Owner decision opens the whole cross-chain unit; only the primary receives a review receipt', async () => {
  const f = await fixture('cross-chain');
  const { id } = await f.create('更新模板和排程的整功能');
  const template = await f.create('更新模板成员');
  const plan = await f.create('修正排程成员', 'bug');
  const { unit } = await f.propose(id, { memberIds: [id, template.id, plan.id], chainIds: ['templates', 'plans'] });
  assert.equal(unit.choice, null);
  assert.equal((await f.view(id)).task.delegatedReview.reason, 'development-owner-decision');
  await rejectReview(f.criteria(id), 'development-owner-decision');
  await rejectReview(f.start(id), 'claim-would-require-manual');
  const { units } = await f.ownerReview('development_policy');
  assert.equal(units.length, 1);
  assert.equal(units[0].expectedToken, unit.expectedToken);
  assert.deepEqual(units[0].verificationPlan, verificationPlan);
  const inbox = (await f.full()).inbox.items;
  assert.ok(inbox.some((item) => item.taskId === id && item.delegatedState === 'owner-decision'));
  const choice = f.decidePayload(units[0]);
  http(await f.request('/delegated-review', 'decide_development_unit', choice, peer('viewer')), 403);
  assert.equal((await f.ownerReview('development_policy')).units[0].choice, null);
  const decided = await f.decideUnit(units[0]);
  assert.equal(decided.choice, 'delegate');
  assert.notEqual(decided.expectedToken, unit.expectedToken);
  http(await f.request('/delegated-review', 'decide_development_unit', choice), 409);

  await rejectReview(f.start(template.id, 'template-worker', 'ordinary'), 'claim-mode-required');
  await rejectReview(f.start(template.id, 'template-worker'), 'claim-would-require-manual');
  assert.equal((await f.stored(template.id)).status, 'unclaimed');
  const opening = await f.prepare(id);
  assert.deepEqual(opening.developmentScope.memberIds, [id, template.id, plan.id].sort());
  await rejectReview(f.start(template.id, 'reviewer'), 'claim-would-require-manual');
  assert.equal((await f.start(id)).status, 'in_progress');
  for (const [task, role] of [[template, 'template-worker'], [plan, 'plan-worker']]) {
    assert.equal((await f.start(task.id, role)).status, 'in_progress');
    assert.equal((await f.stored(task.id)).delegatedReview.firstStart.criteriaVersion, opening.criteriaVersion);
  }
  const head = await f.commit('Integrate template and scheduling changes', integratedFiles);
  const verifications = new Map();
  for (const [task, role, file] of [[template, 'template-worker', templateFile], [plan, 'plan-worker', planFile]]) {
    const tests = await f.verify(head, { [file]: integratedFiles[file] });
    verifications.set(task.id, tests);
    assert.equal((await f.submit(task.id, head, tests, role)).status, 'review');
    await stillManual(f, task.id, 'development-member-only');
  }
  const tests = await f.verify(head, integratedFiles);
  verifications.set(id, tests);
  assert.equal((await f.submit(id, head, tests)).status, 'review');
  assert.deepEqual(await f.list(), [id]);
  const seen = await f.getClaim(id);
  assert.deepEqual(seen.evidence.code.files.map(({ path, after }) => [path, after]), [[planFile, newPlan], [templateFile, newTemplate]]);
  assert.deepEqual(new Map(seen.evidence.development.members.map(({ id, verification }) => [id, verification])), verifications);
  assert.ok(seen.evidence.development.members.every(({ fixedFingerprint }) => fixedFingerprint === seen.evidence.code.fingerprint));
  const observation = decisionPayload(id, seen);
  await rejectReview(f.review('reviewer', 'decide', {
    ...observation, code_observations: { ...observation.code_observations, members: observation.code_observations.members.slice(1) },
  }), 'development-observation-missing', 400);
  await f.action('plan-worker', 'task.add_evidence', { id: plan.id, content: '补充核对隔离排程的异常分支。' });
  await rejectReview(f.review('reviewer', 'decide', observation), 'development-members-pending');
  await f.action('executor', 'task.withdraw_submission', { id, expected_submission_version: seen.submissionVersion });
  await f.submit(id, head, tests);
  const refreshed = await f.getClaim(id);
  assert.notEqual(refreshed.evidenceKey, seen.evidenceKey);
  assert.equal(refreshed.evidence.development.members.find((entry) => entry.id === plan.id).supplements.length, 1);
  await f.pass(id, refreshed);
  assert.equal((await f.state()).events.filter((event) => event.action === choiceEvent).length, 1);
  for (const child of [template, plan]) {
    const task = await f.stored(child.id);
    assert.equal(task.status, 'done');
    assert.equal(task.delegatedReview.developmentCoverage.primaryTaskId, id);
    assert.equal(task.result.delegatedReviewReceipt, undefined);
    assert.equal(task.acceptanceReceipt, undefined);
  }
});

test('member tests added after submission do not qualify the combined submission', async () => {
  const f = await fixture('member-missing');
  const { id } = await f.create('核对跨链整功能成员证据');
  const member = await f.create('实现配套排程');
  const { unit } = await f.propose(id, { memberIds: [id, member.id], chainIds: ['templates', 'plans'] });
  await f.decideUnit(unit);
  await f.prepare(id);
  await f.start(id);
  await f.start(member.id, 'plan-worker');
  const head = await f.commit('Integrate both changes without member checks', integratedFiles);
  const submitted = await f.submit(member.id, head, '', 'plan-worker');
  assert.equal(submitted.status, 'review');
  await f.action('plan-worker', 'task.add_evidence', { id: member.id, expected_submission_version: submitted.result.submissionVersion,
    content: await f.verify(head, { [planFile]: newPlan }) });
  const incomplete = await f.stored(member.id);
  assert.equal(incomplete.result.tests, '');
  assert.equal(incomplete.result.lateEvidence.length, 1);
  assert.equal(incomplete.delegatedReview.submission.manualReason, 'development-evidence-missing');
  assert.equal((await f.submit(id, head, await f.verify(head, integratedFiles))).status, 'review');
  await stillManual(f, id, 'development-members-pending');
});

test('an actual file change beyond the selected chain stays manual despite otherwise valid inputs', async () => {
  const f = await fixture('out-of-scope');
  const { id } = await f.create('声明仅修改模板', 'bug');
  await f.propose(id);
  await f.prepare(id);
  await f.start(id);
  const head = await f.commit('Also change the plan in a template-only unit', integratedFiles);
  assert.equal((await f.submit(id, head, await f.verify(head, integratedFiles))).status, 'review');
  await stillManual(f, id, 'development-evidence-outside-scope');
  assert.equal((await f.stored(id)).delegatedReview.codeEvidence, undefined);
});

test('member successes do not substitute for normal and exceptional evidence from the integrated submission', async () => {
  const f = await fixture('no-integrated-cases');
  const { id } = await f.create('同步模板与排程');
  const member = await f.create('检查排程成员');
  const { unit } = await f.propose(id, { memberIds: [id, member.id], chainIds: ['plans', 'templates'] });
  await f.decideUnit(unit);
  await f.prepare(id);
  await f.start(id);
  await f.start(member.id, 'plan-worker');
  const head = await f.commit('Implement integrated synthetic fixture', integratedFiles);
  const tests = await f.verify(head, integratedFiles);
  await f.submit(member.id, head, tests, 'plan-worker');
  await f.submit(id, head, tests, 'executor', { omitIntegrated: true });
  await stillManual(f, id, 'development-integration-unverified');
});

test('an independent boundary finding pauses the old authorization even if every changed file is in one directory', async () => {
  const f = await fixture('semantic-scope');
  const { id } = await f.create('声明只改模板的显示');
  const { unit } = await f.propose(id);
  await f.prepare(id);
  await f.start(id);
  const files = { [templateFile]: 'export const template = "compact";\nexport const rescheduleExistingPlans = true;\n' };
  const head = await f.commit('Record a synthetic scheduling flag within templates', files);
  const tests = await f.verify(head, files);
  const submitted = await f.submit(id, head, tests);
  const seen = await f.getClaim(id);
  const p = decisionPayload(id, seen);
  const observed = { ...p.code_observations, observedChainIds: ['templates', 'plans'] };
  await rejectReview(f.review('reviewer', 'decide', { ...p, code_observations: observed }), 'development-observed-boundary');
  await f.review('reviewer', 'decide', { ...p, decision: 'changes_requested', development_finding: 'scope_changed',
    comment: '代码仍在模板目录，但开始改变已有排程行为。' });
  await stillManual(f, id, 'development-observed-boundary');
  await f.action('executor', 'task.withdraw_submission', { id, expected_submission_version: submitted.result.submissionVersion });
  await f.submit(id, head, tests);
  await stillManual(f, id, 'development-observed-boundary');
  assert.equal((await f.decideUnit(unit, 'manual')).choice, 'manual');
});

test('an expanded functional boundary invalidates the old opening until the new scope is independently observed', async () => {
  const f = await fixture('expanded-boundary');
  const { id } = await f.create('起初只更新模板');
  await f.propose(id);
  const oldOpening = await f.prepare(id);
  await f.start(id);
  const { unit } = await f.review('coordinator', 'propose_development_unit', { id, unit: {
    expectedRevision: 1, baseline: f.baseline, impact: '模板现在也改变已排定计划。', risk: 'bounded',
    verificationPlan, memberIds: [id], chainIds: ['plans', 'templates'],
  } });
  assert.equal((await f.view(id)).task.delegatedReview.reason, 'development-owner-decision');
  assert.equal(unit.previousScope.version, 1);
  assert.deepEqual(unit.previousScope.chainIds, ['templates']);
  await f.decideUnit(unit);
  const head = await f.commit('Implement expanded synthetic scope', integratedFiles);
  const tests = await f.verify(head, integratedFiles);
  const prior = await f.submit(id, head, tests);
  await stillManual(f, id, 'start-unconfirmed');
  await f.action('executor', 'task.withdraw_submission', { id, expected_submission_version: prior.result.submissionVersion });
  await f.review('coordinator', 'propose_criteria', { id, expected_criteria_version: oldOpening.criteriaVersion, items: [] });
  const opening = await f.view(id);
  assert.notEqual(opening.developmentScope.expectedToken, oldOpening.developmentScope.expectedToken);
  await rejectReview(f.review('reviewer', 'confirm_criteria', {
    ...claimBinding(id, opening), development_unit_key: oldOpening.developmentScope.expectedToken,
  }), 'stale-development-unit');
  await f.review('reviewer', 'confirm_criteria', { ...claimBinding(id, opening), development_unit_key: opening.developmentScope.expectedToken });
  await f.submit(id, head, tests);
  await f.pass(id, await f.getClaim(id));
});

test('Owner can retain manual handling of an otherwise bounded cross-chain unit', async () => {
  const f = await fixture('owner-manual');
  const { id } = await f.create('按用户选择人工核对整功能');
  const { unit } = await f.propose(id, { chainIds: ['plans', 'templates'] });
  assert.equal((await f.decideUnit(unit, 'manual')).choice, 'manual');
  await rejectReview(f.criteria(id), 'development-manual');
  await rejectReview(f.start(id), 'claim-would-require-manual');
  assert.equal((await f.start(id, 'executor', 'ordinary')).status, 'in_progress');
  const head = await f.commit('Bounded change retained for manual review', integratedFiles);
  await f.submit(id, head, await f.verify(head, integratedFiles));
  await stillManual(f, id, 'development-manual');
});

test('manual handling accepts the whole current function once, without a fabricated member signature', async () => {
  const f = await fixture('whole-manual');
  const { id } = await f.create('人工验收模板与排程整功能');
  const member = await f.create('配套排程任务');
  const { unit } = await f.propose(id, { memberIds: [id, member.id], chainIds: ['plans', 'templates'] });
  await f.decideUnit(unit, 'manual');
  await f.start(id, 'executor', 'ordinary');
  await f.start(member.id, 'plan-worker', 'ordinary');
  await f.ownerAction('task.invite_collaborator', { task_id: member.id, session_id: f.agent('outsider').id, reason: '合成成员的待接受只读邀请' });
  const head = await f.commit('Implement a function retained for whole manual review', integratedFiles);
  const tests = await f.verify(head, integratedFiles);
  const submitted = await f.submit(id, head, tests);
  const taskInState = (body, taskId = id) => body.state.tasks.find((row) => row.id === taskId);
  const ownerPreview = async () => taskInState(await f.stateAs('owner')).delegatedReview.featureAcceptance;
  const early = await ownerPreview();
  assert.equal(early.pending, 1);
  const requestFor = (preview) => ({ id, expected_submission_version: submitted.result.submissionVersion,
    expected_development_group_key: preview.key });
  http(await f.request('/action', 'task.accept', requestFor(early)), 409);
  const child = await f.submit(member.id, head, tests, 'plan-worker');
  assert.equal(child.delegatedReview.memberOfFeature, true);
  assert.equal(child.delegatedReview.primaryTaskId, undefined);
  assert.equal(taskInState(await f.stateAs('owner'), member.id).delegatedReview.primaryTaskId, id);
  http(await f.request('/action', 'task.accept', { id: member.id, expected_submission_version: child.result.submissionVersion }), 409);
  assert.ok(!(await f.full()).inbox.items.some((item) => item.taskId === member.id && item.kind === 'review'));
  assert.equal((await f.board('outsider', member.id)).restricted, true);
  const aggregate = (await f.board('outsider', id)).task.delegatedReview.featureAcceptance;
  assert.deepEqual(aggregate, { scopeVersion: 1, memberCount: 1, pending: 0 });
  assert.deepEqual(taskInState(await f.stateAs('viewer')).delegatedReview.featureAcceptance, aggregate);
  assert.equal((await f.view(id)).task.delegatedReview.featureAcceptance.members, undefined);
  const later = await ownerPreview();
  assert.equal(later.pending, 0);
  assert.equal(later.memberCount, 1);
  assert.deepEqual(later.members, [{ id: member.id, version: child.result.submissionVersion, status: 'review', issue: '', excluded: false }]);
  assert.notEqual(early.key, later.key);
  http(await f.request('/action', 'task.accept', requestFor(early)), 409);
  http(await f.request('/action', 'task.accept', requestFor(later), peer('viewer')), 403);
  const result = await f.ownerAction('task.accept', requestFor(later));
  assert.equal(result.task.acceptanceReceipt.source, 'user');
  assert.deepEqual(result.task.acceptanceReceipt.development, { scopeVersion: 1, memberCount: 1 });
  const ownerReceipt = taskInState(await f.stateAs('owner')).acceptanceReceipt;
  assert.deepEqual(ownerReceipt.development.members, [{ id: member.id, submissionVersion: child.result.submissionVersion, excluded: false }]);
  assert.deepEqual((await f.board('outsider', id)).task.acceptanceReceipt.development, { scopeVersion: 1, memberCount: 1 });
  const covered = await f.stored(member.id);
  assert.equal(covered.status, 'done');
  assert.equal(covered.delegatedReview.developmentCoverage.source, 'user');
  assert.equal(covered.acceptanceReceipt, undefined);
  assert.equal(covered.result.delegatedReviewReceipt, undefined);
});

test('current file scope, claim and submission must still match when deciding', async () => {
  const f = await fixture('current-binding');
  const { id } = await f.create('替换模板的固定提交版本');
  await f.propose(id);
  await f.prepare(id);
  await f.start(id);
  const firstFiles = { [templateFile]: newTemplate };
  const firstHead = await f.commit('Set first template rendering', firstFiles);
  await f.submit(id, firstHead, await f.verify(firstHead, firstFiles));
  const first = await f.getClaim(id);
  const oldClaim = decisionPayload(id, first);
  await f.review('reviewer', 'release', claimBinding(id, first));
  const replacement = await f.getClaim(id);
  assert.ok(replacement.claimVersion > first.claimVersion);
  assert.notEqual(replacement.evidenceKey, first.evidenceKey);
  await rejectReview(f.review('reviewer', 'decide', oldClaim), 'stale-claim');

  const secondDecision = decisionPayload(id, replacement);
  const reviewerId = f.agent('reviewer').id;
  const reviewerScope = f.scopes.get(reviewerId);
  f.scopes.set(reviewerId, [local(path.join(f.repo, 'templates'))]);
  const beforeDenials = await f.state();
  await rejectReview(f.view(id), 'development-evidence-missing');
  await rejectReview(f.review('reviewer', 'decide', secondDecision), 'development-evidence-missing');
  assert.deepEqual(await f.state(), beforeDenials);
  f.scopes.set(reviewerId, reviewerScope);

  await f.action('executor', 'task.withdraw_submission', { id, expected_submission_version: replacement.submissionVersion });
  const nextFiles = { [templateFile]: 'export const template = "expanded";\n' };
  const nextHead = await f.commit('Set revised template rendering', nextFiles);
  await f.submit(id, nextHead, await f.verify(nextHead, nextFiles));
  const next = await f.getClaim(id);
  assert.ok(next.submissionVersion > replacement.submissionVersion);
  assert.notEqual(next.evidenceKey, replacement.evidenceKey);
  assert.equal(next.evidence.code.head, nextHead);
  await rejectReview(f.review('reviewer', 'decide', secondDecision), 'stale-review');
  await f.pass(id, next);
});
