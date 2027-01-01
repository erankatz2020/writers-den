'use strict';
// A plain list of the library's notes, for the left sidebar when the note in front belongs to no book.
const { shownName } = require('../../core/src/logic/fountain');

function createFileList(el, vault, { folder, open, choose }) {
  const unfolded = new Set();
  let current = null;

  const sort = (a, b) => (!a.children - !b.children) || a.name.localeCompare(b.name, undefined, { numeric: true });
  const hasNotes = (node) => (node.children ? node.children.some(hasNotes) : node.extension === 'md');

  function rows(parent, node) {
    for (const child of node.children.slice().sort(sort)) {
      if (!hasNotes(child)) continue;
      const isOpen = child.children && unfolded.has(child);
      const row = parent.createEl('button', { cls: 'wd-row' + (child === current ? ' is-active' : ''), attr: child.children ? { 'aria-expanded': String(!!isOpen) } : {} });
      row.createSpan({ cls: 'wd-twist', text: child.children ? (isOpen ? '▾' : '▸') : '' });
      row.createSpan({ text: child.children ? child.name : shownName(child), attr: { dir: 'auto' } });
      row.addEventListener('click', () => {
        if (!child.children) { open(child); return; }
        if (!unfolded.delete(child)) unfolded.add(child);
        draw();
      });
      if (isOpen) rows(parent.createDiv({ cls: 'wd-inside' }), child);
    }
  }

  function draw() {
    const top = el.scrollTop;
    el.empty();
    el.createDiv({ cls: 'wd-library', text: folder.name, attr: { dir: 'auto' } });
    rows(el, vault.files.root());
    el.createEl('button', { cls: 'wd-row wd-other', text: 'Open another folder…' }).addEventListener('click', choose);
    el.scrollTop = top;
  }

  draw();
  return { draw, select(file) { current = file; draw(); } };
}

module.exports = { createFileList };
