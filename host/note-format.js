/**
 * Canonical shared-note layout follows the accepted T-47/T-49/T-50 notes:
 *   ## 短分组标题
 *   1. 主题（或单个要点）
 *      1.1 要点
 *      1.2 要点
 *   ## 下一个分组
 *   1. ...
 * Multiple H2 sections are allowed; there are no H3 sections or document-title
 * headings. A section may be a flat numbered list or numbered topics with
 * indented 1.x details. Plain unstructured text is left untouched.
 */
const KNOWN_SECTION_LABELS = /^(?:本轮概要|关键点|下一步|结果|改动|验证|风险|风险与限制|遗留|交接|交付要点|验收样本|边界|说明|背景|处理|待确认)$/;

function splitClauses(text) {
  const value = String(text || '').trim();
  if (!value) return [];
  const out = [];
  let current = '';
  let depth = 0;
  let inCode = false;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    current += ch;
    if (ch === '`') { inCode = !inCode; continue; }
    if (inCode) continue;
    if (ch === '（' || ch === '(') { depth += 1; continue; }
    if (ch === '）' || ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (depth === 0 && '。！？；;!?'.includes(ch) && value.slice(i + 1).trim()) {
      out.push(current.trim());
      current = '';
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function expandItems(items) {
  const out = [];
  for (const item of items) {
    const clauses = splitClauses(item.text);
    if (clauses.length === 0) continue;
    const topText = clauses.shift();
    const subs = [];
    for (const clause of clauses) subs.push(clause);
    for (const sub of item.subs) {
      for (const clause of splitClauses(sub)) subs.push(clause);
    }
    out.push({ text: topText, subs });
  }
  return out;
}

export function normalizeSharedNoteFormat(input) {
  const raw = String(input ?? '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  let lines = raw.split('\n').map((line) => line.replace(/[ \t]+$/g, ''));
  const hasHeading = lines.some((line) => /^\s*#{1,6}\s+/.test(line));
  if (!hasHeading) {
    let labelled = false;
    lines = lines.map((line) => {
      const label = line.trim();
      if (KNOWN_SECTION_LABELS.test(label)) {
        labelled = true;
        return `## ${label}`;
      }
      return line;
    });
    const hasList = lines.some((line) => /^\s*(?:\d+[.)、]?\s+|[-*•·]\s+)/.test(line));
    if (!labelled && !hasList) return raw;
    if (!labelled) return raw;
  }
  const sections = [];
  const preamble = [];
  let current = null;
  for (const line of lines) {
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      const text = heading[1].trim();
      if (!text) continue;
      current = { heading: text, body: [] };
      sections.push(current);
      continue;
    }
    if (current) current.body.push(line);
    else preamble.push(line);
  }
  if (sections.length === 0) return raw;
  const out = [];
  const pre = preamble.map((l) => l.trim()).filter(Boolean);
  if (pre.length > 0) out.push(...pre, '');
  let written = 0;
  for (const section of sections) {
    const body = section.body;
    const hasContent = body.some((line) => line.trim());
    if (!hasContent) continue;
    const items = [];
    let top = null;
    for (const rawLine of body) {
      const line = rawLine.trim();
      if (!line) continue;
      const nested = rawLine.match(/^\s+(?:(\d+(?:\.\d+)+)[.)、]?\s+|[-*•·]\s+)(.*)$/);
      if (nested) {
        if (top) top.subs.push(nested[2].trim());
        else {
          top = { text: line.replace(/^(?:\d+(?:\.\d+)*[.)、]?\s+|[-*•·]\s+)/, '').trim(), subs: [] };
          items.push(top);
        }
        continue;
      }
      const item = rawLine.match(/^\s*(?:(\d+)[.)、]?\s+|[-*•·]\s+)(.*)$/);
      if (item) {
        top = { text: item[2].trim(), subs: [] };
        items.push(top);
        continue;
      }
      top = { text: line, subs: [] };
      items.push(top);
    }
    if (items.length === 0) continue;
    const expanded = expandItems(items);
    if (written > 0) out.push('');
    out.push(`## ${section.heading}`);
    expanded.forEach((it, index) => {
      const n = index + 1;
      out.push(`${n}. ${it.text}`);
      it.subs.forEach((sub, subIndex) => out.push(`   ${n}.${subIndex + 1} ${sub}`));
    });
    written += 1;
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.join('\n');
}
