'use strict';
const { nameKey, namePattern, prefixFor, prefixOk } = require('./name-match');
// Wiki: categories, names and aliases, templates, and the finder for names in the chapters that have no entry yet.
// Plain functions with no host. Moved out of src/plugin.js unchanged (phase 2 of the shared core split).

// ---------------------------------------------------------------------------------------------
// Wiki tab: the story bible of one project. An index on the left (entries = notes with
// type: wiki, categories = subfolders of the project's Wiki folder, drag to move) and the
// selected entry on the right. Everything lives in the notes: title = file name, aliases and
// quick facts = frontmatter, body = plain markdown.
// ---------------------------------------------------------------------------------------------
// ---- Wiki categories ----
// A wiki entry's category is the property wiki-category in its note (character, location, event, object, group, term,
// or any name the writer makes up). Older wikis used folders: an entry with no wiki-category takes the category of the
// folder it sits in (the first folder under the project's Wiki folder). A wiki-category that is present but empty
// means "no category", even in a folder.
const WK_CAT_PROP = 'wiki-category';
const WK_CATS = [['character', 'Character', 'Characters'], ['location', 'Location', 'Locations'], ['event', 'Event', 'Events'], ['object', 'Object', 'Objects'], ['group', 'Group', 'Groups'], ['term', 'Term', 'Terms']];
// Other names for the built-in categories, in a property or as a folder name (lower case).
const WK_ALIASES = {
  character: ['characters', 'person', 'people', 'דמות', 'דמויות'],
  location: ['locations', 'place', 'places', 'מקום', 'מקומות'],
  event: ['events', 'אירוע', 'אירועים'],
  object: ['objects', 'item', 'items', 'חפץ', 'חפצים'],
  group: ['groups', 'organization', 'organizations', 'faction', 'factions', 'קבוצה', 'קבוצות'],
  term: ['terms', 'concept', 'concepts', 'מונח', 'מונחים'],
};
// A category name as a key: trimmed and lower case, with the other names of a built-in category turned into it.
function wkKey(v) {
  const k = String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toLowerCase();
  for (const [id] of WK_CATS) if (k === id || WK_ALIASES[id].includes(k)) return id;
  return k;
}
const wkIsBuiltin = (key) => WK_CATS.some((c) => c[0] === key);
function wkLabel(key, plural) {
  const c = WK_CATS.find((x) => x[0] === key);
  if (c) return plural ? c[2] : c[1];
  return key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Uncategorized';
}
// The category a note has: { key, source }. source is 'property', 'folder', or '' (none). fm: the note's properties.
function wkCategoryOf(fm, projectPath, path) {
  if (fm && Object.prototype.hasOwnProperty.call(fm, WK_CAT_PROP)) {
    const v = fm[WK_CAT_PROP];
    return { key: typeof v === 'string' || typeof v === 'number' ? wkKey(v) : '', source: 'property' };
  }
  const dirs = String(path).slice(String(projectPath).length + 1).split('/').slice(0, -1);
  if (dirs[0] === 'Wiki') dirs.shift();
  const key = dirs.length ? wkKey(dirs[0]) : '';
  return { key, source: key ? 'folder' : '' };
}
// Entries ([{ key, ... }]) in groups: the built-in categories first (in their order), then the writer's own by name, then no category.
function wkGroups(items) {
  const by = new Map();
  for (const it of items) { if (!by.has(it.key)) by.set(it.key, { key: it.key, label: wkLabel(it.key, true), items: [] }); by.get(it.key).items.push(it); }
  const rank = (g) => (g.key === '' ? 2 : wkIsBuiltin(g.key) ? 0 : 1);
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? WK_CATS.findIndex((c) => c[0] === a.key) - WK_CATS.findIndex((c) => c[0] === b.key) : a.label.localeCompare(b.label)));
}
// The categories to offer in a menu: every built-in one, then the writer's own that notes use: [[key, label]].
function wkOptions(usedKeys) {
  const custom = [...new Set(usedKeys || [])].filter((k) => k && !wkIsBuiltin(k)).sort((a, b) => a.localeCompare(b));
  return WK_CATS.map((c) => [c[0], c[1]]).concat(custom.map((k) => [k, wkLabel(k)]));
}
// A template from the settings as a note's body: '' when there is none, otherwise ending in a newline.
function wkTemplateText(t) { return typeof t === 'string' && t.trim() ? t.replace(/\r\n?/g, '\n').replace(/\n*$/, '\n') : ''; }
// The categories the settings offer a template box for: the built-in ones, then every other one the writer made or gave a template, then No category.
function wkTemplateCats(extra) {
  return wkOptions(extra).concat([['', 'No category']]);
}
// What "Set wiki categories from folders" would do: the entries with a folder category and no property. list: [{ key, source, ... }].
function wkPlan(list) { return list.filter((x) => x.source === 'folder' && x.key); }
// A category as YAML: plain when that is safe, quoted otherwise.
function wkYamlValue(v) { return /^[\p{L}][\p{L}\p{N} _-]*$/u.test(v) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(v) ? v : JSON.stringify(v); }

// A character's name in parts: "Momo Kiki" gives Momo and Kiki, so each is underlined on its own. Left out: single words,
// initials and titles ("J.", "Dr."), and particles ("van", "de", "בן") that would underline ordinary text.
const WK_PARTICLES = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'di', 'da', 'du', 'la', 'le', 'al', 'el', 'bin', 'ibn', 'abu', 'of', 'the', 'בן', 'בר', 'בת', 'אבו', 'אל', 'דה',
  'بن', 'ابن', 'بنت', 'أبو', 'ابو', 'أبي', 'أم', 'آل', 'ال', 'عبد', 'الله', 'des', 'dos', 'das', 'do', 'af', 'av', 'zu', 'zur', 'ten', 'ter', 'y', 'e']);
function wkNameParts(name) {
  const words = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean), out = [];
  if (words.length < 2) return out;
  for (const w0 of words) {
    const w = w0.replace(/^[("'“‘]+|[)"'”’,;:!?]+$/g, '');
    if (w.length < 2 || w.endsWith('.') || WK_PARTICLES.has(w.toLowerCase())) continue;
    if (w[0] === w[0].toLowerCase() && w[0] !== w[0].toUpperCase()) continue;   // a lower-case word in a Latin name is a particle
    if (!out.some((x) => x.toLowerCase() === w.toLowerCase())) out.push(w);
  }
  return out;
}
// The parts to add as aliases: not already aliases of this entry, and not a name or alias of another entry (two Danas stay apart).
function wkAliasesToAdd(name, have, taken) {
  const h = new Set((have || []).map((x) => String(x).trim().toLowerCase())), t = taken || new Set();
  return wkNameParts(name).filter((x) => !h.has(x.toLowerCase()) && !t.has(x.toLowerCase()));
}

// ---- Wiki hints: names that appear in the chapters but have no wiki entry ----
// No AI: a name is a run of capitalised words (up to four) that the text never writes in lower case, seen often enough. A single
// word also has to turn up somewhere other than the start of a sentence, where every word is capitalised. Writing without capitals
// (Hebrew, Arabic) gives nothing here; the timeline's own characters and locations cover that.
const WK_NOT_NAMES = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'mr', 'mrs', 'ms', 'dr', 'sir', 'madam', 'god', 'christmas', 'english', 'chapter']);
const ELISION = /^(?:l|d|j|m|n|s|t|c|qu|jusqu|lorsqu|puisqu|dell|all|dall|nell|sull|un|quell)['’](?=\p{Lu})/u;
function wkFindNames(texts, knownNames, opts) {
  const o = opts || {}, minOne = o.minOne || 3, minMany = o.minMany || 2, limit = o.limit || 60;
  const WORD = /\p{L}[\p{L}'’-]*/gu, SENT = /[.!?…:;"“”‘«»(—–-]/, lower = new Set(), midCap = new Set(), docs = [];
  // pass 1: every word, whether it opens a sentence, the words the text writes in lower case, the capitalised words met mid-sentence
  for (const text of texts) {
    const t = String(text), words = [];
    for (const m of t.matchAll(WORD)) {
      // "Gloria's" counts as Gloria; a contraction ("I'd", "I've", "Don't") is never a name
      // a small word joined on by an apostrophe is not part of the name: "d'Anna", "l'Italia", "dell'Arno" (but D'Angelo, O'Brien are names)
      const raw = m[0].replace(/['’-]+$/, ''), el = (ELISION.exec(raw) || [''])[0].length, at = m.index + el, w = raw.slice(el).replace(/['’]s$/i, ''), pre = t.slice(0, m.index).replace(/[ \t\u00a0*_#>]+$/, '');
      const contraction = /['’](d|ve|ll|re|m|t)$/i.test(raw);
      const start = pre === '' || /\n$/.test(pre) || SENT.test(pre[pre.length - 1]);
      if (/^\p{Ll}/u.test(w)) lower.add(w.toLowerCase()); else if (/^\p{Lu}/u.test(w) && (!start || el)) midCap.add(w.toLowerCase());
      words.push({ w, a: at, b: at + w.length, start: start && !el, contraction });
    }
    docs.push({ t, words });
  }
  const known = new Set([...knownNames].map((n) => String(n).toLowerCase())), knownWords = new Set();
  for (const n of known) for (const w of n.split(/\s+/)) knownWords.add(w);
  const seen = new Map();
  // pass 2: runs of capitalised words; a word that opens a sentence only counts as part of a name if it is a capitalised name elsewhere ("Then Avi" is Avi)
  for (const { t, words } of docs) {
    let i = 0;
    while (i < words.length) {
      if (!/^\p{Lu}/u.test(words[i].w)) { i++; continue; }
      let j = i;
      while (j + 1 < words.length && /^\p{Lu}/u.test(words[j + 1].w) && /^[ \u00a0]$/.test(t.slice(words[j].b, words[j + 1].a))) j++;
      const bad = (k) => { const l = words[k].w.toLowerCase(); return words[k].contraction || lower.has(l) || WK_NOT_NAMES.has(l) || words[k].w.length < 2 || (words[k].start && !midCap.has(l)); };
      let from = i, to = j;
      while (from <= to && bad(from)) from++;
      while (to >= from && bad(to)) to--;
      if (from <= to && to - from < 4) {
        const name = words.slice(from, to + 1).map((x) => x.w).join(' '), key = name.toLowerCase(), r = seen.get(key) || { name, count: 0, mid: 0, words: to - from + 1 };
        r.count++; if (!words[from].start) r.mid++;
        seen.set(key, r);
      }
      i = j + 1;
    }
  }
  const out = [];
  for (const [key, r] of seen) {
    if (known.has(key) || key.split(' ').every((w) => knownWords.has(w))) continue;
    if (r.words === 1 ? r.count < minOne || r.mid < 1 : r.count < minMany) continue;
    out.push({ name: r.name, count: r.count });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

const WK_RESERVED = new Set(['type', 'aliases', 'alias', 'tags', 'description', 'cssclasses', 'detect', 'flag', 'target', 'favorite', 'created', WK_CAT_PROP, 'timeline-id']);

// Underline colors for wiki names in the text: by category (the same six hues as the timeline palette), or by the timeline's colors.
const WK_CAT_COLORS = { character: '#e0a04f', location: '#6aa6e8', event: '#b08ae0', object: '#5fbf7f', group: '#e07a78', term: '#4fc1c0' };
function wkCatColor(key) {
  if (!key) return null;
  if (WK_CAT_COLORS[key]) return WK_CAT_COLORS[key];
  const spare = ['#e58ac0', '#c2b84f', '#c9a27a', '#a3abb6'];
  let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return spare[h % spare.length];
}

// Wiki underline: the pattern for each name (and alias), and where they appear in a line. Hebrew and Arabic names also match
// with the small words written onto their front ("למרה", "وليلى"), and with or without vowel marks: see name-match.js.
// Look a matched text up with nameKey. Skips [[links]] and `code`.
// A name written with capitals is not found in the same words in small letters: "the cheapest place" is not the entry "Place",
// and "The place was empty" is not "The Place". A name or alias the writer wrote in small letters is found either way, and so
// are names in writing that has no capitals.
const WK_ARTICLES = new Set(['the', 'a', 'an', 'le', 'la', 'les', 'el', 'los', 'las', 'il', 'lo', 'gli', 'der', 'die', 'das', 'o', 'os', 'as']);
const hasCapital = (w) => /\p{Lu}/u.test(w);
const spelled = (s) => nameKey(s).replace(/\s+/g, ' ');
// The places in a name of the words whose capital tells it from everyday words; its article does not count, unless it is all there is.
function capitalWords(name) {
  const words = String(name).trim().split(/\s+/), all = words.map((w, i) => i).filter((i) => hasCapital(words[i]));
  const own = all.filter((i) => !WK_ARTICLES.has(words[i].toLowerCase()));
  return own.length ? own : all;
}
function wikiRegexes(names) {
  const byPrefix = new Map(), caps = new Map();
  for (const n of names) { const k = spelled(n), c = capitalWords(n); caps.set(k, c.length && (!caps.has(k) || caps.get(k).length) ? c : []); }
  for (const n of names.slice().sort((a, b) => b.length - a.length)) { const p = prefixFor(n); byPrefix.set(p, (byPrefix.get(p) || []).concat(namePattern(n))); }
  const regs = [...byPrefix].map(([p, list]) => new RegExp('(?<![\\p{L}\\p{N}\\p{M}\\u200C])(' + p + ')(' + list.join('|') + ')(?![\\p{L}\\p{N}\\p{M}])', 'giu'));
  regs.caps = caps;
  return regs;
}
// Whether a matched text is written like the name, and not as everyday words.
function writtenAsName(found, caps) {
  const at = caps && caps.get(spelled(found));
  if (!at || !at.length) return true;
  const words = found.split(/\s+/);
  return at.some((i) => hasCapital(words[i] || ''));
}
// Every [from, to, matchedText] for the wiki names in a line, skipping [[links]] and `code`.
function wikiMatches(text, regs) {
  const skip = []; let m;
  const sk = /\[\[[^\]]*\]\]|`[^`]*`/g;
  while ((m = sk.exec(text))) skip.push([m.index, m.index + m[0].length]);
  const out = [];
  for (const re of regs) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const from = m.index + m[1].length, to = from + m[2].length;
      if (prefixOk(m[1], text) && writtenAsName(m[2], regs.caps) && !skip.some(([a, b]) => from < b && to > a)) out.push([from, to, m[2]]);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  return out;
}

module.exports = { wikiMatches, wikiRegexes, WK_ALIASES, WK_CATS, WK_CAT_COLORS, WK_CAT_PROP, WK_NOT_NAMES, WK_PARTICLES, WK_RESERVED, wkAliasesToAdd, wkCatColor, wkCategoryOf, nameKey, wkFindNames, wkGroups, wkIsBuiltin, wkKey, wkLabel, wkNameParts, wkOptions, wkPlan, wkTemplateCats, wkTemplateText, wkYamlValue };
