'use strict';
// The wiki underline as rules, over a plain document object shaped like CodeMirror's Text: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { wikiMarks, frontmatterEnd } = require('../src/editor/wiki-marks');
const { wikiRegexes } = require('../src/logic/wiki');

function textDoc(text) {
  const lines = []; let from = 0;
  text.split('\n').forEach((t, i) => { lines.push({ number: i + 1, from, to: from + t.length, text: t }); from += t.length + 1; });
  return { lines: lines.length, line: (n) => lines[n - 1], lineAt: (pos) => lines.find((l) => pos >= l.from && pos <= l.to) || lines[lines.length - 1], length: text.length };
}
const entry = (name, path) => ({ name, path });
function wikiOf(entries, colors) {
  const byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
  return { regs: wikiRegexes(entries.map((e) => e.name)), byName, colorOf: (e) => (colors || {})[e.name] || '' };
}

test('frontmatterEnd: the line of the closing ---, or 0', () => {
  assert.equal(frontmatterEnd(textDoc('---\ntype: wiki\n---\nBody')), 3);
  assert.equal(frontmatterEnd(textDoc('Body\n---\nx')), 0);
  assert.equal(frontmatterEnd(textDoc('---\nno end')), 0);
});

test('names of wiki entries are marked, with the entry path, in text order', () => {
  const tess = entry('Tess', 'W/Tess.md'), cal = entry('Cal', 'W/Cal.md');
  const doc = textDoc('Tess met Cal.\nNobody here.');
  const marks = wikiMarks(doc, [{ from: 0, to: doc.length }], wikiOf([tess, cal]), null);
  assert.deepEqual(marks.map((m) => [m.from, m.to, m.path, m.cls]), [[0, 4, 'W/Tess.md', 'wr-wiki'], [9, 12, 'W/Cal.md', 'wr-wiki']]);
});

test('a note does not mark its own name; a colored entry carries its color', () => {
  const tess = entry('Tess', 'W/Tess.md'), cal = entry('Cal', 'W/Cal.md');
  const doc = textDoc('Tess and Cal');
  const marks = wikiMarks(doc, [{ from: 0, to: doc.length }], wikiOf([tess, cal], { Cal: '#c00' }), tess);
  assert.deepEqual(marks.map((m) => [m.path, m.cls, m.color]), [['W/Cal.md', 'wr-wiki is-colored', '#c00']]);
});

test('the properties at the top are skipped, and only the visible ranges are looked at', () => {
  const tess = entry('Tess', 'W/Tess.md');
  const doc = textDoc('---\naliases: Tess\n---\nTess here\n\nTess far away');
  const w = wikiOf([tess]);
  assert.deepEqual(wikiMarks(doc, [{ from: 0, to: doc.length }], w, null).map((m) => m.from), [22, 33]);
  const farFrom = doc.line(6).from;
  assert.deepEqual(wikiMarks(doc, [{ from: farFrom, to: doc.length }], w, null).map((m) => m.from), [33]);
  assert.deepEqual(wikiMarks(doc, [{ from: 0, to: doc.length }], { regs: [], byName: new Map(), colorOf: () => '' }, null), []);
});
