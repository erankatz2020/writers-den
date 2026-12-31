'use strict';
// Typewriter scrolling and Hemingway mode in the editor. The decisions are in writing-modes.js.
const { EditorView } = require('@codemirror/view');
const { Prec } = require('@codemirror/state');
const { shouldCenter, hemKeyLocked, hemInputLocked } = require('./writing-modes');

// Typewriter scrolling: keep the caret's line in the middle of the pane. hooks: active() (is the writing room on?).
function typewriterExtension(host, hooks) {
  return EditorView.updateListener.of((update) => {
    const pane = host.editor.pane(update.view);
    if (!shouldCenter({
      active: hooks.active(), typewriter: host.settings.get().typewriter, changed: update.docChanged, moved: update.selectionSet,
      hasFocus: update.view.hasFocus, paneTw: !!(pane && pane.classList.contains('wr-tw')),
      // A mouse click should not yank the page; typing and arrow keys should.
      pointer: update.transactions.some((t) => t.isUserEvent('select.pointer')),
    })) return;
    const head = update.state.selection.main.head;
    const view = update.view;
    window.requestAnimationFrame(() => {
      try { view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) }); } catch { /* view gone */ }
    });
  });
}

/** Hemingway: lock what lets you go back and fiddle, so a first draft only goes forward. hooks: on() (is the mode on?).
 * extensions() handles the mouse and the editor's own events; key(e, view) is for the host's keydown, which must run first; box(e, view) for what the page holds
 * besides text. */
function hemingway(host, hooks) {
  const settings = () => host.settings.get();
  // Is this editor one that Hemingway applies to (a targeted pane)?
  const applies = (view) => {
    if (!hooks.on()) return false;
    const pane = host.editor.pane(view);
    return !!(pane && pane.classList.contains('wr-on'));
  };
  const flash = (view) => {
    if (!settings().hemFlash) return;
    const pane = host.editor.pane(view);
    if (!pane) return;
    pane.classList.add('wr-flash');
    window.setTimeout(() => pane.classList.remove('wr-flash'), 160);
  };
  const block = (view, e, locked) => {
    if (!locked || !applies(view)) return false;
    e.preventDefault();
    flash(view);
    return true;
  };
  const mouse = (e, view) => {
    if (!settings().hem.mouse || !applies(view)) return false;
    e.preventDefault();
    if (!view.hasFocus) {
      const end = view.state.doc.length;
      view.focus();
      view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
      return true;
    }
    flash(view);
    return true;
  };
  const key = (e, view) => {
    if (!applies(view)) return false;
    if (!hemKeyLocked(e, settings().hem)) return false;
    e.preventDefault();
    flash(view);
    return true;
  };
  // The same locks for a box or a button inside the page, whose events the editor leaves alone.
  const box = (e, view) => {
    const h = settings().hem, locked = e.type === 'paste' ? h.paste : e.type === 'cut' ? h.cut : e.type === 'beforeinput' ? hemInputLocked(e.inputType, h) : h.mouse;
    if (!locked || !applies(view)) return false;
    flash(view);
    return true;
  };
  const extensions = () => Prec.highest(EditorView.domEventHandlers({
    mousedown: (e, view) => mouse(e, view),
    paste: (e, view) => block(view, e, settings().hem.paste),
    cut: (e, view) => block(view, e, settings().hem.cut),
    beforeinput: (e, view) => block(view, e, hemInputLocked(e.inputType, settings().hem)),
  }));
  return { extensions, key, box, applies };
}

module.exports = { typewriterExtension, hemingway };
