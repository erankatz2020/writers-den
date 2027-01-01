'use strict';
// Replace in project: the search, preview, apply and undo pieces, with no host.
// Moved out of src/plugin.js unchanged (phase 2 of the shared core split).
const { prefixFor, prefixOk } = require('./name-match');

// ---- Replace in project: find and replace across every chapter of one project ----
// Kept in small pieces (build the search, find, preview text, apply, undo) so other features can reuse them,
// for example renaming a wiki entry and offering to update its mentions in the book.
const RP_WORD = /[\p{L}\p{N}_]/u;
// The search as a regular expression with two groups: a Hebrew or Arabic prefix (kept as it is) and the text to replace.
// Whole word: "Anna" matches "Anna" and "Anna's" but not "Hannah" or "Annabel". A run of spaces in the search matches any run of spaces.
function rpRegex(find, opt) {
  const o = opt || {}, s = String(find || '');
  if (!s.trim()) return null;
  const body = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[^\\S\\n]+');
  let pre = '()', post = '';
  if (o.wholeWord) {
    const first = s.trim()[0], last = s.trim().slice(-1);
    if (RP_WORD.test(first)) pre = '(?<![\\p{L}\\p{N}\\p{M}_])(' + prefixFor(first) + ')';
    if (RP_WORD.test(last)) post = '(?![\\p{L}\\p{N}\\p{M}_])';
  }
  return new RegExp(pre + '(' + body + ')' + post, 'gu' + (o.matchCase ? '' : 'i'));
}
// Parts of a note that are never changed: the properties at the top, [[links]] (Obsidian keeps those pointing at their notes) and `code`.
function rpSkips(text) {
  const out = [], fm = /^---\n[\s\S]*?\n---(?:\n|$)/.exec(text);
  if (fm) out.push([0, fm[0].length]);
  const re = /!?\[\[[^\]\n]*\]\]|`[^`\n]*`/g; let m;
  while ((m = re.exec(text))) out.push([m.index, m.index + m[0].length]);
  return out;
}
// Every match in a note's text: { from, to, text }, in order.
function rpFind(text, re) {
  const skips = rpSkips(text), out = []; let m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    if (!m[0].length) { re.lastIndex++; continue; }
    const from = m.index + m[1].length, to = from + m[2].length;
    const line = m[1] ? text.slice(text.lastIndexOf('\n', from) + 1, (text.indexOf('\n', to) + 1 || text.length + 1) - 1) : '';
    if (prefixOk(m[1], line) && !skips.some(([a, b]) => from < b && to > a)) out.push({ from, to, text: m[2] });
  }
  return out;
}
// Whether a match is not written exactly as the text searched for ("rose" for "Rose", a close spelling): the ones to look at first.
function rpDiffers(mt, find) {
  const plain = (x) => String(x).trim().replace(/\s+/g, ' ');
  return plain(mt.text) !== plain(find);
}
// The words around a match, on its own line, for the preview.
function rpSnippet(text, mt, width) {
  const w = width || 40, ls = text.lastIndexOf('\n', mt.from - 1) + 1;
  let le = text.indexOf('\n', mt.to); if (le < 0) le = text.length;
  const a = Math.max(ls, mt.from - w), b = Math.min(le, mt.to + w);
  return { before: (a > ls ? '…' : '') + text.slice(a, mt.from).trimStart(), after: text.slice(mt.to, b).trimEnd() + (b < le ? '…' : '') };
}
// The note's text with the chosen matches replaced. Stops if the text is not what the matches were found in.
function rpApply(text, matches, replacement) {
  const list = matches.slice().sort((x, y) => x.from - y.from);
  let out = '', at = 0;
  for (const mt of list) {
    if (mt.from < at || text.slice(mt.from, mt.to) !== mt.text) throw new Error('The note changed since the preview.');
    out += text.slice(at, mt.from) + replacement; at = mt.to;
  }
  return out + text.slice(at);
}
// Wiki entries whose name or alias is the text being replaced: [{ file, kind: 'name' | 'alias', alias, part }].
// entries: [{ file, aliases }]. Same letters, ignoring case unless matchCase. part: the text is a whole word inside the
// entry's name ("Scrooge" in "Ebenezer Scrooge"), so only that word of the name changes.
function rpWikiHits(entries, find, matchCase) {
  const norm = (x) => (matchCase ? String(x).trim() : String(x).trim().toLowerCase()), want = norm(find), out = [];
  if (!want) return out;
  const re = rpRegex(String(find).trim(), { wholeWord: true, matchCase });
  for (const e of entries) {
    if (norm(e.file.basename) === want) out.push({ file: e.file, kind: 'name' });
    else if (rpFind(e.file.basename, re).length) out.push({ file: e.file, kind: 'name', part: true, find: String(find).trim(), matchCase: !!matchCase });
    for (const a of e.aliases || []) if (norm(a) === want) out.push({ file: e.file, kind: 'alias', alias: a });
  }
  return out;
}
// The entry's new name: the replacement, or for a part of the name, the name with that word replaced.
function rpWikiTarget(hit, replacement) {
  const to = String(replacement || '').trim(), name = hit.file.basename;
  if (!hit.part) return to;
  return rpApply(name, rpFind(name, rpRegex(hit.find, { wholeWord: true, matchCase: hit.matchCase })), to).replace(/\s+/g, ' ').trim();
}
// Why a wiki entry cannot take the new name ('' if it can).
function rpWikiNameProblem(name) {
  const v = String(name || '').trim();
  if (!v) return 'the new text is empty';
  if (/[\\/:*?"<>|#^[\]]/.test(v)) return 'a file name cannot contain \\ / : * ? " < > | # ^ [ ]';
  return '';
}
// Undo for one note: its text from before the replace, but only if nobody has changed it since (otherwise null).
function rpRestore(current, change) { return current === change.after ? change.before : null; }

// A note was renamed: its old and new names, or null when only its folder changed (moved to another category).
function rpRenamed(oldPath, newPath) {
  const base = (x) => String(x || '').split('/').pop().replace(/\.md$/i, '');
  const from = base(oldPath), to = base(newPath);
  return from && to && from !== to ? { from, to } : null;
}
// Whether to match case for a name: it also appears in all lower case in the book ("Rose" and "a rose"), so the everyday word is left alone.
// found: the text of every match found without matching case.
function rpCaseMatters(name, found) {
  const low = String(name).toLowerCase();
  return low !== String(name) && (found || []).some((t) => t === low);
}

// ---- Close spellings: "Ebenezer Scrooge" in the book, "Ebinezer Scrooge" in the wiki ----
// Typos between two words: letters added, left out, changed, or two neighbours swapped. Stops counting above max.
function rpDist(a, b, max) {
  a = [...a]; b = [...b];
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = null, p1 = b.map((_, j) => j + 1); p1.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      row.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    p2 = p1; p1 = row;
  }
  return p1[b.length];
}
// How many typos a word of the name may have: none under 5 letters, 1 up to 9 letters, 2 from 10.
function rpTol(w) { const n = [...w].length; return n < 5 ? 0 : n < 10 ? 1 : 2; }
// Whether a name is long enough to look for close spellings of (5 letters or more, ignoring spaces).
function rpNearOk(name) { return [...String(name || '').replace(/[^\p{L}\p{N}]/gu, '')].length >= 5; }
// Close spellings of a name in a note's text, added to counts (a Map of spelling -> how many). Careful, to avoid false alarms:
// the same number of words, the same or a small typo away (see rpTol; a name of several words shares one allowance of typos between its words,
// and a word under 4 letters must match exactly), each with the same first letter (capital if the name's is),
// at least one word different, and case alone does not count. A word that only adds or drops letters at the end does not count. Properties, [[links]] and `code` are skipped.
function rpNear(text, name, counts) {
  const want = String(name || '').trim().split(/\s+/).filter(Boolean), out = counts || new Map();
  if (!want.length || !rpNearOk(name)) return out;
  const low = want.map((w) => w.toLowerCase()), skips = rpSkips(text), toks = [], re = /[\p{L}\p{N}]+/gu; let m;
  while ((m = re.exec(text))) { const a = m.index, b = a + m[0].length; if (!skips.some(([x, y]) => a < y && b > x)) toks.push({ a, b, w: m[0] }); }
  const k = want.length, budget = rpTol(want.join(''));   // for one word this is the word's own allowance
  for (let i = 0; i + k <= toks.length; i++) {
    let ok = true, diff = false, used = 0;
    for (let j = 0; j < k && ok; j++) {
      const t = toks[i + j], w = t.w, wl = w.toLowerCase();
      if (j && !/^[^\S\n]+$/.test(text.slice(toks[i + j - 1].b, t.a))) { ok = false; break; }
      if (wl === low[j]) continue;
      const f0 = [...want[j]][0], g0 = [...w][0];
      if (f0.toLowerCase() !== g0.toLowerCase() || (f0 !== f0.toLowerCase() && g0 === g0.toLowerCase())) { ok = false; break; }
      // One word the start of the other is another form or word ("Fezziwigs", "Bell" for "Belle"), not a typo.
      const left = [...want[j]].length < 4 ? 0 : budget - used;
      if (wl.startsWith(low[j]) || low[j].startsWith(wl)) { ok = false; break; }
      const d = rpDist(wl, low[j], left);
      if (d > left) ok = false; else { diff = true; used += d; }
    }
    if (!ok || !diff) continue;
    const sp = text.slice(toks[i].a, toks[i + k - 1].b).replace(/\s+/g, ' ');
    out.set(sp, (out.get(sp) || 0) + 1);
  }
  return out;
}
// Counts from rpNear as a list, most common first, leaving out the given spellings (any case): [{ text, n }].
function rpNearList(counts, without) {
  const no = new Set((without || []).map((x) => String(x).trim().replace(/\s+/g, ' ').toLowerCase()));
  return [...counts].filter(([t]) => !no.has(t.toLowerCase())).map(([text, n]) => ({ text, n })).sort((x, y) => y.n - x.n || x.text.localeCompare(y.text));
}

module.exports = { RP_WORD, rpRegex, rpSkips, rpFind, rpDiffers, rpSnippet, rpApply, rpWikiHits, rpWikiTarget, rpWikiNameProblem, rpRestore, rpRenamed, rpCaseMatters, rpDist, rpTol, rpNearOk, rpNear, rpNearList };
