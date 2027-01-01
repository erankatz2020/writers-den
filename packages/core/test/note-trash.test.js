'use strict';
// Deleting notes from the lists: the question (naming what links to them), the move to the project's _trash with its index,
// the Undo, and the second button of the Outline. A fake host and vault: no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { chapterFile } = require('../src/logic/trash');
const { createNoteTrash } = require('../src/ui/note-trash');
const { createProjectFiles } = require('../src/ui/project');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');

const btn = (el, text) => el.all().find((e) => e.tag === 'button' && e.text === text);
const tick = () => new Promise((r) => setImmediate(r));
function setup() {
  const h = fakeHost();
  h.state.vault = fakeVault({
    'P/_project.md': '---\ntype: project\n---\n',
    'P/Outline.md': '---\ntype: outline\n---\n\n## [[One]]\n\n## [[Two]]\n',
    'P/Chapters/One.md': 'one', 'P/Chapters/Two.md': 'two', 'P/Chapters/Three.md': 'three',
    'Loose.md': 'not in a project',
  });
  h.state.settings = { outlineOwnsOrder: true };
  h.project.folderOf = (f) => (f.path.startsWith('P/') ? h.state.vault.get('P') : null);
  h.timeline.noteIds = () => new Map([['ev', 'P/Chapters/Two.md']]);
  h.pf = createProjectFiles(h);
  h.nt = createNoteTrash(h);
  return { h, v: h.state.vault, nt: h.nt };
}

test('the question names the note and what links to it; Cancel deletes nothing', async () => {
  const { h, v, nt } = setup();
  nt.askDelete([v.get('P/Chapters/One.md')]);
  assert.equal(h.state.dialogTitle, 'Delete this note?');
  assert.match(h.state.dialog.el.textAll(), /“One”/);
  assert.match(h.state.dialog.el.textAll(), /linked from the outline/);
  btn(h.state.dialog.el, 'Cancel').click(); await tick();
  assert.ok(v.get('P/Chapters/One.md'));
  nt.askDelete([v.get('P/Chapters/Two.md')]);
  assert.match(h.state.dialog.el.textAll(), /linked from the outline, the timeline/);
  btn(h.state.dialog.el, 'Cancel').click();
  nt.askDelete([v.get('P/Chapters/Three.md')]);
  assert.doesNotMatch(h.state.dialog.el.textAll(), /linked from/);
});

test('Delete moves the note to the project’s _trash, lists where it came from, and Undo puts it back', async () => {
  const { h, v, nt } = setup();
  nt.askDelete([v.get('P/Chapters/Three.md')]);
  btn(h.state.dialog.el, 'Delete note').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(v.get('P/Chapters/Three.md'), null);
  assert.ok(v.get('P/_trash/Three.md'));
  assert.match(v.text('P/_trash/_trash.md'), /- Three\.md ← P\/Chapters\/Three\.md/);
  assert.equal(h.state.lastNotice.ms, 60000);
  const frag = h.state.lastNotice.text;
  assert.ok(frag, 'an Undo notice');
  const undo = frag.all().find((e) => e.tag === 'button' && e.text === 'Undo');
  undo.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(v.get('P/Chapters/Three.md'));
  assert.equal(v.get('P/_trash/Three.md'), null);
  assert.doesNotMatch(v.text('P/_trash/_trash.md'), /Three/);
});

test('a name taken in the trash gets a number, so two deleted notes do not overwrite each other', async () => {
  const { v, nt } = setup();
  const p = v.get('P');
  await nt.toTrash(p, [v.get('P/Chapters/One.md')]);
  await v.create('P/Chapters/One.md', 'again');
  const moved = await nt.toTrash(p, [v.get('P/Chapters/One.md')]);
  assert.equal(moved[0][0], 'P/_trash/One 2.md');
  assert.equal(v.text('P/_trash/One.md'), 'one');
});

test('the Outline’s second button also runs its extra step; the plain one does not', async () => {
  const { h, v, nt } = setup(); const got = [];
  nt.askDelete([v.get('P/Chapters/One.md')], { extra: { label: 'Delete note and remove from outline' }, after: (_d, extra) => got.push(extra) });
  btn(h.state.dialog.el, 'Delete note and remove from outline').click();
  await new Promise((r) => setTimeout(r, 20));
  nt.askDelete([v.get('P/Chapters/Two.md')], { extra: { label: 'Delete note and remove from outline' }, after: (_d, extra) => got.push(extra) });
  btn(h.state.dialog.el, 'Delete note').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(got, [true, false]);
});

test('several notes in one question; a note outside any project goes to Obsidian’s trash', async () => {
  const { h, v, nt } = setup();
  nt.askDelete([v.get('P/Chapters/One.md'), v.get('P/Chapters/Three.md')]);
  assert.equal(h.state.dialogTitle, 'Delete 2 notes?');
  btn(h.state.dialog.el, 'Cancel').click();
  nt.askDelete([v.get('Loose.md')]);
  assert.match(h.state.dialog.el.textAll(), /Obsidian’s trash/);
  btn(h.state.dialog.el, 'Delete note').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(v.get('Loose.md'), null);
  assert.ok(h.calls.includes('trash:Loose.md'));
});

test('a deleted chapter leaves the book: its outline link no longer finds the copy in the trash', async () => {
  const { h, v, nt } = setup();
  const find = (name) => chapterFile(h.files, name, 'P/Outline.md');
  assert.equal(find('Two').path, 'P/Chapters/Two.md');
  const moved = await nt.toTrash(v.get('P'), [v.get('P/Chapters/Two.md')]);
  assert.equal(find('Two'), null);
  assert.equal(find('One').path, 'P/Chapters/One.md');
  // A new chapter with that name takes its place; the outline of a deleted note is no outline.
  const again = await h.files.create('P/Chapters/Two.md', 'new');
  assert.equal(find('Two'), again);
  await h.files.trash(again);
  await nt.putBack(v.get('P'), moved);
  assert.equal(find('Two').path, 'P/Chapters/Two.md');
  await nt.toTrash(v.get('P'), [v.get('P/Outline.md')]);
  assert.deepEqual(h.pf.findOutlines(v.get('P')), []);
});
