'use strict';
// The Wiki screen: a project's story bible. A list of entries grouped by category on the left, the chosen entry on the
// right (category, aliases, facts, body, links, timeline details and relationships for characters and events).
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian. The tab itself (its state and the file watching) stays a thin view in the plugin.
const { applyDir } = require('./direction');
const { TL_START, tlAddPhase, tlBase, tlCharOfNote, tlCharRels, tlColorOf, tlEmpty, tlEndProblem, tlEnsureChar, tlKindOfSelect, tlNoteName, tlPartsOfDate, tlPlayGraph, tlRemovePhase, tlResolveAll, tlShortName, tlStarPos, tlStepWhen } = require('../logic/timeline');
const { WK_CAT_PROP, WK_RESERVED, wkGroups, wkIsBuiltin, wkKey, wkLabel, wkOptions } = require('../logic/wiki');
const { wikiMatches, wikiRegexes } = require('../logic/wiki');
const { Menu } = require('./menu');
const { wikiMentionsDialog } = require('./dialogs-wiki');
const { sharedWikisDialog } = require('./dialogs-shared-wikis');
const { tlDateBoxes, tlKindSelect } = require('./timeline-widgets');

// A note, not a folder (a folder has children).
const isFile = (f) => !!f && !f.children;

class WikiUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el; this.projectPath = null; this.sel = null; this.q = ''; this.collapsed = new Set(); this.curCat = ''; this.drag = null; this._t = null; this._save = null;
  }
  // Redraw soon after a file or its properties changed, unless the writer is typing here.
  refreshSoon() { window.clearTimeout(this._t); this._t = window.setTimeout(() => { if (this.contentEl.isConnected && !this.contentEl.querySelector('textarea:focus, input:focus')) this.draw(); }, 600); }
  async close() { window.clearTimeout(this._t); await this.flushBody(); }
  // ---- data ----
  // Set when the tab shows a shared wiki on its own, without a project (projectPath is then the shared wiki's folder).
  get alone() { return this.host.sw.at(this.projectPath); }
  sharedOf(f) { return this.host.sw.ofPath(f.path); }
  catOf(f) { return this.host.sw.category(f, this.projectPath).key; }
  fmOf(f) { return this.host.files.frontmatter(f) || {}; }
  // The project's own entries and those of the shared wikis it uses, by name.
  entries() {
    return this.host.sw.entries(this.projectPath).map((x) => x.file).sort((a, b) => a.basename.localeCompare(b.basename));
  }
  aliasesOf(f) { let al = this.fmOf(f).aliases || this.fmOf(f).alias || []; if (typeof al === 'string') al = al.split(','); return al.map((x) => String(x).trim()).filter(Boolean); }
  groups(files) {
    const gs = wkGroups(files.map((f) => ({ f, key: this.catOf(f) })));
    for (const k of this.host.wiki.extraCats(this.projectPath)) if (!gs.some((g) => g.key === k)) gs.push({ key: k, label: wkLabel(k, true), items: [] });   // a category made with "New category" shows at once, empty
    return gs;
  }
  // ---- drawing ----
  async draw() {
    const c = this.contentEl;
    c.empty(); applyDir(this.host, c, this.projectPath);
    if (!this.projectPath) { c.createDiv({ cls: 'wr-hm-empty', text: 'Open the wiki from a project (Writing Projects, then a project, then Wiki).' }); return; }
    const host = this.host, alone = this.alone, up = alone ? null : this.projectPath;   // a shared wiki on its own goes back to the list of projects
    const top = c.createDiv({ cls: 'wr-hm-top' });
    const back = top.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': alone ? 'Back to Writing Projects' : 'Back to the project' } });
    host.ui.icon(back.createSpan({ cls: 'wr-hm-btn-icon' }), 'chevron-left'); back.createSpan({ text: host.backLabel(up) });
    back.addEventListener('click', () => host.goProject(c, up));
    const h = top.createEl('h2'); const hl = h.createSpan({ cls: 'wr-hm-crumb is-link', text: this.projectPath.split('/').pop() + ' / ' }); hl.addEventListener('click', () => (alone ? this.shareWindow() : host.goProject(c, up))); h.createSpan({ text: alone ? 'Shared wiki' : 'Wiki' });
    const body = c.createDiv({ cls: 'wr-wk-body' });
    const side = body.createDiv({ cls: 'wr-wk-side' }), main = body.createDiv({ cls: 'wr-wk-main' });
    this.drawIndex(side); this.loadHints();
    const f = this.sel && this.host.files.get(this.sel);
    if (isFile(f) && this.fmOf(f).type === 'wiki' && this.sees(f)) await this.drawEntry(main, f);
    else { this.sel = null; this.drawEmpty(main); }
  }
  // An entry of a shared wiki this project does not use (any more) is not shown here.
  sees(f) { const w = this.sharedOf(f), a = this.alone; return !w || (a ? a.path === w.path : this.host.sw.of(this.projectPath).some((x) => x.path === w.path)); }
  // The window that makes shared wikis and chooses their projects.
  async shareWindow() {
    await this.flushBody();
    sharedWikisDialog(this.host, this.alone ? null : this.projectPath, () => { this.hints = null; this.draw(); }, (path) => this.host.home.openWiki(path));
  }
  // Moves entries to a shared wiki, or (null) to this project's own.
  async moveTo(files, wiki) {
    await this.flushBody();
    const was = this.sel, wasFile = was && this.host.files.get(was), r = await this.host.sw.move(files, wiki, this.projectPath);
    if (wasFile && files.includes(wasFile)) this.sel = wasFile.path;   // the open entry stays open at its new place
    this.host.ui.notice(this.host.sw.moveText(r, wiki ? '“' + wiki.name + '”' : 'the wiki of “' + this.projectPath.split('/').pop() + '”'), 8000);
    this.draw();
  }
  // The other wikis entries can go to: [{ wiki, title }] (wiki null: this project's own).
  moveTargets(files) {
    if (this.alone) return [];
    const out = this.host.sw.of(this.projectPath).map((w) => ({ wiki: w, title: '“' + w.name + '” (shared)', files: files.filter((f) => { const x = this.sharedOf(f); return !x || x.path !== w.path; }) }));
    out.push({ wiki: null, title: 'this project only', files: files.filter((f) => this.sharedOf(f)) });
    return out.filter((t) => t.files.length);
  }
  drawEmpty(m) {
    const box = m.createDiv({ cls: 'wr-wk-empty' });
    box.createEl('h3', { text: 'Your story bible' });
    box.createDiv({ cls: 'wr-hm-sub', text: 'Keep characters, locations, events, objects and terms here. Their names are underlined in your chapters, and Cmd/Ctrl+click opens the entry. Categories are optional: a flat list of entries is a perfectly good wiki.' });
    const row = box.createDiv({ cls: 'wr-wk-empty-btns' });
    const a = row.createEl('button', { cls: 'mod-cta', text: '+ Add an entry' }); a.addEventListener('click', () => this.newEntry());
    const b = row.createEl('button', { text: 'Add a category' }); b.addEventListener('click', () => this.newCategory());
    box.createDiv({ cls: 'wr-hm-sub', text: 'Drag an entry onto a category to change its category. Right-click for more.' });
  }
  drawIndex(side) {
    const q = side.createEl('input', { cls: 'wr-wk-search', attr: { type: 'search', placeholder: 'Search wiki…', dir: 'auto' } });
    q.value = this.q;
    const list = side.createDiv({ cls: 'wr-wk-list' });
    const fill = () => {
      list.empty();
      const needle = this.q.trim().toLowerCase();
      if (needle) {
        const hits = this.entries().filter((f) => (f.basename + ' ' + this.aliasesOf(f).join(' ')).toLowerCase().includes(needle));
        if (!hits.length) list.createDiv({ cls: 'wr-hm-sub wr-wk-none', text: 'No matches.' });
        for (const f of hits) this.entryRow(list, f, 0);
        return;
      }
      const groups = this.groups(this.entries());
      const extra = ['character', 'location'].filter((k) => this.hintsFor(k).length && !groups.some((g) => g.key === k));   // suggestions with no group to sit in yet
      if (!groups.length && !extra.length) list.createDiv({ cls: 'wr-hm-sub wr-wk-none', text: 'Nothing here yet.' });
      if (groups.length === 1 && groups[0].key === '') for (const it of groups[0].items) this.entryRow(list, it.f, 0);   // no categories: a flat list
      else for (const g of groups) this.drawGroup(list, g);
      for (const k of extra) this.drawGroup(list, { key: k, label: wkLabel(k, true), items: [] });
    };
    this._fill = fill;
    q.addEventListener('input', () => { this.q = q.value; fill(); });
    fill();
    const foot = side.createDiv({ cls: 'wr-wk-foot' });
    const ne = foot.createEl('button', { cls: 'wr-hm-btn' }); this.host.ui.icon(ne.createSpan({ cls: 'wr-hm-btn-icon' }), 'plus'); ne.createSpan({ text: 'New entry' }); ne.addEventListener('click', () => this.newEntry());
    const nc = foot.createEl('button', { cls: 'wr-hm-btn' }); this.host.ui.icon(nc.createSpan({ cls: 'wr-hm-btn-icon' }), 'tag'); nc.createSpan({ text: 'New category' }); nc.addEventListener('click', () => this.newCategory());
    const sh = foot.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'One wiki for several projects: make one, or choose its projects' } }); this.host.ui.icon(sh.createSpan({ cls: 'wr-hm-btn-icon' }), 'library'); sh.createSpan({ text: 'Shared wikis' }); sh.addEventListener('click', () => this.shareWindow());
    const plan = this.host.wiki.migrationPlan(this.projectPath);
    if (plan.length) { const mb = foot.createEl('button', { cls: 'wr-hm-btn', text: 'Set categories from folders (' + plan.length + ')', attr: { 'aria-label': 'Write the category of ' + plan.length + ' entries that only have a folder as their category' } }); mb.addEventListener('click', () => this.host.ui.askWikiCategories(this.projectPath, () => this.draw())); }
  }
  drawGroup(list, g) {
    const open = !this.collapsed.has(g.key);
    const row = list.createDiv({ cls: 'wr-wk-row wr-wk-cat' + (this.curCat === g.key ? ' is-cur' : '') });
    this.host.ui.icon(row.createSpan({ cls: 'wr-wk-ico' }), open ? 'chevron-down' : 'chevron-right');
    this.host.ui.icon(row.createSpan({ cls: 'wr-wk-ico' }), 'tag');
    row.createSpan({ cls: 'wr-wk-name', text: g.label }).setAttribute('dir', 'auto');
    row.createSpan({ cls: 'wr-wk-count', text: String(g.items.length) });
    row.addEventListener('click', () => { this.curCat = g.key; if (open) this.collapsed.add(g.key); else this.collapsed.delete(g.key); this.draw(); });
    row.addEventListener('contextmenu', (e) => this.catMenu(e, g));
    // The whole category takes a drop, not just its title: dropping on any entry in it (or a suggestion) files the dragged entry there.
    const takeDrop = (el) => {
      el.addEventListener('dragover', (e) => { if (this.drag) { e.preventDefault(); row.addClass('is-drop'); } });
      el.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !row.contains(e.relatedTarget)) row.removeClass('is-drop'); });
      el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); row.removeClass('is-drop'); this.dropOn(g.key); });
    };
    takeDrop(row);
    if (open) { for (const it of g.items) takeDrop(this.entryRow(list, it.f, 1)); for (const h of this.hintsFor(g.key)) takeDrop(this.hintRow(list, h)); }
  }
  // ---- suggestions: names with no entry yet, greyed out ----
  loadHints() {
    const pp = this.projectPath;
    this.host.wiki.hints(pp).then((h) => {
      if (this.projectPath !== pp || !this.contentEl.isConnected) return;
      const same = JSON.stringify(h) === JSON.stringify(this.hints);
      this.hints = h;
      if (!same && this._fill && !this.q.trim()) this._fill();
    }).catch((e) => console.error('Writer’s Den wiki hints', e));
  }
  // [{ name, count?, id?, kind }]: the timeline's first (they are certain), then names found in the text.
  hintsFor(cat) {
    const h = this.hints;
    if (!h) return [];
    if (cat === 'character') return h.timeline.character.map((x) => ({ name: x.name, id: x.id, kind: 'character', from: 'timeline' })).concat(h.text.map((x) => ({ name: x.name, count: x.count, from: 'text' })));
    if (cat === 'location') return h.timeline.location.map((x) => ({ name: x.name, id: x.id, kind: 'location', from: 'timeline' }));
    return [];
  }
  hintRow(list, h) {
    const row = list.createDiv({ cls: 'wr-wk-row wr-wk-e1 wr-wk-hint', attr: { tabindex: '0', role: 'button', title: h.from === 'timeline' ? 'In your timeline, with no wiki entry. Click to make one.' : 'Appears ' + h.count + ' times in your chapters, with no wiki entry. Click to make a character note.' } });
    this.host.ui.icon(row.createSpan({ cls: 'wr-wk-ico' }), 'file-plus');
    row.createSpan({ cls: 'wr-wk-name', text: h.name }).setAttribute('dir', 'auto');
    row.createSpan({ cls: 'wr-wk-count', text: h.from === 'timeline' ? 'timeline' : '×' + h.count });
    const make = (cat) => this.makeFromHint(h, cat);
    row.addEventListener('click', () => make(h.kind || 'character'));
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); make(h.kind || 'character'); } });
    row.addEventListener('contextmenu', (e) => this.hintMenu(e, h, make));
    return row;
  }
  hintMenu(e, h, make) {
    e.preventDefault();
    const m = new Menu(this.host);
    for (const [k, l] of wkOptions([])) m.addItem((i) => i.setTitle('Make a ' + l.toLowerCase() + ' note').setIcon('file-plus').onClick(() => make(k)));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Not a name: hide it').setIcon('eye-off').onClick(async () => { await this.host.wiki.hideHint(this.projectPath, h.name); this.hints = null; this.loadHints(); this.draw(); }));
    m.showAtMouseEvent(e);
  }
  async makeFromHint(h, cat) {
    const f = await this.host.timeline.createWikiNote(this.projectPath, { cat, name: tlNoteName(h.name) });
    if (!f) return;
    if (h.id) await this.host.timeline.attachNote(this.projectPath, h.kind === 'location' ? 'location' : 'character', h.id, f.path);
    this.hints = null; this.sel = f.path; this.curCat = cat; this.draw();
  }
  entryRow(list, f, depth) {
    const row = list.createDiv({ cls: 'wr-wk-row' + (this.sel === f.path ? ' is-sel' : '') });
    row.addClass(depth ? 'wr-wk-e1' : 'wr-wk-e0');
    this.host.ui.icon(row.createSpan({ cls: 'wr-wk-ico' }), 'file-text');
    row.createSpan({ cls: 'wr-wk-name', text: f.basename }).setAttribute('dir', 'auto');
    const w = this.alone ? null : this.sharedOf(f);
    if (w) this.host.ui.icon(row.createSpan({ cls: 'wr-wk-ico wr-wk-shared', attr: { 'aria-label': 'From the shared wiki “' + w.name + '”' } }), 'library');
    row.setAttribute('draggable', 'true');
    row.addEventListener('click', async () => { await this.flushBody(); this.sel = f.path; this.curCat = this.catOf(f); this.draw(); });
    row.addEventListener('contextmenu', (e) => this.entryMenu(e, f));
    row.addEventListener('dragstart', (e) => { this.drag = f.path; e.dataTransfer.setData('text/plain', f.path); });
    row.addEventListener('dragend', () => { this.drag = null; });
    return row;
  }
  // ---- actions ----
  // New entry: the plugin asks for the name and category and makes the note (in Wiki, or the folder an older wiki kept that category in).
  newEntry(cat) { this.host.wiki.newEntry(this.projectPath, typeof cat === 'string' ? cat : this.curCat, (f) => { if (f) { this.sel = f.path; this.draw(); } }); }
  newCategory() {
    this.host.ui.askName('New category', '', async (v) => { const key = wkKey(v); if (!key) return; await this.host.wiki.addCat(this.projectPath, key); this.curCat = key; this.collapsed.delete(key); this.draw(); });   // the category appears as an empty group; drag entries in, or use + New entry
  }
  // Sets an entry's category. An empty one is kept as an explicit "no category", so a folder does not bring one back.
  async setCategory(f, key) {
    await this.setFm(f, (y) => { y[WK_CAT_PROP] = key; });
    if (key === 'character') await this.host.wiki.addNameAliases(f, 'character');
    if (key === 'event' && !this.alone) await this.host.wiki.linkEvent(f, {}, this.projectPath);   // an entry that becomes an event goes on the timeline (its date is set below the category)
  }
  async dropOn(key) {
    const src = this.drag; this.drag = null;
    const f = src && this.host.files.get(src);
    if (isFile(f) && this.catOf(f) !== key) await this.setCategory(f, key);
  }
  entryMenu(e, f) {
    e.preventDefault();
    const m = new Menu(this.host);
    m.addItem((i) => i.setTitle('Open in editor').setIcon('file-text').onClick(() => this.openNote(f)));
    m.addItem((i) => i.setTitle('Where does it appear?').setIcon('search').onClick(() => wikiMentionsDialog(this.host, f)));
    for (const t of this.moveTargets([f])) m.addItem((i) => i.setTitle('Move to ' + t.title).setIcon(t.wiki ? 'library' : 'folder-input').onClick(() => this.moveTo(t.files, t.wiki)));
    const w = this.sharedOf(f);
    m.addItem((i) => i.setTitle(w ? 'Delete (from every project)' : 'Delete').setIcon('trash').onClick(async () => { await this.host.files.trash(f); if (this.sel === f.path) this.sel = null; this.draw(); }));
    m.showAtMouseEvent(e);
  }
  catMenu(e, g) {
    e.preventDefault();
    const m = new Menu(this.host);
    if (!g.items.length && g.key && !wkIsBuiltin(g.key)) m.addItem((i) => i.setTitle('Delete this empty category').setIcon('trash').onClick(async () => { await this.host.wiki.dropCat(this.projectPath, g.key); this.draw(); }));
    if (g.items.length && g.key && !wkIsBuiltin(g.key)) m.addItem((i) => i.setTitle('Rename category').setIcon('pencil').onClick(() => {
      this.host.ui.askName('Rename category', g.label, async (v) => { const key = wkKey(v); if (!key || key === g.key) return; for (const it of g.items) await this.setCategory(it.f, key); this.draw(); });
    }));
    if (g.key) m.addItem((i) => i.setTitle('Remove this category from its entries').setIcon('x').onClick(async () => { for (const it of g.items) await this.setCategory(it.f, ''); this.draw(); }));
    if (g.key === 'character') m.addItem((i) => i.setTitle('Add first and last names as aliases').setIcon('tags').onClick(async () => { await this.host.wiki.addNameAliasesAll(this.projectPath); this.draw(); }));
    for (const t of this.moveTargets(g.items.map((x) => x.f))) m.addItem((i) => i.setTitle('Move ' + (t.files.length === 1 ? '1 entry' : t.files.length + ' entries') + ' to ' + t.title).setIcon(t.wiki ? 'library' : 'folder-input').onClick(() => this.moveTo(t.files, t.wiki)));
    m.addItem((i) => i.setTitle('New entry in ' + g.label.toLowerCase()).setIcon('plus').onClick(() => this.newEntry(g.key)));
    m.showAtMouseEvent(e);
  }
  async openNote(f) {
    await this.host.workspace.openInDen(f);
  }
  async setFm(f, fn) { await this.flushBody(); await this.host.files.processFrontMatter(f, fn); }
  // ---- the entry ----
  // An event entry's date: Day, Month and Year boxes that edit its event on the project's timeline (made on the first date).
  async drawEventDate(m, f) {
    const row = m.createDiv({ cls: 'wr-wk-catrow wr-wk-daterow' });
    row.createSpan({ cls: 'wr-wk-lab', text: 'Date' });
    const erow = m.createDiv({ cls: 'wr-wk-catrow wr-wk-daterow' });   // the optional end, placed now so it sits right under the date
    const ev = await this.host.wiki.eventOf(f, this.projectPath), parts = tlPartsOfDate(ev ? ev.date : null);
    const tl = () => this.host.timeline.open(this.projectPath, ev ? ev.id : undefined);
    if (!parts) {   // relative to another event: only the timeline can edit that
      row.createSpan({ cls: 'wr-hm-sub', text: ev.date.n + ' ' + ev.date.unit + ' from another event. ' });
      const b = row.createEl('button', { cls: 'wr-hm-btn', text: 'Edit in the timeline' }); b.addEventListener('click', tl);
      erow.remove();
      return;
    }
    const boxes = row.createDiv({ cls: 'wr-wk-datebox' });
    let start = ev ? ev.date : null, endB = null;
    tlDateBoxes(boxes, parts, async (date, problem) => { if (problem) return; start = date; if (endB) endB.recheck(); await this.host.wiki.linkEvent(f, { date }, this.projectPath); });
    // the optional end, for an event that lasts a while; the timeline draws it as a bar from start to end
    erow.createSpan({ cls: 'wr-wk-lab', text: 'Ends' });
    endB = tlDateBoxes(erow.createDiv({ cls: 'wr-wk-datebox' }), tlPartsOfDate(ev && ev.end ? ev.end : null) || {}, async (end, problem) => { if (!problem) await this.host.wiki.linkEvent(f, { end: end || null }, this.projectPath); }, false, { end: true, check: (end) => tlEndProblem(start, end) });
    if (ev) { const b = row.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Show this event on the timeline' } }); this.host.ui.icon(b.createSpan({ cls: 'wr-hm-btn-icon' }), 'clock'); b.createSpan({ text: 'Timeline' }); b.addEventListener('click', tl); }
  }
  async drawEntry(m, f) {
    const fm = this.fmOf(f);
    const head = m.createDiv({ cls: 'wr-wk-head' });
    const title = head.createEl('input', { cls: 'wr-wk-title', attr: { type: 'text', dir: 'auto', 'aria-label': 'Entry name' } });
    title.value = f.basename;
    title.addEventListener('change', async () => {
      const v = title.value.trim();
      if (!v || v === f.basename) { title.value = f.basename; return; }
      if (/[\\/:*?"<>|]/.test(v)) { this.host.ui.notice('The name cannot contain \\ / : * ? " < > |'); title.value = f.basename; return; }
      const to = f.parent.path + '/' + v + '.md';
      if (this.host.files.get(to)) { this.host.ui.notice('That name is taken.'); title.value = f.basename; return; }
      await this.flushBody(); await this.host.files.move(f, to); this.sel = to; this.draw();
    });
    const w = this.sharedOf(f), base = w ? w.path : this.projectPath, root = w ? w.path : this.projectPath + '/Wiki', dir = f.parent.path;
    const rel = dir === base || dir === root ? '' : dir.startsWith(root + '/') ? dir.slice(root.length + 1) : dir.slice(base.length + 1);
    head.createDiv({ cls: 'wr-hm-sub', text: rel ? 'in ' + rel : 'top level' });
    const open = head.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Open this note in the editor' } });
    this.host.ui.icon(open.createSpan({ cls: 'wr-hm-btn-icon' }), 'external-link'); open.createSpan({ text: 'Open in editor' });
    open.addEventListener('click', () => this.openNote(f));
    const where = head.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Find where this entry\'s name appears in the book' } });
    this.host.ui.icon(where.createSpan({ cls: 'wr-hm-btn-icon' }), 'search'); where.createSpan({ text: 'Where it appears' });
    where.addEventListener('click', () => wikiMentionsDialog(this.host, f));
    const cr = m.createDiv({ cls: 'wr-wk-catrow' });
    cr.createSpan({ cls: 'wr-wk-lab', text: 'Category' });
    const cur = this.catOf(f), cs = cr.createEl('select', { cls: 'wr-wk-catsel', attr: { 'aria-label': 'Category' } });
    for (const [k, l] of [['', 'None']].concat(wkOptions(this.entries().map((x) => this.catOf(x)).concat(cur, this.host.wiki.extraCats(this.projectPath))), [['__new__', 'New category…']])) { const o = cs.createEl('option', { text: l, value: k }); if (k === cur) o.selected = true; }
    cs.addEventListener('change', () => {
      if (cs.value !== '__new__') { this.setCategory(f, cs.value); return; }
      cs.value = cur;
      this.host.ui.askName('New category', '', (v) => { const key = wkKey(v); if (key) this.setCategory(f, key); });
    });
    // which wiki the entry is in, when there is a choice
    const seen = this.alone ? [] : this.host.sw.of(this.projectPath);
    if (seen.length) {
      const wr = m.createDiv({ cls: 'wr-wk-catrow' });
      wr.createSpan({ cls: 'wr-wk-lab', text: 'Belongs to' });
      const ws = wr.createEl('select', { cls: 'wr-wk-catsel', attr: { 'aria-label': 'Which wiki it belongs to' } }), now = w ? w.path : '';
      for (const [k, l] of [['', 'Only this project']].concat(seen.map((x) => [x.path, x.name + ' (shared)']))) { const o = ws.createEl('option', { text: l, value: k }); if (k === now) o.selected = true; }
      ws.value = now;
      ws.addEventListener('change', () => this.moveTo([f], seen.find((x) => x.path === ws.value) || null));
      if (w) { const n = this.host.sw.projects(w).length; wr.createSpan({ cls: 'wr-hm-sub', text: n === 1 ? 'Used by this project' : 'Used by ' + n + ' projects. A change here shows in all of them.' }); }
    }
    if (cur === 'event' && !this.alone) this.drawEventDate(m, f).catch((e) => console.error('Writer’s Den event date', e));   // the row is placed at once; its boxes fill in when the timeline is read
    const relBox = cur === 'character' && !this.alone ? m.createDiv({ cls: 'wr-wk-rel' }) : null;   // placed below the description once it exists, and filled in when the timeline is read
    const desc = m.createEl('input', { cls: 'wr-wk-desc', attr: { type: 'text', dir: 'auto', placeholder: 'Description (optional)', maxlength: '200' } });
    desc.value = fm.description ? String(fm.description) : '';
    desc.addEventListener('change', () => this.setFm(f, (x) => { const v = desc.value.trim(); if (v) x.description = v; else delete x.description; }));
    // aliases
    const al = m.createDiv({ cls: 'wr-wk-aliases' });
    al.createSpan({ cls: 'wr-wk-lab', text: 'Aliases' });
    for (const a of this.aliasesOf(f)) {
      const chip = al.createSpan({ cls: 'wr-wk-chip' }); chip.createSpan({ text: a }).setAttribute('dir', 'auto');
      const x = chip.createSpan({ cls: 'wr-wk-chip-x', text: '×', attr: { 'aria-label': 'Remove alias' } });
      x.addEventListener('click', () => this.setFm(f, (y) => { const cur = this.aliasesOf(f).filter((z) => z !== a); if (cur.length) { y.aliases = cur; delete y.alias; } else { delete y.aliases; delete y.alias; } }));
    }
    const add = al.createEl('input', { cls: 'wr-wk-chip-in', attr: { type: 'text', dir: 'auto', placeholder: '+ Add alias' } });
    add.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = add.value.trim(); if (!v) return;
      this.setFm(f, (y) => { const cur = this.aliasesOf(f); if (!cur.includes(v)) cur.push(v); y.aliases = cur; delete y.alias; });
    });
    // quick facts
    const qf = m.createDiv({ cls: 'wr-wk-facts' });
    qf.createDiv({ cls: 'wr-hm-eyebrow', text: 'Quick facts' });
    const facts = Object.keys(fm).filter((k) => !WK_RESERVED.has(k) && ['string', 'number', 'boolean'].includes(typeof fm[k]));
    for (const k of facts) this.factRow(qf, f, k, String(fm[k]));
    const addf = qf.createEl('button', { cls: 'wr-hm-btn', text: '+ Add a fact' });
    addf.addEventListener('click', () => { addf.remove(); this.factRow(qf, f, '', '', true); });
    // body
    const raw = await this.host.files.read(f);
    const mm = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
    const bodyText = (mm ? raw.slice(mm[0].length) : raw).replace(/^\s*\n/, '');
    const ta = m.createEl('textarea', { cls: 'wr-wk-text', attr: { dir: 'auto', placeholder: 'Write about this entry…', spellcheck: 'true' } });
    ta.value = bodyText;
    this._ta = { f, ta, seen: ta.value };
    if (relBox) { ta.after(relBox); this.drawRelations(relBox, f).catch((e) => console.error('Writer’s Den character relationships', e)); }   // the description comes first; the graph sits below it
    ta.addEventListener('input', () => { window.clearTimeout(this._save); this._save = window.setTimeout(() => this.flushBody(), 700); });
    ta.addEventListener('blur', () => this.flushBody());
    // links
    const linked = [];
    const rl = this.host.files.resolvedLinks();
    for (const src of Object.keys(rl)) if (src !== f.path && rl[src][f.path]) { const sf = this.host.files.get(src); if (isFile(sf)) linked.push(sf); }
    this.refList(m, 'Linked from', linked);
    const mentioned = this.refList(m, 'Mentioned in', []);
    this.findMentions(f).then((hits) => mentioned.set(hits));
    // detect
    const dt = m.createEl('label', { cls: 'wr-wk-detect' });
    const cb = dt.createEl('input', { attr: { type: 'checkbox' } }); cb.checked = fm.detect !== false;
    dt.createSpan({ text: ' Underline this name in chapters' });
    cb.addEventListener('change', () => this.setFm(f, (y) => { if (cb.checked) delete y.detect; else y.detect = false; }));
  }
  // A character's relationships: a small graph with this character in the middle and the people they are tied to
  // around them, as things stand at the end of the story. It reads and writes the same relationships as the Timeline,
  // so a tie made here shows there too (in force from the start), and one that changes at an event shows here.
  async drawRelations(box, f) {
    const r = await this.host.timeline.dataFor(this.projectPath);
    box.empty();
    const head = box.createDiv({ cls: 'wr-wk-rel-head' });
    head.createDiv({ cls: 'wr-hm-eyebrow', text: 'Relationships' });
    const d = r.data || tlEmpty(), ro = !!(r.error || r.readOnly);
    const order = tlResolveAll(d.events).placed.map((x) => x.ev.id), evTitle = (id) => { const e = d.events.find((x) => x.id === id); return e ? e.title : id; };
    const me = tlCharOfNote(d, f.path, this.host.wiki.namesOf(f)), rels = me ? tlCharRels(d, me, order) : [];
    const nameOf = (id) => { const c = d.characters.find((x) => x.id === id); return c && c.name ? c.name : id; };
    const noteOf = (id) => { const c = d.characters.find((x) => x.id === id), nf = c && c.note && this.host.files.get(c.note); return isFile(nf) && this.fmOf(nf).type === 'wiki' ? nf : null; };
    const go = async (nf) => { await this.flushBody(); this.sel = nf.path; this.curCat = this.catOf(nf); this.draw(); };
    if (r.exists && d.events.length) {
      const b = head.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': 'Open the timeline, where relationships can change at events' } });
      this.host.ui.icon(b.createSpan({ cls: 'wr-hm-btn-icon' }), 'clock'); b.createSpan({ text: 'Timeline' });
      b.addEventListener('click', () => this.host.timeline.open(this.projectPath));
    }
    // the graph
    const W = 300, H = 260, SVGNS = 'http://www.w3.org/2000/svg';
    const mk = (parent, tag, attrs) => { const e = box.ownerDocument.createElementNS(SVGNS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
    const gbox = box.createDiv({ cls: 'wr-wk-rel-graph' }); if (!rels.length) gbox.hide();
    const svg = mk(gbox, 'svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': 'How ' + f.basename + ' is related to other characters. Drag the circles to move them.' });
    const pos = tlStarPos(rels.length, W, H, 40), lineG = mk(svg, 'g', {}), labG = mk(svg, 'g', {});
    const nodes = [], edges = [];
    const node = (x, y, big, name, color, nf) => {
      const g = mk(svg, 'g', { class: 'wr-tl-node wr-wk-rel-node' + (nf ? '' : ' is-still') }), r0 = big ? 15 : 11;
      const ring = mk(g, 'circle', { class: 'wr-tl-nodering', r: r0 + 3 });
      const dot = mk(g, 'circle', { class: 'wr-tl-nodedot', r: r0 }); if (color) dot.style.setProperty('--tl-c', color);
      const bg = mk(g, 'rect', { class: 'wr-tl-nodebg', rx: 4 }), text = mk(g, 'text', { class: 'wr-tl-nodel', 'text-anchor': 'middle' }); text.textContent = tlShortName(name);
      if (nf) {
        Object.entries({ tabindex: '0', role: 'link', 'aria-label': 'Open ' + name + '’s page' }).forEach(([k, v]) => g.setAttribute(k, v));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(nf); } });
      }
      nodes.push({ x, y, r: r0, g, ring, dot, text, bg, nf });
    };
    node(W / 2, H / 2, true, f.basename, me ? tlColorOf(d, 'char', me) : null, null);   // node 0: this character, held in the middle
    rels.forEach((x, i) => {
      node(pos[i].x, pos[i].y, false, nameOf(x.other), tlColorOf(d, 'char', x.other), noteOf(x.other));
      const t = mk(labG, 'text', { class: 'wr-tl-edgel', 'text-anchor': 'middle' }); t.textContent = x.label;
      edges.push({ a: 0, b: i + 1, t: 0.6, line: mk(lineG, 'line', { class: 'wr-tl-edge' + (x.dashed ? ' is-dashed' : '') }), text: t });   // the label a little past the middle, clear of the name under the centre
    });
    if (rels.length) tlPlayGraph(svg, nodes, edges, { w: W, h: H, margin: 34, len: 120, anchor: 0, auto: true, onTap: (i) => { if (nodes[i].nf) go(nodes[i].nf); } });
    if (r.error) { box.createDiv({ cls: 'wr-hm-sub', text: 'This project’s _timeline.json is ' + r.error + ', so relationships can’t be changed here.' }); return; }
    if (r.readOnly && r.exists) box.createDiv({ cls: 'wr-hm-sub', text: 'The timeline was made by a newer Writer’s Den, so relationships can’t be changed here.' });
    if (!rels.length) box.createDiv({ cls: 'wr-hm-sub', text: 'No relationships yet. Add one below, or in the Timeline where they can change at events.' });
    // the list: one row per relationship, with how it changed through the story
    const edit = async (fn) => { const ok = await this.host.timeline.edit(this.projectPath, (dd) => { fn(dd); return true; }, true); if (ok) { await this.flushBody(); this.draw(); } };
    for (const x of rels) {
      const row = box.createDiv({ cls: 'wr-wk-rel-row' }), nf = noteOf(x.other);
      const who = row.createSpan({ cls: 'wr-wk-rel-who' + (nf ? ' is-link' : ''), text: nameOf(x.other) }); who.setAttribute('dir', 'auto');
      if (nf) who.addEventListener('click', () => go(nf));
      // every phase of the tie can be changed here, the same as on the Timeline: one line per phase, in story order
      // (most ties have just one). A phase that starts at an event stays at that event; only its kind and label change.
      const many = x.steps.length > 1;
      if (ro) {
        row.createSpan({ cls: 'wr-hm-sub', text: x.steps.map((s, i) => s.label + ' ' + tlStepWhen(s.from, i, evTitle)).join(' → ') }).setAttribute('dir', 'auto');
        continue;
      }
      x.steps.forEach((s, i) => {
        const line = many ? box.createDiv({ cls: 'wr-wk-rel-row wr-wk-rel-phase' }) : row;
        const when = tlStepWhen(s.from, i, evTitle);
        if (many) line.createSpan({ cls: 'wr-hm-sub wr-wk-rel-when', text: when }).setAttribute('dir', 'auto');
        else if (s.from !== TL_START) box.createDiv({ cls: 'wr-hm-sub wr-wk-rel-note', text: 'Starts at “' + evTitle(s.from) + '” on the Timeline' }).setAttribute('dir', 'auto');
        const k = tlKindSelect(this.host, line, d, s.kind, { 'aria-label': 'Kind of relationship with ' + nameOf(x.other) + ' ' + when });
        const l = line.createEl('input', { cls: 'wr-wk-rel-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } }); l.value = s.own;
        const save = () => edit((dd) => tlAddPhase(dd, me, x.other, s.from, tlKindOfSelect(dd, k), l.value.trim()));
        k.addEventListener('change', save); l.addEventListener('change', save);
        const atEvent = s.from !== TL_START;
        const tip = atEvent ? 'Remove this change at “' + evTitle(s.from) + '” (it goes from the Timeline too)' : many ? 'Remove how they start out' : 'Remove this relationship';
        const del = line.createEl('button', { cls: 'wr-wk-rel-x', text: '×', attr: { 'aria-label': tip } });
        let armed = 0;
        del.addEventListener('click', () => {
          // a change set at an event takes a second click, since it also comes off the Timeline
          if (atEvent && !armed) {
            del.setText('Remove?'); del.addClass('mod-warning');
            armed = window.setTimeout(() => { armed = 0; del.setText('×'); del.removeClass('mod-warning'); }, 4000);
            return;
          }
          window.clearTimeout(armed);
          edit((dd) => tlRemovePhase(dd, me, x.other, s.from));
        });
      });
    }
    if (ro) return;
    // add one: anyone on the timeline or in the wiki's characters, not yet tied to this character
    const taken = new Set(rels.map((x) => x.other)); if (me) taken.add(me);
    const opts = d.characters.filter((c) => !taken.has(c.id) && c.note !== f.path).map((c) => ({ v: 'c:' + c.id, name: c.name || c.id }));
    const onTl = new Set(d.characters.map((c) => c.note).filter(Boolean)), tlNames = new Set(d.characters.map((c) => String(c.name || '').toLowerCase()));
    for (const w of this.host.timeline.wikiEntries(this.projectPath, 'character')) if (w.path !== f.path && !onTl.has(w.path) && !tlNames.has(w.name.toLowerCase())) opts.push({ v: 'w:' + w.path, name: w.name });
    opts.sort((a, b) => a.name.localeCompare(b.name));
    if (!opts.length) { if (!rels.length) box.createDiv({ cls: 'wr-hm-sub', text: 'Add another character to the wiki to tie them together.' }); return; }
    const add = box.createDiv({ cls: 'wr-wk-rel-row wr-wk-rel-add' });
    const who = add.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Character' } });
    who.createEl('option', { value: '', text: 'Add a relationship with…' });
    for (const o of opts) who.createEl('option', { value: o.v, text: o.name });
    const k = tlKindSelect(this.host, add, d, 'friend', { 'aria-label': 'Kind of relationship' });
    const l = add.createEl('input', { cls: 'wr-wk-rel-lab', attr: { type: 'text', placeholder: 'Label (optional)', 'aria-label': 'Label', dir: 'auto' } });
    const btn = add.createEl('button', { cls: 'mod-cta', text: 'Add' });
    btn.addEventListener('click', () => {
      if (!who.value) { who.focus(); return; }
      const pick = who.value, label = l.value.trim();
      edit((dd) => {
        const a = tlEnsureChar(dd, f.basename, f.path);
        const b = pick.startsWith('c:') ? pick.slice(2) : tlEnsureChar(dd, tlBase(pick.slice(2)), pick.slice(2));
        tlAddPhase(dd, a, b, TL_START, tlKindOfSelect(dd, k), label);
      });
    });
  }
  factRow(parent, f, key, val, focus) {
    const row = parent.createDiv({ cls: 'wr-wk-fact' });
    const k = row.createEl('input', { cls: 'wr-wk-fact-k', attr: { type: 'text', placeholder: 'Fact', dir: 'auto' } }); k.value = key;
    const v = row.createEl('input', { cls: 'wr-wk-fact-v', attr: { type: 'text', placeholder: 'Value', dir: 'auto' } }); v.value = val;
    const x = row.createSpan({ cls: 'wr-wk-chip-x', text: '×', attr: { 'aria-label': 'Remove fact' } });
    let cur = key;
    const save = async () => {
      const nk = k.value.trim(), nv = v.value.trim();
      if (!nk) return;
      if (WK_RESERVED.has(nk.toLowerCase())) { this.host.ui.notice('"' + nk + '" is used by Writer’s Den. Pick another fact name.'); return; }
      await this.setFm(f, (y) => { if (cur && cur !== nk) delete y[cur]; y[nk] = nv; });
      cur = nk;
    };
    k.addEventListener('change', save); v.addEventListener('change', save);
    x.addEventListener('click', () => { if (!cur) { row.remove(); return; } this.setFm(f, (y) => { delete y[cur]; }); });
    if (focus) window.setTimeout(() => k.focus(), 0);
  }
  // A collapsible list of notes; returns {set(items)} where an item is a file or {f, n}.
  refList(m, label, files) {
    const det = m.createEl('details', { cls: 'wr-wk-refs' });
    const sum = det.createEl('summary', { text: label + ' ' + files.length });
    const body = det.createDiv();
    const set = (items) => {
      sum.setText(label + ' ' + items.length); body.empty();
      for (const it of items) {
        const f = it.f || it, r = body.createDiv({ cls: 'wr-wk-ref' });
        r.createSpan({ text: f.basename }).setAttribute('dir', 'auto');
        if (it.book) r.createSpan({ cls: 'wr-hm-sub', text: ' · ' + it.book });
        if (it.n) r.createSpan({ cls: 'wr-hm-sub', text: ' · ' + it.n + (it.n === 1 ? ' time' : ' times') });
        r.addEventListener('click', async () => { await this.host.workspace.openInDen(f); });
      }
    };
    set(files);
    return { set };
  }
  async findMentions(f) {
    const regs = wikiRegexes(this.host.wiki.namesOf(f)), out = [], paths = this.host.sw.bookPaths(f) || [this.projectPath];   // a shared entry: every project that uses it
    if (!regs.length) return out;
    for (const c of this.host.files.markdown()) {
      const book = paths.find((p) => c.path.startsWith(p + '/'));
      if (!book || c.name.startsWith('_') || c === f) continue;
      if (['wiki', 'outline', 'cards', 'project', 'order'].includes(this.fmOf(c).type)) continue;
      let text = ''; try { text = await this.host.files.cachedRead(c); } catch { continue; }
      const n = wikiMatches(text, regs).length;
      if (n) out.push({ f: c, n, book: book === this.projectPath ? '' : book.split('/').pop() });
    }
    return out.sort((a, b) => b.n - a.n);
  }
  // Saves the body textarea back into the note, keeping its frontmatter as it is on disk.
  async flushBody() {
    window.clearTimeout(this._save); this._save = null;
    const t = this._ta; if (!t || !t.ta.isConnected) { this._ta = null; return; }
    const val = t.ta.value;
    if (val === t.seen) return;   // nothing typed here, so the note may have newer text than this box
    t.seen = val;
    await this.host.files.process(t.f, (raw) => {
      const mm = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
      const head = mm ? mm[0] : '';
      const cur = (mm ? raw.slice(head.length) : raw).replace(/^\s*\n/, '');
      if (cur === val) return raw;
      return head + (head ? '\n' : '') + val;
    });
  }
}


module.exports = { WikiUI };
