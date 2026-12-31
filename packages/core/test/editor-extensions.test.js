'use strict';
// The editor extensions, run without a screen: each view plugin is created on a bare state and its marks are read.
const test = require('node:test');
const assert = require('node:assert');
const { EditorState } = require('@codemirror/state');
const { proseExtension } = require('../src/editor/prose-extension');
const { wikiExtension } = require('../src/editor/wiki-extension');
const { citeExtension } = require('../src/editor/cite-extension');
const { commentExtension } = require('../src/editor/comment-extension');
const { scriptExtensions, arm, armed } = require('../src/editor/script-extension');
const { hemingway } = require('../src/editor/writing-modes-extension');
const { wikiRegexes, nameKey } = require('../src/logic/wiki');

const fakeHost = (settings, file, fm = null) => ({
  settings: { get: () => settings },
  editor: { fileOf: () => file, activeFile: () => null, livePreview: () => false, pane: (view) => view.pane },
  files: { frontmatter: () => fm, get: () => null },
  project: { folderOf: () => null },
});
function viewOf(doc) {
  const state = EditorState.create({ doc });
  return { state, visibleRanges: [{ from: 0, to: state.doc.length }] };
}
// The ranges a view plugin draws, as [text, class].
function drawn(plugin, view) {
  const out = [];
  plugin.create(view).decorations.between(0, view.state.doc.length, (from, to, d) => { out.push([view.state.sliceDoc(from, to), d.spec.class]); });
  return out;
}
const file = { path: 'Book/One.md' };

test('prose marks follow the setting', () => {
  const doc = 'He walked very slowly.';
  const on = { prose: { on: true, adv: true, long: true, longN: 20, vlong: 30 } };
  assert.ok(drawn(proseExtension(fakeHost(on, file), { version: () => 0 }), viewOf(doc)).length);
  assert.deepEqual(drawn(proseExtension(fakeHost({ prose: { on: false } }, file), { version: () => 0 }), viewOf(doc)), []);
});

test('a wiki name is underlined', () => {
  const host = fakeHost({ wiki: { on: true } }, file);
  const w = { byName: new Map([[nameKey('Dana'), { path: 'Book/Dana.md' }]]), regs: wikiRegexes(['Dana']), colorOf: () => null };
  const [pl] = wikiExtension(host, { version: () => 0, wikiFor: () => w });
  assert.deepEqual(drawn(pl, viewOf('Then Dana left.')), [['Dana', 'wr-wiki']]);
});

test('citations and commented passages are marked', () => {
  const cite = citeExtension(fakeHost({ cite: { on: true } }, file), { version: () => 0, known: () => false, item: () => null });
  assert.equal(drawn(cite, viewOf('See [@smith2020].'))[0][0].includes('@smith2020'), true);
  const [pl] = commentExtension(fakeHost({}, file), { version: () => 0, list: () => [{ path: file.path, kind: 'comment', passage: 'the bank', text: 'why?' }] });
  assert.deepEqual(drawn(pl, viewOf('They left the bank.')).map((m) => m[0]), ['the bank']);
});

test('script lines are styled only in a script, and the host is told how to read a line', () => {
  let told = null;
  const hooks = { focus: () => '', suggest: () => null, expose: (x) => { told = x; } };
  const settings = { script: { on: true } };
  const [styling] = scriptExtensions(fakeHost(settings, { path: 'a.fountain.md' }), hooks);
  const view = viewOf('INT. BANK - DAY\n\nDana waits.');
  view.state = view.state.update({ selection: { anchor: view.state.doc.length } }).state;
  assert.ok(drawn(styling, view).some(([text]) => text === ''));
  assert.equal(typeof told.here, 'function');
  const [plain] = scriptExtensions(fakeHost(settings, { path: 'a.md' }), hooks);
  assert.deepEqual(drawn(plain, view), []);
});

test('an element chosen for a line holds while the caret stays there, wherever the line is', () => {
  let s = EditorState.create({ doc: 'One.\n\nTwo.', extensions: [armed] });
  // Return in the middle of a script, then a name typed on the new line.
  s = s.update({ changes: { from: 4, insert: '\n\n' }, selection: { anchor: 6 }, effects: arm.of({ from: 6, type: 'character' }) }).state;
  assert.deepEqual(s.field(armed), { from: 6, type: 'character' });
  s = s.update({ changes: { from: 6, insert: 'MIRA' }, selection: { anchor: 10 } }).state;
  s = s.update({ changes: { from: 0, insert: 'x' } }).state;
  assert.deepEqual(s.field(armed), { from: 7, type: 'character' });
  assert.equal(s.update({ selection: { anchor: 0 } }).state.field(armed), null);
});

test('Hemingway locks keys only in a marked pane while it is on', () => {
  let on = true, stopped = 0;
  const pane = { classList: { contains: (c) => c === 'wr-on', add() {}, remove() {} } };
  const settings = { hem: { backspace: true }, hemFlash: false };
  const { key } = hemingway(fakeHost(settings, file), { on: () => on });
  const press = () => ({ key: 'Backspace', preventDefault: () => { stopped++; } });
  assert.equal(key(press(), { pane }), true);
  assert.equal(key(press(), { pane: null }), false);
  on = false;
  assert.equal(key(press(), { pane }), false);
  assert.equal(stopped, 1);
});
