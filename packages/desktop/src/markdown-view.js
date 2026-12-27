'use strict';
// Markdown shown to be read (the last lines on the Library and book screens). It only ever makes elements and
// text nodes, never HTML from the note, and covers what a paragraph of prose holds.

// Each rule: what it looks like, and what to make of it. The earliest match in the text wins.
const INLINE = [
  [/`([^`\n]+)`/, (el, m) => el.createEl('code', { text: m[1] })],
  [/!?\[\[(?:[^\]|\n]*\|)?([^\]\n]+)\]\]/, (el, m) => el.createSpan({ cls: 'internal-link', text: m[1] })],
  [/!?\[([^\]\n]*)\]\([^)\n]*\)/, (el, m) => inline(el.createSpan({ cls: 'external-link' }), m[1])],
  [/\*\*(?=\S)([\s\S]*?\S)\*\*/, (el, m) => inline(el.createEl('strong'), m[1])],
  [/__(?=\S)([\s\S]*?\S)__/, (el, m) => inline(el.createEl('strong'), m[1])],
  [/\*(?=\S)([\s\S]*?\S)\*/, (el, m) => inline(el.createEl('em'), m[1])],
  [/(?<![\p{L}\p{N}])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}])/u, (el, m) => inline(el.createEl('em'), m[1])],
  [/~~(?=\S)([\s\S]*?\S)~~/, (el, m) => inline(el.createEl('del'), m[1])],
  [/==(?=\S)([\s\S]*?\S)==/, (el, m) => inline(el.createEl('mark'), m[1])],
  [/<u>([\s\S]*?)<\/u>/, (el, m) => inline(el.createEl('u'), m[1])],
];

function inline(el, text) {
  let rest = text;
  while (rest) {
    let best = null, make = null;
    for (const [re, fn] of INLINE) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.index)) { best = m; make = fn; }
    }
    if (!best) break;
    if (best.index) el.appendText(rest.slice(0, best.index));
    make(el, best);
    rest = rest.slice(best.index + best[0].length);
  }
  if (rest) el.appendText(rest);
  return el;
}

/** Draw one or more paragraphs of Markdown into el. */
function renderMarkdown(md, el) {
  const blocks = String(md).replace(/%%[\s\S]*?%%/g, '').replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/);
  for (const raw of blocks) {
    const block = raw.replace(/^\n+|\s+$/g, '');
    if (!block) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(block);
    if (heading) { inline(el.createEl('h' + heading[1].length), heading[2]); continue; }
    const lines = block.split('\n');
    if (lines.every((l) => /^\s*([-*+]|\d+[.)])\s+/.test(l))) {
      const list = el.createEl(/^\s*\d/.test(lines[0]) ? 'ol' : 'ul');
      for (const l of lines) inline(list.createEl('li'), l.replace(/^\s*([-*+]|\d+[.)])\s+(\[.\]\s+)?/, ''));
      continue;
    }
    const quote = lines.every((l) => l.startsWith('>'));
    const p = quote ? el.createEl('blockquote').createEl('p') : el.createEl('p');
    lines.forEach((l, i) => { if (i) p.createEl('br'); inline(p, quote ? l.replace(/^>\s?/, '') : l); });
  }
}

module.exports = { renderMarkdown };
