'use strict';
// The formatting keys, and the small menu that shows over selected text. The rules are the core's.
const { StateField } = require('@codemirror/state');
const { EditorView, keymap, showTooltip, ViewPlugin } = require('@codemirror/view');
const { startCompletion } = require('@codemirror/autocomplete');
const { toggleInline, cycleHeading, toggleQuote } = require('../../core/src/editor/formatting');

const command = (rule) => (view) => {
  const { from, to } = view.state.selection.main;
  const r = rule(view.state.doc.toString(), from, to);
  view.dispatch({ changes: r.changes, selection: r.selection, userEvent: 'input.format', scrollIntoView: true });
  // An empty link waits for its name: offer the notes.
  if (r.changes.length === 1 && r.changes[0].insert === '[[]]') startCompletion(view);
  return true;
};
const inline = (kind) => command((text, from, to) => toggleInline(text, from, to, kind));

const formatKeymap = keymap.of([
  { key: 'Mod-b', run: inline('bold'), preventDefault: true },
  { key: 'Mod-i', run: inline('italic'), preventDefault: true },
  { key: 'Mod-u', run: inline('underline'), preventDefault: true },
  { key: 'Mod-k', run: inline('link'), preventDefault: true },
]);

const mac = () => /Mac/.test(navigator.platform);
const BUTTONS = [
  ['B', 'Bold', 'B', inline('bold'), 'wd-strong'],
  ['I', 'Italic', 'I', inline('italic'), 'wd-em'],
  ['U', 'Underline', 'U', inline('underline'), 'wd-underline'],
  ['S', 'Strikethrough', null, inline('strike'), 'wd-strike'],
  null,
  ['H', 'Heading', null, command(cycleHeading)],
  ['❝', 'Quote', null, command(toggleQuote)],
  ['[[ ]]', 'Make a link', 'K', inline('link')],
  ['==', 'Highlight', null, inline('highlight'), 'wd-highlight'],
];

function menu(view) {
  const dom = document.createElement('div');
  dom.className = 'wd-bubble';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', 'Formatting');
  for (const item of BUTTONS) {
    if (!item) { dom.appendChild(document.createElement('i')); continue; }
    const [face, name, key, run, cls] = item;
    const button = dom.appendChild(document.createElement('button'));
    button.type = 'button';
    button.title = key ? name + ' (' + (mac() ? '⌘' : 'Ctrl+') + key + ')' : name;
    button.setAttribute('aria-label', name);
    const span = button.appendChild(document.createElement('span'));
    if (cls) span.className = cls;
    span.textContent = face;
    // The selection must survive the press.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { e.preventDefault(); run(view); view.focus(); });
  }
  return { dom, offset: { x: 0, y: 6 } };
}

const tooltipFor = (state) => {
  const r = state.selection.main;
  return r.empty || !state.sliceDoc(r.from, r.to).trim() ? null : { pos: r.from, above: true, create: menu };
};
const field = StateField.define({
  create: tooltipFor,
  update: (value, tr) => (tr.docChanged || tr.selection ? tooltipFor(tr.state) : value),
  provide: (f) => showTooltip.from(f),
});

// While the mouse is still selecting, the menu stays out of the way.
const whileSelecting = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.down = (e) => { if (e.button === 0 && view.contentDOM.contains(e.target)) view.dom.classList.add('wd-selecting'); };
    this.up = () => view.dom.classList.remove('wd-selecting');
    view.dom.addEventListener('mousedown', this.down);
    view.dom.ownerDocument.addEventListener('mouseup', this.up);
  }
  destroy() {
    this.view.dom.removeEventListener('mousedown', this.down);
    this.view.dom.ownerDocument.removeEventListener('mouseup', this.up);
  }
});

const formatting = [formatKeymap, field, whileSelecting, EditorView.domEventHandlers({
  keydown(e, view) { if (e.key === 'Escape' && !view.state.selection.main.empty) { view.dispatch({ selection: { anchor: view.state.selection.main.head } }); return true; } return false; },
})];

module.exports = { formatting };
