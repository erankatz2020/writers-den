'use strict';
// The look of the writing page: the focus band, the lamp glow and edge shadow, Page frame and typewriter scrolling.
// The styles are the core's (.wr-on on the editor's pane, then a class per feature); this puts the classes and
// the overlay pieces on the pane, keeps them in place, and lets the band and the text width be dragged.

const { EditorView } = require('@codemirror/view');

const PAPERS = ['lamplight', 'parchment', 'white', 'library'];

/** @param {HTMLElement} pane The element around the editor. @param {object} settings The library's settings. */
function createWritingRoom(pane, settings, win) {
  const doc = win.document;
  pane.addClass('wr-on');
  const make = (cls, title) => pane.createDiv({ cls, attr: title ? { title } : {} });
  const parts = {
    top: make('wr-mask wr-mask-top'),
    bottom: make('wr-mask wr-mask-bottom'),
    gt: make('wr-grip wr-grip-v wr-grip-top', 'Drag to resize the focus band'),
    gb: make('wr-grip wr-grip-v wr-grip-bottom', 'Drag to resize the focus band'),
    gl: make('wr-grip wr-grip-h', 'Drag to change the text width'),
    gr: make('wr-grip wr-grip-h', 'Drag to change the text width'),
    glow: make('wr-glow'),
    vig: make('wr-vig'),
  };
  for (const [grip, arrow] of [[parts.gt, '▲'], [parts.gb, '▼']]) {
    const row = grip.createDiv({ cls: 'wr-arrows' });
    for (let i = 0; i < 5; i++) row.createSpan({ text: arrow });
  }

  const lineHeight = () => {
    const line = pane.querySelector('.cm-line:not(.wd-front)');
    const height = line ? parseFloat(win.getComputedStyle(line).lineHeight) : NaN;
    return Number.isFinite(height) ? height : 30;
  };
  // The middle and width of the text column, in the pane's own coordinates (the scrollbar is not part of it).
  const column = () => {
    const scroller = pane.querySelector('.cm-scroller') || pane;
    return { cx: scroller.getBoundingClientRect().left - pane.getBoundingClientRect().left + scroller.clientWidth / 2, width: scroller.clientWidth };
  };

  function measure() {
    const h = pane.clientHeight;
    if (!h) return;
    const s = settings.get(), line = lineHeight();
    pane.style.setProperty('--wr-pad', Math.max(0, h / 2 - line / 2) + 'px');
    const band = s.frame ? Math.min(h, line * s.bandLines) : h;
    const margin = s.frame ? Math.max(0, (h - band) / 2) : 0;
    parts.top.style.height = parts.bottom.style.height = margin + 'px';
    const col = column(), width = Math.min(s.textWidth, col.width), left = col.cx - width / 2;
    const place = (el, style) => Object.assign(el.style, style);
    for (const grip of [parts.gt, parts.gb]) place(grip, { left: left + 'px', width: width + 'px' });
    parts.gt.style.top = Math.max(0, margin - 28) + 'px';
    parts.gb.style.top = (margin + band - 2) + 'px';
    for (const grip of [parts.gl, parts.gr]) place(grip, { top: margin + 'px', height: band + 'px' });
    parts.gl.style.left = Math.max(0, left - 10) + 'px';
    parts.gr.style.left = (left + width) + 'px';
    const glow = Math.min(h, line * (s.bandLines + 1.5 + s.glow.size / 25));
    place(parts.glow, { height: glow + 'px', top: ((h - glow) / 2) + 'px', width: width + 'px', left: left + 'px' });
  }

  // After a setting or the paper changes.
  function apply() {
    const s = settings.get();
    const flags = { 'wr-tw': s.typewriter, 'wr-tw-top': s.typewriter || s.twTopSpace, 'wr-noframe': !s.frame, 'wr-noglow': !s.glow.on, 'wr-novig': !s.glow.vignette, 'wr-page': s.pageLook, 'wr-just': s.pageLook && s.pageJustify, 'wr-grips-hover': s.grips === 'hover', 'wr-grips-off': s.grips === 'off' };
    for (const name of Object.keys(flags)) pane.classList.toggle(name, !!flags[name]);
    for (const paper of PAPERS) pane.classList.toggle('wr-paper-' + paper, doc.body.dataset.paper === paper);
    pane.style.setProperty('--wr-glow', String(s.glow.strength / 100));
    pane.style.setProperty('--wr-dim', String(s.dim));
    later();
  }
  // Once the new sizes are on the page; the editor places its caret again too (padding alone does not tell it).
  function later() {
    win.requestAnimationFrame(() => {
      measure();
      const editor = pane.querySelector('.cm-editor'), view = editor && EditorView.findFromDOM(editor);
      if (view) view.requestMeasure();
    });
  }

  // Drag an edge grip: up and down sets the band's height, sideways the text width.
  function drag(vertical, event) {
    event.preventDefault();
    const grip = event.currentTarget, box = pane.getBoundingClientRect();
    try { grip.setPointerCapture(event.pointerId); } catch { /* the pointer is gone */ }
    grip.addClass('is-dragging');
    const move = (e) => {
      if (vertical) {
        const line = lineHeight(), lines = Math.abs(e.clientY - box.top - box.height / 2) * 2 / line;
        settings.get().bandLines = Math.round(Math.max(2, Math.min(box.height / line, lines)) * 4) / 4;
      } else {
        const col = column(), half = Math.abs(e.clientX - box.left - col.cx);
        settings.get().textWidth = Math.round(Math.max(300, Math.min(col.width, half * 2)));
        doc.body.style.setProperty('--wd-writing-width', settings.get().textWidth + 'px');
      }
      measure();
    };
    const up = () => {
      for (const type of ['pointermove', 'pointerup', 'pointercancel']) grip.removeEventListener(type, type === 'pointermove' ? move : up);
      grip.removeClass('is-dragging');
      settings.save().catch((e) => console.error(e));
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }
  for (const grip of [parts.gt, parts.gb]) grip.addEventListener('pointerdown', (e) => drag(true, e));
  for (const grip of [parts.gl, parts.gr]) grip.addEventListener('pointerdown', (e) => drag(false, e));

  // Also when the pane first shows: it has no height while hidden.
  const watch = new win.ResizeObserver(() => win.requestAnimationFrame(measure));
  watch.observe(pane);
  apply();

  return { apply, destroy: () => watch.disconnect() };
}

module.exports = { createWritingRoom };
