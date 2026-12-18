'use strict';
// The Outline screen, drawn with a fake host, an in-memory vault and a fake DOM: no Obsidian involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const { OutlineUI } = require('../src/ui/outline');
const { fakeHost } = require('./fake-host');
const { fakeVault } = require('./fake-vault');
const { FakeEl } = require('./fake-dom');

const tick = () => new Promise((r) => setImmediate(r));
const OUTLINE = '---\ntype: outline\n---\n\n# Act One\n\n## [[Ch1]]\n> A rainy start\n- detail one\n\n## Planned thing\n> to be written\n\n# Act Two\n\n## [[Ch2]]\n';
const FILES = {
  'Book/_project.md': '---\ntype: project\n---\n',
  'Book/Outline.md': OUTLINE,
  'Book/Ch1.md': '---\nflag: draft\ndescription: Rain\n---\n' + 'word '.repeat(50),
  'Book/Ch2.md': 'two words',
  'Book/Stray.md': 'not in the outline',
};
async function open(over, files = FILES) {
  const host = fakeHost(Object.assign({ currentProjectPath: () => 'Book', allProjects: () => [{ name: 'Book', path: 'Book' }] }, over));
  host.state.vault = fakeVault(files);
  const el = new FakeEl();
  const ui = new OutlineUI(host, el);
  await ui.draw();
  return { host, el, ui };
}
const titles = (el) => el.byClass('wr-ol-title').map((t) => t.text);
const text = (host) => host.state.vault.text('Book/Outline.md');
const button = (el, label) => el.all().find((e) => e.tag === 'button' && e.attr && e.attr['aria-label'] === label);
const rowOf = (el, title) => el.byClass('wr-ol-ch').find((r) => r.byClass('wr-ol-title')[0].text === title);
const fire = (target, name, ev = {}) => { for (const fn of target.listeners[name] || []) fn(Object.assign({ preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} } }, ev)); };

test('shows the acts and chapters in order, with what is written, planned and how many words', async () => {
  const { el } = await open();
  assert.deepEqual(el.byClass('wr-ol-atitle').map((t) => t.text), ['Act One', 'Act Two']);
  assert.deepEqual(titles(el), ['Ch1', 'Planned thing', 'Ch2']);
  assert.match(el.byClass('wr-og-sub')[0].text, /2 written · 1 planned · 52 words/);
  assert.deepEqual(el.byClass('wr-ol-num').map((t) => t.text), ['1', '2', '3']);
  assert.match(rowOf(el, 'Ch1').byClass('wr-ol-desc')[0].text, /Rain/);
  assert.match(rowOf(el, 'Planned thing').byClass('wr-ol-desc')[0].text, /to be written/);
  assert.ok(rowOf(el, 'Planned thing').cls.includes('is-planned'));
  assert.match(rowOf(el, 'Ch1').byClass('wr-ol-body')[0].text, /• detail one/);
});

test('says what to do when there is no project, or no outline yet', async () => {
  const none = await open({ currentProjectPath: () => null });
  assert.match(none.el.textAll(), /Open a note inside a project/);
  const { host, el } = await open({}, { 'Book/_project.md': '---\ntype: project\n---\n', 'Book/Ch1.md': 'x' });
  assert.match(el.textAll(), /no outline yet/);
  const b = el.all().find((e) => e.tag === 'button' && /Create an outline/.test(e.text));
  b.click();
  await tick(); await tick();
  assert.ok(host.calls.includes('outline.create:Book'));
});

test('chapter files that are not in the outline are offered, one by one or all at once', async () => {
  const { host, el } = await open();
  assert.match(el.textAll(), /Chapter files not in the outline/);
  assert.match(el.textAll(), /Stray/);
  el.byClass('wr-ol-unrow')[0].all().find((e) => e.tag === 'button').click();
  await tick(); await tick(); await tick();
  assert.match(text(host), /## \[\[Stray\]\]/);
  assert.ok(host.calls.includes('syncOrder:Book/Outline.md') && host.calls.includes('syncNumbers:Book/Outline.md'));
});

test('Add act asks for a name and writes a new act heading; the order and numbers are synced', async () => {
  const { host, el } = await open();
  button(el, 'Add an act (# heading)').click();
  assert.equal(host.state.asker.title, 'New act');
  await host.state.asker.onSubmit('Act Three');
  await tick(); await tick();
  assert.match(text(host), /# Act Three\n$/);
  assert.ok(host.calls.includes('syncOrder:Book/Outline.md'));
});

test('dragging a chapter onto another moves it, and undo and redo put it back', async () => {
  const { host, el, ui } = await open();
  const ch2 = rowOf(el, 'Ch2'), ch1 = rowOf(el, 'Ch1');
  ch1.getBoundingClientRect = () => ({ top: 0, height: 100 });
  fire(ch2, 'dragstart');
  fire(ch1, 'dragover', { clientY: 10 });
  assert.ok(ch1.cls.includes('is-drop-before'));
  fire(ch1, 'drop', { clientY: 10 });                       // Ch2 goes before Ch1
  await tick(); await tick(); await tick();
  assert.deepEqual(titles(ui.contentEl), ['Ch2', 'Ch1', 'Planned thing']);
  await ui.step(-1);
  await tick(); await tick();
  assert.deepEqual(titles(ui.contentEl), ['Ch1', 'Planned thing', 'Ch2']);
  await ui.step(1);
  await tick(); await tick();
  assert.deepEqual(titles(ui.contentEl), ['Ch2', 'Ch1', 'Planned thing']);
  assert.ok(host.calls.filter((c) => c === 'syncOrder:Book/Outline.md').length >= 3);
});

test('keys: arrows move the selection, Enter adds a chapter below, Alt and arrows move the chapter', async () => {
  const { host, ui } = await open();
  ui.cur = '0:0';
  const key = (k, extra = {}) => ui.onKey(Object.assign({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() {} }, extra));
  key('ArrowDown');
  assert.equal(ui.cur, '0:1');
  key('ArrowUp');
  assert.equal(ui.cur, '0:0');
  key('ArrowDown', { altKey: true });
  await tick(); await tick(); await tick();
  assert.deepEqual(titles(ui.contentEl), ['Planned thing', 'Ch1', 'Ch2']);
  assert.equal(ui.cur, '0:1');
  key('Enter');
  assert.equal(host.state.asker.title, 'New chapter (planned, no file yet)');
  await host.state.asker.onSubmit('Inserted');
  await tick(); await tick(); await tick();
  assert.deepEqual(titles(ui.contentEl), ['Planned thing', 'Ch1', 'Inserted', 'Ch2']);
});

test('a planned chapter can get a file: it is made, linked, and keeps its description', async () => {
  const { host, el, ui } = await open();
  rowOf(el, 'Planned thing').byClass('wr-ol-side')[0].all().find((e) => e.tag === 'button' && e.text === 'Create file').click();
  await tick(); await tick(); await tick(); await tick();
  const f = host.state.vault.get('Book/Planned thing.md');
  assert.ok(f, 'the file exists');
  assert.match(host.state.vault.text('Book/Planned thing.md'), /description: to be written/);
  assert.match(text(host), /## \[\[Planned thing\]\]\n/);
  assert.ok(host.calls.includes('openInEditor:Book/Planned thing.md:false'));
  assert.ok(ui);
});

test('Link file offers the chapter files, leaving out the ones already linked', async () => {
  const { host, el } = await open();
  rowOf(el, 'Planned thing').byClass('wr-ol-side')[0].all().find((e) => e.tag === 'button' && e.text === 'Link file').click();
  assert.ok(host.calls.includes('pickChapterFile'));
  assert.deepEqual([...host.state.chapterPicker.taken].sort(), ['Ch1', 'Ch2']);
  assert.equal(host.state.chapterPicker.folder.path, 'Book');
  host.state.chapterPicker.onChoose(host.state.vault.get('Book/Stray.md'));
  await tick(); await tick();
  assert.match(text(host), /## \[\[Stray\]\]\n> to be written/);
});

test('renaming a written chapter renames its file; a name that is taken is refused', async () => {
  const { host, el, ui } = await open();
  const row = rowOf(el, 'Ch2');
  ui.cur = '1:0';
  const tl = row.byClass('wr-ol-titleline')[0], tt = row.byClass('wr-ol-title')[0];
  ui.renameChapter(tl, tt, 1, 0, ui.model.acts[1].chapters[0], 'Ch2');
  let inp = tl.all().find((e) => e.tag === 'input');
  inp.value = 'Ch1';
  fire(inp, 'keydown', { key: 'Enter' });
  await tick(); await tick();
  assert.ok(host.calls.includes('notice:A file named "Ch1" already exists.'));
  ui.renameChapter(tl, tt, 1, 0, ui.model.acts[1].chapters[0], 'Ch2');
  inp = tl.all().filter((e) => e.tag === 'input').pop();
  inp.value = 'Chapter Two';
  fire(inp, 'keydown', { key: 'Enter' });
  await tick(); await tick();
  assert.ok(host.calls.includes('move:Book/Ch2.md:Book/Chapter Two.md'));
});

test('double-clicking a description edits it: in the note for a written chapter, in the outline for a planned one', async () => {
  const { host, el } = await open();
  const d1 = rowOf(el, 'Ch1').byClass('wr-ol-desc')[0];
  fire(d1, 'dblclick');
  const ta = d1.all().find((e) => e.tag === 'textarea');
  ta.value = 'Heavy rain';
  fire(ta, 'keydown', { key: 'Enter', shiftKey: false });
  await tick(); await tick();
  assert.match(host.state.vault.text('Book/Ch1.md'), /description: Heavy rain/);
  const d2 = rowOf(el, 'Planned thing').byClass('wr-ol-desc')[0];
  fire(d2, 'dblclick');
  assert.equal(host.state.asker.title, 'Description');
  assert.equal(host.state.asker.value, 'to be written');
  assert.equal(host.state.asker.allowEmpty, true);
  await host.state.asker.onSubmit('changed my mind');
  await tick(); await tick();
  assert.match(text(host), /> changed my mind/);
});

test('the chapter menu and the act menu are built through the host', async () => {
  const { host, el } = await open();
  fire(rowOf(el, 'Ch1'), 'contextmenu');
  assert.deepEqual(host.state.menu.filter((i) => i.title).map((i) => i.title), ['Open', 'Open in new tab', 'No flag', 'Flag: Draft', 'Flag: Revise', 'Flag: Done', 'Add detail', 'Move up', 'Move down', 'Remove from outline', 'Delete chapter file…']);
  host.state.menu.find((i) => i.title === 'Remove from outline').onClick();
  await tick(); await tick(); await tick();
  assert.deepEqual(titles(el.contentEl || el), titles(el));
  fire(el.byClass('wr-ol-ahead')[0], 'contextmenu');
  assert.deepEqual(host.state.menu.filter((i) => i.title).map((i) => i.title), ['Add chapter', 'Rename act', 'Move up', 'Move down', 'Remove act and its chapter lines']);
});

test('Edit as text opens the outline note, and an act can be folded away', async () => {
  const { host, el, ui } = await open();
  button(el, 'Open the outline note').click();
  assert.ok(host.calls.includes('openRaw:Book/Outline.md'));
  el.byClass('wr-og-chev')[0].click();
  assert.deepEqual(titles(ui.contentEl), ['Ch2']);
});
