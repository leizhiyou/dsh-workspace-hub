import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const route = '/workspace-hub-6b1e/delegated-review';
const workspaceId = 'synthetic-workspace';
const readAction = 'workspace_development_policy';
const saveAction = 'set_workspace_development_policy';
const defaults = [
  { expect: '摘要列出同版整功能的业务影响', evidence: 'summary' },
  { expect: '自动化证据覆盖正常与异常行为', evidence: 'tests' },
];
const choices = [
  { id: '1'.repeat(64), label: '授权巡检模板', project: '巡检台', business: '模板编辑',
    location: 'inspection', chainId: 'templates', coverage: ['src/templates'], manualPaths: ['src/templates/auth'],
    operations: ['更新现有模板', '校验草稿'], taskTypes: ['feature', 'bug'], manualExceptions: ['修改模板权限'],
    confirmationToken: 'a'.repeat(64) },
  { id: '2'.repeat(64), label: '授权值班排班', project: '值班台', business: '配置轮班',
    location: '.', chainId: 'schedule', coverage: ['src/shifts'], manualPaths: [],
    operations: ['配置轮班日程'], taskTypes: ['feature'], manualExceptions: ['公开真实排班信息'],
    confirmationToken: 'b'.repeat(64) },
];
const requirement = { id: 'R-7', title: '旧巡检流程', status: 'active', description: '原模板范围', acceptance: '原固定差异核对' };
const reqScope = { id: requirement.id, token: 'a'.repeat(64),
  scope: JSON.stringify([requirement.title, requirement.description, requirement.acceptance, requirement.moduleId, requirement.status]) };
const documentPolicy = { version: 0, enabled: false, requirementIds: [], types: [], reviewerSessionIds: [], hardRules: [] };
const disabled = { version: 0, enabled: false, configuration: 'workspace', selectedIds: [], approvedScopes: [], hardRules: [] };
const initialLegacy = { version: 4, enabled: true, requirementIds: [requirement.id], types: ['feature'], reviewerSessionIds: ['reviewer'],
  hardRules: [{ id: 'H1', expect: '保留旧巡检需求必过条件', evidence: 'tests', required: true }],
  developmentScopes: [{ requirementId: requirement.id, repository: '.',
    chains: [{ id: 'template', title: '原模板业务', paths: ['app/templates'] }], manualPaths: ['app/templates/auth'] }] };
const legacyView = { ...disabled, version: initialLegacy.version, enabled: true, configuration: 'legacy', hardRules: initialLegacy.hardRules };
const active = { ...disabled, version: 2, enabled: true, selectedIds: [choices[0].id], approvedScopes: [choices[0]],
  hardRules: defaults.map((rule, i) => ({ ...rule, id: `H${i + 1}`, required: true })) };
const unit = { primaryTaskId: 'T-1', title: '同步巡检与轮班', version: 2, expectedToken: 'b'.repeat(64),
  memberIds: ['T-1', 'T-2'], chainIds: ['template', 'schedule'], chainLabels: { template: '模板编辑', schedule: '轮班编排' },
  projectId: 'inspection', projectLabel: '巡检台', projectLocation: 'inspection', impact: '修改模板时同步轮班',
  verificationPlan: { unchanged: '不修改权限', success: '保存后显示已同步轮班', failure: '保存失败不触发同步' },
  risk: 'bounded', baseline: 'c'.repeat(40), choice: null };

const ok = (value) => Response.json({ ok: true, ...value });
const fault = (status, error, code) => Response.json({ ok: false, error, code }, { status });
const expandTypes = new Set(['WorkspaceDevelopmentFields', 'WorkspaceDevelopmentConfirmation', 'DelegatedPolicyFields', 'DevelopmentScopeFields',
  'DelegatedPolicyConfirmation', 'DevelopmentUnits', 'DevelopmentUnitFacts', 'DevelopmentUnitConfirmation', 'ReadableLines']);

// Exercise the registered client factory with the same hooks/element seam as the R11 client tests.
function setup({ workspace = disabled, catalog = choices, initialUnits = [], reuseSupported = true, respond } = {}) {
  let factory, cursor, effects;
  const hooks = [], requests = [], refreshes = [];
  const state = { workspace, catalog, units: initialUnits, legacy: initialLegacy };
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
      assert.equal(request.url, route);
      assert.equal(request.method, 'POST');
      assert.equal(request.headers['x-workspace-hub'], '1');
      assert.equal(request.body.workspaceId, workspaceId);
      const result = respond?.(request.body, state);
      if (result !== undefined) return result;
      switch (request.body.action) {
        case 'policy': return ok({ policy: documentPolicy });
        case readAction: return ok({ policy: state.workspace, defaults,
          choices: state.catalog, units: state.units, routing: { limit: 2, reuseSupported, automaticCreation: false } });
        case 'development_policy': return ok({ policy: state.legacy, units: [], requirementScopes: [reqScope], eligibleReviewerIds: ['reviewer'] });
        default: throw new Error('Unexpected write: ' + request.body.action);
      }
    },
  });
  const { __test: api } = factory((name) => { assert.equal(name, 'react'); return React; });
  const props = { data: { workspaceId, state: { requirements: [requirement], tasks: [{ id: 'T-2', title: '轮班验证' }] },
    sessions: [{ id: 'reviewer', title: '原评审人' }] }, act: () => { throw new Error('Unexpected generic action'); },
  onClose() {}, onPolicySaved: (id) => { refreshes.push(id); return true; } };
  const view = () => {
    cursor = 0;
    effects = [];
    const tree = api.SettingsModal(props);
    effects.forEach((effect) => effect());
    return tree;
  };
  return { api, view, state, requests, refreshes,
    open: async () => { await click(view(), '委托评审…'); await click(view(), '功能开发'); },
    actions: () => requests.map(({ body }) => body.action),
    writes: () => requests.map(({ body }) => body).filter(({ action }) => /^(?:set|decide)_/u.test(action)) };
}

function expand(node) {
  return expandTypes.has(node?.type?.name) ? expand(node.type({ ...node.props, children: node.children })) : node;
}
function text(node) {
  node = expand(node);
  if (node == null || node === false) return '';
  if (typeof node !== 'object') return String(node);
  return (Array.isArray(node) ? node : node.children).map(text).filter(Boolean).join(' ');
}
function* elements(node) {
  node = expand(node);
  if (Array.isArray(node)) {
    for (const child of node) yield* elements(child);
  } else if (node && typeof node === 'object') {
    yield node;
    yield* elements(node.children);
    yield* elements(node.props.footer);
  }
}
const button = (view, label) => Array.from(elements(view)).find((node) => node.type === 'button' && text(node) === label);
function click(view, label) {
  const target = button(view, label);
  assert.ok(target, `Missing button: ${label}`);
  assert.notEqual(target.props.disabled, true, `Disabled button: ${label}`);
  return target.props.onClick();
}
function control(view, label, index = 0) {
  const fields = Array.from(elements(view)).filter((node) => node.type === 'label' && node.children.some((child) => child?.type === 'span'
    && (text(child) === label || text(child.children[0]) === label)));
  const target = Array.from(elements(fields[index])).find((node) => ['input', 'textarea', 'select'].includes(node.type));
  assert.ok(target, `Missing form control: ${label} (${index})`);
  return target;
}
function edit(ui, label, value, index) {
  const target = control(ui.view(), label, index);
  assert.notEqual(target.props.disabled, true, `Disabled control: ${label}`);
  target.props.onChange({ target: typeof value === 'boolean' ? { checked: value } : { value } });
}
function recordWorkspacePolicy(state, payload) {
  const previous = state.workspace.configuration === 'workspace' ? state.workspace : disabled;
  const approvedScopes = payload.selected_scopes?.map(({ id, token }) => {
    const chosen = state.catalog.find((row) => row.id === id && row.confirmationToken === token);
    assert.ok(chosen, 'only a current verified declaration can be accepted');
    return chosen;
  }) ?? previous.approvedScopes;
  state.workspace = { version: payload.expected_version + 1, configuration: 'workspace', enabled: payload.enabled,
    selectedIds: approvedScopes.map(({ id }) => id), approvedScopes,
    hardRules: payload.hard_rules?.map((rule, i) => ({ id: `H${i + 1}`, ...rule, required: true })) ?? previous.hardRules };
  return ok({ policy: state.workspace });
}

test('a new workspace defaults to off, pre-fills two rules, and writes only the reviewed business scope', async () => {
  const ui = setup({ respond: ({ action, payload }, state) => { if (action === saveAction) return recordWorkspacePolicy(state, payload); } });
  await ui.open();
  assert.deepEqual(ui.actions(), ['policy', readAction]);
  assert.deepEqual(ui.requests[1].body, { workspaceId, action: readAction, payload: {} });
  const view = ui.view();
  const toggle = '启用功能开发委托评审';
  assert.equal(control(view, toggle).props.checked, false);
  assert.match(text(view), /未启用（默认）.*新任务.*范围不清.*走人工.*复用.*两席.*不是费用上限.*自动新建评审会话未开放/);
  assert.doesNotMatch(text(view), /原按需求规则|仓库相对路径|独立评审会话（可留空|旧巡检流程/);
  assert.equal(button(view, '检查授权变更').props.disabled, true);
  assert.equal(control(view, '可观察的通过条件').props.value, defaults[0].expect);
  assert.equal(control(view, '可观察的通过条件', 1).props.value, defaults[1].expect);
  assert.equal(control(view, '证据来源', 1).props.value, 'tests');
  assert.equal(control(view, choices[0].label).props.checked, false);

  edit(ui, toggle, true);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /请选择至少一条/);
  edit(ui, choices[0].label, true);
  edit(ui, '可观察的通过条件', ' 核对每个异常分支 ', 1);
  await click(ui.view(), '文档／调研');
  assert.match(text(ui.view()), /文档／调研规则.*未启用（默认）/);
  await click(ui.view(), '功能开发');
  assert.equal(control(ui.view(), choices[0].label).props.checked, true);
  assert.deepEqual(ui.writes(), []);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /核对工作区开发授权.*项目： 巡检台.*位置： 子目录： "inspection".*业务链路： 模板编辑.*更新现有模板 校验草稿.*功能、缺陷.*修改模板权限.*核对每个异常分支.*验证证据.*可能消耗模型额度/);
  assert.doesNotMatch(text(ui.view()), new RegExp(`值班台|公开真实排班信息|${choices[0].confirmationToken}`));
  assert.deepEqual(ui.writes(), []);
  click(ui.view(), '取消确认');
  assert.deepEqual(ui.writes(), []);
  assert.equal(control(ui.view(), '可观察的通过条件', 1).props.value, ' 核对每个异常分支 ');
  click(ui.view(), '检查授权变更');
  await click(ui.view(), '确认启用');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: saveAction, payload: { expected_version: 0, confirm: true, enabled: true,
    selected_scopes: [{ id: choices[0].id, token: choices[0].confirmationToken }],
    hard_rules: [defaults[0], { expect: '核对每个异常分支', evidence: 'tests' }] } }]);
  assert.equal(ui.actions().at(-1), readAction);
  assert.match(text(ui.view()), /规则已保存.*已启用 · 第 1 版/);
  assert.deepEqual(ui.refreshes, [workspaceId]);
});

test('no declared projects offers no authorization; an existing version can still be explicitly stopped', async () => {
  const fresh = setup({ catalog: [], reuseSupported: false });
  await fresh.open();
  const freshView = fresh.view();
  assert.match(text(freshView), /无法自动复用.*请协调会话准备业务清单/);
  assert.equal(control(freshView, '启用功能开发委托评审').props.disabled, true);
  assert.equal(button(freshView, '检查授权变更').props.disabled, true);
  assert.doesNotMatch(text(freshView), /不限|仓库相对路径/);
  assert.deepEqual(fresh.writes(), []);

  const ui = setup({ workspace: active, catalog: [], respond: ({ action, payload }, state) => {
    if (action === saveAction) return recordWorkspacePolicy(state, payload);
  } });
  await ui.open();
  edit(ui, '可观察的通过条件', '停用时不应保存的草稿');
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /没有可授权的业务链路/);
  assert.deepEqual(ui.writes(), []);
  edit(ui, '启用功能开发委托评审', false);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /在途开发委托转人工.*文档／调研规则不受影响/);
  assert.deepEqual(ui.writes(), []);
  await click(ui.view(), '确认停用');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: saveAction, payload: { expected_version: 2, confirm: true, enabled: false } }]);
  assert.match(text(ui.view()), /已停用 · 第 3 版/);
});

test('a stale version or scope drops the preview, reloads, and never retries the write automatically', async () => {
  const newChoice = { ...choices[0], confirmationToken: 'e'.repeat(64), operations: ['更新归档前的模板'],
    coverage: [...choices[0].coverage, 'src/archived-templates'] };
  let attempts = 0;
  const ui = setup({ workspace: active, respond: ({ action, payload }, state) => {
    if (action !== saveAction) return;
    if (++attempts > 1) return recordWorkspacePolicy(state, payload);
    state.workspace = { ...state.workspace, version: 3 };
    state.catalog = [newChoice, choices[1]];
    return fault(409, '授权范围已变化');
  } });
  await ui.open();
  edit(ui, '可观察的通过条件', '过时的草稿要求');
  click(ui.view(), '检查授权变更');
  await click(ui.view(), '确认保存新版本');
  assert.deepEqual(ui.actions(), ['policy', readAction, saveAction, readAction]);
  assert.equal(ui.writes()[0].payload.expected_version, 2);
  assert.equal(ui.writes()[0].payload.hard_rules[0].expect, '过时的草稿要求');
  assert.deepEqual(ui.writes()[0].payload.selected_scopes, [{ id: choices[0].id, token: choices[0].confirmationToken }]);
  assert.match(text(ui.view()), /规则或所选范围已变化.*再次确认.*已启用 · 第 3 版/);
  assert.equal(control(ui.view(), '可观察的通过条件').props.value, defaults[0].expect);
  assert.equal(button(ui.view(), '确认保存新版本'), undefined);
  assert.deepEqual(ui.refreshes, []);
  edit(ui, '可观察的通过条件', '仅调整验证措辞');
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /已授权业务声明发生变化/);
  assert.match(text(ui.view()), /原覆盖范围： src\/templates.*现覆盖范围： src\/templates src\/archived-templates/);
  assert.equal(button(ui.view(), '确认保存新版本'), undefined);
  assert.equal(ui.writes().length, 1);
  // A checkbox toggle is not the explicit acknowledgement of the scope change.
  edit(ui, newChoice.label, false);
  edit(ui, newChoice.label, true);
  click(ui.view(), '检查授权变更');
  assert.equal(button(ui.view(), '确认保存新版本'), undefined);
  click(ui.view(), '核对并采用新范围…');
  assert.equal(ui.writes().length, 1);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /重新授权：对照原范围.*原允许操作： 更新现有模板 校验草稿.*本次覆盖范围： src\/templates src\/archived-templates.*仅调整验证措辞/);
  await click(ui.view(), '确认保存新版本');
  assert.equal(ui.writes()[1].payload.expected_version, 3);
  assert.deepEqual(ui.writes()[1].payload.selected_scopes, [{ id: newChoice.id, token: newChoice.confirmationToken,
    previous_token: choices[0].confirmationToken }]);
  assert.equal(ui.state.workspace.approvedScopes[0].confirmationToken, newChoice.confirmationToken);
});

test('identical business labels are distinguished by both project location and chain identity', async () => {
  const first = choices[0];
  const otherRepo = { ...first, id: '3'.repeat(64), location: 'inspection-staging', confirmationToken: 'c'.repeat(64) };
  const otherChain = { ...first, id: '4'.repeat(64), chainId: 'templates-alt', coverage: ['src/templates-alt'], confirmationToken: 'd'.repeat(64) };
  const ui = setup({ catalog: [first, otherRepo, otherChain], respond: ({ action, payload }, state) => {
    if (action === saveAction) return recordWorkspacePolicy(state, payload);
  } });
  await ui.open();
  edit(ui, '启用功能开发委托评审', true);
  const names = Array.from(elements(ui.view())).filter((node) => node.type === 'label' && text(node).includes(first.label)).map(text);
  assert.equal(new Set(names).size, 3);
  assert.match(names[0], /位置： 子目录： "inspection".*链路标识： templates/);
  assert.match(names[1], /位置： 子目录： "inspection-staging"/);
  assert.match(names[2], /位置： 子目录： "inspection".*链路标识： templates-alt/);
  edit(ui, names[2], true);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /位置： 子目录： "inspection".*业务链路： 模板编辑 链路标识： templates-alt.*src\/templates-alt/);
  assert.doesNotMatch(text(ui.view()), /位置： 子目录： "inspection-staging"/);
  await click(ui.view(), '确认启用');
  assert.deepEqual(ui.writes()[0].payload.selected_scopes, [{ id: otherChain.id, token: otherChain.confirmationToken }]);
});

test('the root label cannot collide with any subdirectory name in selection or confirmation', async () => {
  const top = { ...choices[0], location: '.' };
  const nested = { ...top, id: '5'.repeat(64), confirmationToken: 'd'.repeat(64), location: '工作区根目录' };
  const spaces = { ...top, id: '6'.repeat(64), confirmationToken: 'e'.repeat(64), location: '巡检  台' };
  const invisible = { ...top, id: '7'.repeat(64), confirmationToken: 'f'.repeat(64), location: '巡检台\u034f' };
  const ui = setup({ catalog: [top, nested, spaces, invisible], respond: ({ action, payload }, state) => {
    if (action === saveAction) return recordWorkspacePolicy(state, payload);
  } });
  await ui.open();
  edit(ui, '启用功能开发委托评审', true);
  const labels = Array.from(elements(ui.view())).filter((node) => node.type === 'label' && text(node).includes(top.label)).map(text);
  assert.match(labels[0], /位置： 根目录（\.）/);
  assert.match(labels[1], /位置： 子目录： "工作区根目录"/);
  assert.match(labels[2], /位置： 子目录： "巡检  台"/);
  assert.match(labels[3], /位置： 子目录： "巡检台\\u\{34f\}"/);
  const quotedPath = Array.from(elements(ui.view())).find((node) => node.type === 'bdi' && text(node) === '"巡检  台"');
  assert.equal(quotedPath.props.style.whiteSpace, 'pre-wrap');
  edit(ui, labels[0], true);
  edit(ui, labels[1], true);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /位置： 根目录（\.）.*位置： 子目录： "工作区根目录"/);
  click(ui.view(), '取消确认');
  edit(ui, labels[0], false);
  click(ui.view(), '检查授权变更');
  assert.doesNotMatch(text(ui.view()), /位置： 根目录（\.）/);
  await click(ui.view(), '确认启用');
  assert.deepEqual(ui.writes()[0].payload.selected_scopes, [{ id: nested.id, token: nested.confirmationToken }]);
});

test('individual authorization facts preserve item boundaries after an exact scope change', async () => {
  const old = { ...choices[0], coverage: ['templates、templatesExtra'], manualPaths: ['permissions、privacy'], operations: ['校验、同步'] };
  const updated = { ...old, confirmationToken: 'f'.repeat(64), coverage: ['templates', 'templatesExtra'],
    manualPaths: ['permissions', 'privacy'], operations: ['校验', '同步'] };
  const ui = setup({ workspace: { ...active, approvedScopes: [old] }, catalog: [updated] });
  const items = (label) => {
    const nodes = [...elements(ui.view())];
    const fact = nodes.find((node) => node.type === 'div' && node.children[0]?.type === 'b' && text(node.children[0]) === label);
    assert.ok(fact, `Missing fact: ${label}`);
    return [...elements(fact)].filter((node) => node.type === 'li').map(text);
  };
  await ui.open();
  assert.match(text(ui.view()), /已保存授权仍按旧范围/);
  assert.deepEqual(items('原覆盖范围：'), ['templates、templatesExtra']);
  assert.deepEqual(items('现覆盖范围：'), ['templates', 'templatesExtra']);
  click(ui.view(), '核对并采用新范围…');
  click(ui.view(), '检查授权变更');
  assert.deepEqual(items('原允许操作：'), ['校验、同步']);
  assert.deepEqual(items('允许操作：'), ['校验', '同步']);
  assert.deepEqual(items('原人工路径：'), ['permissions、privacy']);
  assert.deepEqual(items('本次人工路径：'), ['permissions', 'privacy']);
  assert.deepEqual(items('本次覆盖范围：'), ['templates', 'templatesExtra']);
  assert.deepEqual(ui.writes(), []);
});

test('only the old host unsupported-action response opens protocol compatibility', async () => {
  const ui = setup({ respond: ({ action }) => {
    if (action === readAction) return fault(400, '不支持此委托规则操作。');
  } });
  await ui.open();
  assert.deepEqual(ui.actions(), ['policy', readAction, 'development_policy']);
  assert.match(text(ui.view()), /此宿主不支持工作区简版.*仓库相对路径/);
  assert.doesNotMatch(text(ui.view()), /授权项目业务链路/);
  assert.deepEqual(ui.writes(), []);
});

test('authentication and unrelated errors never fall back or state that review is disabled', async () => {
  for (const [status, code] of [[401, 'delegated-review/unknown-operation'], [403, 'delegated-review/unknown-operation'], [400, 'not-an-action-error']]) {
    const ui = setup({ workspace: active, respond: ({ action }) => {
      if (action === readAction) return fault(status, '不支持此委托规则操作。', code);
    } });
    await ui.open();
    assert.match(text(ui.view()), /当前启用状态未知/);
    assert.doesNotMatch(text(ui.view()), /未启用（默认）|已停用|原按需求规则/);
    assert.deepEqual(ui.actions(), ['policy', readAction]);
  }
  const deniedWrite = setup({ workspace: active, respond: ({ action }) => {
    if (action === saveAction) return fault(403, 'Owner required');
  } });
  await deniedWrite.open();
  click(deniedWrite.view(), '检查授权变更');
  await click(deniedWrite.view(), '确认保存新版本');
  assert.match(text(deniedWrite.view()), /当前启用状态未知/);
  assert.deepEqual(deniedWrite.actions(), ['policy', readAction, saveAction]);
});

test('saved legacy rules require explicit opening, save on the legacy route, and need separate confirmation to migrate', async () => {
  const ui = setup({ workspace: legacyView, respond: ({ action, payload }, state) => {
    if (action === saveAction) return recordWorkspacePolicy(state, payload);
    if (action !== 'set_development_policy') return;
    state.legacy = { ...state.legacy, version: payload.expected_version + 1,
      hardRules: payload.hard_rules.map((rule) => ({ ...rule, id: 'H1', required: true })) };
    state.workspace = { ...state.workspace, version: state.legacy.version, hardRules: state.legacy.hardRules };
    return ok({ policy: state.legacy });
  } });
  await ui.open();
  assert.match(text(ui.view()), /当前启用的是原按需求规则.*不会自动切换/);
  assert.doesNotMatch(text(ui.view()), /仓库相对路径|保留旧巡检需求必过条件/);
  assert.deepEqual(ui.actions(), ['policy', readAction]);
  assert.deepEqual(ui.writes(), []);
  await click(ui.view(), '原按需求规则');
  assert.equal(ui.actions().at(-1), 'development_policy');
  assert.equal(control(ui.view(), '仓库相对路径').props.value, '.');
  assert.equal(control(ui.view(), '可观察的通过条件').props.value, '保留旧巡检需求必过条件');
  edit(ui, '可观察的通过条件', '核对旧规则回归结果');
  click(ui.view(), '检查规则变更');
  assert.match(text(ui.view()), /旧巡检流程.*原模板业务.*app\/templates.*核对旧规则回归结果/);
  assert.deepEqual(ui.writes(), []);
  await click(ui.view(), '确认保存新版本');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: 'set_development_policy', payload: { expected_version: 4, confirm: true, enabled: true,
    requirement_ids: [requirement.id], types: ['feature'], expected_scopes: [{ id: requirement.id, token: reqScope.token }],
    reviewer_session_ids: ['reviewer'], hard_rules: [{ expect: '核对旧规则回归结果', evidence: 'tests' }],
    development_scopes: initialLegacy.developmentScopes } }]);
  assert.equal(ui.actions().at(-1), 'development_policy');
  await click(ui.view(), '返回工作区规则');
  assert.equal(ui.actions().at(-1), readAction);
  assert.equal(control(ui.view(), choices[1].label).props.checked, false);
  edit(ui, choices[1].label, true);
  click(ui.view(), '检查授权变更');
  assert.match(text(ui.view()), /确认保存会改用本工作区授权.*原按需求规则不再作为当前规则.*值班台/);
  assert.equal(ui.writes().length, 1);
  await click(ui.view(), '确认改用工作区规则');
  assert.deepEqual(ui.writes()[1], { workspaceId, action: saveAction, payload: { expected_version: 5, confirm: true, enabled: true,
    selected_scopes: [{ id: choices[1].id, token: choices[1].confirmationToken }], hard_rules: defaults } });
  assert.equal(button(ui.view(), '原按需求规则'), undefined);
  assert.equal(ui.actions().at(-1), readAction);
});

test('the workspace switch can stop an effective legacy version without opening or rewriting legacy scope', async () => {
  const ui = setup({ workspace: legacyView, catalog: [], respond: ({ action, payload }, state) => {
    if (action === saveAction) return recordWorkspacePolicy(state, payload);
  } });
  await ui.open();
  edit(ui, '启用功能开发委托评审', false);
  click(ui.view(), '检查授权变更');
  await click(ui.view(), '确认停用');
  assert.deepEqual(ui.actions(), ['policy', readAction, saveAction, readAction]);
  assert.deepEqual(ui.writes(), [{ workspaceId, action: saveAction, payload: { expected_version: 4, confirm: true, enabled: false } }]);
});

test('whole-function review retains the project and chain preview and confirms the current unit token', async () => {
  const withOperations = { ...unit, operations: [{ chainId: 'template', names: ['校验', '同步'] }, { chainId: 'schedule', names: ['编排'] }],
    previousScope: { version: 1, impact: unit.impact, chainIds: unit.chainIds, memberIds: unit.memberIds, verificationPlan: unit.verificationPlan,
      operations: [{ chainId: 'template', names: ['校验、同步'] }, { chainId: 'schedule', names: ['编排'] }] } };
  const ui = setup({ workspace: active, initialUnits: [withOperations], respond: ({ action, payload }, state) => {
    if (action !== 'decide_development_unit') return;
    state.units = [{ ...unit, expectedToken: 'd'.repeat(64), choice: payload.choice }];
    return ok({ unit: state.units[0] });
  } });
  await ui.open();
  edit(ui, choices[1].label, true);
  assert.equal(button(ui.view(), '允许委托评审…').props.disabled, true);
  await click(ui.view(), '放弃修改并重读规则');
  click(ui.view(), '允许委托评审…');
  assert.match(text(ui.view()), /核对整功能选择.*巡检台.*位置： 子目录： "inspection".*修改模板时同步轮班.*模板编辑（template）.*轮班编排（schedule）.*轮班验证.*保存失败不触发同步.*此选择不是验收/);
  const operationItems = (label) => {
    const group = [...elements(ui.view())].find((node) => node.type === 'div' && node.children[0]?.type === 'b' && text(node.children[0]) === label);
    assert.ok(group, `Missing whole-function operation group: ${label}`);
    return [...elements(group)].filter((node) => node.type === 'li').map(text);
  };
  assert.deepEqual(operationItems('原操作：'), ['校验、同步', '编排']);
  assert.deepEqual(operationItems('本次操作：'), ['校验', '同步', '编排']);
  assert.deepEqual(ui.writes(), []);
  await click(ui.view(), '确认允许委托');
  assert.deepEqual(ui.writes(), [{ workspaceId, action: 'decide_development_unit', payload: {
    primaryTaskId: unit.primaryTaskId, expectedToken: unit.expectedToken, choice: 'delegate', confirm: true } }]);
  assert.equal(ui.actions().at(-1), readAction);
  assert.match(text(ui.view()), /已允许本版委托/);
  const detail = ui.api.DelegatedReviewDetails({ task: { status: 'review', delegatedReview: { state: 'queued', lane: 'development',
    dispatchReasonLabel: '工作区内评审席位已满' } } });
  assert.match(text(detail), /评审派发.*工作区内评审席位已满/);
});
