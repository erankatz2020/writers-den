'use strict';
// Script styling as rules: a class for each line of a script by its element. Takes a document shaped like CodeMirror's Text, so
// it needs neither CodeMirror nor Obsidian; the editor extension turns the marks into line decorations.
const { lineTypes } = require('../logic/fountain');

// visibleRanges: [{ from, to }]; open: the line number (from 1) being typed on, or 0. Returns [{ from, cls }] for each line start.
function scriptLineMarks(doc, visibleRanges, open) {
  const lines = []; for (let n = 1; n <= doc.lines; n++) lines.push(doc.line(n).text);
  const ty = lineTypes(lines, open ? open - 1 : -1), out = [], seen = new Set();
  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const t = ty[line.number - 1];
        if (t && t !== 'meta' && t !== 'blank') out.push({ from: line.from, cls: 'wd-sc wd-sc-' + t });
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }
  return out;
}

module.exports = { scriptLineMarks };
