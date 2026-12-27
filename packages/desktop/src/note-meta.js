'use strict';
// What a note says about itself: its properties (the YAML block at the top), its links and its tags.
// Pure text work, the desktop's stand-in for Obsidian's metadata cache.
const YAML = require('yaml');

const FRONT = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m;

/** The YAML block: { yaml, end } (end: where the body starts), or null when the note has none. */
function frontBlock(text) {
  if (!/^\uFEFF?---[ \t]*\r?\n/.test(text)) return null;
  const m = FRONT.exec(text);
  return m && m.index === 0 ? { yaml: m[1], end: m[0].length } : null;
}

/** The properties as an object, or null when there are none or the YAML cannot be read. */
function frontmatter(text) {
  const block = frontBlock(text);
  if (!block) return null;
  try {
    const value = YAML.parse(block.yaml);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

// The text with code blocks, inline code and comments blanked out, so positions stay the same.
function withoutCode(text) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  return text
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))/gm, blank)
    .replace(/(`+)(?:(?!\n\n)[\s\S])*?\1/g, blank)
    .replace(/%%[\s\S]*?%%/g, blank);
}

/**
 * Every link in the text, in order: { link, from, to, kind: 'wiki'|'md', embed, inFront }.
 * link is the target as written (heading included); from..to is where that target sits in the text.
 */
function findLinks(text) {
  const clean = withoutCode(text), block = frontBlock(text), out = [];
  const add = (link, from, to, kind, embed) => out.push({ link, from, to, kind, embed, inFront: !!block && from < block.end });
  for (const m of clean.matchAll(/(!?)\[\[([^[\]\n]+?)\]\]/g)) {
    const inner = m[2], bar = inner.indexOf('|');
    let target = bar < 0 ? inner : inner.slice(0, bar);
    if (target.endsWith('\\')) target = target.slice(0, -1);   // [[a\|b]] inside a table
    const from = m.index + m[1].length + 2;
    if (target.trim()) add(target, from, from + target.length, 'wiki', !!m[1]);
  }
  for (const m of clean.matchAll(/(!?)\[(?:[^[\]\n]|\[[^\]\n]*\])*\]\((<[^>\n]*>|[^()\s]+)\)/g)) {
    const raw = m[2], angle = raw.startsWith('<');
    const url = angle ? raw.slice(1, -1) : raw;
    if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('#')) continue;   // web addresses and headings
    let link = url;
    try { link = decodeURIComponent(url); } catch { /* a stray % */ }
    const from = m.index + m[0].length - 1 - raw.length + (angle ? 1 : 0);
    add(link, from, from + url.length, 'md', !!m[1]);
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Tags with their #, from the text and from the tags property. */
function findTags(text) {
  const block = frontBlock(text), fm = frontmatter(text), out = [];
  const listed = fm && (fm.tags !== undefined ? fm.tags : fm.tag);
  for (const t of Array.isArray(listed) ? listed : String(listed || '').split(/[,\s]+/)) {
    if (t) out.push('#' + String(t).replace(/^#/, ''));
  }
  const body = withoutCode(block ? text.slice(block.end) : text).replace(/\[\[[^\]\n]*\]\]|\]\([^)\n]*\)/g, ' ');
  for (const m of body.matchAll(/(?<![^\s(])#([\p{L}\p{M}\p{N}_/-]+)/gu)) {
    if (/[^\d]/.test(m[1])) out.push('#' + m[1]);   // #2024 alone is not a tag
  }
  return out;
}

/** The text with its properties changed by fn(fm). Unchanged properties leave the text as it was. */
function editFrontmatter(text, fn) {
  const block = frontBlock(text);
  let fm = {};
  if (block) {
    fm = YAML.parse(block.yaml) || {};   // throws on YAML that cannot be read, so it is never written over
    if (typeof fm !== 'object' || Array.isArray(fm)) throw new Error('The properties of this note are not a list of names and values');
  }
  const before = JSON.stringify(fm);
  fn(fm);
  if (JSON.stringify(fm) === before) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = block ? text.slice(block.end) : text.slice(bom.length);
  if (!Object.keys(fm).length) return bom + body;
  const yaml = YAML.stringify(fm, { lineWidth: 0 }).replace(/\n/g, eol);
  return bom + '---' + eol + yaml + '---' + eol + body;
}

module.exports = { frontBlock, frontmatter, findLinks, findTags, editFrontmatter };
