'use strict';
const { namesFor } = require('./names');
// Chapters: the chapters folder, chapter numbers and their order. Plain functions, no host.
// Moved out of src/plugin.js unchanged (phase 2 of the shared core split).

// Chapters folder: a new project keeps its chapters in a folder of their own (named in _project.md as chapters-folder),
// so the top of the project holds only the outline, the manuscript, the wiki and working notes. A project without one
// (made before 0.7.0) keeps its chapters at the top of the project folder; its home offers to move them.
const CH_DIR_PROP = 'chapters-folder';
const CH_DIR_DEFAULTS = ['Chapters', 'פרקים', 'Sections', 'חלקים'];
function chDefaultName(kind, lang) { const n = namesFor(lang); return kind === 'academic' ? n.sections : n.chapters; }
// The chapters folder's name: the project's chapters-folder property, else a subfolder with one of the default names
// (has(name) says whether the project has that subfolder). null: the chapters sit at the top of the project.
function chDirName(fm, has) {
  const v = fm ? fm[CH_DIR_PROP] : null;
  if (v != null && String(v).trim()) return String(v).trim().replace(/^\/+|\/+$/g, '');
  for (const n of CH_DIR_DEFAULTS) if (has(n)) return n;
  return null;
}
// Which top-level notes of an older project to move into the chapters folder, ticked or not. files: [{ name, type, linked }]
// where linked = the outline or a manuscript links to it, or it has a chapter number. When the outline and manuscripts link
// nothing at all (useLinks false), every chapter-like note is ticked; otherwise only the linked ones, so working notes stay.
function chMovePlan(files, useLinks) {
  const ok = new Set(['', 'chapter', 'scene']);
  const cand = files.filter((f) => /\.md$/i.test(f.name) && !f.name.startsWith('_') && ok.has(String(f.type || '').toLowerCase()));
  const anyLinked = useLinks != null ? !!useLinks : cand.some((f) => f.linked);
  return cand.map((f) => ({ name: f.name, tick: anyLinked ? !!f.linked : true }));
}

// A chapter's number from its `chapter` property (frontmatter), or null when it has none.
function chNumber(fm) {
  const v = fm ? fm.chapter : null;
  if (v == null || typeof v === 'boolean') return null;
  const t = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}
// Put chapters in reading order. items: [{ num }] already in the Shelf's order (_order.md, then names).
// The numbered ones are put in number order, in the places numbered ones already hold, so anything
// without a number (a folder, a canvas, a working note) stays where it was. Ties keep the order they had.
function chSortByNumber(items) {
  const slots = [], numbered = [];
  items.forEach((x, i) => { if (x.num != null) { slots.push(i); numbered.push({ x, i }); } });
  numbered.sort((a, b) => a.x.num - b.x.num || a.i - b.i);
  const out = items.slice();
  slots.forEach((at, k) => { out[at] = numbered[k].x; });
  return out;
}
// After a chapter is dragged to a new place: number the numbered ones again in their new order, counting up
// by one from the smallest number they had (so a book that starts at 0, or a folder that starts at 12, keeps that).
// items: [{ name, num }] in the new order. Returns only the ones whose number changes: [{ name, from, to }].
// Nothing changes unless a numbered chapter is out of number order, so moving a working note or making a copy
// renumbers nothing, and a folder you never drag in keeps its numbers as they are.
function chRenumber(items) {
  const numbered = items.filter((x) => x.num != null);
  if (numbered.every((x, k) => k === 0 || numbered[k - 1].num <= x.num)) return [];   // still in number order: leave them be
  const start = Math.floor(Math.min(...numbered.map((x) => x.num)));
  return numbered.map((x, k) => ({ name: x.name, from: x.num, to: start + k })).filter((c) => c.from !== c.to);
}

module.exports = { CH_DIR_PROP, CH_DIR_DEFAULTS, chDefaultName, chDirName, chMovePlan, chNumber, chSortByNumber, chRenumber };
