'use strict';
// A manuscript note (type: manuscript): a list of chapter links in order, plus whatever else the note holds. Moved out of
// src/plugin.js (phase 6) so the Manuscript screen in the core can use it.
const { MS_FM, MS_LINK } = require('./shelf');
const { trimEnd } = require('./outline');

// A comment in a chapter: ==the selected text==%%💬 the comment%% (plain highlight and comment markup).
const msCmt = () => /==([^=\n][\s\S]*?)==%%💬 ([\s\S]*?)%%/g;

function parseManuscript(text) {
  const lines = String(text).split('\n');
  const m = { pre: [], items: [], extra: [] };
  let i = 0;
  if (lines[0] === '---') { let j = 1; while (j < lines.length && lines[j] !== '---') j++; if (j < lines.length) { m.pre = lines.slice(0, j + 1); i = j + 1; } }
  for (; i < lines.length; i++) { const k = MS_LINK.exec(lines[i]); if (k) m.items.push(k[1].trim()); else m.extra.push(lines[i]); }
  while (m.extra.length && !m.extra[0].trim()) m.extra.shift();
  m.extra = trimEnd(m.extra);
  return m;
}

function serializeManuscript(m) {
  const blocks = [];
  if (m.pre.length) blocks.push(m.pre.join('\n'));
  if (m.items.length) blocks.push(m.items.map((x) => '- [[' + x + ']]').join('\n'));
  if (m.extra.length) blocks.push(m.extra.join('\n'));
  return blocks.join('\n\n') + '\n';
}

// A note marked type: manuscript that holds nothing but chapter links opens as the Manuscript page; one with text of its
// own opens as a note, so that text is never out of sight.
const isManuscriptPage = (text) => {
  const t = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), fm = MS_FM.exec(t);
  return !!fm && /^type:\s*["']?manuscript\b/m.test(fm[0]) && t.slice(fm[0].length).split('\n').every((l) => !l.trim() || MS_LINK.test(l));
};

// A chapter file as the Manuscript's box holds it (the text under the properties, plain line ends), and back to a file.
function splitChapter(raw) {
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '', eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const t = raw.slice(bom.length).replace(/\r\n?/g, '\n'), m = MS_FM.exec(t), fm = m ? m[0] : '';
  return { bom, eol, fm, body: t.slice(fm.length) };
}
const joinChapter = (parts, body) => parts.bom + (parts.fm + body).replace(/\n/g, parts.eol);

module.exports = { isManuscriptPage, joinChapter, splitChapter, msCmt, parseManuscript, serializeManuscript };
