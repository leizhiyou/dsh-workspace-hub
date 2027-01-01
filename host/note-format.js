/**
 * Canonical shared-note layout used by all seven note sources:
 *   ## short title
 *   ### short section
 *   1. one flat point per line
 *   ...
 * Old nested outlines (for example `1. 交付范围` followed by `   1.1 ...`) are
 * converted into `### 交付范围` plus flat `1.` points. Plain unstructured text
 * is left untouched so arbitrary notes keep their original wording.
 */
export function normalizeSharedNoteFormat(input) {
  const raw = String(input ?? '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  const lines = raw.split('\n').map((line) => line.replace(/[ \t]+$/g, ''));
  const structured = lines.some((line) => /^#{1,6}\s+/.test(line.trim()) || /^\s*\d+(?:\.\d+)*[.)、]?\s+/.test(line));
  if (!structured) return raw;
  const nextNonEmpty = (index) => {
    for (let j = index + 1; j < lines.length; j += 1) {
      if (lines[j].trim()) return lines[j];
    }
    return '';
  };
  const out = [];
  let titleSeen = false;
  let itemCount = 0;
  const blank = () => {
    if (out.length > 0 && out[out.length - 1] !== '') out.push('');
  };
  const heading = (text, level) => {
    blank();
    out.push(`${'#'.repeat(level)} ${text}`);
    itemCount = 0;
  };
  const point = (text) => {
    const value = String(text || '').trim();
    if (!value) return;
    itemCount += 1;
    out.push(`${itemCount}. ${value}`);
  };
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) continue;
    const headingMatch = line.match(/^#{1,6}\s+(.*)$/);
    if (headingMatch) {
      const text = headingMatch[1].trim();
      if (!text) continue;
      if (!titleSeen) {
        heading(text, 2);
        titleSeen = true;
      } else {
        heading(text, 3);
      }
      continue;
    }
    const nested = rawLine.match(/^\s+\d+(?:\.\d+)+\s+(.*)$/);
    if (nested) {
      point(nested[1]);
      continue;
    }
    const top = rawLine.match(/^(\d+)[.)、]?\s+(.*)$/);
    if (top) {
      const text = top[2].trim();
      const next = nextNonEmpty(i);
      if (next && /^\s+\d+(?:\.\d+)+\s+/.test(next)) {
        if (!titleSeen) {
          heading(text, 2);
          titleSeen = true;
        } else {
          heading(text, 3);
        }
        continue;
      }
      point(text);
      continue;
    }
    const bullet = rawLine.match(/^\s*[-*•·]\s+(.*)$/);
    if (bullet) {
      point(bullet[1]);
      continue;
    }
    blank();
    out.push(line);
  }
  const cleaned = [];
  for (const line of out) {
    if (line === '' && (cleaned.length === 0 || cleaned[cleaned.length - 1] === '')) continue;
    cleaned.push(line);
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1] === '') cleaned.pop();
  return cleaned.join('\n');
}
