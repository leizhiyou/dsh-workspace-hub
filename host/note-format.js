const KNOWN_SECTION_LABELS = /^(?:本轮概要|关键点|下一步|结果|改动|验证|风险|风险与限制|遗留|交接|交付要点|验收样本|边界|说明|背景|处理|待确认)$/;
const TOP_POINT = /^([1-9]\d*)[.、)][ \t]+(\S.*)$/;
const SUB_POINT = /^ {3}([1-9]\d*)\.([1-9]\d*)[ \t]+(\S.*)$/;
const BULLET_POINT = /^( {0,3})[-*•·][ \t]+(\S.*)$/;
const BLOCK_START = /^(?:[ \t]|#{1,6}(?:\s|$)|`{3,}|~{3,}|>|(?:[-*_][ \t]*){3,}$)/;
const PAIRS = new Map(Object.entries({
  '(': ')', '（': '）', '[': ']', '【': '】', '{': '}', '｛': '｝', '［': '］', '〔': '〕',
  '《': '》', '〈': '〉', '「': '」', '『': '』', '“': '”', '‘': '’', '«': '»', '‹': '›', '"': '"', "'": "'",
}));
const CLOSERS = new Set(PAIRS.values());
const QUOTES = new Set(['」', '』', '”', '’', '»', '›', '"', "'"]);
const LINE_BREAK = /\r\n?|\n/;

/** Validate presence without trimming indentation or hard line breaks from content. */
export function noteText(value) {
  return typeof value === 'string' && value.trim() ? value : '';
}

/** Split only plain-text boundaries. Null means a delimiter may continue on another line. */
function splitClauses(text) {
  const out = [];
  const stack = [];
  // Don't guess about links, raw URLs, or emphasis spanning a boundary.
  const rich = /(?:\]\(|[a-z][\w+.-]*:\/\/|\bwww\.|[*_~])/i.test(text);
  let codeWidth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (!codeWidth && ch === '\\') { i += 1; continue; }
    if (ch === '`') {
      let end = i + 1;
      while (text[end] === '`') end += 1;
      const width = end - i;
      if (codeWidth === 0) codeWidth = width;
      else if (codeWidth === width) codeWidth = 0;
      i = end - 1;
      continue;
    }
    if (codeWidth) continue;
    if ((ch === "'" || ch === '’') && /\p{L}/u.test(text[i - 1] || '') && /\p{L}/u.test(text[i + 1] || '')) continue;
    if (stack.at(-1) === ch) { stack.pop(); continue; }
    if (QUOTES.has(stack.at(-1))) continue;
    if (PAIRS.has(ch)) { stack.push(PAIRS.get(ch)); continue; }
    if (CLOSERS.has(ch)) return null;
    if (rich || stack.length || !'。！？；;!?'.includes(ch)) continue;
    let end = i + 1;
    while (end < text.length && '。！？；;!?…'.includes(text[end])) end += 1;
    i = end - 1;
    // ASCII separators without space can belong to shell tokens, URLs, etc.
    if (';!?'.includes(ch) && !/[ \t]/.test(text[end] || '')) continue;
    let next = end;
    while (next < text.length && /[ \t]/.test(text[next])) next += 1;
    if (next < text.length && !BLOCK_START.test(text.slice(next))) {
      out.push(text.slice(start, end));
      start = next;
      i = next - 1;
    }
  }
  if (codeWidth || stack.length) return null;
  out.push(text.slice(start));
  return out;
}

/** Result fields also feed shared notes. Null means keep the field as a verbatim block. */
export function splitReadableItems(value) {
  const lines = String(value ?? '').split(LINE_BREAK).filter((line) => line.trim());
  const marked = lines.map((line, index) => {
    const number = TOP_POINT.exec(line);
    const bullet = BULLET_POINT.exec(line);
    if (number && number[1] === String(index + 1)) return number[2];
    return bullet && !bullet[1] ? bullet[2] : null;
  });
  const isList = marked.length > 0 && marked.every((item) => item !== null);
  if (!isList && lines.some((line) => TOP_POINT.test(line) || BULLET_POINT.test(line))) return null;
  const points = [];
  for (const line of isList ? marked : lines) {
    if (BLOCK_START.test(line) || / {2,}$/.test(line)) return null;
    const clauses = splitClauses(line);
    if (!clauses) return null;
    points.push(...clauses);
  }
  return points;
}

/**
 * T-47/T-49/T-50: H2 groups and flat 1. or indented 1.x points. Recognize only
 * explicit, coherent lists. Paragraphs, continuations, code blocks and unknown
 * structures fall back to the entire original input (including whitespace).
 */
export function normalizeSharedNoteFormat(input) {
  const raw = String(input ?? '');
  const lines = raw.split(/(\r\n?|\n)/);
  const labelled = !lines.some((line, index) => index % 2 === 0 && /^#{1,6}[ \t]/.test(line));
  const sections = [];
  let section;
  let top;
  for (let index = 0; index < lines.length; index += 2) {
    const line = lines[index];
    if (!line.trim()) continue;
    const heading = /^(#{2,3})[ \t]+(\S.*)$/.exec(line);
    const label = labelled && KNOWN_SECTION_LABELS.test(line);
    if (heading || label) {
      section = { level: label ? 0 : heading[1].length, title: label ? line : heading[2], index, items: [] };
      sections.push(section);
      top = null;
      continue;
    }
    if (!section || / {2,}$/.test(line)) return raw;
    const sub = SUB_POINT.exec(line);
    const number = TOP_POINT.exec(line);
    const bullet = BULLET_POINT.exec(line);
    const text = sub?.[3] ?? number?.[2] ?? bullet?.[2];
    if (!text || BLOCK_START.test(text)) return raw;
    const clauses = splitClauses(text);
    if (!clauses) return raw;
    if (sub || bullet?.[1]) {
      if (!top || bullet?.[1].length === 1) return raw;
      if (sub && (sub[1] !== String(section.items.length) || sub[2] !== String(top.subs.length + 1))) return raw;
      if (!sub) lines[index] = `   ${section.items.length}.${top.subs.length + 1} ${text}`;
      top.subs.push(text);
    } else {
      if (number && number[1] !== String(section.items.length + 1)) return raw;
      top = { index, text, clauses, subs: [] };
      section.items.push(top);
    }
  }
  if (!sections.some(({ items }) => items.length)) return raw;
  if (labelled && sections.some(({ items }) => !items.length)) return raw;
  // Old notes had an optional H2 document title and then H3 groups. Keep the
  // title, even if it has no body. Don't flatten any other mixed hierarchy.
  if (sections.some(({ level }) => level === 3)
      && sections.some(({ level, items }, index) => level === 2 && (index !== 0 || items.length))) return raw;
  for (const { level, title, index, items } of sections) {
    if (level !== 2) lines[index] = `## ${title}`;
    items.forEach(({ index: itemIndex, text, clauses, subs }, offset) => {
      const n = offset + 1;
      if (subs.length || clauses.length === 1) {
        if (!lines[itemIndex].startsWith(`${n}.`)) lines[itemIndex] = `${n}. ${text}`;
        return;
      }
      // Adding generated subpoints is safe here: there are no existing 1.x
      // labels to move, including lines that might look like indented decimals.
      const eol = lines[itemIndex + 1] || lines[itemIndex - 1] || '\n';
      lines[itemIndex] = [`${n}. ${clauses[0]}`, ...clauses.slice(1).map((sub, i) => `   ${n}.${i + 1} ${sub}`)].join(eol);
    });
  }
  return lines.join('') || raw;
}
