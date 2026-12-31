'use strict';
// Comment and task highlights in the text, as rules: each comment keeps the words it was made on, and the passage is
// found again by those words (spaces and line breaks between them may differ). When the words are there more than once,
// as a name is, the comment's `at` tells which: the text around it, and its number among them. It needs no CodeMirror and no Obsidian;
// the editor extension turns the marks into decorations. Moved out of src/plugin.js (phase 5).

// A regular expression that finds a passage by its words, or null for an empty or unusable one.
function passageRegex(p) {
  const w = String(p).trim().split(/\s+/).filter(Boolean);
  if (!w.length) return null;
  try { return new RegExp(w.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'u'); } catch { return null; }
}

// Every place the passage is found: in the text under the properties, or if it is only in the properties, there.
function passages(text, passage) {
  const one = passageRegex(passage); if (!one) return [];
  const all = [...text.matchAll(new RegExp(one.source, 'gu'))].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const fm = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text), body = fm ? all.filter((p) => p.from >= fm[0].length) : all;
  return body.length ? body : all;
}
const SIDE = 40, GAP = '\u27E8\u2026\u27E9';   // how much text is kept on each side; what stands for the passage itself
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const beside = (text, p, n) => ({ before: flat(text.slice(Math.max(0, p.from - n * 2), p.from)).slice(-n), after: flat(text.slice(p.to, p.to + n * 2)).slice(0, n) });

// What a comment made on text.slice(from, to) keeps about its place: "#2 · words before ⟨…⟩ words after".
function placeOf(text, from, to) {
  const picked = text.slice(from, to); if (!picked.trim()) return '';
  from += picked.length - picked.trimStart().length; to -= picked.length - picked.trimEnd().length;
  const n = passages(text, text.slice(from, to)).findIndex((p) => p.from >= from) + 1, s = beside(text, { from, to }, SIDE);
  return '#' + (n || 1) + ' \u00b7 ' + [s.before, GAP, s.after].filter(Boolean).join(' ');
}

// Where a comment's passage is now: { from, to }, or null when it is no longer there. c: { passage, at }.
function findPassage(text, c) {
  const all = passages(text, c.passage);
  if (all.length < 2) return all[0] || null;
  const m = /^#(\d+) \u00b7 ([\s\S]*)$/.exec(c.at || ''), cut = m ? m[2].indexOf(GAP) : -1;
  if (cut < 0) {   // made before places were kept: the first one that is a whole word
    const letter = /[\p{L}\p{N}]/u;
    return all.find((p) => !letter.test(text.slice(Math.max(0, p.from - 1), p.from)) && !letter.test(text.slice(p.to, p.to + 1))) || all[0];
  }
  const nth = Number(m[1]) - 1, before = m[2].slice(0, cut).trim(), after = m[2].slice(cut + GAP.length).trim();
  const words = (s) => s.split(' ').filter(Boolean), mine = [words(before), words(after)];
  let best = null, top = null;
  all.forEach((p, i) => {
    const s = beside(text, p, SIDE + 20);
    let near = 0;
    while (near < before.length && before[before.length - 1 - near] === s.before[s.before.length - 1 - near]) near++;
    const left = near; near = 0;
    while (near < after.length && after[near] === s.after[near]) near++;
    // The text that touches it counts most; the words nearby still tell when that was edited.
    const there = [words(s.before), words(s.after)], shared = mine.reduce((n, ws, k) => n + ws.filter((w) => there[k].includes(w)).length, 0);
    const score = [left + near + shared * 2, -Math.abs(i - nth)];
    if (!top || score[0] > top[0] || (score[0] === top[0] && score[1] > top[1])) { top = score; best = p; }
  });
  return best;
}

// text: the whole note; list: all comments [{ path, kind, passage, text, at }]; path: this note.
// Returns [{ from, to, cls, tip }] for the comments and tasks still open whose passage is still in the text.
function commentMarks(text, list, path) {
  const out = [];
  for (const c of list) {
    if (c.path !== path || c.kind === 'done') continue;
    const p = findPassage(text, c);
    if (p) out.push({ from: p.from, to: p.to, cls: 'wr-cm-hl wr-cm-hl-' + c.kind, tip: (c.kind === 'comment' ? 'Comment' : 'Task') + '\n' + (c.text || '') });
  }
  return out;
}

module.exports = { findPassage, passageRegex, placeOf, commentMarks };
