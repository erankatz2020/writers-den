'use strict';
// A script as one file, and how long it is. Pure text rules (no Obsidian): the Compile window gives the scenes, and the project's
// Home shows the length. Nothing here tests for one language's letters; widths count characters.
const { HEADING, lineTypes } = require('./fountain');

const PAGE_LINES = 55;   // lines on a US Letter page in Courier 12pt, the usual rule of thumb: a page is about a minute on screen
// Text widths in characters of a Courier 12pt page, per element (Final Draft's defaults).
const WIDTH_STAGE = { heading: 60, action: 40, character: 60, parenthetical: 40, dialogue: 50, transition: 60, centered: 60, lyrics: 40 };
const WIDTH_COMIC = { description: 60, page: 60, panel: 60, speech: 56, caption: 56, sfx: 56 };
const WIDTH = { heading: 60, action: 60, character: 38, parenthetical: 25, dialogue: 35, transition: 15, centered: 60, lyrics: 60 };

function stripFrontmatter(text) {
  const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(String(text || ''));
  return m ? String(text).slice(m[0].length) : String(text || '');
}

// What is printed of a line: no force marks, emphasis stars or underscores, inline notes or scene numbers.
function printed(t) {
  return t.trim().replace(/^[@.!>~]/, '').replace(/<$/, '').replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\s*#[^#\s]+#\s*$/, '').replace(/\*{1,3}|_/g, '').trim();
}
// The places a text takes on the page: a letter with its vowel points or accents is one.
const charLen = (t) => (String(t).match(/[^\p{M}\p{Cf}]/gu) || []).length;
// How many lines a text takes at `width` characters, breaking at spaces.
function wrapLines(text, width) {
  if (!text) return 1;
  let n = 1, col = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const len = charLen(w);
    if (col && col + 1 + len > width) { n++; col = 0; }
    if (!col) { while (len - col > width) { n++; col += width; } col = len - Math.floor(len / width) * width || len; }
    else col += 1 + len;
  }
  return n;
}

// The length of a script: { lines, pages, minutes }. Blank lines between elements count one line each; headings and the like that
// the page does not print (sections, synopses, notes, the boneyard) count nothing; a page break fills the page it is on.
function scriptLength(text, mode) {
  const src = stripFrontmatter(text).split(/\r?\n/), ty = lineTypes(src, undefined, mode), widths = mode === 'stage' ? WIDTH_STAGE : mode === 'comic' ? WIDTH_COMIC : WIDTH;
  let lines = 0, blank = true;
  src.forEach((raw, i) => {
    const t = ty[i];
    if (t === 'blank') { if (!blank) { lines++; blank = true; } return; }
    if (t === 'meta' || t === 'section' || t === 'synopsis' || t === 'note' || t === 'boneyard') return;
    if (t === 'pagebreak') { lines += (PAGE_LINES - (lines % PAGE_LINES)) % PAGE_LINES; blank = true; return; }
    const p = printed(raw);
    if (!p && t !== 'character') return;
    lines += wrapLines(p, widths[t] || widths.action || widths.description); blank = false;
  });
  if (blank && lines) lines--;   // a trailing blank line is not a line of the script
  const pages = lines / PAGE_LINES;
  return { lines, pages, minutes: Math.round(pages), comicPages: ty.filter((t) => t === 'page').length, panels: ty.filter((t) => t === 'panel').length };
}
// "12 pages" / "1.5 pages", and "about 12 min".
function fmtPages(p) { const v = p < 10 ? Math.round(p * 10) / 10 : Math.round(p); return v + (v === 1 ? ' page' : ' pages'); }
function fmtLength(len, mode) {
  if (mode === 'comic') return len.comicPages || len.panels ? len.comicPages + (len.comicPages === 1 ? ' comic page' : ' comic pages') + ' · ' + len.panels + (len.panels === 1 ? ' panel' : ' panels') : 'No pages yet';
  return len.lines ? fmtPages(len.pages) + ' · about ' + Math.max(1, len.minutes) + ' min' : 'No pages yet';
}

// The title page as Fountain's keys. Only what is given is written.
function titlePage(o) {
  const one = (v) => String(v || '').replace(/\s*\r?\n\s*/g, ' ').trim(), out = [];
  const k = (key, v) => { v = one(v); if (v) out.push(key + ': ' + v); };
  k('Title', o.title); k('Credit', o.credit); k('Author', o.author); k('Draft date', o.date); k('Contact', o.contact);
  return out.join('\n');
}

// All the scenes as one Fountain file: [{ name, text }] in order. The properties of each note are left out, a blank line goes
// between scenes; with portable, a heading that only reads as one in the writer's language gets Fountain's ".", so that other script
// apps see a heading too; and with sceneNumbers every scene heading ends in "#n#" (Fountain's scene number), unless it has one already.
function compileFountain(scenes, o) {
  o = o || {};
  const body = scenes.map((s) => stripFrontmatter(s.text).replace(/^\s*\n/, '').replace(/\s+$/, '')).filter((t) => t.trim()).join('\n\n');
  let lines = body.split('\n');
  if (o.sceneNumbers) {
    const ty = lineTypes(lines); let n = 0;
    lines = lines.map((l, i) => { if (ty[i] !== 'heading') return l; n++; return /#[^#\s]+#\s*$/.test(l) ? l : l.replace(/\s+$/, '') + ' #' + n + '#'; });
  }
  if (o.portable) { const ty = lineTypes(lines); lines = lines.map((l, i) => (ty[i] === 'heading' && !HEADING.test(l.trim()) && !/^\s*\./.test(l) ? '.' + l.trimStart() : l)); }
  const head = o.titlePage ? titlePage(o) : '';
  return (head ? head + '\n\n' : '') + lines.join('\n') + '\n';
}

module.exports = { PAGE_LINES, charLen, stripFrontmatter, wrapLines, scriptLength, fmtPages, fmtLength, titlePage, compileFountain };
