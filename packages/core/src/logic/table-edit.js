'use strict';
// Changing a table of a note: a cell's text, its rows and columns, and where a new one goes. A table is what tablesIn
// (embeds.js) gives: { align: ['left' | 'center' | 'right' | ''], rows: [[text]] }, the first row being the heading.
const { cellSpans, tablesIn } = require('./embeds');

const BREAK = /<br\s*\/?>/gi;
/** A cell's text as it is written in: a <br> is a new line. */
const cellValue = (text) => text.replace(BREAK, '\n');
/** What was written in a cell, as its text in the note. */
const cellText = (value) => value.trim().replace(/\r\n?|\n/g, '<br>');
const escaped = (text) => text.replace(/\|/g, '\\|');
const rowLine = (row) => '| ' + row.map(escaped).join(' | ') + ' |';

/** The table's Markdown, line by line. */
const tableLines = ({ align, rows }) => [
  rowLine(rows[0]),
  '| ' + align.map((a) => ({ left: ':---', center: ':---:', right: '---:' }[a] || '---')).join(' | ') + ' |',
  ...rows.slice(1).map(rowLine),
];

/** An empty table; the heading is one of the rows. */
const newTable = (rows, cols) => ({ align: Array(cols).fill(''), rows: Array.from({ length: rows }, () => Array(cols).fill('')) });

/** What writing `value` in column `col` changes in its row's line: { from, to, insert, at } (at: where the cell's text starts in
 * insert). row: the row's texts as tablesIn gives them. The line keeps its own spacing unless the cell cannot be written into it. */
function cellChange(line, row, col, value) {
  const text = escaped(cellText(value)), spans = cellSpans(line), closed = /^\s*\|.*\|\s*$/.test(line) && !/\\\|\s*$/.test(line);
  if (closed && spans.length >= row.length) {
    // What is over in a long row is part of the last cell.
    const from = spans[col].from, to = (col === row.length - 1 ? spans[spans.length - 1] : spans[col]).to;
    return { from, to, insert: text, at: 0 };
  }
  const next = row.slice();
  next[col] = '';
  const insert = rowLine(next), at = cellSpans(insert)[col].from;
  return { from: 0, to: line.length, insert: insert.slice(0, at) + text + insert.slice(at), at };
}

const blank = (n) => Array(n).fill('');
const swap = (list, a, b) => { const out = list.slice(); [out[a], out[b]] = [out[b], out[a]]; return out; };
const without = (list, i) => list.filter((_, k) => k !== i);
const plus = (list, i, item) => [...list.slice(0, i), item, ...list.slice(i)];

/** The table after one change at a cell: { align, rows, row, col } (the cell to go to), or null when it cannot be done. */
function editTable({ align, rows }, what, row, col) {
  const cols = (f, to) => ({ align: f(align, ''), rows: rows.map((r) => f(r, '')), row, col: to });
  switch (what) {
    // Nothing goes above the heading.
    case 'row-above': return row ? { align, rows: plus(rows, row, blank(align.length)), row, col } : null;
    case 'row-below': return { align, rows: plus(rows, row + 1, blank(align.length)), row: row + 1, col };
    case 'row-up': return row ? { align, rows: swap(rows, row, row - 1), row: row - 1, col } : null;
    case 'row-down': return row < rows.length - 1 ? { align, rows: swap(rows, row, row + 1), row: row + 1, col } : null;
    // Without its heading, the next row becomes it.
    case 'row-delete': return rows.length > 1 ? { align, rows: without(rows, row), row: Math.min(row, rows.length - 2), col } : null;
    case 'col-before': return cols((l, x) => plus(l, col, x), col);
    case 'col-after': return cols((l, x) => plus(l, col + 1, x), col + 1);
    case 'col-back': return col ? cols((l) => swap(l, col, col - 1), col - 1) : null;
    case 'col-forward': return col < align.length - 1 ? cols((l) => swap(l, col, col + 1), col + 1) : null;
    case 'col-delete': return align.length > 1 ? cols((l) => without(l, col), Math.min(col, align.length - 2)) : null;
    default: {
      const to = /^align-(left|center|right|none)$/.exec(what);
      return to ? { align: align.map((a, k) => (k === col ? (to[1] === 'none' ? '' : to[1]) : a)), rows, row, col } : null;
    }
  }
}

/** The table with a row (what: 'row') or a column ('col') taken from one place to another; row and col are the cell to go to. */
function moveIn({ align, rows }, what, from, to, row, col) {
  const move = (list) => plus(without(list, from), to, list[from]);
  return what === 'row' ? { align, rows: move(rows), row: to, col } : { align: move(align), rows: rows.map(move), row, col: to };
}

/** The table with a block of cells written over it from a cell on; it grows where the block is larger. */
function fillTable({ align, rows }, row, col, cells) {
  const width = Math.max(align.length, col + cells[0].length), height = Math.max(rows.length, row + cells.length);
  const out = Array.from({ length: height }, (_, r) => Array.from({ length: width }, (__, c) => {
    const line = cells[r - row];
    return line && c >= col && c - col < line.length ? cellText(line[c - col]) : (rows[r] || [])[c] || '';
  }));
  return { align: [...align, ...blank(width - align.length)], rows: out, row: row + cells.length - 1, col: col + cells[0].length - 1 };
}

/** Rows of cells made equally long, without the empty rows and columns at the end; null when that leaves one cell or none. */
function block(rows) {
  let height = rows.length, width = Math.max(0, ...rows.map((r) => r.length));
  while (height && !rows[height - 1].some((x) => x.trim())) height--;
  while (width && !rows.slice(0, height).some((r) => (r[width - 1] || '').trim())) width--;
  return height * width > 1 ? rows.slice(0, height).map((r) => Array.from({ length: width }, (_, c) => r[c] || '')) : null;
}

/** The cells in text as spreadsheets copy it (a tab between cells; a cell with a new line in it is in quotes), or null when
 * it is not that: there are at least two rows, and every row has as many tabs. */
function tabCells(text) {
  const rows = [[]], src = text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''), quote = /"((?:[^"]|"")*)"(?=[\t\n]|$)/y, plain = /[^\t\n]*/y;
  for (let k = 0; k <= src.length; k++) {
    quote.lastIndex = plain.lastIndex = k;
    const quoted = src[k] === '"' && quote.exec(src), cell = quoted ? quoted[0] : plain.exec(src)[0];
    rows[rows.length - 1].push(quoted && /[\t\n"]/.test(quoted[1]) ? quoted[1].replace(/""/g, '"') : cell);
    k += cell.length;
    if (src[k] === '\n') rows.push([]);
  }
  // Paragraphs that begin with a tab are no table.
  const even = rows.length > 1 && rows[0].length > 1 && rows.every((r) => r.length === rows[0].length) && rows.some((r) => r[0].trim());
  return even ? block(rows) : null;
}

/** After which line (from 0; -1: before the first) a new table can go when the caret is on line `at`: not inside a paragraph,
 * a table, code or the properties (the first `skip` lines). */
function tablePlace(lines, at, skip = 0) {
  if (at < skip) return skip - 1;
  const table = tablesIn(lines, skip).find((t) => at >= t.first && at <= t.last);
  if (table) return table.last;
  let fence = '';
  for (let k = skip; k < lines.length; k++) {
    const mark = /^\s*(```+|~~~+)/.exec(lines[k]);
    if (mark && !fence) { if (k > at) break; fence = mark[1]; continue; }
    if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length) { if (k >= at) return k; fence = ''; }
  }
  if (fence) return lines.length - 1;   // code that was never closed
  let k = at;
  if (lines[k].trim()) while (k + 1 < lines.length && lines[k + 1].trim()) k++;
  return k;
}

module.exports = { block, cellChange, cellText, cellValue, editTable, escaped, fillTable, moveIn, newTable, tabCells, tableLines, tablePlace };
