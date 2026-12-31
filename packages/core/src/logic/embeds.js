'use strict';
// What the writing page can show in place of its Markdown: where the tables are, which part of a note an ![[embed]] names.
const { EX_RULE, exCells } = require('./export');

/** One row's cells with their places in the line: [{ text, from, to }], split as exCells does. */
function cellSpans(line) {
  const end = line.replace(/\s+$/, '').length, out = [];
  let k = line.length - line.replace(/^\s+/, '').length;
  if (line[k] === '|') k++;
  for (let start = k; k <= end; k++) {
    if (line[k] === '\\' && line[k + 1] === '|') { k++; continue; }
    if (k < end && line[k] !== '|') continue;
    const raw = line.slice(start, k), lead = raw.length - raw.replace(/^\s+/, '').length;
    if (k < end || raw.trim()) out.push({ text: raw.trim().replace(/\\\|/g, '|'), from: start + (raw.trim() ? lead : Math.min(1, raw.length)), to: start + (raw.trim() ? raw.replace(/\s+$/, '').length : Math.min(1, raw.length)) });
    start = k + 1;
  }
  return out;
}

/** The tables in a note's lines: [{ first, last (line numbers from 0), align, rows: [[text]] }]; the first row is the heading.
 * `skip`: how many lines at the top to leave out (the properties). The same tables an export finds. */
function tablesIn(lines, skip = 0) {
  const out = [];
  let fence = '';
  for (let k = skip; k < lines.length; k++) {
    const mark = /^\s*(```+|~~~+)/.exec(lines[k]);
    if (mark) { if (!fence) fence = mark[1]; else if (mark[1][0] === fence[0] && mark[1].length >= fence.length) fence = ''; continue; }
    if (fence || !lines[k].includes('|') || k + 1 >= lines.length || !lines[k + 1].includes('|') || !EX_RULE.test(lines[k + 1]) || /^>/.test(lines[k])) continue;
    const head = exCells(lines[k]), rule = exCells(lines[k + 1]);
    if (head.length !== rule.length) continue;
    let last = k + 1;
    while (last + 1 < lines.length && lines[last + 1].includes('|') && !/^(```|#{1,6}\s|>)/.test(lines[last + 1])) last++;
    const body = lines.slice(k + 2, last + 1).map(exCells);
    // As many cells as the heading; what is over goes into the last one.
    const rows = [head, ...body.map((r) => head.map((_, c) => (c === head.length - 1 ? r.slice(c).join(' | ') : r[c]) || ''))];
    out.push({ first: k, last, align: rule.map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:/.test(c) ? 'left' : '')), rows });
    k = last;
  }
  return out;
}

const plain = (s) => s.replace(/[*_`=~]|\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The part of a note that `![[Note#Heading]]` or `![[Note#^block]]` shows (sub: what follows the first #); all of it
 * without one. The properties are left out. Null when the note has no such part. */
function noteSection(text, sub = '') {
  const body = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^---\n(?:[\s\S]*?\n)?---(?:\n|$)/, '');
  if (!sub) return body;
  const lines = body.split('\n');
  if (sub[0] === '^') {
    const id = sub.slice(1).trim();
    const at = lines.findIndex((l) => l.trim() === '^' + id || l.trimEnd().endsWith(' ^' + id));
    if (at < 0) return null;
    // The id at the end of a line is that paragraph's (or list item's); on a line of its own, it is that of the lines above.
    let from = at, to = at;
    if (lines[at].trim() === '^' + id) { to = at - 1; while (to > 0 && !lines[to].trim()) to--; from = to; }
    if (!/^\s*([-*+]|\d+[.)])\s/.test(lines[from] || '')) while (from > 0 && lines[from - 1].trim() && !/^#{1,6}\s/.test(lines[from - 1])) from--;
    return lines.slice(from, to + 1).join('\n').replace(/\s\^[\w-]+$/, '');
  }
  const want = plain(sub.split('#').pop());
  let fence = false, from = -1, level = 0;
  for (let k = 0; k < lines.length; k++) {
    if (/^\s*(```|~~~)/.test(lines[k])) fence = !fence;
    const h = !fence && /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(lines[k]);
    if (!h) continue;
    if (from >= 0) { if (h[1].length <= level) return lines.slice(from, k).join('\n'); } else if (plain(h[2]) === want) { from = k; level = h[1].length; }
  }
  return from < 0 ? null : lines.slice(from).join('\n');
}

module.exports = { cellSpans, noteSection, tablesIn };
