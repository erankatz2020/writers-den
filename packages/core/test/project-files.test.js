'use strict';
// A project's files in the core (chapters folder, the Shelf's order, chapter numbers, moving older chapters), with the fake
// vault: no Obsidian and no plugin loader. Ported from test/chapters-folder.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createProjectFiles } = require('../src/ui/project');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const L = require('../src/logic/chapters');

function setup(files) {
  const h = fakeHost();
  h.state.vault = fakeVault(files || {});
  h.state.settings = { outlineOwnsOrder: true };
  h.project.folderOf = (f) => { const top = f.path.split('/')[0]; return h.state.vault.get(top); };
  const pf = createProjectFiles(h), v = h.state.vault;
  return { h, pf, v };
}
const orderOf = (v, path) => { const t = v.text(path); return t == null ? null : t.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)); };
const kids = (v, path) => v.get(path).children.map((f) => f.name).sort();

test('the chapters folder name: the property first, then a folder with a default name', () => {
  const none = () => false;
  assert.equal(L.chDirName({ 'chapters-folder': 'Draft' }, none), 'Draft');
  assert.equal(L.chDirName({ 'chapters-folder': ' /Chapters/ ' }, none), 'Chapters');
  assert.equal(L.chDirName({}, (n) => n === 'Chapters'), 'Chapters');
  assert.equal(L.chDirName(null, (n) => n === 'פרקים'), 'פרקים');
  assert.equal(L.chDirName({ type: 'project' }, none), null);
  assert.equal(L.chDefaultName('book', 'en'), 'Chapters');
  assert.equal(L.chDefaultName('book', 'he'), 'פרקים');
  assert.equal(L.chDefaultName('academic', 'en'), 'Sections');
});

test('which notes to move: linked ones are ticked; with no links at all, every chapter-like note is', () => {
  const plan = L.chMovePlan([
    { name: 'Chapter 1.md', type: '', linked: true },
    { name: 'Research notes.md', type: '', linked: false },
    { name: 'Outline.md', type: 'outline', linked: false },
    { name: '_notepad.md', type: '', linked: false },
    { name: 'Map.canvas', type: '', linked: false },
  ]);
  assert.deepEqual(plan, [{ name: 'Chapter 1.md', tick: true }, { name: 'Research notes.md', tick: false }]);
  assert.deepEqual(L.chMovePlan([{ name: 'A.md', type: '' }, { name: 'B.md', type: 'scene' }]).map((x) => x.tick), [true, true]);
  assert.deepEqual(L.chMovePlan([{ name: 'Notes.md', type: '' }], true), [{ name: 'Notes.md', tick: false }]);
});

// An older project: chapters and a working note side by side at the top.
const OLD = () => ({
  'Old/_project.md': '---\ntype: project\n---\n',
  'Old/Outline.md': '---\ntype: outline\n---\n\n## [[Two]]\n\n## [[One]]\n',
  'Old/One.md': 'one', 'Old/Two.md': 'two', 'Old/Notes.md': 'working note',
  'Old/_order.md': '---\ntype: order\n---\n\n- Outline.md\n- Two.md\n- Notes.md\n- One.md\n',
});

test('an older project keeps working: its chapters are at the top', async () => {
  const { pf, v } = setup(OLD()), proj = v.get('Old');
  assert.equal(pf.chaptersFolder(proj), null);
  assert.equal(pf.chapterHome(proj), proj);
  assert.deepEqual((await pf.exCollect(proj)).map((c) => c.name), ['Two', 'Notes', 'One']);
});

test('moving an older project’s chapters: linked notes move in order, the working note stays', async () => {
  const { pf, v } = setup(OLD()), proj = v.get('Old');
  const plan = pf.chapterMoveCandidates(proj);
  assert.deepEqual(plan, [{ name: 'Notes.md', tick: false }, { name: 'One.md', tick: true }, { name: 'Two.md', tick: true }]);
  const res = await pf.moveChaptersToFolder(proj, 'Chapters', plan.filter((x) => x.tick).map((x) => x.name));
  assert.deepEqual(res, { moved: 2, skipped: [] });
  assert.deepEqual(kids(v, 'Old'), ['Chapters', 'Notes.md', 'Outline.md', '_order.md', '_project.md']);
  assert.deepEqual(orderOf(v, 'Old/Chapters/_order.md'), ['Two.md', 'One.md']);
  assert.deepEqual(orderOf(v, 'Old/_order.md'), ['Chapters', 'Outline.md', 'Notes.md']);
  assert.match(v.text('Old/_project.md'), /chapters-folder: Chapters/);
  assert.equal(pf.chaptersFolder(proj).path, 'Old/Chapters');
  assert.deepEqual((await pf.exCollect(proj)).map((c) => c.name), ['Two', 'One']);
  assert.deepEqual(pf.chapterMoveCandidates(proj), [{ name: 'Notes.md', tick: false }]);
});

test('a note whose name is already taken in the folder is left in place', async () => {
  const { pf, v } = setup(OLD()), proj = v.get('Old');
  await v.createFolder('Old/Chapters');
  await v.create('Old/Chapters/One.md', 'other one');
  const res = await pf.moveChaptersToFolder(proj, 'Chapters', ['One.md', 'Two.md']);
  assert.deepEqual(res, { moved: 1, skipped: ['One'] });
  assert.equal(v.text('Old/One.md'), 'one');
});

test('the outline orders the chapters inside the chapters folder', async () => {
  const { pf, v } = setup(OLD()), proj = v.get('Old');
  await pf.moveChaptersToFolder(proj, 'Chapters', ['One.md', 'Two.md']);
  v.set('Old/Outline.md', '---\ntype: outline\n---\n\n## [[One]]\n\n## [[Two]]\n');
  assert.equal(await pf.syncOutlineOrder(v.get('Old/Outline.md')), true);
  assert.deepEqual(orderOf(v, 'Old/Chapters/_order.md'), ['One.md', 'Two.md']);
  assert.equal(await pf.syncOutlineOrder(v.get('Old/Outline.md')), false, 'nothing more to change');
});

test('a new chapter goes in the chapters folder, made again if it was removed', async () => {
  const { pf, v } = setup({ 'B/_project.md': '---\ntype: project\nchapters-folder: Chapters\n---\n', 'B/Chapters/Chapter 1.md': '' });
  const proj = v.get('B');
  assert.equal((await pf.newChapterFolder(proj)).path, 'B/Chapters');
  v.remove(v.get('B/Chapters/Chapter 1.md')); v.remove(v.get('B/Chapters'));
  assert.equal(pf.chaptersFolder(proj), null);
  assert.equal((await pf.newChapterFolder(proj)).path, 'B/Chapters');
  const old = setup(OLD()), oldProj = old.v.get('Old');
  assert.equal(await old.pf.newChapterFolder(oldProj), oldProj);
});

test('chapter numbers: the Shelf and Organizer order follows them, and a drag gives new numbers', async () => {
  const { pf, v } = setup({
    'Book/Chapters/Burn Notice.md': '---\nchapter: 16\n---\nText', 'Book/Chapters/He Took the Cat.md': '---\nchapter: 5\n---\nText',
    'Book/Chapters/World.md': '---\nchapter: 1\n---\nText', 'Book/Chapters/Loose notes.md': 'No number',
  });
  const folder = v.get('Book/Chapters');
  const byName = folder.children.slice().sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(pf.byChapterNumber(byName).map((f) => f.basename), ['World', 'He Took the Cat', 'Loose notes', 'Burn Notice']);
  await pf.renumberFromOrder(folder, ['World.md', 'Burn Notice.md', 'He Took the Cat.md', 'Loose notes.md']);
  const num = (n) => pf.chapterNum(v.get('Book/Chapters/' + n));
  assert.deepEqual([num('World.md'), num('Burn Notice.md'), num('He Took the Cat.md'), num('Loose notes.md')], [1, 2, 3, null]);
});

test('the Shelf’s order and the lists of outlines and manuscripts', async () => {
  const { pf, v } = setup({ 'P/_order.md': '- B.md\n- A.md\n', 'P/A.md': '', 'P/B.md': '', 'P/C.md': '', 'P/Out.md': '---\ntype: outline\n---\n', 'P/M/Draft.md': '---\ntype: manuscript\n---\n' });
  assert.deepEqual((await pf.folderOrder(v.get('P'))).map((e) => e.name), ['B.md', 'A.md', 'M', 'C.md', 'Out.md']);
  assert.deepEqual(pf.findOutlines(v.get('P')).map((f) => f.name), ['Out.md']);
  assert.deepEqual(pf.findManuscripts(v.get('P')).map((f) => f.name), ['Draft.md']);
  await pf.writeOrderFile('P', ['C.md', 'B.md']);
  assert.deepEqual(orderOf(v, 'P/_order.md'), ['C.md', 'B.md']);
  assert.equal(pf.countWords('---\ntitle: x\n---\none two three'), 3);
});
