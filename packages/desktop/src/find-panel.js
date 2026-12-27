'use strict';
// Find in this book: a small window over the page that leaves the writer free to work beside it. It changes
// nothing; "Replace…" opens the core's Replace window (host.replace) with the same search. What is looked
// for, and where, is exactly what Replace looks for, so the two always agree.
const { rpSnippet } = require('../../core/src/logic/replace');

function createFindPanel({ host, doc, openSelecting }) {
  const win = doc.defaultView;
  let panel = null, book = null, query = '', run = 0, timer = null, parts = null;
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

  async function scan() {
    if (!panel) return;
    const my = ++run;
    const found = await host.replace.scan(book, query, opts);
    if (my !== run) return;
    const { list, count } = parts;
    list.empty();
    const n = found.reduce((s, it) => s + it.matches.length, 0);
    count.setText(!query.trim() ? 'Type the text to find.' : !n ? 'Not found in this book.'
      : n + (n === 1 ? ' match in ' : ' matches in ') + found.length + (found.length === 1 ? ' note' : ' notes'));
    for (const it of found) {
      const head = list.createDiv({ cls: 'wd-find-note' });
      head.createSpan({ text: it.file.path.slice(book.path.length + 1).replace(/\.md$/, ''), attr: { dir: 'auto' } });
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

  // Open (or bring forward) the window for a book, starting with what is selected, else the last search.
  function open(folder, text) {
    close();
    book = folder;
    if (text && !text.includes('\n')) query = text;
    panel = doc.body.createDiv({ cls: 'wd-find', attr: { role: 'dialog', 'aria-label': 'Find in ' + folder.name } });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    const top = panel.createDiv({ cls: 'wd-find-top' });
    top.createEl('h3', { text: 'Find in ' + folder.name, attr: { dir: 'auto' } });
    top.createEl('button', { cls: 'wd-find-x', text: '×', attr: { 'aria-label': 'Close' } }).addEventListener('click', close);
    const row = panel.createDiv({ cls: 'wd-find-row' });
    const input = row.createEl('input', { attr: { type: 'text', placeholder: 'Find in this book', 'aria-label': 'Find', dir: 'auto' } });
    input.value = query;
    input.addEventListener('input', () => { query = input.value; later(); });
    row.createEl('button', { text: 'Replace…' }).addEventListener('click', replace);
    for (const [label, key] of [['Whole word only', 'wholeWord'], ['Match case', 'matchCase'], ['Include wiki entries, outlines and cards', 'wiki']]) {
      const l = panel.createEl('label', { cls: 'wd-find-chk' });
      const box = l.createEl('input', { attr: { type: 'checkbox' } });
      box.checked = opts[key];
      l.createSpan({ text: label });
      box.addEventListener('change', () => { opts[key] = box.checked; scan().catch((e) => console.error(e)); });
    }
    const count = panel.createDiv({ cls: 'wd-find-count', attr: { role: 'status' } });
    const list = panel.createDiv({ cls: 'wd-find-list' });
    panel.createDiv({ cls: 'wd-find-hint', text: 'Properties, [[links]] and `code` are not searched.' });
    parts = { list, count };
    input.focus();
    input.select();
    scan().catch((e) => console.error(e));
  }

  return { open, close, refresh: () => { if (panel) later(); }, query: () => (panel ? query : '') };
}

module.exports = { createFindPanel };
