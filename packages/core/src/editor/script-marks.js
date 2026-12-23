'use strict';
// Script styling as rules: a class for each line of a script by its element. Takes a document shaped like CodeMirror's Text, so
// it needs neither CodeMirror nor Obsidian; the editor extension turns the marks into line decorations.
const { lineTypes } = require('../logic/fountain');
const { focusLines } = require('../logic/script-report');

// visibleRanges: [{ from, to }]; open: the line number (from 1) being typed on, or 0. Returns [{ from, cls }] for each line start.
function scriptLineMarks(doc, visibleRanges, open, mode) {
  const lines = []; for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const ty = lineTypes(lines, open ? open - 1 : -1, mode), out = [], seen = new Set();
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const t = ty[line.number - 1];
        if (t && t !== 'meta' && t !== 'blank') out.push({ from: line.from, cls: 'wd-sc wd-sc-' + t + (mode && mode !== 'screenplay' ? ' wd-sc-m-' + mode : '') });
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }
  return out;
}

// The forced-element mark at the start of a line (@ character, . heading, ! action, > transition): the text is in the file as
// Fountain needs it, but like Highland, Beat and Fade In the editor fades it, except on the line being edited. Returns the length
// of the mark (0 for none) for a line of this type.
function forceLen(text, type) {
  const t = text.trimStart(), at = text.length - t.length;
  if ((type === 'character' || type === 'speech') && t.startsWith('@')) return at + 1;
  if (type === 'heading' && /^\.(?!\.)/.test(t)) return at + 1;
  if (type === 'action' && t.startsWith('!')) return at + 1;
  if (type === 'transition' && t.startsWith('>')) return at + 1;
  return 0;
}

// [{ from, to }] of each forced-element mark in view, leaving out the line `open` (from 1), where the writer is typing.
function forceMarks(doc, visibleRanges, open, mode) {
  const lines = []; for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const ty = lineTypes(lines, open ? open - 1 : -1, mode), out = [], seen = new Set();
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const n = line.number === open ? 0 : forceLen(line.text, ty[line.number - 1]);
        if (n) out.push({ from: line.from + n - 1, to: line.from + n });
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }
  return out;
}

// Dialogue focus: every line outside one character's speeches, to be dimmed. Returns [{ from }] (line starts). Empty name: none.
function focusMarks(doc, visibleRanges, name, mode) {
  if (!name) return [];
  const lines = []; for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const keep = focusLines(lines, name, mode), out = [], seen = new Set();
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (!seen.has(line.number)) { seen.add(line.number); if (!keep.has(line.number - 1)) out.push({ from: line.from }); }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }
  return out;
}

module.exports = { scriptLineMarks, forceMarks, forceLen, focusMarks };
