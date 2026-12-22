'use strict';
// The wiki underline, as rules: which stretches of the text on screen are names of the project's wiki entries, and how each is
// marked. It takes the document as an object shaped like CodeMirror's Text (lines, line(n), lineAt(pos): each line has
// number, from, to, text), so it needs neither CodeMirror nor Obsidian; the editor extension only turns the marks it returns
// into the editor's own decorations. Moved out of src/plugin.js (phase 5 of the shared core split).
const { nameKey, wikiMatches } = require('../logic/wiki');

// The line number of the closing --- of the properties at the top, or 0 when the note has none.
function frontmatterEnd(doc) {
  if (doc.lines < 1 || doc.line(1).text !== '---') return 0;
  for (let i = 2; i <= Math.min(doc.lines, 80); i++) if (doc.line(i).text === '---') return i;
  return 0;
}

// The marks for the wiki names in the visible ranges. w: { regs, byName (nameKey of the name, to its entry), colorOf(entry) };
// file: the note being edited (its own name is not marked). Returns [{ from, to, cls, path, color }], in text order.
function wikiMarks(doc, visibleRanges, w, file) {
  const out = [];
  if (!w || !w.regs || !w.regs.length) return out;
  const fmEnd = frontmatterEnd(doc);
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number > fmEnd && line.text.length) {
        for (const [a, b, txt] of wikiMatches(line.text, w.regs)) {
          const target = w.byName.get(nameKey(txt));
          if (!target || target === file) continue;
          const col = w.colorOf(target);
          out.push({ from: line.from + a, to: line.from + b, cls: col ? 'wr-wiki is-colored' : 'wr-wiki', path: target.path, color: col || '' });
        }
      }
      pos = line.to + 1;
    }
  }
  return out;
}

module.exports = { frontmatterEnd, wikiMarks };
