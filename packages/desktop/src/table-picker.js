'use strict';
// The small grid that asks how big a new table is: point at a size and click, or use the arrow keys and Enter.
const ROWS = 8, COLS = 8;

/** Ask for a size at a place on the screen: at { left, top, bottom }. choose(rows, cols) (the heading is one of the rows). */
function pickTable(doc, at, choose) {
  const old = doc.querySelector('.wd-tablepick');
  if (old) { old.dispatchEvent(new doc.defaultView.Event('wd-close')); return; }
  const back = doc.activeElement;
  const el = doc.body.createDiv({ cls: 'menu wd-tablepick', attr: { role: 'dialog', tabindex: '-1', 'aria-label': 'Insert a table: choose its size with the arrow keys, then press Enter' } });
  const grid = el.createDiv({ cls: 'wd-tablepick-grid' }), says = el.createDiv({ cls: 'wd-tablepick-size', attr: { 'aria-live': 'polite' } });
  const cells = Array.from({ length: ROWS * COLS }, () => grid.createEl('span'));
  let rows = 3, cols = 3;
  const mark = () => {
    cells.forEach((c, i) => c.toggleClass('is-on', Math.floor(i / COLS) < rows && i % COLS < cols));
    says.setText(cols + (cols === 1 ? ' column' : ' columns') + ' × ' + rows + (rows === 1 ? ' row' : ' rows'));
  };
  const close = (again) => {
    doc.removeEventListener('mousedown', away, true);
    el.detach();
    if (again && back && back.isConnected && back.focus) back.focus();
  };
  const away = (e) => { if (!el.contains(e.target)) close(false); };
  const take = () => { close(true); choose(rows, cols); };
  const sizeAt = (e) => {
    const i = cells.indexOf(e.target);
    if (i < 0) return false;
    rows = Math.floor(i / COLS) + 1; cols = i % COLS + 1;
    mark();
    return true;
  };
  grid.addEventListener('mousemove', sizeAt);
  grid.addEventListener('click', (e) => { if (sizeAt(e)) take(); });
  el.addEventListener('keydown', (e) => {
    const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (by) { rows = Math.max(1, Math.min(ROWS, rows + by[0])); cols = Math.max(1, Math.min(COLS, cols + by[1])); mark(); }
    else if (e.key === 'Enter') take();
    else if (e.key === 'Escape') close(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  el.addEventListener('wd-close', () => close(true));
  doc.addEventListener('mousedown', away, true);
  mark();
  // Under the place, or over it where there is no room.
  const win = doc.defaultView, h = el.offsetHeight;
  el.style.left = Math.max(4, Math.min(at.left, win.innerWidth - el.offsetWidth - 4)) + 'px';
  el.style.top = Math.max(4, at.bottom + 6 + h > win.innerHeight ? at.top - h - 6 : at.bottom + 6) + 'px';
  el.focus();
}

module.exports = { pickTable };
