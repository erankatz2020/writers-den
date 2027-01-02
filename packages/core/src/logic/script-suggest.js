'use strict';
// Suggestions while writing a script: the speaker on a Character line (Wiki characters and their aliases, then who already speaks in
// this script, with a guess at who answers), and on a scene heading INT./EXT., the place (Wiki locations, then places already used)
// and the time of day. Pure functions: the caller gives the line, the Wiki names and the script's lines. No language-specific rules:
// names are compared case-insensitively whatever the alphabet.
const { lineTypes } = require('./fountain');
const { headStart, scriptWords, wordsFor } = require('./script-words');

const { prefixes: PREFIXES, times: TIMES } = wordsFor('en');
const HEAD_RE = /^(INT\.\/EXT\.|INT\/EXT\.?|INT\.|EXT\.|EST\.|I\/E\.?|INT|EXT|EST)(\s+|$)/i;

// The start of a scene heading, in any language that has its own words for it: [all of it, the words, the space after them], or null.
function headOf(line) {
  const m = HEAD_RE.exec(line), o = m ? null : headStart(line);
  return o ? [o[0], o[0].trim(), /\s*$/.exec(o[0])[0]] : m;
}

// What to suggest for a line of this element type, with the text before the caret.
// Returns null, or { kind: 'character' | 'prefix' | 'place' | 'time', query, from } (from: where in the line the query starts).
function suggestContext(type, before) {
  if (type === 'character') {
    if (/[(^]/.test(before)) return null;               // typing an extension: (V.O.) or the dual-dialogue mark
    const at = before.startsWith('@') ? 1 : 0;
    return { kind: 'character', query: before.slice(at), from: at };
  }
  if (type !== 'heading') return null;
  const m = headOf(before);
  if (!m) return /^\S*$/.test(before) ? { kind: 'prefix', query: before, from: 0 } : null;
  if (!m[2]) return { kind: 'prefix', query: before, from: 0 };   // "INT." with no space yet
  const rest = before.slice(m[0].length);
  const dash = rest.lastIndexOf(' -');
  if (dash < 0 && !/^\s*-/.test(rest)) return { kind: 'place', query: rest, from: m[0].length };
  const cut = dash < 0 ? rest.indexOf('-') : dash + 2;
  const after = rest.slice(cut).replace(/^\s*-?\s*/, '');
  return { kind: 'time', query: after, from: before.length - after.length };
}

const baseName = (s) => String(s).replace(/^@/, '').replace(/\s*\(.*?\)\s*$/, '').replace(/\s*\^\s*$/, '').trim().toUpperCase();

// Who speaks in a script, most recent first, each once. skipLine (0-based): the line being typed, left out.
function speakers(lines, skipLine) {
  const ty = lineTypes(lines, skipLine == null ? -1 : skipLine), out = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (i === skipLine || ty[i] !== 'character') continue;
    const n = baseName(lines[i]);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

// Places already used in scene headings, most recent first, in capitals (skipLine, 0-based: the line being typed).
function placesUsed(lines, skipLine) {
  const out = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    if (i === skipLine) continue;
    const m = headOf(lines[i]);
    if (!m || !m[2]) continue;
    const p = lines[i].slice(m[0].length).replace(/\s+-\s*[^-]*$/, '').trim().toUpperCase();
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

const starts = (name, q) => name.toUpperCase().startsWith(q);
// Wiki entries as [{ name, aliases, path }]. Matching names (the title or an alias) first those that start with the query,
// then those that contain it; recent ones before the rest.
function pick(entries, used, query, extra) {
  const q = String(query || '').trim().toUpperCase(), seen = new Set(), out = [];
  const push = (text, src, o) => { const t = text.toUpperCase(); if (seen.has(t)) return; seen.add(t); out.push(Object.assign({ text: t, source: src }, o || {})); };
  const rank = (t) => { const i = used.indexOf(t.toUpperCase()); return i < 0 ? 1e6 : i; };
  const cand = [];
  for (const e of entries) {
    const names = [e.name].concat(e.aliases || []);
    for (let k = 0; k < names.length; k++) {
      const n = names[k]; if (!n) continue;
      const up = n.toUpperCase();
      if (q && !up.includes(q)) continue;
      cand.push({ n, e, alias: k > 0, pre: q ? (up.startsWith(q) ? 0 : 1) : 0 });
    }
  }
  cand.sort((a, b) => a.pre - b.pre || rank(a.n) - rank(b.n) || a.alias - b.alias || a.n.localeCompare(b.n));
  for (const c of cand) push(c.n, 'wiki', { path: c.e.path, alias: c.alias ? c.e.name : '' });
  for (const u of used) if (!q || u.includes(q)) push(u, 'script');
  for (const x of extra || []) if (!q || x.toUpperCase().includes(q)) push(x, 'common');
  return out;
}

// The speakers to offer. With nothing typed yet the guess goes first: the one who spoke before the last speaker (a conversation
// goes back and forth), then the last speaker, then the rest.
function characterChoices({ query, wiki, lines, line }) {
  const used = speakers(lines, line), q = String(query || '').trim();
  let list = pick(wiki || [], used, q, []);
  if (!q && used.length) {
    const guess = used.length > 1 ? [used[1], used[0]] : [used[0]];
    const g = guess.map((n) => list.find((x) => x.text === n) || { text: n, source: 'script' });
    list = g.map((x, i) => Object.assign({}, x, { guess: i === 0 })).concat(list.filter((x) => !guess.includes(x.text)));
  }
  return list;
}

function placeChoices({ query, wiki, lines, line }) { return pick(wiki || [], placesUsed(lines, line), query, []); }
function timeChoices(query, times) {
  const q = String(query || '').trim().toUpperCase();
  return (times || TIMES).filter((t) => !q || t.startsWith(q)).map((t) => ({ text: t, source: 'common' }));
}
function prefixChoices(query, prefixes) {
  const q = String(query || '').toUpperCase();
  return (prefixes || PREFIXES).filter((p) => p.startsWith(q) && p !== q).map((p) => ({ text: p, source: 'common' }));
}

// Whether a name the writer typed is known: in the Wiki (title or alias) or already speaking in the script.
function isKnown(name, wiki, lines, line) {
  const n = baseName(name);
  if (!n) return true;
  if ((wiki || []).some((e) => [e.name].concat(e.aliases || []).some((x) => x && x.toUpperCase() === n))) return true;
  return speakers(lines, line).includes(n);
}
function inWiki(name, wiki) {
  const n = baseName(name);
  return (wiki || []).some((e) => [e.name].concat(e.aliases || []).some((x) => x && x.toUpperCase() === n));
}

/** The rows of the list for a suggestContext() kind: { text, source, alias?, guess?, add? } (add: the offer to put a new name in the
 * Wiki). lang: the project's language, for a script with nothing in it yet. chars and locs: the project's Wiki entries; canAdd: there is a Wiki to add to; line (0-based): the line being typed. */
function suggestions(kind, { query, chars, locs, lines, line, canAdd, lang }) {
  const words = scriptWords((lines || []).join('\n'), lang);
  let items = [];
  if (kind === 'character') {
    items = characterChoices({ query, wiki: chars, lines, line });
    if (query.trim().length >= 2 && canAdd && !inWiki(query, chars)) items.push({ text: baseName(query), source: 'add', add: true });
  } else if (kind === 'place') items = placeChoices({ query, wiki: locs, lines, line });
  else if (kind === 'time') items = timeChoices(query, words.times);
  else if (kind === 'prefix') items = prefixChoices(query, words.prefixes);
  if (items.length === 1 && items[0].text === query.trim().toUpperCase() && !items[0].add) return [];   // already complete: nothing to offer
  return items.slice(0, 12);
}
// Does Enter pick this row? Only when it completes what is typed; a finished name goes on to the next element.
const completes = (row, query) => !row.add && row.text.length > query.trim().length && row.text.startsWith(query.trim().toUpperCase());
const SOURCE = { wiki: 'Wiki', script: 'In this script' };
const rowNote = (row) => (row.guess ? 'next to speak?' : row.alias ? 'also called ' + row.alias : SOURCE[row.source] || '');
// A speaker's name as the title of its Wiki entry: MRS. HALE -> Mrs. Hale.
const entryName = (name) => name.split(/(\s+)/).map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join('');

module.exports = { suggestions, completes, rowNote, entryName, PREFIXES, TIMES, suggestContext, speakers, placesUsed, characterChoices, placeChoices, timeChoices, prefixChoices, isKnown, inWiki, baseName };
