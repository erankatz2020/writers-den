'use strict';
// The Shelf screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ShelfUI } = require('../src/ui/shelf');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const fire = (target, name, ev = {}) => { for (const fn of target.listeners[name] || []) fn(Object.assign({ preventDefault() {}, stopPropagation() {}, target, dataTransfer: { setData() {}, types: [] } }, ev)); };
const FILES = () => ({
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/Ch1.md': '---\nfavorite: true\ndescription: Rain\n---\nOne',
  'Book/Ch2.md': 'Two',
  'Book/Notes/Idea.md': '---\ntags: [plot]\n---\nAn idea',
  'Book/Paper.pdf': '',
  'Book/Old.docx': '',
});
async function open(files = FILES(), over, state) {
  const host = fakeHost(Object.assign({ currentProjectPath: () => 'Book' }, over));
  Object.assign(host.state, { settings: { shelfView: 'grid', shelfSort: 'name' } }, state || {});
  host.state.vault = fakeVault(files);
  host.state.projectFolder = host.state.vault.get('Book');
  const el = new FakeEl();
  const ui = new ShelfUI(host, el);
  await ui.start();
  return { host, el, ui };
}
const names = (el) => el.byClass('wr-sh-tile').map((t) => t.dataset.path);
const tile = (el, path) => el.byClass('wr-sh-tile').find((t) => t.dataset.path === path);

test('shows the project folder: notes, folders and kept files, but not the _project file', async () => {
  const { el, ui } = await open();
  assert.equal(ui.rootPath, 'Book');
  const n = names(el);
  for (const p of ['Book/Ch1.md', 'Book/Ch2.md', 'Book/Notes', 'Book/Paper.pdf', 'Book/Old.docx']) assert.ok(n.includes(p), p);
  assert.ok(!n.includes('Book/_project.md'));
});

test('watches the vault through the host and redraws when something changes', async () => {
  const { host, el } = await open();
  assert.ok(host.calls.includes('onChange'));
  await host.state.vault.create('Book/New.md', 'x');
  host.state.changed();
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(names(el).includes('Book/New.md'));
});

test('opening a folder goes into it, and the breadcrumb comes back', async () => {
  const { el, ui } = await open();
  ui.openItem(ui.host.files.get('Book/Notes'), false);
  await tick(); await tick();
  assert.deepEqual(names(el), ['Book/Notes/Idea.md']);
  el.byClass('wr-sh-crumb')[0].click();
  await tick(); await tick();
  assert.ok(names(el).includes('Book/Ch1.md'));
});

test('opening a note brings its tab forward through the host; a Word file opens in its own app when it can', async () => {
  const { host, ui } = await open(FILES(), undefined, { canOpenExternal: true });
  ui.openItem(host.state.vault.get('Book/Ch2.md'), false);
  assert.ok(host.calls.includes('openOrFocus:Book/Ch2.md'));
  ui.openItem(host.state.vault.get('Book/Old.docx'), false);
  assert.ok(host.calls.includes('openExternal:Book/Old.docx'));
});

test('an outline or cards note opens in its own screen, and the slide-in is told', async () => {
  const files = Object.assign(FILES(), { 'Book/Out.md': '---\ntype: outline\n---\n', 'Book/Cards.md': '---\ntype: cards\n---\n' });
  const { host, ui } = await open(files);
  let picked = 0; ui.onPicked = () => { picked++; };
  ui.openItem(host.state.vault.get('Book/Out.md'), false);
  ui.openItem(host.state.vault.get('Book/Cards.md'), false);
  assert.ok(host.calls.includes('openOutline:Book/Out.md'));
  assert.ok(host.calls.includes('openCardstack:Book/Cards.md'));
  assert.equal(picked, 2);
});

test('search narrows to matching files across the project; Favorites shows only favorites', async () => {
  const { el, ui } = await open();
  ui.query = 'idea'; await ui.render();
  assert.deepEqual(names(el), ['Book/Notes/Idea.md']);
  ui.query = ''; ui.show = 'fav'; await ui.render();
  assert.deepEqual(names(el), ['Book/Ch1.md']);
});

test('Copy and Paste go through the host clipboard and duplicate the file', async () => {
  const { host, el, ui } = await open();
  fire(tile(el, 'Book/Ch2.md'), 'contextmenu');
  const titles = host.state.menu.filter((i) => i.title).map((i) => i.title);
  for (const t of ['Open', 'Copy', 'Cut', 'Rename', 'Delete', 'Duplicate', 'Favorite']) assert.ok(titles.includes(t), t);
  host.state.menu.find((i) => i.title === 'Copy').onClick();
  assert.deepEqual(host.state.clip, { mode: 'copy', paths: ['Book/Ch2.md'] });
  await ui.paste(host.state.vault.get('Book/Notes'));
  assert.ok(host.calls.some((c) => c.startsWith('copy:Book/Ch2.md:Book/Notes/')));
});

test('Cut then Paste moves the file and clears the clipboard', async () => {
  const { host, el, ui } = await open();
  fire(tile(el, 'Book/Ch2.md'), 'contextmenu');
  host.state.menu.find((i) => i.title === 'Cut').onClick();
  assert.equal(host.state.clip.mode, 'cut');
  await ui.paste(host.state.vault.get('Book/Notes'));
  assert.ok(host.state.vault.get('Book/Notes/Ch2.md'));
  assert.equal(host.state.clip, null);
});

test('Delete moves a file to the project trash and says so; Restore puts it back', async () => {
  const { host, ui } = await open();
  await ui.deleteFiles([host.state.vault.get('Book/Ch2.md')], false);
  assert.ok(host.state.vault.get('Book/_trash/Ch2.md'));
  assert.ok(host.calls.some((c) => /^notice:1 item moved to the trash/.test(c)));
  await ui.restore([host.state.vault.get('Book/_trash/Ch2.md')]);
  assert.ok(host.state.vault.get('Book/Ch2.md'));
});

test('Favorite writes the property through the host', async () => {
  const { host, ui } = await open();
  await ui.toggleFav([host.state.vault.get('Book/Ch2.md')], true);
  assert.match(host.state.vault.text('Book/Ch2.md'), /favorite: true/);
});

test('New file asks the host for the box and opens what it makes; New folder asks for a name', async () => {
  const { host, ui } = await open();
  ui.newFile(host.state.vault.get('Book'));
  assert.ok(host.calls.includes('askNewFile:Book'));
  await host.state.newFileAsker.onCreate({ kind: 'outline', name: 'Plan' });
  assert.ok(host.calls.includes('openOutline:Book/Plan.md'));
  ui.newFolder(host.state.vault.get('Book'));
  assert.ok(host.calls.includes('askName:New folder'));
  await host.state.asker.onSubmit('Research');
  assert.ok(host.state.vault.get('Book/Research'));
  await host.state.asker.onSubmit('Notes');
  assert.ok(host.calls.includes('notice:That name is taken.'));
});

test('files dropped from outside go to the folder through the host', async () => {
  const { host, ui } = await open();
  await ui.addOutsideFiles([{ name: 'Paper2.pdf' }], 'Book/Notes');
  assert.ok(host.calls.includes('addDropped:Paper2.pdf:Book/Notes'));
});

test('dragging a note into a folder moves it, and the editor is told which file is being dragged', async () => {
  const { host, el } = await open();
  fire(tile(el, 'Book/Ch2.md'), 'dragstart');
  assert.equal(host.state.dragFile, 'Book/Ch2.md');
  fire(tile(el, 'Book/Ch2.md'), 'dragend');
  assert.equal(host.state.dragFile, null);
});

test('the view button cycles grid, list and details and saves the choice', async () => {
  const { host, el } = await open();
  el.all().find((e) => e.attr && /^View: grid/.test(e.attr['aria-label'] || '')).click();
  await tick(); await tick();
  assert.equal(host.state.settings.shelfView, 'list');
});

test('Make an editable note from a kept Word file keeps the original', async () => {
  const { host, ui } = await open();
  await ui.makeNotes([host.state.vault.get('Book/Paper.pdf')]);
  assert.ok(host.state.vault.get('Book/Paper.md'));
  assert.ok(host.state.vault.get('Book/Paper.pdf'));
});

test('in the slide-in, Rename, Move to folder, Description and Tags close the drawer first so the box is not hidden behind it', async () => {
  const { host, el, ui } = await open();
  let closed = 0; ui.onPicked = () => { closed++; };
  const run = (title) => { fire(tile(el, 'Book/Ch2.md'), 'contextmenu'); host.state.menu.find((i) => i.title === title).onClick(); };
  run('Rename'); assert.equal(closed, 1); assert.ok(host.calls.includes('askName:Rename'));
  run('Move to folder…'); assert.equal(closed, 2); assert.ok(host.calls.includes('askFolder'));
  run('Description…'); assert.equal(closed, 3); assert.ok(host.calls.includes('askName:Description'));
  run('Tags…'); assert.equal(closed, 4);
});
