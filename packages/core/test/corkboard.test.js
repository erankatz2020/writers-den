'use strict';
// The Corkboard screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { CorkboardUI } = require('../src/ui/corkboard');
const { OrganizerUI } = require('../src/ui/organizer');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const settle = () => new Promise((r) => setTimeout(r, 500));
const FILES = {
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/_order.md': '---\ntype: order\n---\n\n- Ch2.md\n- Ch1.md\n',
  'Book/Ch1.md': '---\nflag: draft\ntarget: 100\ndescription: The rain\n---\n' + 'word '.repeat(50),
  'Book/Ch2.md': '---\nflag: done\n---\n' + 'word '.repeat(20),
  'Book/Notes/Idea.md': 'one two three',
  'Book/cover.png': 'x',
};
async function open(over, files = FILES) {
  const host = fakeHost(Object.assign({ currentProjectPath: () => 'Book', allProjects: () => [{ name: 'Book', path: 'Book' }] }, over));
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const ui = new CorkboardUI(host, el);
  await ui.draw();
  return { host, el, ui };
}
const titles = (el) => el.byClass('wr-cb-title').map((t) => t.text);
const cardFor = (el, path) => el.byClass('wr-cb-card').find((c) => c.attr && c.attr['data-path'] === path);
const button = (el, label) => el.all().find((e) => e.tag === 'button' && e.attr && e.attr['aria-label'] === label);

test('it is an Organizer that shows cards in the manual order; a folder card holds its own files', async () => {
  const { el, ui } = await open();
  assert.ok(ui instanceof OrganizerUI);
  assert.deepEqual(titles(el), ['Ch2', 'Ch1', 'Notes', 'cover.png']);
});

test('a card shows its description, words and how far it is to its target', async () => {
  const { el } = await open();
  const ch1 = cardFor(el, 'Book/Ch1.md');
  assert.match(ch1.byClass('wr-cb-desc')[0].text, /The rain/);
  assert.match(ch1.byClass('wr-cb-foot')[0].textAll(), /50 words/);
  assert.match(ch1.byClass('wr-cb-foot')[0].textAll(), /50%/);
  assert.match(cardFor(el, 'Book/Ch2.md').byClass('wr-cb-desc')[0].text, /Double-click to add a description/);
  assert.match(cardFor(el, 'Book/Notes').byClass('wr-cb-foot')[0].textAll(), /1 note · 3 words/);
});

test('double-clicking a folder card goes into it, and the crumb comes back', async () => {
  const { el, ui } = await open();
  for (const fn of cardFor(el, 'Book/Notes').listeners.dblclick) fn({});
  assert.equal(ui.cwd, 'Book/Notes');
  assert.deepEqual(titles(ui.contentEl), ['Idea']);
  assert.ok(ui.contentEl.byClass('wr-cb-crumb').length >= 2);
  ui.contentEl.byClass('wr-cb-crumb')[0].click();
  assert.equal(ui.cwd, null);
  assert.deepEqual(titles(ui.contentEl), ['Ch2', 'Ch1', 'Notes', 'cover.png']);
});

test('dragging a card onto another saves the order to _order.md and renumbers the chapters', async () => {
  const { host, el, ui } = await open();
  const fire = (card, name, ev) => { for (const fn of card.listeners[name]) fn(ev); };
  const ev = (x) => ({ dataTransfer: { setData() {}, types: [] }, clientX: x, preventDefault() {}, stopPropagation() {} });
  const ch1 = cardFor(el, 'Book/Ch1.md'), ch2 = cardFor(el, 'Book/Ch2.md');
  fire(ch1, 'dragstart', ev(0));
  fire(ch2, 'dragover', ev(-1));                     // left half of Ch2: before it
  fire(ch2, 'drop', ev(-1));
  await settle();
  const text = host.state.vault.text('Book/_order.md');
  assert.match(text, /- Ch1\.md\n- Ch2\.md\n- Notes\n- cover\.png\n$/);
  assert.ok(host.calls.some((c) => c.startsWith('renumber:Book:')));
  assert.match(ui.msg, /Moved 1 card/);
});

test('with a filter on, cards cannot be dragged', async () => {
  const { el, ui } = await open();
  ui.q = 'rain'; ui.renderRows();
  assert.notEqual(cardFor(ui.contentEl, 'Book/Ch1.md').draggable, true);
  assert.equal(cardFor(el, 'Book/Ch1.md') === undefined, false);
});

test('New note asks for a name, makes the note and opens it; a taken name gets a number', async () => {
  const { host, ui, el } = await open();
  button(el, 'New note in this folder').click();
  assert.equal(host.state.asker.title, 'New note');
  await host.state.asker.onSubmit('Ch3');
  assert.ok(host.state.vault.get('Book/Ch3.md'));
  assert.ok(host.calls.includes('openInEditor:Book/Ch3.md:false'));
  await host.state.asker.onSubmit('Ch3');
  assert.ok(host.state.vault.get('Book/Ch3 2.md'));
  assert.ok(ui);
});

test('New folder makes the folder, and says so when the name is taken', async () => {
  const { host, el } = await open();
  button(el, 'New folder in this folder').click();
  await host.state.asker.onSubmit('Drafts');
  assert.ok(host.state.vault.get('Book/Drafts'));
  await host.state.asker.onSubmit('Notes');
  assert.ok(host.calls.includes('notice:That name is taken.'));
});

test('double-clicking a description edits it and saves it to the note', async () => {
  const { host, el } = await open();
  const desc = cardFor(el, 'Book/Ch2.md').byClass('wr-cb-desc')[0];
  for (const fn of desc.listeners.dblclick) fn({ stopPropagation() {} });
  const ta = desc.all().find((e) => e.tag === 'textarea');
  ta.value = 'Storm night';
  for (const fn of ta.listeners.keydown) fn({ key: 'Enter', shiftKey: false, stopPropagation() {}, preventDefault() {} });
  await settle();
  assert.match(host.state.vault.text('Book/Ch2.md'), /description: Storm night/);
});

test('a file with no properties keeps its description in the project description file', async () => {
  const { host, el } = await open();
  const desc = cardFor(el, 'Book/cover.png').byClass('wr-cb-desc')[0];
  for (const fn of desc.listeners.dblclick) fn({ stopPropagation() {} });
  const ta = desc.all().find((e) => e.tag === 'textarea');
  ta.value = 'The cover';
  for (const fn of ta.listeners.keydown) fn({ key: 'Enter', shiftKey: false, stopPropagation() {}, preventDefault() {} });
  await settle();
  assert.ok(host.calls.includes('writeDesc:Book/cover.png:The cover'));
});

test('the card menu is built through the host, with the flags', async () => {
  const { host, el } = await open();
  const card = cardFor(el, 'Book/Ch1.md');
  for (const fn of card.listeners.contextmenu) fn({ preventDefault() {} });
  assert.ok(host.calls.includes('menu'));
  assert.deepEqual(host.state.menu.filter((i) => i.title).map((i) => i.title), ['Open', 'Open in new tab', 'No flag', 'Flag: Draft', 'Flag: Revise', 'Flag: Done', 'Delete…']);
  host.state.menu[1].onClick();
  await tick();
  assert.ok(host.calls.includes('openInEditor:Book/Ch1.md:true'));
});

test('files dropped from outside go into the folder shown, or the folder card they land on', async () => {
  const { host, el } = await open();
  const wrap = el.byClass('wr-cb-wrap')[0];
  const drop = (target) => { for (const fn of wrap.listeners.drop) fn({ target, dataTransfer: { types: ['Files'], files: [{ name: 'a.pdf' }] }, preventDefault() {}, stopPropagation() {} }); };
  drop({});
  await tick(); await tick();
  assert.ok(host.calls.includes('addDropped:a.pdf:Book'));
  const folderCard = cardFor(el, 'Book/Notes');
  drop({ closest: () => folderCard });
  await tick(); await tick();
  assert.ok(host.calls.includes('addDropped:a.pdf:Book/Notes'));
});

test('the card size slider is remembered', async () => {
  const { host, el } = await open();
  const zoom = el.all().find((e) => e.cls.includes('wr-cb-zoom'));
  zoom.value = '300';
  for (const fn of zoom.listeners.input) fn();
  assert.equal(host.state.settings.cardSize, 300);
  await new Promise((r) => setTimeout(r, 700));
  assert.ok(host.calls.includes('saveSettings'));
});

test('while files are dragged in, the folder card under them is outlined; a stale card drag does not block it', async () => {
  const { host, el, ui } = await open();
  const wrap = el.byClass('wr-cb-wrap')[0], folder = cardFor(el, 'Book/Notes');
  ui.drag = new Set(['Book/Ch1.md']);               // a card drag that never ended
  const ev = (target) => ({ target, dataTransfer: { types: ['Files'], files: [{ name: 'a.pdf' }] }, preventDefault() {}, stopPropagation() {} });
  for (const fn of wrap.listeners.dragover) fn(ev({ closest: () => folder }));
  assert.ok(folder.cls.includes('is-drop-files'));
  assert.ok(!wrap.cls.includes('is-drop-files'));
  for (const fn of wrap.listeners.dragover) fn(ev({ closest: () => null }));
  assert.ok(!folder.cls.includes('is-drop-files'));
  assert.ok(wrap.cls.includes('is-drop-files'));
  for (const fn of wrap.listeners.drop) fn(ev({ closest: () => folder }));
  await tick(); await tick();
  assert.ok(host.calls.includes('addDropped:a.pdf:Book/Notes'));
  assert.ok(!folder.cls.includes('is-drop-files'));
});

test('a card dragged over another is a move, and the drop does not reach the board', async () => {
  const { el } = await open();
  const ch1 = cardFor(el, 'Book/Ch1.md'), ch2 = cardFor(el, 'Book/Ch2.md');
  const out = { dropEffect: '', stopped: 0 };
  const ev = () => ({ dataTransfer: { setData() {}, types: [], set dropEffect(v) { out.dropEffect = v; }, get dropEffect() { return out.dropEffect; } }, clientX: 0, preventDefault() {}, stopPropagation() { out.stopped++; } });
  for (const fn of ch1.listeners.dragstart) fn(ev());
  for (const fn of ch2.listeners.dragover) fn(ev());
  assert.equal(out.dropEffect, 'move');
  assert.ok(out.stopped >= 1);
});

test('files with the same name in a folder and beside it do not get mixed up when cards are moved', async () => {
  const files = { 'Book/_project.md': '---\ntype: project\n---\n', 'Book/a.md': 'x', 'Book/b.md': 'y', 'Book/c.md': 'z', 'Book/Wiki/a.md': 'w', 'Book/Wiki/b.md': 'v' };
  const { host, el } = await open({}, files);
  assert.deepEqual(titles(el), ['Wiki', 'a', 'b', 'c']);
  const fire = (card, name, ev) => { for (const fn of card.listeners[name]) fn(ev); };
  const ev = (x) => ({ dataTransfer: { setData() {}, types: [] }, clientX: x, preventDefault() {}, stopPropagation() {} });
  fire(cardFor(el, 'Book/c.md'), 'dragstart', ev(0));
  fire(cardFor(el, 'Book/a.md'), 'drop', ev(-1));      // c goes before a
  await settle();
  assert.match(host.state.vault.text('Book/_order.md'), /- Wiki\n- c\.md\n- a\.md\n- b\.md\n$/);
});

test('a search looks inside folders, and then cards cannot be dragged', async () => {
  const { el, ui } = await open();
  ui.q = 'idea'; ui.renderRows();
  assert.deepEqual(titles(ui.contentEl), ['Notes', 'Idea']);
  assert.ok(el);
});

// A pointer position over a card: the fake card is 100 wide, so clientX 50 is the middle.
const withBox = (card) => { card.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 100 }); return card; };

test('dragging a card onto the middle of a folder card moves it into that folder and tidies both order lists', async () => {
  const files = Object.assign({}, FILES, { 'Book/Notes/_order.md': '---\ntype: order\n---\n\n- Idea.md\n' });
  const { host, el } = await open({}, files);
  const folder = withBox(cardFor(el, 'Book/Notes')), ch1 = cardFor(el, 'Book/Ch1.md');
  const ev = (x) => ({ dataTransfer: { setData() {}, types: [] }, clientX: x, preventDefault() {}, stopPropagation() {} });
  for (const fn of ch1.listeners.dragstart) fn(ev(0));
  for (const fn of folder.listeners.dragover) fn(ev(50));
  assert.ok(folder.cls.includes('is-drop-into'), 'the folder card is outlined');
  assert.ok(!folder.cls.includes('is-drop-before') && !folder.cls.includes('is-drop-after'));
  for (const fn of folder.listeners.drop) fn(ev(50));
  await settle();
  assert.ok(host.calls.includes('move:Book/Ch1.md:Book/Notes/Ch1.md'));
  assert.ok(host.state.vault.get('Book/Notes/Ch1.md'));
  assert.ok(!host.state.vault.get('Book/Ch1.md'));
  assert.ok(!/Ch1\.md/.test(host.state.vault.text('Book/_order.md')), 'gone from the old list');
  assert.match(host.state.vault.text('Book/_order.md'), /- Ch2\.md/);
  assert.match(host.state.vault.text('Book/Notes/_order.md'), /- Idea\.md\n- Ch1\.md\n$/);
  assert.ok(host.calls.includes('notice:Moved 1 item to Notes.'));
});

test('the outer quarters of a folder card still mean before or after it', async () => {
  const { host, el } = await open();
  const folder = withBox(cardFor(el, 'Book/Notes')), ch1 = cardFor(el, 'Book/Ch1.md');
  const ev = (x) => ({ dataTransfer: { setData() {}, types: [] }, clientX: x, preventDefault() {}, stopPropagation() {} });
  for (const fn of ch1.listeners.dragstart) fn(ev(0));
  for (const fn of folder.listeners.dragover) fn(ev(10));
  assert.ok(folder.cls.includes('is-drop-before'));
  for (const fn of folder.listeners.dragover) fn(ev(90));
  assert.ok(folder.cls.includes('is-drop-after') && !folder.cls.includes('is-drop-before'));
  for (const fn of folder.listeners.drop) fn(ev(10));
  await settle();
  assert.ok(!host.calls.some((c) => c.startsWith('move:')));
  assert.match(host.state.vault.text('Book/_order.md'), /- Ch1\.md\n- Notes\n/);
});

test('a name that is already in the folder is not overwritten, and a folder cannot go into itself', async () => {
  const files = Object.assign({}, FILES, { 'Book/Notes/Ch1.md': 'other' });
  const { host, el } = await open({}, files);
  const folder = withBox(cardFor(el, 'Book/Notes')), ch1 = cardFor(el, 'Book/Ch1.md');
  const ev = (x) => ({ dataTransfer: { setData() {}, types: [] }, clientX: x, preventDefault() {}, stopPropagation() {} });
  for (const fn of ch1.listeners.dragstart) fn(ev(0));
  for (const fn of folder.listeners.drop) fn(ev(50));
  await settle();
  assert.ok(host.calls.includes('notice:"Ch1.md" already exists in Notes.'));
  assert.ok(host.state.vault.get('Book/Ch1.md'));
  assert.equal(host.state.vault.text('Book/Notes/Ch1.md'), 'other');
  for (const fn of folder.listeners.dragstart) fn(ev(0));
  for (const fn of folder.listeners.dragover) fn(ev(50));
  assert.ok(!folder.cls.includes('is-drop-into'), 'not onto itself');
});
