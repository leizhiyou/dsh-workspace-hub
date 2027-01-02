import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  admitDelegatedTask, delegatedAdmissionReason, delegatedOwnerContext, DEVELOPMENT_POLICY_ID,
  developmentPolicyOf, reconcileDelegatedAdmissions, setWorkspaceDevelopmentPolicy,
} from '../host/delegated-policy.js';
import { decideDevelopmentUnit, developmentDecisionToken, developmentEvidenceReason, developmentReadiness, proposeDevelopmentUnit } from '../host/delegated-development.js';
import { workspaceReviewChoices, workspaceReviewDefaults, workspaceReviewPolicyView, workspaceReviewProjects } from '../host/review-workspace-policy.js';

const base = 'a'.repeat(40);
const key = 'b'.repeat(64);
const root = path.resolve('synthetic-project');
const anchor = { workspaceId: 'scope-fixture', environmentId: 'local-test-env', workspaceRoot: path.dirname(root), workspaceIdentity: 'workspace',
  repositoryRoot: root, repositoryIdentity: 'repository', gitIdentity: 'git-metadata' };
const operations = (chainId, name) => [{ chainId, names: [name] }];
const chain = (id, name, operation, digest) => ({ id: digest.repeat(64), confirmationToken: key, repository: 'synthetic-project',
  project: '合成模板', business: name, chain: { id, title: name, paths: [id] }, operations: [operation], taskTypes: ['feature', 'bug'],
  manualExceptions: ['改变权限走人工'], manualPaths: [`${id}/permissions`], anchor });
const templates = chain('templates', '模板条目', '可逆编辑模板', '1');
const planning = chain('plans', '巡检计划', '同步排程', '2');

function fixture() {
  const ws = { id: anchor.workspaceId };
  let logs = 0;
  const service = { log() { logs++; } };
  const req = { id: 'R-1', title: '合成需求', description: '模板', acceptance: '内容可核', moduleId: null,
    sourceSessionId: 'origin', coordinatorSessionId: 'coordinator', status: 'active' };
  const state = { workspaceId: ws.id, requirements: [req], tasks: [], delegatedReviewPolicies: [] };
  const owner = delegatedOwnerContext({ principal: { kind: 'owner' } });
  const payload = (chosen, version = 0) => ({ confirm: true, enabled: true, expected_version: version,
    selected_scopes: chosen.map((row) => ({ id: row.id, token: row.confirmationToken })), hard_rules: workspaceReviewDefaults() });
  const save = (input, verified = [templates, planning]) => setWorkspaceDevelopmentPolicy(service,
    { ws, state, payload: input, delegatedOwner: owner }, verified);
  const add = (id, options = {}) => {
    const task = { id, title: '改进模板', description: '核对模板行为', acceptance: '范围外不变', type: 'feature', status: 'unclaimed',
      requirementId: req.id, sourceSessionId: 'creator', autoDispatch: true, ...options };
    admitDelegatedTask({ state, payload: {}, delegatedOwner: owner }, task);
    state.tasks.push(task);
    return task;
  };
  const propose = (primary, changes = {}) => {
    const policy = developmentPolicyOf(state);
    const [project] = workspaceReviewProjects(policy);
    const outcome = proposeDevelopmentUnit(state, policy, { primaryTaskId: primary.id, expectedRevision: 0,
      baseline: base, projectId: project.id, risk: 'bounded', impact: '仅约定范围', memberIds: [primary.id],
      chainIds: ['templates'], operations: operations('templates', '可逆编辑模板'),
      verificationPlan: { unchanged: '权限不变', success: '验证正常编辑', failure: '验证边界输入' }, ...changes });
    if (outcome.changed) state.delegatedReviewPolicies.push(outcome.record);
    return outcome.record;
  };
  return { state, service, ws, req, payload, save, add, propose, logs: () => logs };
}

test('editable defaults and business preview expose no private access paths', () => {
  const [first, second] = workspaceReviewDefaults();
  assert.equal(first.evidence, 'summary');
  assert.equal(second.evidence, 'tests');
  first.expect = 'locally edited';
  assert.notEqual(workspaceReviewDefaults()[0].expect, first.expect);
  const [preview] = workspaceReviewChoices([templates]);
  assert.deepEqual(preview.operations, ['可逆编辑模板']);
  assert.deepEqual(preview.manualExceptions, ['改变权限走人工']);
  assert.deepEqual([preview.location, preview.chainId, preview.coverage, preview.manualPaths],
    ['synthetic-project', 'templates', ['templates'], ['templates/permissions']]);
  assert.equal(preview.anchor, undefined);
  assert.equal(preview.repository, undefined);
  assert.ok(!JSON.stringify(preview).includes(root));
});

test('the Owner must freshly confirm the exact declared scope; reads and repeated confirmation do not rotate it', () => {
  const f = fixture();
  assert.throws(() => setWorkspaceDevelopmentPolicy(f.service, { state: f.state, ws: f.ws, payload: f.payload([templates]) }, [templates]),
    { code: 'delegated-review/owner-required' });
  assert.throws(() => f.save(f.payload([templates]), [{ ...templates, confirmationToken: 'c'.repeat(64) }]), { code: 'delegated-review/stale-workspace-scope' });
  assert.throws(() => f.save({ ...f.payload([templates]), selected_scopes: [null] }), { code: 'delegated-review/stale-workspace-scope' });
  assert.throws(() => f.save(f.payload([])), { code: 'delegated-review/stale-workspace-scope' });
  assert.equal(developmentPolicyOf(f.state), null);
  assert.equal(f.save(f.payload([templates])).policy.enabled, true);
  const fixed = developmentPolicyOf(f.state);
  assert.equal(f.save(f.payload([templates], 1)).unchanged, true);
  assert.equal(developmentPolicyOf(f.state).generation, fixed.generation);
  assert.equal(f.logs(), 1);
  assert.deepEqual(workspaceReviewProjects(fixed)[0].chains[0].operations, ['可逆编辑模板']);
});

test('editing hard rules cannot silently adopt a discovered change to the approved scope', () => {
  const f = fixture();
  f.save(f.payload([templates]));
  const changed = { ...templates, confirmationToken: 'c'.repeat(64),
    chain: { ...templates.chain, paths: ['templates', 'templates-extra'] } };
  const input = f.payload([changed], 1);
  input.hard_rules[0].expect = '改动说明必须可核对';
  assert.deepEqual(workspaceReviewPolicyView(developmentPolicyOf(f.state)).approvedScopes,
    workspaceReviewChoices([templates]));
  assert.throws(() => f.save(input, [changed]), { code: 'delegated-review/development-scope-reconfirmation-required', status: 409 });
  input.selected_scopes[0].previous_token = 'd'.repeat(64);
  assert.throws(() => f.save(input, [changed]), { code: 'delegated-review/development-scope-reconfirmation-required' });
  assert.equal(developmentPolicyOf(f.state).version, 1);
  assert.equal(f.logs(), 1);
  input.selected_scopes[0].previous_token = templates.confirmationToken;
  const { policy } = f.save(input, [changed]);
  assert.equal(policy.version, 2);
  assert.deepEqual(policy.approvedScopes, workspaceReviewChoices([changed]));
  assert.deepEqual(workspaceReviewPolicyView(developmentPolicyOf(f.state)), policy);
});

test('only a newly registered unit in a confirmed project and operations may be reviewed', () => {
  const f = fixture();
  const old = f.add('T-1');
  f.save(f.payload([templates]));
  const fresh = f.add('T-2');
  assert.equal(old.delegatedReview, undefined);
  assert.equal(fresh.autoDispatch, true);
  const policy = developmentPolicyOf(f.state);
  assert.throws(() => f.propose(old), { code: 'delegated-review/invalid-development-unit' });
  assert.throws(() => f.propose(fresh, { projectId: 'c'.repeat(64) }), { code: 'delegated-review/development-project-unverified' });
  assert.throws(() => f.propose(fresh, { operations: operations('templates', '调整用户权限') }),
    { code: 'delegated-review/development-operations-unverified' });
  const unit = f.propose(fresh);
  assert.equal(developmentReadiness(f.state, policy, fresh).reason, null);
  const stamp = { ...anchor, base, head: 'b'.repeat(40), fingerprint: key };
  const reason = (...paths) => developmentEvidenceReason(f.state, policy, fresh,
    { stamp, files: paths.map((path) => ({ path, change: 'modified' })) });
  assert.equal(reason('templates/editor.js'), null);
  assert.equal(reason('plans/queue.js'), 'development-evidence-outside-scope');
  assert.equal(reason('templates/permissions/check.js'), 'development-manual');
  assert.deepEqual(unit.operations, operations('templates', '可逆编辑模板'));
});

test('cross-chain preauthorization is not a one-click substitute for unit confirmation', () => {
  const f = fixture();
  f.save(f.payload([templates, planning]));
  const task = f.add('T-1');
  const unit = f.propose(task, { chainIds: ['templates', 'plans'], operations: [
    ...operations('templates', '可逆编辑模板'), ...operations('plans', '同步排程'),
  ] });
  const policy = developmentPolicyOf(f.state);
  assert.equal(developmentReadiness(f.state, policy, task).reason, 'development-owner-decision');
  const decided = decideDevelopmentUnit(f.state, policy, { primaryTaskId: task.id, expectedToken: developmentDecisionToken(unit), confirm: true,
    choice: 'delegate' }, 'owner', new Date(0).toISOString());
  f.state.delegatedReviewPolicies = f.state.delegatedReviewPolicies.map((row) => row.id === unit.id ? decided.record : row);
  assert.equal(developmentReadiness(f.state, policy, task).reason, null);
});

test('standalone grouping needs a common real creator and a changed requirement never resumes a prior task automatically', () => {
  const f = fixture();
  f.save(f.payload([templates]));
  const task = f.add('T-1');
  const solo = f.add('T-2', { requirementId: null });
  const other = f.add('T-3', { requirementId: null, sourceSessionId: 'different-origin' });
  assert.throws(() => f.propose(solo, { memberIds: [solo.id, other.id] }), { code: 'delegated-review/invalid-development-unit' });
  assert.ok(f.propose(solo));
  assert.equal(delegatedAdmissionReason(f.state, task), null);
  f.req.title = '未确认的新范围';
  assert.equal(reconcileDelegatedAdmissions(f.state, 'requirement.update', { id: f.req.id }), true);
  f.req.title = '合成需求';
  assert.equal(delegatedAdmissionReason(f.state, task), 'not-in-scope');
  f.save({ expected_version: 1, confirm: true, enabled: false });
  assert.equal(f.state.delegatedReviewPolicies.find(({ id }) => id === DEVELOPMENT_POLICY_ID).enabled, false);
  assert.equal(delegatedAdmissionReason(f.state, solo), 'policy-inactive');
});
