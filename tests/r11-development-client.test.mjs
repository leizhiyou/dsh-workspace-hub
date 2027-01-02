import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const route = '/workspace-hub-6b1e/delegated-review';
const workspaceId = 'synthetic-workspace';
const requirement = { id: 'R-7', title: '巡检模板与计划', status: 'active', description: '整理巡检流程', acceptance: '固定差异可核对' };
const scopeOf = (req, token = 'a'.repeat(64)) => ({ id: req.id, token,
  scope: JSON.stringify([req.title, req.description, req.acceptance, req.moduleId, req.status]) });
const documentPolicy = { version: 0, enabled: false, requirementIds: [], types: [], reviewerSessionIds: [], hardRules: [] };
const disabledPolicy = { ...documentPolicy, developmentScopes: [] };
const developmentScopes = [{ requirementId: requirement.id, repository: '.', chains: [
  { id: 'templates', title: '模板编辑', paths: ['app/templates', 'tests/templates'] },
  { id: 'planning', title: '计划编排', paths: ['app/plans'] },
], manualPaths: ['app/templates/permissions'] }];
const activePolicy = { version: 2, enabled: true, requirementIds: [requirement.id], types: ['feature'], reviewerSessionIds: ['reviewer'],
  hardRules: [{ id: 'H1', expect: '同版验证覆盖获准的业务影响', evidence: 'tests', required: true }], developmentScopes };
const bounded = { primaryTaskId: 'T-1', title: '同步巡检计划', version: 1, expectedToken: 'b'.repeat(64),
  memberIds: ['T-1', 'T-2'], chainIds: ['templates', 'planning'], impact: '修改模板时同步计划',
  risk: 'bounded', baseline: 'c'.repeat(40), choice: null };
const task = (id, title) => ({ id, title, requirementId: requirement.id });
const units = [bounded,
  { ...bounded, primaryTaskId: 'T-3', title: '仅改模板名称', memberIds: ['T-3'], chainIds: ['templates'], impact: '只影响模板名称' },
  { ...bounded, primaryTaskId: 'T-4', title: '未核清风险', memberIds: ['T-4'], risk: 'unknown' },
  { ...bounded, primaryTaskId: 'T-5', title: '修改权限目录', memberIds: ['T-5'], risk: 'manual' },
  { ...bounded, primaryTaskId: 'T-6', title: '此前保留人工', memberIds: ['T-6'], choice: 'manual' },
];
const ok = (value) => Response.json({ ok: true, ...value });
const fault = (status, error) => Response.json({ ok: false, error }, { status });
const settingsOnly = new Set(['DelegatedPolicyFields', 'DevelopmentScopeFields', 'DelegatedPolicyConfirmation', 'DevelopmentUnits',
  'DevelopmentUnitFacts', 'DevelopmentUnitConfirmation', 'ReadableLines']);

// Invoke SettingsModal hooks and callbacks without mounting browser DOM or a live Hub.
function settings({ policy = disabledPolicy, initialUnits = [], respond, refresh = true } = {}) {
  let factory, cursor, effects;
  const hooks = [], requests = [], refreshes = [], generic = [];
  const state = { policy, units: initialUnits, scope: scopeOf(requirement), refresh };
  const config = () => ({ policy: state.policy, units: state.units, requirementScopes: [state.scope], eligibleReviewerIds: ['reviewer'] });
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const key = cursor++;
      if (!(key in hooks)) hooks[key] = typeof initial === 'function' ? initial() : initial;
      return [hooks[key], (value) => { hooks[key] = typeof value === 'function' ? value(hooks[key]) : value; }];
    },
    useRef(initial) {
      const key = cursor++;
      if (!(key in hooks)) hooks[key] = { current: initial };
      return hooks[key];
    },
    useEffect(effect, deps) {
      const key = cursor++;
      const prior = hooks[key];
      if (prior && prior.deps.length === deps.length && deps.every((dep, i) => Object.is(dep, prior.deps[i]))) return;
      effects.push(() => { prior?.cleanup?.(); hooks[key] = { deps, cleanup: effect() }; });
    },
  };
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(def) { factory = def.factory; } } },
    AbortController,
    fetch: async (url, options) => {
      const request = { url, method: options.method, headers: options.headers, body: JSON.parse(options.body) };
      requests.push(request);
      const mocked = respond?.(request.body, state, config);
      if (mocked !== undefined) return mocked;
      switch (request.body.action) {
        case 'policy': return ok({ policy: documentPolicy });
        case 'development_policy': return ok(config());
        default: throw new Error('Unexpected write: ' + request.body.action);
      }
    },
  });
  const { __test: api } = factory((name) => { assert.equal(name, 'react'); return React; });
  const props = { data: { workspaceId, state: { requirements: [requirement], tasks: [task('T-1', '同步巡检计划'), task('T-2', '同步验证')], },
    sessions: [{ id: 'reviewer', title: '独立核对会话' }, { id: 'not-eligible', title: '未列入会话池' }] },
  onClose() {}, act: (...args) => { generic.push(args); throw new Error('Unexpected generic action'); },
  onPolicySaved: async (id) => { refreshes.push(id); return state.refresh; } };
  const view = () => {
    cursor = 0;
    effects = [];
    const tree = api.SettingsModal(props);
    effects.forEach((effect) => effect());
    return tree;
  };
  const open = async () => {
    await click(view(), '委托评审…');
    await click(view(), '功能开发');
  };
  return { view, open, requests, refreshes, generic, props, state,
    actions: () => requests.map(({ body }) => body.action),
    writes: () => requests.map(({ body }) => body).filter(({ action }) => action.startsWith('set_') || action.startsWith('decide_')) };
}

function expand(node) {
  return settingsOnly.has(node?.type?.name) ? expand(node.type({ ...node.props, children: node.children })) : node;
}
function text(node) {
  node = expand(node);
  if (node == null || node === false) return '';
  if (typeof node !== 'object') return String(node);
  return (Array.isArray(node) ? node : node.children).map(text).join(' ');
}
function find(node, predicate, includeClosed = true) {
  node = expand(node);
  if (Array.isArray(node)) return node.map((child) => find(child, predicate, includeClosed)).find(Boolean);
  if (node && typeof node === 'object') return predicate(node) ? node
    : (!includeClosed && node.type === 'details' && !node.props.open ? undefined : find(node.children, predicate, includeClosed))
      || find(node.props.footer, predicate, includeClosed);
  return undefined;
}
const button = (view, label, includeClosed) => find(view, (node) => node.type === 'button' && text(node).trim() === label, includeClosed);
const article = (view, id) => find(view, (node) => node.type === 'article' && node.props.key === id);
function click(view, label) {
  const target = button(view, label);
  assert.ok(target, `Missing button: ${label}`);
  assert.notEqual(target.props.disabled, true, `Disabled button: ${label}`);
  return target.props.onClick();
}
function control(view, label) {
  const field = find(view, (node) => node.type === 'label' && node.children.some((item) => item?.type === 'span' && text(item) === label));
  const target = find(field, (node) => ['input', 'textarea', 'select'].includes(node.type));
  assert.ok(target, `Missing form control: ${label}`);
  return target;
}
function edit(ui, label, value) {
  const target = control(ui.view(), label);
  target.props.onChange({ target: typeof value === 'boolean' ? { checked: value } : { value } });
}

test('one settings entry keeps document rules and formal development rules separate; reads do not enable either', async () => {
  const ui = settings();
  await ui.open();
  assert.equal(ui.view().props.title, '委托评审');
  assert.equal(button(ui.view(), '功能开发').props['aria-pressed'], true);
  assert.equal(button(ui.view(), '文档／调研').props['aria-pressed'], false);
  assert.match(text(ui.view()), /功能开发规则.*未启用（默认）/);
  assert.doesNotMatch(text(ui.view()), /试点/);
  assert.equal(control(ui.view(), '启用功能开发委托评审').props.checked, false);
  assert.deepEqual(ui.actions(), ['policy', 'development_policy']);
  const { url, method, headers, body } = ui.requests[1];
  assert.equal(url, route);
  assert.equal(method, 'POST');
  assert.equal(headers['x-workspace-hub'], '1');
  assert.deepEqual(body, { workspaceId, action: 'development_policy', payload: {} });
  await click(ui.view(), '文档／调研');
  assert.match(text(ui.view()), /文档／调研规则.*未启用（默认）/);
  assert.deepEqual(ui.writes(), []);
  assert.deepEqual(ui.generic, []);
});

test('Owner reviews the actual development boundaries and can cancel or confirm the exact rule version', async () => {
  const ui = settings({ respond({ action, payload }, state) {
    if (action !== 'set_development_policy') return;
    state.policy = payload.enabled ? { ...activePolicy, version: 1, types: payload.types, developmentScopes: payload.development_scopes }
      : { ...disabledPolicy, version: 2 };
    return ok({ policy: state.policy });
  } });
  await ui.open();
  edit(ui, '启用功能开发委托评审', true);
  assert.equal(control(ui.view(), '功能').props.checked, true);
  assert.equal(control(ui.view(), '缺陷').props.checked, true);
  edit(ui, '缺陷', false);
  edit(ui, 'R-7 · 巡检模板与计划', true);
  edit(ui, '仓库相对路径', '.');
  edit(ui, '链路标识', 'templates');
  edit(ui, '链路名称', '模板编辑');
  edit(ui, '允许目录（每行一个）', 'app/templates\nAPP/Templates/list');
  edit(ui, '强制人工目录（每行一个，可留空）', 'app/templates/permissions');
  edit(ui, '独立核对会话 · reviewer', true);
  assert.doesNotMatch(text(ui.view()), /未列入会话池/);
  click(ui.view(), '添加必过项');
  edit(ui, '可观察的通过条件', '同版验证覆盖获准的业务影响');
  edit(ui, '证据来源', 'tests');
  click(ui.view(), '检查规则变更');
  assert.match(text(ui.view()), /链路目录不能重复或互相包含/);
  edit(ui, '允许目录（每行一个）', 'app/templates\n\ntests/templates');
  click(ui.view(), '检查规则变更');
  assert.match(text(ui.view()), /核对功能开发规则变更.*模板编辑.*app\/templates、tests\/templates.*强制人工目录.*permissions.*同版验证覆盖获准的业务影响.*验证证据/);
  assert.deepEqual(ui.writes(), []);
  assert.equal(button(ui.view(), '文档／调研').props.disabled, true);
  click(ui.view(), '取消确认');
  assert.deepEqual(ui.writes(), []);
  click(ui.view(), '检查规则变更');
  await click(ui.view(), '确认启用');
  const expected = { ...developmentScopes[0], chains: [developmentScopes[0].chains[0]] };
  assert.deepEqual(ui.writes()[0], { workspaceId, action: 'set_development_policy', payload: {
    confirm: true, expected_version: 0, enabled: true, requirement_ids: ['R-7'], expected_scopes: [{ id: 'R-7', token: ui.state.scope.token }],
    types: ['feature'], reviewer_session_ids: ['reviewer'], hard_rules: [{ expect: activePolicy.hardRules[0].expect, evidence: 'tests' }],
    development_scopes: [expected],
  } });
  assert.match(text(ui.view()), /规则已保存.*已启用 · 第 1 版/);
  assert.equal(control(ui.view(), '缺陷').props.checked, false);
  edit(ui, '启用功能开发委托评审', false);
  click(ui.view(), '检查规则变更');
  assert.match(text(ui.view()), /停用后.*文档／调研规则不受影响/);
  await click(ui.view(), '确认停用');
  assert.deepEqual(ui.writes()[1], { workspaceId, action: 'set_development_policy', payload: { confirm: true, expected_version: 1, enabled: false } });
  assert.match(text(ui.view()), /已停用 · 第 2 版/);
  assert.deepEqual(ui.refreshes, [workspaceId, workspaceId]);
});

test('a development policy confirmation whose requirement changed cannot write a stale scope', async () => {
  const ui = settings({ policy: activePolicy });
  await ui.open();
  click(ui.view(), '检查规则变更');
  const revisedRequirement = { ...requirement, title: '变更后的需求范围' };
  ui.props.data.state.requirements = [revisedRequirement];
  assert.match(text(ui.view()), /巡检模板与计划/);
  assert.doesNotMatch(text(ui.view()), /变更后的需求范围/);
  await click(ui.view(), '确认保存新版本');
  assert.match(text(ui.view()), /所选需求范围已变化/);
  assert.deepEqual(ui.writes(), []);
  click(ui.view(), '检查规则变更');
  assert.match(text(ui.view()), /无法核对所选需求的范围版本/);
});

test('only pending bounded cross-chain units show a main choice and the saved choice survives a same-scope refresh', async () => {
  const ui = settings({ policy: activePolicy, initialUnits: units, respond({ action, payload }, state) {
    if (action !== 'decide_development_unit') return;
    const updated = { ...state.units[0], expectedToken: 'd'.repeat(64), choice: payload.choice };
    state.units = [updated, ...state.units.slice(1)];
    const { title, ...unit } = updated;
    return ok({ unit });
  } });
  await ui.open();
  assert.match(text(article(ui.view(), 'T-1')), /等待确认.*修改模板时同步计划.*模板编辑.*计划编排.*T-2 · 同步验证/);
  for (const id of ['T-3', 'T-4', 'T-5', 'T-6']) assert.equal(button(article(ui.view(), id), '允许委托评审…'), undefined);
  assert.equal(button(article(ui.view(), 'T-3'), '保留人工验收…', false), undefined);
  assert.ok(button(article(ui.view(), 'T-3'), '保留人工验收…'));
  assert.match(text(article(ui.view(), 'T-4')), /风险尚未核清.*走人工验收/);
  assert.match(text(article(ui.view(), 'T-5')), /人工底线.*走人工验收/);
  assert.match(text(article(ui.view(), 'T-6')), /已选择保留人工验收/);
  click(article(ui.view(), 'T-1'), '允许委托评审…');
  assert.match(text(ui.view()), /核对整功能选择.*范围第 1 版.*修改模板时同步计划.*此选择不是验收/);
  click(ui.view(), '取消确认');
  assert.deepEqual(ui.writes(), []);
  click(article(ui.view(), 'T-1'), '允许委托评审…');
  await click(ui.view(), '确认允许委托');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: 'decide_development_unit', payload: {
    primaryTaskId: 'T-1', expectedToken: bounded.expectedToken, choice: 'delegate', confirm: true,
  } }]);
  assert.equal(ui.actions().at(-1), 'development_policy');
  assert.deepEqual(ui.refreshes, [workspaceId]);
  assert.match(text(article(ui.view(), 'T-1')), /已允许本版委托/);
  await click(ui.view(), '重读规则');
  assert.match(text(article(ui.view(), 'T-1')), /已允许本版委托/);
  assert.equal(button(article(ui.view(), 'T-1'), '允许委托评审…'), undefined);
  assert.equal(ui.writes().length, 1);
  ui.state.units = [{ ...bounded, version: 2, expectedToken: 'e'.repeat(64), impact: '还会同步计划状态' }, ...units.slice(1)];
  await click(ui.view(), '重读规则');
  assert.match(text(article(ui.view(), 'T-1')), /范围第 2 版.*等待确认.*还会同步计划状态/);
  assert.ok(button(article(ui.view(), 'T-1'), '允许委托评审…', false));
  assert.equal(ui.writes().length, 1);
});

test('explicit single-chain manual choice posts only after confirmation', async () => {
  const original = units[1];
  const ui = settings({ policy: activePolicy, initialUnits: [original], respond({ action }, state) {
    if (action !== 'decide_development_unit') return;
    state.units = [{ ...original, expectedToken: 'd'.repeat(64), choice: 'manual' }];
    return ok({ unit: state.units[0] });
  } });
  await ui.open();
  click(article(ui.view(), 'T-3'), '保留人工验收…');
  assert.match(text(ui.view()), /不会勾选验收步骤或签收/);
  await click(ui.view(), '确认保留人工');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: 'decide_development_unit', payload: {
    primaryTaskId: 'T-3', expectedToken: original.expectedToken, choice: 'manual', confirm: true,
  } }]);
  assert.match(text(article(ui.view(), 'T-3')), /已选择保留人工验收/);
  assert.equal(button(article(ui.view(), 'T-3'), '保留人工验收…'), undefined);
});

test('a known manual boundary from the task view prevents delegation despite a bounded proposal', async () => {
  const ui = settings({ policy: activePolicy, initialUnits: [bounded] });
  await ui.open();
  click(article(ui.view(), 'T-1'), '允许委托评审…');
  ui.props.data.state.tasks = [
    { ...task('T-1', '同步巡检计划'), delegatedReview: { lane: 'development', state: 'manual', reason: 'development-manual',
      reasonLabel: '固定差异触及人工路径。' } },
    task('T-2', '同步验证'),
  ];
  await click(ui.view(), '确认允许委托');
  assert.match(text(article(ui.view(), 'T-1')), /当前走人工验收.*固定差异触及人工路径/);
  assert.equal(button(article(ui.view(), 'T-1'), '允许委托评审…'), undefined);
  assert.deepEqual(ui.writes(), []);
});

test('a stale unit choice reloads changed impact without reporting success or retrying the write', async () => {
  const ui = settings({ policy: activePolicy, initialUnits: [bounded], respond({ action }, state) {
    if (action !== 'decide_development_unit') return;
    state.units = [{ ...bounded, expectedToken: 'e'.repeat(64), version: 2, impact: '扩大到计划启用状态' }];
    return fault(409, '功能范围或选择已变化');
  } });
  await ui.open();
  click(article(ui.view(), 'T-1'), '允许委托评审…');
  await click(ui.view(), '确认允许委托');
  assert.match(text(ui.view()), /功能范围或选择已变化.*重新确认.*范围第 2 版.*扩大到计划启用状态/);
  assert.doesNotMatch(text(ui.view()), /选择已保存/);
  assert.equal(button(ui.view(), '确认允许委托'), undefined);
  assert.equal(ui.writes().length, 1);
  assert.deepEqual(ui.actions(), ['policy', 'development_policy', 'decide_development_unit', 'development_policy']);
  assert.deepEqual(ui.refreshes, []);
});

test('ambiguous write failure and confirmed write followed by refresh failure have different feedback', async () => {
  for (const succeeded of [false, true]) {
    let submitted = false;
    const ui = settings({ policy: activePolicy, initialUnits: [bounded], refresh: false, respond({ action }, state) {
      if (action === 'development_policy' && submitted && succeeded) return fault(500, 'read failed');
      if (action !== 'decide_development_unit') return;
      submitted = true;
      if (!succeeded) return fault(500, 'unknown write result');
      state.units = [{ ...bounded, expectedToken: 'd'.repeat(64), choice: 'manual' }];
      return ok({ unit: state.units[0] });
    } });
    await ui.open();
    click(article(ui.view(), 'T-1'), '保留人工验收…');
    await click(ui.view(), '确认保留人工');
    if (succeeded) {
      assert.match(text(ui.view()), /整功能选择已保存.*任务状态刷新失败.*无法读取规则.*状态未知/);
      assert.equal(button(ui.view(), '允许委托评审…'), undefined);
      assert.deepEqual(ui.refreshes, [workspaceId]);
    } else {
      assert.match(text(ui.view()), /未能确认选择是否已保存.*以重读的状态为准.*跨链路 · 等待确认/);
      assert.doesNotMatch(text(ui.view()), /已选择保留人工验收/);
      assert.deepEqual(ui.refreshes, []);
    }
    assert.equal(ui.writes().length, 1);
    assert.equal(button(ui.view(), '确认保留人工'), undefined);
  }
});
