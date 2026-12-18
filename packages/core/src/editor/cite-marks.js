'use strict';
// Citations in the text, as rules: which [@key] and @key stretches on screen are citations, and whether each is shown as
// formatted text (a widget, when you are not editing it), as a coloured tag, or as a tag for a source that is missing. It
// takes the document as an object shaped like CodeMirror's Text, so it needs neither CodeMirror nor Obsidian; the editor
// extension only turns what it returns into the editor's own decorations. Moved out of src/plugin.js (phase 5).
const { citeMatches } = require('../logic/cite');
const { frontmatterEnd } = require('./wiki-marks');

// o: {
//   item(key)             the source with that key, or null
//   known                 whether the sources have been read (a missing one is only called missing then)
//   fmtOn, style          show formatted citations (Live Preview, Zotero read), in this style
//   sel                   the editor's selection ranges [{ from, to, head, empty }]: a citation being edited stays as text
//   look                  extra attributes for the marks (the user's colour)
//   format(src, narrative, style, need)   the formatted text and tip, or null; adds sources it still needs to `need`
// }
// Returns { marks, need }. A mark is { type: 'widget', from, to, text, tip, key } or
// { type: 'mark', from, to, cls, attrs }, in text order of each citation.
function citeMarks(doc, visibleRanges, o) {
  const marks = [], need = [];
  const fmEnd = frontmatterEnd(doc), look = o.look || {};
  let fence = false;
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (/^\s*(```|~~~)/.test(line.text)) fence = !fence;
      else if (!fence && line.number > fmEnd && line.text.includes('@')) {
        for (const c of citeMatches(line.text)) {
          if (!c.bracket && !o.item(c.keys[0].key)) continue;
          const a = line.from + c.from, b = line.from + c.to;
          if (o.fmtOn && c.keys.every((k) => o.item(k.key)) && !(o.sel || []).some((r) => (r.empty ? r.head > a && r.head < b : r.from < b && r.to > a))) {
            const f = o.format(line.text.slice(c.from, c.to), !c.bracket, o.style, need);
            if (f) { marks.push({ type: 'widget', from: a, to: b, text: f.text, tip: f.tip, key: c.keys.length === 1 ? c.keys[0].key : '' }); continue; }
          }
          if (c.bracket) marks.push({ type: 'mark', from: a, to: b, cls: 'wr-cite', attrs: Object.assign({}, look) });
          for (const k of c.keys) {
            const miss = o.known && !o.item(k.key);
            marks.push({ type: 'mark', from: line.from + k.from, to: line.from + k.to, cls: 'wr-cite-key' + (c.bracket ? '' : ' wr-cite') + (miss ? ' is-missing' : ''), attrs: Object.assign({ 'data-cite': k.key }, look) });
          }
        }
      }
      pos = line.to + 1;
    }
  }
  return { marks, need };
}

module.exports = { citeMarks };
