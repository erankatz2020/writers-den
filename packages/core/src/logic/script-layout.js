'use strict';
// A script as pages: Fountain text to screenplay elements, the elements to lines of a Courier 12pt page (60 characters across,
// 55 lines down), and the lines to pages with the usual page-break rules: a heading stays with what follows it, a long speech
// breaks with (MORE) and the character comes back with (CONT'D), no single line is left alone. Pure text rules (no Obsidian).
// Nothing here tests for one language's letters; widths count characters.
const { lineTypes } = require('./fountain');
const { stripFrontmatter } = require('./script-compile');

const COLS = 60, CAP = 55;
// Where each element starts (in characters from the text margin) and how wide it is. Final Draft's defaults.
const COL = { action: [0, 60], heading: [0, 60], character: [22, 38], parenthetical: [16, 25], dialogue: [10, 35], transition: [0, 60], centered: [0, 60] };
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
  const lines = stripFrontmatter(text).split(/\r?\n/), ty = lineTypes(lines), out = [];
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = ty[i], raw = lines[i].trim();
    if (SKIP.has(t)) continue;
    if (t === 'heading') {
      n++;
      const m = /\s*#([^#\s]+)#\s*$/.exec(raw);
      const body = raw.replace(/\s*#[^#\s]+#\s*$/, '').replace(/^\.(?!\.)/, '');
      out.push({ t: 'heading', runs: upper(inlineRuns(body)), sn: m ? m[1] : o.sceneNumbers ? String(n) : '' });
    } else if (t === 'action' || t === 'lyrics') {
      const src = lines[i].replace(/\s+$/, '').replace(/^!/, '').replace(/^~/, ''), r = inlineRuns(src);
      const last = out[out.length - 1];
      const run = t === 'lyrics' ? r.map((x) => Object.assign({}, x, { i: true })) : r;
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

// Greedy line breaking of runs at `width` characters: an array of lines, each an array of { text, b, i, u }.
function wrapRuns(runs, width) {
  const lines = []; let cur = [], col = 0, space = false;
  const push = (text, r) => { const l = cur[cur.length - 1]; if (l && l.b === r.b && l.i === r.i && l.u === r.u) l.text += text; else cur.push({ text, b: r.b, i: r.i, u: r.u }); };
  const newline = () => { lines.push(cur); cur = []; col = 0; };
  for (const r of runs) for (const p of r.text.split(/(\s+)/)) {
    if (!p) continue;
    if (/^\s+$/.test(p)) { if (col) space = true; continue; }
    let w = [...p];
    if (col && col + (space ? 1 : 0) + w.length > width) { newline(); space = false; }
    if (space) { push(' ', r); col++; space = false; }
    while (w.length > width - col) { const k = width - col; push(w.slice(0, k).join(''), r); w = w.slice(k); newline(); }
    if (w.length) { push(w.join(''), r); col += w.length; }
  }
  if (cur.length || !lines.length) lines.push(cur);
  return lines;
}
const segLen = (segs) => segs.reduce((a, s) => a + [...s.text].length, 0);
const segText = (segs) => segs.map((s) => s.text).join('');

// Elements to blocks of lines: { kind, sb (blank lines above), lines: [{ ind, segs, sn?, part? }], head? }.
function layoutBlocks(elements) {
  const wrap = (runs, role, extra) => wrapRuns(runs, COL[role][1]).map((segs) => Object.assign({ ind: COL[role][0], segs }, extra));
  const blocks = [];
  for (const e of elements) {
    if (e.t === 'heading') {
      const ls = wrap(e.runs, 'heading').map((l) => ({ ind: 0, segs: l.segs.map((s) => Object.assign({}, s, { b: true })) }));
      if (e.sn && ls.length) ls[0].sn = e.sn;
      blocks.push({ kind: 'heading', sb: 2, lines: ls });
    } else if (e.t === 'action') blocks.push({ kind: 'action', sb: 1, lines: [].concat(...e.lines.map((r) => wrap(r, 'action'))) });
    else if (e.t === 'dialogue') {
      const head = wrap(e.name, 'character'), lines = head.slice();
      for (const p of e.parts) {
        if (p.t === 'parenthetical') lines.push(...wrap(p.runs, 'parenthetical', { part: 'paren' }));
        else for (const r of p.lines) lines.push(...wrap(r, 'dialogue', { part: 'dialogue' }));
      }
      blocks.push({ kind: 'dialogue', sb: 1, head: head.length, lines });
    } else if (e.t === 'transition') {
      blocks.push({ kind: 'transition', sb: 1, lines: wrapRuns(e.runs, 15).map((segs) => ({ ind: Math.max(0, COLS - segLen(segs)), segs })) });
    } else if (e.t === 'centered') {
      blocks.push({ kind: 'centered', sb: 1, lines: [].concat(...e.lines.map((r) => wrapRuns(r, COL.centered[1]).map((segs) => ({ ind: Math.max(0, Math.floor((COLS - segLen(segs)) / 2)), segs })))) });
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
          put(pre, lines.slice(0, k)); cur.push({ ind: COL.character[0], segs: [{ text: '(MORE)' }] });
          const name = lines[0].segs.concat([{ text: " (CONT'D)" }]);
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
function scriptPages(text, o) { return paginate(layoutBlocks(parseScript(text, o))); }

module.exports = { COLS, CAP, COL, inlineRuns, parseScript, wrapRuns, layoutBlocks, paginate, scriptPages, runsText, segLen, segText };
