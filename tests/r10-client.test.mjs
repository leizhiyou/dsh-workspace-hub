import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const workspaceId = 'test-workspace';
const route = '/workspace-hub-6b1e/delegated-review';
const at = '2027-01-01T00:00:00.000Z';
const requirement = { id: 'R-sample', title: '核验调研交付', status: 'active' };
const scopeOf = (req, token = 'a'.repeat(64)) => ({ id: req.id, token,
  scope: JSON.stringify([req.title, req.description, req.acceptance, req.moduleId, req.status]) });
const review = {
  id: 'T-sample', title: '核验调研文档', type: 'docs', status: 'review', requirementId: requirement.id,
  result: { submissionVersion: 3, summary: '本稿结果摘要', submittedAt: at }, acceptanceSteps: [],
};
const receipt = {
  source: 'delegated', submissionVersion: 3, policyVersion: 7, criteriaVersion: 2,
  reviewerSessionId: 'session-reviewer', reviewerLabel: '独立核对人', at, checks: [],
};
const disabledPolicy = { version: 0, enabled: false, requirementIds: [], types: [], reviewerSessionIds: [], hardRules: [] };
const enabledPolicy = {
  version: 7, enabled: true, requirementIds: [requirement.id], types: ['docs', 'research'], reviewerSessionIds: [],
  hardRules: [{ id: 'H1', expect: '摘要明确列出样本范围', evidence: 'summary', required: true }],
};
const opted = (state, fields = {}) => ({ ...review,
  delegatedReview: { state, admissionVersion: 7, submissionVersion: 3, ...fields },
});
const plain = (value) => JSON.parse(JSON.stringify(value));

// Like R09, invoke component functions and their returned callbacks. The
// element records are not DOM nodes; no browser or live Hub is used.
function client(reply = () => { throw new Error('unexpected request'); }) {
  let factory, hooks, cursor, effects;
  const mounts = new Map();
  const requests = [];
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const slots = hooks;
      const key = cursor++;
      if (!(key in slots)) slots[key] = typeof initial === 'function' ? initial() : initial;
      return [slots[key], (value) => { slots[key] = typeof value === 'function' ? value(slots[key]) : value; }];
    },
    useRef(initial) {
      const key = cursor++;
      if (!(key in hooks)) hooks[key] = { current: initial };
      return hooks[key];
    },
    useEffect(effect, deps) {
      const slots = hooks;
      const key = cursor++;
      const previous = slots[key];
      if (previous?.deps && deps && previous.deps.length === deps.length && deps.every((dep, i) => Object.is(dep, previous.deps[i]))) return;
      effects.push(() => {
        previous?.cleanup?.();
        slots[key] = { deps, cleanup: effect() };
      });
    },
  };
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(def) { factory = def.factory; } } },
    AbortController, Blob, TextDecoder,
    fetch: async (url, options) => {
      const request = { url, method: options?.method, headers: options?.headers, body: options?.body ? JSON.parse(options.body) : null };
      requests.push(request);
      return reply(request);
    },
  });
  const { __test: api } = factory((name) => { assert.equal(name, 'react'); return React; });
  return { api, requests, render(Component, props) {
    if (!mounts.has(Component)) mounts.set(Component, []);
    hooks = mounts.get(Component);
    cursor = 0;
    effects = [];
    const tree = Component(props);
    effects.forEach((effect) => effect());
    return tree;
  } };
}

const expanded = new Set(['AcceptanceReceipt', 'AcceptanceStepsNote', 'Chip', 'DelegatedPolicyConfirmation', 'DelegatedReviewDetails', 'DelegatedReviewReceipt',
  'EvidenceLines', 'Field', 'ReadableLines', 'ResultDeliveryDisclosure', 'ResultFields', 'StatusText', 'TaskStatusText']);
function text(node) {
  if (node == null || node === false) return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join(' ');
  if (expanded.has(node.type?.name)) return text(node.type({ ...node.props, children: node.children }));
  return text(node.children);
}
function find(node, predicate) {
  if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
  if (node && typeof node === 'object') return predicate(node) ? node : find(node.children, predicate) || find(node.props?.footer, predicate);
  return undefined;
}
const button = (tree, label) => find(tree, (node) => node.type === 'button' && label.test(text(node).trim()));
function click(tree, label) {
  const control = button(tree, label);
  assert.ok(control, `missing button: ${label}`);
  assert.notEqual(control.props.disabled, true, `disabled button: ${label}`);
  return control.props.onClick();
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const actionBodies = (requests, action) => requests.filter(({ body }) => body?.action === action).map(({ body }) => body);
const ok = (value) => Response.json({ ok: true, ...value });
const error = (status, message) => Response.json({ ok: false, error: message }, { status });

test('presentation distinguishes ordinary, unknown and independent review states', () => {
  const { api } = client();
  assert.equal(api.delegatedReviewPresentation(review), null);
  assert.equal(api.delegatedReviewPresentation(opted('future-state')), null);
  assert.match(text(api.TaskStatusText({ task: review })), /待验收/);
  assert.match(text(api.TaskStatusText({ task: opted('future-state') })), /待验收/);
  for (const [state, label] of [
    ['queued', /待独立评审/], ['claimed', /独立评审已接单/],
    ['manual', /待人工验收/], ['changes_requested', /评审需修改/], ['insufficient_evidence', /评审证据不足/],
  ]) {
    const task = opted(state, { reasonLabel: '公开的状态提示', outcomeComment: '评审留档意见' });
    assert.equal(api.delegatedReviewPresentation(task).state, state);
    assert.match(text(api.TaskStatusText({ task })), label);
    assert.match(text(api.DelegatedReviewDetails({ task })), /公开的状态提示.*评审留档意见/);
  }
  const eligible = { ...opted('eligible'), status: 'unclaimed' };
  assert.match(text(api.TaskStatusText({ task: eligible })), /可委托评审/);
});

test('user and independent receipts are not interchangeable or inferred from completion', () => {
  const { api } = client();
  const done = { ...opted('passed'), status: 'done', completedAt: at, result: { ...review.result, delegatedReviewReceipt: receipt } };
  const current = (task) => text(api.TaskDeliverySection({ task, workspaceId }));
  assert.equal(api.currentDelegatedReviewReceiptOf(done), receipt);
  assert.equal(api.currentAcceptanceReceiptOf(done), null);
  assert.match(current(done), /已完成 · 评审验收通过.*独立评审回执.*独立核对人.*第 3 稿.*规则.*第 7 版.*准则.*第 2 版/);
  assert.doesNotMatch(current(done), /用户验收回执：/);
  const afterRuleRevoked = { ...done, archivedAt: at, delegatedReview: undefined };
  assert.equal(api.currentDelegatedReviewReceiptOf(afterRuleRevoked), receipt);
  assert.match(current(afterRuleRevoked), /独立评审回执.*独立核对人/);
  assert.equal(api.currentDelegatedReviewReceiptOf({ ...done, status: 'review' }), null);
  assert.equal(api.currentDelegatedReviewReceiptOf({ ...done, result: review.result }), null);
  assert.doesNotMatch(current({ ...done, result: review.result }), /评审验收通过/);
  for (const invalid of [{ ...receipt, source: 'user' }, { ...receipt, submissionVersion: 2 }, { ...receipt, submissionVersion: '3' }]) {
    const mismatched = { ...done, result: { ...done.result, delegatedReviewReceipt: invalid } };
    assert.equal(api.currentDelegatedReviewReceiptOf(mismatched), null);
    assert.doesNotMatch(current(mismatched), /独立评审回执|评审验收通过/);
  }
  assert.equal(api.delegatedReceiptOfSubmission({ submissionVersion: 0, delegatedReviewReceipt: { ...receipt, submissionVersion: 0 } }), null);
  const user = { ...opted('manual'), status: 'done', acceptanceReceipt: { source: 'user', submissionVersion: 3, actorLabel: '用户签收人', at } };
  assert.equal(api.currentDelegatedReviewReceiptOf(user), null);
  for (const reason of ['closed', 'owner-manual']) {
    const accepted = { ...user, delegatedReview: { ...user.delegatedReview, reason, reasonLabel: '原先转人工' } };
    assert.match(text(api.TaskStatusText({ task: accepted })), /已完成/);
    assert.match(current(accepted), /已完成.*用户验收回执：.*用户签收人/);
    assert.doesNotMatch(current(accepted), /待人工验收|独立评审回执/);
  }
});

test('old independent and user receipts are displayed with their own drafts, not with the current result', () => {
  const { api } = client();
  const oldReceipt = { ...receipt, submissionVersion: 2, reviewerLabel: '第 2 稿独立核验' };
  const history = { submissionVersion: 2, summary: '曾经提交的调研', delegatedReviewReceipt: oldReceipt };
  const task = { ...review, evidenceHistory: [{ submissionVersion: 1 }, history],
    acceptanceReceiptHistory: [{ source: 'user', submissionVersion: 1, actorLabel: '第 1 稿用户签收', at }] };
  assert.equal(api.delegatedReceiptOfSubmission(history), oldReceipt);
  assert.equal(api.delegatedReceiptOfSubmission({ ...history, submissionVersion: 3 }), null);
  assert.doesNotMatch(text(api.TaskDeliverySection({ task, workspaceId })), /第 2 稿独立核验|第 1 稿用户签收/);
  const old = api.SubmissionHistorySection({ task, workspaceId });
  const article = (version) => find(old, (node) => node.type === 'article' && node.props.key === version);
  assert.match(text(article(2)), /第 2 稿.*独立评审回执.*第 2 稿独立核验/);
  assert.doesNotMatch(text(article(2)), /用户验收回执/);
  assert.match(text(article(1)), /第 1 稿.*用户验收回执.*第 1 稿用户签收/);
  assert.doesNotMatch(text(article(1)), /独立评审回执/);
});

test('a genuine unversioned user signature stays visible in history without being assigned to a draft', () => {
  const { api } = client();
  const legacyReceipt = { source: 'user', actorLabel: '旧用户签收', submissionVersion: null, at };
  const reopened = { ...review, status: 'in_progress', acceptanceReceipt: legacyReceipt,
    result: { summary: '旧提交正文' } };
  const history = api.SubmissionHistorySection({ task: reopened, workspaceId });
  assert.match(text(history), /历史用户签收 · 原稿次未记录.*无法确认它对应下方哪一稿.*旧用户签收/);
  assert.doesNotMatch(text(find(history, (node) => node.type === 'article')), /旧用户签收/);
  const submittedAgain = { ...review, evidenceHistory: [{ submissionVersion: 1 }], acceptanceReceipt: legacyReceipt };
  assert.equal(api.userReceiptOfSubmission(submittedAgain, submittedAgain.evidenceHistory[0]), null);
  assert.match(text(api.SubmissionHistorySection({ task: submittedAgain, workspaceId })), /历史用户签收.*旧用户签收/);
  assert.equal(api.historicalUserReceiptsWithoutVersion({ ...reopened, status: 'done' }).length, 0);
});

test('policy payload carries the exact version and copies scope, criteria and the valid empty reviewer pool', () => {
  const { api } = client();
  const draft = structuredClone(enabledPolicy);
  const scope = scopeOf(requirement);
  const payload = api.delegatedPolicyPayload(draft, [scope]);
  draft.requirementIds.push('R-later');
  draft.hardRules[0].expect = '变更后的标准';
  assert.deepEqual(plain(payload), {
    expected_version: 7, confirm: true, enabled: true, requirement_ids: [requirement.id], types: ['docs', 'research'],
    expected_scopes: [{ id: scope.id, token: scope.token }],
    reviewer_session_ids: [], hard_rules: [{ expect: '摘要明确列出样本范围', evidence: 'summary' }],
  });
  assert.deepEqual(plain(api.delegatedPolicyPayload(disabledPolicy)), { expected_version: 0, confirm: true, enabled: false });
});

test('creation relies on default eligibility unless the Owner explicitly opts for manual review', async () => {
  for (const variant of [
    { type: 'docs', checked: false }, { type: 'docs', checked: true, sends: true },
    { type: 'research', checked: true, sends: true }, { type: 'feature', available: false },
    { type: 'docs', requirementId: '', available: false }, { type: 'docs', edit: true, available: false },
    { type: 'docs', checked: true, changeType: 'research', sends: true },
  ]) {
    const { api, render, requests } = client();
    const calls = [];
    const requirementId = variant.requirementId ?? requirement.id;
    const props = {
      mode: variant.edit ? 'edit' : 'create', task: variant.edit ? opted('eligible') : undefined,
      prefill: { title: review.title, type: variant.type, requirement_id: requirementId, delegated_review: false },
      state: { requirements: [requirement] }, modules: [], onClose() {},
      act: async (action, payload) => { calls.push({ action, payload: plain(payload) }); return { ok: true }; },
    };
    const view = () => render(api.TaskFormModal, props);
    const check = (tree) => find(tree, (node) => node.type === 'input' && node.props['aria-describedby'] === 'wh-task-delegated-manual-hint');
    const toggle = check(view());
    if (variant.available !== false) {
      assert.equal(toggle?.props.checked, false, 'a prefill must not choose manual review');
      if (variant.checked) toggle.props.onChange({ target: { checked: true } });
    } else assert.equal(toggle, undefined);
    if (variant.changeType) {
      const type = find(view(), (node) => node.type === 'select' && node.props.value === variant.type);
      type.props.onChange({ target: { value: variant.changeType } });
      assert.equal(check(view())?.props.checked, true, 'ordinary edits should not erase the conservative manual choice');
    }
    assert.deepEqual(calls, []);
    await click(view(), variant.edit ? /^保存修改$/ : /^创建任务$/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, variant.edit ? 'task.update' : 'task.create');
    assert.equal(Object.hasOwn(calls[0].payload, 'delegated_review'), variant.sends === true);
    if (variant.sends) assert.equal(calls[0].payload.delegated_review, false);
    assert.deepEqual(requests, []);
  }
});

test('Inbox separates independent delivery from manual steps and refuses stale targets', () => {
  const { api } = client();
  const task = opted('claimed');
  const manual = opted('manual', { reasonLabel: '用户转为人工验收' });
  const independent = { kind: 'delegated-review', taskId: task.id, delegatedState: 'claimed' };
  const ordinary = { kind: 'review', taskId: task.id };
  const shown = api.inboxPendingPresentation(independent, { tasks: [task] });
  assert.match(shown.label, /独立评审已接单/);
  assert.match(shown.detail, /本次交付.*独立评审/);
  assert.equal(shown.total, 0);
  assert.equal(shown.allDone, false);
  const human = api.inboxPendingPresentation(ordinary, { tasks: [manual] });
  assert.match(human.label, /待人工验收/);
  assert.equal(human.detail, '用户转为人工验收');
  assert.equal(api.inboxReviewFocusTarget(independent, task), 'delivery');
  assert.equal(api.inboxReviewFocusTarget(ordinary, manual), 'acceptance');
  assert.equal(api.inboxReviewFocusTarget(ordinary, review), 'acceptance');
  assert.equal(api.inboxReviewFocusTarget(ordinary, task), null);
  assert.equal(api.inboxReviewFocusTarget(independent, manual), null);
  assert.equal(api.inboxReviewFocusTarget(independent, { ...task, archivedAt: at }), null);
  const report = { kind: 'delegated-review', event: 'delegated-review-passed', taskId: task.id, requirementId: requirement.id };
  assert.deepEqual(plain(api.inboxReportTarget(report)), { kind: 'task', id: task.id });
  assert.match(api.inboxReportSnapshotLabel(report), /独立评审验收通过.*非用户签收/);
});

test('legacy ordinary acceptance remains explicit and never bulk-confirms an unversioned result', async () => {
  const { api, render, requests } = client();
  const task = { ...review, result: { summary: '旧普通稿' }, acceptanceSteps: [{ id: 's1', action: '手工核验', expect: '看到结果' }] };
  const calls = [];
  const dialog = render(api.TaskAcceptanceDialog, { task, workspaceId, snapshot: api.captureAcceptanceSnapshot(task, workspaceId),
    act: async (action, payload) => { calls.push([action, plain(payload)]); return { ok: true }; } });
  assert.equal(dialog.type.name, 'ConfirmDialog');
  assert.match(text(dialog), /不能批量确认/);
  assert.equal(dialog.props.confirmDisabled, false);
  assert.deepEqual(calls, []);
  assert.equal(await dialog.props.onConfirm(), true);
  assert.deepEqual(calls, [['task.accept', { id: task.id, expected_submission_version: null }]]);
  assert.deepEqual(requests, []);
});

function settings(reply) {
  const harness = client(reply);
  const other = { id: 'R-else', title: '未圈定的需求', status: 'confirmed' };
  const genericCalls = [], refreshes = [];
  const props = { data: { workspaceId, state: { requirements: [requirement, other], tasks: [review] },
    sessions: [{ id: 'session-allowed', title: '可核对评审人' }, { id: 'session-unlisted', title: '未授权评审人' }] },
  act: async (...args) => { genericCalls.push(args); return { ok: true }; }, onClose() {},
  onPolicySaved: async (id) => { refreshes.push(id); return true; } };
  const view = () => harness.render(harness.api.SettingsModal, props);
  const open = () => click(view(), /^委托评审试点…$/);
  return { ...harness, props, view, open, genericCalls, refreshes };
}

test('policy settings distinguish default off, owner denial, and a failed read', async () => {
  for (const [response, message, ready] of [
    [ok({ policy: disabledPolicy, eligibleReviewerIds: [] }), /未启用（默认）/, true],
    [error(403, 'owner required'), /只有.*宿主所有者.*读取或修改/, false],
    [error(500, 'read failed'), /无法读取规则.*启用状态未知/, false],
  ]) {
    const ui = settings(() => response);
    await ui.open();
    const shown = ui.view();
    assert.match(text(shown), message);
    if (!ready) assert.doesNotMatch(text(shown), /未启用（默认）|已停用/);
    assert.equal(!!button(shown, /^检查规则变更$/), ready);
    assert.equal(ui.requests.length, 1);
    const [request] = ui.requests;
    assert.equal(request.url, route);
    assert.equal(request.method, 'POST');
    assert.equal(request.headers['x-workspace-hub'], '1');
    assert.deepEqual(request.body, { workspaceId, action: 'policy', payload: {} });
    assert.deepEqual(ui.genericCalls, []);
  }
});

test('checking scope and cancelling cannot write; a changed reviewed scope must be confirmed anew', async () => {
  let shownScope = scopeOf(requirement);
  const ui = settings(({ body }) => body.action === 'policy'
    ? ok({ policy: enabledPolicy, eligibleReviewerIds: ['session-allowed'], requirementScopes: [shownScope] })
    : ok({ policy: { ...enabledPolicy, version: 8 } }));
  const preview = () => click(ui.view(), /^检查规则变更$/);
  const writes = () => actionBodies(ui.requests, 'set_policy');
  await ui.open();
  const fields = find(ui.view(), (node) => node.type?.name === 'DelegatedPolicyFields');
  assert.deepEqual(plain(fields.props.reviewers.map(({ id }) => id)), ['session-allowed']);
  preview();
  assert.match(text(ui.view()), /核对试点规则变更.*核验调研交付.*文档.*调研.*未选择评审会话.*摘要明确列出样本范围.*保存后创建/);
  assert.doesNotMatch(text(ui.view()), /未圈定的需求|未授权评审人/);
  assert.deepEqual(writes(), []);
  click(ui.view(), /^取消确认$/);
  assert.equal(button(ui.view(), /^确认保存新版本$/), undefined);
  assert.deepEqual(writes(), []);
  preview();
  const requirements = ui.props.data.state.requirements;
  ui.props.data.state.requirements = [{ ...requirement, title: '修改后的范围' }, requirements[1]];
  assert.match(text(ui.view()), /核验调研交付/);
  assert.doesNotMatch(text(ui.view()), /修改后的范围/);
  await click(ui.view(), /^确认保存新版本$/);
  assert.match(text(ui.view()), /所选需求范围已变化/);
  assert.deepEqual(writes(), []);
  preview();
  assert.match(text(ui.view()), /无法核对所选需求的范围版本/);
  assert.equal(button(ui.view(), /^确认保存新版本$/), undefined);
  shownScope = scopeOf(ui.props.data.state.requirements[0], 'b'.repeat(64));
  await click(ui.view(), /^重读规则$/);
  preview();
  assert.match(text(ui.view()), /修改后的范围/);
  await click(ui.view(), /^确认保存新版本$/);
  assert.deepEqual(writes(), [{ workspaceId, action: 'set_policy', payload: {
    expected_version: 7, confirm: true, enabled: true, requirement_ids: [requirement.id], types: ['docs', 'research'],
    expected_scopes: [{ id: shownScope.id, token: shownScope.token }],
    reviewer_session_ids: [], hard_rules: [{ expect: '摘要明确列出样本范围', evidence: 'summary' }],
  } }]);
  assert.match(text(ui.view()), /规则已保存.*已启用 · 第 8 版/);
  assert.deepEqual(ui.refreshes, [workspaceId]);
  assert.deepEqual(ui.genericCalls, []);
});

test('a policy version conflict re-reads but never retries the write or carries over confirmation', async () => {
  let reads = 0;
  const ui = settings(({ body }) => body.action === 'policy'
    ? ok({ policy: { ...enabledPolicy, version: 7 + reads++ }, eligibleReviewerIds: [], requirementScopes: [scopeOf(requirement)] })
    : error(409, 'stale policy'));
  await ui.open();
  click(ui.view(), /^检查规则变更$/);
  await click(ui.view(), /^确认保存新版本$/);
  await settle();
  const shown = ui.view();
  assert.match(text(shown), /规则或所选范围已变化.*再次确认.*已启用 · 第 8 版/);
  assert.equal(button(shown, /^确认保存新版本$/), undefined);
  const writes = actionBodies(ui.requests, 'set_policy');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload.expected_version, 7);
  assert.deepEqual(ui.requests.map(({ body }) => body.action), ['policy', 'set_policy', 'policy']);
  assert.deepEqual(ui.refreshes, []);
});

test('a confirmed no-op keeps the current rule and does not claim a new view', async () => {
  const ui = settings(({ body }) => body.action === 'policy'
    ? ok({ policy: enabledPolicy, eligibleReviewerIds: [], requirementScopes: [scopeOf(requirement)] })
    : ok({ policy: enabledPolicy, unchanged: true }));
  await ui.open();
  assert.match(text(ui.view()), /相同规则不会换版/);
  click(ui.view(), /^检查规则变更$/);
  await click(ui.view(), /^确认保存新版本$/);
  assert.match(text(ui.view()), /规则未变化，原版本及在途评审保留.*第 7 版/);
  assert.deepEqual(ui.refreshes, []);
  assert.equal(actionBodies(ui.requests, 'set_policy').length, 1);
});

test('manual submission through the page clearly identifies its different path for an admitted task', async () => {
  const { api, render, requests } = client();
  const task = { ...opted('eligible'), status: 'in_progress', result: null };
  const calls = [];
  const props = { task, workspaceId: '', onClose() {}, act: async (...args) => { calls.push(args); return { ok: true }; } };
  const view = () => render(api.SubmitResultModal, props);
  assert.match(text(view()), /在这里提交会进入人工验收.*当前执行会话本人提交.*不涉及发布/);
  assert.match(text(api.TaskDeliverySection({ task, workspaceId })), /在这里提交会进入人工验收/);
  assert.equal(button(view(), /^提交结果并进入待验收$/), undefined);
  const summary = find(view(), (node) => node.type === 'textarea' && node.props['data-autofocus']);
  summary.props.onChange({ target: { value: '这是人工提交的文本。' } });
  await click(view(), /^提交给用户验收$/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'task.submit');
  assert.equal(Object.hasOwn(calls[0][1], 'delegated_review'), false);
  assert.equal(Object.hasOwn(calls[0][1], 'result_delivery_disclosure'), false);
  assert.match(calls[0][2], /任务进入人工验收/);
  assert.deepEqual(requests, []);
});

test('claiming before any independent criteria confirmation has an explicit warning', () => {
  const { api } = client();
  const task = { ...opted('eligible', { reason: 'criteria-unconfirmed' }), status: 'unclaimed' };
  assert.equal(api.isDelegatedFirstClaim(task), true);
  assert.equal(api.isDelegatedFirstClaim({ ...task, delegatedReview: { ...task.delegatedReview, reason: null } }), true);
  assert.equal(api.shouldWarnDelegatedClaim(task), true);
  assert.equal(api.shouldWarnDelegatedClaim({ ...task, delegatedReview: { ...task.delegatedReview, reason: 'criteria-missing' } }), true);
  assert.equal(api.shouldWarnDelegatedClaim({ ...task, delegatedReview: { ...task.delegatedReview, reason: null } }), false);
  assert.equal(api.shouldWarnDelegatedClaim({ ...task, status: 'in_progress', startedAt: at }), false);
  assert.match(source, /isDelegatedFirstClaim\(t\) \? setModal\(\{ type: 'delegated-claim'/);
  assert.match(source, /onClick: \(\) => start\('preserve'\).*保留委托并认领/);
  assert.match(source, /onClick: \(\) => start\('manual'\).*认领并走人工验收/);
  assert.match(source, /现在认领开工将走人工验收/);
});

test('detail can explicitly transfer the same draft to manual without performing acceptance', async () => {
  const original = opted('queued');
  const later = { ...original, result: { ...original.result, submissionVersion: 4 },
    delegatedReview: { ...original.delegatedReview, submissionVersion: 4 } };
  const { api, render, requests } = client(() => ok({ task: opted('manual') }));
  const genericCalls = [];
  const view = (task = original) => render(api.TaskDetail, { task, workspaceId, state: { requirements: [requirement] },
    sessions: [], modules: [], agentStatus: {}, act: async (...args) => { genericCalls.push(args); },
    onForceManual: (ws, payload) => api.delegatedReviewRequest(ws, 'force_manual', payload) });
  const delivery = (detail) => {
    const section = find(detail, (node) => node.type?.name === 'TaskDeliverySection');
    return section.type(section.props);
  };
  const open = (task) => click(delivery(view(task)), /^转人工验收…$/);
  const modal = (task) => find(view(task), (node) => node.type?.name === 'DelegatedForceManualDialog');
  const confirmation = (task) => {
    const node = modal(task);
    assert.ok(node);
    return render(node.type, node.props);
  };
  assert.match(text(delivery(view())), /第 3 稿.*待独立评审/);
  open();
  const presented = confirmation();
  assert.match(text(presented), /第 3 稿.*不会确认人工步骤或验收/);
  assert.deepEqual(requests, []);
  presented.props.onClose();
  assert.equal(modal(), undefined);
  assert.deepEqual(requests, []);
  open();
  const stale = confirmation(later);
  assert.equal(stale.props.confirmDisabled, true);
  assert.equal(await stale.props.onConfirm(), false);
  assert.deepEqual(requests, []);
  stale.props.onClose();
  open(later);
  assert.equal(await confirmation(later).props.onConfirm(), true);
  assert.deepEqual(actionBodies(requests, 'force_manual'), [{ workspaceId, action: 'force_manual', payload: {
    id: review.id, expected_submission_version: 4, confirm: true,
  } }]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, route);
  assert.deepEqual(genericCalls, []);
});

test('the sidebar card uses the shared status and targets the selected task', () => {
  const start = source.indexOf('    function SessionTasksTab(');
  assert.notEqual(start, -1);
  const end = source.indexOf('\n    function ', start + 1);
  const sidebar = source.slice(start, end === -1 ? undefined : end);
  const card = sidebar.slice(sidebar.indexOf('const renderTaskCard'), sidebar.indexOf('let modalNode'));
  assert.match(card, /h\(TaskStatusText,\s*\{\s*task:\s*t\s*\}\)/);
  assert.match(card, /onClick:\s*\(\)\s*=>\s*jumpTask\(t\.id\)/);
  assert.match(sidebar, /requestHubNav\(\{[^\n]*tab:\s*'tasks',\s*taskId\b/);
});
