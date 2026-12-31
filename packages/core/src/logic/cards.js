'use strict';
// Cardstack: a note with type: cards.   ## Section   ### Card   card text.
// Optional hidden metadata lines: <!-- wd size=3 --> under a section, <!-- wd color=yellow --> under a card.
// Reading the note into sections and cards, and writing it back. Moved out of src/plugin.js (phase 6).
const { trimEnd } = require('./outline');

const CS_COLORS = { yellow: '#f1e3a0', green: '#cde6c9', blue: '#cbdff2', pink: '#f2d0d8', orange: '#f4d9bb' };
const CS_WIDTHS = [150, 190, 240, 300, 370];
const CS_META = /^<!--\s*wd\s+(.*?)\s*-->$/;
function csMeta(ln, into) { const k = CS_META.exec(ln.trim()); if (!k) return false; k[1].split(/\s+/).forEach((kv) => { const [a, b] = kv.split('='); into[a] = b; }); return true; }
function parseCards(text) {
  const lines = String(text).split(/\r\n?|\n/);
  const m = { pre: [], sections: [] };
  if (/\r\n/.test(text)) m.eol = '\r\n';   // a note made on Windows keeps its line ends
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { m.pre = lines.slice(0, j + 1); i = j + 1; } }
  let sec = null, card = null;
  for (; i < lines.length; i++) {
    const ln = lines[i], h = /^(#{1,3})\s+(.*)$/.exec(ln);
    if (h && h[1].length === 1 && !sec) { m.pre.push(ln); continue; }
    if (h && h[1].length <= 2) { sec = { title: h[2].replace(/\u200B/g, ''), lvl: h[1].length, size: 3, notes: [], cards: [] }; m.sections.push(sec); card = null; }
    else if (h && h[1].length === 3 && sec) { card = { title: h[2].replace(/\u200B/g, ''), color: '', lines: [] }; sec.cards.push(card); }
    else if (card) { const o = {}; if (!card.lines.length && csMeta(ln, o)) { if (CS_COLORS[o.color]) card.color = o.color; } else card.lines.push(ln.replace(/^\\(#{1,3}\s)/, '$1')); }
    else if (sec) { const o = {}; if (csMeta(ln, o)) { const n = parseInt(o.size, 10); if (n >= 1 && n <= 5) sec.size = n; } else sec.notes.push(ln); }
    else m.pre.push(ln);
  }
  for (const s of m.sections) { s.notes = trimEnd(s.notes); for (const c of s.cards) { c.body = trimEnd(c.lines).join('\n'); delete c.lines; } }
  m.pre = trimEnd(m.pre);
  return m;
}
function serializeCards(m) {
  const blocks = [];
  if (m.pre.length) blocks.push(m.pre.join('\n'));
  for (const s of m.sections) {
    const head = ['#'.repeat(s.lvl || 2) + ' ' + (s.title || 'Untitled Section')];
    if (s.size !== 3) head.push('<!-- wd size=' + s.size + ' -->');
    blocks.push(head.concat(s.notes).join('\n'));
    for (const c of s.cards) {
      const b = ['### ' + (c.title || '\u200B')];
      if (c.color) b.push('<!-- wd color=' + c.color + ' -->');
      if (c.body) b.push(c.body.split('\n').map((l) => (/^#{1,3}\s/.test(l) ? '\\' + l : l)).join('\n'));
      blocks.push(b.join('\n'));
    }
  }
  const out = blocks.join('\n\n') + '\n';
  return m.eol ? out.replace(/\n/g, m.eol) : out;
}

module.exports = { CS_COLORS, CS_WIDTHS, csMeta, parseCards, serializeCards };
