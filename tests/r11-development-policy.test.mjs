import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  decideDevelopmentUnit, developmentDecisionToken, developmentEvidenceReason, developmentReadiness, developmentUnitFor,
  developmentUnitView, isDevelopmentReviewType, normalizeDevelopmentScopes, proposeDevelopmentUnit,
} from '../host/delegated-development.js';
import {
  delegatedOwnerContext, delegatedPolicyOf, delegatedRequirementScopes, developmentPolicyOf, setDelegatedPolicy, setDevelopmentPolicy,
} from '../host/delegated-policy.js';
import * as store from '../host/store.js';

const base = 'a'.repeat(40);
const repoRoot = resolve('synthetic-r11-workspace');
const stamp = { workspaceId: 'synthetic', base, head: 'b'.repeat(40), fingerprint: 'c'.repeat(64),
  workspaceRoot: repoRoot, repositoryRoot: resolve(repoRoot, 'repository') };
const approved = [{ requirementId: 'R-1', repository: 'repository', chains: [
  { id: 'templates', title: '模板', paths: ['app/templates', 'tests/templates'] },
  { id: 'plans', title: '排定计划', paths: ['app/plans'] },
], manualPaths: ['app/templates/access'] }];

function fixture() {
  const req = { id: 'R-1', title: '整理巡检模板', description: '新增、编辑、停用模板条目', acceptance: '仅变更批准范围', status: 'active' };
  const requirementFingerprint = createHash('sha256')
    .update(JSON.stringify([req.id, req.title, req.description, req.acceptance, null])).digest('hex');
  const policy = { enabled: true, version: 1, generation: 'generation-one', types: ['feature', 'bug'],
    scopes: [{ id: req.id, fingerprint: requirementFingerprint }], developmentScopes: normalizeDevelopmentScopes(approved, [req.id]) };
  const task = (id) => ({ id, type: 'feature', requirementId: 'R-1', status: 'unclaimed',
    delegatedReview: { lane: 'development', admissionVersion: 1, generation: policy.generation, scope: `scope-${id}` } });
  const state = { workspaceId: 'synthetic', requirements: [req], tasks: [task('T-1'), task('T-2'), task('T-3')], delegatedReviewPolicies: [] };
  const input = { primaryTaskId: 'T-1', memberIds: ['T-1'], expectedRevision: 0, baseline: base, impact: '仅模板及附属条目',
    risk: 'bounded', chainIds: ['templates'], verificationPlan: { unchanged: '不改变访问权限',
      success: '添加模板后可读取附属条目', failure: '缺少必填项时不保存模板' } };
  const install = (unit) => state.delegatedReviewPolicies = [unit, ...state.delegatedReviewPolicies.filter(({ id }) => id !== unit.id)];
  const define = (changes = {}) => {
    const outcome = proposeDevelopmentUnit(state, policy, { ...input, ...changes });
    install(outcome.record);
    return outcome;
  };
  const decide = (unit, choice) => {
    const result = decideDevelopmentUnit(state, policy, { primaryTaskId: unit.primaryTaskId, confirm: true,
      expectedToken: developmentDecisionToken(unit), choice }, 'owner', '2027-01-02T00:00:00Z');
    install(result.record);
    return result;
  };
  return { state, policy, req, input, define, decide, primary: state.tasks[0] };
}

const evidence = (...paths) => ({ stamp, files: paths.map((path) => ({ path, change: 'modified' })) });

test('development is explicitly scoped, and canonical chain paths cannot overlap or alias', () => {
  assert.equal(isDevelopmentReviewType('docs'), false);
  assert.equal(isDevelopmentReviewType('bug'), true);
  assert.deepEqual(normalizeDevelopmentScopes(undefined, ['R-1']), []);
  for (const input of [null, [null], approved]) {
    assert.throws(() => normalizeDevelopmentScopes(input, []), { code: 'delegated-review/invalid-development-scope' });
  }
  for (const suffix of ['APP/TemplaTes/lines', 'app/templates', '../other', 'app/.git/private', 'app/CON.txt', 'app\\templates']) {
    const chains = [approved[0].chains[0], { id: 'other', title: '其他', paths: [suffix] }];
    assert.throws(() => normalizeDevelopmentScopes([{ ...approved[0], chains }], ['R-1']),
      { code: 'delegated-review/invalid-development-scope' });
  }
});

test('a bounded one-chain unit is authorized without a task-by-task Owner decision, including several paths', () => {
  const f = fixture();
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-unit-missing');
  const { record } = f.define();
  assert.equal(record.decision, null);
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, null);
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary,
    evidence('app/templates/index.js', 'app/templates/entries.js', 'tests/templates/entries.test.js')), null);
  const same = f.define({ expectedRevision: 1 });
  assert.equal(same.changed, false);
  assert.equal(same.record, record);
});

test('cross-chain approval is tied to the whole unit and cannot supply an independent member receipt', () => {
  const f = fixture();
  const { record } = f.define({ memberIds: ['T-2', 'T-1'], chainIds: ['templates', 'plans'] });
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-owner-decision');
  const approvedUnit = f.decide(record, 'delegate').record;
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, evidence('app/templates/index.js', 'app/plans/sync.js')), null);
  assert.equal(developmentReadiness(f.state, f.policy, f.state.tasks[1]).reason, 'development-member-only');
  assert.equal(f.define({ expectedRevision: 1, memberIds: ['T-1', 'T-2'], chainIds: ['plans', 'templates'] }).record, approvedUnit);
  assert.throws(() => f.define({ expectedRevision: 1, memberIds: ['T-1'] }), { code: 'delegated-review/invalid-development-unit' });
  assert.throws(() => f.define({ primaryTaskId: 'T-2', memberIds: ['T-2'] }), { code: 'delegated-review/invalid-development-unit' });
});

test('Owner manual choice persists on a same-scope submission and new impact invalidates old choice', () => {
  const f = fixture();
  const { record } = f.define({ chainIds: ['templates', 'plans'] });
  const denied = f.decide(record, 'manual').record;
  f.primary.result = { submissionVersion: 1 };
  f.primary.status = 'review';
  assert.equal(f.define({ expectedRevision: 1, chainIds: ['plans', 'templates'] }).record, denied);
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-manual');
  const changed = f.define({ expectedRevision: 1, chainIds: ['plans', 'templates'], impact: '另需同步已排定计划' }).record;
  assert.equal(changed.revision, 2);
  assert.equal(changed.decision.choice, 'manual');
  assert.equal(changed.decision.retained, true);
  assert.equal(changed.previousScope.impact, record.impact);
  assert.throws(() => f.decide(denied, 'delegate'), { code: 'delegated-review/stale-development-unit' });
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-manual');
});

test('a later impact revision cannot be rolled back to revive an earlier approval', () => {
  const f = fixture();
  const { record } = f.define({ chainIds: ['plans', 'templates'] });
  const old = f.decide(record, 'delegate').record;
  f.define({ expectedRevision: 1, chainIds: ['plans', 'templates'], impact: '更大的同步范围' });
  const reverted = f.define({ expectedRevision: 2, chainIds: ['templates', 'plans'] }).record;
  assert.equal(reverted.revision, 3);
  assert.equal(reverted.decision, null);
  assert.equal(old.scope, reverted.scope);
  assert.notEqual(developmentDecisionToken(old), developmentDecisionToken(reverted));
});

test('out-of-scope diff, forced manual path, malformed or incomplete evidence all stop the review', () => {
  const f = fixture();
  f.define();
  for (const name of ['app/plans/sync.js', 'app/templates-old/old.js', 'APP/templates/index.js', 'app/templates/../other.js']) {
    assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, evidence(name)), 'development-evidence-outside-scope');
  }
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, evidence('app/templates/Access/check.js')), 'development-manual');
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, { ...evidence('app/templates/index.js'),
    stamp: { ...stamp, repositoryRoot: resolve(repoRoot, 'other') } }), 'development-evidence-outside-scope');
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, evidence()), 'development-evidence-missing');
  assert.equal(developmentEvidenceReason(f.state, f.policy, f.primary, evidence('app/templates/a.js', 'app/templates/A.js')),
    'development-evidence-missing');
});

test('neither an Owner action nor grouping a member can bypass hard manual and lifecycle bounds', () => {
  const f = fixture();
  const { record } = f.define({ risk: 'manual' });
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-manual');
  assert.throws(() => f.decide(record, 'delegate'), { code: 'delegated-review/invalid-development-choice' });
  f.state.tasks[1].startedAt = 'earlier';
  assert.throws(() => f.define({ expectedRevision: 1, memberIds: ['T-1', 'T-2'] }), { code: 'delegated-review/invalid-development-unit' });
  delete f.state.tasks[2].delegatedReview;
  assert.throws(() => f.define({ expectedRevision: 1, memberIds: ['T-1', 'T-3'] }), { code: 'delegated-review/invalid-development-unit' });
});

test('stale policy, edited requirement or missing member invalidates eligibility', () => {
  const f = fixture();
  const { record } = f.define({ memberIds: ['T-1', 'T-2'] });
  assert.equal(developmentUnitFor(f.state, 'T-2'), record);
  assert.equal(developmentReadiness(f.state, { ...f.policy, generation: 'rotated' }, f.primary).reason, 'development-scope-invalid');
  f.req.acceptance = '扩大授权范围';
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-scope-invalid');
  f.req.acceptance = '仅变更批准范围';
  f.state.tasks.splice(1, 1);
  assert.equal(developmentReadiness(f.state, f.policy, f.primary).reason, 'development-scope-invalid');
  assert.deepEqual(Object.keys(developmentUnitView(record)), ['primaryTaskId', 'version', 'expectedToken', 'memberIds',
    'chainIds', 'impact', 'risk', 'verificationPlan', 'baseline', 'choice', 'requiresOwnerDecision']);
});

function ownerPolicyInput(state, type, version = 0) {
  const { id, token } = delegatedRequirementScopes(state)[0];
  return { enabled: true, expected_version: version, confirm: true, requirement_ids: [id], expected_scopes: [{ id, token }],
    types: [type], reviewer_session_ids: [], hard_rules: [{ expect: '当前稿有可核对证据', evidence: 'tests' }],
    ...(type === 'feature' ? { development_scopes: approved } : {}) };
}

test('development requires a separate explicit, current Owner confirmation and leaves the documentary rule unchanged', () => {
  const f = fixture();
  const service = { log() {} };
  const delegatedOwner = delegatedOwnerContext({ principal: { kind: 'owner' } });
  const c = { state: f.state, ws: { id: f.state.workspaceId }, delegatedOwner };
  assert.equal(developmentPolicyOf(f.state), null);
  assert.throws(() => setDevelopmentPolicy(service, { state: f.state, payload: ownerPolicyInput(f.state, 'feature') }),
    { code: 'delegated-review/owner-required' });
  assert.throws(() => setDevelopmentPolicy(service, { ...c, agent: { id: 'worker' }, payload: ownerPolicyInput(f.state, 'feature') }),
    { code: 'delegated-review/owner-required' });
  setDelegatedPolicy(service, { ...c, payload: ownerPolicyInput(f.state, 'docs') });
  const documentary = structuredClone(delegatedPolicyOf(f.state));
  const input = ownerPolicyInput(f.state, 'feature');
  assert.throws(() => setDevelopmentPolicy(service, { ...c, payload: { ...input, development_scopes: [] } }),
    { code: 'delegated-review/development-scope-required' });
  const first = setDevelopmentPolicy(service, { ...c, payload: input });
  assert.equal(first.policy.enabled, true);
  assert.equal(first.policy.version, 1);
  assert.deepEqual(delegatedPolicyOf(f.state), documentary);
  assert.throws(() => setDevelopmentPolicy(service, { ...c, payload: input }), { code: 'delegated-review/stale-policy' });
  assert.equal(setDevelopmentPolicy(service, { ...c, payload: ownerPolicyInput(f.state, 'feature', 1) }).unchanged, true);
  const development = structuredClone(developmentPolicyOf(f.state));
  setDelegatedPolicy(service, { ...c, payload: { enabled: false, expected_version: 1, confirm: true } });
  assert.deepEqual(developmentPolicyOf(f.state), development);
});

test('SQLite rejects a stale unit or workspace revision and leaving management retires both authorizations', async () => {
  const keys = ['DSH_HOME'];
  const prior = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const disposable = await mkdtemp(join(tmpdir(), 'dsh-r11-policy-check-'));
  try {
    process.env.DSH_HOME = disposable;
    const f = fixture();
    await store.saveState({ ...store.emptyState(f.state.workspaceId), requirements: [f.req] });
    const { workspaceId } = f.state;
    store.setWorkspaceModes({ [workspaceId]: 'manual' });
    const current = await store.loadState(workspaceId);
    const context = { state: current, ws: { id: workspaceId }, delegatedOwner: delegatedOwnerContext({ principal: { kind: 'owner' } }) };
    const service = { log() {} };
    setDelegatedPolicy(service, { ...context, payload: ownerPolicyInput(current, 'docs') });
    setDevelopmentPolicy(service, { ...context, payload: ownerPolicyInput(current, 'feature') });
    await store.saveState(current, null, true);
    const old = await store.loadState(workspaceId);
    const edited = await store.loadState(workspaceId);
    edited.delegatedReviewPolicies.push({ id: 'delegated-development:T-1', kind: 'development-unit', revision: 1 });
    await store.saveState(edited, null, true);
    await assert.rejects(store.saveState(old, null, true), { code: 'delegated-review/stale-policy' });
    const staleWorkspace = await store.loadState(workspaceId);
    const editOtherData = await store.loadState(workspaceId);
    await store.saveState(editOtherData);
    await assert.rejects(store.saveState(staleWorkspace, null, true), { code: 'delegated-review/stale-workspace' });
    const staleGrant = await store.loadState(workspaceId);
    const oldGeneration = developmentPolicyOf(staleGrant).generation;
    store.setWorkspaceModes({ [workspaceId]: 'off' });
    store.setWorkspaceModes({ [workspaceId]: 'manual' });
    await assert.rejects(store.saveState(staleGrant, null, true), { code: 'delegated-review/stale-policy' });
    const renewedWorkspace = await store.loadState(workspaceId);
    assert.equal(delegatedPolicyOf(renewedWorkspace).enabled, false);
    assert.equal(developmentPolicyOf(renewedWorkspace).enabled, false);
    assert.notEqual(developmentPolicyOf(renewedWorkspace).generation, oldGeneration);
    assert.ok(renewedWorkspace.delegatedReviewPolicies.some(({ kind }) => kind === 'development-unit'));
  } finally {
    store.closeDatabase();
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
    await rm(disposable, { recursive: true, force: true });
  }
});
