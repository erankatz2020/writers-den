'use strict';
// Cells copied from a spreadsheet (or a table of a web page or a Word document), as rows of plain text.
const { block, tabCells } = require('../../core/src/logic/table-edit');

const LIMIT = 5000;   // more cells than this stay text: a table that long would make the page slow

/** The words of a cell; a line break or a new paragraph in it is a new line, the source's own line ends are not. */
function wordsOf(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) out += n.data.replace(/[\s\u00a0]+/g, ' ');
    else if (n.nodeName === 'BR') out += '\n';
    else if (n.nodeType === 1) out += (/^(P|DIV|LI)$/.test(n.nodeName) && out.trim() ? '\n' : '') + wordsOf(n);
  }
  return out;
}
const lines = (text) => text.split('\n').map((l) => l.trim()).join('\n').trim();

/** The cells of a <table>; a merged cell has its text in the first of its places. */
function tableCells(table) {
  const rows = [...table.rows].map(() => []);
  [...table.rows].forEach((tr, r) => {
    let c = 0;
    for (const td of tr.cells) {
      while (rows[r][c] !== undefined) c++;
      const wide = Math.min(td.colSpan || 1, 100), high = Math.min(td.rowSpan || 1, rows.length - r);
      for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) rows[r + y][c + x] = y || x ? '' : lines(wordsOf(td));
      c += wide;
    }
  });
  return rows.map((row) => Array.from(row, (x) => x || ''));
}

/** The cells in what was copied, [[text]], or null when it is not one table and nothing else. */
function sheetCells(html, text) {
  let cells = null;
  if (/<table/i.test(html || '')) {
    const { body } = new DOMParser().parseFromString(html, 'text/html'), all = body.querySelectorAll('table');
    if (all.length !== 1) return null;
    cells = block(tableCells(all[0]));
    all[0].remove();
    body.querySelectorAll('style, script, title').forEach((n) => n.remove());
    if (body.textContent.trim()) return null;
  } else cells = tabCells(text || '');
  return cells && cells.length * cells[0].length <= LIMIT ? cells : null;
}
const cellsIn = (data) => (data ? sheetCells(data.getData('text/html'), data.getData('text/plain')) : null);

module.exports = { cellsIn, sheetCells };
