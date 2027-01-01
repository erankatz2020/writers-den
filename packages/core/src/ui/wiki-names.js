'use strict';
// Which wiki names apply to a note, for the underline in its text: the entries of its project (its own first, then the
// shared wikis it uses), those of the shared wiki it is in, or every entry when it is in neither. Also the underline's
// colour and where a click on a name goes. Moved out of src/plugin.js so the desktop app underlines the same names.
const { nameKey, wikiRegexes, wkCatColor } = require('../logic/wiki');
const { tlColorOf } = require('../logic/timeline');

class WikiNames {
  /** @param {object} hooks timeline(projectPath): the project's timeline data when it has been read, or null. */
  constructor(host, hooks) { this.host = host; this.hooks = hooks || {}; this.version = 0; this.known = new Map(); }
  /** Something changed that the names or their colours depend on: work them out again when they are next asked for. */
  forget() { this.version++; this.known.clear(); }
  /** @returns {{byName:Map, regs:RegExp[], colorOf:(entry:object)=>(string|null)}} */
  for(file) {
    const host = this.host, proj = file ? host.sw.ofPath(file.path) || host.project.folderOf(file) : null, key = proj ? proj.path : '';
    const hit = this.known.get(key);
    if (hit) return hit;
    const byName = new Map(), names = [];
    for (const f of proj ? host.sw.entries(proj.path).map((x) => x.file) : host.files.markdown()) {
      const fm = host.files.frontmatter(f);
      if (!fm || fm.type !== 'wiki' || fm.detect === false) continue;
      for (const n of host.wiki.namesOf(f)) { const k = nameKey(n); if (!byName.has(k)) byName.set(k, f); if (byName.get(k) === f) names.push(n); }
    }
    const memo = new Map();
    const val = { byName, regs: names.length ? wikiRegexes(names) : [], colorOf: (f) => { if (!memo.has(f.path)) memo.set(f.path, this.colorOf(f, key)); return memo.get(f.path); } };
    this.known.set(key, val);
    return val;
  }
  // The colour a name is underlined in, or null for the usual accent. Setting "Underline color": one / category / timeline.
  colorOf(f, projectPath) {
    const mode = this.host.settings.get().wiki.underline;
    if (mode !== 'category' && mode !== 'timeline') return null;
    const cat = this.host.sw.category(f, projectPath).key;
    if (mode === 'category') return wkCatColor(cat);
    const data = this.hooks.timeline ? this.hooks.timeline(projectPath) : null, kind = cat === 'character' ? 'char' : cat === 'location' ? 'location' : null;
    if (!data || !kind) return null;
    const list = kind === 'char' ? data.characters : data.locations, names = new Set(this.host.wiki.namesOf(f).map((n) => n.toLowerCase()));
    const hit = list.find((x) => x.note === f.path) || list.find((x) => x.name && names.has(String(x.name).toLowerCase()));
    return hit ? tlColorOf(data, kind, hit.id) : null;
  }
  // The Wiki an entry is shown in: its own project's; for a shared entry the project it was reached from, when that uses it.
  homeOf(f, projectPath) {
    const w = this.host.sw.ofPath(f.path), pf = w ? null : this.host.project.folderOf(f);
    if (!w) return pf ? pf.path : null;
    return projectPath && this.host.sw.of(projectPath).some((x) => x.path === w.path) ? projectPath : w.path;
  }
}

module.exports = { WikiNames };
