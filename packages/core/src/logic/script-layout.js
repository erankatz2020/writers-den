'use strict';
// A script as pages: Fountain text to screenplay elements, the elements to lines of a Courier 12pt page (60 characters across,
// 55 lines down), and the lines to pages with the usual page-break rules: a heading stays with what follows it, a long speech
// breaks with (MORE) and the character comes back with (CONT'D), no single line is left alone. Pure text rules (no Obsidian).
// Nothing here tests for one language's letters; widths count characters.
const { lineTypes } = require('./fountain');
const { charLen, stripFrontmatter } = require('./script-compile');
const { mostlyRtl, RTL_CH } = require('./direction');
const { scriptWords } = require('./script-words');

const COLS = 60, CAP = 55;
// Where each element starts (in characters from the text margin) and how wide it is. Final Draft's defaults.
const COL = { action: [0, 60], heading: [0, 60], character: [22, 38], parenthetical: [16, 25], dialogue: [10, 35], transition: [0, 60], centered: [0, 60] };
// A stage play: stage directions indented, names centred, dialogue wider (no centred-name column).
const COL_STAGE = { action: [12, 40], heading: [0, 60], character: [0, 60], parenthetical: [10, 40], dialogue: [5, 50], transition: [0, 60], centered: [0, 60] };
const colOf = (mode) => (mode === 'stage' ? COL_STAGE : COL);
const SKIP = new Set(['blank', 'meta', 'section', 'synopsis', 'note', 'boneyard']);

// *italic*, **bold**, ***bold italic***, _underline_ as runs [{ text, b, i, u }]; \* and \_ are the characters themselves.
function inlineRuns(text) {
  const runs = []; let b = false, i = false, u = false;
  const src = String(text).replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\t/g, '    ').replace(/\\([*_\\])/g, (_, c) => '\uE000' + c.charCodeAt(0) + '\uE001');
  src.split(/(\*\*\*|\*\*|\*|_)/).forEach((tok, n) => {
    if (n % 2) { if (tok === '***') { b = !b; i = !i; } else if (tok === '**') b = !b; else if (tok === '*') i = !i; else u = !u; return; }
    const t = tok.replace(/\uE000(\d+)\uE001/g, (_, c) => String.fromCharCode(+c));
    if (t) runs.push({ text: t, b, i, u });
  });
  return runs;
}
const upper = (runs) => runs.map((r) => Object.assign({}, r, { text: r.text.toUpperCase() }));
const runsText = (runs) => runs.map((r) => r.text).join('');

// The elements of a script text (the notes joined, properties dropped). With sceneNumbers every heading gets one: its own #n# if it
// has one, otherwise its count. Not printed: sections, synopses, notes, the boneyard.
function parseScript(text, o) {
  o = o || {};
  const lines = stripFrontmatter(text).split(/\r?\n/), ty = lineTypes(lines, undefined, o.mode), out = [], mode = o.mode;
  const bold = (runs) => runs.map((r) => Object.assign({}, r, { b: true })), ital = (runs) => runs.map((r) => Object.assign({}, r, { i: true }));
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = ty[i], raw = lines[i].trim();
    if (SKIP.has(t)) continue;
    if (t === 'page' || t === 'panel') out.push({ t: 'heading', runs: bold(t === 'page' ? upper(inlineRuns(raw)) : inlineRuns(raw)), sn: '', sb: t === 'page' ? 2 : 1 });
    else if (t === 'speech' || t === 'caption' || t === 'sfx') {
      const m = /^@?([^:]+?)\s*:\s*([\s\S]*)$/.exec(raw) || [raw, '', raw];
      out.push({ t: 'speech', runs: [{ text: upper(inlineRuns(m[1]))[0] ? runsText(upper(inlineRuns(m[1]))) + ':' : ':', b: true, i: false, u: false }, { text: ' ', b: false, i: false, u: false }].concat(inlineRuns(m[2])) });
    } else if (t === 'heading' && mode === 'stage') out.push({ t: 'centered', lines: [bold(upper(inlineRuns(raw.replace(/^\.(?!\.)/, ''))))], sb: 2 });
    else if (t === 'heading') {
      n++;
      const m = /\s*#([^#\s]+)#\s*$/.exec(raw);
      const body = raw.replace(/\s*#[^#\s]+#\s*$/, '').replace(/^\.(?!\.)/, '');
      out.push({ t: 'heading', runs: upper(inlineRuns(body)), sn: m ? m[1] : o.sceneNumbers ? String(n) : '' });
    } else if (t === 'action' || t === 'lyrics' || t === 'description') {
      const src = lines[i].replace(/\s+$/, '').replace(/^!/, '').replace(/^~/, ''), r = inlineRuns(src);
      const last = out[out.length - 1];
      const run = t === 'lyrics' || mode === 'stage' ? ital(r) : r;
      if (last && last.t === 'action' && last.end === i - 1) { last.lines.push(run); last.end = i; } else out.push({ t: 'action', lines: [run], end: i });
    } else if (t === 'character') {
      const name = raw.replace(/^@/, '').replace(/\s*\^$/, '');
      const blk = { t: 'dialogue', name: upper(inlineRuns(name)), parts: [] };
      let j = i + 1;
      for (; j < lines.length && (ty[j] === 'dialogue' || ty[j] === 'parenthetical'); j++) {
        const r = inlineRuns(lines[j].trim());
        if (ty[j] === 'parenthetical') blk.parts.push({ t: 'parenthetical', runs: r });
        else { const p = blk.parts[blk.parts.length - 1]; if (p && p.t === 'dialogue') p.lines.push(r); else blk.parts.push({ t: 'dialogue', lines: [r] }); }
      }
      i = j - 1; out.push(blk);
    } else if (t === 'transition') out.push({ t: 'transition', runs: upper(inlineRuns(raw.replace(/^>\s*/, ''))) });
    else if (t === 'centered') out.push({ t: 'centered', lines: [inlineRuns(raw.replace(/^>\s*/, '').replace(/\s*<$/, ''))] });
    else if (t === 'pagebreak') out.push({ t: 'break' });
    else if (t === 'dialogue' || t === 'parenthetical') out.push({ t: 'action', lines: [inlineRuns(raw)], end: i });   // speech with no character above it
  }
  return out;
}

// Does a script's page run right to left? o.dir ('ltr' or 'rtl') is what its project asks for; otherwise most of its letters decide.
function scriptRtl(text, o) { return o && (o.dir === 'rtl' || o.dir === 'ltr') ? o.dir === 'rtl' : mostlyRtl(stripFrontmatter(text)); }
// Does a paragraph on such a page? By most of its letters; with none, like the page. A short line (a name, a heading) on a page that
// runs right to left does as soon as it has one such letter: in "דן (V.O.)" the name comes first.
function textRtl(text, pageRtl, short) {
  if (!/\p{L}/u.test(text)) return !!pageRtl;
  return pageRtl && short ? RTL_CH.test(text) : mostlyRtl(text);
}

// Greedy line breaking of runs at `width` characters: an array of lines, each an array of { text, b, i, u }.
function wrapRuns(runs, width) {
  const lines = []; let cur = [], col = 0, space = false;
  const push = (text, r) => { const l = cur[cur.length - 1]; if (l && l.b === r.b && l.i === r.i && l.u === r.u) l.text += text; else cur.push({ text, b: r.b, i: r.i, u: r.u }); };
  const newline = () => { lines.push(cur); cur = []; col = 0; };
  for (const r of runs) for (const p of r.text.split(/(\s+)/)) {
    if (!p) continue;
    if (/^\s+$/.test(p)) { if (col) space = true; continue; }
    let w = p.match(/[^\p{M}]\p{M}*|\p{M}+/gu);   // a letter stays with its vowel points
    if (col && col + (space ? 1 : 0) + w.length > width) { newline(); space = false; }
    if (space) { push(' ', r); col++; space = false; }
    while (w.length > width - col) { const k = width - col; push(w.slice(0, k).join(''), r); w = w.slice(k); newline(); }
    if (w.length) { push(w.join(''), r); col += w.length; }
  }
  if (cur.length || !lines.length) lines.push(cur);
  return lines;
}
const segLen = (segs) => segs.reduce((a, s) => a + charLen(s.text), 0);
const segText = (segs) => segs.map((s) => s.text).join('');

// Elements to blocks of lines: { kind, sb (blank lines above), lines: [{ ind, segs, sn?, part? }], head? }.
function layoutBlocks(elements, mode, o) {
  const rtl = !!(o && o.rtl), words = (o && o.words) || scriptWords('');
  const col = colOf(mode), stage = mode === 'stage', mid = (segs) => Math.max(0, Math.floor((COLS - segLen(segs)) / 2));
  // A line carries `rtl` when its text runs right to left. That is decided for the whole paragraph, not for each line of it.
  const turned = (runs, short) => (textRtl(runsText(runs), rtl, short) ? { rtl: true } : {});
  const wrap = (runs, role, extra) => { const t = turned(runs, role === 'heading' || role === 'character'); const ls = wrapRuns(runs, col[role][1]);
    if (!!t.rtl !== rtl && ls.length > 1) t.w = col[role][1];   // several lines against the page's direction start at the far side of their column
    return ls.map((segs) => Object.assign({ ind: col[role][0], segs }, t, extra)); };
  const blocks = [];
  for (const e of elements) {
    if (e.t === 'heading') {
      const ls = wrap(e.runs, 'heading').map((l) => Object.assign(l, { ind: 0, segs: l.segs.map((s) => Object.assign({}, s, { b: true })) }));
      if (e.sn && ls.length) ls[0].sn = e.sn;
      blocks.push({ kind: 'heading', sb: e.sb == null ? 2 : e.sb, lines: ls });
    } else if (e.t === 'action') blocks.push({ kind: 'action', sb: 1, lines: [].concat(...e.lines.map((r) => wrap(r, 'action'))) });
    else if (e.t === 'dialogue') {
      const head = wrap(e.name, 'character').map((l) => (stage ? Object.assign(l, { ind: mid(l.segs), at: 'mid' }) : l)), lines = head.slice();
      for (const p of e.parts) {
        if (p.t === 'parenthetical') lines.push(...wrap(p.runs, 'parenthetical', { part: 'paren' }));
        else for (const r of p.lines) lines.push(...wrap(r, 'dialogue', { part: 'dialogue' }));
      }
      blocks.push({ kind: 'dialogue', sb: 1, head: head.length, lines, moreInd: stage ? 27 : col.character[0], words, rtl });
    } else if (e.t === 'speech') {
      blocks.push({ kind: 'speech', sb: 1, lines: wrapRuns(e.runs, COLS - 4).map((segs, i) => Object.assign({ ind: i ? 4 : 0, segs }, turned(e.runs, true))) });
    } else if (e.t === 'transition') {
      blocks.push({ kind: 'transition', sb: 1, lines: wrapRuns(e.runs, 15).map((segs) => Object.assign({ ind: Math.max(0, COLS - segLen(segs)), segs, at: 'end' }, turned(e.runs, true))) });
    } else if (e.t === 'centered') {
      blocks.push({ kind: 'centered', sb: e.sb == null ? 1 : e.sb, lines: [].concat(...e.lines.map((r) => wrapRuns(r, col.centered[1]).map((segs) => Object.assign({ ind: mid(segs), segs, at: 'mid' }, turned(r, true))))) });
    } else if (e.t === 'break') blocks.push({ kind: 'break', sb: 0, lines: [] });
  }
  return blocks;
}

// Blocks to pages: [{ lines: [line or { blank: true }] }], at most `cap` lines each.
function paginate(blocks, cap) {
  cap = cap || CAP;
  const pages = []; let cur = [];
  const endPage = () => { pages.push({ lines: cur }); cur = []; };
  const free = () => cap - cur.length;
  const put = (pre, lines) => { for (let k = 0; k < pre; k++) cur.push({ blank: true }); cur.push(...lines); };
  blocks.forEach((b0, bi) => {
    let b = b0;
    if (b.kind === 'break') { if (cur.length) endPage(); return; }
    const next = blocks[bi + 1];
    let lines = b.lines.slice(), guard = 0;
    while (lines.length && guard++ < 400) {
      const top = cur.length === 0, pre = top ? 0 : b.sb;
      const keep = b.kind === 'heading' && next && next.kind !== 'break' ? 1 + Math.min(2, next.lines.length) : 0;   // a heading is not left at the foot of a page
      if (pre + lines.length + keep <= free()) { put(pre, lines); lines = []; break; }
      if (b.kind === 'action') {
        const avail = free() - pre, k = Math.min(avail, lines.length - 2);
        if (lines.length >= 4 && avail >= 2 && k >= 2) { put(pre, lines.slice(0, k)); lines = lines.slice(k); endPage(); continue; }
      } else if (b.kind === 'dialogue') {
        const kmax = Math.min(free() - pre - 1, lines.length - 2);   // one line is kept for (MORE)
        let k = -1;
        for (let c = kmax; c >= b.head + 2; c--) { if (lines[c - 1].part === 'paren') continue; if (k < 0) k = c; if (/[.?!…:"”)]\s*$/.test(segText(lines[c - 1].segs))) { k = c; break; } }
        if (k > 0) {
          const w = b.words || scriptWords('');
          put(pre, lines.slice(0, k)); cur.push({ ind: b.moreInd == null ? COL.character[0] : b.moreInd, segs: [{ text: w.more }], ...(b.rtl ? { rtl: true } : {}), ...(lines[0].at ? { at: lines[0].at } : {}) });
          const name = lines[0].segs.concat([{ text: ' ' + w.contd }]);
          lines = [Object.assign({}, lines[0], { segs: name })].concat(lines.slice(k)); b = Object.assign({}, b, { head: 1 });
          endPage(); continue;
        }
      }
      if (!top) { endPage(); continue; }
      put(pre, lines); lines = [];
    }
  });
  if (cur.length) endPage();
  return pages;
}

// Everything at once: the pages of a script text.
function scriptPages(text, o) { return paginate(layoutBlocks(parseScript(text, o), o && o.mode, { rtl: scriptRtl(text, o), words: scriptWords(text, o && o.lang) })); }

module.exports = { scriptRtl, textRtl, COLS, CAP, COL, COL_STAGE, colOf, inlineRuns, parseScript, wrapRuns, layoutBlocks, paginate, scriptPages, runsText, segLen, segText };
