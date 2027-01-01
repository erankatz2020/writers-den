'use strict';
// The Writing Projects screen and a project's Home, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { HomeUI } = require('../src/ui/home');
const { fakeHost } = require('./fake-host');
const { makeNotes } = require('../src/ui/make-notes');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const FILES = {
  'Alpha/_project.md': '---\ntype: project\n---\n',
  'Alpha/Chapters/One.md': '---\nchapter: 1\n---\nFirst paragraph.\n\nSecond paragraph.\n\nThird, the last lines.',
  'Alpha/Chapters/Two.md': 'Only a few words here.',
  'Alpha/Notes.md': '---\ntype: wiki\n---\nA note',
  'Beta/_project.md': '---\ntype: project\n---\n',
  'Beta/Solo.md': 'x',
};
async function open(projectPath, over, files = FILES) {
  const host = fakeHost(Object.assign({
    allProjects: () => [{ name: 'Alpha', path: 'Alpha' }, { name: 'Beta', path: 'Beta' }],
    outline: { chaptersFolder: (f) => (f && f.path === 'Alpha' ? host.files.get('Alpha/Chapters') : null), chapterHome: (f) => (f && f.path === 'Alpha' ? host.files.get('Alpha/Chapters') : f), newChapterFolder: async (f) => f },
  }, over));
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const tab = { opened: [], pickedUp: [], titles: 0, retitle() { this.titles++; }, async openFile(f, ch) { this.opened.push([f.path, ch]); }, async pickUp(f, ch) { this.pickedUp.push([f.path, ch]); } };
  const ui = new HomeUI(host, el, tab);
  ui.projectPath = projectPath || null;
  await ui.draw();
  return { host, el, ui, tab };
}
const button = (el, text) => el.all().find((e) => e.tag === 'button' && (e.text === text || (e.attr && e.attr['aria-label'] === text) || e.textAll().trim() === text));

test('the projects list shows each project with its chapters, and a Continue writing paper for the newest chapter', async () => {
  const { el } = await open(null);
  assert.match(el.textAll(), /Writing Projects/);
  assert.deepEqual(el.byClass('wr-hp-name').map((e) => e.text).sort(), ['Alpha', 'Beta']);
  assert.match(el.textAll(), /Continue writing · /);
  assert.ok(el.byClass('wr-dk-p').length >= 1, 'the last lines are shown');
  assert.match(el.textAll(), /2 chapters/);
});

test('clicking a project opens it in this tab (the title is refreshed), and the back button returns', async () => {
  const { el, ui, tab } = await open(null);
  el.byClass('wr-hp-row').find((r) => r.byClass('wr-hp-name')[0].text === 'Alpha').click();
  await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
  assert.equal(ui.projectPath, 'Alpha');
  assert.ok(tab.titles > 0);
  assert.match(el.textAll(), /CONTENTS/);
  button(el, 'Back to Writing Projects').click();
  await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
  assert.equal(ui.projectPath, null);
});

test('with no projects it says so and offers New project', async () => {
  const { host, el } = await open(null, { allProjects: () => [] });
  assert.match(el.textAll(), /No projects yet/);
  button(el, 'New project').click();
  assert.ok(host.calls.includes('askNewProject'));
});

test('a project shows its contents in order, words, the last lines of a chapter, and tells the plugin which project it is', async () => {
  const { host, el } = await open('Alpha');
  assert.ok(host.calls.includes('home.setContext:Alpha/_project.md'));
  assert.deepEqual(el.byClass('wr-np-chname').map((e) => e.text), ['One', 'Two']);
  assert.match(el.byClass('wr-np-words').map((e) => e.text).join(' '), /\b5\b/);
  assert.match(el.textAll(), /Only a few words here/, 'the newest chapter is the one shown');
  assert.match(el.textAll(), /Materials/, 'the Materials tab is there');
  assert.match(el.textAll(), /words so far/);
});

test('Pick up here and a double click open the chapter in this tab; the rail opens the other screens', async () => {
  const { host, el, tab } = await open('Alpha');
  button(el, 'Pick up here').click(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(tab.pickedUp[0], ['Alpha/Chapters/Two.md', true], 'the newest chapter is the one shown');
  const row = el.byClass('wr-np-ch')[0];
  for (const fn of row.listeners.dblclick || []) fn({});
  assert.deepEqual(tab.opened[0], ['Alpha/Chapters/One.md', true]);
  for (const [label, call] of [['Outline', 'home.openOutline'], ['Wiki', 'home.openWiki:Alpha:'], ['Timeline', 'timeline.open:Alpha:']]) {
    const b = el.byClass('wr-dk-rbtn').find((x) => x.textAll().includes(label));
    assert.ok(b, label);
    b.click();
    assert.ok(host.calls.includes(call), call);
  }
});

test('a chapter row right-click offers Open and Delete; the trash button asks to delete the project', async () => {
  const { host, el } = await open('Alpha');
  const row = el.byClass('wr-np-ch')[0];
  for (const fn of row.listeners.contextmenu || []) fn({ preventDefault() {} });
  assert.deepEqual(host.state.menu.filter((i) => !i.separator).map((i) => i.title), ['Open', 'Delete…']);
  host.state.menu[2].onClick();
  assert.ok(host.calls.includes('nt.askDelete:Alpha/Chapters/One.md'));
  button(el, 'Delete this project (moves the whole folder to the trash)').click();
  assert.ok(host.calls.includes('home.askDeleteProject:Alpha'));
});

test('a project with no chapters invites the first one; a missing project goes back to the list', async () => {
  const empty = await open('Beta', {}, { 'Beta/_project.md': '---\ntype: project\n---\n' });
  assert.match(empty.el.textAll(), /Nothing written here yet/);
  assert.ok(button(empty.el, 'Start the first chapter'));
  const gone = await open('Nope');
  assert.equal(gone.ui.projectPath, null);
  assert.match(gone.el.textAll(), /Your books/);
});

const BOOK = {
  'Alpha/_project.md': '---\ntype: project\n---\n',
  'Alpha/Outline.md': '---\ntype: outline\n---\n\n# Act\n\n## [[Two]]\n\n## [[Elsewhere/Far]]\n',
  'Alpha/Chapters/One.md': 'one one',
  'Alpha/Chapters/Two.md': 'two',
  'Alpha/Elsewhere/Far.md': 'far away',
  'Alpha/Draft.md': '---\ntype: manuscript\n---\n\n- [[One]]\n- [[Two]]\n',
  'Alpha/Cards.md': '---\ntype: cards\n---\n\n## Scenes\n\n### A\nx\n\n### B\ny\n',
  'Alpha/Map.canvas': '{"nodes":[{"id":"1"},{"id":"2"},{"id":"3"}],"edges":[]}',
  'Alpha/Brief.md': '---\ntype: brief\n---\nhi',
  'Alpha/Wiki/Anna.md': '---\ntype: wiki\n---\nAnna',
};
const wait = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const overs = () => ({ outline: { find: (folder) => folder.children.filter((c) => !c.children && c.name === 'Outline.md'), chaptersFolder: () => null, chapterHome: (f) => f, newChapterFolder: async (f) => f } });

test('the contents follow the outline, and chapters the outline does not list come after, marked', async () => {
  const { el } = await open('Alpha', overs(), BOOK);
  assert.deepEqual(el.byClass('wr-np-chname').map((e) => e.text), ['Two', 'Far', 'One']);
  assert.deepEqual(el.byClass('wr-np-off').map((e) => e.text), ['not in the outline']);
});

test('the book has three tabs along the top; Materials carries the count of what is in it', async () => {
  const { el } = await open('Alpha', overs(), BOOK);
  assert.deepEqual(el.byClass('wr-bk-tab').map((b) => b.textAll().trim()), ['Contents', 'Materials 4', 'Progress']);
  assert.equal(el.byClass('wr-bk-tab')[0].cls.includes('is-on'), true);
});

test('Materials lists the manuscripts, cards, canvases and other files, and a click opens each its own way', async () => {
  const { host, el, tab } = await open('Alpha', overs(), BOOK);
  const tabOpened = () => tab.opened.length;
  el.byClass('wr-bk-tab')[1].click(); await wait();
  assert.match(el.textAll(), /MATERIALS/);
  assert.deepEqual(el.byClass('wr-mt-head').map((h) => h.byClass('wr-mt-count')[0].text), ['1', '1', '1', '0', '1']);
  const items = el.byClass('wr-mt-item');
  assert.deepEqual(items.map((i) => i.byClass('wr-mt-name')[0].text), ['Draft', 'Cards', 'Map', 'Brief']);
  assert.match(items[1].byClass('wr-mt-sub')[0].text, /1 section · 2 cards/);
  assert.match(items[2].byClass('wr-mt-sub')[0].text, /3 items/);
  assert.match(items[0].byClass('wr-mt-badge')[0].text, /follows the outline/);
  items[0].click(); items[1].click(); items[2].click(); items[3].click(); await wait();
  assert.ok(host.calls.includes('openFile:Alpha/Map.canvas'), 'a canvas opens in a new tab');
  assert.ok(host.calls.includes('openFile:Alpha/Brief.md'), 'so does any other file');
  assert.equal(tabOpened(), 0, 'nothing opens in this tab');
  assert.ok(host.calls.includes('openManuscript:Alpha/Draft.md'));
  assert.ok(host.calls.includes('openCardstack:Alpha/Cards.md'));
});

test('Materials: + New asks for the right kind, and an empty group says so', async () => {
  const { el } = await open('Alpha', overs(), { 'Alpha/_project.md': BOOK['Alpha/_project.md'], 'Alpha/Chapters/One.md': 'one' });
  el.byClass('wr-bk-tab')[1].click(); await wait();
  assert.equal(el.byClass('wr-mt-none').length, 4, 'manuscripts, cards, canvases and documents are empty');
  assert.equal(el.byClass('wr-mt-add').length, 4);
  assert.equal(el.byClass('wr-bk-count').length, 0, 'no count when there is nothing');
});

test('Progress shows today, the streak and a chart from the writing log; the footer line leads there', async () => {
  const log = '---\ntype: writing-log\n---\n\n| Date | Words | Minutes | Added | Deleted |\n|---|---|---|---|---|\n| 2026-03-15 | 300 | 40 | 320 | 20 |\n| 2026-03-14 | 100 | 20 | 100 | 0 |\n| 2026-03-13 | 50 | 10 | 50 | 0 |\n';
  const files = Object.assign({}, BOOK, { 'Alpha/_writing-log.md': log });
  const { el } = await open('Alpha', overs(), files);
  assert.match(el.textAll(), /Today 320 words/);
  assert.match(el.textAll(), /3-day streak/);
  button(el, 'Progress ›').click(); await wait();
  assert.match(el.textAll(), /Your writing log/);
  assert.deepEqual(el.byClass('wr-pg-stat').map((s) => s.all().find((e) => e.tag === 'b').text), ['320', '3 days', '40 min']);
  assert.equal(el.byClass('wr-pg-bar').length, 14);
  assert.equal(el.byClass('wr-pg-bar').filter((b) => b.cls.includes('is-today')).length, 1);
});

test('an academic project says sections, not chapters', async () => {
  const files = { 'Alpha/_project.md': '---\ntype: project\nkind: academic\n---\n', 'Alpha/Chapters/Intro.md': 'words' };
  const { el } = await open('Alpha', overs(), files);
  assert.match(el.textAll(), /SECTIONS/);
  assert.match(el.textAll(), /\+ New section/);
  assert.deepEqual(el.byClass('wr-bk-tab').map((b) => b.textAll().trim()), ['Sections', 'Materials', 'Progress']);
});

test('clicking a chapter in the contents while Materials or Progress is open turns back to Contents, showing that chapter', async () => {
  const { el } = await open('Alpha', overs(), BOOK);
  el.byClass('wr-bk-tab')[1].click(); await wait();
  assert.match(el.textAll(), /MATERIALS/);
  el.byClass('wr-np-ch')[2].click(); await wait();
  assert.equal(el.byClass('wr-bk-tab')[0].cls.includes('is-on'), true);
  assert.match(el.textAll(), /CHAPTER 3/);
  assert.match(el.textAll(), /one one/);
});

test('Materials lists PDF, Word and RTF files as documents; a right-click makes an editable note beside the file', async () => {
  const { host, el, ui, tab } = await open('Alpha', {}, Object.assign({ 'Alpha/Research/Map of the bank.pdf': 'x', 'Alpha/_export/Book.pdf': 'x' }, FILES));
  ui.bookTab = 'materials';
  await ui.draw();
  const row = el.byClass('wr-mt-item').find((r) => r.attr['aria-label'] === 'Map of the bank');
  assert.match(row.textAll(), /PDF/);
  assert.ok(!el.byClass('wr-mt-item').some((r) => r.attr['aria-label'] === 'Book'), 'exports are not listed');
  const pdf = host.files.get('Alpha/Research/Map of the bank.pdf');
  host.files.readBinary = async () => new ArrayBuffer(4);
  const made = await makeNotes(host, [pdf]);
  assert.deepEqual(made.map((f) => f.path), ['Alpha/Research/Map of the bank.md']);
  assert.equal(await host.files.read(made[0]), 'pdf text');
  assert.deepEqual(tab.opened, [], 'the caller opens it');
});
test('Materials: documents added from the computer go into the Documents folder', async () => {
  const { host, ui } = await open('Alpha');
  await ui.keepDocuments('Alpha', [{ name: 'Letter.docx' }]);
  assert.ok(host.files.get('Alpha/Documents').children);
  assert.ok(host.calls.includes('addDropped:Letter.docx:Alpha/Documents'));
});
test('Make an editable note says why a file gave no text', async () => {
  const said = [], locked = Object.assign(new Error('No password given'), { name: 'PasswordException' });
  const errors = { 'a.pdf': new Error('no text layer (a scanned PDF)'), 'b.pdf': locked, 'c.pdf': new Error('bad') };
  const host = { ui: { notice: (t) => said.push(t) }, files: { get: () => null, readBinary: async (f) => f.name, pdfToMarkdown: async (name) => { throw errors[name]; } } };
  const log = console.error; console.error = () => {};
  try { assert.deepEqual(await makeNotes(host, Object.keys(errors).map((name) => ({ name, basename: name[0], extension: 'pdf' }))), []); } finally { console.error = log; }
  assert.match(said[0], /^No note made\. a\.pdf has no text to take.* b\.pdf is locked with a password\. Could not read c\.pdf\.$/);
});
