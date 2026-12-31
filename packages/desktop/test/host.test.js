'use strict';
// The desktop Host on a real folder: what the Library and book screens ask of it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FakeEl } = require('../../core/test/fake-dom');
const { createLibraryFs } = require('../src/library-fs');
const { createVault } = require('../src/vault');
const { loadSettings, FILE } = require('../src/settings');
const { createDesktopHost } = require('../src/host');
const { renderMarkdown } = require('../src/markdown-view');
const { HomeUI } = require('../../core/src/ui/home');

async function library(t, contents, extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-host-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(contents)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  const vault = createVault(createLibraryFs(dir, async (full) => fs.rmSync(full, { recursive: true })));
  await vault.load();
  const settings = await loadSettings(vault.raw);
  const calls = [];
  const app = {
    openNote: async (f) => calls.push('open:' + f.path),
    showBook: (p) => calls.push('book:' + p),
    currentProject: () => 'Heist',
    closeUnder: async (inside) => calls.push('close:' + inside('Heist/Chapters/One.md')),
  };
  Object.assign(app, { flush: async () => [] }, extra);
  const host = createDesktopHost({ vault, settings, doc: { body: new FakeEl('body'), defaultView: { setTimeout: () => 0, clearTimeout() {} } }, app });
  const there = (rel) => fs.existsSync(path.join(dir, rel));
  return { dir, vault, host, settings, calls, there };
}

const BOOK = {
  'Heist/_project.md': '---\ntype: project\n---\n',
  'Heist/Chapters/One.md': '---\nchapter: 1\n---\nThe first line.',
  'Heist/_writing-log.md': '---\ntype: writing-log\n---\n\n| Date | Words | Minutes | Added | Deleted |\n|---|---|---|---|---|\n| 2026-03-15 | 300 | 40 | 320 | 20 |\n',
};

test('the book screen draws from a real folder', async (t) => {
  const { host } = await library(t, BOOK);
  host.ui.icon = () => {};   // the icons need a real page
  assert.deepStrictEqual(host.allProjects(), [{ name: 'Heist', path: 'Heist' }]);
  assert.strictEqual((await host.logSources())[0].key, 'Heist');
  const el = new FakeEl();
  const ui = new HomeUI(host, el, { retitle() {} });
  ui.projectPath = 'Heist';
  await ui.draw();
  assert.deepStrictEqual(el.byClass('wr-np-chname').map((e) => e.text), ['One']);
});

test('the writing history and log save what was just written first, and open on the book in front', async (t) => {
  const steps = [];
  const { host } = await library(t, BOOK, { contextProject: () => 'Heist', flushLog: async () => steps.push('flush'), screen: (kind, book) => steps.push(kind + ':' + book) });
  await host.openHistory();
  assert.deepStrictEqual(steps, ['flush', 'history:Heist']);
  let spec = null;
  host.ui.dialog = (s) => { spec = s; };
  await host.openLog();
  assert.deepStrictEqual([steps.length, spec.cls], [3, 'wr-log-modal']);
  assert.strictEqual(host.openLogSidebar, undefined);   // so the window has no "Pin to sidebar"
});

test('outside any book the writing history shows all the writing', async (t) => {
  const steps = [];
  const { host } = await library(t, BOOK, { contextProject: () => null, screen: (kind, book) => steps.push([kind, book]) });
  await host.openHistory();
  assert.deepStrictEqual(steps, [['history', '']]);
});

test('New project makes the folders and notes, and opens the first chapter', async (t) => {
  const { host, calls, there } = await library(t, {});
  const ok = await host.project.create({ kind: 'book', name: 'Tides', location: '', lang: 'en', structure: 'chapters', count: 2, chapter1: true, extras: {} });
  assert.strictEqual(ok, true);
  assert.ok(there('Tides/_project.md') && there('Tides/Outline.md') && there('Tides/Chapters/Chapter 1.md'));
  assert.deepStrictEqual(calls, ['book:Tides', 'open:Tides/Chapters/Chapter 1.md']);
});

test('deleting a project closes its notes and removes the folder', async (t) => {
  const { host, calls, there } = await library(t, BOOK);
  await host.pbk.deleteProject('Heist');
  assert.strictEqual(there('Heist'), false);
  assert.ok(calls.includes('close:true'));
});

test('settings are kept in the library\'s hidden folder', async (t) => {
  const { vault, settings, there } = await library(t, {});
  settings.get().projectFolder = 'Books';
  await settings.save();
  assert.ok(there(FILE));
  assert.strictEqual((await loadSettings(vault.raw)).get().projectFolder, 'Books');
});

test('markdown is shown as elements, never as HTML', () => {
  const el = new FakeEl();
  renderMarkdown('## Title\n\nA **bold** [[Margo|her]] <img src=x>\n%% not shown %%', el);
  const tags = el.all().filter((e) => e.tag).map((e) => e.tag);
  assert.deepStrictEqual(tags, ['h2', 'p', 'strong', 'span']);
  assert.match(el.textAll(), /<img src=x>/);
  assert.doesNotMatch(el.textAll(), /not shown/);
});

test('markdown: a heading, a table and a list stand alone with no empty line between them', () => {
  const el = new FakeEl();
  renderMarkdown('## Title\ntext\n| A | B |\n|---|--:|\n| **1** | [[Margo\\|her]] |\n\nlist:\n- one\n- [ ] two\n\n```\n# code\n```', el, { links: true });
  assert.deepStrictEqual(el.all().filter((e) => e.tag).map((e) => e.tag), ['h2', 'p', 'table', 'thead', 'tr', 'th', 'th', 'tbody', 'tr', 'td', 'strong', 'td', 'span', 'p', 'ul', 'li', 'li', 'pre', 'code']);
  assert.strictEqual(el.all().find((e) => e.attr && e.attr['data-link']).attr['data-link'], 'Margo');
});

test('the Notepad follows the book in front, and looking at it makes no file', async (t) => {
  const { host, there } = await library(t, BOOK);
  assert.strictEqual(host.notepad.label(), 'Heist');
  assert.strictEqual(await host.notepad.read(), '# Notepad\n');
  assert.strictEqual(there('Heist/_notepad.md'), false);
  await host.notepad.update((m) => { m.tasks.push({ done: false, text: 'Check the vault' }); });
  assert.match(await host.notepad.read(), /- \[ \] Check the vault/);
  assert.ok(there('Heist/_notepad.md'));
});

test('Replace saves what is open first, changes the chapters, and can be undone', async (t) => {
  const { host, vault, dir, calls } = await library(t, BOOK, { flush: async () => calls.push('flush') });
  const book = vault.files.get('Heist'), read = () => fs.readFileSync(path.join(dir, 'Heist/Chapters/One.md'), 'utf8');
  const found = await host.replace.scan(book, 'first', { wholeWord: true });
  assert.deepStrictEqual(found.map((it) => it.file.path), ['Heist/Chapters/One.md']);
  const { rec } = await host.replace.replace(found, 'last', 'first');
  assert.match(read(), /The last line/);
  await host.replace.undo(rec);
  assert.match(read(), /The first line/);
  assert.deepStrictEqual(calls, ['flush', 'flush', 'flush']);
});

test('the book screen opens the planning screens in their tabs, making an outline first if there is none', async (t) => {
  const { host, vault, there, calls } = await library(t, BOOK, { screen: (kind, book) => calls.push(kind + ':' + book) });
  await host.home.openOutline();
  assert.ok(there('Heist/Outline.md'));
  await host.home.openOrganizer();
  await host.home.openCorkboard();
  host.shelf.openOutline(vault.files.get('Heist/Outline.md'));
  assert.deepStrictEqual(calls.filter((c) => !c.startsWith('book:')), ['outline:Heist', 'organizer:Heist', 'corkboard:Heist', 'outline:Heist']);
});

test('the Wiki screen gets its tab, and finds names and categories through the host', async (t) => {
  const { host, calls } = await library(t, BOOK, { screen: (kind, book) => calls.push(kind + ':' + book) });
  await host.home.openWiki('Heist');
  assert.ok(calls.includes('wiki:Heist'));
  await host.wiki.addCat('Heist', 'weapon');
  assert.ok(host.wiki.extraCats('Heist').includes('weapon'));
  assert.ok(await host.wiki.hints('Heist'));
});

test('the timeline is read and written through the host, and follows a renamed chapter', async (t) => {
  const { host, vault, there, calls } = await library(t, BOOK, { screen: (kind, book, file, sel) => calls.push([kind, book, sel].join(':')) });
  host.timeline.open('Heist', 'e1');
  assert.ok(calls.includes('timeline:Heist:e1'));
  const folder = vault.files.get('Heist'), chapter = host.timeline.projectChapters('Heist')[0];
  const { data } = await host.timeline.read(folder);
  data.events.push({ id: 'e1', title: 'Arrival', date: null, chapter: chapter.path });
  await host.timeline.write(folder, data);
  assert.ok(there(host.timeline.path(folder)));
  const to = chapter.path.replace(/\.md$/, ' again.md');
  await vault.files.move(chapter, to);
  await host.pbk.tlFollow(vault.files.get(to), null, () => false);   // waits for the follow-up to finish
  assert.strictEqual((await host.timeline.read(folder)).data.events[0].chapter, to);
});

test('a canvas opens as a board, and chapters can be added to it', async (t) => {
  const { host, vault, calls } = await library(t, { ...BOOK, 'Heist/Plan.canvas': '{}' }, { screen: (kind, book, file) => calls.push([kind, book, file && file.name].join(':')) });
  const canvas = vault.files.get('Heist/Plan.canvas');
  host.workspace.openFile(canvas);
  assert.ok(calls.includes('board:Heist:Plan.canvas'));
  const chapters = (await host.project.canvasItems(canvas)).find((g) => g.label === 'Chapters').items;
  assert.strictEqual(await host.project.addChaptersToCanvas(canvas, chapters.map((c) => c.file.path)), chapters.length);
  assert.strictEqual(JSON.parse(await vault.files.read(canvas)).nodes.length, chapters.length);
});

test('a cards note opens as a Cardstack, and its undo list is kept for the session', async (t) => {
  const { host, vault, calls } = await library(t, { ...BOOK, 'Heist/Ideas.md': '---\ntype: cards\n---\n\n## One\n' }, { screen: (kind, book, file) => calls.push([kind, book, file && file.name].join(':')) });
  await host.shelf.openCardstack(vault.files.get('Heist/Ideas.md'));
  assert.ok(calls.includes('cards:Heist:Ideas.md'));
  assert.strictEqual(host.cards.histories(), host.cards.histories());
});

test('a PDF opens in its tab', async (t) => {
  const { host, vault, calls } = await library(t, { ...BOOK, 'Heist/Plan.pdf': '%PDF-1.4' }, { screen: (kind, book, file) => calls.push([kind, book, file && file.name].join(':')) });
  host.workspace.openFile(vault.files.get('Heist/Plan.pdf'));
  assert.ok(calls.includes('pdf:Heist:Plan.pdf'));
});

test('only a PDF inside the library can be handed to another app', () => {
  const { createLibraryFs } = require('../src/library-fs');
  const disk = createLibraryFs('/tmp/lib', async () => {});
  assert.ok(disk.pdfPath('A/b.PDF').endsWith('b.PDF'));
  assert.throws(() => disk.pdfPath('A/run.command'));
  assert.throws(() => disk.pdfPath('../x.pdf'));
});

test('a book can be exported to every format', async (t) => {
  const printed = [];
  const { host, vault } = await library(t, BOOK, { flush: async () => {}, printPdf: async (p, numbers) => { printed.push([p, numbers]); return new Uint8Array([37, 80, 68, 70]).buffer; } });
  const folder = vault.files.get('Heist');
  const chapters = await host.pf.exCollect(folder);
  for (const format of ['docx', 'epub', 'md', 'txt', 'pdf']) {
    const out = await host.project.compile(folder, chapters, { title: 'Out', format, pageNumbers: true });
    assert.strictEqual(out.path, 'Heist/_export/Out.' + format);
    assert.ok(await vault.raw.exists(out.path));
  }
  assert.deepStrictEqual(printed, [['Heist/_export/Out.html', true]]);
  assert.ok(!(await vault.raw.exists('Heist/_export/Out.html')));
});

test('citations come from a reference file, and an export formats them', async (t) => {
  const files = { ...BOOK, 'refs.bib': '@book{lev2020, author = {Lev, Dana}, title = {Quiet Rooms}, year = {2020}, publisher = {Kite}}', 'Heist/Chapters/Zed.md': 'As shown [@lev2020].' };
  const { host, vault } = await library(t, files, { flush: async () => {} });
  host.settings.get().cite.file = 'refs.bib';
  host.settings.get().cite.source = 'file';
  await host.citations.load();
  assert.strictEqual(host.cite.item('lev2020').t, 'Quiet Rooms');
  const folder = vault.files.get('Heist');
  const out = await host.project.compile(folder, await host.pf.exCollect(folder), { title: 'Out', format: 'md' });
  const text = await vault.raw.read(out.path);
  assert.match(text, /\(Lev, 2020\)/);
  assert.match(text, /Quiet Rooms/);
});

test('only Zotero on this computer can be read', () => {
  const { zoteroUrl } = require('../src/zotero-http');
  assert.ok(zoteroUrl('http://127.0.0.1:23119/api/users/0/items'));
  for (const bad of ['http://example.com/api/x', 'https://localhost/api/x', 'http://127.0.0.1:23119/connector/x', 'file:///etc/passwd']) assert.throws(() => zoteroUrl(bad));
});
