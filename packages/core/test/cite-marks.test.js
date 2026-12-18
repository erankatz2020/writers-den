'use strict';
// Citations in the text as rules, over a plain document object shaped like CodeMirror's Text: no editor, no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { citeMarks } = require('../src/editor/cite-marks');

function textDoc(text) {
  const lines = []; let from = 0;
  text.split('\n').forEach((t, i) => { lines.push({ number: i + 1, from, to: from + t.length, text: t }); from += t.length + 1; });
  return { lines: lines.length, line: (n) => lines[n - 1], lineAt: (pos) => lines.find((l) => pos >= l.from && pos <= l.to) || lines[lines.length - 1], length: text.length };
}
const SOURCES = new Set(['smith2020', 'bowlby1969']);
function run(text, o) {
  const d = textDoc(text), need = [];
  const r = citeMarks(d, [{ from: 0, to: d.length }], Object.assign({
    item: (k) => (SOURCES.has(k) ? { k } : null), known: true, fmtOn: false, style: 'apa', look: {}, sel: [],
    format: (src, narr, st, nd) => { nd.push(src); return { text: '(Formatted)', tip: 'tip' }; },
  }, o || {}));
  return { d, marks: r.marks, need: r.need.concat(need) };
}
const at = (text, m) => text.slice(m.from, m.to);

test('a bracketed citation is a tag with a mark on each key; a missing source is called missing', () => {
  const text = 'See [@smith2020; @nobody2000].';
  const { marks } = run(text);
  assert.deepEqual(marks.map((m) => [at(text, m), m.cls]), [
    ['[@smith2020; @nobody2000]', 'wr-cite'],
    ['@smith2020', 'wr-cite-key'],
    ['@nobody2000', 'wr-cite-key is-missing'],
  ]);
  assert.equal(marks[1].attrs['data-cite'], 'smith2020');
});

test('a missing source is only called missing once the sources have been read', () => {
  const { marks } = run('See [@nobody2000].', { known: false });
  assert.ok(marks.every((m) => !/is-missing/.test(m.cls)));
});

test('a bare @key counts only when the source exists', () => {
  const text = 'As @smith2020 said, mail me@example.com or @nobody2000.';
  const { marks } = run(text);
  assert.deepEqual(marks.map((m) => [at(text, m), m.cls]), [['@smith2020', 'wr-cite-key wr-cite']]);
});

test('formatted citations become widgets, except where the cursor or selection is', () => {
  const text = 'Love [@smith2020] lasts.';
  const w = run(text, { fmtOn: true });
  assert.deepEqual(w.marks.map((m) => [m.type, at(text, m), m.text, m.key]), [['widget', '[@smith2020]', '(Formatted)', 'smith2020']]);
  assert.deepEqual(w.need, ['[@smith2020]']);
  const editing = run(text, { fmtOn: true, sel: [{ from: 8, to: 8, head: 8, empty: true }] });
  assert.equal(editing.marks[0].type, 'mark', 'the citation being edited stays as text');
  const away = run(text, { fmtOn: true, sel: [{ from: 0, to: 0, head: 0, empty: true }] });
  assert.equal(away.marks[0].type, 'widget');
});

test('a citation with a missing source in it is not formatted', () => {
  const { marks } = run('Both [@smith2020; @nobody2000].', { fmtOn: true });
  assert.ok(marks.every((m) => m.type === 'mark'));
});

test('the properties and fenced code are skipped; the colour is passed on', () => {
  const text = '---\nsource: [@smith2020]\n---\n```\n[@smith2020]\n```\nOut [@bowlby1969].';
  const { marks } = run(text, { look: { style: '--wr-cite-color: #c00' } });
  assert.deepEqual(marks.map((m) => at(text, m)), ['[@bowlby1969]', '@bowlby1969']);
  assert.equal(marks[0].attrs.style, '--wr-cite-color: #c00');
});
