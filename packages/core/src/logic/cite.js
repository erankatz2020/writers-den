'use strict';
const { namesFor } = require('./names');
// Citations: finding @keys in text, locators, clusters, styles, and the bibliography text. Plain functions with no host.
// Moved out of src/plugin.js unchanged (phase 2 of the shared core split). refFamily sits here because the citation code
// needs it; it moves to the reference-files module when that area moves.

// ---------------------------------------------------------------------------------------------
// Citations: [@key] tags in the text (the Pandoc format, so chapters stay readable by other tools),
// looked up in the user's Zotero library through Zotero's local API (http://127.0.0.1:23119/api/,
// switched on in Zotero: Settings > Advanced > "Allow other applications on this computer to
// communicate with Zotero"). A copy of the library is kept in the plugin folder, so tags still
// resolve when Zotero is closed. Nothing leaves the computer.
// ---------------------------------------------------------------------------------------------
// A citation key: starts with a letter, digit or _, may hold : . # $ % & + ? < > ~ / - inside (Pandoc's rule).
const CITE_KEY_SRC = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_]|[:.#$%&+?<>~/-](?=[\\p{L}\\p{N}_]))*';
const CITE_IN_BRACKET = new RegExp('(^|[\\s;\\[])(-?)@(' + CITE_KEY_SRC + ')', 'gu');
const CITE_BARE = new RegExp('(?<![\\p{L}\\p{N}_@.\\]\\[`])@(' + CITE_KEY_SRC + ')', 'gu');
// Citations in one line of text: [{ from, to, bracket, keys: [{ from, to, key }] }].
// [see @smith2020, p. 12; -@jones2019] is a bracketed citation; @smith2020 alone is an author-in-text one.
function citeMatches(text) {
  const out = [], taken = [];
  const re = /\[([^[\]\n]*)\]/g;
  let m;
  while ((m = re.exec(text))) {
    const a = m.index, b = a + m[0].length;
    if (text[b] === '(' || text[b] === '[' || text[a - 1] === '[' || text[a - 1] === '!' || text[a + 1] === '^') continue;
    const keys = [];
    CITE_IN_BRACKET.lastIndex = 0;
    let k;
    while ((k = CITE_IN_BRACKET.exec(m[1]))) {
      const kf = a + 1 + k.index + k[1].length + k[2].length;
      keys.push({ from: kf, to: kf + 1 + k[3].length, key: k[3] });
    }
    if (!keys.length) continue;
    out.push({ from: a, to: b, bracket: true, keys });
    taken.push([a, b]);
  }
  CITE_BARE.lastIndex = 0;
  while ((m = CITE_BARE.exec(text))) {
    const a = m.index, b = a + m[0].length;
    if (taken.some(([x, y]) => a >= x && a < y)) continue;
    out.push({ from: a, to: b, bracket: false, keys: [{ from: a, to: b, key: m[1] }] });
  }
  return out.sort((x, y) => x.from - y.from);
}
// One Zotero item (local API JSON) reduced to what the plugin needs.
function zotCompact(it) {
  const d = it.data || {}, m = it.meta || {}, lib = it.library || {};
  let ck = d.citationKey || '';
  if (!ck && d.extra) { const x = /^\s*Citation Key:\s*(\S+)/mi.exec(d.extra); if (x) ck = x[1]; }
  const cr = d.creators || [];
  let who = cr.filter((c) => c.creatorType === 'author');
  if (!who.length) who = cr.filter((c) => c.creatorType === 'editor');
  if (!who.length) who = cr;
  const y = /\d{4}/.exec(m.parsedDate || d.date || '');
  return {
    k: it.key || d.key, lib: lib.type === 'group' ? 'groups/' + lib.id : 'users/0', libId: lib.id || 0,
    ck, t: d.title || d.caseName || d.nameOfAct || d.subject || '',
    a: who.map((c) => c.lastName ? { l: c.lastName, f: c.firstName || '' } : { l: c.name || '' }).filter((c) => c.l),
    ed: who.length && who[0].creatorType === 'editor', y: y ? y[0] : '', ty: d.itemType || '',
    pub: d.publicationTitle || d.bookTitle || d.proceedingsTitle || d.websiteTitle || d.university || d.publisher || '',
  };
}
// The sources that match what was typed (author, year, title, publication or key; every word must be there), best first.
// With nothing typed: the ones used lately, then the rest.
function citeSearch(items, q, keyOf, recent, limit) {
  const hay = (it) => it._h || (it._h = [(it.a || []).map((a) => a.l + ' ' + (a.f || '')).join(' '), it.y, it.t, it.pub, keyOf(it)].join(' ').toLowerCase());
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) {
    const byId = new Map(items.map((x) => [x.lib + ':' + x.k, x]));
    const first = (recent || []).map((id) => byId.get(id)).filter(Boolean), seen = new Set(first);
    return first.concat(items.filter((x) => !seen.has(x)).slice(0, Math.max(0, limit - first.length)));
  }
  const out = [];
  for (const it of items) {
    const h = hay(it);
    if (!words.every((w) => h.includes(w))) continue;
    const lead = ((it.a && it.a[0] && it.a[0].l) || '').toLowerCase();
    out.push({ it, s: (lead.startsWith(words[0]) ? 2 : 0) + (String(it.y) === words[words.length - 1] ? 1 : 0) });
    if (out.length > 2000) break;
  }
  return out.sort((x, y) => y.s - x.s).slice(0, limit).map((x) => x.it);
}
// "Smith, 2020", "Smith & Jones, 2020", "Smith et al., 2020" (for the picker and the hover card; not a citation style).
function citeShort(it) {
  const a = it.a || [];
  const who = !a.length ? (it.t || '?').split(/\s+/).slice(0, 3).join(' ') : a.length === 1 ? a[0].l : a.length === 2 ? a[0].l + ' & ' + a[1].l : a[0].l + ' et al.';
  return who + ', ' + (it.y || 'n.d.');
}
// What the user typed in a bubble as a page: "12" or "12-15" becomes "p. 12" / "pp. 12-15"; anything else is kept.
function citeLocator(s) {
  s = String(s || '').trim();
  if (/^\d+$/.test(s)) return 'p. ' + s;
  if (/^\d+\s*[-–]\s*\d+$/.test(s)) return 'pp. ' + s.replace(/\s*[-–]\s*/, '–');
  return s;
}
// Zotero's formatted citation (HTML) as plain text.
function citeText(html) {
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(html || '').replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ent[n.toLowerCase()] || m).replace(/\s+/g, ' ').trim();
}
// The sources inside one bracketed citation: "see @a, p. 12; -@b" -> [{ prefix: 'see ', suppress, key, loc }].
function citeParse(inner) {
  const out = [];
  for (const seg of String(inner).split(';')) {
    const m = new RegExp('^(.*?)(-?)@(' + CITE_KEY_SRC + ')(.*)$', 'su').exec(seg.replace(/^\s+/, ''));
    if (!m) { if (out.length && seg.trim()) out[out.length - 1].loc += (out[out.length - 1].loc ? '; ' : '') + seg.trim(); continue; }
    out.push({ prefix: m[1], suppress: m[2] === '-', key: m[3], loc: m[4].replace(/^\s*,\s*/, '').trim() });
  }
  return out;
}
// Back to text: [see @a, p. 12; @b]
function citeRebuild(parts) {
  return '[' + parts.map((p) => (p.prefix || '') + (p.suppress ? '-' : '') + '@' + p.key + (p.loc ? ', ' + p.loc : '')).join('; ') + ']';
}
// The citation as the reader will see it, from each source's citation in the chosen style (e.g. "(Katz et al., 2026)").
// parts: [{ single, prefix, suppress, loc }]. Narrative (@key in the sentence): "Katz et al. (2026)".
function citeCluster(parts, narrative) {
  let open = '', close = '', dot = false;
  const inners = parts.map((p) => {
    const m = /^([([])([\s\S]*)([)\]])$/.exec(p.single.trim());
    if (m && !open) { open = m[1]; close = m[3]; }
    let inner = m ? m[2] : p.single.trim();
    if (!m && /\.$/.test(inner)) { inner = inner.slice(0, -1); dot = true; }
    if (narrative) {
      const k = inner.lastIndexOf(', ');
      if (k > 0) return inner.slice(0, k) + ' (' + inner.slice(k + 2) + (p.loc ? ', ' + p.loc : '') + ')';
      return inner + (p.loc ? ' (' + p.loc + ')' : '');
    }
    if (p.suppress) { const k = inner.lastIndexOf(', '); if (k > 0) inner = inner.slice(k + 2); }
    return (p.prefix ? p.prefix.trim() + ' ' : '') + inner + (p.loc ? ', ' + p.loc : '');
  });
  if (narrative) return inners.join(', ') + (dot ? '.' : '');
  return open + inners.join('; ') + close + (dot ? '.' : '');
}
// Several sources in IEEE: each number in its own brackets, "[2], [1]" (other styles join them inside one pair).
function citeJoin(parts, narrative, style) {
  if (!narrative && parts.length > 1 && refFamily(style) === 'ieee' && parts.every((p) => /^\[\d+\]$/.test(p.single.trim()))) return parts.map((p) => citeCluster([p], false)).join(', ');
  return citeCluster(parts, narrative);
}
// A page cited in a footnote style (Chicago notes): the page takes the place of the source's page range
// ("…(2020): 455–470." -> "…(2020): 460."), or follows a book's publication details ("…1969), 12.").
// Returns [note, locator left to add]; anything but a page is left to add as before.
function citeNotePage(single, loc) {
  const lp = citeLocParts(loc);
  if (lp.label !== 'page') return [single, loc];
  const s = String(single);
  if (/([:,] )[\dIVXLCivxlc]+\s*[–-]\s*[\dIVXLCivxlc]+(\.?)$/.test(s)) return [s.replace(/([:,] )[\dIVXLCivxlc]+\s*[–-]\s*[\dIVXLCivxlc]+(\.?)$/, '$1' + lp.locator + '$2'), ''];
  if (/\)\.$/.test(s)) return [s.slice(0, -1) + ', ' + lp.locator + '.', ''];
  return [single, loc];
}
// Citation styles to offer (Zotero style IDs). Any other style from zotero.org/styles can be typed in.
const CITE_STYLES = [
  ['apa', 'APA, 7th edition'], ['modern-language-association', 'MLA, 9th edition'],
  ['chicago-author-date', 'Chicago, author-date'], ['chicago-notes-bibliography', 'Chicago, notes and bibliography (footnotes)'],
  ['harvard-cite-them-right', 'Harvard (Cite Them Right)'], ['american-sociological-association', 'ASA (American Sociological Association)'],
  ['american-medical-association', 'AMA (American Medical Association)'], ['ieee', 'IEEE'], ['nature', 'Nature'],
];
// A key for an item that has none in Zotero: lastname + year (+ a, b, ...), like Better BibTeX's default.
function citeMakeKey(it, taken) {
  const word = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  let base = word(it.a && it.a[0] ? it.a[0].l : '') || word(String(it.t || '').split(/\s+/)[0]) || 'ref';
  base = base.toLowerCase() + (it.y || '');
  if (!/^[\p{L}\p{N}_]/u.test(base)) base = 'ref' + base;
  let key = base, n = 0;
  while (taken(key)) key = base + String.fromCharCode(97 + (n++ % 26)) + (n > 26 ? Math.floor(n / 26) : '');
  return key;
}

// ---- formatting a source from a file in a style (Zotero formats its own sources) ----
// The common families: author-date (APA, Harvard, Chicago, ASA), MLA, footnotes (Chicago notes), numbered (IEEE, AMA, Vancouver, Nature).
function refFamily(style) {
  const s = String(style || '').toLowerCase();
  if (citeIsNoteStyle(s)) return 'note';
  if (/ieee/.test(s)) return 'ieee';
  if (/vancouver|medical|nature|numeric|bmj|lancet|plos|nlm|american-chemical/.test(s)) return 'num';
  if (/modern-language|^mla/.test(s)) return 'mla';
  if (/harvard|cite-them-right/.test(s)) return 'harvard';
  if (/chicago|sociological|turabian|^asa/.test(s)) return 'chicago';
  return 'apa';
}

// Is this a footnote style (citations go in footnotes)? Zotero does not say, so go by the style's name.
function citeIsNoteStyle(style) { return /(^|-)notes?(-|$)/.test(String(style)) || ['oscola', 'modern-humanities-research-association', 'mhra'].includes(String(style)); }

// ---- citations in the compiled book (export and the Manuscript Preview) ----
// Zotero's bibliography entry (HTML) as markdown: italics and bold kept, the number of a numbered style left out.
function citeBibMd(html) {
  return citeText(String(html || '').replace(/<div class="csl-left-margin">[\s\S]*?<\/div>/g, '')
    .replace(/<\/?(i|em)(\s[^>]*)?>/g, '*').replace(/<\/?(b|strong)(\s[^>]*)?>/g, '**')).replace(/\*\s+\*/g, ' ');
}
// A plain entry when Zotero can't format it: Last, F., & Last, F. (Year). *Title*. Publication.
function citeFallbackBib(it) {
  const a = (it.a || []).map((x) => x.f ? x.l + ', ' + x.f.split(/[\s-]+/).filter(Boolean).map((w) => w[0] + '.').join(' ') : x.l);
  const who = a.length > 1 ? a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1] : a[0] || '';
  return (who ? who + ' ' : '') + '(' + (it.y || 'n.d.') + '). *' + (it.t || 'Untitled') + '*.' + (it.pub ? ' ' + it.pub + '.' : '');
}
// lang: the book's language. (Without one, a right-to-left book is taken to be Hebrew.)
function citeRefTitle(style, rtl, lang) {
  const n = namesFor(lang || (rtl ? 'he' : 'en'));
  return style === 'modern-language-association' ? n.works : /^chicago-notes/.test(style) ? n.bib : n.refs;
}
// CSL-JSON for one item from the local API's include=csljson (a string or an array).
function citeCslOf(v) {
  try { const j = typeof v === 'string' ? JSON.parse(v) : v; const it = Array.isArray(j) ? j[0] : j && j.items ? j.items[0] : j; return it && typeof it === 'object' ? it : null; } catch { return null; }
}
// "p. 12" -> { label: 'page', locator: '12' }; anything not a known locator stays as a suffix.
function citeLocParts(loc) {
  loc = String(loc || '').trim();
  if (!loc) return {};
  const labels = [[/^(pp?\.?|pages?)\s*/i, 'page'], [/^(chap\.?|chapters?|ch\.)\s*/i, 'chapter'], [/^(sec\.?|sections?|§)\s*/i, 'section'], [/^(fig\.?|figures?)\s*/i, 'figure'], [/^(vol\.?|volumes?)\s*/i, 'volume'], [/^(para\.?|paragraphs?|¶)\s*/i, 'paragraph']];
  for (const [re, label] of labels) if (re.test(loc)) { const rest = loc.replace(re, ''); if (/^[\d\s–,-]+[a-z]?$/i.test(rest)) return { label, locator: rest.trim() }; }
  if (/^[\d\s–,-]+$/.test(loc)) return { label: 'page', locator: loc };
  return { suffix: loc };
}
// The citations in markdown text, in reading order: [[src, narrative]].
function citeScan(md) {
  const out = [];
  let fence = false;
  for (const line of String(md).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence && line.includes('@')) for (const c of citeMatches(line)) out.push([line.slice(c.from, c.to), !c.bracket]);
  }
  return out;
}
// Each citation in markdown text replaced by its text from look(src, narrative) (null keeps the tag). Code blocks are left alone.
function citeReplaceText(md, look) {
  let fence = false;
  return String(md).split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence || !line.includes('@')) return line;
    let out = line;
    for (const c of citeMatches(line).reverse()) {
      const t = look(line.slice(c.from, c.to), !c.bracket);
      if (t !== null && t !== undefined) out = out.slice(0, c.from) + t + out.slice(c.to);
    }
    return out;
  }).join('\n');
}

// What the caret is typing a citation key for, in the text before it: { query, bracket } or null. As in a note after [@ or
// ;@, and also after an @ that starts a word, where the query ends at a space (so an e-mail address or prose opens nothing).
function citeTrigger(before) {
  let m = /(?:\[|;[ \t]*)@([^\][;@\n]*)$/.exec(before);
  if (m) return { query: m[1], bracket: true };
  m = /(?:^|[\s([])@([^\][;@\s]*)$/.exec(before);
  return m ? { query: m[1], bracket: false } : null;
}

module.exports = { citeTrigger, CITE_BARE, CITE_IN_BRACKET, CITE_KEY_SRC, CITE_STYLES, citeBibMd, citeCluster, citeCslOf, citeFallbackBib, citeIsNoteStyle, citeJoin, citeLocParts, citeLocator, citeMakeKey, citeMatches, citeNotePage, citeParse, citeRebuild, citeRefTitle, citeReplaceText, citeScan, citeSearch, citeShort, citeText, refFamily, zotCompact };
