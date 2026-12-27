'use strict';
// The right sidebar: the book's Notepad (the core's own screen), a searchable Wiki, and Progress.
const { NotepadUI } = require('../../core/src/ui/notepad');
const { parseLog } = require('../../core/src/logic/log');
const { wkLabel } = require('../../core/src/logic/wiki');

const TABS = [['notes', 'Notes'], ['wiki', 'Wiki'], ['progress', 'Progress']];
const body = (text) => text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();

function createRightSidebar(el, { host, home, nav, head }) {
  let tab = 'notes', book = null, chosen = null, needle = '', turn = 0, drawn = '';

  const bar = head.createDiv({ cls: 'wd-itabs', attr: { role: 'tablist' }, prepend: true });
  const buttons = TABS.map(([key, label]) => {
    const b = bar.createEl('button', { text: label, attr: { role: 'tab' } });
    b.addEventListener('click', () => { tab = key; draw(); });
    return [key, b];
  });
  const panes = {};
  for (const [key] of TABS) panes[key] = el.createDiv({ cls: 'wd-ipane' });
  panes.notes.addClass('wr-np');
  const notepad = new NotepadUI(host, panes.notes);

  // ---- wiki ----
  const search = panes.wiki.createEl('input', { cls: 'wd-wsearch', attr: { type: 'search', placeholder: 'Find an entry', 'aria-label': 'Find an entry', dir: 'auto' } });
  const list = panes.wiki.createDiv();
  const card = panes.wiki.createDiv();
  search.addEventListener('input', () => { needle = search.value.trim().toLowerCase(); drawWiki(); });

  async function drawWiki() {
    const mine = ++turn;
    list.empty(); card.empty();
    if (!book) return;
    const entries = host.sw.entries(book).map((x) => x.file).sort((a, b) => a.basename.localeCompare(b.basename));
    const category = (f) => { const key = host.sw.category(f, book).key; return key ? wkLabel(key) : ''; };
    for (const f of entries) {
      if (needle && !host.wiki.namesOf(f).join(' ').toLowerCase().includes(needle)) continue;
      const row = list.createEl('button', { cls: 'wd-wrow' + (f.path === chosen ? ' is-active' : '') });
      row.createSpan({ text: f.basename, attr: { dir: 'auto' } });
      row.createEl('em', { text: category(f) });
      row.addEventListener('click', () => { chosen = f.path; drawWiki(); });
    }
    if (!entries.length) list.createDiv({ cls: 'wr-np-empty', text: 'No entries yet.' });
    const add = list.createEl('button', { cls: 'wd-link', text: '+ New entry' });
    add.addEventListener('click', () => host.wiki.newEntry(book, '', (f) => { if (f) { chosen = f.path; drawWiki(); } }));
    const f = entries.find((x) => x.path === chosen);
    if (!f) return;
    let text = '';
    try { text = body(await host.files.cachedRead(f)); } catch { /* unreadable */ }
    if (mine !== turn) return;
    const box = card.createDiv({ cls: 'wd-card' });
    box.createEl('h4', { text: f.basename, attr: { dir: 'auto' } });
    box.createEl('small', { text: category(f) });
    const md = box.createDiv({ cls: 'wd-excerpt markdown-rendered', attr: { dir: 'auto' } });
    host.render.session().markdown(text.length > 600 ? text.slice(0, 600).replace(/\s\S*$/, '') + '…' : text, md, f.path);
    box.createEl('button', { cls: 'wd-link', text: 'Open the entry ›' }).addEventListener('click', () => nav.open(f));
  }

  // ---- progress ----
  async function drawProgress() {
    const pane = panes.progress, at = book;
    pane.empty();
    const folder = at && host.files.get(at);
    if (!folder) return;
    const file = (name) => host.files.get(host.files.normalizePath(at + '/' + name));
    const reader = Object.create(home);
    let words = 0, rows = new Map();
    for (const f of await reader.orderedChapters(folder)) { try { words += host.project.countWords(await host.files.cachedRead(f)); } catch { /* unreadable */ } }
    try { const log = file('_writing-log.md'); if (log) rows = parseLog(await host.files.read(log)); } catch (e) { console.error(e); }
    if (at !== book) return;
    pane.empty();
    const p = home.progressFigures(rows);
    const target = Number((host.files.frontmatter(file('_project.md')) || {}).target) || 0;
    const card = (label, big, share) => {
      const c = pane.createDiv({ cls: 'wd-card' });
      c.createEl('small', { text: label });
      if (share !== undefined) c.createDiv({ cls: 'wd-bar' }).createEl('i').style.width = Math.min(100, Math.round(share * 100)) + '%';
      c.createEl('b', { text: big });
    };
    card('Today', p.words.toLocaleString() + ' words');
    card('In a row', p.streak + (p.streak === 1 ? ' day' : ' days'));
    card('The book', words.toLocaleString() + (target ? ' / ' + target.toLocaleString() : ' words'), target ? words / target : undefined);
  }

  // The Notepad is drawn again only when what it shows has changed: a note saving itself must not wipe a half-typed task.
  async function drawNotes(force) {
    const note = host.workspace.currentFile(), research = host.notepad.researchFile();
    const now = JSON.stringify([book, host.notepad.label(), note && note.path, research && [research.path, research.stat.mtime], await host.notepad.read()]);
    if (!force && now === drawn) return;
    drawn = now;
    await notepad.reload(force);
  }

  function draw(force) {
    for (const [key, b] of buttons) { b.toggleClass('is-active', key === tab); b.setAttribute('aria-selected', String(key === tab)); panes[key].toggle(key === tab); }
    if (tab === 'notes') drawNotes(force).catch((e) => console.error(e));
    else if (tab === 'wiki') drawWiki();
    else drawProgress();
  }

  return {
    // Another book, or another note: draw again for it.
    show(next) {
      if (next !== book) { chosen = null; needle = ''; search.value = ''; notepad.editing = false; }
      book = next;
      draw();
    },
    // A Notepad choice changed (the split, the research note).
    refresh() { if (!host.settings.get().researchSplit && host.notepad.researchFile() && notepad.tab === 'note') notepad.editing = false; draw(true); },
    notepad,
  };
}

module.exports = { createRightSidebar };
