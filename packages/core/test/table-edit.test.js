'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cellChange, cellText, cellValue, editTable, newTable, tableLines, tablePlace, fillTable, moveIn, tabCells } = require('../src/logic/table-edit');
const { tablesIn } = require('../src/logic/embeds');

const read = (lines) => tablesIn(lines)[0];
const T = { align: ['left', '', 'right'], rows: [['Name', 'Role', 'Age'], ['Mira', 'a | b', '30'], ['דנה', '', '41']] };

test('a table is written so that it reads back the same', () => {
  for (const t of [T, newTable(3, 4), newTable(1, 1), newTable(2, 1)]) {
    const got = read(tableLines(t));
    assert.deepEqual([got.align, got.rows], [t.align, t.rows]);
  }
});

test('writing in a cell changes that cell only, whatever the row looks like', () => {
  const rows = ['|Mira|  thief  | 30 |', 'Mira | thief | 30', '| Mira |', '| Mira | | 30 | more |', '|||', '| a \\| b | [[M\\|x]] | c\\|', '  | Mira | thief | 30 |'];
  for (const line of rows) for (const value of ['', 'new', 'two\nlines ', 'a|b', '[[Mira|her]]']) for (const col of [0, 1, 2]) {
    const before = read(['| a | b | c |', '|---|---|---|', line]).rows[1];
    const c = cellChange(line, before, col, value), next = line.slice(0, c.from) + c.insert + line.slice(c.to);
    const want = before.slice();
    want[col] = cellText(value);
    assert.deepEqual(read(['| a | b | c |', '|---|---|---|', next]).rows[1], want, JSON.stringify([line, value, col, next]));
  }
  const c = cellChange('|Mira|  thief  | 30 |', ['Mira', 'thief', '30'], 1, 'spy');
  assert.deepEqual([c.from, c.to, c.insert], [8, 13, 'spy'], 'the spacing stays');
  assert.equal(cellValue(cellText('one\ntwo')), 'one\ntwo');
});

test('rows and columns are added, moved and deleted', () => {
  const names = (what, r, c) => { const t = editTable(T, what, r, c); return t && [t.rows.map((x) => x[0]), t.rows[0], t.align, t.row, t.col]; };
  assert.deepEqual(names('row-below', 1, 2), [['Name', 'Mira', '', 'דנה'], T.rows[0], T.align, 2, 2]);
  assert.deepEqual(names('row-above', 1, 0)[0], ['Name', '', 'Mira', 'דנה']);
  assert.equal(names('row-above', 0, 0), null);
  assert.deepEqual(names('row-down', 0, 0)[0], ['Mira', 'Name', 'דנה']);
  assert.equal(names('row-down', 2, 0), null);
  assert.deepEqual(names('row-delete', 0, 1).slice(0, 2), [['Mira', 'דנה'], T.rows[1]]);
  assert.deepEqual(names('row-delete', 2, 1).slice(3), [1, 1]);
  assert.equal(editTable(newTable(1, 2), 'row-delete', 0, 0), null);
  assert.deepEqual(names('col-after', 0, 0).slice(1), [['Name', '', 'Role', 'Age'], ['left', '', '', 'right'], 0, 1]);
  assert.deepEqual(names('col-back', 0, 2).slice(1), [['Name', 'Age', 'Role'], ['left', 'right', ''], 0, 1]);
  assert.equal(names('col-forward', 0, 2), null);
  assert.deepEqual(names('col-delete', 1, 2).slice(1), [['Name', 'Role'], ['left', ''], 1, 1]);
  assert.equal(editTable(newTable(2, 1), 'col-delete', 0, 0), null);
  assert.deepEqual(names('align-none', 1, 0)[2], ['', '', 'right']);
  assert.equal(T.rows.length, 3, 'the table it was given is not changed');
});

test('a new table never lands inside something else', () => {
  const lines = ['---', 'a: 1', '---', 'One', 'two', '', '| a |', '|---|', '| b |', '', '```', 'code', '```', 'end'];
  assert.deepEqual([0, 3, 4, 5, 7, 10, 11, 12, 13].map((at) => tablePlace(lines, at, 3)), [2, 4, 4, 5, 8, 12, 12, 12, 13]);
  assert.equal(tablePlace(['```', 'x'], 1), 1);
  assert.equal(tablePlace([''], 0), 0);
});

test('a row or a column is taken to another place', () => {
  const r = moveIn(T, 'row', 2, 0, 1, 1);
  assert.deepEqual([r.rows, r.row, r.col], [[T.rows[2], T.rows[0], T.rows[1]], 0, 1]);
  const c = moveIn(T, 'col', 0, 2, 1, 0);
  assert.deepEqual([c.rows[0], c.align, c.row, c.col], [['Role', 'Age', 'Name'], ['', 'right', 'left'], 1, 2]);
});

test('cells written over a table make it grow where they are more', () => {
  const t = fillTable({ align: ['left', ''], rows: [['a', 'b'], ['c', 'd']] }, 1, 1, [['x', 'one\ntwo'], ['y', ' z ']]);
  assert.deepEqual(t, { align: ['left', '', ''], rows: [['a', 'b', ''], ['c', 'x', 'one<br>two'], ['', 'y', 'z']], row: 2, col: 2 });
});

test('text with tabs is cells only when every row is alike', () => {
  assert.deepEqual(tabCells('a\tb\r\n1\t"two\nlines, ""so"""\r\n'), [['a', 'b'], ['1', 'two\nlines, "so"']]);
  assert.deepEqual(tabCells('a\tb\t\n"quoted" word\t2\t\n\t\t\n'), [['a', 'b'], ['"quoted" word', '2']]);
  assert.deepEqual(tabCells('"Yes."\tb\nc\t2'), [['"Yes."', 'b'], ['c', '2']]);
  for (const text of ['', 'one line\twith a tab', 'a\tb\nno tab', '\tA paragraph.\n\tAnother.', 'two\nlines']) assert.equal(tabCells(text), null, text);
});
