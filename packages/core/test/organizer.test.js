'use strict';
// The Organizer screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { OrganizerUI } = require('../src/ui/organizer');
const { FLAGS, OG_COLS, OG_DEFAULT_COLS, ogLabel, ogWidth, fmtRead, emptyAgg } = require('../src/logic/organizer');
const { Menu } = require('../src/ui/menu');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const settle = () => new Promise((r) => setTimeout(r, 250));   // changing a property waits 150 ms for the file index
const FILES = {
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/Ch1.md': '---\nflag: draft\ntarget: 100\ndescription: The rain\n---\n' + 'word '.repeat(50),
  'Book/Ch2.md': '---\nflag: done\n---\n' + 'word '.repeat(20) + '\n\nSecond paragraph here.',
  'Book/Notes/Idea.md': 'one two three',
  'Book/cover.png': 'x',
  'Other/Stray.md': 'a b',
};
async function open(over, files = FILES) {
  const host = fakeHost(Object.assign({ currentProjectPath: () => 'Book', allProjects: () => [{ name: 'Book', path: 'Book' }] }, over));
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const ui = new OrganizerUI(host, el);
  await ui.draw();
  return { host, el, ui };
}
const rowFor = (el, path) => el.byClass('wr-og-row').find((r) => r.attr && r.attr['data-path'] === path);
const names = (el) => el.byClass('wr-og-nm').map((n) => n.text);

test('it lists the notes of the open project with totals, hiding files that start with _', async () => {
  const { el, ui } = await open();
  assert.deepEqual(names(el), ['Notes', 'Idea', 'Ch1', 'Ch2', 'cover.png']);
  assert.equal(ui.total.notes, 3);
  assert.equal(ui.total.others, 1);
  assert.match(el.textAll(), /\d+ words · 3 notes · 1 other files/);
});

test('a row shows its words, flag and how far it is to its target', async () => {
  const { el } = await open();
  const ch1 = rowFor(el, 'Book/Ch1.md');
  assert.match(ch1.byClass('wr-og-c-words')[0].textAll(), /^50$/);
  assert.match(ch1.byClass('wr-og-c-flag')[0].textAll(), /Draft/);
  assert.match(ch1.byClass('wr-og-c-target')[0].textAll(), /50%/);
  assert.match(ch1.byClass('wr-og-c-synopsis')[0].textAll(), /The rain/);
  assert.match(rowFor(el, 'Book/Ch2.md').byClass('wr-og-c-flag')[0].textAll(), /Done/);
});

test('without a project it shows the whole vault, and the project menu switches', async () => {
  const { el, ui } = await open({ currentProjectPath: () => null });
  assert.equal(ui.scope, '');
  assert.ok(names(el).includes('Stray'));
  const sel = el.all().find((e) => e.tag === 'select');
  sel.value = 'Book';
  for (const fn of sel.listeners.change) fn();
  await tick(); await tick();
  assert.equal(ui.scope, 'Book');
  assert.ok(!names(ui.contentEl).includes('Stray'));
});

test('the find box narrows the rows by name or description', async () => {
  const { el, ui } = await open();
  const q = el.all().find((e) => e.cls.includes('wr-og-q'));
  q.value = 'rain';
  for (const fn of q.listeners.input) fn();
  assert.deepEqual(names(ui.contentEl), ['Ch1']);
});

test('setting a flag changes the note in the vault and can be undone and redone', async () => {
  const { host, ui } = await open();
  const f = host.state.vault.get('Book/Ch2.md');
  await ui.setFlag([f], 'revise');
  assert.match(host.state.vault.text('Book/Ch2.md'), /flag: revise/);
  assert.equal(ui.undo.length, 1);
  await ui.doUndo();
  assert.match(host.state.vault.text('Book/Ch2.md'), /flag: done/);
  await ui.doRedo();
  assert.match(host.state.vault.text('Book/Ch2.md'), /flag: revise/);
});

test('the flag menu is built from the selection and shown through the host', async () => {
  const { host, el, ui } = await open();
  const cell = rowFor(el, 'Book/Ch1.md').byClass('wr-og-c-flag')[0];
  cell.click();
  assert.ok(host.calls.includes('menu'));
  const items = host.state.menu;
  assert.deepEqual(items.map((i) => i.title), ['No flag', 'Draft', 'Revise', 'Done']);
  assert.equal(items[1].checked, true);
  assert.equal(items[1].iconColor, FLAGS.draft.color);
  assert.equal(items[0].iconColor, undefined);
  items[3].onClick();
  await settle();
  assert.match(host.state.vault.text('Book/Ch1.md'), /flag: done/);
  assert.equal(ui.undo.length, 1);
});

test('Properties adds a column through the name box, and the setting is saved', async () => {
  const { host, el, ui } = await open();
  const props = el.all().find((e) => e.tag === 'button' && e.attr && e.attr['aria-label'] === 'Choose columns');
  props.click();
  const add = host.state.menu.find((i) => i.title && i.title.startsWith('Add a property column'));
  add.onClick();
  assert.equal(host.state.asker.title, 'Property name (a frontmatter key)');
  host.state.asker.onSubmit('mood');
  await tick(); await tick();
  assert.ok(host.state.settings.orgCols.includes('fm:mood'));
  assert.ok(host.calls.includes('saveSettings'));
  assert.equal(ogLabel('fm:mood'), 'mood');
  assert.ok(ui.cols.includes('fm:mood'));
});

test('double-clicking a note opens it, in a new tab with Cmd held', async () => {
  const { host, el } = await open();
  const row = rowFor(el, 'Book/Ch1.md');
  for (const fn of row.listeners.dblclick) fn({ metaKey: false, ctrlKey: false });
  await tick();
  for (const fn of row.listeners.dblclick) fn({ metaKey: true, ctrlKey: false });
  await tick();
  assert.deepEqual(host.calls.filter((c) => c.startsWith('openInEditor')), ['openInEditor:Book/Ch1.md:false', 'openInEditor:Book/Ch1.md:true']);
});

test('the Organizer helpers came across unchanged', () => {
  assert.deepEqual(OG_DEFAULT_COLS, ['flag', 'words', 'target', 'read', 'synopsis']);
  assert.equal(ogLabel('name'), 'Name');
  assert.equal(ogWidth('chars'), '80px');
  assert.equal(ogWidth('fm:x'), '150px');
  assert.equal(fmtRead(100), '<1 min');
  assert.equal(fmtRead(2300), '10 min');
  assert.equal(fmtRead(230 * 75), '1h 15m');
  assert.equal(emptyAgg().flags.done, 0);
  assert.ok(OG_COLS.synopsis);
});

test('the menu builder collects items for the host', () => {
  let shown;
  const m = new Menu({ ui: { menu: (e, items) => { shown = { e, items }; } } });
  m.addItem((i) => i.setTitle('A').setIcon('x').setChecked(true).onClick(() => {}));
  m.addSeparator();
  m.addItem((i) => i.setTitle('B').setIconColor('red', 'fill'));
  m.showAtMouseEvent('E');
  assert.equal(shown.e, 'E');
  assert.deepEqual(shown.items.map((i) => i.title || 'sep'), ['A', 'sep', 'B']);
  assert.equal(shown.items[0].checked, true);
  assert.equal(shown.items[2].iconFill, true);
});
