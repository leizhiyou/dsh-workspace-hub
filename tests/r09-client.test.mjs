import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

// Existing client tests use the module factory without mounting a page. Here
// the element objects are only assertions on component output and callbacks.
function client(fetch = () => { throw new Error('unexpected HTTP request'); }) {
  let factory;
  const hooks = [];
  let nextHook = 0;
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = nextHook++;
      if (!(i in hooks)) hooks[i] = initial;
      return [hooks[i], (value) => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value; }];
    },
    useRef(initial) {
      const i = nextHook++;
      if (!(i in hooks)) hooks[i] = { current: initial };
      return hooks[i];
    },
    useEffect(effect) { effect(); },
  };
  vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { factory = def.factory; } } }, AbortController, Blob, TextDecoder, fetch });
  return { api: factory((name) => { assert.equal(name, 'react'); return React; }).__test,
    render(Component, props) { nextHook = 0; return Component(props); } };
}

const expand = new Set(['AcceptanceConsensusNote', 'AcceptanceReceipt', 'AcceptanceStepsNote', 'Chip', 'ConsensusBindingText',
  'EvidenceLines', 'IncompleteChecklistNote', 'ReadableLines', 'ResultDeliveryDisclosure', 'ResultFields', 'StatusText']);
function text(node) {
  if (node == null || node === false) return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join(' ');
  if (expand.has(node.type?.name)) return text(node.type({ ...node.props, children: node.children }));
  return text(node.children);
}
function find(node, predicate) {
  if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
  if (node && typeof node === 'object') return predicate(node) ? node : find(node.children, predicate);
  return undefined;
}
const plain = (value) => JSON.parse(JSON.stringify(value));

const workspaceId = 'test-workspace';
const review = {
  id: 'T-fixture', title: '隔离的验收测试', status: 'review',
  result: { submissionVersion: 3, summary: '本稿结果摘要', keyPoints: '本稿关键点', changes: '改动详情', tests: '提交时的证据',
    nextSteps: '后续建议详情', submittedAt: '2027-01-01T00:00:00.000Z',
    lateEvidence: [{ id: 'EV-1', content: '后补不绑定' }] },
  acceptanceSteps: [
    { id: 's1', action: '已确认操作', expect: '成功', done: true },
    { id: 's2', action: '第二项操作', expect: '看到第二项' },
    { id: 's3', action: '第三项操作', expect: '看到第三项' },
  ],
  checklist: [{ id: 'c1', text: '非人工验收检查项', done: false }],
};

test('versioned acceptance captures exact remaining IDs and resists changes to set, version, workspace or state', () => {
  const { api } = client();
  const task = structuredClone(review);
  const snapshot = api.captureAcceptanceSnapshot(task, workspaceId);
  assert.deepEqual(plain(api.acceptanceRequestOf(snapshot)), {
    id: task.id, expected_submission_version: 3, bulk_confirm_remaining: true, expected_remaining_step_ids: ['s2', 's3'],
  });
  assert.equal(api.acceptanceSnapshotMatches({ ...task, acceptanceSteps: task.acceptanceSteps.toReversed() }, workspaceId, snapshot), true);
  task.acceptanceSteps[1].done = true;
  task.acceptanceSteps[0].done = false;
  // Same count, different IDs; a count-only guard would let this pass.
  assert.equal(api.acceptanceSnapshotMatches(task, workspaceId, snapshot), false);
  assert.deepEqual(plain(snapshot.remainingStepIds), ['s2', 's3']);
  assert.equal(api.acceptanceSnapshotMatches({ ...review, result: { submissionVersion: 4 } }, workspaceId, snapshot), false);
  assert.equal(api.acceptanceSnapshotMatches(review, 'another-workspace', snapshot), false);
  assert.equal(api.acceptanceSnapshotMatches({ ...review, archivedAt: 'recorded' }, workspaceId, snapshot), false);
  assert.equal(api.acceptanceSnapshotMatches({ ...review, status: 'in_progress' }, workspaceId, snapshot), false);
});

test('the shared dialog submits a single explicit action and stays disabled once a displayed snapshot becomes stale', async () => {
  const { api, render } = client();
  const actions = [];
  const props = { workspaceId, snapshot: api.captureAcceptanceSnapshot(review, workspaceId),
    act: async (action, payload) => { actions.push([action, plain(payload)]); return { ok: true }; }, onClose() {} };
  const first = render(api.TaskAcceptanceDialog, { ...props, task: review });
  assert.equal(first.type.name, 'ConfirmDialog');
  assert.equal(first.props.confirmLabel, '确认剩余 2 项并验收');
  assert.equal(first.props.cancelLabel, '返回核对');
  assert.match(text(first), /第二项操作.*看到第二项/);
  assert.match(text(first), /非人工验收检查项/);
  assert.doesNotMatch(text(first), /已确认操作|提交时的证据|后补不绑定/);
  assert.equal(await first.props.onConfirm(), true);
  assert.deepEqual(actions, [['task.accept', { id: review.id, expected_submission_version: 3, bulk_confirm_remaining: true, expected_remaining_step_ids: ['s2', 's3'] }]]);

  const changed = render(api.TaskAcceptanceDialog, { ...props, task: { ...review, acceptanceSteps: review.acceptanceSteps.slice(0, 2) } });
  assert.equal(changed.props.confirmDisabled, true);
  assert.match(text(changed), /请返回核对，再打开验收确认/);
  const restored = render(api.TaskAcceptanceDialog, { ...props, task: review });
  assert.equal(restored.props.confirmDisabled, true);
  assert.equal(await restored.props.onConfirm(), false);
  assert.equal(actions.length, 1);
});

test('an authoritative conflict disables the same dialog without waiting for a state refresh', async () => {
  const { api, render } = client();
  const props = { task: review, workspaceId, snapshot: api.captureAcceptanceSnapshot(review, workspaceId),
    act: async (action, payload, message, onFailure) => { onFailure({ status: 409 }); return null; } };
  assert.equal(await render(api.TaskAcceptanceDialog, props).props.onConfirm(), false);
  assert.equal(render(api.TaskAcceptanceDialog, props).props.confirmDisabled, true);
});

test('zero remaining is one confirmation, legacy versions never bulk, archived and unverifiable records stay blocked', () => {
  for (const task of [{ ...review, acceptanceSteps: [] }, { ...review, acceptanceSteps: review.acceptanceSteps.map((s) => ({ ...s, done: true })) },
    { ...review, result: { ...review.result, submissionVersion: null } }]) {
    const { api, render } = client();
    const snapshot = api.captureAcceptanceSnapshot(task, workspaceId);
    const dialog = render(api.TaskAcceptanceDialog, { task, workspaceId, snapshot });
    assert.equal(dialog.props.confirmLabel, '确认验收并归集');
    assert.deepEqual(plain(api.acceptanceRequestOf(snapshot)), {
      id: task.id, expected_submission_version: task.result.submissionVersion,
      ...(task.result.submissionVersion === null ? {} : { expected_remaining_step_ids: [] }),
    });
    if (task.result.submissionVersion === null) assert.match(text(dialog), /不能批量确认.*逐项核对/);
  }
  for (const task of [{ ...review, archivedAt: 'recorded' }, { ...review, consensus: { required: true } },
    { ...review, acceptanceSteps: [{ id: 's2' }, { id: 's2' }] }]) {
    const { api, render } = client();
    const dialog = render(api.TaskAcceptanceDialog, { task, workspaceId, snapshot: api.captureAcceptanceSnapshot(task, workspaceId) });
    assert.equal(dialog.props.confirmDisabled, true);
  }
});

test('current delivery and historical result/evidence are visibly different across task states', () => {
  const { api } = client();
  const current = api.TaskDeliverySection({ task: review, workspaceId });
  assert.match(text(current), /本次交付.*第 3 稿.*待验收/);
  assert.match(text(current), /本稿结果摘要.*本稿关键点.*改动详情.*后续建议详情/);
  assert.match(text(current), /查看提交时验证证据.*核对验收步骤（剩余 2 项）/);
  assert.doesNotMatch(text(current), /提交时的证据|后补不绑定/);
  assert.equal(find(current, (n) => n.type?.name === 'VersionedArtifacts').props.submissionVersion, 3);
  const old = { submissionVersion: 2, summary: '旧版本摘要', tests: '旧版证据' };
  for (const status of ['in_progress', 'blocked', 'failed', 'cancelled', 'unclaimed']) {
    const task = { ...review, status, evidenceHistory: [old] };
    const noCurrent = api.TaskDeliverySection({ task, workspaceId });
    assert.match(text(noCurrent), /没有当前提交/);
    assert.doesNotMatch(text(noCurrent), /本稿结果摘要|核对验收步骤/);
    assert.equal(api.currentSubmissionOf(task), null);
    assert.match(text(api.SubmissionHistorySection({ task, workspaceId })), /历史交付（2）.*本稿结果摘要.*旧版本摘要/);
    const evidence = text(api.AutomationEvidenceSection({ task, onAddLate() {} }));
    assert.match(evidence, /历史验证.*提交时的证据.*旧版证据/);
    assert.doesNotMatch(evidence, /绑定当前提交|补录验证证据…/);
    const artifacts = find(noCurrent, (n) => n.type?.name === 'VersionedArtifacts');
    if (status === 'in_progress' || status === 'blocked') {
      assert.equal(artifacts?.props.view, 'draft');
      assert.equal(artifacts?.props.writable, status === 'in_progress');
    } else {
      assert.equal(artifacts, undefined);
    }
  }
});

test('a blocked task shows its reason and the authorized draft area, without assuming a current submission', () => {
  const { api } = client();
  const task = { ...review, status: 'blocked', blocked: { reason: '等待样本文件确认' } };
  const delivery = api.TaskDeliverySection({ task, workspaceId });
  assert.match(text(delivery), /阻塞原因.*等待样本文件确认/);
  const artifacts = find(delivery, (node) => node.type?.name === 'VersionedArtifacts');
  assert.equal(artifacts?.props.view, 'draft');
  assert.equal(artifacts?.props.writable, false);
  assert.doesNotMatch(text(delivery), /本稿结果摘要|核对验收步骤/);
  assert.equal(find(api.TaskDeliverySection({ task: { ...task, archivedAt: 'archived' }, workspaceId }),
    (node) => node.type?.name === 'VersionedArtifacts'), undefined);
});

test('done shows only a matching explicit user receipt and never derives one from completedAt', () => {
  const { api } = client();
  const receipt = { source: 'user', actorLabel: '实际验收人', at: '2027-01-01T01:00:00.000Z', submissionVersion: 3 };
  const task = { ...review, status: 'done', archivedAt: 'saved', acceptanceReceipt: receipt };
  assert.equal(api.currentAcceptanceReceiptOf(task), receipt);
  assert.match(text(api.TaskDeliverySection({ task, workspaceId })), /已归档.*用户验收回执.*实际验收人/);
  for (const invalid of [undefined, { ...receipt, submissionVersion: 2 }, { ...receipt, source: 'agent' }, { ...receipt, at: 'invalid' }]) {
    const legacy = { ...task, completedAt: receipt.at, acceptanceReceipt: invalid };
    assert.equal(api.currentAcceptanceReceiptOf(legacy), null);
    assert.match(text(api.TaskDeliverySection({ task: legacy, workspaceId })), /未记录本次提交的用户验收回执/);
  }
  const legacyAcceptedNow = { ...task, result: {}, acceptanceReceipt: { ...receipt, submissionVersion: null } };
  assert.equal(api.currentAcceptanceReceiptOf(legacyAcceptedNow), legacyAcceptedNow.acceptanceReceipt);
});

test('a committed accept with no view keeps raw history and renders the receipt instead of offering another accept', () => {
  const { api, render } = client();
  const submissions = [{ submissionVersion: 2, summary: '完整历史' }];
  const previous = { workspaceId, state: { tasks: [{ ...review, submissions }, { id: 'another' }] } };
  const receipt = { source: 'user', actorLabel: '你', at: '2027-01-01T01:00:00.000Z', submissionVersion: 3 };
  const response = { result: { task: { ...review, status: 'done', acceptanceReceipt: receipt }, warnings: ['清理记录未保存'] } };
  const data = api.applyWorkspaceActionResponse(previous, response, 'task.accept', workspaceId);
  assert.equal(data.state.tasks[0].status, 'done');
  assert.equal(data.state.tasks[0].submissions, submissions);
  assert.equal(data.state.tasks[1], previous.state.tasks[1]);
  assert.equal(api.currentAcceptanceReceiptOf(data.state.tasks[0]), receipt);
  const detail = render(api.TaskDetail, { task: data.state.tasks[0], state: {}, workspaceId, sessions: [], modules: [], agentStatus: {} });
  const evidence = find(detail, (node) => node.type?.name === 'AutomationEvidenceSection');
  assert.equal(typeof evidence.props.onAddLate, 'function');
  assert.equal(find(detail, (node) => node.type === 'button' && text(node) === '验收并归集'), undefined);
  assert.match(api.taskActionSuccessMessage('task.accept', '已验收并归集', response), /已验收并归集.*清理记录未保存/s);
  const later = { ...review, result: { submissionVersion: 4 } };
  const laterState = { workspaceId, state: { tasks: [later] } };
  assert.equal(api.applyWorkspaceActionResponse(laterState, response, 'task.accept', workspaceId).state.tasks[0], later);
  assert.equal(api.applyWorkspaceActionResponse(laterState, response, 'task.accept', 'different-workspace'), laterState);
});

test('blocked or archived detail exposes recovery controls instead of submit or accept', () => {
  for (const [variant, action] of [[{ status: 'blocked' }, '解除阻塞'], [{ archivedAt: 'saved' }, '恢复任务']]) {
    const { api, render } = client();
    const task = { ...review, ...variant };
    const detail = render(api.TaskDetail, { task, state: {}, workspaceId, sessions: [], modules: [], agentStatus: {} });
    assert.ok(find(detail, (node) => node.type === 'button' && text(node) === action));
    assert.equal(find(detail, (node) => node.type === 'button' && ['验收并归集', '提交结果…', '退回修改…'].includes(text(node))), undefined);
    const check = find(detail, (node) => node.props?.role === 'checkbox');
    assert.equal(check.props.disabled, true);
  }
});

test('optional disclosure and artifact selection match the Host shape, not deployment evidence', () => {
  const { api } = client();
  assert.deepEqual(plain(api.taskSubmissionExtras({ notDelivered: '  ', releaseDeclaration: 'unknown' }, [])), {});
  const picked = [{ id: 'ART-1', draft_version: 4 }];
  const disclosure = { notDelivered: '未交付报表  ', unverified: '未在实机运行', releaseDeclaration: 'deployed', unrelated: true };
  assert.deepEqual(plain(api.taskSubmissionExtras(disclosure, picked)), {
    result_delivery_disclosure: { notDelivered: '未交付报表', unverified: '未在实机运行', releaseDeclaration: 'deployed' }, artifact_selection: picked,
  });
  const result = text(api.ResultFields({ result: { ...review.result, deliveryDisclosure: disclosure }, task: review }));
  assert.match(result, /未交付报表.*未在实机运行.*提交方声明，不是部署证据/);
  assert.doesNotMatch(result, /提交时的证据/);
  assert.equal(api.artifactDraftSelectionMatches(picked, [{ id: 'ART-1', draftVersion: 4 }]), true);
  assert.equal(api.artifactDraftSelectionMatches(picked, [{ id: 'ART-1', draftVersion: 5 }]), false);
  assert.match(api.taskActionSuccessMessage('task.accept', '已验收并归集', { warnings: ['清理未完成'] }), /已验收并归集.*已保存.*清理未完成/s);
});

test('absent, partial and legacy submitted disclosure states show what is not recorded', () => {
  const { api } = client();
  const missing = text(api.TaskDeliverySection({ task: review, workspaceId }));
  assert.match(missing, /未交付\s+未记录.*未验证\s+未记录.*发布情况未记录/);
  assert.doesNotMatch(missing, /未部署 \/ 发布|已声明部署 \/ 发布/);

  const partial = text(api.ResultFields({ result: { ...review.result, deliveryDisclosure: { notDelivered: '不含外部报表' } }, task: review }));
  assert.match(partial, /未交付\s+不含外部报表.*未验证\s+未记录.*发布情况未记录/);
  assert.doesNotMatch(partial, /未交付\s+未记录/);

  const declared = text(api.ResultFields({ result: { ...review.result, deliveryDisclosure: { releaseDeclaration: 'not_deployed' } }, task: review }));
  assert.match(declared, /未交付\s+未记录.*未验证\s+未记录.*未部署 \/ 发布.*提交方声明，不是部署证据/);
  assert.doesNotMatch(declared, /发布情况未记录/);

  const legacy = text(api.ResultFields({ result: { summary: '旧记录，无披露字段' }, task: review, historical: true }));
  assert.match(legacy, /旧记录，无披露字段.*未交付\s+未记录.*未验证\s+未记录.*发布情况未记录/);
  const draft = text(api.TaskDeliverySection({ task: { ...review, status: 'in_progress' }, workspaceId }));
  assert.doesNotMatch(draft, /交付范围与声明|发布情况未记录/);
});

const draft = { workspaceId, taskId: review.id, view: 'draft' };
const submitted = { ...draft, view: 'submission', submissionVersion: 3 };
const item = { id: 'ART-1', name: '审核报告.txt', kind: 'file', draftVersion: 4, size: 3, mediaType: 'text/plain',
  capabilities: { preview: true, download: true, location: true, locate: false, revoke: true } };

test('read-only draft rows keep authorized reads but do not expose draft mutations', () => {
  const { api, render } = client();
  const row = render(api.ArtifactRow, { item, scope: draft, writable: false });
  assert.match(text(row), /查看草稿.*下载.*查看位置/);
  assert.doesNotMatch(text(row), /刷新草稿|移除草稿|随本次提交|撤销访问/);
});

test('artifact registration and list operations carry only the explicit source, scope and displayed version', async () => {
  const requests = [];
  const { api } = client(async (url, options) => {
    requests.push({ url, options });
    return Response.json({ ok: true, view: 'submission', submissionVersion: 3, items: [item] });
  });
  const fields = { path: ' report.txt ', repository: '', commit: '', name: '', purpose: ' 核对格式 ' };
  assert.deepEqual(plain(api.artifactRegistrationDetails({ ...fields, kind: 'file' })), {
    source: { kind: 'file', path: 'report.txt' }, purpose: '核对格式',
  });
  assert.equal(api.artifactRegistrationDetails({ ...fields, kind: 'git', commit: 'abc123' }), null);
  assert.deepEqual(plain(api.artifactRegistrationDetails({ ...fields, kind: 'git', commit: 'F'.repeat(40), repository: ' repo ' })), {
    source: { kind: 'git', path: 'report.txt', commit: 'f'.repeat(40), repository: 'repo' }, purpose: '核对格式',
  });
  assert.deepEqual(plain(api.artifactAddress(draft, item)), { taskId: review.id, view: 'draft', artifactId: 'ART-1', draftVersion: 4 });
  assert.deepEqual(plain(api.artifactAddress(submitted, item)), { taskId: review.id, view: 'submission', artifactId: 'ART-1', submissionVersion: 3 });
  assert.equal((await api.fetchArtifactList(submitted)).items.length, 1);
  await assert.rejects(api.fetchArtifactList({ ...submitted, submissionVersion: 2 }), { status: 409 });
  assert.equal(requests[0].url, '/workspace-hub-6b1e/artifacts');
  assert.equal(requests[0].options.headers['x-workspace-hub'], '1');
  assert.deepEqual(JSON.parse(requests[0].options.body), { workspaceId, action: 'list', payload: { taskId: review.id, view: 'submission', submissionVersion: 3 } });

  const legacy = client(async () => Response.json({ ok: true, view: 'submission', submissionVersion: null, items: [item] })).api;
  assert.equal((await legacy.fetchArtifactList({ ...submitted, submissionVersion: null })).items.length, 0);
});

test('artifact content reads the exact version bytes through authenticated attachment and rejects oversize or mismatched content', async () => {
  const requests = [];
  const { api } = client(async (url, options) => {
    requests.push({ url, options });
    return new Response(new Uint8Array([65, 66, 67]), { headers: { 'content-type': 'application/octet-stream' } });
  });
  assert.deepEqual(Array.from(await api.fetchArtifactBytes(submitted, item)), [65, 66, 67]);
  assert.equal(requests[0].url, '/workspace-hub-6b1e/artifacts/content');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers['x-workspace-hub'], '1');
  assert.equal(requests[0].options.cache, 'no-store');
  assert.equal(requests[0].options.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(requests[0].options.body), { workspaceId, payload: { taskId: review.id, artifactId: 'ART-1', view: 'submission', submissionVersion: 3 } });
  await assert.rejects(api.fetchArtifactBytes(submitted, { ...item, size: 2 }), /超过所列大小/);
  await assert.rejects(api.fetchArtifactBytes(submitted, { ...item, size: 4 }), /大小不匹配/);
  const denied = client(async () => new Response('internal detail', { status: 403 })).api;
  await assert.rejects(denied.fetchArtifactBytes(submitted, item), { status: 403 });
});

test('preview is bounded, rejects active formats, requires raster signatures and treats text as text', () => {
  const { api } = client();
  for (const mediaType of ['text/html', 'image/svg+xml', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']) {
    assert.equal(api.artifactPreviewKind({ ...item, mediaType }), null);
  }
  assert.equal(api.artifactPreviewKind({ ...item, size: 128 * 1024 + 1 }), null);
  assert.equal(api.artifactPreviewKind({ ...item, size: 8 * 1024 * 1024 + 1, mediaType: 'image/png' }), null);
  assert.equal(api.artifactPreviewKind({ ...item, capabilities: { preview: false } }), null);
  assert.throws(() => api.artifactPreviewValue({ ...item, mediaType: 'image/png' }, new Uint8Array([65, 66, 67])), /栅格格式/);
  assert.throws(() => api.artifactPreviewValue(item, new Uint8Array([255, 255, 255])), /encoded data/);
  const markup = '<button>不应呈现为按钮</button>';
  const bytes = new TextEncoder().encode(markup);
  assert.deepEqual(plain(api.artifactPreviewValue({ ...item, size: bytes.length }, bytes)), { kind: 'text', text: markup });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(api.artifactPreviewValue({ ...item, mediaType: 'image/png', size: 8 }, png).blob.type, 'image/png');
  assert.equal(api.artifactDownloadName('C:\\unrelated\\审核报告.txt'), '审核报告.txt');
});

test('artifact action availability is scoped and a denial never implies absence or exposes a server path', () => {
  const { api, render } = client();
  const saved = render(api.ArtifactRow, { item, scope: submitted });
  assert.match(text(saved), /打开本版.*下载.*查看位置.*撤销访问/);
  assert.doesNotMatch(text(saved), /本机定位|刷新草稿|移除草稿/);
  const readonly = render(api.ArtifactRow, { item, scope: draft });
  assert.match(text(readonly), /查看草稿/);
  assert.doesNotMatch(text(readonly), /刷新草稿|移除草稿/);
  const writable = render(api.ArtifactRow, { item, scope: draft, writable: true });
  assert.match(text(writable), /刷新草稿.*移除草稿/);
  const denied = api.artifactErrorMessage('list', { status: 403, message: 'C:\\private\\artifact-storage\\1' });
  assert.equal(denied, api.artifactErrorMessage('list', { status: 404 }));
  assert.doesNotMatch(denied, /private|不存在|没有/);
  const panel = render(api.ArtifactInventoryPanel, { scope: submitted, inventory: { error: denied, items: [] } });
  assert.match(text(panel), /无法访问产物/);
  assert.doesNotMatch(text(panel), /本版没有/);
});

test('draft refresh and confirmed revocation address the same displayed versions and request a reload', async () => {
  const requests = [];
  const { api, render } = client(async (url, options) => {
    requests.push(JSON.parse(options.body));
    return Response.json({ ok: true });
  });
  const notes = [];
  const onChanged = (message) => notes.push(message);
  const button = (tree, label) => find(tree, (node) => node.type === 'button' && text(node) === label);
  const draftRow = render(api.ArtifactRow, { item, scope: draft, writable: true, onChanged });
  assert.equal(await button(draftRow, '刷新草稿').props.onClick(), true);
  const savedProps = { item, scope: submitted, onChanged };
  button(render(api.ArtifactRow, savedProps), '撤销访问…').props.onClick();
  assert.equal(requests.length, 1);
  const confirm = find(render(api.ArtifactRow, savedProps), (node) => node.type?.name === 'ConfirmDialog');
  assert.match(text(confirm), /所有提交版本.*不会删除已经下载或保存的副本/);
  assert.equal(await confirm.props.onConfirm(), true);
  assert.deepEqual(requests, [
    { workspaceId, action: 'refresh', payload: { taskId: review.id, view: 'draft', artifactId: item.id, draftVersion: 4 } },
    { workspaceId, action: 'revoke', payload: { taskId: review.id, view: 'submission', artifactId: item.id, submissionVersion: 3 } },
  ]);
  assert.equal(notes.length, 2);
});
