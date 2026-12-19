'use strict';
// A manuscript note (type: manuscript): a list of chapter links in order, plus whatever else the note holds. Moved out of
// src/plugin.js (phase 6) so the Manuscript screen in the core can use it.
const { MS_LINK } = require('./shelf');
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

module.exports = { msCmt, parseManuscript, serializeManuscript };
