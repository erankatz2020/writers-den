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

const key = (ui, k, extra = {}) => { const ev = { key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: { tagName: 'DIV' }, preventDefault() { this.prevented = true; }, ...extra }; for (const fn of ui.contentEl.listeners.keydown) fn(ev); return ev; };

test('Left closes the folder the cursor is on and Right opens it again', async () => {
  const { el, ui } = await open();
  ui.start();
  ui.pick({}, 0);                                   // the Notes folder
  assert.ok(names(el).includes('Idea'));
  key(ui, 'ArrowRight');                             // already open: nothing happens
  assert.ok(names(el).includes('Idea'));
  const ev = key(ui, 'ArrowLeft');
  assert.equal(ev.prevented, true);
  assert.ok(!names(el).includes('Idea'));
  assert.ok(ui.sel.has('Book/Notes'), 'the row stays selected');
  key(ui, 'ArrowLeft');                              // already closed: nothing happens
  assert.ok(!names(el).includes('Idea'));
  key(ui, 'ArrowRight');
  assert.ok(names(el).includes('Idea'));
});

test('Left and Right do nothing on a note, with a modifier held, or while a filter is on', async () => {
  const { el, ui } = await open();
  ui.start();
  ui.pick({}, 2);                                    // Ch1, a note
  const ev = key(ui, 'ArrowLeft');
  assert.notEqual(ev.prevented, true);
  ui.pick({}, 0);
  key(ui, 'ArrowLeft', { metaKey: true });
  assert.ok(names(el).includes('Idea'));
  ui.q = 'Idea'; ui.renderRows();
  ui.pick({}, 0);
  key(ui, 'ArrowLeft');
  assert.ok(names(el).includes('Idea'));
});

const headFor = (el, label) => el.byClass('wr-og-h').find((h) => h.textAll() === label);
const drag = (from, to, clientX) => {
  const ev = () => ({ dataTransfer: { setData() {}, effectAllowed: '', dropEffect: '' }, clientX, preventDefault() {} });
  for (const fn of from.listeners.dragstart) fn(ev());
  for (const fn of to.listeners.dragover) fn(ev());
  for (const fn of to.listeners.drop) fn(ev());
};

test('dragging a column head onto another moves it before or after, and the order is saved', async () => {
  const { host, el, ui } = await open();
  assert.deepEqual(ui.cols, ['flag', 'words', 'target', 'read', 'synopsis']);
  assert.equal(headFor(el, 'Read time').draggable, true);
  assert.notEqual(headFor(el, 'Name').draggable, true, 'Name stays put');
  drag(headFor(el, 'Read time'), headFor(el, 'Flag'), -1);        // left half: before
  await tick(); await tick();
  assert.deepEqual(host.state.settings.orgCols, ['read', 'flag', 'words', 'target', 'synopsis']);
  assert.ok(host.calls.includes('saveSettings'));
  assert.deepEqual(ui.contentEl.byClass('wr-og-h').map((h) => h.textAll()), ['Name', 'Read time', 'Flag', 'Words', 'Target', 'Description']);
  drag(headFor(ui.contentEl, 'Read time'), headFor(ui.contentEl, 'Target'), 10);   // right half: after
  await tick(); await tick();
  assert.deepEqual(host.state.settings.orgCols, ['flag', 'words', 'target', 'read', 'synopsis']);
});

test('dropping a column on itself, or something that is not a column, changes nothing', async () => {
  const { host, el } = await open();
  drag(headFor(el, 'Words'), headFor(el, 'Words'), 10);
  await tick();
  assert.equal(host.state.settings.orgCols, undefined);
  const w = headFor(el, 'Words');
  for (const fn of w.listeners.drop) fn({ dataTransfer: {}, clientX: 0, preventDefault() {} });
  await tick();
  assert.equal(host.state.settings.orgCols, undefined);
});

test('a custom property column can be moved like any other', async () => {
  const { host } = await open();
  host.state.settings.orgCols = ['flag', 'fm:mood', 'words'];
  const ui2 = new OrganizerUI(host, new FakeEl());
  await ui2.draw();
  drag(headFor(ui2.contentEl, 'mood'), headFor(ui2.contentEl, 'Flag'), -1);
  await tick(); await tick();
  assert.deepEqual(host.state.settings.orgCols, ['fm:mood', 'flag', 'words']);
});

test('a long description keeps its whole text in the tooltip and is edited in a tall box', async () => {
  const text = 'A long description. '.repeat(40).trim();
  const { host, el } = await open(undefined, Object.assign({}, FILES, { 'Book/Ch1.md': '---\ndescription: ' + text + '\n---\nword' }));
  const cell = rowFor(el, 'Book/Ch1.md').byClass('wr-og-c-synopsis')[0];
  assert.equal(cell.attr.title, text);
  for (const fn of cell.listeners.dblclick) fn({ stopPropagation() {} });
  const box = cell.byClass('wr-og-edit')[0];
  assert.equal(box.tag, 'textarea');
  assert.equal(box.value, text);
  box.value = 'Shorter';
  for (const fn of box.listeners.keydown) fn({ key: 'Enter', stopPropagation() {}, preventDefault() {} });
  await settle();
  assert.equal(host.files.frontmatter(host.files.get('Book/Ch1.md')).description, 'Shorter');
});
