'use strict';
// A chapter on the Manuscript page, in an editor of its own that does what a note's does. The core's page
// (core/src/ui/manuscript.js) uses it as it uses its plain text box: value, selectionStart and so on.
const { Transaction } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');
const { forCell } = require('./tables');

/** The one change that makes `next` of `old`: { from, to, insert }, or null. Keeps the caret and the scrolling where they are. */
function changeTo(old, next) {
  if (old === next) return null;
  let from = 0, end = 0;
  const most = Math.min(old.length, next.length);
  while (from < most && old[from] === next[from]) from++;
  while (end < most - from && old[old.length - 1 - end] === next[next.length - 1 - end]) end++;
  return { from, to: old.length - end, insert: next.slice(from, next.length - end) };
}

/** What the core's citation code writes into: lines and places in them. here(): is this still the text it was asked for? */
function citeTarget(view, here = () => true) {
  const offset = (p) => view.state.doc.line(p.line + 1).from + p.ch;
  return { editor: {
    getCursor: () => { const at = view.state.selection.main.head, line = view.state.doc.lineAt(at); return { line: line.number - 1, ch: at - line.from }; },
    getLine: (n) => view.state.doc.line(n + 1).text,
    replaceRange: (text, p) => { if (here()) view.dispatch({ changes: { from: offset(p), insert: text }, userEvent: 'input' }); },
    setCursor: (p) => { if (here()) view.dispatch({ selection: { anchor: Math.min(offset(p), view.state.doc.length) }, scrollIntoView: true }); },
    focus: () => view.focus(),
  } };
}

// An editor guesses the height of text it has not drawn yet. When the real one comes, the page would jump under the writer,
// so what is at the top of the page stays where it is on the screen.
const PAGES = new WeakMap();   // the scrolling page -> the observer of its chapters
function steady(page) {
  let mark = null;   // { el, top }
  const pick = () => {
    const box = page.getBoundingClientRect(), near = [...page.querySelectorAll('.wr-ms-ch')].filter((c) => { const r = c.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; });
    for (const c of near) for (const el of c.querySelectorAll('.wr-ms-chh, .cm-line')) { const { top } = el.getBoundingClientRect(); if (top >= box.top) { mark = { el, top: top - box.top }; return; } }
    mark = null;
  };
  page.addEventListener('scroll', pick, { passive: true });
  return new ResizeObserver(() => {
    if (mark && mark.el.isConnected) {
      const by = mark.el.getBoundingClientRect().top - page.getBoundingClientRect().top - mark.top;
      if (Math.abs(by) > 1) page.scrollTop += by;
    }
    pick();
  });
}

/** @param {object} o text, onInput(), onFocus(), onBlur() (of the page); stateFor(text, onEdit) and made(view), called before the editor reads its note (of tabs.js). */
function createChapterBox(parent, { text, onInput, onFocus, onBlur, stateFor, made, gone }) {
  const el = parent.createDiv({ cls: 'wd-editor wd-chapter' }), view = new EditorView({ parent: el });
  let setting = false;
  made(view);
  const page = el.closest('.wr-ms-wrap');
  if (page && !PAGES.has(page)) PAGES.set(page, steady(page));
  if (page) PAGES.get(page).observe(el);
  view.setState(stateFor(text, () => { if (!setting) onInput(); }));
  el.addEventListener('focusin', () => onFocus());
  el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) onBlur(); });
  // Text put in from outside is not typing.
  const set = (next, more) => {
    const changes = changeTo(view.state.doc.toString(), next);
    if (!changes) return;
    setting = true;
    try { view.dispatch({ changes, ...more }); } finally { setting = false; }
  };
  return {
    el, view,
    get value() { return view.state.doc.toString(); },
    set value(next) { set(next); },
    get selectionStart() { return view.state.selection.main.from; },
    get selectionEnd() { return view.state.selection.main.to; },
    get isConnected() { return view.dom.isConnected; },
    setSelectionRange(a, b) { view.dispatch({ selection: { anchor: a, head: b } }); },
    focus() { view.focus(); },
    /** The file was changed elsewhere: Undo does not take that back. */
    sync(next) { set(next, { annotations: Transaction.addToHistory.of(false) }); },
    insert(words) { view.dispatch(view.state.replaceSelection(forCell(view, words)), { userEvent: 'input', scrollIntoView: true }); view.focus(); },
    reveal(at) {
      view.focus();
      if (at) view.dispatch({ selection: { anchor: at.from, head: at.to }, effects: EditorView.scrollIntoView(at.from, { y: 'center' }) });
    },
    /** What the page shows of comments, names and citations changed, not the text. */
    repaint() { view.dispatch({}); },
    target: () => citeTarget(view, () => view.dom.isConnected),
    close() { gone(view); if (page) PAGES.get(page).unobserve(el); view.destroy(); el.remove(); },
  };
}

module.exports = { changeTo, citeTarget, createChapterBox };
