import { normalizeSharedNoteFormat } from '../host/note-format.js';
import { TASK_NOTE_SOURCES } from '../host/constants.js';

let passed = 0;
let failed = 0;
function check(name, condition, extra) {
  if (condition) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); }
}

const nested = [
  '## T-45 实现记录（版本 775019b）',
  '1. 交付范围',
  '   1.1 新增 set_next_step。',
  '   1.2 权限校验。',
  '2. UI',
  '   2.1 详情卡片。',
  '   2.2 列表摘要。',
  '',
  '## 提交用户验收',
  '1. 请核对。',
  '2. 已知边界。',
].join('\n');
const canonical = normalizeSharedNoteFormat(nested);
check('nested numbered outlines are normalized to one H2 title, H3 sections and flat 1. points',
  canonical === [
    '## T-45 实现记录（版本 775019b）',
    '',
    '### 交付范围',
    '1. 新增 set_next_step。',
    '2. 权限校验。',
    '',
    '### UI',
    '1. 详情卡片。',
    '2. 列表摘要。',
    '',
    '### 提交用户验收',
    '1. 请核对。',
    '2. 已知边界。',
  ].join('\n'), canonical);
check('normalization is idempotent for canonical notes', normalizeSharedNoteFormat(canonical) === canonical);
check('plain unstructured note text is left unchanged', normalizeSharedNoteFormat('一段没有标题和编号的说明。\n第二句。') === '一段没有标题和编号的说明。\n第二句。');
const memoryStyle = '## 本轮概要\n1. 结果已提交。\n\n## 关键点\n1. 回归通过。\n2. 文档已更新。\n\n## 下一步\n1. 等待验收。';
const normalizedMemory = normalizeSharedNoteFormat(memoryStyle);
check('shared-memory style multiple H2 headings become one title plus H3 sections',
  normalizedMemory.startsWith('## 本轮概要\n1. 结果已提交。\n\n### 关键点\n1. 回归通过。\n2. 文档已更新。\n\n### 下一步\n1. 等待验收。'), normalizedMemory);
const bulletStyle = '## 发布说明\n- 第一项\n- 第二项\n  * 子项';
check('bullet points under a heading become flat numbered points', normalizeSharedNoteFormat(bulletStyle) === '## 发布说明\n1. 第一项\n2. 第二项\n3. 子项', normalizeSharedNoteFormat(bulletStyle));
check('all seven shared-note sources are registered',
  Object.keys(TASK_NOTE_SOURCES).join(',') === 'ai,collaborator,shared-memory,submit-fallback,user,collaborator-report,manual-transcription',
  Object.keys(TASK_NOTE_SOURCES));

console.log(JSON.stringify({ passed, failed }));
process.exit(failed ? 1 : 0);
