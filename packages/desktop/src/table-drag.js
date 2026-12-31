'use strict';
// Dragging a table's row or column by its grip. A line shows where it will go; Escape leaves it where it was.
const START = 4, EDGE = 40, SPEED = 10;

/** Which of the gaps between things (0: before the first) a place on the screen is nearest to. spans: [{ start, end }] in order;
 * back: they run right to left. */
const gapAt = (spans, at, back = false) => spans.filter((s) => (back ? (s.start + s.end) / 2 > at : (s.start + s.end) / 2 < at)).length;

/** @param {object} o view, el (the drawn table), what ('row' | 'col'), from, blocked(event), drop(to). o.moved: the last press was a drag. */
function dragGrip(grip, o) {
  const { view, el, what, from } = o, row = what === 'row', win = grip.ownerDocument.defaultView;
  grip.addEventListener('pointerdown', (down) => {
    o.moved = false;
    if (down.button !== 0 || down.ctrlKey || o.blocked(down)) return;
    let at = down, to = from, line = null, frame = 0;
    const table = el.querySelector('table'), rtl = !row && el.dir === 'rtl';

    function show() {
      const boxes = [...(row ? table.rows : table.rows[0].cells)].map((n) => n.getBoundingClientRect()), n = boxes.length;
      const spans = boxes.map((b) => (row ? { start: b.top, end: b.bottom } : { start: b.left, end: b.right }));
      const gap = gapAt(spans, row ? at.clientY : at.clientX, rtl);
      to = gap > from ? gap - 1 : gap;
      const edge = gap < n ? spans[gap][rtl ? 'end' : 'start'] : spans[n - 1][rtl ? 'start' : 'end'];
      const box = el.getBoundingClientRect(), all = table.getBoundingClientRect(), px = (x) => x + 'px';
      line.hidden = to === from;
      Object.assign(line.style, row
        ? { top: px(edge - box.top - 1), left: px(all.left - box.left + el.scrollLeft), width: px(all.width) }
        : { left: px(edge - box.left + el.scrollLeft - 1), top: px(all.top - box.top), height: px(all.height) });
    }
    // Near the edge of the page (or of a wide table) it scrolls, for as long as the pointer stays there.
    function tick() {
      if (!grip.isConnected || !table.isConnected) { end(false); return; }
      const box = (row ? view.scrollDOM : el).getBoundingClientRect(), [p, a, b] = row ? [at.clientY, box.top, box.bottom] : [at.clientX, box.left, box.right];
      const by = p < a + EDGE ? -SPEED : p > b - EDGE ? SPEED : 0;
      if (by && row) view.scrollDOM.scrollTop += by;
      else if (by) el.scrollLeft += by;
      show();
      frame = win.requestAnimationFrame(tick);
    }
    function move(e) {
      at = e;
      if (o.moved || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < START) return;
      o.moved = true;
      line = el.createDiv({ cls: 'wd-dropline ' + (row ? 'is-row' : 'is-col') });
      for (const r of row ? [table.rows[from]] : table.rows) for (const c of row ? r.cells : [r.cells[from]]) c.addClass('is-moving');
      el.addClass('is-dragging');
      tick();
    }
    function end(drop) {
      win.cancelAnimationFrame(frame);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('lostpointercapture', lost);
      win.removeEventListener('keydown', key, true);
      if (!line) return;
      if (drop) show();
      line.remove();
      line = null;
      el.removeClass('is-dragging');
      el.querySelectorAll('.is-moving').forEach((c) => c.removeClass('is-moving'));
      if (drop && to !== from) o.drop(to);
    }
    const up = (e) => { at = e; end(true); }, lost = () => end(false);
    const key = (e) => { if (e.key === 'Escape' && line) { e.preventDefault(); e.stopPropagation(); end(false); } };
    grip.setPointerCapture(down.pointerId);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('lostpointercapture', lost);
    win.addEventListener('keydown', key, true);
  });
}

module.exports = { dragGrip, gapAt };
