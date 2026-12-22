'use strict';
// Citations for a whole book, in the core: each [@key] turned into the formatted citation and the reference list, in the
// chosen style; the note that says which citations had no source (with a guess at the key meant); and where sources are
// looked up, in words. Moved out of src/plugin.js (loader cleanup, part 3). The plugin's methods of the same names call
// these. The sources themselves (the reference file, Zotero) stay behind host.cite.
const { exInline, exIsRtl, exStrip } = require('../logic/export');
const { citeScan, citeParse, citeText, citeBibMd, citeCslOf, citeShort, citeLocParts, citeLocator, citeNotePage, citeCluster, citeIsNoteStyle, citeReplaceText, citeJoin, citeFallbackBib, citeRefTitle } = require('../logic/cite');
const { refFormat, refPlain } = require('../logic/refs');

function createCiteBook(host) {
  async function citeBook(texts, style, opt) {
    opt = opt || {};
    if (!host.cite.loaded() && host.cite.usesZotero()) await host.cite.sync(true);
    const byId = new Map(host.cite.all().map((x) => [x.lib + ':' + x.k, x]));
    const order = [], seen = new Set(), missing = new Set();
    for (const t of texts.concat((opt.notes || []).map((n) => n.md))) for (const [src, narr] of citeScan(exStrip(t))) {
      const keys = narr ? [src.slice(1)] : citeParse(src.slice(1, -1)).map((p) => p.key);
      for (const k of keys) {
        const it = host.cite.item(k);
        if (!it) { if (!narr) missing.add(k); continue; }
        const id = it.lib + ':' + it.k;
        if (!seen.has(id)) { seen.add(id); order.push(id); }
      }
    }
    if (!order.length && !missing.size) return null;
    const data = new Map();
    let offline = false;
    const byLib = new Map();
    for (const id of order) {
      const i = id.lastIndexOf(':'), lib = id.slice(0, i);
      // A source from the reference file is formatted here; Zotero formats its own.
      if (lib === 'file') { const f = refFormat(byId.get(id), style); data.set(id, { cit: refPlain(f.cit), citMd: f.cit, bib: '', bibMd: f.bib, csl: null }); continue; }
      if (!byLib.has(lib)) byLib.set(lib, []);
      byLib.get(lib).push(id.slice(i + 1));
    }
    for (const [lib, keys] of byLib) for (let i = 0; i < keys.length; i += 50) {
      const part = keys.slice(i, i + 50);
      try {
        const r = await host.cite.zotGet(lib + '/items?itemKey=' + part.join(',') + '&include=citation,bib' + (opt.fields ? ',csljson' : '') + '&style=' + encodeURIComponent(style) + '&limit=50');
        for (const x of r.json() || []) if (x && x.key) data.set(lib + ':' + x.key, { cit: citeText(x.citation), citMd: citeBibMd(x.citation), bib: x.bib || '', csl: citeCslOf(x.csljson) });
      } catch { offline = true; }
    }
    const numeric = order.length > 0 && order.every((id) => data.has(id) && /^[([]?\s*\d+\s*[)\]]?$/.test(data.get(id).cit));
    const num = new Map(order.map((id, i) => [id, i + 1]));
    const single = (it) => {
      const id = it.lib + ':' + it.k, d = data.get(id);
      if (!d || !d.cit) return '(' + citeShort(it) + ')';
      return numeric ? d.cit.replace(/\d+/, String(num.get(id))) : d.cit;
    };
    // For Word: live Zotero citations (fields Zotero's Word add-on picks up on Refresh), when Zotero gave us every source.
    const live = !!opt.fields && !offline && order.length > 0 && order.every((id) => data.has(id) && data.get(id).csl);
    const fields = [];
    const esc = (t) => t.replace(/([*_])/g, '\\$1');
    const field = (parts, text) => {
      const items = parts.map((p) => {
        const it = host.cite.item(p.key), id = it.lib + ':' + it.k;
        const x = { id: num.get(id), uris: [(it.lib === 'users/0' ? 'http://zotero.org/users/local/writersden' : 'http://zotero.org/' + it.lib) + '/items/' + it.k], itemData: data.get(id).csl };
        const lp = citeLocParts(p.loc);
        if (lp.locator) { x.locator = lp.locator; x.label = lp.label; }
        if (lp.suffix) x.suffix = lp.suffix;
        if (p.prefix && p.prefix.trim()) x.prefix = p.prefix.trim();
        if (p.suppress) x['suppress-author'] = true;
        return x;
      });
      const json = { citationID: Math.random().toString(36).slice(2, 10), properties: { formattedCitation: text, plainCitation: text, noteIndex: 0 }, citationItems: items, schema: 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json' };
      fields.push({ json, text });
      return '\uE120' + (fields.length - 1) + '\uE121';
    };
    // Footnote styles (Chicago notes…): a citation in the text becomes a footnote; inside a footnote it stays in the text.
    const notes = opt.notes || [], noteStyle = citeIsNoteStyle(style), citeNotes = new Set();
    const namesOf = (it) => { const a = it.a || []; return a.length === 1 ? a[0].l : a.length === 2 ? a[0].l + ' and ' + a[1].l : a.length ? a[0].l + ' et al.' : it.t; };
    const look = (src, narr, inNote) => {
      const parts = narr ? [{ prefix: '', suppress: false, key: src.slice(1), loc: '' }] : citeParse(src.slice(1, -1));
      if (!parts.length || parts.some((p) => !host.cite.item(p.key))) return null;
      for (const p of parts) { p.single = single(host.cite.item(p.key)); if (/^\s*[\d–-]+\s*$/.test(p.loc)) p.loc = citeLocator(p.loc); }
      if (noteStyle) {
        // In a note the citation keeps its italics (titles); inside a footnote the writer's own full stop follows it.
        // A cited page replaces the page range in the note (left to Zotero for live Word citations).
        const pageIn = (p) => { [p.single, p.loc] = citeNotePage(p.single, p.loc); return p; };
        let text = citeCluster(parts, false);
        if (!live) {
          const mdParts = parts.map((p) => { const it = host.cite.item(p.key), d = data.get(it.lib + ':' + it.k); return pageIn(Object.assign({}, p, { single: d && d.citMd ? d.citMd : esc(p.single) })); });
          text = citeCluster(mdParts, false);
        }
        if (inNote) text = text.replace(/\.$/, '');
        const body = live ? field(parts, inNote ? citeCluster(parts, false).replace(/\.$/, '') : text) : text;
        if (inNote) return body;
        notes.push({ md: body }); citeNotes.add(notes.length - 1);
        return (narr ? esc(namesOf(host.cite.item(parts[0].key))) : '') + '' + (notes.length - 1) + '';
      }
      if (live) {
        if (!narr) return field(parts, citeCluster(parts, false));
        // Author in the sentence: the name as plain text, then a citation without the author, e.g. Katz et al. (2026).
        const one = Object.assign({}, parts[0], { suppress: !numeric });
        return esc(namesOf(host.cite.item(parts[0].key))) + ' ' + field([one], numeric ? one.single : citeCluster([one], false));
      }
      if (narr && numeric) return esc(namesOf(host.cite.item(parts[0].key)) + ' ' + parts[0].single);
      return esc(citeJoin(parts, narr, style));
    };
    const mdNotes = notes.length;
    for (let i = 0; i < mdNotes; i++) notes[i].md = citeReplaceText(notes[i].md, (a, n) => look(a, n, true));
    // A citation footnote goes after the punctuation that follows it, with no space before it ("…true.¹").
    const out = texts.map((t) => citeReplaceText(t, (a, n) => look(a, n, false))
      .replace(/[ \t]+((\d+))/g, (m0, tok, id) => (citeNotes.has(+id) ? tok : m0))
      .replace(/((\d+))([.,;:!?]+)/g, (m0, tok, id, punct) => (citeNotes.has(+id) ? punct + tok : m0)));
    let refs = order.map((id) => { const d = data.get(id), it = byId.get(id); return { n: num.get(id), md: d && d.bibMd ? d.bibMd : d && d.bib ? citeBibMd(d.bib) : citeFallbackBib(it || {}) }; }).filter((r) => r.md);
    if (numeric) refs = refs.map((r) => ({ n: r.n, md: '[' + r.n + '] ' + r.md }));
    else refs.sort((a, b) => a.md.replace(/[*\\]/g, '').localeCompare(b.md.replace(/[*\\]/g, ''), undefined, { sensitivity: 'base' }));
    const fromFile = order.some((id) => id.startsWith('file:')), fromZotero = order.some((id) => !id.startsWith('file:'));
    return { texts: out, refs: refs.map((r) => r.md), missing: Array.from(missing), offline, fields: live ? fields : null, style, noteStyle, mixed: !!opt.fields && fromFile && fromZotero };
  }
  // Where sources are looked up, in words: "your Zotero library", "your reference file (refs.bib)" or both.
  function citeSourcesName() {
    const fileName = String(host.settings.get().cite.file || '').split('/').pop();
    const file = 'your reference file' + (fileName ? ' (' + fileName + ')' : '');
    const src = host.cite.source();
    return src === 'zotero' ? 'your Zotero library' : src === 'file' ? file : 'your Zotero library or ' + file;
  }
  // Keys that look like a mistyped one: a small spelling difference, or the same name and year with another letter.
  function citeSuggest(key, max) {
    const k = String(key).toLowerCase(), out = [];
    const dist = (a, b) => {
      if (Math.abs(a.length - b.length) > 3) return 99;
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    };
    const stem = k.replace(/[a-z]$/, '');
    for (const c of host.cite.keys()) {
      const lc = c.toLowerCase(), d = lc === k ? 0 : dist(k, lc);
      const near = d <= Math.max(2, Math.floor(k.length / 5)) || (stem.length > 4 && lc.startsWith(stem));
      if (near) out.push([d, c]);
    }
    return out.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, max || 3).map((x) => x[1]);
  }
  function citeBookNote(cb) {
    if (!cb) return '';
    const bits = [];
    if (cb.missing.length) {
      const list = cb.missing.map((k) => { const s = citeSuggest(k, 1); return '@' + k + (s.length ? ' (did you mean @' + s[0] + '?)' : ''); });
      bits.push((cb.missing.length === 1 ? 'One citation has no matching source in ' : cb.missing.length + ' citations have no matching source in ') + citeSourcesName() + ', so ' + (cb.missing.length === 1 ? 'it is' : 'they are') + ' left as tags in the text: ' + list.join(', ') + '. Fix the key, or add the source and run “Citations: reload the sources”, then export again.');
    }
    if (cb.mixed) bits.push('Some sources come from your reference file, so the citations in Word are plain text, not live Zotero citations.');
    if (cb.offline) bits.push('Zotero could not be reached, so citations and references use a plain author-date form. Open Zotero and export again.');
    return bits.join(' ');
  }

  // The reference list as a last chapter of a compiled book (its heading in the book's language).
  function citeRefsChapter(cb, style, book) {
    if (!cb || !cb.refs.length) return null;
    const { rtl, lang, dir } = book, title = citeRefTitle(style, rtl, lang);
    return { title, refs: true, rtl, blocks: cb.refs.map((md) => ({ t: 'p', runs: exInline(md), rtl: exIsRtl(md, dir), ref: true })) };
  }

  return { citeBook, citeBookNote, citeRefsChapter, citeSuggest, citeSourcesName };
}

module.exports = { createCiteBook };
