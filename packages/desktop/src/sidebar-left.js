'use strict';
const { shownName } = require('../../core/src/logic/fountain');
// The left sidebar: the current book's tree, in the order a book is worked on (Write, Plan, World, Progress).
function createLeftSidebar(el, { host, home, nav }) {
  let turn = 0;

  async function draw(book, active, screen) {
    const mine = ++turn;
    const folder = host.files.get(book);
    if (!folder) { el.empty(); return; }
    // The book screen's own reading of the chapters, on a copy so it cannot disturb what that screen is drawing.
    const reader = Object.create(home);
    const chapters = await reader.orderedChapters(folder);
    let words = 0;
    for (const f of chapters) { try { words += host.project.countWords(await host.files.cachedRead(f)); } catch { /* unreadable */ } }
    if (mine !== turn) return;
    const mats = reader.materials(book, new Set(chapters.map((f) => f.path)));
    const materials = Object.values(mats).reduce((n, list) => n + list.length, 0);
    const entries = host.sw.entries(book).length;

    const top = el.querySelector('.wd-tree');
    const scrolled = top ? top.scrollTop : 0;
    el.empty();
    const head = el.createDiv({ cls: 'wd-book' });
    const name = head.createEl('button', { cls: 'wd-book-name', attr: { 'aria-label': 'Open the book' } });
    host.ui.icon(name.createSpan({ cls: 'wd-ico' }), 'book-open');
    name.createSpan({ text: folder.name, attr: { dir: 'auto' } });
    name.addEventListener('click', () => nav.book(book));
    const all = head.createEl('button', { cls: 'wd-book-library', attr: { 'aria-label': 'Library' } });
    host.ui.icon(all, 'chevron-down');
    all.addEventListener('click', () => nav.library());

    const tree = el.createDiv({ cls: 'wd-tree' });
    const row = (icon, label, fn, { on = false, count = '' } = {}) => {
      const b = tree.createEl('button', { cls: 'wd-row' + (on ? ' is-active' : ''), attr: on ? { 'aria-current': 'page' } : {} });
      host.ui.icon(b.createSpan({ cls: 'wd-ico' }), icon);
      b.createSpan({ cls: 'wd-label', text: label, attr: { dir: 'auto' } });
      if (count) b.createSpan({ cls: 'wd-count', text: String(count) });
      b.addEventListener('click', fn);
    };
    const group = (text) => tree.createEl('h4', { text });
    const manuscript = host.pf.findManuscripts(folder)[0];
    const outline = host.pf.findOutlines(folder)[0];
    const at = (f) => !!f && !!active && f.path === active.path;

    row('list', 'The book · Contents', () => nav.book(book), { on: !active && !screen });
    group('Write');
    row('book-open', 'Manuscript', () => nav.manuscript(book), { on: screen === 'manuscript' || at(manuscript), count: words >= 1000 ? (words / 1000).toFixed(1) + 'k' : words || '' });
    for (const f of chapters) row('file-text', shownName(f), () => nav.open(f), { on: at(f) });
    group('Plan');
    row('list-tree', 'Outline', () => nav.screen('outline', book), { on: screen === 'outline' || at(outline) });
    row('table-properties', 'Organizer', () => nav.screen('organizer', book), { on: screen === 'organizer' });
    row('layout-grid', 'Corkboard', () => nav.screen('corkboard', book), { on: screen === 'corkboard' });
    row('clock', 'Timeline', () => nav.screen('timeline', book), { on: screen === 'timeline' });
    group('World');
    row('users', 'Wiki', () => nav.screen('wiki', book), { on: screen === 'wiki', count: entries || '' });
    row('library', 'Materials', () => nav.bookTab(book, 'materials'), { count: materials || '' });
    row('quote', 'Sources', () => nav.sources());
    group('Progress');
    row('trending-up', 'Writing log', () => nav.log(book));
    row('calendar-days', 'Writing history', () => nav.history(), { on: screen === 'history' });
    row('file-output', 'Export', () => nav.exportBook(book));
    tree.scrollTop = scrolled;
  }

  return { draw };
}

module.exports = { createLeftSidebar };
