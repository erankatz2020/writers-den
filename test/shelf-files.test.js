'use strict';
// Files brought in from outside (dropped on the Shelf or picked with Import): notes become notes, PDF, Word and RTF files
// are kept as they are, and "Make an editable note" makes a note next to such a file.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = Object.assign({}, require('../packages/core/src/logic/shelf'), require('../packages/core/src/ui/add-files'), require('../packages/core/src/ui/shelf'));
const host = (vault) => ({ files: { get: (p) => vault.getAbstractFileByPath(p), create: (p, d) => vault.create(p, d), createBinary: (p, d) => vault.createBinary(p, d) }, ui: { notice() {} } });

function fakeVault(existing) {
  const have = new Set(existing || []);
  const made = [];   // { path, binary, data }
  return {
    made,
    getAbstractFileByPath: (p) => (have.has(p) ? { path: p } : null),
    create: async (path, data) => { have.add(path); made.push({ path, binary: false, data }); return { path, name: path.split('/').pop(), basename: path.split('/').pop().replace(/\.md$/, ''), extension: 'md' }; },
    createBinary: async (path, data) => { have.add(path); made.push({ path, binary: true, data }); return { path }; },
    readBinary: async (f) => f.bytes,
  };
}
const file = (name, text) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer, text: async () => text });

test('PDF, Word and RTF files are kept as files; notes and text become notes', async () => {
  const vault = fakeVault();
  const added = await L.addFilesToFolder(host(vault), [file('Paper.pdf', '%PDF'), file('Draft.docx', 'PK'), file('Old.rtf', '{\\rtf1 hi}'), file('Notes.md', '# hi'), file('List.txt', 'a')], 'Book');
  assert.equal(added, 5);
  const by = Object.fromEntries(vault.made.map((m) => [m.path, m.binary]));
  assert.equal(by['Book/Paper.pdf'], true);
  assert.equal(by['Book/Draft.docx'], true);
  assert.equal(by['Book/Old.rtf'], true);
  assert.equal(by['Book/Notes.md'], false);
  assert.equal(by['Book/List.txt'], undefined, 'a .txt file becomes Book/List.md, not List.txt');
  assert.equal(by['Book/List.md'], false);
});

test('a name that is taken gets a number, and the kept file is never overwritten', async () => {
  const vault = fakeVault(['Book/Paper.pdf']);
  await L.addFilesToFolder(host(vault), [file('Paper.pdf', '%PDF')], 'Book');
  assert.deepEqual(vault.made.map((m) => m.path), ['Book/Paper 2.pdf']);
});

test('the Shelf lists Word and RTF files, so a kept file can be seen', () => {
  for (const e of ['pdf', 'docx', 'rtf']) assert.ok(L.SHELF_REF_EXT.has(e), e);
});

test('Make an editable note: a note beside the file with its text, the original kept', async () => {
  const vault = fakeVault(['Book/Old.rtf']);
  const shelf = Object.create(L.ShelfUI.prototype);
  shelf.host = { files: { get: (p) => vault.getAbstractFileByPath(p), create: (p, d) => vault.create(p, d), readBinary: (f) => vault.readBinary(f), pdfToMarkdown: async () => '' }, ui: { notice() {} } };
  const opened = []; shelf.openItem = (f) => opened.push(f.path);
  const rtf = { name: 'Old.rtf', basename: 'Old', extension: 'rtf', parent: { path: 'Book' }, bytes: new TextEncoder().encode('{\\rtf1\\ansi Hello there}').buffer };
  await shelf.makeNotes([rtf]);
  assert.equal(vault.made.length, 1);
  assert.equal(vault.made[0].path, 'Book/Old.md');
  assert.match(vault.made[0].data, /Hello there/);
  assert.deepEqual(opened, ['Book/Old.md'], 'one new note is opened');
  // a second time does not overwrite the first note
  await shelf.makeNotes([rtf]);
  assert.equal(vault.made[1].path, 'Book/Old 2.md');
});

test('every kind of file the Shelf lists has an icon of its own kind, Word and RTF files included', () => {
  for (const e of L.SHELF_REF_EXT) assert.ok(L.SHELF_REF_ICONS[e], 'no icon for .' + e);
  assert.equal(L.SHELF_REF_ICONS.docx, 'wd-doc');
  assert.equal(L.SHELF_REF_ICONS.rtf, 'wd-rtf');
  assert.equal(L.SHELF_REF_ICONS.pdf, 'wd-pdf');
  const shelf = Object.create(L.ShelfUI.prototype);
  assert.equal(shelf.iconFor({ extension: 'DOCX' }), 'wd-doc');
});
