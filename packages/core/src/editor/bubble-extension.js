'use strict';
// The small bar over selected text: comment, task, send to the Notepad, make a link, highlight.
const { ViewPlugin } = require('@codemirror/view');

/** hooks: comment(view), task(view) and send(text) do what their buttons say. */
function bubbleExtension(host, hooks) {
  const pl = ViewPlugin.fromClass(class {
    constructor(view) {
      this.view = view; this.el = null; this.t = null; this.down = false;
      this.onUp = () => { if (this.down) { this.down = false; this.sched(); } };
      this.onDown = () => { this.down = true; this.hide(); };
      view.dom.addEventListener('mousedown', this.onDown);
      document.addEventListener('mouseup', this.onUp);
    }
    update(u) { if (u.selectionSet && !this.down) this.sched(); if (u.docChanged) this.hide(); }
    sched() { window.clearTimeout(this.t); this.t = window.setTimeout(() => this.show(), 180); }
    hide() { if (this.el) { this.el.remove(); this.el = null; } }
    show() {
      const view = this.view;
      if (!host.settings.get().bubble || !view.hasFocus) { this.hide(); return; }
      const r = view.state.selection.main;
      if (r.empty || view.state.sliceDoc(r.from, r.to).trim().length < 2) { this.hide(); return; }
      const a = view.coordsAtPos(r.from);
      if (!a) { this.hide(); return; }
      this.hide();
      const el = document.body.createDiv({ cls: 'wr-bubble' });
      const mk = (icon, tip, fn) => { const b = el.createEl('button', { cls: 'wr-bubble-btn clickable-icon', attr: { 'aria-label': tip } }); host.ui.icon(b, icon); b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('click', (e) => { e.preventDefault(); fn(); }); };
      const txt = () => view.state.sliceDoc(r.from, r.to);
      const wrap = (l, rr) => view.dispatch({ changes: [{ from: r.from, insert: l }, { from: r.to, insert: rr }], selection: { anchor: r.from + l.length, head: r.to + l.length } });
      mk('message-square', 'Comment', () => { this.hide(); hooks.comment(view); });
      mk('list-checks', 'Add a task about this', () => { this.hide(); hooks.task(view); });
      mk('clipboard-list', 'Send to Notepad', () => { const t = txt(); this.hide(); hooks.send(t); });
      mk('link', 'Make a [[link]]', () => { wrap('[[', ']]'); this.hide(); });
      mk('highlighter', 'Highlight', () => { wrap('==', '=='); this.hide(); });
      const w = 5 * 30 + 12;
      el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left)) + 'px';
      el.style.top = Math.max(8, a.top - 40) + 'px';
      this.el = el;
    }
    destroy() { window.clearTimeout(this.t); this.hide(); this.view.dom.removeEventListener('mousedown', this.onDown); document.removeEventListener('mouseup', this.onUp); }
  });
  return [pl];
}

module.exports = { bubbleExtension };
