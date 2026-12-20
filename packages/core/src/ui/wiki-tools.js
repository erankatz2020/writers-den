'use strict';
// What the project and the wiki need done to notes: numbering chapters from the outline, making an outline, making a note of
// any New file kind, the wiki's entries and categories (and moving old folder-categories to the property), a character's
// name parts as aliases, the Wiki tab's hints, and attaching a timeline character to its note.
// Moved out of src/plugin.js (phase 6). The plugin keeps thin delegates with the same names.
const { KINDS } = require('../logic/project');
const { parseOutline } = require('../logic/outline');
const { WK_CAT_PROP, wkAliasesToAdd, wkCategoryOf, wkFindNames, wkKey, wkOptions, wkPlan, wkYamlValue } = require('../logic/wiki');
const { TL_FILE } = require('../logic/timeline');
const { newFileDialog } = require('./dialogs-project');

class WikiTools {
  constructor(host) { this.host = host; this._hints = new Map(); }
  // The names a wiki note answers to: its title and its aliases.
  namesOf(file) {
    const fm = this.host.files.frontmatter(file) || {};
    let al = fm.aliases || fm.alias || [];
    if (typeof al === 'string') al = al.split(',');
    return [file.basename].concat(al.map((x) => String(x).trim())).filter((x) => x.length >= 2);
  }
  // Put the chapters the outline links to into the outline's order. Everything else keeps its place.
  // Chapter number = position in the outline, written to each linked chapter's frontmatter as `chapter`.
  async syncChapterNumbers(file) {
    if (!file) return;
    const model = parseOutline(await this.host.files.read(file));
    const want = new Map();
    let n = 0;
    for (const a of model.acts) for (const ch of a.chapters) {
      n++;
      if (!ch.link) continue;
      const d = this.host.files.resolveLink(ch.link.target, file.path);
      if ((d && !d.children) && d.extension === 'md' && !want.has(d.path)) want.set(d.path, n);
    }
    for (const [path, num] of want) {
      const f = this.host.files.get(path);
      if (!((f && !f.children))) continue;
      const cur = this.host.files.frontmatter(f) || {};
      if (cur.chapter === num) continue;
      await this.host.files.processFrontMatter(f, (fm) => { fm.chapter = num; });
    }
  }
  async createOutline(folder) {
    const home = this.host.pf.chapterHome(folder);
    const order = await this.host.pf.folderOrder(home);
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const hdir = home.path && home.path !== '/' ? home.path + '/' : '';
    const names = order.map((e) => this.host.files.get(hdir + e.name)).filter((f) => {
      if (!((f && !f.children)) || f.extension !== 'md') return false;
      const fm = this.host.files.frontmatter(f);
      return !(fm && ['outline', 'wiki', 'cards'].includes(fm.type));
    }).map((f) => f.basename);
    let path = dir + 'Outline.md', k = 1;
    while (this.host.files.get(path)) path = dir + 'Outline ' + (++k) + '.md';
    const text = '---\ntype: outline\n---\n\n# Act One\n\n' + (names.length ? names.map((n) => '## [[' + n + ']]').join('\n\n') : '## First chapter') + '\n';
    return await this.host.files.create(path, text);
  }
  // Create a file of a New file kind (text, outline, wiki, cards, canvases) in a folder; returns it.
  async createKindFile(folder, o) {
    const dir = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const ext = o.kind === 'grid' ? 'canvas' : 'md';
    let path = dir + o.name + '.' + ext, n = 1;
    while (this.host.files.get(path)) path = dir + o.name + ' ' + (++n) + '.' + ext;
    let f;
    if (o.kind === 'grid') f = await this.host.files.create(path, '{"nodes":[],"edges":[]}');
    else {
      const kind = KINDS.find((x) => x[0] === o.kind);
      const fm = [];
      if (o.kind !== 'text') fm.push('type: ' + o.kind);
      if (o.kind === 'wiki' && o.cat) fm.push(WK_CAT_PROP + ': ' + wkYamlValue(o.cat));
      if (o.fm) fm.push(...o.fm);
      if (o.desc) fm.push('description: "' + o.desc.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n') + '"');
      if (o.tags.length) fm.push('tags:\n' + o.tags.map((t) => '  - ' + t).join('\n'));
      const body = o.body != null ? o.body : o.kind === 'wiki' ? this.host.pc.wikiTemplate(o.cat) : kind ? kind[3] : '';
      const text = (fm.length ? '---\n' + fm.join('\n') + '\n---\n\n' : '') + body;
      f = await this.host.files.create(path, text);
      // a new event entry goes on the project's timeline at once, with its date, and the note gets its timeline-id
      const linked = (o.fm || []).some((l) => /^timeline-id:/.test(l));
      if (f && o.kind === 'wiki' && o.cat === 'event' && !linked) await this.host.pc.wikiLinkEvent(f, { date: o.date || null, end: o.end || undefined, summary: o.desc || '' });
    }
    return f;
  }
  // The project's wiki entries (notes with type: wiki) with their category: [{ file, key, source }].
  wikiEntryList(projectPath) {
    const p = projectPath + '/', out = [];
    for (const f of this.host.files.markdown()) {
      if (!f.path.startsWith(p) || f.name.startsWith('_')) continue;
      const fm = this.host.files.frontmatter(f);
      if (!fm || fm.type !== 'wiki') continue;
      out.push(Object.assign({ file: f }, wkCategoryOf(fm, projectPath, f.path)));
    }
    return out;
  }
  // Wiki entries of one category (character, location, ...): [{ name, path }].
  tlWikiEntries(projectPath, cat) {
    return this.wikiEntryList(projectPath).filter((x) => x.key === cat).map((x) => ({ name: x.file.basename, path: x.file.path })).sort((a, b) => a.name.localeCompare(b.name));
  }
  wikiExtraCats(projectPath) { return ((this.host.settings.get().wiki.cats || {})[projectPath] || []).slice(); }   // categories the writer made that no entry uses yet
  async wikiAddCat(projectPath, key) { const w = this.host.settings.get().wiki; w.cats = w.cats || {}; const l = w.cats[projectPath] = w.cats[projectPath] || []; if (!l.includes(key)) l.push(key); await this.host.settings.save(); }
  async wikiDropCat(projectPath, key) { const w = this.host.settings.get().wiki; if (w.cats && w.cats[projectPath]) { w.cats[projectPath] = w.cats[projectPath].filter((k) => k !== key); await this.host.settings.save(); } }
  wikiCatOptions(projectPath) { return wkOptions(this.wikiEntryList(projectPath).map((x) => x.key).concat(this.wikiExtraCats(projectPath))); }
  wikiMigrationPlan(projectPath) { return wkPlan(this.wikiEntryList(projectPath)); }
  // Writes the category of each planned entry into its properties (never over one that has it). Returns what undo needs.
  async wikiApplyPlan(plan) {
    const done = [];
    for (const { file, key } of plan) {
      let wrote = false;
      await this.host.files.processFrontMatter(file, (fm) => { if (!Object.prototype.hasOwnProperty.call(fm, WK_CAT_PROP)) { fm[WK_CAT_PROP] = key; wrote = true; } });
      if (wrote) done.push({ path: file.path, key });
    }
    return done;
  }
  async wikiUndoPlan(done) {
    let n = 0;
    for (const { path, key } of done) {
      const f = this.host.files.get(path);
      if (!((f && !f.children))) continue;
      await this.host.files.processFrontMatter(f, (fm) => { if (fm[WK_CAT_PROP] === key) { delete fm[WK_CAT_PROP]; n++; } });
    }
    return n;
  }
  // A new wiki entry: asks for its name and category, then makes the note in the project's Wiki folder (or the folder an older wiki kept that category in).
  newWikiEntry(projectPath, cat, done) {
    const root = projectPath + '/Wiki';
    const place = (key) => this.wikiFolderFor(projectPath, key);
    newFileDialog(this.host, { path: root }, async (o) => {
      if (!this.host.files.get(root)) await this.host.files.createFolder(root);
      const f = await this.createKindFile(this.host.files.get(place(o.cat)), o);
      if (f && o.kind === 'wiki' && o.cat === 'character') await this.wikiAddNameAliases(f, 'character');
      if (done) await done(f);
    }, 'wiki', true, { cats: this.wikiCatOptions(projectPath), cat: cat || '', where: place });
  }
  // Names and aliases (lower case) of the project's wiki entries other than this one.
  wikiTakenNames(projectPath, exceptPath) {
    const out = new Set();
    for (const x of this.wikiEntryList(projectPath)) if (x.file.path !== exceptPath) for (const n of this.namesOf(x.file)) out.add(n.toLowerCase());
    return out;
  }
  // A character's first and last names go into its aliases (kept apart from other entries' names). cat: the category when the
  // note was only just made and the cache has not caught up. Returns the aliases added.
  async wikiAddNameAliases(f, cat) {
    if (this.host.settings.get().wiki.nameAliases === false || !((f && !f.children)) || f.extension !== 'md') return [];
    const pf = this.host.project.folderOf(f);
    if (!pf) return [];
    const fm0 = this.host.files.frontmatter(f);
    if (!cat && (!fm0 || fm0.type !== 'wiki')) return [];
    const taken = this.wikiTakenNames(pf.path, f.path), added = [];
    await this.host.files.processFrontMatter(f, (fm) => {
      if (cat ? false : fm.type !== 'wiki') return;
      if ((cat || wkCategoryOf(fm, pf.path, f.path).key) !== 'character') return;
      let have = fm.aliases || fm.alias || [];
      if (typeof have === 'string') have = have.split(',');
      have = have.map((x) => String(x).trim()).filter(Boolean);
      const add = wkAliasesToAdd(f.basename, have, taken);
      if (!add.length) return;
      fm.aliases = have.concat(add); delete fm.alias; added.push(...add);
    });
    return added;
  }
  // A wiki note renamed anywhere (the Wiki tab, the file explorer): a character's new name gives new aliases.
  wikiOnRename(f, oldPath) {
    if (!((f && !f.children)) || f.extension !== 'md' || this.host.settings.get().wiki.nameAliases === false || f.basename === oldPath.split('/').pop().replace(/\.md$/, '')) return;
    const fm = this.host.files.frontmatter(f);
    if (fm && fm.type === 'wiki') this.wikiAddNameAliases(f).catch((e) => console.error('Writer’s Den name aliases', e));
  }
  // The command and the Wiki tab's menu: every character of the project gets its name parts as aliases.
  async wikiAddNameAliasesAll(projectPath) {
    let notes = 0, aliases = 0;
    for (const x of this.wikiEntryList(projectPath)) {
      if (x.key !== 'character') continue;
      const added = await this.wikiAddNameAliases(x.file, 'character');
      if (added.length) { notes++; aliases += added.length; }
    }
    this.host.ui.notice(aliases ? 'Added ' + aliases + (aliases === 1 ? ' alias' : ' aliases') + ' to ' + notes + (notes === 1 ? ' character.' : ' characters.') : 'Every character already has its name parts as aliases (or they would clash with another entry).');
    return aliases;
  }
  // The folder a new entry of this category goes in: a folder an older wiki kept that category in, else the project's Wiki folder.
  wikiFolderFor(projectPath, key) {
    const root = projectPath + '/Wiki', rf = this.host.files.get(root);
    if (key && rf && rf.children) for (const ch of rf.children) if (ch.children && !ch.name.startsWith('_') && !ch.name.startsWith('.') && wkKey(ch.name) === key) return ch.path;
    return root;
  }
  // Makes a wiki note: o = { cat, name, desc, fm: [extra property lines], body }. Returns the file.
  // What the Wiki tab suggests: names the chapters use that have no entry, and the timeline's characters and locations with none.
  // { text: [{ name, count }], timeline: { character: [{ id, name }], location: [{ id, name }] } }; the hidden ones are left out.
  async wikiHints(projectPath) {
    const none = { text: [], timeline: { character: [], location: [] } };
    if (this.host.settings.get().wiki.hints === false) return none;
    const entries = this.wikiEntryList(projectPath), names = new Set();
    for (const x of entries) for (const n of this.namesOf(x.file)) names.add(n.toLowerCase());
    const hidden = new Set(((this.host.settings.get().wiki.ignored || {})[projectPath] || []).map((x) => String(x).toLowerCase()));
    const chapters = this.host.timeline.projectChapters(projectPath).filter((f) => f.stat && f.stat.size < 3e6);
    const sig = chapters.map((f) => f.path + ':' + f.stat.mtime + ':' + f.stat.size).join('|') + '#' + [...names].sort().join(',') + '#' + [...hidden].sort().join(',');
    this._hints = this._hints || new Map();
    let hit = this._hints.get(projectPath);
    if (!hit || hit.sig !== sig) {
      const texts = [];
      for (const f of chapters) { try { texts.push((await this.host.files.cachedRead(f)).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')); } catch { /* skip */ } }
      hit = { sig, text: wkFindNames(texts, names).filter((x) => !hidden.has(x.name.toLowerCase())) };
      this._hints.set(projectPath, hit);
    }
    const res = { text: hit.text.slice(), timeline: { character: [], location: [] } };
    const fo = this.host.files.get(projectPath);
    if (fo && fo.children && fo.children.some((c) => c.name === TL_FILE)) {
      const r = await this.host.timeline.read(fo);
      if (r.data && !r.error) {
        const open = (x) => x.name && !names.has(String(x.name).toLowerCase()) && !hidden.has(String(x.name).toLowerCase()) && !(x.note && this.host.files.get(x.note));
        res.timeline.character = r.data.characters.filter(open).map((x) => ({ id: x.id, name: x.name }));
        res.timeline.location = r.data.locations.filter(open).map((x) => ({ id: x.id, name: x.name }));
        const tl = new Set([...res.timeline.character, ...res.timeline.location].map((x) => x.name.toLowerCase()));
        res.text = res.text.filter((x) => !tl.has(x.name.toLowerCase()));
      }
    }
    return res;
  }
  async wikiHideHint(projectPath, name) {
    const w = this.host.settings.get().wiki; w.ignored = w.ignored || {};
    const list = w.ignored[projectPath] = w.ignored[projectPath] || [];
    if (!list.some((x) => x.toLowerCase() === name.toLowerCase())) list.push(name);
    await this.host.settings.save();
  }
  // Links a timeline character or location to the wiki note just made for it.
  async tlAttachNote(projectPath, kind, id, path) {
    return this.host.timeline.edit(projectPath, (d) => { const x = (kind === 'location' ? d.locations : d.characters).find((y) => y.id === id); if (!x || x.note === path) return false; x.note = path; return true; });
  }
  async createWikiNote(projectPath, o) {
    const root = projectPath + '/Wiki';
    if (!this.host.files.get(root)) await this.host.files.createFolder(root);
    const f = await this.createKindFile(this.host.files.get(this.wikiFolderFor(projectPath, o.cat)), Object.assign({ kind: 'wiki', desc: '', tags: [] }, o));
    if (f && o.cat === 'character') await this.wikiAddNameAliases(f, 'character');
    return f;
  }
}

module.exports = { WikiTools };
