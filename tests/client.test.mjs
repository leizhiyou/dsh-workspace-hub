import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8');
let loaded = null;
const sandbox = {
  window: { __ModuleLoader__: { load(def) { loaded = def; } } },
  console,
};
vm.runInNewContext(source, sandbox, { filename: 'client.js' });
const fakeReact = { createElement: (type, props, ...children) => ({ type, props, children }) };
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

check('client exports its slot plugin shape and pure test hooks', Array.isArray(plugin.inject) && typeof plugin.apply === 'function' && typeof test.sessionLinkDisplay === 'function');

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

check('batch helpers accept only terminal unarchived tasks for archive', test.canBulkArchiveTask({ status: 'done' }) && test.canBulkArchiveTask({ status: 'cancelled' }) && test.canBulkArchiveTask({ status: 'failed' }) && !test.canBulkArchiveTask({ status: 'in_progress' }) && !test.canBulkArchiveTask({ status: 'done', archivedAt: 'x' }));
check('batch helper accepts archived tasks for restore', test.canBulkRestoreTask({ archivedAt: 'x' }) && !test.canBulkRestoreTask({ archivedAt: null }));

console.log(JSON.stringify({ passed, failed }));
process.exit(failed ? 1 : 0);
