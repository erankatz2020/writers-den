'use strict';
// Collecting a book for export, and the canvas helpers, with a fake host and an in-memory vault.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CompileBook } = require('../src/ui/compile-book');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
if (typeof activeWindow === 'undefined') global.activeWindow = globalThis;   // Obsidian provides it

const FILES = {
  'B/_project.md': '---\ntype: project\n---\n',
  'B/One.md': 'First chapter text.', 'B/Two.md': 'Second chapter text.',
  'B/Wiki/Ann.md': '---\ntype: wiki\n---\nAnn', 'B/map.png': 'x', 'B/_hidden.md': 'h',
  'B/Board.canvas': JSON.stringify({ nodes: [{ id: 'a', type: 'file', file: 'B/One.md', x: 0, y: 0, width: 320, height: 260 }], edges: [] }),
};
function make(hooks) {
  const host = fakeHost({});
  host.state.vault = fakeVault(FILES);
  host.state.settings = { cite: { on: false } };
  host.settings = { get: () => host.state.settings, save: async () => {} };
  host.project = Object.assign({}, host.project, { folderOf: () => host.state.vault.get('B') });
  const chapters = () => ['B/One.md', 'B/Two.md'].map((p) => ({ file: host.state.vault.get(p), name: host.state.vault.get(p).basename }));
  host.pf = Object.assign({}, host.pf, { exCollect: async () => chapters() });
  return { host, chapters, cb: new CompileBook(host, hooks) };
}
const O = (format, extra) => Object.assign({ title: 'My Book', author: 'Me', format }, extra);

test('markdown and plain text are written to the project\u2019s _export folder, in the chosen order', async () => {
  const { host, chapters, cb } = make();
  const r = await cb.compileBook(host.state.vault.get('B'), chapters(), O('md'));
  assert.equal(r.path, 'B/_export/My Book.md');
  assert.ok(host.calls.includes('mkdir:B/_export'));
  const t = host.state.raw.get('B/_export/My Book.md');
  assert.ok(t.indexOf('First chapter') < t.indexOf('Second chapter'));
  const r2 = await cb.compileBook(host.state.vault.get('B'), chapters().reverse(), O('txt', { title: 'A/B: "C"' }));
  assert.equal(r2.path, 'B/_export/A-B- -C-.txt', 'characters a file name cannot hold are replaced');
  const t2 = host.state.raw.get(r2.path);
  assert.ok(t2.indexOf('Second chapter') < t2.indexOf('First chapter'));
});

test('docx and epub are written as binary files', async () => {
  const { host, chapters, cb } = make();
  const d = await cb.compileBook(host.state.vault.get('B'), chapters(), O('docx'));
  const e = await cb.compileBook(host.state.vault.get('B'), chapters(), O('epub'));
  assert.deepEqual([d.path, e.path], ['B/_export/My Book.docx', 'B/_export/My Book.epub']);
  assert.ok(host.calls.includes('writeBinary:B/_export/My Book.docx') && host.calls.includes('writeBinary:B/_export/My Book.epub'));
});

test('PDF: the page is printed by the hook and the web page is removed; with no PDF, the web page is kept with a note', async () => {
  const ok = make({ pdf: async () => new ArrayBuffer(4) });
  const r = await ok.cb.compileBook(ok.host.state.vault.get('B'), ok.chapters(), O('pdf'));
  assert.equal(r.path, 'B/_export/My Book.pdf');
  assert.ok(ok.host.calls.includes('remove:B/_export/My Book.html'));
  const no = make({ pdf: async () => null });
  const r2 = await no.cb.compileBook(no.host.state.vault.get('B'), no.chapters(), O('pdf'));
  assert.equal(r2.path, 'B/_export/My Book.html');
  assert.match(r2.note, /print to PDF/);
});

test('comments and open tasks from the notepad go into the book when asked', async () => {
  const { host, chapters, cb } = make();
  host.state.vault.add('B/_notepad.md', '# Notepad\n');
  const { serializeNotepad, parseNotepad } = require('../src/logic/notepad');
  const m = parseNotepad('# Notepad\n');
  m.comments.push({ path: 'B/One.md', date: '2026-01-01', kind: 'comment', passage: 'First chapter', text: 'tighten this' });
  m.comments.push({ path: 'B/One.md', date: '2026-01-01', kind: 'task', passage: 'text', text: 'check the date' });
  host.state.vault.add('B/_notepad.md', serializeNotepad(m));
  host.state.vault.remove(host.state.vault.get('B/_notepad.md')); host.state.vault.add('B/_notepad.md', serializeNotepad(m));
  const r = await cb.compileBook(host.state.vault.get('B'), chapters(), O('md', { comments: true, tasks: true }));
  const t = host.state.raw.get(r.path);
  assert.match(t, /tighten this/);
  const plain = await cb.compileBook(host.state.vault.get('B'), chapters(), O('md', { title: 'Plain' }));
  assert.doesNotMatch(host.state.raw.get(plain.path), /tighten this/);
});

test('the canvas lists what can go on it, grouped, and marks what is already there', async () => {
  const { host, cb } = make();
  const groups = await cb.canvasItems(host.state.vault.get('B/Board.canvas'));
  assert.deepEqual(groups.map((g) => g.label), ['Chapters', 'Wiki entries', 'Other files']);
  assert.deepEqual(groups[0].items.map((i) => [i.name, i.onCanvas]), [['One', true], ['Two', false]]);
  assert.deepEqual(groups[1].items.map((i) => i.name), ['Ann']);
  assert.deepEqual(groups[2].items.map((i) => i.name), ['map.png'], 'hidden _ files and the canvas itself are left out');
});

test('adding chapters puts new cards below the old ones and never adds a note twice', async () => {
  const { host, cb } = make();
  const f = host.state.vault.get('B/Board.canvas');
  assert.equal(await cb.addChaptersToCanvas(f, ['B/One.md', 'B/Two.md']), 1);
  const d = JSON.parse(host.state.vault.text('B/Board.canvas'));
  assert.equal(d.nodes.length, 2);
  assert.ok(d.nodes[1].y > d.nodes[0].y + d.nodes[0].height - 1, 'below the cards already there');
  assert.equal(d.nodes[0].x, 0);
  assert.equal(await cb.addChaptersToCanvas(f, ['B/Two.md']), 0);
});
