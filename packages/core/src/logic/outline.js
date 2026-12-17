'use strict';
// The outline note: acts (# headings), chapters (## headings; a link means a written chapter, none a planned one)
// and the lines under them. Plain logic, no Obsidian. Moved out of src/plugin.js (phase 3 of the shared core split).
const OL_LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/;
function trimEnd(lines) { const o = lines.slice(); while (o.length && !o[o.length - 1].trim()) o.pop(); return o; }
// A planned chapter (no file yet) keeps its description in the outline as a '> ' line under its heading.
function plannedDesc(ch) { const l = ch.body.find((x) => /^\s*>/.test(x)); return l ? l.replace(/^\s*>\s?/, '').trim() : ''; }
function makeChapter(raw, text) { const m = OL_LINK.exec(text); return { raw, text, link: m ? { target: m[1].trim(), alias: m[2] ? m[2].trim() : '' } : null, body: [] }; }
function parseOutline(text) {
  const lines = String(text).split('\n');
  const model = { pre: [], acts: [] };
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { model.pre = lines.slice(0, j + 1); i = j + 1; } }
  let act = null, ch = null;
  for (; i < lines.length; i++) {
    const ln = lines[i], h = /^(#{1,6})\s+(.*)$/.exec(ln);
    if (h && h[1].length === 1) { act = { raw: ln, title: h[2], notes: [], chapters: [] }; model.acts.push(act); ch = null; }
    else if (h && h[1].length === 2) {
      if (!act) { act = { raw: null, title: '', notes: [], chapters: [], implicit: true }; model.acts.push(act); }
      ch = makeChapter(ln, h[2]); act.chapters.push(ch);
    } else if (ch) ch.body.push(ln);
    else if (act) act.notes.push(ln);
    else model.pre.push(ln);
  }
  for (const a of model.acts) { a.notes = trimEnd(a.notes); for (const c of a.chapters) c.body = trimEnd(c.body); }
  model.pre = trimEnd(model.pre);
  return model;
}
function serializeOutline(model) {
  const blocks = [];
  if (model.pre.length) blocks.push(model.pre.join('\n'));
  for (const a of model.acts) {
    const head = (a.raw !== null ? [a.raw] : []).concat(a.notes);
    if (head.length) blocks.push(head.join('\n'));
    for (const c of a.chapters) blocks.push([c.raw].concat(c.body).join('\n'));
  }
  return blocks.join('\n\n') + '\n';
}
function safeName(s) { return String(s).replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim(); }

module.exports = { OL_LINK, trimEnd, plannedDesc, makeChapter, parseOutline, serializeOutline, safeName };
