'use strict';
// Tables in the writing page. A table is drawn in place of its Markdown, and each cell is written in where it stands: the cell
// being written in holds a text box, and every key typed there is a change of the note's own text, so saving, undo and the word
// count see it as any other. The small buttons round the table, and a right-click, change its rows and columns
// (core/src/logic/table-edit.js). A selection that reaches into a table, or "Edit as Markdown", shows the Markdown.
const { StateField, StateEffect, Annotation, ChangeSet, Prec } = require('@codemirror/state');
const { Decoration, WidgetType, EditorView, ViewPlugin, keymap } = require('@codemirror/view');
const { syntaxTree } = require('@codemirror/language');
const { isolateHistory, undo, redo } = require('@codemirror/commands');
const { cellSpans, tablesIn } = require('../../core/src/logic/embeds');
const { cellChange, cellText, cellValue, editTable, escaped, fillTable, moveIn, newTable, tableLines, tablePlace } = require('../../core/src/logic/table-edit');
const { firstDir, mostlyRtl } = require('../../core/src/logic/direction');
const { toggleInline } = require('../../core/src/editor/formatting');
const { clicks, refreshEmbeds } = require('./embeds');
const { drawCell, drawTable } = require('./markdown-view');
const { setIcon } = require('./icons');
const { scriptNote } = require('./script-note');
const { cellsIn } = require('./sheet-paste');
const { dragGrip } = require('./table-drag');
const { fromEvent } = require('./shortcuts');

function frontLines(doc) {
  if (doc.lines < 2 || doc.line(1).text !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) if (doc.line(n).text === '---') return n;
  return 0;
}
/** The note's tables with their places: [{ from, to, align, rows }]. */
const tablesOf = (doc) => tablesIn([...doc.iterLines()], frontLines(doc)).map((t) => ({ from: doc.line(t.first + 1).from, to: doc.line(t.last + 1).to, align: t.align, rows: t.rows }));
const inside = (sel, t) => sel.ranges.some((r) => r.from <= t.to && r.to >= t.from);

// The cell being written in: { at (where its table starts), row, col, caret (in its text; 'end'), turn }. A new turn asks for
// the text box to take the caret. Null: none.
const setCell = StateEffect.define();
// A change that came from the cell's own text box.
const fromCell = Annotation.define();
let turns = 0;
const cellAt = (at, row, col, caret = 'end') => ({ at, row, col, caret, turn: ++turns });

// The line of a table's row (the rule under the heading is not a row).
const rowLineOf = (doc, t, row) => doc.line(doc.lineAt(t.from).number + row + (row ? 1 : 0));
/** Where a cell's text ends in the note. */
function cellEnd(doc, t, row, col) {
  const line = rowLineOf(doc, t, row), span = cellSpans(line.text)[col];
  return span ? line.from + span.to : line.to;
}
/** The cell of the table that a place in the note is in, with the caret in its text. */
function cellOf(doc, t, pos) {
  const line = doc.lineAt(pos), n = line.number - doc.lineAt(t.from).number, spans = cellSpans(line.text);
  if (n === 1 || !spans.length) return cellAt(t.from, 0, 0, 0);
  let col = 0;
  while (col + 1 < Math.min(spans.length, t.align.length) && spans[col + 1].from <= pos - line.from) col++;
  const text = line.text.slice(spans[col].from, Math.max(spans[col].from, Math.min(pos - line.from, spans[col].to)));
  return cellAt(t.from, n ? n - 1 : 0, col, cellValue(text.replace(/\\\|/g, '|')).length);
}

// Where the text of a cell ends in a table's lines.
const cellPlace = (lines, row, col) => { const n = row + (row ? 1 : 0); return lines.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0) + cellSpans(lines[n])[col].to; };

const NOW = new WeakMap();   // a drawn table -> its widget, which changes with every key while the element stays

class TableWidget extends WidgetType {
  constructor(tool, table, cell, version) {
    super();
    Object.assign(this, { tool, table, cell, version });
    this.key = JSON.stringify([table.align, table.rows, cell && [cell.row, cell.col, cell.turn], version]);
  }
  eq(o) { return o.key === this.key; }
  toDOM(view) {
    const el = createDiv({ cls: 'wd-tablebox' });
    this.tool.build(el, this, view);
    return el;
  }
  updateDOM(el, view, from) { this.tool.update(el, this, from, view); return true; }
  ignoreEvent(e) { return e.type !== 'mousedown' || !!(e.target.closest && e.target.closest('.wd-cell-edit')); }
}

/** The tables of the page, as an editor extension. */
function tables(embeds) {
  let version = 0;
  const mac = /Mac/.test(typeof navigator === 'undefined' ? '' : navigator.platform);
  const draw = (state, list, cell) => Decoration.set(embeds.on() ? list.filter((t) => (cell && cell.at === t.from) || !inside(state.selection, t)).map((t) =>
    Decoration.replace({ widget: new TableWidget(tool, t, cell && cell.at === t.from ? cell : null, version), block: true }).range(t.from, t.to)) : []);

  // Which cell is being written in after a change.
  function nextCell(old, tr, list) {
    const asked = tr.effects.filter((e) => e.is(setCell)).pop();
    let cell = asked ? asked.value : old;
    if (cell && !asked && tr.docChanged) { const at = tr.changes.mapPos(cell.at, 1); if (at !== cell.at) cell = { ...cell, at }; }
    if (!asked && tr.selection && !tr.annotation(fromCell)) {
      // The caret was put somewhere: by undo or a citation into the cell, or by the arrow keys into a table that is drawn.
      const { main, ranges } = tr.state.selection, t = ranges.length === 1 && main.empty && list.find((x) => main.head >= x.from && main.head <= x.to);
      const walked = t && tr.isUserEvent('select') && !tr.isUserEvent('select.pointer') && !inside(tr.startState.selection, { from: tr.changes.invertedDesc.mapPos(t.from), to: tr.changes.invertedDesc.mapPos(t.to) });
      cell = t && ((cell && cell.at === t.from) || walked) ? cellOf(tr.state.doc, t, main.head) : null;
    }
    const t = cell && embeds.on() && list.find((x) => x.from === cell.at);
    if (!t) return null;
    const row = Math.min(cell.row, t.rows.length - 1), col = Math.min(cell.col, t.align.length - 1);
    return row === cell.row && col === cell.col ? cell : { ...cell, row, col };
  }
  const field = StateField.define({
    create(state) { const list = tablesOf(state.doc); return { list, cell: null, deco: draw(state, list, null) }; },
    update(value, tr) {
      const fresh = tr.effects.some((e) => e.is(refreshEmbeds));
      if (fresh) version++;
      if (!tr.docChanged && !tr.selection && !fresh && !tr.effects.some((e) => e.is(setCell))) return value;
      const list = tr.docChanged ? tablesOf(tr.state.doc) : value.list;
      if (!list.length && !value.list.length) return { list, cell: null, deco: value.deco };
      const cell = nextCell(value.cell, tr, list);
      return { list, cell, deco: draw(tr.state, list, cell) };
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
  });

  const tableAt = (view, at) => view.state.field(field).list.find((t) => t.from === at);
  // Where a drawn table is now: text above it moves it without drawing it again.
  const placeOf = (view, el) => view.posAtDOM(el);
  const boxOf = (el) => el.querySelector('.wd-cell-edit');

  function goCell(view, t, row, col, caret = 'end') {
    view.dispatch({ selection: { anchor: cellEnd(view.state.doc, t, row, col) }, effects: setCell.of(cellAt(t.from, row, col, caret)), userEvent: 'select.pointer' });
  }
  // Out of the table, to the line under or over it; there is always one to write on.
  function leave(view, t, down) {
    const doc = view.state.doc, line = doc.lineAt(down ? t.to : t.from);
    let changes, anchor;
    if (down) {
      const next = line.number < doc.lines ? doc.line(line.number + 1) : null;
      // Text right under a table would be read as one more row of it, so an empty line stays between.
      const add = !next ? '\n\n' : next.number === doc.lines && !next.text ? '\n' : '';
      if (add) changes = { from: doc.length, insert: add };
      anchor = add ? doc.length + add.length : next.from;
    } else if (line.number > 1 && line.number - 1 > frontLines(doc)) anchor = doc.line(line.number - 1).to;
    else { changes = { from: line.from, insert: '\n\n' }; anchor = line.from; }
    view.dispatch({ changes, selection: { anchor }, effects: setCell.of(null), scrollIntoView: true, userEvent: changes ? 'input' : 'select' });
    view.focus();
  }

  // One change of the whole table, and one step of undo. next: { align, rows, row, col }.
  function put(view, t, next, userEvent = 'input') {
    const lines = tableLines(next), text = lines.join('\n');
    view.dispatch({
      changes: { from: t.from, to: t.to, insert: text },
      selection: { anchor: t.from + cellPlace(lines, next.row, next.col) },
      effects: setCell.of(cellAt(t.from, next.row, next.col)),
      annotations: isolateHistory.of('full'), userEvent,
    });
  }
  const change = (view, at, what, row, col) => { const t = tableAt(view, at), next = t && editTable(t, what, row, col); if (next) put(view, t, next); };
  function remove(view, at) {
    const t = tableAt(view, at), doc = view.state.doc;
    if (!t) return;
    const end = doc.lineAt(t.to), gap = end.number < doc.lines && !doc.line(end.number + 1).text.trim();
    view.dispatch({ changes: { from: t.from, to: Math.min(doc.length, t.to + (gap ? 1 : 0)) }, selection: { anchor: t.from }, effects: setCell.of(null), annotations: isolateHistory.of('full'), userEvent: 'delete' });
    view.focus();
  }
  function asMarkdown(view, at, row, col) {
    const t = tableAt(view, at);
    if (!t) return;
    view.dispatch({ selection: { anchor: cellEnd(view.state.doc, t, row, col) }, effects: setCell.of(null), scrollIntoView: true, userEvent: 'select.pointer' });
    view.focus();
  }

  // What the cell's text box holds goes into the note, and the note's caret follows the one in the box.
  function write(view, el, area) {
    const { cell } = view.state.field(field), t = cell && tableAt(view, cell.at);
    if (!t || !area.isConnected) return;
    const line = rowLineOf(view.state.doc, t, cell.row), value = area.value;
    const lead = value.length - value.trimStart().length, whole = escaped(cellText(value));
    const c = cellChange(line.text, t.rows[cell.row], cell.col, value);
    const before = Math.min(whole.length, escaped(value.slice(lead, Math.max(lead, area.selectionStart)).replace(/\n/g, '<br>')).length);
    const changed = cellText(value) !== t.rows[cell.row][cell.col] && line.text.slice(c.from, c.to) !== c.insert;
    const anchor = line.from + c.from + (changed ? c.at + before : Math.min(before, c.to - c.from)), main = view.state.selection.main;
    if (!changed && main.empty && main.head === anchor) return;
    view.dispatch({ changes: changed ? { from: line.from + c.from, to: line.from + c.to, insert: c.insert } : undefined, selection: { anchor }, annotations: fromCell.of(true) });
  }

  // The box takes the caret once the page is drawn. While the page scrolls like a typewriter, so does the table.
  // A cell asks for it once. A table that is only drawn again gives it back when the writer was in it, never when they are elsewhere.
  const taken = new WeakMap();
  function takeCaret(view, el, cell, had) {
    const on = view.dom.ownerDocument.activeElement, away = on && on !== on.ownerDocument.body ? !view.dom.contains(on) : !!view.dom.closest('.wd-chapter');
    if (taken.get(view) === cell.turn && !had && away) return;
    taken.set(view, cell.turn);
    queueMicrotask(() => {
      const area = boxOf(el);
      if (!area || !area.isConnected || (NOW.get(el).cell || {}).turn !== cell.turn) return;
      const at = cell.caret === 'end' ? area.value.length : Math.min(cell.caret, area.value.length);
      area.focus();
      area.setSelectionRange(at, at);
      if (view.dom.closest('.wr-tw') && !cell.pointer) {
        // Once the page has its new sizes.
        view.dom.ownerDocument.defaultView.requestAnimationFrame(() => {
          const box = area.getBoundingClientRect(), page = view.scrollDOM.getBoundingClientRect();
          if (area.isConnected) view.scrollDOM.scrollTop += (box.top + box.bottom - page.top - page.bottom) / 2;
        });
      } else area.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  // Is the caret on the box's first (or last) row on the screen? The hidden copy of the text wraps as the box does.
  function onEdge(area, down) {
    const text = area.previousSibling.firstChild, range = area.ownerDocument.createRange();
    const rect = (k) => { range.setStart(text, k); range.setEnd(text, Math.min(k + 1, text.length)); const all = range.getClientRects(); return all[all.length - 1] || range.getBoundingClientRect(); };
    const here = rect(area.selectionStart), edge = rect(down ? area.value.length : 0);
    return Math.abs(here.top - edge.top) < Math.max(4, here.height / 2);
  }

  function key(e, view, el, area) {
    if (e.isComposing || e.keyCode === 229) return;
    const { cell } = view.state.field(field), t = cell && tableAt(view, cell.at);
    if (!t) return;
    const { row, col } = cell, last = { row: t.rows.length - 1, col: t.align.length - 1 }, done = () => e.preventDefault();
    const pressed = fromEvent(e, mac), kind = embeds.formatKey(e);
    if (pressed === 'CmdOrCtrl+Z') { done(); undo(view); return; }
    if (pressed === 'Shift+CmdOrCtrl+Z' || (!mac && pressed === 'CmdOrCtrl+Y')) { done(); redo(view); return; }
    if (kind) {
      done();
      const r = toggleInline(area.value, area.selectionStart, area.selectionEnd, kind);
      let text = area.value;
      for (const c of [...r.changes].sort((a, b) => b.from - a.from)) text = text.slice(0, c.from) + (c.insert || '') + text.slice(c.to === undefined ? c.from : c.to);
      area.value = text;
      area.setSelectionRange(Math.min(r.selection.anchor, r.selection.head), Math.max(r.selection.anchor, r.selection.head));
      typed(view, el, area);
      return;
    }
    // The next cell, or the one before; past the last, a new row (or out of the table).
    const step = (by, grow) => {
      const n = row * t.align.length + col + by;
      if (n < 0) { if (!grow) leave(view, t, false); return; }
      if (n >= t.rows.length * t.align.length) { if (grow) put(view, t, { ...editTable(t, 'row-below', last.row, 0) }); else leave(view, t, true); return; }
      goCell(view, t, Math.floor(n / t.align.length), n % t.align.length, by < 0 || grow ? 'end' : 0);
    };
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) { done(); step(e.shiftKey ? -1 : 1, true); return; }
    if (e.key === 'Escape') { done(); leave(view, t, true); return; }
    if (e.shiftKey || e.altKey) return;
    if (e.key === 'Enter') {
      done();
      if (e.metaKey || e.ctrlKey) leave(view, t, true);
      else if (row < last.row) goCell(view, t, row + 1, col);
      else change(view, t.from, 'row-below', row, col);
      return;
    }
    if (e.metaKey || e.ctrlKey || area.selectionStart !== area.selectionEnd) return;
    if (e.key === 'ArrowUp' && onEdge(area, false)) { done(); if (row) goCell(view, t, row - 1, col); else leave(view, t, false); }
    if (e.key === 'ArrowDown' && onEdge(area, true)) { done(); if (row < last.row) goCell(view, t, row + 1, col); else leave(view, t, true); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const right = e.key === 'ArrowRight', rtl = (node) => view.dom.ownerDocument.defaultView.getComputedStyle(node).direction === 'rtl';
      if (area.selectionStart !== (right !== rtl(area) ? area.value.length : 0)) return;
      done();
      step(right !== rtl(el) ? 1 : -1, false);
    }
  }

  // An empty cell reads as its table does, until it has words of its own.
  const dirIn = (el, text) => (firstDir(text) ? 'auto' : el.getAttribute('dir'));
  function typed(view, el, area) {
    area.dir = dirIn(el, area.value);
    area.previousSibling.firstChild.data = area.value + '\u200b';
    write(view, el, area);
  }

  function edit(view, el, td, cell, text) {
    td.addClass('is-editing');
    // The hidden copy gives the cell its size; the box lies over it.
    td.createSpan({ cls: 'wd-cell-copy', text: cellValue(text) + '\u200b', attr: { 'aria-hidden': 'true' } });
    const area = td.createEl('textarea', { cls: 'wd-cell-edit', attr: { dir: dirIn(el, text), rows: '1', spellcheck: 'true', 'aria-label': (cell.row ? 'Row ' + cell.row : 'Heading') + ', column ' + (cell.col + 1) } });
    area.value = cellValue(text);
    const stop = (e) => { if (embeds.blocked(e, view)) { e.preventDefault(); return true; } return false; };
    area.addEventListener('keydown', (e) => key(e, view, el, area));
    area.addEventListener('input', () => typed(view, el, area));
    area.addEventListener('select', () => write(view, el, area));
    area.addEventListener('keyup', () => write(view, el, area));
    area.addEventListener('mouseup', () => write(view, el, area));
    area.addEventListener('beforeinput', (e) => {
      if (stop(e)) return;
      // Undo from the menu.
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); (e.inputType === 'historyUndo' ? undo : redo)(view); }
    });
    for (const type of ['mousedown', 'paste', 'cut']) area.addEventListener(type, stop);
    area.addEventListener('paste', (e) => {
      if (e.defaultPrevented || embeds.pasteInCell(e)) return;
      // Cells of a spreadsheet go into the cells from this one on.
      const cells = cellsIn(e.clipboardData), now = view.state.field(field).cell, t = cells && now && tableAt(view, now.at);
      if (!t) return;
      e.preventDefault();
      put(view, t, fillTable(t, now.row, now.col, cells), 'input.paste');
    });
  }

  // The menus. Left and right are as the table is read, so in a right-to-left table "right" is towards the first column.
  function rowItems(view, at, t, row, col) {
    const item = (title, icon, what) => ({ title, icon, disabled: !editTable(t, what, row, col), onClick: () => change(view, at, what, row, col) });
    return [
      item('Add a row above', 'arrow-up-to-line', 'row-above'), item('Add a row below', 'arrow-down-to-line', 'row-below'),
      item('Move the row up', 'arrow-up', 'row-up'), item('Move the row down', 'arrow-down', 'row-down'),
      item('Delete the row', 'trash-2', 'row-delete'),
    ];
  }
  function colItems(view, at, t, row, col, rtl, aligns) {
    const item = (title, icon, what, more) => ({ title, icon, disabled: !editTable(t, what, row, col), onClick: () => change(view, at, what, row, col), ...more });
    const [left, right] = rtl ? ['after', 'before'] : ['before', 'after'], [back, forward] = rtl ? ['forward', 'back'] : ['back', 'forward'];
    const align = (title, icon, to) => { const on = t.align[col] === to; return item(title, icon, 'align-' + (on ? 'none' : to), { checked: on }); };
    return [
      item('Add a column on the left', 'arrow-left-to-line', 'col-' + left), item('Add a column on the right', 'arrow-right-to-line', 'col-' + right),
      item('Move the column left', 'arrow-left', 'col-' + back), item('Move the column right', 'arrow-right', 'col-' + forward),
      ...(aligns ? [{ separator: true }, align('Align left', 'align-left', 'left'), align('Align to the centre', 'align-center', 'center'), align('Align right', 'align-right', 'right'), { separator: true }] : []),
      item('Delete the column', 'trash-2', 'col-delete'),
    ];
  }
  const tableItems = (view, at, row, col) => [
    { title: 'Edit as Markdown', icon: 'code', onClick: () => asMarkdown(view, at, row, col) },
    { title: 'Delete the table', icon: 'trash-2', onClick: () => remove(view, at) },
  ];

  function button(parent, view, cls, icon, label, press) {
    const b = parent.createEl('button', { cls: 'wd-tbtn ' + cls, attr: { type: 'button', tabindex: '-1', title: label, 'aria-label': label } });
    setIcon(b, icon);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!embeds.blocked(e, view)) press(e); });
    return b;
  }

  function fill(view, el, td, row, col) {
    const { table, cell } = NOW.get(el), text = table.rows[row][col], here = !!cell && cell.row === row && cell.col === col;
    td.empty();
    td.removeClass('is-editing');
    td.setAttribute('dir', dirIn(el, text));
    if (here) edit(view, el, td, cell, text);
    else drawCell(td, text, embeds.drawing(embeds.source(), () => view.requestMeasure()));
    const at = () => placeOf(view, el), now = () => NOW.get(el).table;
    // A grip that is dragged moves its row or column; a click on it opens the menu.
    const grip = (what, from, cls, icon, label, items) => {
      const drag = { view, el, what, from, blocked: (e) => embeds.blocked(e, view), drop: (to) => {
        const t = tableAt(view, at()), on = NOW.get(el).cell || { row: 0, col: 0 };
        if (t) put(view, t, moveIn(t, what, from, to, on.row, on.col));
      } };
      dragGrip(button(td, view, cls, icon, label, (e) => { if (!drag.moved) embeds.menu(e, items()); }), drag);
    };
    if (!row) grip('col', col, 'is-col', 'grip-horizontal', 'Column ' + (col + 1) + ': drag to move, click to add, align or delete', () => colItems(view, at(), now(), row, col, el.dir === 'rtl', true));
    if (!col) grip('row', row, 'is-row', 'grip-vertical', (row ? 'Row ' + row : 'Heading') + ': drag to move, click to add or delete', () => rowItems(view, at(), now(), row, col));
  }

  // An empty table reads as the text round it does.
  const dirOf = (view, table) => { const all = table.rows.flat().join(' '); return mostlyRtl(firstDir(all) ? all : view.state.doc.sliceString(0, 4000).replace(/^---\n[\s\S]*?\n---\n/, '')) ? 'rtl' : 'ltr'; };

  function drawAll(el, view) {
    const { table, cell } = NOW.get(el), scroll = el.scrollLeft, had = el.contains(el.ownerDocument.activeElement);
    el.empty();
    el.setAttribute('dir', dirOf(view, table));
    const grid = el.createDiv({ cls: 'wd-tablegrid' });
    const t = drawTable(grid, table);
    table.rows.forEach((row, r) => row.forEach((_, c) => fill(view, el, t.rows[r].cells[c], r, c)));
    button(grid, view, 'is-addcol', 'plus', 'Add a column', () => { const n = NOW.get(el).table; change(view, placeOf(view, el), 'col-after', 0, n.align.length - 1); });
    button(grid, view, 'is-addrow', 'plus', 'Add a row', () => { const n = NOW.get(el).table; change(view, placeOf(view, el), 'row-below', n.rows.length - 1, 0); });
    button(grid, view, 'is-table', 'more-horizontal', 'Table: edit as Markdown, delete', (e) => embeds.menu(e, tableItems(view, placeOf(view, el), 0, 0)));
    el.scrollLeft = scroll;
    if (cell) takeCaret(view, el, cell, had);
  }

  const tool = {
    build(el, widget, view) {
      NOW.set(el, widget);
      drawAll(el, view);
      const cellFor = (e) => e.target.closest('td, th');
      // A click goes into the cell; beside the table, into the nearest row's last one.
      clicks(el, embeds, embeds.source, (e) => {
        if (e.target.closest('.wd-tbtn')) return null;
        const td = cellFor(e), t = tableAt(view, placeOf(view, el));
        if (!t) return null;
        const row = td ? td.parentElement.rowIndex : Math.max(0, [...el.querySelectorAll('tr')].findLastIndex((r) => r.getBoundingClientRect().top <= e.clientY));
        const cell = cellAt(t.from, row, td ? td.cellIndex : t.align.length - 1);
        cell.pointer = true;
        view.dispatch({ selection: { anchor: cellEnd(view.state.doc, t, cell.row, cell.col) }, effects: setCell.of(cell), userEvent: 'select.pointer' });
        return null;
      });
      el.addEventListener('contextmenu', (e) => {
        const td = cellFor(e);
        if (!td) return;
        e.preventDefault();
        if (embeds.blocked(e, view)) return;
        const { table } = NOW.get(el), at = placeOf(view, el), row = td.parentElement.rowIndex, col = td.cellIndex;
        embeds.menu(e, [...rowItems(view, at, table, row, col), { separator: true }, ...colItems(view, at, table, row, col, el.dir === 'rtl', false), { separator: true }, ...tableItems(view, at, row, col)]);
      });
    },
    update(el, widget, from, view) {
      const old = NOW.get(el) || from, a = old.table, b = widget.table, cell = widget.cell;
      NOW.set(el, widget);
      if (old.version !== widget.version || a.rows.length !== b.rows.length || JSON.stringify(a.align) !== JSON.stringify(b.align)) { drawAll(el, view); return; }
      const t = el.querySelector('table'), is = (c, r, k) => !!c && c.row === r && c.col === k;
      el.setAttribute('dir', dirOf(view, b));
      b.rows.forEach((row, r) => row.forEach((text, c) => {
        const was = is(old.cell, r, c), now = is(cell, r, c), td = t.rows[r].cells[c], area = now && was && boxOf(td);
        if (!area) { if (was !== now || a.rows[r][c] !== text) fill(view, el, td, r, c); return; }
        // What is typed there is already in the note; only other changes (undo, a citation) go back into the box.
        if (cellValue(cellText(area.value)) === cellValue(text)) return;
        area.value = cellValue(text);
        area.previousSibling.firstChild.data = area.value + '\u200b';
      }));
      if (cell && (!old.cell || old.cell.turn !== cell.turn)) takeCaret(view, el, cell);
    },
  };

  // When the last cell written in is gone (its table was deleted, or undone), the page has the caret again.
  const caretBack = ViewPlugin.fromClass(class {
    update(u) {
      const was = u.startState.field(field, false), now = u.state.field(field);
      if (!was || !was.cell || now.cell) return;
      const on = u.view.dom.ownerDocument.activeElement;
      if (on && on.closest('.wd-cell-edit') && u.view.dom.contains(on)) queueMicrotask(() => { const doc = u.view.dom.ownerDocument; if (!doc.activeElement || doc.activeElement === doc.body) u.view.focus(); });
    }
  });
  // The page was given the caret (a tab came in front, a window closed) while a cell is the place being written in.
  const intoCell = EditorView.domEventHandlers({
    paste(e, view) {
      if (!pasteTable(view, cellsIn(e.clipboardData))) return false;
      e.preventDefault();
      return true;
    },
    focus(e, view) {
      queueMicrotask(() => {
        const { cell } = view.state.field(field, false) || {};
        if (cell && view.hasFocus) view.dispatch({ effects: setCell.of({ ...cellOf(view.state.doc, tableAt(view, cell.at), view.state.selection.main.head) }) });
      });
      return false;
    },
  });

  // The arrow keys, and deleting towards a table, go into it when it is drawn, instead of over it.
  const drawn = (view, t) => t && embeds.on() && !inside(view.state.selection, t);
  const beside = (view, line, down) => { const t = view.state.field(field).list.find((x) => (down ? x.from === line.to + 1 : x.to === line.from - 1)); return drawn(view, t) ? t : null; };
  const enter = (view, t, down) => { goCell(view, t, down ? 0 : t.rows.length - 1, 0, down ? 0 : 'end'); return true; };
  const step = (down) => (view) => {
    const sel = view.state.selection.main, line = view.state.doc.lineAt(sel.head), t = sel.empty && beside(view, line, down);
    if (!t) return false;
    // Only from the line's own last (or first) row on the screen.
    const next = view.moveVertically(sel, down);
    if (next.head >= line.from && next.head <= line.to && next.head !== sel.head && next.head !== (down ? line.to : line.from)) return false;
    return enter(view, t, down);
  };
  const erase = (down) => (view) => {
    const sel = view.state.selection.main, line = view.state.doc.lineAt(sel.head);
    if (!sel.empty || sel.head !== (down ? line.to : line.from)) return false;
    // The empty line between a table and the text under it stays: without it that text would be one more row.
    const over = !down && line.text && line.number > 1 ? view.state.doc.line(line.number - 1) : null;
    const t = beside(view, line, down) || (over && !over.text ? beside(view, over, false) : null);
    if (!t) return false;
    goCell(view, t, down ? 0 : t.rows.length - 1, down ? 0 : t.align.length - 1, down ? 0 : 'end');
    return true;
  };
  return [field, caretBack, intoCell, Prec.high(keymap.of([
    { key: 'ArrowDown', run: step(true) }, { key: 'ArrowUp', run: step(false) }, { key: 'Backspace', run: erase(false) }, { key: 'Delete', run: erase(true) },
  ]))];
}

/** Put a table under the paragraph the caret is in, ready to write in one of its cells. cut: it takes the place of the selected text. */
function putTable(view, table, row, col, cut, userEvent) {
  const first = view.state.update(cut ? view.state.replaceSelection('') : {}), { doc, selection } = first.state;
  const lines = [...doc.iterLines()], n = tablePlace(lines, doc.lineAt(selection.main.head).number - 1, frontLines(doc));
  const text = tableLines(table), line = n < 0 ? null : doc.line(n + 1);
  // An empty line takes the table itself; there is always an empty line on each side.
  const empty = !!line && !line.text.trim() && n >= frontLines(doc), from = line ? (empty ? line.from : line.to) : 0, to = line ? line.to : 0;
  const above = !line || (empty && (n === 0 || !lines[n - 1].trim())) ? '' : empty ? '\n' : '\n\n';
  const next = line ? lines[n + 1] : lines[0], below = next === undefined ? '\n\n' : line && !next.trim() ? '' : line ? '\n' : '\n\n';
  const at = from + above.length, change = ChangeSet.of({ from, to, insert: above + text.join('\n') + below }, doc.length);
  view.dispatch({
    changes: first.changes.compose(change), selection: { anchor: at + cellPlace(text, row, col) },
    effects: [setCell.of(cellAt(at, row, col)), EditorView.scrollIntoView(at)], annotations: isolateHistory.of('full'), userEvent,
  });
}
/** An empty table (rows: with the heading), with the caret in its first cell. */
const insertTable = (view, rows, cols) => putTable(view, newTable(rows, cols), 0, 0, false, 'input');

/** Cells copied from a spreadsheet become a table of the page. One column is a list, not a table; and in code, the properties
 * or a script everything stays as it is typed. False when the text should be pasted as it is. */
function pasteTable(view, cells) {
  const { state } = view, { from } = state.selection.main;
  if (!cells || cells[0].length < 2 || state.selection.ranges.length > 1 || state.facet(scriptNote) || state.doc.lineAt(from).number <= frontLines(state.doc)) return false;
  for (let node = syntaxTree(state).resolveInner(from, -1); node; node = node.parent) if (/Code/.test(node.name)) return false;
  const t = fillTable(newTable(cells.length, cells[0].length), 0, 0, cells);
  putTable(view, t, t.row, t.col, true, 'input.paste');
  return true;
}

/** Text put where the caret is, when that is in a table's cell: it stays one row. */
const forCell = (view, text) => {
  const area = view.dom.querySelector('.wd-cell-edit');
  return area ? escaped(cellText(text)) : text;
};

module.exports = { forCell, insertTable, pasteTable, tables, tablesOf };
