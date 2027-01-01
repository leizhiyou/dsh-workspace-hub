import { normalizeSharedNoteFormat } from '../host/note-format.js';
import { TASK_NOTE_SOURCES } from '../host/constants.js';

let passed = 0;
let failed = 0;
function check(name, condition, extra) {
  if (condition) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); }
}

const referenceNested = [
  '## 交付要点',
  '1. 确认层与去向',
  '   1.1 「确认生效」先打开确认层。',
  '   1.2 取消不改状态，确认后才生效。',
  '2. 归档与恢复',
  '   2.1 恢复后仍是待确认候选。',
  '',
  '## 验证',
  '1. 全量测试通过。',
].join('\n');
check('reference T-49/T-50 style with H2 groups, numbered topics and 1.x details stays canonical',
  normalizeSharedNoteFormat(referenceNested) === referenceNested, normalizeSharedNoteFormat(referenceNested));
const referenceFallback = [
  '## 结果',
  '1. 完成任务并验证主流程。',
  '2. 补充交接说明。',
  '',
  '## 交接',
  '1. 改动',
  '   1.1 修改了导出模块。',
  '   1.2 补充回滚脚本。',
  '2. 验证',
  '   2.1 tests pass。',
  '3. 下一步',
  '   3.1 上线后观察一次。',
].join('\n');
check('reference T-47 style flat result plus nested handoff is preserved',
  normalizeSharedNoteFormat(referenceFallback) === referenceFallback, normalizeSharedNoteFormat(referenceFallback));
const currentH3Format = [
  '## T-45 实现记录（版本 775019b）',
  '',
  '### 交付范围',
  '1. 新增 set_next_step。',
  '2. 任务详情展示推进卡片。',
  '',
  '### 验证',
  '1. 全量测试通过。',
].join('\n');
check('a document-title H2 followed by H3 sections is converted to H2 content groups; empty title is dropped',
  normalizeSharedNoteFormat(currentH3Format) === ['## 交付范围', '1. 新增 set_next_step。', '2. 任务详情展示推进卡片。', '', '## 验证', '1. 全量测试通过。'].join('\n'),
  normalizeSharedNoteFormat(currentH3Format));
check('normalization is idempotent for canonical notes', normalizeSharedNoteFormat(referenceNested) === referenceNested && normalizeSharedNoteFormat(normalizeSharedNoteFormat(currentH3Format)) === normalizeSharedNoteFormat(currentH3Format));
check('plain unstructured note text is left unchanged', normalizeSharedNoteFormat('一段没有标题和编号的说明。\n第二句。') === '一段没有标题和编号的说明。\n第二句。');
const memoryStyle = '本轮概要\n1. 结果已提交。\n\n关键点\n1. 回归通过。\n2. 文档已更新。\n\n下一步\n1. 等待验收。';
check('shared-memory label lines become H2 groups with numbered points',
  normalizeSharedNoteFormat(memoryStyle) === '## 本轮概要\n1. 结果已提交。\n\n## 关键点\n1. 回归通过。\n2. 文档已更新。\n\n## 下一步\n1. 等待验收。', normalizeSharedNoteFormat(memoryStyle));
const multiClause = '## 交付范围\n1. A1：先授权；再做回传。\n2. 单句要点保留。\n3. 括号内分号（甲；乙）不拆。';
check('multi-clause numbered items are split into one numbered clause per line, keeping parentheses intact',
  normalizeSharedNoteFormat(multiClause) === ['## 交付范围', '1. A1：先授权；', '   1.1 再做回传。', '2. 单句要点保留。', '3. 括号内分号（甲；乙）不拆。'].join('\n'), normalizeSharedNoteFormat(multiClause));
check('all seven shared-note sources are registered',
  Object.keys(TASK_NOTE_SOURCES).join(',') === 'ai,collaborator,shared-memory,submit-fallback,user,collaborator-report,manual-transcription',
  Object.keys(TASK_NOTE_SOURCES));

console.log(JSON.stringify({ passed, failed }));
process.exit(failed ? 1 : 0);
