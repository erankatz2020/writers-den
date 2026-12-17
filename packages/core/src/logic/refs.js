'use strict';
// Reference files (BibTeX, CSL JSON, RIS): reading them and formatting a source in a style. Plain functions with no host.
// Moved out of src/plugin.js unchanged (phase 2 of the shared core split). refFamily stays in cite.js: it needs the
// citation code's note-style check, and the citation code needs it.
const { CITE_KEY_SRC, citeMakeKey, refFamily } = require('./cite');

// ---- reference files (BibTeX, CSL JSON, RIS) for Mendeley, EndNote, JabRef… users without Zotero ----
// Each source becomes the same small record as a Zotero item (lib 'file'), plus the details a style needs (x).
const REF_EXTS = ['bib', 'json', 'ris'];
const REF_KEY_RE = new RegExp('^' + CITE_KEY_SRC + '$', 'u');
function refItem(o) {
  const a = (o.a || []).filter((n) => n && n.l), eds = (o.eds || []).filter((n) => n && n.l);
  const y = /\d{4}/.exec(String(o.y || ''));
  return {
    k: '', lib: 'file', libId: 0, ck: o.ck && REF_KEY_RE.test(o.ck) ? o.ck : '', t: refClean(o.t), a: a.length ? a : eds, ed: !a.length && eds.length > 0,
    y: y ? y[0] : '', ty: o.ty || 'other', pub: refClean(o.pub || o.publisher || ''),
    x: { pub: refClean(o.pub), eds: a.length ? eds : [], vol: refClean(o.vol), no: refClean(o.no), pp: refClean(o.pp).replace(/\s*[-–]+\s*/g, '–'),
      publisher: refClean(o.publisher), place: refClean(o.place), doi: refClean(o.doi).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, ''), url: refClean(o.url) },
  };
}
function refClean(s) { return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); }
// LaTeX in BibTeX fields: accents, special letters and commands to plain text.
const REF_ACC = { "'": '́', '`': '̀', '^': '̂', '"': '̈', '~': '̃', '=': '̄', '.': '̇', c: '̧', v: '̌', u: '̆', H: '̋', k: '̨', r: '̊' };
const REF_SPECIAL = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı' };
function refTex(s) {
  return String(s || '')
    .replace(/\\([`'^"~=.])\s*(?:\{\\?([A-Za-z])\}|\\?([A-Za-z]))/g, (m, a, b, c) => ((b || c) === 'i' ? 'i' : b || c) + REF_ACC[a])
    .replace(/\\([cvuHkr])(?:\s*\{\\?([A-Za-z])\}|\s+\\?([A-Za-z]))/g, (m, a, b, c) => (b || c) + REF_ACC[a])
    .replace(/\{\\(ss|o|O|ae|AE|oe|OE|aa|AA|l|L|i)\}|\\(ss|o|O|ae|AE|oe|OE|aa|AA|l|L|i)(?![A-Za-z])(?:\{\}|\s)?/g, (m, a, b) => REF_SPECIAL[a || b])
    .replace(/\\([&%$#_{}])/g, '$1').replace(/---/g, '—').replace(/--/g, '–').replace(/``/g, '“').replace(/''/g, '”')
    .replace(/\\(?:url|href)\s*\{([^}]*)\}(?:\s*\{[^}]*\})?/g, '$1')
    .replace(/\\[A-Za-z]+\s*/g, '').replace(/[{}]/g, '').replace(/(^|[^\\])~/g, '$1 ').normalize('NFC');
}
// Split at depth 0 of braces where re matches (re anchored at the position, sticky).
function refSplit(s, re) {
  const out = []; let d = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') d++; else if (c === '}') d--;
    else if (d === 0) { re.lastIndex = i; const m = re.exec(s); if (m && m.index === i) { out.push(s.slice(start, i)); i += m[0].length - 1; start = i + 1; } }
  }
  out.push(s.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}
// One BibTeX name: "Last, First", "First von Last", or {Corporate Name}.
function refBibName(s) {
  s = s.trim();
  if (/^\{[^{}]*\}$/.test(s)) return { l: refTex(s) };
  const parts = refSplit(s, /,/y);
  if (parts.length >= 2) return { l: refTex(parts[0]), f: refTex(parts[parts.length - 1]) };
  const w = refSplit(s, /\s+/y);
  if (w.length === 1) return { l: refTex(w[0]) };
  let j = w.findIndex((x, i) => i > 0 && i < w.length - 1 && /^[a-z]/.test(x));
  if (j < 0) j = w.length - 1;
  return { l: refTex(w.slice(j).join(' ')), f: refTex(w.slice(0, j).join(' ')) };
}
function refBibNames(s) { return s ? refSplit(s, /\s+and\s+/iy).filter((x) => !/^others$/i.test(x)).map(refBibName) : []; }
// The fields of one entry: name = {…} | "…" | 2020 | macro, joined with #.
function refBibFields(s, strings) {
  const f = {}; let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  while (i < s.length) {
    const m = /^[\s,]*([\w:.+-]+)\s*=\s*/.exec(s.slice(i));
    if (!m) break;
    i += m[0].length;
    let val = '';
    for (;;) {
      ws();
      const c = s[i];
      if (c === '{' || c === '"') {
        let d = 0, k = i;
        if (c === '{') { for (; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && --d === 0) break; } }
        else { for (k = i + 1; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}') d--; else if (s[k] === '"' && d === 0) break; } }
        val += s.slice(i + 1, k); i = k + 1;
      } else {
        const w = /^[^\s,#}]+/.exec(s.slice(i));
        if (!w) break;
        const lw = w[0].toLowerCase();
        val += Object.prototype.hasOwnProperty.call(strings, lw) ? strings[lw] : w[0]; i += w[0].length;
      }
      ws();
      if (s[i] === '#') { i++; continue; }
      break;
    }
    f[m[1].toLowerCase()] = val;
  }
  return f;
}
function refParseBib(src) {
  const out = [], strings = {};
  let i = 0;
  while ((i = src.indexOf('@', i)) >= 0) {
    const m = /^@\s*([a-zA-Z]+)\s*([{(])/.exec(src.slice(i, i + 80));
    if (!m) { i++; continue; }
    const type = m[1].toLowerCase(), paren = m[2] === '(';
    const j = i + m[0].length;
    let d = 0, k = j;
    for (; k < src.length; k++) {
      const c = src[k];
      if (c === '{') d++;
      else if (c === '}') { if (d === 0 && !paren) break; d--; }
      else if (c === ')' && d === 0 && paren) break;
    }
    const body = src.slice(j, k); i = k + 1;
    if (type === 'comment' || type === 'preamble') continue;
    if (type === 'string') { Object.assign(strings, refBibFields(body, strings)); continue; }
    const c = body.indexOf(',');
    if (c < 0) continue;
    const f = refBibFields(body.slice(c + 1), strings), t = (n) => refTex(f[n] || '');
    const ty = type === 'article' ? 'article' : ['book', 'booklet', 'mvbook', 'collection'].includes(type) ? 'book'
      : ['inbook', 'incollection', 'inproceedings', 'conference', 'inreference'].includes(type) ? 'chapter'
      : /thesis$/.test(type) ? 'thesis' : ['online', 'electronic', 'www'].includes(type) ? 'web' : ['techreport', 'report'].includes(type) ? 'report' : 'other';
    out.push(refItem({
      ck: body.slice(0, c).trim(), ty, t: t('title'), a: refBibNames(f.author), eds: refBibNames(f.editor),
      y: f.year || f.date || '', pub: t('journal') || t('journaltitle') || t('booktitle') || t('howpublished'),
      vol: t('volume'), no: t('number') || t('issue'), pp: t('pages'),
      publisher: t('publisher') || t('school') || t('institution') || t('organization'), place: t('address') || t('location'),
      doi: t('doi'), url: t('url'),
    }));
  }
  return out;
}
// CSL JSON (Zotero, Mendeley, Pandoc): an array of items, or { items: [...] }.
function refParseCsl(src) {
  let j = JSON.parse(src);
  if (j && !Array.isArray(j)) j = Array.isArray(j.items) ? j.items : [j];
  const names = (arr) => (Array.isArray(arr) ? arr : []).map((n) => n && n.family ? { l: (n['non-dropping-particle'] ? n['non-dropping-particle'] + ' ' : '') + n.family, f: n.given || '' } : { l: (n && (n.literal || n.given)) || '' });
  const year = (d) => !d ? '' : d['date-parts'] && d['date-parts'][0] ? String(d['date-parts'][0][0] || '') : String(d.raw || d.literal || d.season || '');
  return (j || []).filter((o) => o && typeof o === 'object').map((o) => {
    const type = String(o.type || '');
    const ty = /^article/.test(type) ? 'article' : type === 'book' ? 'book' : ['chapter', 'paper-conference', 'entry-encyclopedia', 'entry-dictionary', 'entry'].includes(type) ? 'chapter'
      : type === 'thesis' ? 'thesis' : ['webpage', 'post', 'post-weblog'].includes(type) ? 'web' : type === 'report' ? 'report' : 'other';
    return refItem({
      ck: o['citation-key'] || o.citationKey || (typeof o.id === 'string' ? o.id : ''), ty, t: o.title, a: names(o.author), eds: names(o.editor),
      y: year(o.issued), pub: o['container-title'], vol: o.volume, no: o.issue || o.number, pp: o.page,
      publisher: o.publisher, place: o['publisher-place'], doi: o.DOI || o.doi, url: o.URL || o.url,
    });
  });
}
// RIS (EndNote, Mendeley, RefWorks, most databases): "TY  - JOUR" … "ER  -".
function refParseRis(src) {
  const out = [];
  let cur = null, last = '';
  const done = () => {
    const g = (...tags) => { for (const t of tags) if (cur[t] && cur[t][0]) return cur[t][0]; return ''; };
    const all = (...tags) => tags.reduce((a, t) => a.concat(cur[t] || []), []);
    const name = (v) => { const k = v.indexOf(','); return k > 0 ? { l: v.slice(0, k).trim(), f: v.slice(k + 1).replace(/,.*$/, '').trim() } : { l: v.trim() }; };
    const type = g('TY');
    const ty = ['JOUR', 'JFULL', 'MGZN', 'NEWS', 'EJOUR', 'INPR'].includes(type) ? 'article' : ['BOOK', 'EBOOK', 'EDBOOK', 'WHOLE'].includes(type) ? 'book'
      : ['CHAP', 'ECHAP', 'CONF', 'CPAPER'].includes(type) ? 'chapter' : type === 'THES' ? 'thesis' : ['ELEC', 'WEB', 'BLOG'].includes(type) ? 'web' : type === 'RPRT' ? 'report' : 'other';
    const sp = g('SP'), ep = g('EP');
    const id = g('ID');
    out.push(refItem({
      ck: /\p{L}/u.test(id) ? id : '', ty, t: ty === 'book' ? g('TI', 'T1', 'BT', 'CT') : g('TI', 'T1', 'CT'),
      a: all('AU', 'A1').map(name), eds: all('ED').concat(ty === 'chapter' ? all('A2') : []).map(name),
      y: g('PY', 'Y1', 'DA'), pub: ty === 'article' ? g('JF', 'T2', 'JO', 'JA') : ty === 'book' ? g('T2') : g('T2', 'BT', 'JF', 'JO'),
      vol: g('VL'), no: g('IS', 'M1'), pp: sp + (ep && ep !== sp ? '–' + ep : ''), publisher: g('PB'), place: g('CY', 'PP'), doi: g('DO'), url: g('UR', 'L2'),
    }));
    cur = null;
  };
  for (const line of String(src).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])\s{1,2}-(?:\s(.*))?$/.exec(line);
    if (!m) { if (cur && last && line.trim()) { const a = cur[last]; a[a.length - 1] += ' ' + line.trim(); } continue; }
    const tag = m[1], v = (m[2] || '').trim();
    if (tag === 'TY') { if (cur) done(); cur = { TY: [v] }; last = ''; continue; }
    if (!cur) continue;
    if (tag === 'ER') { done(); continue; }
    (cur[tag] = cur[tag] || []).push(v); last = tag;
  }
  if (cur) done();
  return out;
}
// Read a reference file: items with a citation key each (made from name + year where the file has none).
function refParse(name, text) {
  const ext = String(name).split('.').pop().toLowerCase();
  const items = ext === 'bib' ? refParseBib(text) : ext === 'json' ? refParseCsl(text) : ext === 'ris' ? refParseRis(text) : null;
  if (!items) throw new Error('Not a .bib, .json or .ris file.');
  const seen = new Set(), out = [];
  for (const it of items) if (it.ck && !seen.has(it.ck)) { seen.add(it.ck); out.push(it); }   // a repeated key: the first one counts
  for (const it of items) if (!it.ck) { it.ck = citeMakeKey(it, (k) => seen.has(k)); seen.add(it.ck); out.push(it); }
  for (const it of out) it.k = it.ck;
  return out;
}
// Markdown without the formatting (for the citation as text).
function refPlain(md) { return String(md || '').replace(/\\([*_\\[\]])|\*/g, (m, c) => c || ''); }
// { cit, bib } as markdown (titles in *italics*). Numbered styles give (1) / [1]; the book renumbers them.
function refFormat(it, style) {
  const fam = refFamily(style), x = it.x || {}, A = it.a || [], ty = it.ty, eds = x.eds || [];
  const md = (s) => String(s || '').replace(/([*_\\[\]])/g, '\\$1');
  const ital = (s) => (s ? '*' + md(s) + '*' : '');
  const stop = (s) => (!s ? '' : /[.?!]\**[”’]?$/.test(s) ? s : s + '.');
  const list = (arr, sep, two, last) => (arr.length < 2 ? arr[0] || '' : arr.length === 2 ? arr[0] + two + arr[1] : arr.slice(0, -1).join(sep) + last + arr[arr.length - 1]);
  const ini = (f, dot) => String(f || '').split(/[\s.]+/).filter(Boolean).map((w) => w.split('-').map((p) => (p ? p[0].toUpperCase() + (dot === false ? '' : '.') : '')).join('-')).join(dot === false ? '' : ' ');
  const y = it.y || 'n.d.', title = it.t || 'Untitled', pub = x.pub || '', pp = x.pp || '';
  const shortT = title.split(/\s+/).slice(0, 4).join(' ');
  const lead = (and, etal, last) => (!A.length ? null : A.length === 1 ? A[0].l : A.length === 2 ? A[0].l + and + A[1].l : A.length < (etal || 3) ? list(A.map((n) => n.l), ', ', and, last || ',' + and) : A[0].l + ' et al.');
  const pubPlace = (sep) => [x.place, x.publisher].filter(Boolean).join(sep || ': ');
  const link = x.doi ? 'https://doi.org/' + x.doi : x.url || '';
  const q = (s, p) => '“' + md(s) + (p && !/[.?!]$/.test(s) ? p : '') + '”';   // "Title." with the punctuation inside the quotes
  const full = (n) => (n.f ? n.f + ' ' : '') + n.l;
  const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/,\s*\./g, '.').replace(/\.\.+/g, '.').replace(/\(\s*\)/g, '').trim();
  let cit = '', bib = '';
  if (fam === 'apa') {
    const au = list(A.map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l)), ', ', ', & ', ', & ') + (it.ed ? (A.length > 1 ? ' (Eds.)' : ' (Ed.)') : '');
    const auD = au && !/\.$/.test(au) ? au + '.' : au;
    const edl = list(eds.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' & ', ', & ');
    let T, R;
    if (ty === 'article') { T = stop(md(title)); R = pub ? ital(pub) + (x.vol ? ', ' + ital(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : '') + (pp ? ', ' + pp : '') + '.' : ''; }
    else if (ty === 'chapter') { T = stop(md(title)); R = 'In ' + (edl ? edl + (eds.length > 1 ? ' (Eds.), ' : ' (Ed.), ') : '') + ital(pub || 'Untitled') + (pp ? ' (pp. ' + pp + ')' : '') + '.' + (x.publisher ? ' ' + stop(md(x.publisher)) : ''); }
    else { T = stop(ital(title)); R = x.publisher ? stop(md(x.publisher)) : pub ? stop(md(pub)) : ''; }
    bib = (au ? auD + ' (' + y + '). ' + T : T + ' (' + y + ').') + ' ' + R + (link ? ' ' + link : '');
    cit = '(' + (lead(' & ') || (ty === 'book' ? ital(shortT) : q(shortT))) + ', ' + y + ')';
  } else if (fam === 'harvard') {
    const au = (A.length > 3 ? [A[0]] : A).map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l));
    const auS = list(au, ', ', ' and ', ' and ') + (A.length > 3 ? ' et al.' : '') + (it.ed ? (A.length > 1 ? ' (eds)' : ' (ed.)') : '');
    const head = (auS || ital(title)) + ' (' + y + ') ';
    const avail = link ? ' Available at: ' + link + '.' : '';
    if (ty === 'article') bib = head + '‘' + md(title) + '’, ' + [ital(pub), (x.vol ? md(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : ''), pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : ''].filter(Boolean).join(', ') + '.' + avail;
    else if (ty === 'chapter') bib = head + '‘' + md(title) + '’, in ' + (eds.length ? list(eds.map((n) => (n.f ? n.l + ', ' + ini(n.f) : n.l)), ', ', ' and ', ' and ') + (eds.length > 1 ? ' (eds) ' : ' (ed.) ') : '') + ital(pub || 'Untitled') + '. ' + (pubPlace() ? md(pubPlace()) + ', ' : '') + (pp ? 'pp. ' + pp : '') + '.' + avail;
    else bib = head + (auS ? ital(title) + '. ' : '') + (pubPlace() ? md(pubPlace()) + '.' : '') + avail;
    cit = '(' + (lead(' and ', 4, ' and ') || ital(shortT)) + ', ' + y + ')';
  } else if (fam === 'mla') {
    const au = !A.length ? '' : A.length === 1 ? (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) : A.length === 2 ? (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) + ', and ' + full(A[1]) : (A[0].f ? A[0].l + ', ' + A[0].f : A[0].l) + ', et al.';
    const head = au ? stop(md(au) + (it.ed ? (A.length > 1 ? ', editors' : ', editor') : '')) + ' ' : '';
    const ppS = pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : '';
    const lk = x.doi ? 'https://doi.org/' + x.doi : x.url ? x.url.replace(/^https?:\/\//, '') : '';
    if (ty === 'article') bib = head + q(title, '.') + ' ' + [ital(pub), x.vol ? 'vol. ' + md(x.vol) : '', x.no ? 'no. ' + md(x.no) : '', y, ppS, lk].filter(Boolean).join(', ') + '.';
    else if (ty === 'chapter') bib = head + q(title, '.') + ' ' + [ital(pub || 'Untitled'), eds.length ? 'edited by ' + list(eds.map(full), ', ', ' and ', ', and ') : '', md(x.publisher), y, ppS].filter(Boolean).join(', ') + '.';
    else bib = head + stop(ital(title)) + ' ' + [md(x.publisher || pub), y, lk].filter(Boolean).join(', ') + '.';
    cit = '(' + (lead(' and ') || (ty === 'book' ? ital(shortT) : q(shortT))) + ')';
  } else if (fam === 'chicago' || fam === 'note') {
    const inv = A.map((n, i) => (i === 0 && n.f ? n.l + ', ' + n.f : full(n)));
    const au = stop(md(list(inv, ', ', inv.length === 2 && A[0].f ? ', and ' : ' and ', ', and ')) + (it.ed ? (A.length > 1 ? ', eds' : ', ed') : ''));
    const edl = list(eds.map(full), ', ', ' and ', ', and ');
    const lk = link ? ' ' + link + '.' : '';
    if (fam === 'chicago') {
      let T, R;
      if (ty === 'article') { T = q(title, '.'); R = ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ' (' + md(x.no) + ')' : '') + (pp ? ': ' + pp : '') + '.'; }
      else if (ty === 'chapter') { T = q(title, '.'); R = 'In ' + ital(pub || 'Untitled') + (edl ? ', edited by ' + md(edl) : '') + (pp ? ', ' + pp : '') + '. ' + (pubPlace() ? md(pubPlace()) + '.' : ''); }
      else { T = stop(ital(title)); R = pubPlace() ? md(pubPlace()) + '.' : ''; }
      bib = (A.length ? au + ' ' + y + '. ' + T : stop(T) + ' ' + y + '.') + ' ' + R + lk;
      cit = '(' + (lead(' and ', 4) || ital(shortT)) + ' ' + y + ')';
    } else {
      const head = A.length ? au + ' ' : '';
      const pubY = [pubPlace(), y].filter(Boolean).join(', ');
      if (ty === 'article') bib = head + q(title, '.') + ' ' + ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ', no. ' + md(x.no) : '') + ' (' + y + ')' + (pp ? ': ' + pp : '') + '.' + lk;
      else if (ty === 'chapter') bib = head + q(title, '.') + ' In ' + ital(pub || 'Untitled') + (edl ? ', edited by ' + md(edl) : '') + (pp ? ', ' + pp : '') + '. ' + md(pubY) + '.' + lk;
      else bib = head + stop(ital(title)) + ' ' + md(pubY) + '.' + lk;
      // The note: First Last, “Title,” Journal 3, no. 2 (2020): 1–10.
      const who = A.length > 3 ? full(A[0]) + ' et al.' : list(A.map(full), ', ', ' and ', ', and ');
      const nh = who ? md(who) + (it.ed ? (A.length > 1 ? ', eds.' : ', ed.') : '') + ', ' : '';
      if (ty === 'article') cit = nh + q(title, ',') + ' ' + ital(pub) + (x.vol ? ' ' + md(x.vol) : '') + (x.no ? ', no. ' + md(x.no) : '') + ' (' + y + ')' + (pp ? ': ' + pp : '') + '.';
      else if (ty === 'chapter') cit = nh + q(title, ',') + ' in ' + ital(pub || 'Untitled') + (edl ? ', ed. ' + md(edl) : '') + ' (' + md(pubY) + ')' + (pp ? ', ' + pp : '') + '.';
      else cit = nh + ital(title) + ' (' + md(pubY) + ').';
    }
  } else if (fam === 'ieee') {
    const au = A.length > 6 ? (A[0].f ? ini(A[0].f) + ' ' : '') + A[0].l + ' et al.' : list(A.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' and ', ', and ');
    const head = au ? md(au) + (it.ed ? (A.length > 1 ? ', Eds.' : ', Ed.') : '') + ', ' : '';
    if (ty === 'article') bib = head + q(title, ',') + ' ' + [ital(pub), x.vol ? 'vol. ' + md(x.vol) : '', x.no ? 'no. ' + md(x.no) : '', pp ? (pp.includes('–') ? 'pp. ' : 'p. ') + pp : '', y, x.doi ? 'doi: ' + md(x.doi) : ''].filter(Boolean).join(', ') + '.';
    else if (ty === 'chapter') bib = head + q(title, ',') + ' in ' + [ital(pub || 'Untitled') + (eds.length ? ', ' + md(list(eds.map((n) => (n.f ? ini(n.f) + ' ' : '') + n.l), ', ', ' and ', ', and ')) + (eds.length > 1 ? ', Eds.' : ', Ed.') : ''), md(pubPlace()), y, pp ? 'pp. ' + pp : ''].filter(Boolean).join(', ') + '.';
    else bib = head + ital(title) + '. ' + [md(pubPlace()), y].filter(Boolean).join(', ') + '.' + (link ? ' [Online]. Available: ' + link : '');
    cit = '[1]';
  } else {
    const au = (A.length > 6 ? A.slice(0, 3) : A).map((n) => n.l + (n.f ? ' ' + ini(n.f, false) : '')).join(', ') + (A.length > 6 ? ', et al' : '') + (it.ed ? ', eds' : '');
    const head = au ? stop(md(au)) + ' ' : '';
    if (ty === 'article') bib = head + stop(md(title)) + ' ' + (pub ? stop(ital(pub)) + ' ' : '') + y + (x.vol ? ';' + md(x.vol) : '') + (x.no ? '(' + md(x.no) + ')' : '') + (pp ? ':' + pp : '') + '.' + (x.doi ? ' doi:' + md(x.doi) : '');
    else if (ty === 'chapter') bib = head + stop(md(title)) + ' In: ' + (eds.length ? md(eds.map((n) => n.l + (n.f ? ' ' + ini(n.f, false) : '')).join(', ')) + (eds.length > 1 ? ', eds. ' : ', ed. ') : '') + stop(ital(pub || 'Untitled')) + ' ' + [md(x.publisher), y].filter(Boolean).join('; ') + (pp ? ':' + pp : '') + '.';
    else bib = head + stop(ital(title)) + ' ' + [md(x.publisher || pub), y].filter(Boolean).join('; ') + '.' + (link ? ' ' + link : '');
    cit = '(1)';
  }
  return { cit: tidy(cit), bib: tidy(bib) };
}

module.exports = { REF_ACC, REF_EXTS, REF_KEY_RE, REF_SPECIAL, refBibFields, refBibName, refBibNames, refClean, refFormat, refItem, refParse, refParseBib, refParseCsl, refParseRis, refPlain, refSplit, refTex };
