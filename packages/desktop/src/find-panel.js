'use strict';
// Find: a small window over the page that leaves the writer free to work beside it, looking in the note in front,
// the book, or every book. It changes nothing; "Replace…" opens the core's Replace window (host.replace), which
// stays with one book. How text is matched is what Replace matches, so the two always agree.
const { rpFind, rpRegex, rpSnippet } = require('../../core/src/logic/replace');

const SCOPES = [['chapter', 'This chapter'], ['book', 'This book'], ['all', 'All books']];

function createFindPanel({ host, doc, openSelecting, currentBook, activeFile, flush }) {
  const win = doc.defaultView;
  let panel = null, book = null, scope = 'book', query = '', run = 0, timer = null, parts = null;
  const opts = { wholeWord: true, matchCase: false, wiki: false };

  function close() {
    if (!panel) return;
    run++;
    win.clearTimeout(timer);
    panel.detach();
    panel = null; parts = null;
  }

  // The text the match was found in may have changed since: then the nearest same text is taken.
  const locate = (match) => (text) => {
    if (text.slice(match.from, match.to) === match.text) return match;
    const after = text.indexOf(match.text, match.from), before = text.lastIndexOf(match.text, match.from);
    const at = [after, before].filter((i) => i >= 0).sort((a, b) => Math.abs(a - match.from) - Math.abs(b - match.from))[0];
    return at === undefined ? null : { from: at, to: at + match.text.length };
  };

  const available = (key) => (key === 'chapter' ? !!activeFile() : key === 'book' ? !!book : true);

  // The matches, one entry for each note that has any, as host.replace.scan gives them.
  async function matches() {
    if (scope === 'chapter') {
      const file = activeFile(), re = rpRegex(query, opts);
      if (!file || !re) return [];
      await flush();
      const text = await host.files.read(file), hits = rpFind(text, re);
      return hits.length ? [{ file, text, matches: hits }] : [];
    }
    if (scope === 'book') return host.replace.scan(book, query, opts);
    return host.replace.scan({ name: '', path: '', folders: host.allProjects().map((p) => p.path) }, query, opts);
  }

  // Where it looks, on the heading, the buttons and Replace.
  function showScope() {
    book = currentBook();   // "This book" is the one in front, which a click on a result can change
    if (!available(scope)) scope = available('book') ? 'book' : 'all';
    const where = scope === 'chapter' ? activeFile().basename : scope === 'book' ? book.name : 'all books';
    parts.heading.setText('Find in ' + where);
    panel.setAttr('aria-label', 'Find in ' + where);
    for (const [key] of SCOPES) {
      parts.scopes[key].setAttr('aria-pressed', String(key === scope));
      parts.scopes[key].disabled = !available(key);
    }
    parts.replace.disabled = !book || scope === 'all';
    parts.replace.setText(scope === 'chapter' ? 'Replace in book…' : 'Replace…');
    parts.wiki.disabled = scope === 'chapter';
  }

  async function scan() {
    if (!panel) return;
    const my = ++run;
    showScope();
    const found = await matches();
    if (my !== run) return;
    const { list, count } = parts;
    list.empty();
    const n = found.reduce((s, it) => s + it.matches.length, 0);
    count.setText(!query.trim() ? 'Type the text to find.' : !n ? 'Not found.'
      : n + (n === 1 ? ' match in ' : ' matches in ') + found.length + (found.length === 1 ? ' note' : ' notes'));
    for (const it of found) {
      const head = list.createDiv({ cls: 'wd-find-note' });
      const name = scope === 'book' ? it.file.path.slice(book.path.length + 1) : it.file.path;
      head.createSpan({ text: name.replace(/\.md$/, ''), attr: { dir: 'auto' } });
      head.createSpan({ cls: 'wd-find-n', text: String(it.matches.length) });
      for (const m of it.matches) {
        const row = list.createEl('button', { cls: 'wd-find-hit', attr: { dir: 'auto' } });
        const sn = rpSnippet(it.text, m);
        row.createSpan({ text: sn.before });
        row.createEl('mark', { text: m.text });
        row.createSpan({ text: sn.after });
        row.addEventListener('click', () => openSelecting(it.file, locate(m)).catch((e) => console.error(e)));
      }
    }
  }

  const later = () => { win.clearTimeout(timer); timer = win.setTimeout(() => scan().catch((e) => console.error(e)), 250); };

  function replace() {
    const folder = book, init = Object.assign({}, opts, { find: query });
    close();
    host.replace.open(folder, query.trim() ? init : undefined);
  }

  // Open (or bring forward) the window, starting with what is selected, else the last search. It looks in the
  // book in front; with none (the Library), in all of them.
  function open(text) {
    close();
    book = currentBook();
    scope = book ? 'book' : 'all';
    if (text && !text.includes('\n')) query = text;
    panel = doc.body.createDiv({ cls: 'wd-find', attr: { role: 'dialog' } });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    const top = panel.createDiv({ cls: 'wd-find-top' });
    const heading = top.createEl('h3', { attr: { dir: 'auto' } });
    top.createEl('button', { cls: 'wd-find-x', text: '×', attr: { 'aria-label': 'Close' } }).addEventListener('click', close);
    const bar = panel.createDiv({ cls: 'wd-find-scopes', attr: { role: 'group', 'aria-label': 'Where to look' } });
    const scopes = {};
    for (const [key, label] of SCOPES) {
      scopes[key] = bar.createEl('button', { text: label });
      scopes[key].addEventListener('click', () => { scope = key; scan().catch((e) => console.error(e)); });
    }
    const row = panel.createDiv({ cls: 'wd-find-row' });
    const input = row.createEl('input', { attr: { type: 'text', placeholder: 'Find', 'aria-label': 'Find', dir: 'auto' } });
    input.value = query;
    input.addEventListener('input', () => { query = input.value; later(); });
    const replacer = row.createEl('button', { text: 'Replace…' });
    replacer.addEventListener('click', replace);
    let wiki = null;
    for (const [label, key] of [['Whole word only', 'wholeWord'], ['Match case', 'matchCase'], ['Include wiki entries, outlines and cards', 'wiki']]) {
      const l = panel.createEl('label', { cls: 'wd-find-chk' });
      const box = l.createEl('input', { attr: { type: 'checkbox' } });
      box.checked = opts[key];
      if (key === 'wiki') wiki = box;
      l.createSpan({ text: label });
      box.addEventListener('change', () => { opts[key] = box.checked; scan().catch((e) => console.error(e)); });
    }
    const count = panel.createDiv({ cls: 'wd-find-count', attr: { role: 'status' } });
    const list = panel.createDiv({ cls: 'wd-find-list' });
    panel.createDiv({ cls: 'wd-find-hint', text: 'Properties, [[links]] and `code` are not searched.' });
    parts = { list, count, heading, scopes, replace: replacer, wiki };
    input.focus();
    input.select();
    scan().catch((e) => console.error(e));
  }

  return { open, close, refresh: () => { if (panel) later(); }, query: () => (panel ? query : '') };
}

module.exports = { createFindPanel };
