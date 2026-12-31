'use strict';
// Zen (only the page) and Hemingway (a first draft only goes forward). The locking rules and the editor part of
// Hemingway are the core's; here are the two switches, what shows while one is on, and the keys that leave Zen.
const { EditorView } = require('@codemirror/view');
const { hemingway } = require('../../core/src/editor/writing-modes-extension');

/** @param {object} o win, settings, host, tabs() (the tabs, once made), fullscreen(on), onChange(), written() (the session's words). */
function createModes({ win, settings, host, tabs, fullscreen, onChange = () => {}, written = () => 0 }) {
  const doc = win.document, body = doc.body;
  let zen = false, forward = false, wentFull = false, badge = null, count = null;
  const hem = hemingway(host, { on: () => forward });

  function drawCount(text) {
    if (!zen || settings.get().zenCount === false) { if (count) { count.remove(); count = null; } return; }
    if (!count) count = body.createDiv({ cls: 'wr-zen-count' });
    const words = host.project.countWords(text !== undefined ? text : (tabs() ? tabs().activeText() : ''));
    const mode = settings.get().zenCountMode || 'chapter', parts = [], session = written();
    if (mode !== 'session') parts.push(words.toLocaleString() + (words === 1 ? ' word' : ' words'));
    if (mode !== 'chapter') parts.push((session >= 0 ? '+' : '') + session + ' today');
    count.setText(parts.join('  ·  '));
  }

  function setZen(on) {
    if (on === zen) return;
    if (on && !(tabs() && tabs().activeFile())) { host.ui.notice('Open a note first, then turn Zen on.'); return; }
    zen = on;
    body.classList.toggle('wr-zen', zen);
    body.classList.toggle('wd-zen-bare', zen && settings.get().zenHidesSidebars !== false);
    if (zen && settings.get().zenFullscreen) { wentFull = true; fullscreen(true); }
    else if (!zen && wentFull) { wentFull = false; fullscreen(false); }
    drawCount();
    onChange();
    if (zen) { host.ui.notice('Zen: press Esc to come back.'); tabs().focus(); }
  }

  function setForward(on) {
    if (on === forward) return;
    forward = on;
    if (badge) { badge.remove(); badge = null; }
    const pane = tabs() && tabs().pane;
    if (on && pane) {
      badge = pane.createEl('button', { cls: 'wd-hemingway', text: 'Hemingway: forward only  ×', attr: { 'aria-label': 'Turn Hemingway off' } });
      badge.addEventListener('mousedown', (e) => e.preventDefault());   // the caret stays in the text
      badge.addEventListener('click', () => setForward(false));
      tabs().toEnd();   // the caret cannot be moved now, so it starts where the writing goes on
    }
    onChange();
    host.ui.notice('Hemingway ' + (on ? 'on: forward only' : 'off'));
  }

  // Before the editor and the menu see the key.
  const lock = (e) => {
    if (!forward) return;
    const editor = e.target && e.target.closest ? e.target.closest('.cm-editor') : null;
    const view = editor && EditorView.findFromDOM(editor);
    if (view && hem.key(e, view)) e.stopImmediatePropagation();
  };
  // Escape leaves Zen, unless something else had a use for it (a window, a list, a selection).
  const leave = (e) => { if (zen && e.key === 'Escape' && !e.defaultPrevented && !doc.querySelector('.modal-container, .menu')) setZen(false); };
  win.addEventListener('keydown', lock, true);
  win.addEventListener('keydown', leave);

  return {
    extensions: [hem.extensions(), EditorView.updateListener.of((u) => { if (zen && u.docChanged) drawCount(u.state.doc.toString()); })],
    get zen() { return zen; },
    get forward() { return forward; },
    setZen, setForward, drawCount,
    // Something done to a text box or a button inside the page (a table's), which the editor does not see itself.
    blocked: (e, view) => hem.box(e, view),
    // Another note came in front, or none did.
    changed(file) {
      if (!file) { setZen(false); return; }
      drawCount();
      if (forward) tabs().toEnd();
    },
    destroy() {
      setZen(false);
      setForward(false);
      win.removeEventListener('keydown', lock, true);
      win.removeEventListener('keydown', leave);
    },
  };
}

module.exports = { createModes };
