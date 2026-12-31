'use strict';
// The CodeMirror side: how a Markdown note looks and what the keys do.
const { EditorState, Compartment } = require('@codemirror/state');
const { EditorView, ViewPlugin, Decoration, keymap, drawSelection } = require('@codemirror/view');
const commands = require('@codemirror/commands');
const { historyKeymap, defaultKeymap, indentWithTab } = commands;
const { syntaxHighlighting, HighlightStyle } = require('@codemirror/language');
const { markdownKeymap } = require('@codemirror/lang-markdown');
const { tags } = require('@lezer/highlight');
const { livePreview } = require('./live-preview');
const { formatting } = require('./format');
const { linkSuggest } = require('./link-suggest');
const { language } = require('./script-note');

const look = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: 'var(--wd-text-accent)' },
  { tag: [tags.processingInstruction, tags.meta, tags.comment], color: 'var(--wd-text-faint)' },
  { tag: tags.monospace, fontFamily: 'var(--wd-font-monospace)' },
]);

// Each line takes its direction from its own first letter, so any language reads the right way.
const autoLine = Decoration.line({ attributes: { dir: 'auto' } });
const lineDirection = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(view) {
    const marks = [];
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to;) { const line = view.state.doc.lineAt(pos); marks.push(autoLine.range(line.from)); pos = line.to + 1; }
    }
    return Decoration.set(marks);
  }
}, { decorations: (v) => v.decorations });

// Whether a note is a script can change while it is open (its properties, or the setting).
const reading = new Compartment();
const readAs = (script) => reading.reconfigure(language(script));

/** A fresh state for a note; script: it is read as Fountain; onEdit(state) runs after every change of its text, onLink(target) on a [[link]], embeds (embeds.js) shows its pictures, tables and embedded notes, notes(pictures) lists what [[ can offer. */
function newState(text, onEdit, { onLink, embeds, script = false, notes = () => [], extensions = [], complete = [], settings, buttons } = {}) {
  return EditorState.create({
    doc: text,
    extensions: [
      commands.history(),
      drawSelection(),
      EditorView.lineWrapping,
      EditorView.perLineTextDirection.of(true),
      lineDirection,
      reading.of(language(script)),
      livePreview({ onLink, embeds }),
      formatting(settings, buttons),
      linkSuggest(notes, ...complete),
      ...extensions,
      syntaxHighlighting(look),
      keymap.of([...markdownKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'on' }),
      EditorView.updateListener.of((u) => { if (u.docChanged) onEdit(u.state); }),
    ],
  });
}

module.exports = { newState, readAs, EditorView };
