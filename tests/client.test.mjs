import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { normalizeSharedNoteFormat } from '../host/note-format.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Normalize line endings so the same assertions pass on both LF and CRLF checkouts.
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8').replace(/\r\n?/g, '\n');
let loaded = null;
const sandbox = {
  window: { __ModuleLoader__: { load(def) { loaded = def; } } },
  console,
};
vm.runInNewContext(source, sandbox, { filename: 'client.js' });
let hookValue = null;
const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useState: (initial) => {
    const value = hookValue === null ? initial : hookValue;
    return [value, (next) => { hookValue = typeof next === 'function' ? next(value) : next; }];
  },
};
const plugin = loaded.factory((name) => {
  if (name === 'react') return fakeReact;
  throw new Error('unexpected client require: ' + name);
});
const test = plugin.__test || {};

let passed = 0;
let failed = 0;
function check(name, condition, extra) {
  if (condition) {
    passed += 1;
    console.log('PASS', name);
  } else {
    failed += 1;
    console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}
function textOf(node) {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node.type === 'function') {
    try {
      const children = Array.isArray(node.children) ? (node.children.length === 1 ? node.children[0] : node.children) : node.children;
      return textOf(node.type({ ...(node.props || {}), children }));
    } catch (error) {
      // Components that need a React dispatcher fall back to their unexpanded children.
    }
  }
  return textOf(node.children);
}
function findElement(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findElement(item, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  return findElement(node.children, predicate);
}
function countElements(node, predicate) {
  if (!node || typeof node !== 'object') return 0;
  if (Array.isArray(node)) return node.reduce((sum, item) => sum + countElements(item, predicate), 0);
  return (predicate(node) ? 1 : 0) + countElements(node.children, predicate);
}

check('client exports its slot plugin shape and pure test hooks', Array.isArray(plugin.inject) && typeof plugin.apply === 'function' && typeof test.sessionLinkDisplay === 'function');
check('client registers a shared shell.overlay toast layer', /ctx\.slots\.inject\('shell\.overlay'/.test(source) && /id: 'workspace-hub-toast'/.test(source) && /function WhToastOverlay/.test(source));
check('toast layer is fixed at the top-center and click-through in both contexts', /\.wh-toast-layer \{ position: fixed; top: 64px; left: 50%;/.test(source) && /\.wh-toast-layer\.hub \{ top: 112px; \}/.test(source) && /\.wh-toast \{ pointer-events: none;/.test(source));
check('task page and session panel call the shared toast with their area', /showWhToast\(text, isError, 'hub'\)/.test(source) && /showWhToast\(text, isError, 'session'\)/.test(source));
check('bottom-anchored toasts were removed', !/wh-tab-toast/.test(source) && !/\.wh-toast \{ position: absolute; right: 20px; bottom: 18px/.test(source));

const activeLink = test.sessionLinkDisplay({ relation: 'executing', targetType: 'task' }, { status: 'in_progress' });
check('an active task link still reads 执行中', activeLink.label === '执行中' && activeLink.ended === false, activeLink);
const doneLink = test.sessionLinkDisplay({ relation: 'executing', targetType: 'task' }, { status: 'done', archivedAt: '2026-12-31T00:00:00Z' });
check('a done and archived task link reads 曾任执行者', doneLink.label === '曾任执行者' && doneLink.ended === true && doneLink.tone === 'muted', doneLink);
const cancelledLink = test.sessionLinkDisplay({ relation: 'executing', targetType: 'task' }, { status: 'cancelled' });
check('a cancelled task link also ends the execution role', cancelledLink.label === '曾任执行者' && cancelledLink.ended === true, cancelledLink);
const referenceLink = test.sessionLinkDisplay({ relation: 'reference', targetType: 'task' }, { status: 'done', archivedAt: 'x' });
check('a read-only reference keeps its own label', referenceLink.label === '只读引用' && referenceLink.ended === false, referenceLink);

const referenceState = {
  requirements: [{ id: 'R-01', title: '整理数据备份流程', status: 'done' }],
  tasks: [{ id: 'T-07', title: '把旧备份迁移到新流程', status: 'done', archivedAt: 'x' }],
  memories: [{ id: 'W-01', title: '备份前先验证恢复', kind: 'convention', status: 'active' }],
  taskMemories: [{ id: 'TM-01', title: '迁移过程笔记', taskId: 'T-07' }],
  sessionMemories: [{ id: 'SM-01', sessionId: 'session-a', kind: 'note', content: '检查导出文件时发现的细节' }],
  modules: [{ id: 'M-01', name: '存储' }],
};
const refs = test.collectMentionedObjects(
  '请参考 R-01 的目标，结合 T-07 的结果，再按 W-01、TM-01、SM-01、M-01 处理；R-01 重复出现，R-99 不存在。',
  referenceState,
);
check('mentioned ids are de-duplicated in order', refs.map((r) => r.id).join(',') === 'R-01,T-07,W-01,TM-01,SM-01,M-01,R-99', refs.map((r) => r.id));
check('requirement and task references carry titles and statuses', refs[0].title === '整理数据备份流程' && refs[0].status === '已完成' && refs[0].action === 'req'
  && refs[1].title === '把旧备份迁移到新流程' && refs[1].status === '已完成 · 已归档' && refs[1].action === 'task', refs.slice(0, 2));
check('memory, task-memory, session-memory and module references are readable', refs[2].title === '备份前先验证恢复' && refs[2].action === 'memory'
  && refs[3].title === '迁移过程笔记' && refs[3].action === 'tm'
  && refs[4].action === 'session' && refs[4].target === 'session-a'
  && refs[5].title === '存储' && refs[5].status === '生效中', refs.slice(2, 6));
check('a missing reference is shown instead of silently dropped', refs[6].id === 'R-99' && refs[6].title === '未找到对应需求' && refs[6].action === null, refs[6]);

const structured = '任务目标\n\n1. 先备份现有数据\n2. 再升级数据库\n\n背景描述\n这次改动会扩大任务中心的输入范围。\n\n功能描述：\n- 支持多选任务\n- 支持批量恢复';
const blocks = test.parseDescriptionBlocks(structured);
check('description headings and numbered items become structured blocks', blocks.length === 6
  && blocks[0].type === 'heading' && blocks[0].text === '任务目标'
  && blocks[1].type === 'list' && blocks[1].start === 1 && blocks[1].items.join('|') === '先备份现有数据|再升级数据库'
  && blocks[2].text === '背景描述'
  && blocks[3].type === 'paragraph' && blocks[3].text === '这次改动会扩大任务中心的输入范围。'
  && blocks[4].text === '功能描述'
  && blocks[5].type === 'list' && blocks[5].items.join('|') === '支持多选任务|支持批量恢复', blocks);
const numberedFromThree = test.parseDescriptionBlocks('3. 第三点\n4. 第四点');
check('an ordered list keeps its starting number', numberedFromThree.length === 1 && numberedFromThree[0].start === 3 && numberedFromThree[0].items.length === 2, numberedFromThree);
const plain = test.parseDescriptionBlocks('这是一段普通的任务说明，不需要列表。');
check('a plain paragraph stays a paragraph', plain.length === 1 && plain[0].type === 'paragraph', plain);
const numberedColon = test.parseDescriptionBlocks('1. 功能点一：\n2. 功能点二：');
check('a numbered line ending in a colon is still a list item, not a heading', numberedColon.length === 1 && numberedColon[0].type === 'list' && numberedColon[0].items.length === 2, numberedColon);

const nested = '## 决定\n1. 先识别会话\n   1.1 被邀请方判断是否需要协同\n      1.1.1 接受前不展示共享笔记\n2. 直接加入作为快路径\n   2.1 只用于用户明确指定';
const nestedBlocks = test.parseDescriptionBlocks(nested);
const nestedList = nestedBlocks[1];
check('explicit 1 / 1.1 / 1.1.1 numbering becomes a three-level tree', nestedBlocks.length === 2 && nestedBlocks[0].text === '决定'
  && nestedList.type === 'list' && nestedList.start === 1
  && nestedList.nodes.length === 2 && nestedList.nodes[0].children.length === 1
  && nestedList.nodes[0].children[0].children.length === 1
  && nestedList.nodes[0].children[0].children[0].text === '接受前不展示共享笔记'
  && nestedList.nodes[1].children.length === 1, nestedBlocks);
check('the flat items list keeps every nested point in reading order', nestedList.items.join('|') === '先识别会话|被邀请方判断是否需要协同|接受前不展示共享笔记|直接加入作为快路径|只用于用户明确指定', nestedList.items);
const nestedRendered = test.StructuredDescription({ text: nested });
const nestedListCount = countElements(nestedRendered, (node) => node.type === 'ol' && node.props.className === 'wh-desc-list');
check('the renderer nests ordered lists across three levels and shows full hierarchical numbers', nestedListCount === 4
  && textOf(nestedRendered).includes('1.先识别会话') && textOf(nestedRendered).includes('1.1.被邀请方判断是否需要协同') && textOf(nestedRendered).includes('1.1.1.接受前不展示共享笔记'), { count: nestedListCount, text: textOf(nestedRendered) });

const indented = test.parseDescriptionBlocks('- 第一条\n  - 子条\n    - 孙条\n- 第二条');
check('indented bullets normalize to a three-level numbered tree', indented.length === 1 && indented[0].start === 1
  && indented[0].nodes.length === 2 && indented[0].nodes[0].children[0].children[0].text === '孙条'
  && indented[0].items.join('|') === '第一条|子条|孙条|第二条', indented);
const mixedTree = test.parseDescriptionBlocks('3. 第三点\n   3.1 子项\n4. 第四点');
const mixedRendered = test.StructuredDescription({ text: '3. 第三点\n   3.1 子项\n4. 第四点' });
check('nested lists respect a starting number and blank hierarchy is not invented', mixedTree[0].nodes[0].children.length === 1 && textOf(mixedRendered).includes('3.第三点') && textOf(mixedRendered).includes('3.1.子项') && textOf(mixedRendered).includes('4.第四点'), { tree: mixedTree, text: textOf(mixedRendered) });
const oldPlainText = '旧的决策记录仍是一段纯文本，不包含任何编号。';
const oldPlainBlocks = test.parseDescriptionBlocks(oldPlainText);
check('legacy plain-text memories remain a readable paragraph', oldPlainBlocks.length === 1 && oldPlainBlocks[0].type === 'paragraph' && oldPlainBlocks[0].text === oldPlainText, oldPlainBlocks);

check('every project-memory kind has a type-specific writing hint and template', ['convention', 'decision', 'architecture', 'pitfall', 'summary'].every((kind) => Boolean(test.MEMORY_TYPE_HINTS[kind]) && Boolean(test.MEMORY_TYPE_PLACEHOLDERS[kind]))
  && test.MEMORY_TYPE_HINTS.decision.includes('决定') && test.MEMORY_TYPE_HINTS.decision.includes('原因') && test.MEMORY_TYPE_HINTS.decision.includes('影响与边界')
  && test.MEMORY_TYPE_PLACEHOLDERS.decision.includes('1.1.1'), test.MEMORY_TYPE_HINTS);

hookValue = null;
const longMemoryText = '## 决定\n1. ' + '先识别相关会话并说明协同范围。'.repeat(8) + '\n   1.1 ' + '被邀请方判断是否需要协同。'.repeat(6) + '\n## 原因\n1. 先确认协作意愿，避免直接暴露共享笔记。';
const memoryLongProps = { text: longMemoryText, collapsible: true };
const collapsedMemory = test.MemoryStructuredText(memoryLongProps);
const memoryExpand = findElement(collapsedMemory, (node) => node.type === 'button' && textOf(node) === '展开全文');
check('a long project memory collapses behind an expand control without dropping content', Boolean(memoryExpand) && Boolean(findElement(collapsedMemory, (node) => node.props && String(node.props.className || '').includes('collapsed')))
  && Boolean(findElement(collapsedMemory, (node) => node.type === test.StructuredDescription && node.props.text === longMemoryText)), textOf(collapsedMemory));
let prevented = false;
memoryExpand.props.onClick({ stopPropagation() {}, preventDefault() { prevented = true; } });
const expandedMemory = test.MemoryStructuredText(memoryLongProps);
check('expanding project memory shows the same structured text and a collapse control', prevented && !findElement(expandedMemory, (node) => node.props && String(node.props.className || '').includes('collapsed')) && Boolean(findElement(expandedMemory, (node) => node.type === 'button' && textOf(node) === '收起')), textOf(expandedMemory));
hookValue = null;
const shortMemory = test.MemoryStructuredText({ text: '简单记忆，一段话即可。', collapsible: true });
check('a short legacy memory needs no expand control and still renders as structured text', !findElement(shortMemory, (node) => node.type === 'button') && Boolean(findElement(shortMemory, (node) => node.type === test.StructuredDescription && node.props.text === '简单记忆，一段话即可。')));

const structuredSummary = '本轮概要\n1. 任务「整理导出日志字段说明」已提交，当前状态：待验收。\n\n关键点\n1. 日志保留事件时间与会话编号。\n\n下一步\n1. 等待验收。';
const summaryBlocks = test.parseDescriptionBlocks(structuredSummary);
check('memory section headings and numbered points parse into blocks', summaryBlocks.length === 6
  && summaryBlocks[0].type === 'heading' && summaryBlocks[0].text === '本轮概要'
  && summaryBlocks[1].type === 'list' && summaryBlocks[2].text === '关键点'
  && summaryBlocks[3].type === 'list' && summaryBlocks[4].text === '下一步'
  && summaryBlocks[5].type === 'list', summaryBlocks);
check('a legacy summary title falls back to its linked task', test.sessionMemoryTitle({ kind: 'summary', content: '会话摘要候选（由系统整理）' }, { title: '整理导出日志的字段说明' }) === '任务摘要：整理导出日志的字段说明');
check('a memory without a stored title derives one from its first sentence', test.sessionMemoryTitle({ kind: 'finding', content: '结论：导出前需要检查必填字段。\n依据：缺字段会导致下游失败。' }) === '结论：导出前需要检查必填字段');
check('a stored title takes precedence over derived titles', test.sessionMemoryTitle({ kind: 'summary', title: '日志字段说明落点', content: '其它内容' }, { title: '整理导出日志的字段说明' }) === '日志字段说明落点');
const summaryPreview = test.sessionMemoryPreview(structuredSummary, 200);
check('the card preview starts with the key point, not the section heading', summaryPreview.startsWith('任务「整理导出日志字段说明」已提交') && !summaryPreview.startsWith('本轮概要'), summaryPreview);
const legacyPreview = test.sessionMemoryPreview('会话摘要候选（由系统整理，供本会话决定是否共享或提议）\n会话：旧会话\n本会话私有笔记：\n- 决策：保留事件时间。\n关联任务：\n- 「旧任务」：待验收', 200);
check('the preview of a legacy auto summary skips its generic preamble', legacyPreview.startsWith('决策：保留事件时间') && !legacyPreview.includes('会话摘要候选'), legacyPreview);
check('multi-section or long memories collapse, simple notes do not', test.sessionMemoryIsLong(structuredSummary) && !test.sessionMemoryIsLong('一段简短的私有发现。') && test.sessionMemoryIsLong('字'.repeat(261)));

hookValue = null;
const cardMemory = { id: 'SM-TEST', kind: 'summary', title: '任务摘要：整理导出日志字段说明', content: structuredSummary, autoSummary: true };
const cardProps = { memory: cardMemory, task: null, meta: [], actions: [] };
const collapsedCard = test.SessionMemoryCard(cardProps);
const previewNode = findElement(collapsedCard, (node) => node.props && node.props.className === 'wh-mem-preview');
const expandNode = findElement(collapsedCard, (node) => node.type === 'button' && textOf(node) === '展开全文');
check('a long memory card renders a title, a short preview and an expand control', textOf(collapsedCard).includes('任务摘要：整理导出日志字段说明') && Boolean(previewNode) && textOf(previewNode).startsWith('任务「整理导出日志字段说明」已提交') && Boolean(expandNode) && !findElement(collapsedCard, (node) => node.props && node.props.text === structuredSummary), textOf(collapsedCard));
expandNode.props.onClick();
const expandedCard = test.SessionMemoryCard(cardProps);
const bodyNode = findElement(expandedCard, (node) => node.props && node.props.text === structuredSummary);
const collapseNode = findElement(expandedCard, (node) => node.type === 'button' && textOf(node) === '收起全文');
check('expanding the card renders the structured body and a collapse control', Boolean(bodyNode) && Boolean(collapseNode) && !findElement(expandedCard, (node) => node.props && node.props.className === 'wh-mem-preview'), textOf(expandedCard));

check('shared-note helpers preserve legacy visibility and derive sources for old records', test.taskNoteVisibility({}) === 'visible'
  && test.taskNoteSource({}) === 'ai'
  && test.taskNoteSource({ fromSessionMemoryId: 'SM-1' }) === 'shared-memory'
  && test.taskNoteSource({ authorRole: 'collaborator' }) === 'collaborator'
  && test.taskNoteSource({ authorRole: 'user' }) === 'user'
  && test.taskNoteVisibility({ visibility: 'pending' }) === 'pending' && test.taskNoteVisibility({ visibility: 'unknown' }) === 'visible');
check('shared-note status/source labels cover visible, pending, confirmed, hidden and fallback', test.TASK_NOTE_VIS.pending.label === '待确认' && test.TASK_NOTE_VIS.confirmed.label === '已确认' && test.TASK_NOTE_VIS.hidden.label === '不共享' && test.TASK_NOTE_SRC['submit-fallback'] === '提交兜底' && test.TASK_NOTE_SRC.ai === 'AI 主动');
check('shared note cards show TN ids and memory ids use a clearly visible badge', source.includes("title: '共享笔记编号' }, n.id)")
  && source.includes("title: '会话私有记忆编号'")
  && source.includes('.wh-mem-id { font-family: var(--wh-mono); font-size: 10px; color: var(--wh-text2); background: var(--wh-soft); border: 1px solid var(--wh-line);'));
check('task detail and inbox source expose shared-note review controls', /task\.confirm_note/.test(source) && /task\.reject_note/.test(source) && /'note-review'/.test(source) && /待确认共享笔记/.test(source) && /已确认共享笔记/.test(source));

const collabState = {
  requirements: [{ id: 'R-1', title: '协同需求', sourceSessionId: 's1' }],
  tasks: [
    {
      id: 'T-1', title: '主任务', status: 'in_progress', requirementId: 'R-1', sourceSessionId: 's1',
      executor: { sessionId: 's1' }, collaborators: [],
      collaborationInvites: [
        { id: 'INV-1', sessionId: 's2', status: 'pending', reason: '需要一起核对', invitedAt: '2026-01-02T00:00:00Z' },
        { id: 'INV-2', sessionId: 's2', status: 'declined', reason: '旧邀请', responseReason: '排期不匹配' },
      ],
      collaborationWatches: [{ id: 'CW-1', sessionId: 's3', status: 'watching', reason: '等执行者' }],
    },
    { id: 'T-2', title: '同需求任务', status: 'in_progress', requirementId: 'R-1', executor: { sessionId: 's4' }, collaborators: [] },
    { id: 'T-9', title: '已归档任务', status: 'done', archivedAt: '2026-01-03T00:00:00Z', requirementId: 'R-1', collaborationInvites: [{ id: 'INV-9', sessionId: 's2', status: 'pending' }] },
  ],
  sessionRecords: [
    { id: 's1', title: '发起会话', updatedAt: '2026-01-01T00:00:00Z' },
    { id: 's2', title: '受邀会话', updatedAt: '2026-01-02T00:00:00Z' },
    { id: 's3', title: '待协同会话', updatedAt: '2026-01-02T00:00:00Z' },
    { id: 's4', title: '同需求会话', updatedAt: '2026-01-02T00:00:00Z' },
    { id: 's5', title: '普通会话', updatedAt: '2026-01-02T00:00:00Z' },
  ],
  sessionLinks: [
    { sessionId: 's2', targetType: 'task', targetId: 'T-1', relation: 'reference', active: true },
    { sessionId: 's4', targetType: 'requirement', targetId: 'R-1', relation: 'executing', active: true },
  ],
};
const collabSessions = collabState.sessionRecords.map((s) => ({ id: s.id, title: s.title }));
const candidates = test.collaborationCandidateList(collabState, collabState.tasks[0], collabSessions);
const candOf = (id) => candidates.find((c) => c.sessionId === id);
check('collaboration candidates carry related-session reasons and current invite state', candOf('s2')?.status === 'invited' && candOf('s2')?.inviteId === 'INV-1' && candOf('s2')?.reasons.includes('已显式关联任务 T-1')
  && candOf('s3')?.status === 'watching' && candOf('s3')?.watchId === 'CW-1'
  && candOf('s4')?.status === 'available' && candOf('s4')?.reasons.some((r) => r.includes('同一需求') || r.includes('同需求任务'))
  && candOf('s5')?.status === 'available' && candOf('s5')?.reasons.includes('同工作区会话')
  && !candOf('s1'), candidates);
check('pending invite and watch helpers only surface active records for the target session', test.collaborationPendingForSession(collabState, 's2').length === 1
  && test.collaborationPendingForSession(collabState, 's2')[0].invite.id === 'INV-1'
  && test.collaborationWatchingForSession(collabState, 's3').length === 1
  && test.collaborationWatchingForSession(collabState, 's2').length === 0
  && test.taskPendingInvites(collabState.tasks[0]).length === 1 && test.taskWatchingWatches(collabState.tasks[0]).length === 1);
check('collaboration status labels distinguish pending, accepted and ended states', test.COLLAB_INVITE_STATUS.pending.label === '待回复' && test.COLLAB_INVITE_STATUS.declined.label === '已拒绝' && test.COLLAB_INVITE_STATUS.left.label === '已退出' && test.COLLAB_WATCH_STATUS.watching.label === '待协同' && test.COLLAB_WATCH_STATUS.cancelled.label === '已取消');
const inviteHistory = test.collaborationInviteHistory({ collaborationInvites: [
  { id: 'INV-2', sessionId: 's2', status: 'pending', invitedAt: '2026-01-04T00:00:00Z' },
  { id: 'INV-1', sessionId: 's2', status: 'accepted', acceptedMode: 'invite', invitedAt: '2026-01-01T00:00:00Z', respondedAt: '2026-01-03T00:00:00Z' },
  { id: 'INV-3', sessionId: 's3', status: 'declined', invitedAt: '2026-01-02T00:00:00Z', respondedAt: '2026-01-02T01:00:00Z' },
] });
check('invite history keeps accepted invites, excludes pending ones and sorts by latest response', inviteHistory.length === 2 && inviteHistory[0].id === 'INV-1' && inviteHistory[0].status === 'accepted' && inviteHistory[1].id === 'INV-3', inviteHistory.map((i) => i.id));
check('task detail renders invite history with inviter, invitee, reason and accepted outcome', /collaborationInviteHistory\(task\)/.test(source)
  && /'邀请记录'/.test(source) && /'邀请人：'/.test(source) && /被邀请人：/.test(source) && /'原因：'/.test(source)
  && /'接受邀请，成为协作者'/.test(source) && /'直接加入，成为协作者'/.test(source)
  && /'由 ' \+ inviter \+ ' 邀请加入'/.test(source) && /'由 ' \+ inviter \+ ' 直接加入'/.test(source)
  && /' · 说明：'/.test(source));
check('inviter and registrar names prefer current session titles over stored short labels', /const sessionNameOf = \(id, fallback\)/.test(source)
  && /label !== shortId\(id\)/.test(source) && /sessionNameOf\(inv\.invitedBy, inv\.invitedByLabel\)/.test(source)
  && /sessionNameOf\(invite\.invitedBy, invite\.invitedByLabel\)/.test(source) && /sessionNameOf\(w\.createdBy, w\.createdByLabel\)/.test(source));

check('ended tasks and requirements are history while active targets stay current', test.sessionLinkHistory({ targetType: 'task' }, { status: 'done' }) && test.sessionLinkHistory({ targetType: 'task' }, { status: 'failed' }) && test.sessionLinkHistory({ targetType: 'requirement' }, { status: 'cancelled' }) && test.sessionLinkHistory({ targetType: 'task' }, { status: 'active', archivedAt: 'x' }) && test.sessionLinkHistory({ targetType: 'task' }, null) && !test.sessionLinkHistory({ targetType: 'task' }, { status: 'in_progress' }) && !test.sessionLinkHistory({ targetType: 'requirement' }, { status: 'active' }));
const linkIdx = {
  taskMap: new Map([
    ['T-1', { id: 'T-1', title: '进行中的任务', status: 'in_progress', archivedAt: null }],
    ['T-2', { id: 'T-2', title: '已归档的任务', status: 'done', archivedAt: 'x' }],
    ['T-3', { id: 'T-3', title: '失败的任务', status: 'failed', archivedAt: null }],
  ]),
  reqMap: new Map([
    ['R-1', { id: 'R-1', title: '进行中的需求', status: 'active', archivedAt: null }],
    ['R-2', { id: 'R-2', title: '已完成的需求', status: 'done', archivedAt: null }],
    ['R-3', { id: 'R-3', title: '已归档的需求', status: 'active', archivedAt: 'x' }],
  ]),
};
const linkRows = [
  { id: 's1', targetType: 'task', targetId: 'T-1', relation: 'executing', createdAt: '2026-01-01T00:00:01Z' },
  { id: 's2', targetType: 'requirement', targetId: 'R-1', relation: 'created', createdAt: '2026-01-01T00:00:02Z' },
  { id: 's3', targetType: 'task', targetId: 'T-2', relation: 'executing', createdAt: '2026-01-01T00:00:03Z' },
  { id: 's4', targetType: 'task', targetId: 'T-3', relation: 'executing', createdAt: '2026-01-01T00:00:04Z' },
  { id: 's5', targetType: 'requirement', targetId: 'R-2', relation: 'created', createdAt: '2026-01-01T00:00:05Z' },
  { id: 's6', targetType: 'requirement', targetId: 'R-3', relation: 'created', createdAt: '2026-01-01T00:00:06Z' },
];
hookValue = null;
const foldedLinks = test.SessionLinks({ links: linkRows, idx: linkIdx, openTask: () => {}, openReq: () => {} });
const foldedText = textOf(foldedLinks);
const historyToggle = findElement(foldedLinks, (node) => node.type === 'button' && /历史关联 4 项/.test(textOf(node)));
check('session links show titles for current work and collapse older relations', foldedText.includes('进行中的任务') && foldedText.includes('进行中的需求') && !foldedText.includes('已归档的任务') && Boolean(historyToggle), foldedText);
historyToggle.props.onClick();
const openedLinks = textOf(test.SessionLinks({ links: linkRows, idx: linkIdx, openTask: () => {}, openReq: () => {} }));
check('expanding history shows ended tasks and requirements with titles', ['已归档的任务', '失败的任务', '已完成的需求', '已归档的需求'].every((title) => openedLinks.includes(title)) && openedLinks.includes('收起历史关联'), openedLinks);
check('empty worktree fields are no longer rendered', !/未绑定分支/.test(source) && !/未绑定 worktree/.test(source));

check('batch helpers accept only terminal unarchived tasks for archive', test.canBulkArchiveTask({ status: 'done' }) && test.canBulkArchiveTask({ status: 'cancelled' }) && test.canBulkArchiveTask({ status: 'failed' }) && !test.canBulkArchiveTask({ status: 'in_progress' }) && !test.canBulkArchiveTask({ status: 'done', archivedAt: 'x' }));
check('batch helper accepts archived tasks for restore', test.canBulkRestoreTask({ archivedAt: 'x' }) && !test.canBulkRestoreTask({ archivedAt: null }));

const progressTask = {
  id: 'T-9', title: '协同进度任务', status: 'in_progress',
  collaborationSignals: [
    { id: 'SG-1', key: 'api-ready', title: '接口契约已确认', status: 'reached', reachedAt: '2026-01-03T00:00:00Z' },
    { id: 'SG-2', key: 'c-part', title: '回归用例就绪', status: 'pending' },
  ],
  collaborationWaits: [
    { id: 'WT-1', taskId: 'T-9', sessionId: 's1', mode: 'all', conditions: ['api-ready', 'c-part'], status: 'waiting', resumeHint: '拿到回归后继续' },
    { id: 'WT-2', taskId: 'T-9', sessionId: 's2', mode: 'any', conditions: ['api-ready'], status: 'satisfied', wakeError: '目标会话不可用' },
    { id: 'WT-3', taskId: 'T-9', sessionId: 's1', mode: 'any', conditions: ['c-part'], status: 'woken' },
  ],
};
const progressTaskArchived = { id: 'T-10', archivedAt: 'x', collaborationSignals: [{ key: 'x' }], collaborationWaits: [{ id: 'WT-9', sessionId: 's1', status: 'waiting' }] };
check('task progress helpers default old tasks to empty arrays and keep signal/wait records', test.taskProgressSignals({}).length === 0 && test.taskCollabWaits(null).length === 0
  && test.taskProgressSignals(progressTask).length === 2 && test.taskCollabWaits(progressTask)[0].id === 'WT-1');
check('wait status helper distinguishes waiting, definite failure, unconfirmed acceptance, woken and cancelled', test.collabWaitStatusInfo({ status: 'waiting' }).label === '等待中'
  && test.collabWaitStatusInfo({ status: 'satisfied' }).label === '待投递'
  && test.collabWaitStatusInfo({ status: 'satisfied', wakeOutcome: 'failed' }).label === '投递失败' && test.collabWaitStatusInfo({ status: 'satisfied', wakeOutcome: 'failed' }).tone === 'red'
  && test.collabWaitStatusInfo({ status: 'satisfied', wakeError: '旧记录' }).label === '接收待确认'
  && test.collabWaitStatusInfo({ status: 'woken' }).label === '已投递唤醒' && test.collabWaitStatusInfo({ status: 'woken' }).tone === 'purple'
  && test.COLLAB_WAIT_STATUS.cancelled.label === '已取消');
check('retry is offered only for known unsent waits or recoverable unconfirmed receipts',
  test.collabWakeCanRetry({ status: 'satisfied', wakeOutcome: 'failed' })
  && test.collabWakeCanRetry({ status: 'satisfied', wakeOutcome: 'unknown', wakeRetryable: true })
  && !test.collabWakeCanRetry({ status: 'satisfied', wakeOutcome: 'unknown', wakeRetryable: false })
  && !test.collabWakeCanRetry({ status: 'satisfied', wakeError: '旧记录' })
  && !test.collabWakeCanRetry({ status: 'cancelled', wakeOutcome: 'unknown', wakeRetryable: true }));
const waitCountFixture = [
  { id: 'W-1', status: 'waiting' },
  { id: 'W-2', status: 'satisfied' },
  { id: 'W-3', status: 'satisfied', wakeOutcome: 'failed', wakeError: '目标会话不可用' },
  { id: 'W-4', status: 'woken' },
  { id: 'W-5', status: 'cancelled' },
  { id: 'W-6', status: 'woken' },
  { id: 'W-7', status: 'satisfied', wakeOutcome: 'unknown' },
];
const waitCountsFixture = test.collabWaitCounts(waitCountFixture);
const progressStatsFixture = test.collabProgressStats(progressTask.collaborationSignals);
check('wait and progress counts match the separate status categories and do not count failures as woken',
  waitCountsFixture.waiting === 1 && waitCountsFixture.pending === 1 && waitCountsFixture.failed === 1 && waitCountsFixture.unknown === 1 && waitCountsFixture.woken === 2 && waitCountsFixture.cancelled === 1 && waitCountsFixture.total === 7
  && progressStatsFixture.total === 2 && progressStatsFixture.reached === 1 && progressStatsFixture.pending === 1,
  { waitCountsFixture, progressStatsFixture });
const waitsForS1 = test.collaborationWaitsForSession({ tasks: [progressTask, progressTaskArchived] }, 's1');
check('session wait helper surfaces only active waits for this session and excludes archived tasks and woken waits', waitsForS1.length === 1 && waitsForS1[0].wait.id === 'WT-1'
  && test.collaborationWaitsForSession({ tasks: [progressTask] }, 's2').length === 1 && test.collaborationWaitsForSession({ tasks: [progressTask] }, 's2')[0].wait.id === 'WT-2'
  && test.collaborationWaitsForSession({ tasks: [progressTask] }, 's3').length === 0, waitsForS1.map((row) => row.wait.id));
check('task detail renders progress points and waits with user controls for marking, retrying and cancelling', /'协作进度点'/.test(source) && /'协作等待'/.test(source)
  && /task\.signal_progress/.test(source) && /'标记到达（用户）'/.test(source) && /task\.retry_wake/.test(source) && /task\.cancel_wait/.test(source)
  && /不自动超时，卡住时由人工标记到达、重试或取消/.test(source) && /progressSignals\.slice\(0, 20\)/.test(source));
check('task detail shows collaboration summary only when used and links it to progress/wait blocks',
  /const collabSummaryNode = \(progressStats\.total > 0 \|\| waitCounts\.total > 0\)/.test(source)
  && /const progressBlock = progressSignals\.length > 0/.test(source) && /const waitsBlock = progressWaits\.length > 0/.test(source)
  && /'协作摘要'/.test(source) && /id: 'wh-task-progress'/.test(source) && /id: 'wh-task-waits'/.test(source)
  && /focusTaskSection\('wh-task-progress'\)/.test(source) && /focusTaskSection\('wh-task-waits'\)/.test(source)
  && /'进度点 ' \+ progressStats\.total \+ ' · 已到达 ' \+ progressStats\.reached/.test(source)
  && /collabWaitCountText\(waitCounts\)/.test(source) && source.includes("' · 接收待确认 ' + counts.unknown")
  && /collabSummaryNode,/.test(source));
check('progress point cards show owner, full condition, evidence, arrival details, waiters and permission hints',
  /'完整条件：' \+ \(\(signal && signal\.description\) \|\| '到达依据未记录'\)/.test(source)
  && /'到达凭据：' \+ \(reachedNote \|\| '未记录'\)/.test(source)
  && /'到达信息：' \+ reachedByLabel \+ ' · ' \+ reachedAtText/.test(source) && /'到达信息：尚未到达'/.test(source)
  && /'归属：' \+ ownerName/.test(source) && /'等待者：' \+ progressWaitersText/.test(source)
  && source.includes('协作者还需用户授权，且只能标记归属自己的进度点')
  && /progressActive && signal && !reached/.test(source));
check('wait cards show conditions, mode, times, attempts, resume hint, failure/cancel/woken semantics and scoped actions',
  /'模式：' \+ modeLabel/.test(source) && /'条件：' \+ progressConditionsText\(wait\)/.test(source)
  && /'登记时间：'/.test(source) && /'条件满足时间：'/.test(source) && /'投递时间：' \+ deliveryText/.test(source) && /'尝试次数：' \+ attempts \+ ' 次'/.test(source)
  && /'继续提示：' \+ \(wait\.resumeHint \|\| '未记录'\)/.test(source)
  && /'条件已满足、尚未成功投递；待投递不计入已投递唤醒。'/.test(source)
  && /'失败原因：' \+ wait\.wakeError/.test(source) && /'已投递不等于对方已继续执行。'/.test(source)
  && /'取消时间：'/.test(source) && /已取消不再投递、不能重试；取消不是自动超时。/.test(source)
  && /const canAct = !task\.archivedAt && \(waiting \|\| satisfied\)/.test(source)
  && /const canRetry = progressActive && collabWakeCanRetry\(wait\)/.test(source) && source.includes("act('task.retry_wake', { task_id: task.id, wait_id: wait.id })")
  && /!task\.archivedAt && \(woken \|\| cancelled\)/.test(source)
  && /'重试唤醒'/.test(source) && /'已投递唤醒后不能重试或取消。'/.test(source) && /'已取消，不能重试。'/.test(source)
  && source.includes('重试唤醒与取消等待限等待者本人、执行者或用户；已投递唤醒或已取消不能重试。'));
check('session panel renders a waiting card with retry and cancel actions for the waiting session', /const waitsForMe = collaborationWaitsForSession\(state, sessionId\)/.test(source)
  && /'本会话正在等待（'/.test(source) && /'取消等待'/.test(source) && /'重试唤醒'/.test(source) && source.includes("info.label + '：'")
  && /等待者本人、执行者或用户可重试唤醒或取消等待/.test(source) && /waitForMe/.test(source) === false);
check('both retry entry points display the host receipt rather than an unconditional success toast',
  (source.match(/action === 'task\.retry_wake' && res\?\.message\) showToast\(res\.message/g) || []).length === 2
  && !source.includes("'已重试唤醒'"));
check('manual shared-note input explains the T-47/T-49/T-50 style H2 groups, numbered topics and one short statement per numbered item',
  source.includes('共享笔记统一格式（参考 T-47/T-49/T-50）：用若干 `## 短分组标题` 分段')
  && source.includes('不要用 `###` 小节标题') && source.includes('不要写“记录（版本）”总标题再混排多个分组')
  && source.includes('每个 `1.` 或 `1.1` 只写一句短要点，不要把多句或分号连接的多件事塞进同一编号项'));

check('inbox message kind labels distinguish milestones, coordinator reports and requirement completion', test.INBOX_MESSAGE_KIND_LABEL['requirement-milestone'] === '任务里程碑'
  && test.INBOX_MESSAGE_KIND_LABEL['requirement-report'] === '协调汇报' && test.INBOX_MESSAGE_KIND_LABEL['requirement-complete'] === '需求收口'
  && test.INBOX_MESSAGE_KIND_LABEL['system-notice'] === '系统通知');
check('inbox has 待处理 / 汇报 tabs with unread counts and read/dismiss controls', /\[inboxTab, setInboxTab\] = React\.useState\('pending'\)/.test(source)
  && /'aria-label': '收件箱消息类型'/.test(source) && /renderInboxReports/.test(source) && /inbox\.mark_read/.test(source)
  && /inbox\.mark_all_read/.test(source) && /inbox\.dismiss/.test(source) && /'全部已读'/.test(source) && /'标为已读'/.test(source)
  && /'移出收件箱'/.test(source) && /关闭收件箱/.test(source) && /wh-inbox-unread-dot/.test(source) && /inboxUnreadCount/.test(source));
check('inbox badge and header count attention as pending items plus unread reports but display the two parts separately', /inbox\.attentionCount/.test(source)
  && /\(res\.inbox && \(res\.inbox\.attentionCount != null \? res\.inbox\.attentionCount : res\.inbox\.count\)\)/.test(source)
  && /inboxCount \+ ' 项待处理' \+ \(inboxUnreadCount > 0 \? ' · ' \+ inboxUnreadCount \+ ' 条未读汇报' : ''\)/.test(source));

// T-48: report reading, target selection, dismissed history and pending-state sync
check('inbox report target prefers the requirement for close/report messages and the task for task milestones',
  test.inboxReportTarget({ kind: 'requirement-complete', requirementId: 'R-2', taskId: 'T-9' })?.kind === 'requirement'
  && test.inboxReportTarget({ kind: 'requirement-report', requirementId: 'R-2', taskId: 'T-9' })?.kind === 'requirement'
  && test.inboxReportTarget({ kind: 'requirement-milestone', requirementId: 'R-2', taskId: 'T-9' })?.kind === 'task'
  && test.inboxReportTarget({ kind: 'system-notice', requirementId: 'R-2' })?.kind === 'requirement'
  && test.inboxReportTarget({ kind: 'system-notice' }) === null);
const t48State = { tasks: [{ id: 'T-9' }], requirements: [{ id: 'R-2' }] };
check('inbox report target availability checks the matching object type',
  test.inboxReportTargetExists(t48State, { kind: 'task', id: 'T-9' }) === true
  && test.inboxReportTargetExists(t48State, { kind: 'task', id: 'R-2' }) === false
  && test.inboxReportTargetExists(t48State, { kind: 'requirement', id: 'R-2' }) === true
  && test.inboxReportTargetExists(t48State, null) === false);
const snapshotLabels = ['requirement-complete', 'requirement-report', 'requirement-milestone', 'system-notice']
  .map((kind) => test.inboxReportSnapshotLabel({ kind, event: 'submitted' }));
check('inbox snapshot labels use report-time wording and never current-state wording', snapshotLabels.every((label) => label.startsWith('汇报时状态：') && !/当前/.test(label))
  && test.inboxReportSnapshotLabel({ kind: 'requirement-milestone', event: 'accepted' }).includes('已验收完成'), snapshotLabels);
check('inbox report full text uses the stored body before the summary fallback',
  test.inboxReportFullText({ body: '完整正文', summary: '摘要' }) === '完整正文' && test.inboxReportFullText({ summary: '只有摘要' }) === '只有摘要'
  && test.inboxReportFullText({}) === '（此汇报没有正文）');
const reportDetailSrc = source.slice(source.indexOf('const renderInboxReportDetail = () => {'), source.indexOf('const renderInboxPendingDetail = () => {'));
const reportCardSrc = source.slice(source.indexOf('const renderInboxReportCard = (message, dismissed) => {'), source.indexOf('const renderInboxReports = () => {'));
const pendingCardSrc = source.slice(source.indexOf('const renderInboxPending = () => {'), source.indexOf('const renderInboxReportCard = (message, dismissed) => {'));
check('inbox report UI keeps actions in the fixed detail header, removes the redundant read-full button, and shows full content by default',
  /renderInboxReportDetail/.test(source) && /wh-inbox-detail-head/.test(source) && /wh-inbox-detail-actions/.test(source)
  && !/'读全文'/.test(source) && !/readInboxReport/.test(source) && /'标为已读'/.test(reportDetailSrc)
  && /'查看关联对象 →'/.test(reportDetailSrc) && /'移出收件箱'/.test(reportDetailSrc)
  && /'已移出收件箱'/.test(reportDetailSrc) && /'汇报时进度'/.test(reportDetailSrc) && /inboxReportSnapshotLabel\(message\)/.test(reportDetailSrc)
  && /h\(MemoryStructuredText, \{ text: fullText, collapsible: false, sentenceReading: true \}\)/.test(reportDetailSrc)
  && /h\('div', \{ className: 'wh-inbox-detail-content', ref: inboxContentRef \}/.test(reportDetailSrc)
  && !/reportFullOpen/.test(source) && !/wh-inbox-preview/.test(source) && !/摘要预览/.test(source)
  && !/inboxReadFullId/.test(source)
  && /const selectInboxReport = \(message\) => \{/.test(source) && /const selectPendingItem = \(item\) => \{/.test(source)
  && /inbox\.dismiss/.test(source));
check('inbox report list stays compact with no summary or per-card action buttons',
  !/message\.summary/.test(reportCardSrc) && !/wh-inbox-report-actions/.test(reportCardSrc) && !/wh-btn/.test(reportCardSrc)
  && /onClick: \(\) => selectInboxReport\(message\)/.test(reportCardSrc)
  && /wh-inbox-history-tag/.test(reportCardSrc)
  && !/wh-inbox-report-actions/.test(pendingCardSrc) && !/wh-btn/.test(pendingCardSrc) && !/inboxPendingDetail/.test(pendingCardSrc)
  && /\.wh-inbox-list \{ width: 330px;/.test(source) && /\.wh-inbox-detail \{ flex: 1; min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; \}/.test(source)
  && /\.wh-inbox-detail-head \{ flex-shrink: 0;/.test(source) && /\.wh-inbox-detail-content \{ flex: 1; min-height: 0; overflow-y: auto;/.test(source));
check('inbox reading preserves list state and object navigation exposes a return path with scroll restoration',
  /inboxListRef/.test(source) && /scrollTop/.test(source) && /inboxReturn/.test(source) && /returnToInbox/.test(source)
  && /'← 返回汇报列表（保持原位）'/.test(source) && /openInboxReportObject/.test(source)
  && /setInboxReturn\(ret\)/.test(source) && /inboxRestoreRef/.test(source));
check('inbox dismissed history keeps read state and body available from dismissedMessages',
  /Array\.isArray\(inbox\.dismissedMessages\)/.test(source) && /asArray\(state\.inboxMessages\)/.test(source) && /renderInboxReportCard\(message, true\)/.test(source)
  && /已移出/.test(reportCardSrc) && /已移出收件箱，可继续回查/.test(reportDetailSrc));
check('inbox pending UI goes straight to acceptance steps, pending note controls or candidate detail',
  /renderInboxPendingDetail/.test(source) && /goToPending/.test(source)
  && /setTaskFocus\(\{ taskId: task\.id, target: 'note', noteId: pendingNote\.id, nonce: Date\.now\(\) \}\)/.test(source)
  && /setTaskFocus\(\{ taskId: task\.id, target: 'acceptance', nonce: Date\.now\(\) \}\)/.test(source)
  && /openMemory\(item\.memoryId, \{ openDetail: true \}\)/.test(source)
  && /'没有待处理事项'/.test(source) && /'待处理已清空'/.test(source)
  && /人工步骤已全部确认，待用户验收/.test(source) && /实际验收成功后才会移出待办/.test(source));
check('task detail exposes anchor/focus targets for inbox direct links',
  /id: 'wh-task-acceptance'/.test(source) && /id: 'wh-task-notes'/.test(source)
  && /id: 'wh-task-note-' \+ n\.id/.test(source) && /'data-note-action': 'confirm'/.test(source)
  && /id: label === '验收并归集' \? 'wh-task-accept-btn' : undefined/.test(source)
  && /document\.getElementById\('wh-task-acceptance'\)/.test(source) && /wh-task-note-/.test(source));
check('candidate todo opens the candidate detail on narrow memory layouts as well',
  /setMemoryDetailRequest\(opts && opts\.openDetail \? \{ key, nonce: Date\.now\(\) \} : null\)/.test(source)
  && /detailRequest: memoryDetailRequest/.test(source) && /detailRequest\.key !== selectedMemKey/.test(source)
  && /setMobileDetail\(true\)/.test(source));
check('inbox dialog supports keyboard escape, native buttons and an explicit narrow-screen back control',
  /'aria-modal': 'true'/.test(source) && /event\.key === 'Escape'/.test(source)
  && source.includes('ref: inboxPopRef') && source.includes('whTrapDialogTab(event, root)')
  && source.includes('document.addEventListener(\'keydown\', onKeyDown, true)')
  && source.includes('document.contains(previousFocus) ? previousFocus : inboxTriggerRef.current')
  && /wh-inbox-mobile-back/.test(source) && /@media \(max-width: 960px\)/.test(source)
  && /className: 'wh-inbox-split' \+ \(inboxMobilePane === 'detail' \? ' mobile-detail' : ''\)/.test(source));
check('inbox narrow detail focuses its back control and returning restores focus to the selected list item',
  source.includes('const backToInboxList = () =>')
  && source.includes("root.querySelector('.wh-inbox-detail .wh-inbox-mobile-back')")
  && source.includes("document.getElementById('wh-inbox-report-' + pending.messageId)")
  && source.includes('document.getElementById(inboxPendingDomId(pending.pendingKey))')
  && source.includes("if (!inboxOpen || inboxMobilePane !== 'list') return undefined;")
  && source.includes("if (!inboxOpen || inboxMobilePane !== 'detail') return undefined;"));
check('conversation task result cards label old unstructured evidence and use per-segment evidence tags',
  source.includes("!Number(card.submissionVersion) ? '验证记录（旧版混合）· 来源未分项' : '自动化验证证据 · 提交时记录'")
  && /h\(EvidenceLines, \{ text: card\.tests \}\)/.test(source)
  && /h\(EvidenceLines, \{ text: ev\.content \|\| '' \}\)/.test(source));
const pendingFallbackDetail = test.inboxPendingDetail({ kind: 'review' });
check('pending items expose a concrete handling hint even without server detail',
  test.inboxPendingKey({ kind: 'review', taskId: 'T-9' }) === 'review:T-9'
  && test.inboxPendingKey({ kind: 'note-review', taskId: 'T-9', noteIds: ['TN-1'] }) === 'note-review:T-9:TN-1'
  && /验收步骤/.test(pendingFallbackDetail) && test.inboxPendingDetail({ kind: 'candidate', detail: '自定义说明' }) === '自定义说明',
  pendingFallbackDetail);
const fallbackReviewAll = test.inboxPendingPresentation(
  { kind: 'review', taskId: 'T-9' },
  { tasks: [{ id: 'T-9', acceptanceSteps: [{ id: 's1', done: true }, { id: 's2', done: true }] }] },
);
const fallbackReviewPartial = test.inboxPendingPresentation(
  { kind: 'review', taskId: 'T-9' },
  { tasks: [{ id: 'T-9', acceptanceSteps: [{ id: 's1', done: true }, { id: 's2', done: false }] }] },
);
const serverReviewItem = test.inboxPendingPresentation(
  { kind: 'review', taskId: 'T-9', acceptanceDone: 2, acceptanceTotal: 2, acceptanceAllDone: true, detail: '人工步骤已全部确认，待用户验收。' },
  { tasks: [{ id: 'T-9', acceptanceSteps: [{ id: 's1', done: true }, { id: 's2', done: true }] }] },
);
check('inbox pending review presentation derives acceptance progress from task state when server fields are absent',
  fallbackReviewAll.detail === '人工步骤已全部确认，待用户验收。' && fallbackReviewAll.done === 2 && fallbackReviewAll.total === 2 && fallbackReviewAll.allDone === true
  && fallbackReviewPartial.detail === '还有 1 项人工验收步骤未确认。' && fallbackReviewPartial.done === 1 && fallbackReviewPartial.total === 2 && !fallbackReviewPartial.allDone
  && serverReviewItem.detail === '人工步骤已全部确认，待用户验收。' && serverReviewItem.allDone === true,
  { fallbackReviewAll, fallbackReviewPartial, serverReviewItem });
check('inbox UI tolerates an older host snapshot for dismissed history and refreshes after inbox-affecting actions',
  /Array\.isArray\(inbox\.dismissedMessages\)/.test(source) && /asArray\(state\.inboxMessages\)/.test(source)
  && /INBOX_SYNC_ACTIONS/.test(source) && /INBOX_SYNC_ACTIONS\.has\(action\)/.test(source)
  && /await refreshWorkspace\(\)/.test(source) && /Array\.isArray\(res\.inbox\.dismissedMessages\)/.test(source));
check('requirement detail shows and lets the user reassign the coordinating session', /coordinatorId = req\.coordinatorSessionId \|\| req\.sourceSessionId/.test(source)
  && /coordinatorChoices/.test(source) && /'协调会话'/.test(source) && /requirement\.set_coordinator/.test(source)
  && /'改派需求协调会话'/.test(source) && /'打开协调会话'/.test(source));

const queueSampleState = {
  tasks: [
    { id: 'T-2', status: 'assigned', queueState: 'queued', queuePosition: 2, queueEnteredAt: '2026-01-02T00:00:00Z', executor: { sessionId: 's1' } },
    { id: 'T-1', status: 'assigned', queueState: 'queued', queuePosition: 1, queueEnteredAt: '2026-01-01T00:00:00Z', executor: { sessionId: 's1' } },
    { id: 'T-3', status: 'assigned', queueState: null, executor: { sessionId: 's1' } },
    { id: 'T-4', status: 'in_progress', queueState: 'queued', executor: { sessionId: 's1' } },
    { id: 'T-5', status: 'assigned', queueState: 'queued', executor: { sessionId: 's2' } },
    { id: 'T-6', status: 'assigned', queueState: 'queued', archivedAt: 'x', executor: { sessionId: 's1' } },
  ],
};
const queuedForS1 = test.sessionQueuedTasks(queueSampleState, 's1');
check('session queue helper returns only queued assigned tasks for the session in queue order', queuedForS1.map((task) => task.id).join(',') === 'T-1,T-2'
  && test.sessionQueuedTasks(queueSampleState, 's2').length === 1 && test.sessionQueuedTasks(queueSampleState, 'missing').length === 0, queuedForS1.map((task) => task.id));
check('dispatch mode labels match the three settings choices', test.DISPATCH_MODE_LABELS.suggest === '仅建议' && test.DISPATCH_MODE_LABELS.queue === '自动入队' && test.DISPATCH_MODE_LABELS.auto === '自动派发');
check('settings modal exposes the workspace dispatch mode selector and sends it with settings', /dispatch_mode: dispatchMode/.test(source)
  && /'当前工作区任务派发模式'/.test(source) && /'仅建议（默认）/.test(source) && /'自动入队 —/.test(source) && /'自动派发 —/.test(source)
  && /只影响此后新建或重试的任务/.test(source));
check('task detail displays dispatch mode, lock/queue state and supports queueing', /'派发与队列'/.test(source) && /'执行者锁定'/.test(source)
  && /'自动派发'/.test(source) && /'最近决策'/.test(source) && /'加入会话队列…'/.test(source) && /task\.enqueue/.test(source)
  && /queueMode/.test(source) && /'加入队列'/.test(source));
check('session panel shows current task and queue with pause/resume/clear controls', /'会话任务队列'/.test(source) && /'暂停队列'/.test(source)
  && /'恢复队列'/.test(source) && /'清空队列'/.test(source) && /task\.queue_pause/.test(source) && /task\.queue_resume/.test(source)
  && /task\.queue_clear/.test(source) && /'当前任务：'/.test(source));

// T-46: acceptance reminders, readable results and separate automation evidence
const stepsMixed = [{ id: 's1', action: '步骤一', expect: '结果一', done: true }, { id: 's2', action: '步骤二', expect: '结果二', done: false }];
const remindPartial = test.acceptanceReminderInfo({ status: 'review', acceptanceSteps: stepsMixed });
check('review reminder counts remaining manual steps from the shared state', remindPartial.state === 'review-partial' && remindPartial.remaining === 1
  && remindPartial.text === '还有 1 项人工验收步骤未确认。', remindPartial);
const remindAll = test.acceptanceReminderInfo({ status: 'review', acceptanceSteps: stepsMixed.map((s) => ({ ...s, done: true })) });
check('all manual steps checked still means awaiting user acceptance, not accepted', remindAll.state === 'review-all-checked' && remindAll.remaining === 0
  && remindAll.text === '人工步骤已全部确认，待用户验收。', remindAll);
check('done task reminder says acceptance finished while in-progress has pre-submit wording',
  test.acceptanceReminderInfo({ status: 'done', acceptanceSteps: stepsMixed }).state === 'done'
  && test.acceptanceReminderInfo({ status: 'in_progress', acceptanceSteps: stepsMixed }).state === 'pre-submit'
  && test.acceptanceReminderInfo({ status: 'review', acceptanceSteps: [] }).state === 'none');
const partialNote = test.AcceptanceStepsNote({ task: { status: 'review', acceptanceSteps: stepsMixed } });
check('acceptance dialog note lists only remaining manual steps and keeps full-check separate from acceptance', textOf(partialNote).includes('还有 1 项人工验收步骤未确认') && textOf(partialNote).includes('步骤二') && !textOf(partialNote).includes('步骤一'));
const allNote = test.AcceptanceStepsNote({ task: { status: 'review', acceptanceSteps: stepsMixed.map((s) => ({ ...s, done: true })) } });
check('acceptance note for all checked says confirmation is still needed', textOf(allNote).includes('人工步骤已全部确认，待用户验收') && textOf(allNote).includes('确认验收后任务才完成'));

const keyPoints = test.resultKeyPointsOf({ keyPoints: '1. 第一点\n- 第二点\n\n2、第三点' });
check('result key points accept numbered and bulleted lines without rewriting content', keyPoints.join('|') === '第一点|第二点|第三点', keyPoints);
check('evidence scope tags surface mock and real-environment caveats', test.evidenceScopeTags('node tests/x 3/3 通过（模拟/组件替身）').includes('模拟/组件替身')
  && test.evidenceScopeTags('未实机验证').includes('未实机验证')
  && test.evidenceScopeTags('实机环境复测通过').includes('实机/真实环境'));
const negatedRealTags = test.evidenceScopeTags('未实机验证，仅模拟环境回归');
check('negated real-environment wording never produces a real-environment badge and mixed sources are itemized',
  negatedRealTags.includes('分项：未实机验证') && negatedRealTags.includes('分项：模拟/组件替身')
  && !negatedRealTags.includes('实机/真实环境')
  && negatedRealTags.includes('混合来源（分项）') && negatedRealTags.includes('分项：未实机验证')
  && negatedRealTags.includes('分项：模拟/组件替身'));
const unperformedRealTags = test.evidenceScopeTags('未做实机验证');
const uncertainRealTags = test.evidenceScopeTags('是否实机验证仍待确认');
check('common negated and uncertain real-environment wording is never marked as a real-environment pass',
  unperformedRealTags.includes('未实机验证') && !unperformedRealTags.includes('实机/真实环境')
  && !uncertainRealTags.includes('实机/真实环境') && uncertainRealTags.includes('未验证/未知'),
  { unperformedRealTags, uncertainRealTags });
const plannedRealTags = test.evidenceScopeTags('实机验证：计划周五进行');
const exampleRealTags = test.evidenceScopeTags('真实环境验证：仅为示例');
const bareTitleRealTags = test.evidenceScopeTags('实机验证');
check('planned, illustrative and bare-title real-environment mentions are not marked as real-environment passes',
  [plannedRealTags, exampleRealTags, bareTitleRealTags].every((tags) => !tags.includes('实机/真实环境') && tags.includes('未验证/未知')),
  { plannedRealTags, exampleRealTags, bareTitleRealTags });
const emptyResultRealTags = test.evidenceScopeTags('实机验证结果：—');
const passedResultRealTags = test.evidenceScopeTags('实机验证结果：通过');
check('an empty real-environment result heading is not treated as a pass while an explicit passed result remains evidence',
  !emptyResultRealTags.includes('实机/真实环境') && emptyResultRealTags.includes('未验证/未知')
  && passedResultRealTags.includes('实机/真实环境'),
  { emptyResultRealTags, passedResultRealTags });
const mixedSegments = test.evidenceSegments('node tests/x.test.mjs 3/3 通过（模拟/组件替身）；实机复测通过。');
check('mixed-source evidence binds each source tag to its own original segment',
  mixedSegments.length >= 2
  && mixedSegments.some((s) => s.text.includes('模拟/组件替身') && s.tags.includes('模拟/组件替身') && !s.tags.includes('实机/真实环境'))
  && mixedSegments.some((s) => s.text.includes('实机复测通过') && s.tags.includes('实机/真实环境') && !s.tags.includes('模拟/组件替身')),
  mixedSegments);
const mixedEvidenceTree = test.AutomationEvidenceSection({
  task: {
    id: 'T-101', status: 'done',
    result: {
      tests: 'node tests/x.test.mjs 3/3 通过（模拟/组件替身）；实机复测通过。',
      submittedAt: '2027-01-01T00:00:00.000Z', submissionVersion: 1, lateEvidence: [],
    },
    evidenceHistory: [],
  },
});
check('mixed-source evidence itemizes each source and does not imply the whole record is real-environment',
  textOf(mixedEvidenceTree).includes('不同来源已按原文条目分别标注')
  && textOf(mixedEvidenceTree).includes('模拟/组件替身')
  && textOf(mixedEvidenceTree).includes('实机/真实环境'));
const legacyEvidenceTree = test.AutomationEvidenceSection({
  task: {
    id: 'T-102', status: 'done',
    result: {
      tests: '旧版记录：模拟环境通过；未实机验证。',
      submittedAt: '2026-01-01T00:00:00.000Z', lateEvidence: [],
    },
    evidenceHistory: [],
  },
});
const legacyEvidenceText = textOf(legacyEvidenceTree);
check('old unstructured mixed evidence is labelled as legacy and does not masquerade as structured automation evidence',
  legacyEvidenceText.includes('验证记录（旧版混合）') && legacyEvidenceText.includes('旧版混合记录 · 来源未分项')
  && legacyEvidenceText.includes('旧版原文 · 来源未分项') && legacyEvidenceText.includes('原文保留')
  && !legacyEvidenceText.includes('绑定当前提交') && !legacyEvidenceText.includes('自动化验证证据'), legacyEvidenceText);
check('fixed user-marked progress receipts are not presented as arrival evidence',
  test.progressNoteEvidenceText({ reachedNote: '由用户在任务详情标记到达。' }) === ''
  && test.progressNoteEvidenceText({ reachedNote: '真实到达说明：接口已返回 200' }) === '真实到达说明：接口已返回 200'
  && !source.includes("progress_note: '由用户在任务详情标记到达。'"));
check('submission bindings never infer a legacy version from history',
  test.submissionVersionOf({}) === null
  && test.submissionVersionOf({ submissionVersion: 4 }) === 4);

const resultTree = test.ResultFields({
  result: {
    summary: '对用户可见的结果摘要',
    keyPoints: '1. 关键要点一\n2. 关键要点二',
    changes: '改动了任务详情展示',
    risks: '',
    nextSteps: '继续补充实机验收',
    tests: '这段旧测试文本不应出现在结果分区',
    submittedAt: '2027-01-01T00:00:00.000Z',
    submittedByLabel: '执行者会话',
    submissionVersion: 2,
  },
  task: { id: 'T-100', evidenceHistory: [{ submissionVersion: 1 }] },
});
const resultText = textOf(resultTree);
check('result fields render summary, key points, risk, changes and next steps in readable blocks',
  resultText.includes('对用户可见的结果摘要') && resultText.includes('关键要点') && resultText.includes('关键要点一')
  && resultText.includes('风险与限制') && resultText.includes('未记录已知阻断风险')
  && resultText.includes('改动') && resultText.includes('后续建议') && resultText.includes('继续补充实机验收'), resultText);
check('result fields keep automation tests out of the result blocks and fold technical trace',
  !resultText.includes('这段旧测试文本不应出现在结果分区') && !!findElement(resultTree, (n) => n && n.type === 'details')
  && resultText.includes('第 2 稿') && resultText.includes('执行者会话'));

const evidenceTree = test.AutomationEvidenceSection({
  task: {
    id: 'T-100',
    status: 'review',
    archivedAt: null,
    submittedAt: '2027-01-01T00:00:00.000Z',
    result: {
      tests: 'node tests/x.test.mjs 3/3 通过（模拟/组件替身）',
      submittedAt: '2027-01-01T00:00:00.000Z',
      submittedByLabel: '执行者会话',
      submissionVersion: 2,
      lateEvidence: [{ id: 'EV-L1', content: '提交后补录：实机复测 5/5', addedAt: '2027-01-01T00:10:00.000Z', addedByLabel: '用户' }],
    },
    evidenceHistory: [{ submissionVersion: 1, submittedAt: '2026-12-31T23:00:00.000Z', tests: '旧稿证据 2/2 通过', lateEvidence: [] }],
  },
  onAddLate: () => {},
});
const evidenceText = textOf(evidenceTree);
check('evidence section separates current-bound evidence, late supplement and history', evidenceText.includes('自动化验证证据')
  && evidenceText.includes('只读') && evidenceText.includes('无需人工执行') && evidenceText.includes('不计入人工验收步骤')
  && evidenceText.includes('绑定当前提交 · 第 2 稿') && evidenceText.includes('模拟/组件替身')
  && evidenceText.includes('提交后补录') && evidenceText.includes('未绑定本次提交')
  && evidenceText.includes('历史验证记录（1）') && evidenceText.includes('旧稿证据 2/2 通过'), evidenceText);
check('evidence section only folds history, not the current binding', (() => {
  const details = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'details') details.push(node);
    for (const c of node.children || []) walk(c);
  };
  walk(evidenceTree);
  return details.length === 1 && textOf(details[0]).includes('历史验证记录（1）');
})());
check('task detail wires separate evidence and result, late evidence dialog and evidence API', /function AutomationEvidenceSection/.test(source)
  && /function ResultFields/.test(source) && /task\.add_evidence/.test(source) && /key: 'evidence'/.test(source) && /key: 'result'/.test(source)
  && /'补录验证证据…'/.test(source) && /'关键要点'/.test(source) && /'风险与限制'/.test(source)
  && /result_key_points/.test(source) && /includeTests: true/.test(source));
check('multi-entry acceptance reminders share helper and conversation card no longer quick-accepts without step state',
  (source.match(/h\(TaskAcceptanceDialog, \{/g) || []).length === 2
  && /h\(AcceptanceStepsNote, \{ task, snapshot, bulk \}\)/.test(source)
  && /本卡片不显示实时勾选进度/.test(source) && /'前往验收'/.test(source)
  && !/action: 'task\.accept', payload: \{ id: taskId \}/.test(source));

// T-47: memory list previews and structured shared notes
const previewFull = test.memoryCardPreviewText('## 标题\n1. **重点**内容\n2. `代码`说明', 100);
check('memory list preview strips headings/markdown and keeps a concise preview', previewFull === '重点内容；代码说明', previewFull);
const previewTruncated = test.memoryCardPreviewText('## 标题\n1. 很长很长的第一条要点内容\n2. 第二条要点', 8);
check('memory list preview truncates with an ellipsis instead of expanding in the list', previewTruncated.endsWith('…') && previewTruncated.length <= 8 && !previewTruncated.includes('##'), previewTruncated);
const noteTitle = test.sharedNoteTitleOf({ content: '## 第二评审方补充意见\n1. 建议把审核动作分开。' });
check('shared note title derives from the first heading or first sentence', noteTitle === '第二评审方补充意见' && test.sharedNoteTitleOf({ content: '' }) === '共享笔记', noteTitle);
check('memory list cards render previews instead of collapsible full content', /memoryCardPreviewText\(tm\.content, 150, true\)/.test(source)
  && /memoryCardPreviewText\(m\.content, 150\)/.test(source) && /wh-mem-body/.test(source)
  && /wh-mem-mobile-back/.test(source) && /mobile-detail/.test(source));
check('shared notes use session titles, derived note names, structured collapsible content and permission hints',
  /const authorName = n\.authorSessionId \? sessionNameOf\(n\.authorSessionId, n\.authorLabel \|\| '未命名会话'\)/.test(source)
  && /sharedNoteTitleOf\(n\)/.test(source) && /MemoryStructuredText, \{ text: n\.content, collapsible: true, preserveNoteLines: true \}/.test(source)
  && /由执行者或用户审核；原因可选/.test(source) && /仅执行者或用户可撤回共享；原因可选/.test(source)
  && !/n\.authorSessionId \? '会话 ' \+ shortId/.test(source));
check('memory detail exposes a narrow-screen back control wired from MemoryView with focus entry and return', source.includes("onMobileBack: view === 'list' ? () => {")
  && source.includes('const memDetailRef = React.useRef(null);')
  && source.includes("const target = root.querySelector('.wh-mem-mobile-back') || root;")
  && source.includes('const el = document.getElementById(memoryCardDomId(returnFocus.key));')
  && /const mobileBack = typeof onMobileBack === 'function'/.test(source) && /← 返回记忆列表/.test(source));

// T-47 follow-up: sentence-by-sentence reading remains available for result/prose views
const readableSentences = test.splitReadableSentences('第一句。第二句；第三句！\n4. 第四句。第五句');
check('long readable text splits into one sentence/clause per line without rewriting stored text', readableSentences.join('|') === '第一句。|第二句；|第三句！|第四句。|第五句', readableSentences);
const protectedSentences = test.splitReadableSentences('处理（保留；括号内的分号）并继续；查看 `a；b` 代码；done. Next sentence.');
check('client sentence splitting keeps clauses inside parentheses and inline code together', protectedSentences.length === 4
  && protectedSentences[0] === '处理（保留；括号内的分号）并继续；' && protectedSentences[1] === '查看 `a；b` 代码；'
  && protectedSentences[2] === 'done.' && protectedSentences[3] === 'Next sentence.', protectedSentences);
const readableNote = test.StructuredDescription({
  text: '## 结果\n完成第一件事。完成第二件事；还有第三句。\n\n## 交接\n1. 第一项包含两句。第二句在这里。\n2. 第二项。',
  sentenceReading: true,
});
const readableLineNodes = countElements(readableNote, (n) => n && n.props && n.props.className === 'wh-readable-line');
check('structured description can render paragraph/list sentences on their own readable lines', readableLineNodes === 6, readableLineNodes);
check('result renderers use sentence-level readable lines',
  /h\(ReadableLines, \{ text: result\.summary \}\)/.test(source)
  && /h\(ReadableLines, \{ text: result\.changes \}\)/.test(source)
  && /h\(EvidenceLines, \{ text: result\.tests \}\)/.test(source)
  && /sentenceReading: true/.test(source) && /splitReadableSentences\(block\.text\)/.test(source));

// T-50: candidate confirmation destination, draft/supersede separation and archive/restore state
const confirmFlow = test.memoryFlowInfo({ id: 'W-9', key: 'p:W-9', kind: 'confirmed', to: 'active' });
check('confirmed candidate flow points to active list with destination copy and action',
  confirmFlow.to === 'active' && confirmFlow.tone === 'good' && confirmFlow.banner === '已确认生效，已移入项目记忆·生效中'
  && confirmFlow.emptyTitle === '已移入生效中' && confirmFlow.actionLabel === '查看生效中', confirmFlow);
const ignoredFlow = test.memoryFlowInfo({ id: 'W-10', key: 'p:W-10', kind: 'archived', ignored: true, to: 'archived' });
check('archived candidate flow points to archived list and promises candidate status on restore',
  ignoredFlow.to === 'archived' && ignoredFlow.actionLabel === '查看已归档'
  && ignoredFlow.banner.includes('已忽略并归档') && ignoredFlow.banner.includes('恢复后仍是待确认候选'), ignoredFlow);
const restoredCandidateFlow = test.memoryFlowInfo({ id: 'W-10', key: 'p:W-10', kind: 'restored', to: 'candidate' });
const restoredSupersededFlow = test.memoryFlowInfo({ id: 'W-11', key: 'p:W-11', kind: 'restored', to: 'superseded' });
const restoredActiveFlow = test.memoryFlowInfo({ id: 'W-12', key: 'p:W-12', kind: 'restored', to: 'active' });
check('restored flow returns each prior state to its own list without activating candidates or superseded history',
  restoredCandidateFlow.to === 'candidate' && restoredCandidateFlow.banner.includes('仍不会自动生效') && restoredCandidateFlow.actionLabel === '查看待确认'
  && restoredSupersededFlow.to === 'superseded' && restoredSupersededFlow.banner.includes('不参与匹配或注入') && restoredSupersededFlow.actionLabel === '查看已替代'
  && restoredActiveFlow.to === 'active' && restoredActiveFlow.actionLabel === '查看生效中', { restoredCandidateFlow, restoredSupersededFlow, restoredActiveFlow });
const editedDraftFlow = test.memoryFlowInfo({ id: 'W-13', kind: 'edited', status: 'candidate' });
const editedActiveFlow = test.memoryFlowInfo({ id: 'W-14', kind: 'edited', status: 'active' });
const supersededNewFlow = test.memoryFlowInfo({ id: 'W-15', key: 'p:W-15', kind: 'superseded-new', oldId: 'W-14', to: 'active' });
check('draft edit remains candidate, active edit stays active, and direct supersede reports the newly active entry and stopped old one',
  editedDraftFlow.banner.includes('仍为待确认候选，不会生效') && editedDraftFlow.to === 'candidate'
  && editedActiveFlow.banner.includes('仍为生效中') && editedActiveFlow.to === 'active'
  && supersededNewFlow.banner.includes('立即生效，新条目进入匹配') && supersededNewFlow.banner.includes('W-14') && supersededNewFlow.banner.includes('已替代')
  && supersededNewFlow.to === 'active', { editedDraftFlow, editedActiveFlow, supersededNewFlow });
check('memory flow helper ignores missing input and card DOM ids are safe for all keys',
  test.memoryFlowInfo(null) === null && test.memoryFlowInfo({ id: 'W-16' }) === null
  && test.memoryCardDomId('p:W-10') === 'wh-mem-card-p-W-10' && test.memoryCardDomId('tm:TM-1') === 'wh-mem-card-tm-TM-1');

check('candidate detail separates edit draft, ignore, direct supersede and the confirm layer',
  source.includes("addAction('编辑草稿', () => onEdit(mem)")
  && source.includes("addAction('忽略（归档）', () => setDlg({ type: 'archive' })")
  && source.includes("addAction('标记替代（直接生效）', () => onSupersede(mem)")
  && source.includes("addAction('确认生效', () => setDlg({ type: 'confirm' })")
  && !source.includes("addAction('确认生效', () => act('memory.confirm'"));
check('confirm layer shows effective scope and post-confirm behavior, and only confirms after user approval',
  source.includes("title: '确认生效 · ' + mem.id")
  && source.includes("h('b', {}, '生效范围：'), scopeLabelOf(mem, modules)")
  && source.includes("'这条记忆会从「待确认」变为「生效中」，参与派发/交接时的记忆匹配与注入。'")
  && source.includes("'取消不会改变任何状态。确认后仍可编辑、标记替代或归档，记忆不会被自动删除。'")
  && source.includes("const res = await act('memory.confirm', { id: mem.id }, '已确认生效，已移入项目记忆·生效中');")
  && source.includes("if (!res) return false;")
  && source.includes("kind: 'confirmed', to: 'active'"));
check('candidate banner and confirm copy state the effective range and matching/injection behavior',
  source.includes("'这是候选记忆：不参与派发匹配。生效范围：' + scopeLabelOf(mem, modules)")
  && source.includes('确认后会转为「生效中」，参与派发/交接时的记忆匹配与注入'));
check('confirm, archive and restore notice keeps the same detail selected and offers destination buttons',
  source.includes("flowInfo ? h('div', { className: 'wh-banner ' + flowInfo.tone + ' wh-mem-flow-banner', role: 'status' }")
  && source.includes("onClick: () => { if (typeof onGoStatus === 'function') onGoStatus(flowInfo.to, pKeyOf(mem.id)); }")
  && source.includes('onGoStatus: goToMemoryStatus')
  && source.includes("kind: 'archived', ignored: wasCandidate, to: 'archived'")
  && source.includes("kind: 'restored', to: status")
  && source.includes("(restored && restored.status) || 'active'")
  && source.includes("addAction('恢复记忆', restoreMemory"));
check('destination jump switches status list, leaves hidden narrow detail, selects and focuses the visible card',
  source.includes("if (view !== 'list' && onViewChange) onViewChange('list');")
  && source.includes('setStatusFilter(targetStatus);')
  && source.includes('setMobileDetail(false);')
  && source.includes('setFocusTarget(targetKey ? { key: targetKey, status: targetStatus, nonce: Date.now() } : null);')
  && source.includes("if (view !== 'list' || !focusTarget || mobileDetail) return;")
  && source.includes('if (statusFilter !== focusTarget.status) return;')
  && source.includes('if (listKeys.indexOf(focusTarget.key) < 0) return;')
  && source.includes('const el = document.getElementById(memoryCardDomId(focusTarget.key));')
  && source.includes('el.scrollIntoView({ block: \'nearest\', behavior: \'smooth\' })')
  && source.includes('el.focus({ preventScroll: true })')
  && source.includes('setFocusTarget(null);'));
check('filtered list keeps the selected detail and shows moved/empty destination copy with the same action',
  source.includes('const allMemKeys = memories.map((m) => pKeyOf(m.id)).concat(taskMemories.map((tm) => tKeyOf(tm.id)));')
  && source.includes('const selectionExists = !!selectedMemKey && allMemKeys.indexOf(selectedMemKey) >= 0;')
  && source.includes('const selectionVisible = !!selectedMemKey && listKeys.indexOf(selectedMemKey) >= 0;')
  && source.includes('const keepHiddenFlowSelection = selectionExists && !!memoryFlow && memoryFlow.key === selectedMemKey;')
  && source.includes('if (!selectionVisible && !keepHiddenFlowSelection && listKeys.length > 0) onSelectMem(listKeys[0]);')
  && !source.includes('if (!selectedMemKey || listKeys.indexOf(selectedMemKey) < 0)')
  && source.includes("const movedNotice = flowHidden && flowInfo && memoryFlow")
  && source.includes("className: 'wh-mem-moved'")
  && source.includes('同一条详情仍保持选中')
  && source.includes('title: flowInfo.emptyTitle')
  && source.includes('onClick: () => goToMemoryStatus(flowInfo.to, memoryFlow.key)'));
check('memory list cards are native keyboard buttons with stable focus targets',
  source.split("type: 'button', id: memoryCardDomId(item.key), 'aria-pressed': selected").length - 1 >= 2
  && source.includes("className: 'wh-mem-card wh-mem-card-button'")
  && source.includes(".wh-mem-card.wh-mem-card-button { display: block; width: 100%;")
  && !source.includes("onClick: () => openListMemory(item.key), onKeyDown"));
check('edit draft and direct supersede dialogs are clearly separated in title, copy, button and feedback',
  source.includes("const isDraftEdit = isEdit && memory.status === 'candidate';")
  && source.includes("? '编辑草稿 · ' + memory.id")
  && source.includes("? '标记替代（直接生效） · ' + memory.id")
  && source.includes("? '保存草稿（仍为候选）'")
  && source.includes("isDraftEdit ? '草稿已保存，仍为待确认候选，不会生效'")
  && source.includes("'立即替代并生效'")
  && source.includes("'新条目已立即生效并进入匹配；旧条目已标记为「已替代」并停止匹配'")
  && source.includes("'这会立即改变生效结论：'")
  && source.includes('不会生成新的待确认候选')
  && source.includes('如果只想修改内容、保持当前状态，请取消并使用「编辑草稿」')
  && source.includes("? '编辑记忆 · ' + memory.id"));
check('superseded group and filter remain available as read-only history that does not match or inject',
  source.includes("groups.push({ id: 'superseded', title: '已替代'")
  && source.includes("h('option', { value: 'superseded' }, '已替代')")
  && source.includes('仅作历史查阅') && source.includes('不再参与记忆匹配或注入')
  && /else if \(mem\.status === 'superseded'\) \{\s*addAction\('归档'/.test(source));
check('memory actions refresh workspace state when a host response omits state',
  source.includes("'memory.remember', 'memory.propose', 'memory.confirm', 'memory.edit',")
  && source.includes("'memory.supersede', 'memory.archive', 'memory.restore',")
  && source.includes('if (MEMORY_SYNC_ACTIONS.has(action) && !(res && res.state)) refreshWorkspace();'));
check('T-50 moved strip, flow banner and warning styles exist',
  source.includes('.wh-mem-moved {') && source.includes('.wh-mem-flow-banner {') && source.includes('.wh-form-warning {') && source.includes('.wh-confirm-facts {'));

// T-51: session master-detail, archive snapshot/backfill, archive summary and title sync
const titleRecord = { id: 'session-t51-title', title: '台账里的旧标题', archivedAt: null };
check('current session title prefers the live title, then the ledger title, then a readable fallback',
  test.currentSessionTitle(titleRecord, [{ id: 'session-t51-title', title: '改名后的当前标题' }]) === '改名后的当前标题'
  && test.currentSessionTitle(titleRecord, [{ id: 'session-t51-title', title: '' }]) === '台账里的旧标题'
  && test.currentSessionTitle(titleRecord, []) === '台账里的旧标题'
  && test.currentSessionTitle({ id: 'session-t51-empty', title: '' }, []) === '未命名会话');
const t51StateFixture = {
  memories: [
    { id: 'W-90', status: 'candidate', title: '候选一' },
    { id: 'W-91', status: 'active', title: '候选二' },
    { id: 'W-92', status: 'archived', title: '候选三' },
    { id: 'W-93', status: 'superseded', title: '候选四' },
    { id: 'W-94', status: 'active', title: '已获准结论', sourceSessionId: 'session-t51-title', content: '已获准结论正文' },
    { id: 'W-95', status: 'candidate', title: '未获准结论', sourceSessionId: 'session-t51-title', content: '不应进入摘要的候选内容' },
  ],
};
check('session memory proposal state reads the project memory current status for every lifecycle state',
  test.sessionMemoryProposalState({ candidateMemoryId: 'W-90' }, t51StateFixture).label === '待确认'
  && test.sessionMemoryProposalState({ candidateMemoryId: 'W-91' }, t51StateFixture).label === '生效中'
  && test.sessionMemoryProposalState({ candidateMemoryId: 'W-92' }, t51StateFixture).label === '已归档'
  && test.sessionMemoryProposalState({ candidateMemoryId: 'W-93' }, t51StateFixture).label === '已替代'
  && test.sessionMemoryProposalState({ candidateMemoryId: 'W-999' }, t51StateFixture).label === '待确认'
  && test.sessionMemoryProposalState({ candidateMemoryId: null }, t51StateFixture) === null);
const snapshotFixture = {
  id: 'AS-01', sourceLabel: '按需补录', createdAt: '2026-01-01T01:00:00.000Z',
  taskIndex: [{ id: 'T-90', title: '归档测试任务', status: 'done', statusLabel: '已完成', summary: '已完成任务结果一。' }],
  requirementIndex: [{ id: 'R-90', title: '归档测试需求', status: 'active', statusLabel: '进行中' }],
  pending: ['T-90「归档测试任务」：已完成'],
};
const archivePreviewFixture = test.archiveSummaryPreview({
  id: 'session-t51-title', title: '台账标题', archiveSnapshot: snapshotFixture,
}, t51StateFixture, [{ id: 'session-t51-title', title: '当前标题' }]);
check('archive summary preview is editable text built from source index and approved conclusions, excluding private note bodies and unapproved candidates',
  archivePreviewFixture.title.includes('会话归档摘要：当前标题')
  && archivePreviewFixture.content.includes('## 来源索引') && archivePreviewFixture.content.includes('AS-01')
  && archivePreviewFixture.content.includes('T-90「归档测试任务」') && archivePreviewFixture.content.includes('R-90「归档测试需求」')
  && archivePreviewFixture.content.includes('已获准结论正文') && !archivePreviewFixture.content.includes('不应进入摘要的候选内容')
  && archivePreviewFixture.content.includes('## 争留与边界') === false
  && archivePreviewFixture.content.includes('## 遗留与边界') && archivePreviewFixture.content.includes('私有记忆正文不在本摘要中'),
  archivePreviewFixture);
check('SessionsView is a two-pane master-detail layout with current-title search, status filter and native row buttons',
  source.includes("function SessionsView({ state, sessions, query, openTask, openReq, openSession, openMemory, act, busy })")
  && source.includes("className: 'wh-sessions-master' + (mobileDetail ? ' mobile-detail' : '')")
  && source.includes("className: 'wh-sessions-list'") && source.includes("className: 'wh-sessions-detail'")
  && source.includes("'aria-label': '搜索会话记录'") && source.includes("[['all', '全部'], ['active', '未归档'], ['archived', '已归档']]")
  && source.includes("id: 'wh-session-card-' + r.id") && source.includes("type: 'button', id: 'wh-session-card-' + r.id")
  && source.includes("setFocusCard({ id, nonce: Date.now() })")
  && source.includes('const sessionDetailRef = React.useRef(null);')
  && source.includes("root.querySelector('.wh-session-mobile-back') || root")
  && source.includes("const hitTitle = item.title || (hitRecord && hitRecord.title) || ('会话 ' + shortId(item.sessionId));")
  && source.includes(".wh-sessions-master.mobile-detail > .wh-sessions-list { display: none; }")
  && source.includes(".wh-sessions-master.mobile-detail > .wh-sessions-detail { display: block;"));
check('sessions detail puts current links before private memories and archive snapshot, with default three memories and expand/collapse',
  source.indexOf("'关联与当前任务 · ' + myLinks.length") > 0
  && source.indexOf("'关联与当前任务 · ' + myLinks.length") < source.indexOf("'会话私有记忆 · ' + myMemories.length + ' 条（仅本会话与用户可见）'")
  && source.indexOf("'会话私有记忆 · ' + myMemories.length + ' 条（仅本会话与用户可见）'") < source.indexOf("'归档快照与提炼'")
  && source.includes("const visibleMemories = showAllMemories ? myMemories : myMemories.slice(0, 3);")
  && source.includes("'查看全部 ' + myMemories.length + ' 条'") && source.includes("'生成私有摘要'"));
check('sessions private memory cards expose editable proposal, read-back current candidate status and project memory link',
  source.includes("const proposal = sessionMemoryProposalState(m, state);")
  && source.includes("'已提议：项目记忆候选 · ' + proposal.label")
  && source.includes("onClick: () => openProposeSessionNote(m, selected)") && source.includes("'提议为项目记忆'")
  && source.includes("onClick: () => openMemory(proposal.id, { openDetail: true })") && source.includes("'查看项目记忆'")
  && source.includes("setProposeModal({")
  && source.includes("const res = await act('session.propose_memory', payload, '已提议为项目记忆候选（待确认）');"));
check('old archived sessions separate snapshot backfill from archive summary preview, create candidate only on submit and restore only the session',
  source.includes("'旧归档·尚未生成'") && source.includes("'按需补录归档快照'")
  && source.includes("act('session.backfill_archive_snapshot', { session_id: record.id }, '已按需补录私有归档快照（不创建候选）')")
  && source.includes("'预览并提议归档摘要'") && source.includes("'创建候选（待确认）'")
  && source.includes("act('session.propose_archive_summary', { session_id: archiveModal.sessionId, title, content, kind: 'summary' }, '已创建归档摘要候选（待确认）')")
  && source.includes("'归档快照与提炼'") && source.includes("'已提议：项目记忆候选 · '")
  && source.includes("snapshot.summaryCandidateId") && source.includes("act('session.restore', { session_id: record.id }, '会话已恢复可用；任务与记忆状态未改变')")
  && source.includes("'会话已在 DSH 归档") && source.includes("'会话已在 DSH 恢复可用。'")
  && source.includes('DSH 中未找到对应真实会话，未改动 DSH 归档列表。')
  && !source.includes('asArray(snapshot && snapshot.pending).slice(0, 6)')
  && source.includes('const pending = asArray(snapshot && snapshot.taskIndex)'));
check('archive summary preview dialog says cancel keeps snapshot and does not create, confirm or overwrite',
  source.includes("title: '预览并提议归档摘要'")
  && source.includes("'取消只放弃本次候选提议，已保存的归档快照保留；提交不会确认或生效候选，也不会覆盖已生效的需求/项目总结。归档摘要只引用来源索引与已获准结论，不复制私有记忆正文。'"));
check('right session panel prioritizes tasks before private memories and limits memories to three with show-all and read-back status',
  source.includes("const [v4ShowAllMemories, setV4ShowAllMemories] = React.useState(false);")
  && source.includes("const v4MemoriesShown = v4ShowAllMemories ? v4Memories : v4Memories.slice(0, 3);")
  && source.includes("'会话私有记忆 · ' + v4Memories.length + ' 条（仅本会话与用户可见）'")
  && source.includes("'查看全部 ' + v4Memories.length + ' 条'") && source.includes("'生成私有摘要'")
  && source.includes("'已提议：项目记忆候选 · ' + proposal.label")
  && source.includes("onClick: () => jumpMemory(proposal.id)") && source.includes("'查看项目记忆'")
  && /collabOnlyTasks\.map\(renderTaskCard\),[\s\S]{0,180}v4MemoryNode,/.test(source));
check('T-51 session layout, archive snapshot and mobile styles exist',
  source.includes('.wh-sessions-master {') && source.includes('.wh-sessions-list {') && source.includes('.wh-session-row {')
  && source.includes('.wh-session-sec {') && source.includes('.wh-session-snap {') && source.includes('@media (max-width: 860px)')
  && source.includes('@media (max-width: 860px) {\n        .wh-sessions-master'));

// runtime crash regression: the memory-flow banner must live only in MemoryDetailPanel, never in RequirementDetail
function componentSource(name) {
  const start = source.indexOf('    function ' + name + '(');
  if (start < 0) return '';
  const next = source.indexOf('\n    function ', start + 10);
  return source.slice(start, next > 0 ? next : undefined);
}
const requirementDetailSource = componentSource('RequirementDetail');
const memoryDetailSource = componentSource('MemoryDetailPanel');
check('RequirementDetail renders only its own banners and never references memory-flow state',
  requirementDetailSource.length > 1000 && requirementDetailSource.includes('banner ? h(\'div\', { className: \'wh-banners\' }, banner) : null')
  && !requirementDetailSource.includes('flowInfo') && !requirementDetailSource.includes('onGoStatus'));
check('MemoryDetailPanel renders the memory-flow banner and destination callback',
  memoryDetailSource.includes("flowInfo ? h('div', { className: 'wh-banner ' + flowInfo.tone + ' wh-mem-flow-banner', role: 'status' }")
  && memoryDetailSource.includes("onGoStatus(flowInfo.to, pKeyOf(mem.id))")
  && memoryDetailSource.includes("const flowInfo = flow && flow.id === mem.id ? memoryFlowInfo(flow) : null;"));

// T-45 workflow hints: server-provided progress drives list/detail badges and the next-step dialog.
const stalledFlow = {
  state: 'possibly_stalled', stateLabel: '可能停滞', stalled: true,
  stalledReasons: [{ code: 'missing_next_step', label: '未记录下一步' }, { code: 'no_recent_progress', label: '超过 4 小时无推进' }],
  nextStep: null, waiting: null, lastProgressAt: '2027-01-01T00:00:00.000Z', idleMs: 5 * 3600 * 1000,
};
const waitingFlow = {
  state: 'waiting_collaborator', stateLabel: '等待协同复核', stalled: false, stalledReasons: [],
  nextStep: { text: '等待会话 t45-b 的进度：复核意见已回传', owner: '会话 t45-b', waitingFor: 'collaborator', source: 'wait' },
  waiting: { kind: 'collaborator', label: '等待协同复核', detail: '等待会话 t45-b的进度：复核意见已回传' },
  lastProgressAt: '2027-01-01T06:00:00.000Z', idleMs: 0,
};
const userFlow = {
  state: 'waiting_user', stateLabel: '等待用户', stalled: false, stalledReasons: [],
  nextStep: { text: '确认是否采用新布局', owner: '产品负责人', waitingFor: 'user', source: 'explicit' },
  waiting: { kind: 'user', label: '等待用户', detail: '等待用户：产品负责人' },
  lastProgressAt: '2027-01-01T06:00:00.000Z', idleMs: 0,
};
const progressFlow = {
  state: 'in_progress', stateLabel: '进行中', stalled: false, stalledReasons: [],
  nextStep: { text: '补齐回归并提交结果', owner: '会话 A', waitingFor: '', source: 'explicit' },
  waiting: null, lastProgressAt: new Date().toISOString(), idleMs: 0,
};
check('T-45 flow helpers map stalled, waiting and running states to badges and next-step text',
  test.taskFlowTone(stalledFlow) === 'red' && test.taskFlowTone(waitingFlow) === 'amber' && test.taskFlowTone(progressFlow) === 'run'
  && test.taskFlowNextText(stalledFlow).includes('未记录下一步')
  && test.taskFlowNextText(waitingFlow).includes('等待会话 t45-b')
  && test.taskFlowWaitingText(userFlow).includes('等待用户')
  && test.taskFlowWaitingText(progressFlow) === '无'
  && test.taskFlowIdleText(stalledFlow).includes('5 小时前')
  && test.taskFlowActiveForHint({ status: 'review', archivedAt: null }) === true
  && test.taskFlowActiveForHint({ status: 'in_progress', archivedAt: '2027-01-01T00:00:00Z' }) === false,
  { tones: [test.taskFlowTone(stalledFlow), test.taskFlowTone(waitingFlow), test.taskFlowTone(progressFlow)], idle: test.taskFlowIdleText(stalledFlow) });
check('T-45 task list, board card and detail render the workflow state, next step, owner and recent progress',
  source.includes("className: 'wh-trow-l3'") && source.includes("className: 'wh-bcard-flow'")
  && source.includes("className: 'wh-flow-card'") && source.includes("'下一步与推进状态'")
  && source.includes("h('span', { className: 'wh-flow-k' }, '等待对象')")
  && source.includes("h('span', { className: 'wh-flow-k' }, '最近推进')")
  && source.includes('可能停滞：')
  && source.includes('.wh-flow-badge.is-red') && source.includes('.wh-flow-card.is-stalled'));
check('T-45 next-step dialog posts task.set_next_step with text, owner and waiting object',
  source.includes("function NextStepDialog({ task, act, onClose })")
  && source.includes("act('task.set_next_step'")
  && source.includes("next_step: text.trim()") && source.includes("next_owner: owner.trim()")
  && source.includes("waiting_for: waitingFor || 'none'")
  && source.includes("addAction('更新下一步…', () => setDlg({ type: 'next-step' }))")
  && source.includes("dialog = h(NextStepDialog, { task, act, onClose: closeDlg })"));
check('T-45 next-step dialog explains that the hint is non-blocking and never changes status',
  source.includes('不会改派、不改变任务状态、不会唤醒会话或自动推进任务')
  && source.includes('等待协作者（协同复核/回传）') && source.includes('等待外部条件或人员'));

const t44Checks = [
  source.includes("function DeliveryDialog({ task, act, onClose })")
    && source.includes("act('task.set_delivery', { id: task.id, delivery_mode: 'task_delivery', allowed_actions: allowed }")
    && source.includes('允许任务内交付')
    && source.includes('当前不允许写入：协作者需在会话回复')
    && source.includes('只有你（用户）可以选择下列动作'),
  source.includes("'collaborator-report': '协作者回传'")
    && source.includes("'manual-transcription': '人工转录'"),
  source.includes("h('b', {}, '双方确认')")
    && source.includes('当前稿已获已接受协作者同意；可提交用户验收。')
    && source.includes("act('task.set_consensus', { id: task.id, required: !consensus.required }")
    && source.includes("act('task.set_consensus', { id: task.id, required: true, new_draft: true, draft_label: reason || undefined }")
    && source.includes('新稿不继承旧稿同意，用户不能代替协作者确认'),
  source.includes("addAction('撤回提交…', () => setDlg({ type: 'withdraw', ...observedSubmission(task, workspaceId) }))")
    && /act\('task\.withdraw_submission', \{\s*id: dlg\.taskId, reason: reason \|\| '', expected_submission_version: dlg\.submissionVersion/.test(source)
    && source.includes('撤回后任务回到进行中，保留上一稿内容与提交历史，清空本次人工验收勾选'),
];
check('T-44 delivery authorization dialog exposes only explicit user-granted report/progress actions', t44Checks[0]);
check('T-44 note source labels cover collaborator reports and manual transcription', t44Checks[1]);
check('T-60 authorization dialog does not preselect new permissions and explains that combined delivery needs both',
  source.includes("React.useState(initial.includes('post_report'))") && source.includes("React.useState(initial.includes('mark_progress'))")
  && source.includes('随报告一起标记时还需要“向本任务贴报告”权限'));
check('T-60 revoked authorization retains the filed-report indicator rather than implying all reports were unfiled',
  source.includes("['collaborator-report', 'manual-transcription'].includes(taskNoteSource(note))")
  && source.includes("hasFiledReport ? '此前已归集，可回查' : '任务内未归集'"));
check('T-60 session panel keeps private memory sharing scoped to the active executor role and a non-archived task',
  source.includes("!task.archivedAt && role === 'executor' && !m.sharedToTaskId")
  && source.includes('协作者不能直接共享私有笔记'));
check('T-44 consensus UI shows current draft state, draft rotation and user-facing boundaries', t44Checks[2]);
check('T-44 review detail exposes executor self-withdraw with clear consequences', t44Checks[3]);

const visibleSubmission = { id: 'T-62-fixture', status: 'review', result: { submissionVersion: 2 } };
const snapshotMatches = test.isAcceptanceSnapshotCurrent;
check('T-62 both acceptance views reject stale versions, other tasks, closed and archived tasks on refresh',
  snapshotMatches(visibleSubmission, visibleSubmission.id, 2)
  && !snapshotMatches(visibleSubmission, visibleSubmission.id, 1)
  && !snapshotMatches(visibleSubmission, 'another-task', 2)
  && !snapshotMatches({ ...visibleSubmission, archivedAt: 'archived' }, visibleSubmission.id, 2)
  && !snapshotMatches({ ...visibleSubmission, status: 'done' }, visibleSubmission.id, 2)
  && !snapshotMatches(undefined, visibleSubmission.id, 2)
  && snapshotMatches({ ...visibleSubmission, result: {} }, visibleSubmission.id, null));

const legacyNestedNote = ['## 发布记录；保留版本 3.14', '### 交付范围', '1. 交付授权。', '2. 回传与唤醒。', '### 验证', '1. 744 项通过。'].join('\n');
const renderNote = (text) => test.StructuredDescription({ text, preserveNoteLines: true });
const legacyRender = renderNote(normalizeSharedNoteFormat(legacyNestedNote));
check('T-63 the Host projection renders both legacy title and section headings without rewriting again in the client',
  countElements(legacyRender, (node) => node.type === 'h4') === 3 && textOf(legacyRender).includes('发布记录；保留版本 3.14')
  && !source.includes('function normalizeSharedNoteFormat('));
const referenceStyleNote = ['## 交付要点', '1. 确认层与去向', '   1.1 先打开确认层。', '   1.2 取消不改状态。', '2. 归档与恢复', '   2.1 恢复后仍是候选。', '', '## 验证', '1. 全量测试通过。'].join('\n');
const renderedReference = renderNote(referenceStyleNote);
check('T-63 reference notes keep indentation hierarchy and explicit markers',
  countElements(renderedReference, (node) => node.type === 'h4') === 2
  && countElements(renderedReference, (node) => node.type === 'li') === 6
  && textOf(renderedReference).includes('1.1先打开确认层。'));
check('T-63 shared-note and task-memory detail both consume the preservation option',
  source.includes('h(MemoryStructuredText, { text: n.content, collapsible: true, preserveNoteLines: true })')
  && source.includes('h(MemoryStructuredText, { text: tm.content, preserveNoteLines: true })'));
const titleOnly = '## 决定；保留 2026 和 3.14';
check('T-63 title-only note preserves all header text and uses it as the card title',
  textOf(renderNote(titleOnly)) === titleOnly.slice(3) && test.sharedNoteTitleOf({ content: titleOnly }) === titleOnly.slice(3));
const keptText = '2026 年观察到 3.14；链接 [决策?](https://example.test/?n=2) 写着「甲；乙。」（其中 [数据] 保留）和 ``a; `b`?``。';
const renderedProtected = renderNote('## 结果\n1. ' + keptText + '\n2. 3.14 仍是正文。');
check('T-63 display does not resplit numbers, parentheses, links, quotes or multi-backtick text',
  textOf(renderedProtected).includes(keptText) && textOf(renderedProtected).includes('3.14 仍是正文。')
  && countElements(renderedProtected, (node) => node.props.className === 'wh-readable-line') === 0);
const numericProse = '2026 年完成。\n2026. 年份不是列表起点。\n3.14 是小数。\n   1.1 号也可能是小数。';
check('T-63 plain leading years and decimals are retained in the note body and task-memory preview',
  textOf(renderNote(numericProse)) === numericProse && test.memoryCardPreviewText(numericProse, 150, true).includes('2026. 年份不是列表起点。'));
const fenceText = '## 代码\r\n   ~~~~md\r\n## 伪标题\r\n1. 代码中的编号  \r\n   ~~~~\r\n';
const renderedFence = renderNote(fenceText);
check('T-63 fenced text is rendered verbatim, with no pseudo headings or numbered points',
  countElements(renderedFence, (node) => node.type === 'pre') === 1 && countElements(renderedFence, (node) => node.type === 'h4' || node.type === 'li') === 0
  && textOf(renderedFence) === fenceText);
const indentedCode = '    ## 伪标题\n    2026 命令  ';
check('T-63 indented code keeps leading whitespace through the note wrapper',
  textOf(test.MemoryStructuredText({ text: indentedCode, preserveNoteLines: true })) === indentedCode);

console.log(JSON.stringify({ passed, failed }));
process.exit(failed ? 1 : 0);
