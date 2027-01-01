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
check('a legacy H2 document title keeps its text and version when clear H3 groups become H2',
  normalizeSharedNoteFormat(currentH3Format) === currentH3Format.replace(/^### /gm, '## '),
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

const preserveCases = [
  ['a title-only note with surrounding CRLF and spaces', '\r\n## 决定：保留旧版 3.14  \r\n'],
  ['empty groups alongside sections with real items', '## 旧标题\n\n## 说明\n1. 保留内容。\n\n## 未填写'],
  ['mixed body and numbered points', '## 验证\n2026 年完成。\n1. 仍有说明。\n   3.14 不是编号。'],
  ['an unindented decimal, a calendar year with punctuation and a tab-indented decimal', '## 结果\n3.14 是小数\n2026. 这是年份\n\t3.14 是另一处缩进'],
  ['a decimal lookalike below a compound parent item', '## 数据\n1. 取样；继续。\n   1.1 是最小值。'],
  ['dangling or mismatched nested labels', '## 数据\n   1.1 不猜父项。\n1. 保留说明。'],
  ['a legacy hierarchy with substantive H2 body and ambiguous children', '## 项目\n1. 父级结果。\n### 子节\n1. 子级结果。'],
  ['bare section-like text without explicit list items', '结果\n2026 年已经完成。\n下一步\n3.14 是观察值。'],
  ['escaped punctuation, link target query and raw URL', '## 链接\n1. 查看 [规则?!](https://example.test/?x=1;y=2) 与 https://example.test/?z=3；保持。'],
  ['an inline code continuation on the next line', '## 示例\n1. 写入 `a；\n2. b` 后继续。'],
  ['emphasis and punctuation spanning a potential split', '## 强调\n1. *甲；乙！* 后结束。'],
  ['fence with fake headings and list markers', '## 试验\r\n````md\r\n## 不是小节\r\n1. 示例  \r\n```\r\n````\r\n'],
  ['nested and unclosed fences', '## 试验\n1. 样本\n   ~~~sh\n   3.14 printf # heading\n'],
  ['leading indentation in a code-only note', '    # literal\n    2026 sample  '],
];
for (const [name, value] of preserveCases) {
  check(`T-63 preserves ${name} byte-for-byte`, normalizeSharedNoteFormat(value) === value, normalizeSharedNoteFormat(value));
}
const quoted = '## 引用\n1. 写明「甲；乙！」、"a; b?!"（括号【其中；保留】）和 ``a; `b`?``；再继续。';
const splitQuoted = '## 引用\n1. 写明「甲；乙！」、"a; b?!"（括号【其中；保留】）和 ``a; `b`?``；\n   1.1 再继续。';
check('T-63 splits a plain outer clause only, preserving quotes, brackets and variable-width code', normalizeSharedNoteFormat(quoted) === splitQuoted, normalizeSharedNoteFormat(quoted));
const bullets = '本轮概要\r\n- 一项。\r\n  - 1.25 是值。\r\n\r\n关键点\r\n1、 仍保留。';
const numberedBullets = '## 本轮概要\r\n1. 一项。\r\n   1.1 1.25 是值。\r\n\r\n## 关键点\r\n1. 仍保留。';
check('T-63 converts explicit legacy bullets and labels without changing CRLF or decimal value', normalizeSharedNoteFormat(bullets) === numberedBullets, normalizeSharedNoteFormat(bullets));
check('T-63 all preserved and safely converted samples are idempotent and nonempty',
  [...preserveCases.map(([, value]) => value), bullets, quoted, multiClause, referenceNested, currentH3Format].every((value) => {
    const formatted = normalizeSharedNoteFormat(value);
    return formatted.trim() && normalizeSharedNoteFormat(formatted) === formatted;
  }));

console.log(JSON.stringify({ passed, failed }));
process.exit(failed ? 1 : 0);
