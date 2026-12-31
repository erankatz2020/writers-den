'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EditorState } = require('@codemirror/state');
const { EditorView } = require('@codemirror/view');
const { history, undo } = require('@codemirror/commands');
const { createEmbeds } = require('../src/embeds');
const { insertTable, tables } = require('../src/tables');

function page(text, at, on = true) {
  const embeds = createEmbeds({ files: {}, pictures: {}, source: () => 'a.md', on: () => on });
  const view = { state: EditorState.create({ doc: text, selection: { anchor: at }, extensions: [history(), tables(embeds)] }), dispatch(tr) { view.state = tr.state && tr.startState ? tr.state : view.state.update(tr).state; } };
  const drawn = () => view.state.facet(EditorView.decorations).reduce((n, d) => n + (typeof d === 'function' ? 0 : d.size), 0);
  return { view, drawn, text: () => view.state.doc.toString() };
}

test('a new table has an empty line on each side, wherever the caret was', () => {
  const T = '|  |  |\n| --- | --- |\n|  |  |';
  for (const [doc, at, want] of [
    ['', 0, T + '\n\n'],
    ['One\ntwo\n\nThree', 1, 'One\ntwo\n\n' + T + '\n\nThree'],
    ['One\n\nTwo', 4, 'One\n\n' + T + '\n\nTwo'],
    ['One\n\n\nTwo', 4, 'One\n\n' + T + '\n\nTwo'],
    ['One', 3, 'One\n\n' + T + '\n\n'],
    ['---\na: 1\n---\nOne', 2, '---\na: 1\n---\n\n' + T + '\n\nOne'],
  ]) {
    const p = page(doc, at);
    insertTable(p.view, 2, 2);
    assert.equal(p.text(), want, JSON.stringify(doc));
    assert.equal(p.drawn(), 1, 'drawn, though the caret is in it');
    undo(p.view);
    assert.equal(p.text(), doc, 'one step of undo');
  }
});

test('a table shows its Markdown when a selection reaches into it, and when the setting is off', () => {
  const doc = 'One\n\n| a | b |\n|---|---|\n| c | d |\n\nEnd';
  const p = page(doc, 0);
  assert.equal(p.drawn(), 1);
  p.view.dispatch({ selection: { anchor: 0, head: 10 } });
  assert.equal(p.drawn(), 0);
  p.view.dispatch({ selection: { anchor: 0 } });
  p.view.dispatch({ selection: { anchor: 7 }, userEvent: 'select' });
  assert.equal(p.drawn(), 1, 'the arrow keys go into a cell');
  p.view.dispatch({ selection: { anchor: 7, head: 8 } });
  assert.equal(p.drawn(), 0, 'a word that Find selected');
  assert.equal(page(doc, 0, false).drawn(), 0);
});
