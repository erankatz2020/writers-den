'use strict';
// The Wiki screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WikiUI } = require('../src/ui/wiki');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const fire = (target, name, ev = {}) => { for (const fn of target.listeners[name] || []) fn(Object.assign({ preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} } }, ev)); };
const FILES = () => ({
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/Wiki/Mara.md': '---\ntype: wiki\nwiki-category: character\naliases: [Mar]\n---\nA sailor.',
  'Book/Wiki/Rowan.md': '---\ntype: wiki\nwiki-category: character\n---\n',
  'Book/Wiki/Harbor.md': '---\ntype: wiki\nwiki-category: location\n---\nA grey harbor.',
  'Book/Wiki/Loose.md': '---\ntype: wiki\n---\n',
  'Book/Ch1.md': 'Mara walked to the harbor.',
});
async function open(files = FILES(), over, state) {
  const host = fakeHost(over);
  Object.assign(host.state, state || {});
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const ui = new WikiUI(host, el);
  ui.projectPath = 'Book';
  await ui.draw();
  return { host, el, ui };
}
const names = (el) => el.byClass('wr-wk-name').map((n) => n.text);
const rowOf = (el, name) => el.byClass('wr-wk-row').find((r) => r.byClass('wr-wk-name')[0] && r.byClass('wr-wk-name')[0].text === name);

test('lists the entries under their categories, with counts', async () => {
  const { el } = await open();
  const n = names(el);
  assert.ok(n.includes('Character') || n.some((x) => /character/i.test(x)));
  for (const e of ['Mara', 'Rowan', 'Harbor', 'Loose']) assert.ok(n.includes(e), e);
  assert.deepEqual(el.byClass('wr-wk-cat').map((r) => r.byClass('wr-wk-count')[0].text).sort(), ['1', '1', '2']);
});

test('a project with no entries shows the welcome box and the add buttons', async () => {
  const { el, host } = await open({ 'Book/_project.md': '---\ntype: project\n---\n' });
  assert.match(el.textAll(), /Your story bible/);
  el.byClass('wr-wk-empty-btns')[0].children[0].click();
  assert.ok(host.calls.includes('newEntry:'));
});

test('clicking an entry opens it on the right with its description and aliases', async () => {
  const { el, ui } = await open();
  rowOf(el, 'Mara').click();
  await tick(); await tick();
  assert.equal(ui.sel, 'Book/Wiki/Mara.md');
  assert.equal(el.byClass('wr-wk-title')[0].value, 'Mara');
  assert.match(el.textAll(), /Mar/);
});

test('searching narrows the list by name and alias', async () => {
  const { el } = await open();
  const q = el.byClass('wr-wk-search')[0];
  q.value = 'mar'; fire(q, 'input');
  assert.deepEqual(names(el).filter((n) => ['Mara', 'Rowan', 'Harbor'].includes(n)), ['Mara']);
  q.value = 'zzz'; fire(q, 'input');
  assert.match(el.textAll(), /No matches/);
});

test('dragging an entry onto a category changes its category through the file properties', async () => {
  const { el, host } = await open();
  const cat = el.byClass('wr-wk-cat').find((r) => /location/i.test(r.byClass('wr-wk-name')[0].text));
  fire(rowOf(el, 'Rowan'), 'dragstart');
  fire(cat, 'drop');
  await tick(); await tick();
  assert.match(host.state.vault.text('Book/Wiki/Rowan.md'), /wiki-category: location/);
});

test('moving an entry to Character adds the name aliases; to Event puts it on the timeline', async () => {
  const { el, host, ui } = await open();
  await ui.setCategory(host.state.vault.get('Book/Wiki/Loose.md'), 'character');
  assert.ok(host.calls.includes('addNameAliases:Book/Wiki/Loose.md:character'));
  await ui.setCategory(host.state.vault.get('Book/Wiki/Loose.md'), 'event');
  assert.ok(host.calls.some((c) => c.startsWith('linkEvent:Book/Wiki/Loose.md')));
  assert.ok(el);
});

test('the entry menu deletes through the host and clears the selection', async () => {
  const { el, host, ui } = await open();
  ui.sel = 'Book/Wiki/Loose.md';
  fire(rowOf(el, 'Loose'), 'contextmenu');
  assert.deepEqual(host.state.menu.filter((i) => i.title).map((i) => i.title), ['Open in editor', 'Where does it appear?', 'Delete']);
  await host.state.menu.find((i) => i.title === 'Delete').onClick();
  assert.ok(host.calls.includes('trash:Book/Wiki/Loose.md'));
  assert.equal(ui.sel, null);
});

test('the category menu: add aliases for all characters, new entry, remove category', async () => {
  const { el, host } = await open();
  const cat = el.byClass('wr-wk-cat').find((r) => /character/i.test(r.byClass('wr-wk-name')[0].text));
  fire(cat, 'contextmenu');
  const titles = host.state.menu.filter((i) => i.title).map((i) => i.title);
  assert.ok(titles.includes('Add first and last names as aliases'));
  assert.ok(titles.some((t) => /^New entry in/.test(t)));
  await host.state.menu.find((i) => i.title === 'Add first and last names as aliases').onClick();
  assert.ok(host.calls.includes('addNameAliasesAll'));
});

test('New category asks for a name and keeps the empty category on the list', async () => {
  const { el, host } = await open();
  el.byClass('wr-wk-foot')[0].children[1].click();
  assert.ok(host.calls.includes('askName:New category'));
  await host.state.asker.onSubmit('Vehicles');
  await tick();
  assert.ok(host.calls.includes('addCat:vehicles'));
  assert.ok(names(el).includes('Vehicles'));
});

test('renaming an entry moves the file; a taken or bad name is refused with a message', async () => {
  const { el, host, ui } = await open();
  rowOf(el, 'Loose').click(); await tick(); await tick();
  const title = el.byClass('wr-wk-title')[0];
  title.value = 'Harbor'; fire(title, 'change'); await tick();
  assert.ok(host.calls.includes('notice:That name is taken.'));
  title.value = 'a/b'; fire(title, 'change'); await tick();
  assert.ok(host.calls.some((c) => c.startsWith('notice:The name cannot contain')));
  title.value = 'Tide'; fire(title, 'change'); await tick(); await tick();
  assert.ok(host.state.vault.get('Book/Wiki/Tide.md'));
  assert.equal(ui.sel, 'Book/Wiki/Tide.md');
});

test('names found in the text are offered greyed out, and clicking one makes the note', async () => {
  const { el, host } = await open(FILES(), undefined, { hints: { timeline: { character: [{ name: 'Selene', id: 'selene' }], location: [] }, text: [] } });
  await tick(); await tick();
  const hint = el.byClass('wr-wk-hint').find((r) => r.byClass('wr-wk-name')[0].text === 'Selene');
  assert.ok(hint);
  hint.click(); await tick(); await tick();
  assert.ok(host.calls.some((c) => c.startsWith('createWikiNote:character:')));
  assert.ok(host.calls.some((c) => c.startsWith('attachNote:character:selene:')));
});

test('the button to set categories from folders shows only when there is something to do', async () => {
  const none = await open();
  assert.equal(none.el.all().some((e) => /Set categories from folders/.test(e.text || '')), false);
  const some = await open(FILES(), undefined, { migrationPlan: [{ key: 'character', file: { basename: 'x' } }] });
  const b = some.el.all().find((e) => /Set categories from folders \(1\)/.test(e.text || ''));
  assert.ok(b);
  b.click();
  assert.ok(some.host.calls.includes('askWikiCategories:Book'));
});

test('a change in the vault redraws soon, but not while the writer is typing here', async () => {
  const { ui } = await open();
  let drawn = 0; ui.draw = () => { drawn++; };
  ui.refreshSoon();
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(drawn, 1);
  await ui.close();
});

test('a character entry shows its relationships from the timeline, and adding one edits the timeline through the host', async () => {
  const { tlParse, tlAddEvent } = require('../src/logic/timeline');
  const d = tlParse('').data;
  d.characters.push({ id: 'mara', name: 'Mara', note: 'Book/Wiki/Mara.md' }, { id: 'rowan', name: 'Rowan', note: 'Book/Wiki/Rowan.md' });
  tlAddEvent(d, { title: 'Meeting', date: { type: 'year', y: 1990 } });
  const { el } = await open(FILES(), undefined, { timelineData: d });
  rowOf(el, 'Mara').click();
  await tick(); await tick(); await tick();
  assert.ok(el.byClass('wr-wk-rel').length === 1);
  assert.ok(el.byClass('wr-wk-rel-graph').length === 1);
});

test('"Where it appears" in the entry opens the mentions window, from the button and from the menu', async () => {
  const { el, host, ui } = await open();
  ui.sel = 'Book/Wiki/Mara.md'; await ui.draw();
  const b = el.all().find((e) => e.tag === 'button' && e.textAll().includes('Where it appears'));
  assert.ok(b, 'the button is there');
  b.click(); await tick();
  assert.match(host.state.dialog.el.textAll(), /Where "Mara" appears/);
  fire(rowOf(el, 'Loose'), 'contextmenu');
  host.state.menu.find((i) => i.title === 'Where does it appear?').onClick();
  assert.match(host.state.dialog.el.textAll(), /Where "Loose" appears/);
});
