'use strict';
// The formatting keys, and the small menu that shows over selected text. The rules are the core's.
const { StateField, Prec } = require('@codemirror/state');
const { EditorView, showTooltip, ViewPlugin } = require('@codemirror/view');
const { startCompletion } = require('@codemirror/autocomplete');
const { toggleInline, cycleHeading, toggleQuote } = require('../../core/src/editor/formatting');
const { keysFor, fromEvent, pretty } = require('./shortcuts');
const { setIcon } = require('./icons');
const { scriptNote } = require('./script-note');

const command = (rule) => (view) => {
  const { from, to } = view.state.selection.main;
  const r = rule(view.state.doc.toString(), from, to);
  view.dispatch({ changes: r.changes, selection: r.selection, userEvent: 'input.format', scrollIntoView: true });
  // An empty link waits for its name: offer the notes.
  if (r.changes.length === 1 && r.changes[0].insert === '[[]]') startCompletion(view);
  return true;
};
const inline = (kind) => command((text, from, to) => toggleInline(text, from, to, kind));

const RUN = { bold: inline('bold'), italic: inline('italic'), underline: (view) => inline(view.state.facet(scriptNote) ? 'script-underline' : 'underline')(view), link: inline('link') };

const mac = () => /Mac/.test(navigator.platform);
// In a script the marks of the last ones mean something else (or nothing), so they are left out there.
const IN_SCRIPT = ['bold', 'italic', 'underline'];
const BUTTONS = [
  ['B', 'Bold', 'bold', RUN.bold, 'wd-strong'],
  ['I', 'Italic', 'italic', RUN.italic, 'wd-em'],
  ['U', 'Underline', 'underline', RUN.underline, 'wd-underline'],
  ['S', 'Strikethrough', null, inline('strike'), 'wd-strike'],
  null,
  ['H', 'Heading', null, command(cycleHeading)],
  ['❝', 'Quote', null, command(toggleQuote)],
  ['[[ ]]', 'Make a link', 'link', RUN.link],
  ['==', 'Highlight', null, inline('highlight'), 'wd-highlight'],
];

// more: buttons that are not about formatting, [icon, name, shortcut id, what it does].
function menu(view, saved, more) {
  const dom = document.createElement('div');
  dom.className = 'wd-bubble';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', 'Formatting');
  const add = (name, id, press) => {
    const key = id ? pretty(keysFor(saved)[id], mac()) : '';
    const button = dom.appendChild(document.createElement('button'));
    button.type = 'button';
    button.title = key ? name + ' (' + key + ')' : name;
    button.setAttribute('aria-label', name);
    // The selection must survive the press.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { e.preventDefault(); press(); });
    return button;
  };
  for (const item of view.state.facet(scriptNote) ? BUTTONS.filter((b) => b && IN_SCRIPT.includes(b[2])) : BUTTONS) {
    if (!item) { dom.appendChild(document.createElement('i')); continue; }
    const [face, name, id, run, cls] = item;
    const span = add(name, id, () => { run(view); view.focus(); }).appendChild(document.createElement('span'));
    if (cls) span.className = cls;
    span.textContent = face;
  }
  if (more.length) dom.appendChild(document.createElement('i'));
  for (const [icon, name, id, run] of more) setIcon(add(name, id, run), icon);
  return { dom, offset: { x: 0, y: 6 } };
}

/** settings(): the live settings, for the writer's own shortcuts and whether the menu shows. */
function selectionMenu(settings, more) {
  const create = (view) => menu(view, settings().keys, more);
  const tooltipFor = (state) => {
    const r = state.selection.main;
    return settings().bubble === false || r.empty || !state.sliceDoc(r.from, r.to).trim() ? null : { pos: r.from, above: true, create };
  };
  return StateField.define({
    create: tooltipFor,
    update: (value, tr) => (tr.docChanged || tr.selection ? tooltipFor(tr.state) : value),
    provide: (f) => showTooltip.from(f),
  });
}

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

const formatting = (settings = () => ({}), more = []) => [
  // Read at each press, so a shortcut changed in Settings works at once. Before the editor's own keys.
  Prec.high(EditorView.domEventHandlers({
    keydown(e, view) {
      if (e.key === 'Escape' && !view.state.selection.main.empty) { view.dispatch({ selection: { anchor: view.state.selection.main.head } }); return true; }
      const pressed = fromEvent(e, mac());
      if (!pressed) return false;
      const keys = keysFor(settings().keys), id = Object.keys(RUN).find((k) => keys[k] === pressed);
      if (!id) return false;
      e.preventDefault();
      return RUN[id](view);
    },
  })),
  selectionMenu(settings, more),
  whileSelecting,
];

/** Which of the marks (bold, italic, underline, link) a key press asks for, or ''. For the text boxes in a table. */
function formatKey(e, saved) {
  const pressed = fromEvent(e, mac()), keys = keysFor(saved);
  return (pressed && Object.keys(RUN).find((k) => keys[k] === pressed)) || '';
}

module.exports = { formatKey, formatting };
