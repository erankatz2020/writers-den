'use strict';
// The prose check in the editor: the marks, and the card that says why a mark is there. The rules are in prose.js.
const { Decoration, ViewPlugin } = require('@codemirror/view');
const { proseMarks } = require('./prose');

/** hooks: version() changes when the marks must be worked out again. */
function proseExtension(host, hooks) {
  return ViewPlugin.fromClass(class {
    constructor(view) { this.v = -1; this.decorations = this.build(view); }
    update(u) { if (u.docChanged || u.viewportChanged || this.v !== hooks.version()) this.decorations = this.build(u.view); }
    build(view) {
      this.v = hooks.version();
      const ps = host.settings.get().prose;
      if (!ps || !ps.on) return Decoration.none;
      const out = proseMarks(view.state.doc, view.visibleRanges, ps);
      return Decoration.set(out.map((r) => Decoration.mark({ class: r.cls, attributes: { 'data-wr-tip': r.tip } }).range(r.from, r.to)), true);
    }
  }, { decorations: (v) => v.decorations });
}

// The reason a prose-check or comment mark is there, in a card of our own (the browser's own tooltip is small and cannot be styled).
// hooks: listen(type, fn, capture) adds a listener on the document and takes it off with the app; register(fn) runs fn then.
function proseTip(hooks) {
  let card = null, forEl = null, timer = null;
  const hide = () => { window.clearTimeout(timer); forEl = null; if (card) { card.remove(); card = null; } };
  const show = (el) => {
    hide(); forEl = el;
    const text = el.getAttribute('data-wr-tip') || '', nl = text.indexOf('\n'), cut = nl >= 0 ? nl : text.indexOf('. '), gap = nl >= 0 ? 1 : 2;
    const kind = (/\bwr-(?:pr|cm-hl)-(\w+)/.exec(el.className) || [])[1] || '';
    card = activeDocument.body.createDiv({ cls: 'wr-pr-tip is-' + kind });
    card.createDiv({ cls: 'wr-pr-tip-head', text: cut > 0 ? text.slice(0, cut) : text });
    if (cut > 0) card.createDiv({ cls: 'wr-pr-tip-why', text: text.slice(cut + gap) });
    const r = el.getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight;
    let top = r.bottom + 8;
    if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 8);
    card.style.left = Math.max(8, Math.min(r.left, window.innerWidth - cw - 8)) + 'px'; card.style.top = top + 'px';
  };
  hooks.listen('mouseover', (e) => {
    const t = e.target, el = t && t.closest ? t.closest('[data-wr-tip]') : null;
    if (!el) { window.clearTimeout(timer); if (card) hide(); return; }
    if (el === forEl) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => show(el), 300);
  });
  hooks.listen('keydown', hide);
  hooks.listen('scroll', hide, true);
  hooks.register(hide);
}

module.exports = { proseExtension, proseTip };
