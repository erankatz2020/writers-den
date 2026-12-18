'use strict';
// The Writing Projects screen and a project's Home, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian.
const test = require('node:test');
const assert = require('node:assert/strict');
const { HomeUI } = require('../src/ui/home');
const { fakeHost } = require('./fake-host');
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
  const tab = { opened: [], pickedUp: [], titles: 0, retitle() { this.titles++; }, async openHere(f, ch) { this.opened.push([f.path, ch]); }, async pickUp(f, ch) { this.pickedUp.push([f.path, ch]); } };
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
  assert.match(el.textAll(), /Notes/, 'other files are listed under the book');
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
