'use strict';
// Markdown shown to be read (the last lines on the Library and book screens). It only ever makes elements and
// text nodes, never HTML from the note, and covers what a paragraph of prose holds, and tables.
// ctx, for an embedded note or a table in the writing page: image(el, raw) draws a picture (false: it did not), and
// links: a [[link]] says where it goes (data-link).

const { tablesIn } = require('../../core/src/logic/embeds');

// Each rule: what it looks like, and what to make of it. The earliest match in the text wins.
const INLINE = [
  [/`([^`\n]+)`/, (el, m) => el.createEl('code', { text: m[1] })],
  [/!?\[\[([^\]\n]+)\]\]/, (el, m, ctx) => {
    if (m[0][0] === '!' && ctx.image && ctx.image(el, m[0])) return;
    const bar = m[1].indexOf('|'), target = bar < 0 ? m[1] : m[1].slice(0, bar);
    el.createSpan({ cls: 'internal-link', text: m[1].slice(bar + 1) || target, attr: ctx.links ? { 'data-link': target.replace(/\\$/, '') } : {} });
  }],
  [/!?\[([^\]\n]*)\]\([^)\n]*\)/, (el, m, ctx) => { if (m[0][0] !== '!' || !ctx.image || !ctx.image(el, m[0])) inline(el.createSpan({ cls: 'external-link' }), m[1], ctx); }],
  [/\*\*(?=\S)([\s\S]*?\S)\*\*/, (el, m, ctx) => inline(el.createEl('strong'), m[1], ctx)],
  [/__(?=\S)([\s\S]*?\S)__/, (el, m, ctx) => inline(el.createEl('strong'), m[1], ctx)],
  [/\*(?=\S)([\s\S]*?\S)\*/, (el, m, ctx) => inline(el.createEl('em'), m[1], ctx)],
  [/(?<![\p{L}\p{N}])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}])/u, (el, m, ctx) => inline(el.createEl('em'), m[1], ctx)],
  [/~~(?=\S)([\s\S]*?\S)~~/, (el, m, ctx) => inline(el.createEl('del'), m[1], ctx)],
  [/==(?=\S)([\s\S]*?\S)==/, (el, m, ctx) => inline(el.createEl('mark'), m[1], ctx)],
  [/<u>([\s\S]*?)<\/u>/, (el, m, ctx) => inline(el.createEl('u'), m[1], ctx)],
];

function inline(el, text, ctx = {}) {
  let rest = text;
  while (rest) {
    let best = null, make = null;
    for (const [re, fn] of INLINE) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.index)) { best = m; make = fn; }
    }
    if (!best) break;
    if (best.index) el.appendText(rest.slice(0, best.index));
    make(el, best, ctx);
    rest = rest.slice(best.index + best[0].length);
  }
  if (rest) el.appendText(rest);
  return el;
}

const ITEM = /^\s*([-*+]|\d+[.)])\s+/;

// A heading, a table and a rule stand alone even with no empty line around them.
function blocksOf(md) {
  const lines = md.split('\n'), tables = new Map(tablesIn(lines).map((t) => [t.first, t])), out = [];
  let open = [], fence = null;
  const flush = () => { if (open.some((l) => l.trim())) out.push({ lines: open }); open = []; };
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k];
    if (fence) { if (/^\s*(```|~~~)/.test(l)) { out.push({ code: fence }); fence = null; } else fence.push(l); continue; }
    if (/^\s*(```|~~~)/.test(l)) { flush(); fence = []; continue; }
    if (tables.has(k)) { flush(); out.push({ table: tables.get(k) }); k = tables.get(k).last; continue; }
    if (!l.trim()) { flush(); continue; }
    const h = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(l);
    if (h) { flush(); out.push({ level: h[1].length, text: h[2] }); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push({ rule: true }); continue; }
    // A list needs no empty line before it either (a number only when it is 1, so a year that starts a line is not one).
    if (open.length && !ITEM.test(open[0]) && /^\s*([-*+]|1[.)])\s+/.test(l)) flush();
    open.push(l);
  }
  flush();
  if (fence) out.push({ code: fence });
  return out;
}

/** Draw Markdown into el: paragraphs, headings, lists, quotes, tables. */
function renderMarkdown(md, el, ctx = {}) {
  for (const b of blocksOf(String(md).replace(/%%[\s\S]*?%%/g, '').replace(/<!--[\s\S]*?-->/g, ''))) {
    if (b.level) { inline(el.createEl('h' + b.level, ctx.links ? { attr: { dir: 'auto' } } : undefined), b.text, ctx); continue; }
    if (b.rule) { el.createEl('hr'); continue; }
    if (b.code) { el.createEl('pre').createEl('code', { text: b.code.join('\n') }); continue; }
    if (b.table) { drawTable(el, b.table, ctx); continue; }
    const { lines } = b, auto = ctx.links ? { attr: { dir: 'auto' } } : undefined;
    if (ITEM.test(lines[0])) {
      const list = el.createEl(/^\s*\d/.test(lines[0]) ? 'ol' : 'ul', auto);
      let item = null;
      for (const l of lines) {
        if (item && !ITEM.test(l)) { item.createEl('br'); inline(item, l.trim(), ctx); continue; }
        item = list.createEl('li');
        inline(item, l.replace(ITEM, '').replace(/^\[.\]\s+/, ''), ctx);
      }
      continue;
    }
    const quote = lines.every((l) => l.startsWith('>'));
    const p = quote ? el.createEl('blockquote').createEl('p', auto) : el.createEl('p', auto);
    lines.forEach((l, i) => { if (i) p.createEl('br'); inline(p, quote ? l.replace(/^>\s?/, '') : l, ctx); });
  }
}

function drawTable(el, table, ctx = {}) {
  const t = el.createEl('table', { cls: 'wd-tbl' });
  const head = t.createEl('thead'), body = t.createEl('tbody');
  table.rows.forEach((row, r) => {
    const tr = (r ? body : head).createEl('tr');
    row.forEach((text, c) => {
      const cell = tr.createEl(r ? 'td' : 'th', { attr: { dir: 'auto' } });
      if (table.align[c]) cell.style.textAlign = table.align[c];
      drawCell(cell, text, ctx);
    });
  });
  return t;
}
const drawCell = (cell, text, ctx) => text.split(/<br\s*\/?>/i).forEach((part, i) => { if (i) cell.createEl('br'); inline(cell, part, ctx); });

module.exports = { drawCell, drawTable, renderMarkdown };
