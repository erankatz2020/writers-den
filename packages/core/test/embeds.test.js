'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cellSpans, noteSection, tablesIn } = require('../src/logic/embeds');
const { exBlocks, exCells, exFindImages } = require('../src/logic/export');

const TABLE = ['| Name | Age |', '| :-- | --: |', '| Mira | 30 |', '| דנה \\| ד | 41 | more |'];

test('tables are found with their lines, as an export finds them', () => {
  const lines = ['---', 'a: |', '---', 'Text | with a bar', '', ...TABLE, 'after', '```', ...TABLE, '```'];
  const [t, ...more] = tablesIn(lines, 3);
  assert.equal(more.length, 0, 'not the one in code');
  assert.deepEqual([t.first, t.last, t.align], [5, 8, ['left', 'right']]);
  assert.deepEqual(t.rows, [['Name', 'Age'], ['Mira', '30'], ['דנה | ד', '41 | more']]);
  assert.deepEqual(exBlocks(TABLE.join('\n'))[0].rows.map((r) => r.map((c) => c.runs.map((x) => x.text).join(''))), t.rows);
  assert.equal(tablesIn(['a | b', '--- | --- | ---']).length, 0, 'the rule has as many cells as the heading');
});

test('each cell knows its place in the line', () => {
  for (const line of [...TABLE, 'a | b', '  | x||y |  ', '||']) {
    const spans = cellSpans(line);
    assert.deepEqual(spans.map((s) => s.text), exCells(line), line);
    for (const s of spans) if (s.text) assert.equal(line.slice(s.from, s.to).replace(/\\\|/g, '|'), s.text);
  }
});

test('an embed shows the whole note, a heading or a block', () => {
  const note = '---\ntype: wiki\n---\n# Mira\nIntro\n\n## Early *life*\nBorn.\n### School\nYes.\n## Later\nEnd line. ^last\n\n- one\n- two ^two\n';
  assert.match(noteSection(note), /^# Mira\nIntro/);
  assert.equal(noteSection(note, 'early life'), '## Early *life*\nBorn.\n### School\nYes.');
  assert.equal(noteSection(note, 'Mira#School'), '### School\nYes.');
  assert.equal(noteSection(note, '^last'), 'End line.');
  assert.equal(noteSection(note, '^two'), '- two');
  assert.equal(noteSection(note, 'Nothing'), null);
  assert.equal(noteSection('para\none\n\n^x', '^x'), 'para\none');
});

test('pictures in a line, both ways of writing them', () => {
  const found = exFindImages('a ![[map.png|300]] b ![the (old) map](maps/a%20b.png "t") ![](https://x.org/y.png)');
  assert.deepEqual(found.map((x) => [x.img.target, x.img.w, x.img.alt, x.img.web]), [['map.png', 300, '', false], ['maps/a b.png', 0, 'the (old) map', false], ['https://x.org/y.png', 0, '', true]]);
  assert.equal('a ![[map.png|300]] b'.slice(found[0].from, found[0].to), '![[map.png|300]]');
});
