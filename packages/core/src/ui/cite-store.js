'use strict';
// The sources behind citations: Zotero (read through its local API, kept in a cache), a reference file in the vault, the
// citation keys, the formatted-citation queue, and putting [@key] into a note. It asks a Host for what it needs (settings,
// raw files, http, notices) and tells onChange() when something it shows may need painting again.
// Moved out of src/plugin.js (phase 6): the editor decorations, the reading view and the hover card stay in the plugin.
const { refFormat, refParse, refPlain } = require('../logic/refs');
const { citeIsNoteStyle, citeJoin, citeLocator, citeMakeKey, citeMatches, citeNotePage, citeParse, citeShort, citeText, zotCompact } = require('../logic/cite');

class CiteStore {
  constructor(host, onChange) {
    this.host = host; this.onChange = onChange || (() => {});
    this.zot = { items: [], file: [], byKey: new Map(), ver: {}, when: 0, loaded: false, fmt: new Map() };
  }
  // Where sources come from (Settings, Citations): 'zotero', 'file' or 'both'. Before it was chosen: the file if one is set.
  citeSrc() { const c = this.host.settings.get().cite; return ['zotero', 'file', 'both'].includes(c.source) ? c.source : c.file ? 'file' : 'zotero'; }
  citeUsesZotero() { return this.citeSrc() !== 'file'; }
  citeUsesFile() { return this.citeSrc() !== 'zotero'; }
  // Every source in use: Zotero's first, then the reference file's.
  citeAll() { return (this.citeUsesZotero() ? this.zot.items : []).concat(this.citeUsesFile() ? this.zot.file : []); }
  // Read the sources again (Zotero, the reference file, or both) and say how many there are.
  async citeReload(quiet) {
    const bits = [];
    let ok = true;
    if (this.citeUsesZotero()) {
      if (!quiet) this.host.ui.notice('Reading your Zotero library…');
      const r = await this.zotSync(true);
      if (r.ok) bits.push('Zotero library: ' + this.zot.items.length + ' sources.'); else { ok = false; bits.push(this.zotErrorText(r.error)); }
    }
    if (this.citeUsesFile()) {
      const r = await this.refLoad();
      if (!r.ok) { ok = false; bits.push(r.error); }
      else bits.push(r.n ? 'Reference file: ' + r.n + ' sources.' : 'No reference file is chosen yet (Settings, Citations).');
    }
    this.zotIndex();
    if (!quiet) this.host.ui.notice(bits.join(' '), ok ? 5000 : 10000);
    return { ok, text: bits.join(' ') };
  }
  // Read the reference file set in Settings (in the vault). Returns { ok, n } or { ok: false, error }.
  async refLoad() {
    const path = String(this.host.settings.get().cite.file || '').trim();
    let res;
    if (!path) { this.zot.file = []; res = { ok: true, n: 0 }; }
    else {
      try {
        const ad = this.host.raw, p = ad.normalize(path);
        if (!(await ad.exists(p))) throw new Error('The reference file was not found: ' + p);
        this.zot.file = refParse(p, await ad.read(p));
        res = { ok: true, n: this.zot.file.length };
      } catch (e) {
        this.zot.file = [];
        res = { ok: false, error: /^(The reference|Not a )/.test(String(e.message)) ? e.message : 'The reference file could not be read (' + String(e.message || e) + ').' };
      }
    }
    this.zotIndex();
    return res;
  }
  zotCachePath() { return this.host.raw.normalize(this.host.pluginDir() + '/zotero-library.json'); }
  async zotLoadCache() {
    try {
      const ad = this.host.raw, p = this.zotCachePath();
      if (await ad.exists(p)) { const j = JSON.parse(await ad.read(p)); this.zot.items = j.items || []; this.zot.ver = j.ver || {}; this.zot.when = j.when || 0; this.zot.fmt = new Map(Object.entries(j.fmt || {})); }
    } catch (e) { console.warn('Writer’s Den: Zotero cache unreadable', e); }
    this.zotIndex();
  }
  async zotSaveCache() {
    try { await this.host.raw.write(this.zotCachePath(), JSON.stringify({ when: this.zot.when, ver: this.zot.ver, items: this.zot.items, fmt: Object.fromEntries(this.zot.fmt) })); } catch (e) { console.warn('Writer’s Den: Zotero cache not saved', e); }
  }
  zotIndex() {
    const by = new Map();
    const all = this.citeAll();
    for (const it of all) if (it.ck && !by.has(it.ck)) by.set(it.ck, it);
    const own = this.host.settings.get().cite.keys || {};
    for (const key of Object.keys(own)) {
      if (by.has(key)) continue;
      const it = this.zot.items.find((x) => x.lib + ':' + x.k === own[key]);
      if (it) by.set(key, it);
    }
    this.zot.byKey = by;
    this.zot.loaded = all.length > 0;
    this.onChange();
  }
  citeItem(key) { return this.zot.byKey.get(key) || null; }
  citeKeyOf(it) {
    if (it.ck) return it.ck;
    const own = this.host.settings.get().cite.keys || {}, id = it.lib + ':' + it.k;
    return Object.keys(own).find((k) => own[k] === id) || '';
  }
  zotBase() { return String(this.host.settings.get().cite.url || 'http://127.0.0.1:23119').trim().replace(/\/+$/, '') + '/api/'; }
  async zotGet(path) {
    let r;
    try { r = await this.host.http.get(this.zotBase() + path, { 'Zotero-API-Version': '3', 'Zotero-Allowed-Request': '1' }); } catch { throw new Error('offline'); }
    if (r.status === 403) throw new Error('blocked');
    if (r.status === 404 && /^users\/0\/items/.test(path)) throw new Error('no-api');
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    const hd = {}; for (const k of Object.keys(r.headers || {})) hd[k.toLowerCase()] = r.headers[k];
    return { json: () => r.json, text: r.text, h: hd };
  }
  zotErrorText(err) {
    const m = String(err && err.message || err);
    if (m === 'offline') return 'Could not reach Zotero. Is Zotero open? (Zotero 7 or later.)';
    if (m === 'blocked' || m === 'no-api') return 'Zotero is open but does not share its library yet. In Zotero: Settings, Advanced, tick “Allow other applications on this computer to communicate with Zotero”.';
    return 'Zotero: ' + m;
  }
  // Read the library (only what changed since last time, unless full). Personal library and group libraries.
  zotSync(full) {
    if (this._zs) return this._zs;
    this._zs = (async () => {
      try {
        const libs = ['users/0'];
        try { const g = (await this.zotGet('users/0/groups?format=json&limit=100')).json(); for (const x of g || []) if (x && x.id) libs.push('groups/' + x.id); } catch (e) { if (String(e.message) === 'offline') throw e; }
        const map = new Map();
        for (const it of this.zot.items) if (!full && libs.includes(it.lib)) map.set(it.lib + ':' + it.k, it);
        const ver = {};
        for (const lib of libs) {
          const since = full ? 0 : (this.zot.ver[lib] || 0);
          for (let start = 0; ; start += 100) {
            const r = await this.zotGet(lib + '/items/top?format=json&limit=100&start=' + start + (since ? '&since=' + since : ''));
            const arr = r.json() || [];
            if (r.h['last-modified-version']) ver[lib] = Number(r.h['last-modified-version']) || 0;
            for (const raw of arr) {
              const it = zotCompact(raw);
              if (!it.k || ['attachment', 'note', 'annotation'].includes(it.ty)) continue;
              if (raw.data && raw.data.deleted) { map.delete(lib + ':' + it.k); continue; }
              map.set(lib + ':' + it.k, it);
            }
            const total = Number(r.h['total-results']);
            if (arr.length < 100 || (total && start + 100 >= total)) break;
          }
          if (since) {
            try { const d = (await this.zotGet(lib + '/deleted?since=' + since)).json(); for (const k of (d && d.items) || []) map.delete(lib + ':' + k); } catch { /* older Zotero: deletions show on a full reload */ }
          }
        }
        if (full) this.zot.fmt = new Map();
        else for (const it of map.values()) if (!this.zot.items.includes(it)) for (const k of Array.from(this.zot.fmt.keys())) if (k.endsWith('|' + it.lib + ':' + it.k)) this.zot.fmt.delete(k);
        if (this._cfFail) this._cfFail.clear();
        this.zot.items = Array.from(map.values());
        this.zot.ver = ver; this.zot.when = Date.now();
        this.zotIndex();
        await this.zotSaveCache();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e };
      } finally { this._zs = null; }
    })();
    return this._zs;
  }
  // Put [@key] (or @key) at the cursor. Inside an existing [@a] it becomes [@a; @key].
  async insertCite(target, list, narrative, locs) {
    if (!Array.isArray(list)) list = [list];
    locs = locs || [];
    const keys = [], made = [];
    for (const it of list) {
      let key = this.citeKeyOf(it);
      if (!key) {
        key = citeMakeKey(it, (k) => this.zot.byKey.has(k));
        this.host.settings.get().cite.keys = Object.assign({}, this.host.settings.get().cite.keys, { [key]: it.lib + ':' + it.k });
        this.zotIndex();
        made.push(key);
      }
      keys.push(key);
    }
    if (made.length) this.host.ui.notice((made.length === 1 ? 'This source has no citation key in Zotero, so Writer’s Den made one: ' : 'These sources have no citation key in Zotero, so Writer’s Den made them: ') + made.join(', ') + '. (The Better BibTeX add-on for Zotero gives every source a key.)', 8000);
    const ids = list.map((it) => it.lib + ':' + it.k);
    this.host.settings.get().cite.recent = ids.concat((this.host.settings.get().cite.recent || []).filter((x) => !ids.includes(x))).slice(0, 20);
    await this.host.settings.save();
    const loc = (i) => locs[i] ? ', ' + citeLocator(locs[i]) : '';
    const ats = keys.map((k, i) => '@' + k + loc(i)).join('; ');
    const ins = (text, pos) => {
      if (narrative) return { at: pos, text: keys.map((k, i) => '@' + k + (locs[i] ? ' [' + citeLocator(locs[i]) + ']' : '')).join(', ') };
      const c = citeMatches(text).find((x) => x.bracket && pos > x.from && pos < x.to);
      if (c) return { at: c.to - 1, text: '; ' + ats, after: c.to };
      return { at: pos, text: '[' + ats + ']' };
    };
    if (target.editor) {
      const ed = target.editor, cur = ed.getCursor(), line = ed.getLine(cur.line), r = ins(line, cur.ch);
      ed.replaceRange(r.text, { line: cur.line, ch: r.at });
      ed.setCursor({ line: cur.line, ch: r.after !== undefined ? r.after + r.text.length : r.at + r.text.length });
      ed.focus();
    } else if (target.ta) {
      const ta = target.ta, pos = ta.selectionEnd, v = ta.value;
      const ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos) < 0 ? v.length : v.indexOf('\n', pos);
      const r = ins(v.slice(ls, le), pos - ls), at = ls + r.at;
      ta.value = v.slice(0, at) + r.text + v.slice(at);
      const end = (r.after !== undefined ? ls + r.after : at) + r.text.length;
      ta.focus(); ta.setSelectionRange(end, end);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  // Pieces of a plain text to colour: [{ from, to, cls, attrs }], in order and not overlapping.
  citeRanges(text) {
    const out = [], known = this.zot.loaded, col = this.host.settings.get().cite.color;
    const look = col && /^#[0-9a-f]{3,8}$/i.test(col) ? { style: '--wr-cite-color: ' + col } : {};
    let off = 0, fence = false;
    for (const line of text.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      else if (!fence && line.includes('@')) {
        for (const c of citeMatches(line)) {
          if (!c.bracket && !this.citeItem(c.keys[0].key)) continue;
          let at = c.from;
          for (const k of c.keys) {
            if (k.from > at) out.push({ from: off + at, to: off + k.from, cls: 'wr-cite', attrs: look });
            const miss = known && !this.citeItem(k.key);
            out.push({ from: off + k.from, to: off + k.to, cls: 'wr-cite wr-cite-key' + (miss ? ' is-missing' : ''), attrs: Object.assign({ 'data-cite': k.key }, look) });
            at = k.to;
          }
          if (c.to > at) out.push({ from: off + at, to: off + c.to, cls: 'wr-cite', attrs: look });
        }
      }
      off += line.length + 1;
    }
    return out;
  }
  // The text to show for a citation in a style. Sources not yet formatted by Zotero are added to need, and shown
  // meanwhile (or when Zotero is closed) in a plain author-date form.
  citeFormat(src, narrative, style, need) {
    const parts = narrative ? [{ prefix: '', suppress: false, key: src.slice(1), loc: '' }] : citeParse(src.slice(1, -1));
    if (!parts.length) return null;
    const tip = [];
    for (const p of parts) {
      const it = this.citeItem(p.key);
      if (!it) return null;
      const id = it.lib + ':' + it.k, f = it.lib === 'file' ? refPlain(refFormat(it, style).cit) : this.zot.fmt.get(style + '|' + id);
      if (f === undefined && need && !need.includes(id)) need.push(id);
      p.single = f || '(' + citeShort(it) + ')';
      if (citeIsNoteStyle(style)) [p.single, p.loc] = citeNotePage(p.single, p.loc);
      tip.push(citeShort(it) + (it.t ? ': ' + it.t : ''));
    }
    return { text: citeJoin(parts, narrative, style), tip: tip.join('\n') + '\nClick to edit' };
  }
  citeFmtQueue(style, ids) {
    this._cfq = this._cfq || new Map(); this._cfFail = this._cfFail || new Set();
    let set = this._cfq.get(style);
    if (!set) this._cfq.set(style, (set = new Set()));
    for (const id of ids) if (!this._cfFail.has(style + '|' + id)) set.add(id);
    if (!set.size) return;
    window.clearTimeout(this._cfT);
    this._cfT = window.setTimeout(() => { void this.citeFmtFetch(); }, 200);
  }
  // Ask Zotero for the citation of each source in the style (50 at a time); kept with the library copy.
  async citeFmtFetch() {
    const q = this._cfq || new Map(); this._cfq = new Map();
    let got = false;
    for (const [style, set] of q) {
      const byLib = new Map();
      for (const id of set) {
        if (this.zot.fmt.has(style + '|' + id)) continue;
        const i = id.lastIndexOf(':'), lib = id.slice(0, i);
        if (!byLib.has(lib)) byLib.set(lib, []);
        byLib.get(lib).push(id.slice(i + 1));
      }
      for (const [lib, keys] of byLib) for (let i = 0; i < keys.length; i += 50) {
        const part = keys.slice(i, i + 50);
        try {
          const r = await this.zotGet(lib + '/items?itemKey=' + part.join(',') + '&include=citation&style=' + encodeURIComponent(style) + '&limit=50');
          for (const it of r.json() || []) if (it && it.citation) { this.zot.fmt.set(style + '|' + lib + ':' + it.key, citeText(it.citation)); got = true; }
          for (const k of part) if (!this.zot.fmt.has(style + '|' + lib + ':' + k)) this._cfFail.add(style + '|' + lib + ':' + k);
        } catch {
          for (const k of part) this._cfFail.add(style + '|' + lib + ':' + k);
          window.clearTimeout(this._cfRetry);
          this._cfRetry = window.setTimeout(() => { this._cfFail.clear(); }, 60 * 1000);   // try again in a minute (Zotero may be closed)
        }
      }
    }
    if (got) { this.onChange(); window.clearTimeout(this._csT); this._csT = window.setTimeout(() => { void this.zotSaveCache(); }, 2000); }
  }
}

module.exports = { CiteStore };
