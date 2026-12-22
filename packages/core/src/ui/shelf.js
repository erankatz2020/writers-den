'use strict';
// The Shelf screen: the project's files as a grid, a list or details, with favorites, tags, folders, drag and drop,
// keyboard use, a trash and the New / Import / Compile buttons. Also the slide-in drawer (the same class in a panel).
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian. The tab itself stays a thin view in the plugin.
const { applyDir, isRtlEl } = require('./direction');
const { MS_FM, MS_LINK, SHELF_REF_EXT, SHELF_REF_ICONS, SH_COLORS, SH_VIEWS, TYPE_ICONS } = require('../logic/shelf');
const { docxToMarkdown, rtfToText } = require('../logic/import');
const { Menu } = require('./menu');

// A note, not a folder (a folder has children).
const isFile = (f) => !!f && !f.children;

class ShelfUI {
  constructor(host, contentEl) {
    this.host = host;
    this.contentEl = contentEl;
    this.rootPath = null;      // folder the breadcrumb starts from ('' = vault root)
    this.cwd = '';             // folder shown now
    this.query = '';
    this.show = 'all';         // 'all' | 'fav' | 'tags' | 'recent'
    this.tagSel = new Set();
    this.sel = new Set();      // selected paths
    this.anchor = null;
    this.focusPath = null;     // keyboard focus
    this.items = [];
    this.flat = false;
    this.typed = '';
    this.dragPaths = null;
    this.onPicked = null;      // called after a file is opened (the slide-in uses it to close itself)
    this.onEscape = null;
    this._t = null; this._tok = 0;
  }

  async start() {
    try {
      this.contentEl.addClass('wr-sh');
      this.contentEl.tabIndex = -1;
      this.contentEl.setText('Loading shelf...');
      const again = () => { if (!this.contentEl.isConnected) return; window.clearTimeout(this._t); this._t = window.setTimeout(() => this.render(), 150); };
      this.host.files.onChange(again);
      this.contentEl.addEventListener('keydown', (e) => this.onKey(e));
      const onItem = (e) => e.target.closest && e.target.closest('.wr-sh-tile, input, select, button, .clickable-icon, .wr-sh-crumb');
      this.contentEl.addEventListener('contextmenu', (e) => { if (onItem(e)) return; this.bgMenu(e, this.folder(this.cwd) || this.host.files.root()); });
      // dropping on the empty space below the list puts the item at the very end, at the top level
      const ce = this.contentEl;
      ce.addEventListener('dragover', (e) => { if (!this.dragPaths || onItem(e)) return; e.preventDefault(); ce.addClass('is-drop-end'); });
      ce.addEventListener('dragleave', (e) => { if (!ce.contains(e.relatedTarget)) ce.removeClass('is-drop-end'); });
      ce.addEventListener('drop', async (e) => {
        ce.removeClass('is-drop-end');
        if (!this.dragPaths || onItem(e)) return;
        e.preventDefault();
        const paths = this.dragPaths; this.dragPaths = null;
        await this.dropAtEnd(paths);
      });
      ce.addEventListener('dragend', () => ce.removeClass('is-drop-end'));
      // files dragged in from Finder / the desktop: dropped on a folder they go into it, anywhere else into the folder you are in
      const outside = (e) => !this.dragPaths && this.show !== 'trash' && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
      const dropFolder = (e) => {
        const tile = e.target.closest && e.target.closest('.wr-sh-tile');
        const f = tile && tile.dataset.path ? this.host.files.get(tile.dataset.path) : null;
        return f && f.children ? { path: f.path, tile } : { path: this.cwd, tile: null };
      };
      const clearFiles = () => { ce.removeClass('is-drop-files'); ce.querySelectorAll('.wr-sh-tile.is-drop-files').forEach((x) => x.removeClass('is-drop-files')); };
      ce.addEventListener('dragover', (e) => {
        if (!outside(e)) return;
        e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
        clearFiles();
        const d = dropFolder(e);
        if (d.tile) d.tile.addClass('is-drop-files'); else ce.addClass('is-drop-files');
      });
      ce.addEventListener('dragleave', (e) => { if (!ce.contains(e.relatedTarget)) clearFiles(); });
      ce.addEventListener('drop', async (e) => {
        if (!outside(e)) return;
        e.preventDefault(); e.stopPropagation();
        const d = dropFolder(e);
        clearFiles();
        await this.addOutsideFiles(Array.from(e.dataTransfer.files || []), d.path);
      });
      this.contentEl.addEventListener('click', (e) => { if (!onItem(e) && this.sel.size) { this.sel.clear(); this.refreshSel(); } });
      this.syncRoot(true);
      await this.render();
    } catch (e) {
      console.error('Writer’s Den shelf open', e);
      this.contentEl.empty();
      this.contentEl.createDiv({ text: 'Shelf open error: ' + (e && e.message ? e.message : e) + '\n' + String(e && e.stack || '').split('\n').slice(0, 3).join('\n'), attr: { style: 'white-space: pre-wrap; padding: 10px; color: var(--wd-text-error); font-size: 12px;' } });
    }
  }

  // The shelf follows the project of the note you are in.
  syncRoot(force) {
    const proj = this.host.shelf.projectFolder(this.host.workspace.currentFile());
    const root = proj ? proj.path : '';
    if (force || root !== this.rootPath) { this.rootPath = root; this.cwd = root; this.show = 'all'; this.tagSel.clear(); this.sel.clear(); }
  }
  followContext() { const before = this.rootPath; this.syncRoot(false); if (this.rootPath !== before) this.render(); else this.refreshCurrent(); }
  refreshCurrent() { const f = this.host.workspace.currentFile(); this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => t.toggleClass('is-current', !!f && t.dataset.path === f.path)); }
  refreshSel() { this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => t.toggleClass('is-selected', this.sel.has(t.dataset.path))); }

  folder(path) { const f = path ? this.host.files.get(path) : this.host.files.root(); return f && f.children ? f : null; }
  visible(f) {
    if (f.name.startsWith('_') || f.name.startsWith('.')) return false;
    if (f.children) return true;
    return f.extension === 'md' || f.extension === 'canvas' || SHELF_REF_EXT.has(String(f.extension).toLowerCase());
  }
  allFiles(folder, out) {
    for (const c of folder.children) { if (!this.visible(c)) continue; if (c.children) this.allFiles(c, out); else out.push(c); }
    return out;
  }
  fmOf(f) { return this.host.files.frontmatter(f) || {}; }
  isFav(f) { const v = this.fmOf(f).favorite; return v === true || v === 'true'; }
  tagsOf(f) { const t = this.host.files.tags(f); return [...new Set(t.map((x) => x.replace(/^#/, '')))]; }
  descOf(f) { const d = this.fmOf(f).description; return d ? String(d) : ''; }
  allTags() {
    const root = this.folder(this.rootPath || '') || this.host.files.root();
    const set = new Set();
    for (const f of this.allFiles(root, [])) for (const t of this.tagsOf(f)) set.add(t);
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  // _order.md: "- name" lines, one per file (the Shelf is a flat list).
  async readOrder(folder) {
    const f = this.host.files.get((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md');
    if (!(isFile(f))) return [];
    const t = await this.host.files.read(f);
    return t.split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
  }
  async writeOrder(folder, entries) {
    const path = (folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + entries.map((e) => '- ' + e.name).join('\n') + '\n';
    const f = this.host.files.get(path);
    if (isFile(f)) await this.host.files.process(f, () => text); else await this.host.files.create(path, text);
    await this.host.project.renumberFromOrder(folder, entries.map((e) => e.name));
  }
  async sorted(folder, items) {
    const s = this.host.settings.get();
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const folderFirst = (a, b) => (a.children ? 0 : 1) - (b.children ? 0 : 1);
    if (s.shelfSort === 'name') return items.sort((a, b) => folderFirst(a, b) || byName(a, b));
    if (s.shelfSort === 'recent') return items.sort((a, b) => folderFirst(a, b) || ((b.stat ? b.stat.mtime : 0) - (a.stat ? a.stat.mtime : 0)));
    const order = await this.readOrder(folder);
    const idx = new Map(order.map((e, i) => [e.name, i]));
    const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
    return this.host.project.byChapterNumber(items.sort((a, b) => pos(a) - pos(b) || folderFirst(a, b) || byName(a, b)));
  }
  async entriesOf(folder) {
    const cur = await this.sorted(folder, folder.children.filter((c) => this.visible(c)));
    return cur.map((c) => ({ name: c.name }));
  }
  async duplicate(files) {
    for (const x of files) {
      const nf = await this.copyFile(x, x.parent);
      if (this.host.settings.get().shelfSort === 'manual' && !this.flat && x.parent) await this.placeAfter(x.parent, nf, x);
    }
  }
  // A duplicate lands right after its original.
  async placeAfter(folder, nf, orig) {
    const entries = (await this.entriesOf(folder)).filter((e) => e.name !== nf.name);
    const oi = entries.findIndex((e) => e.name === orig.name);
    if (oi < 0) return;
    entries.splice(oi + 1, 0, { name: nf.name });
    await this.writeOrder(folder, entries);
    this.render();
  }
  iconFor(f) {
    if (f.children) return 'folder';
    if (f.extension === 'canvas') return 'layout-dashboard';
    if (SHELF_REF_ICONS[String(f.extension).toLowerCase()]) return SHELF_REF_ICONS[String(f.extension).toLowerCase()];
    const t = this.fmOf(f).type;
    return TYPE_ICONS[t] || 'file-text';
  }

  async render() {
    try { await this.draw(); }
    catch (e) {
      console.error('Writer’s Den shelf', e);
      this.contentEl.empty();
      this.contentEl.createDiv({ text: 'Shelf error: ' + (e && e.message ? e.message : e) + (e && e.stack ? '\n' + String(e.stack).split('\n').slice(0, 3).join('\n') : ''), attr: { style: 'white-space: pre-wrap; padding: 10px; color: var(--wd-text-error); font-size: 12px;' } });
    }
  }

  async draw() {
    const el = this.contentEl, s = this.host.settings.get();
    const tok = ++this._tok;
    const doc = this.contentEl.ownerDocument, keepFocus = doc.activeElement && doc.activeElement.classList.contains('wr-sh-search');
    const folder = this.folder(this.cwd) || this.folder(this.rootPath) || this.host.files.root();
    this.cwd = folder.path === '/' ? '' : folder.path;
    const rootFolder = this.folder(this.rootPath || '') || this.host.files.root();
    const q = this.query.trim().toLowerCase();
    const flat = this.show !== 'all' || !!q;

    let items;
    if (flat) {
      items = this.show === 'trash' ? this.trashItems() : this.allFiles(rootFolder, []);
      if (this.show === 'fav') items = items.filter((f) => this.isFav(f));
      else if (this.show === 'tags') items = items.filter((f) => { const t = this.tagsOf(f); return this.tagSel.size ? [...this.tagSel].every((x) => t.includes(x)) : t.length > 0; });
      if (q) items = items.filter((f) => f.basename.toLowerCase().includes(q));
      if (this.show === 'recent') items = items.sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 40);
      else items.sort((a, b) => a.basename.localeCompare(b.basename, undefined, { numeric: true }));
    } else {
      items = await this.sorted(folder, folder.children.filter((f) => this.visible(f)));
    }
    if (tok !== this._tok) return;
    this.items = items; this.flat = flat;
    const view = s.shelfView;

    el.empty(); applyDir(this.host, el, this.rootPath);
    const head = el.createDiv({ cls: 'wr-np-head' });
    const left = head.createDiv({ cls: 'wr-np-headtext' });
    left.createSpan({ cls: 'wr-np-title', text: 'Shelf' });
    const rootObj = this.rootPath ? this.host.files.get(this.rootPath) : null;
    left.createSpan({ cls: 'wr-np-proj', text: rootObj ? rootObj.name : 'Main (no project)' });
    const btns = head.createDiv({ cls: 'wr-np-btns' });
    const ib = (parent, icon, label, fn, extra) => { const b = parent.createDiv({ cls: 'clickable-icon wr-np-btn' + (extra ? ' ' + extra : ''), attr: { 'aria-label': label } }); this.host.ui.icon(b, icon); b.addEventListener('click', fn); return b; };
    ib(btns, 'file-plus', 'New file', () => this.newFile(folder));
    ib(btns, 'folder-plus', 'New folder', () => this.newFolder(folder));
    ib(btns, 'book-plus', 'New Project', () => { if (this.onPicked) this.onPicked(); this.host.ui.askNewProject(); });
    ib(btns, 'upload', 'Add files (notes become notes; PDF, Word and RTF files are kept as they are)', () => this.importFiles(folder));
    ib(btns, 'file-output', 'Compile / export this project', () => this.host.shelf.openCompile(rootObj && rootObj.children ? rootObj : null));
    const nextView = SH_VIEWS[(SH_VIEWS.indexOf(view) + 1) % SH_VIEWS.length];
    ib(btns, { grid: 'list', list: 'table', details: 'layout-grid' }[view] || 'list', 'View: ' + view + ' (click for ' + nextView + ')', async () => { s.shelfView = nextView; await this.host.settings.save(); this.render(); });

    const bar = el.createDiv({ cls: 'wr-sh-bar' });
    const search = bar.createEl('input', { cls: 'wr-sh-search', attr: { type: 'text', placeholder: 'Search by name', dir: 'auto', 'aria-label': 'Search files by name' } });
    search.value = this.query;
    search.addEventListener('input', () => { this.query = search.value; window.clearTimeout(this._q); this._q = window.setTimeout(() => this.render(), 120); });
    search.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); this.focusList(); } });
    const sort = bar.createEl('select', { cls: 'dropdown wr-sh-sort', attr: { 'aria-label': 'Sort: manual order, by name, or most recently edited' } });
    for (const [k, l] of [['manual', 'Manual'], ['name', 'Name'], ['recent', 'Recent']]) { const o = sort.createEl('option', { text: l, value: k }); if (s.shelfSort === k) o.selected = true; }
    sort.addEventListener('change', async () => { s.shelfSort = sort.value; await this.host.settings.save(); this.render(); });

    const filters = el.createDiv({ cls: 'wr-sh-filters' });
    filters.createSpan({ cls: 'wr-sh-filters-label', text: 'Show' });
    for (const [k, icon, label] of [['fav', 'star', 'Favorites'], ['tags', 'tag', 'Tags'], ['recent', 'clock', 'Recent'], ['trash', 'trash-2', 'Trash']]) {
      const b = ib(filters, icon, label, (e) => {
        if (k === 'tags') { this.tagMenu(e); return; }
        this.show = this.show === k ? 'all' : k; this.render();
      }, this.show === k ? 'is-active' : '');
      if (k === 'tags' && this.tagSel.size) b.createSpan({ cls: 'wr-sh-badge', text: String(this.tagSel.size) });
    }
    if (this.show !== 'all') filters.createSpan({ cls: 'wr-sh-filters-label', text: { fav: 'Favorites', tags: this.tagSel.size ? [...this.tagSel].map((t) => '#' + t).join(' ') : 'Tagged', recent: 'Recently edited', trash: 'Trash (right-click to restore)' }[this.show] });

    const crumbs = el.createDiv({ cls: 'wr-sh-crumbs' });
    const rootName = this.rootPath ? this.rootPath.split('/').pop() : 'Main';
    const parts = [{ name: rootName, path: this.rootPath || '' }];
    if (this.cwd !== (this.rootPath || '')) {
      const rel = this.cwd.slice(this.rootPath ? this.rootPath.length + 1 : 0).split('/');
      let acc = this.rootPath || '';
      for (const p of rel) { acc = acc ? acc + '/' + p : p; parts.push({ name: p, path: acc }); }
    }
    parts.forEach((p, i) => {
      if (i) crumbs.createSpan({ cls: 'wr-sh-sep', text: '›' });
      const c = crumbs.createSpan({ cls: 'wr-sh-crumb' + (i === parts.length - 1 ? ' is-last' : ''), text: p.name });
      c.setAttribute('dir', 'auto');
      c.setAttribute('aria-label', 'Go to this folder');
      c.addEventListener('click', () => { this.cwd = p.path; this.query = ''; this.show = 'all'; this.render(); });
      this.dropOn(c, p.path);
    });

    const grid = el.createDiv({ cls: 'wr-sh-items is-' + view });
    const cur = this.host.workspace.currentFile();
    for (const f of items) {
      const t = grid.createDiv({ cls: 'wr-sh-tile' + (cur && f.path === cur.path ? ' is-current' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      const ic = t.createDiv({ cls: 'wr-sh-icon' });
      this.host.ui.icon(ic, this.iconFor(f));
      const col = f.children && s.shelfColors ? s.shelfColors[f.path] : null;
      if (col) { ic.style.color = col; const sv = ic.querySelector('svg'); if (sv) { sv.style.color = col; sv.style.stroke = col; sv.style.fill = col + '33'; } }
      const label = t.createDiv({ cls: 'wr-sh-label' });
      const nm = label.createDiv({ cls: 'wr-sh-name-text', text: f.children ? f.name : f.basename });
      nm.setAttribute('dir', 'auto');
      if (flat && f.parent && f.parent.path !== (this.rootPath || '')) label.createDiv({ cls: 'wr-sh-sub', text: f.parent.path });
      const tl = !f.children && this.host.shelf.tlLink(f.path);
      if (tl) { const ck = t.createDiv({ cls: 'wr-sh-tl', attr: { 'aria-label': 'Linked to an event on the timeline. Click to show it.' } }); this.host.ui.icon(ck, 'clock'); ck.addEventListener('click', (e) => { e.stopPropagation(); this.host.timeline.open(tl.project, tl.id); }); }
      if (view === 'details' && !f.children) {
        const tg = this.tagsOf(f);
        if (tg.length) { const row = label.createDiv({ cls: 'wr-sh-tags' }); for (const x of tg) row.createSpan({ cls: 'wr-sh-tag', text: '#' + x }); }
        const d = t.createDiv({ cls: 'wr-sh-desc', text: this.descOf(f) || '—' });
        d.setAttribute('dir', 'auto');
        if (f.extension === 'md') d.addEventListener('click', (e) => { e.stopPropagation(); this.editDesc(f); });
        t.createDiv({ cls: 'wr-sh-date', text: f.stat ? new Date(f.stat.mtime).toLocaleDateString() : '', attr: { title: f.stat ? 'Created ' + new Date(f.stat.ctime).toLocaleDateString() : '' } });
      }
      if (!f.children && f.extension === 'md') {
        const fav = this.isFav(f);
        const star = t.createDiv({ cls: 'wr-sh-star' + (fav ? ' is-fav' : ''), attr: { 'aria-label': fav ? 'Remove from favorites' : 'Favorite' } });
        this.host.ui.icon(star, 'star');
        star.addEventListener('click', (e) => { e.stopPropagation(); this.toggleFav([f]); });
      }
      t.addEventListener('click', (e) => this.onTileClick(e, f));
      t.addEventListener('contextmenu', (e) => this.menu(e, f, folder));
      this.dnd(t, f, folder, flat);
    }
    if (this.show === 'trash' && items.length) { const eb = el.createEl('button', { cls: 'wr-sh-empty-trash', text: 'Empty trash', attr: { 'aria-label': 'Delete everything in the trash for good' } }); eb.addEventListener('click', () => this.deleteFiles(items, true)); el.insertBefore(eb, grid); }
    if (!items.length) grid.createDiv({ cls: 'wr-np-empty', text: this.show === 'trash' ? 'The trash is empty.' : flat ? 'Nothing here.' : 'Empty. Use the buttons above to add a file or folder, or drop files here.' });
    if (keepFocus) { const i = el.querySelector('.wr-sh-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    this.applyFocus(false);
  }

  // ---- click, selection ----
  onTileClick(e, f) {
    if (e.shiftKey) {
      const list = this.items.map((x) => x.path);
      const a = this.anchor && list.includes(this.anchor) ? list.indexOf(this.anchor) : list.indexOf(f.path);
      const b = list.indexOf(f.path);
      this.sel = new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1));
      this.refreshSel(); return;
    }
    if (e.altKey) {
      if (this.sel.has(f.path)) this.sel.delete(f.path); else this.sel.add(f.path);
      this.anchor = f.path; this.refreshSel(); return;
    }
    this.anchor = f.path;
    if (this.sel.size) { this.sel.clear(); this.refreshSel(); }
    this.focusPath = f.path;
    this.openItem(f, e.metaKey || e.ctrlKey);
  }
  targetsFor(f) {
    if (this.sel.has(f.path) && this.sel.size > 1) return [...this.sel].map((p) => this.host.files.get(p)).filter(Boolean);
    return [f];
  }

  // ---- drag and drop ----
  dropOn(el, destPath) {
    el.addEventListener('dragover', (e) => { if (this.dragPaths) { e.preventDefault(); el.addClass('is-over'); } });
    el.addEventListener('dragleave', () => el.removeClass('is-over'));
    el.addEventListener('drop', async (e) => {
      el.removeClass('is-over');
      if (!this.dragPaths) return;
      e.preventDefault();
      const paths = this.dragPaths; this.dragPaths = null;
      await this.moveMany(paths, destPath);
    });
  }
  // Files dropped from outside Obsidian become project files (see addFilesToFolder).
  async addOutsideFiles(files, destPath) { await this.host.files.addDropped(files, destPath); }
  async moveMany(paths, destPath) {
    for (const p of paths) await this.moveInto(this.host.files.get(p), destPath);
  }
  async moveInto(src, destPath) {
    if (!src) return;
    const destFolder = this.folder(destPath);
    if (!destFolder || (src.parent && src.parent.path === destFolder.path) || destFolder.path === src.path || destFolder.path.startsWith(src.path + '/')) return;
    const np = (destPath && destPath !== '/' ? destPath + '/' : '') + src.name;
    if (this.host.files.get(np)) { this.host.ui.notice('"' + src.name + '" already exists there.'); return; }
    await this.host.files.move(src, np);
    this.host.ui.notice('Moved to ' + (destFolder.name || 'Main'));
  }
  dnd(t, f, folder, flat) {
    t.draggable = true;
    t.addEventListener('dragstart', (e) => {
      if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
      const paths = this.sel.size > 1 && this.sel.has(f.path) ? [...this.sel] : [f.path];
      this.dragPaths = paths; this.host.shelf.setDragFile(paths[0]);
      e.dataTransfer.effectAllowed = 'copyMove';
      // dropped into a note's text, this becomes a link to the file
      const src = this.host.workspace.currentFile();
      const links = paths.map((p) => { const x = this.host.files.get(p); return x && !x.children ? this.host.files.link(x, src ? src.path : '') : p; });
      e.dataTransfer.setData('text/plain', links.join('\n'));
      t.addClass('is-dragging');
    });
    t.addEventListener('dragend', () => { this.dragPaths = null; this.host.shelf.setDragFile(null); t.removeClass('is-dragging'); });
    // Where would a drop land? Top half = before this row, bottom half = after it.
    const where = (e) => {
      if (f.children) return 'into';
      const r = t.getBoundingClientRect();
      const after = (e.clientY - r.top) > r.height / 2;
      return after ? 'after' : 'before';
    };
    const clear = () => { for (const c of ['is-into', 'is-drop-before', 'is-drop-after']) t.removeClass(c); };
    t.addEventListener('dragover', (e) => {
      if (!this.dragPaths || this.dragPaths.includes(f.path)) return;
      e.preventDefault();
      clear();
      t.addClass('is-' + (f.children ? 'into' : 'drop-' + where(e)));
    });
    t.addEventListener('dragleave', clear);
    t.addEventListener('drop', async (e) => {
      const pos = where(e);
      clear();
      if (!this.dragPaths || this.dragPaths.includes(f.path)) return;
      e.preventDefault();
      const paths = this.dragPaths; this.dragPaths = null;
      if (f.children) { await this.moveMany(paths, f.path); return; }
      const srcs = paths.map((p) => this.host.files.get(p)).filter(Boolean);
      if (flat || srcs.some((x) => !x.parent || x.parent.path !== folder.path)) { await this.moveMany(paths, this.cwd); return; }
      if (this.host.settings.get().shelfSort !== 'manual') { this.host.ui.notice('Switch to Manual sort to reorder.'); return; }
      const entries = await this.entriesOf(folder);
      const names = new Set(srcs.map((x) => x.name));
      const moving = entries.filter((en) => names.has(en.name));
      const rest = entries.filter((en) => !names.has(en.name));
      const ti = rest.findIndex((x) => x.name === f.name);
      if (ti < 0) return;
      rest.splice(pos === 'before' ? ti : ti + 1, 0, ...moving);
      await this.writeOrder(folder, rest);
      this.render();
    });
  }

  async dropAtEnd(paths) {
    const folder = this.folder(this.cwd) || this.host.files.root();
    const srcs = paths.map((p) => this.host.files.get(p)).filter(Boolean);
    if (this.flat || srcs.some((x) => !x.parent || x.parent.path !== folder.path)) { await this.moveMany(paths, this.cwd); return; }
    if (this.host.settings.get().shelfSort !== 'manual') { this.host.ui.notice('Switch to Manual sort to reorder.'); return; }
    const entries = await this.entriesOf(folder);
    const names = new Set(srcs.map((x) => x.name));
    await this.writeOrder(folder, entries.filter((en) => !names.has(en.name)).concat(entries.filter((en) => names.has(en.name))));
    this.render();
  }

  // ---- open ----
  openItem(f, newTab, plain) {
    if (f.children) { this.cwd = f.path; this.query = ''; this.show = 'all'; this.render(); return; }
    const fmc = !plain && f.extension === 'md' && { frontmatter: this.host.files.frontmatter(f) };
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'manuscript') {
      this.host.files.cachedRead(f).then((t) => { if (t.replace(MS_FM, '').split('\n').every((l) => !l.trim() || MS_LINK.test(l))) { this.host.shelf.openManuscript(f); if (this.onPicked) this.onPicked(); } else this.openItem(f, newTab, true); });
      return;
    }
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'outline') { this.host.shelf.openOutline(f); if (this.onPicked) this.onPicked(); return; }
    if (fmc && fmc.frontmatter && fmc.frontmatter.type === 'cards') { this.host.shelf.openCardstack(f); if (this.onPicked) this.onPicked(); return; }
    // Obsidian has no view for Word or RTF files: they open in the computer's own app.
    if (['docx', 'rtf'].includes(String(f.extension).toLowerCase()) && this.host.workspace.canOpenExternal()) { void this.host.workspace.openExternal(f.path); return; }
    // Everything opened from the Shelf gets its own tab; a file that is already open in a tab is brought forward instead of opened twice.
    this.host.workspace.openOrFocus(f);
    if (this.onPicked) this.onPicked();
  }

  // ---- keyboard ----
  cols() {
    const tiles = this.contentEl.querySelectorAll('.wr-sh-tile');
    if (!tiles.length) return 1;
    const top = tiles[0].offsetTop; let n = 0;
    for (const t of tiles) { if (t.offsetTop === top) n++; else break; }
    return Math.max(1, n);
  }
  goUp() {
    const base = this.rootPath || '';
    if (this.cwd === base) return;
    const f = this.folder(this.cwd);
    if (!f || !f.parent) return;
    this.cwd = f.parent.path === '/' ? '' : f.parent.path;
    this.show = 'all'; this.query = '';
    this.render();
  }
  applyFocus(scroll) {
    this.contentEl.querySelectorAll('.wr-sh-tile').forEach((t) => {
      const on = t.dataset.path === this.focusPath;
      t.toggleClass('is-focus', on);
      if (on && scroll) t.scrollIntoView({ block: 'nearest' });
    });
  }
  setFocus(path) { this.focusPath = path; this.applyFocus(true); }
  focusList() {
    this.contentEl.focus();
    if (!this.items.length) return;
    if (!this.items.some((x) => x.path === this.focusPath)) {
      const cur = this.host.workspace.currentFile();
      const hit = cur && this.items.find((x) => x.path === cur.path);
      this.focusPath = (hit || this.items[0]).path;
    }
    this.applyFocus(true);
  }
  onKey(e) {
    const tg = e.target;
    if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
    const k = e.key;
    if (k === 'Escape') {
      if (this.sel.size) { this.sel.clear(); this.refreshSel(); return; }
      if (this.onEscape) this.onEscape();
      return;
    }
    const items = this.items;
    if (!items.length) return;
    const i = items.findIndex((x) => x.path === this.focusPath);
    const grid = this.host.settings.get().shelfView === 'grid';
    const cols = grid ? this.cols() : 1;
    const go = (n) => { n = Math.max(0, Math.min(items.length - 1, n)); this.setFocus(items[n].path); e.preventDefault(); };
    const mod = e.metaKey || e.ctrlKey;
    const [fwd, back] = isRtlEl(this.contentEl) ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    if (k === 'ArrowDown') go(i < 0 ? 0 : i + cols);
    else if (k === 'ArrowUp') { if (mod) { this.goUp(); e.preventDefault(); } else go(i < 0 ? 0 : i - cols); }
    else if (k === fwd) { if (grid) go(i < 0 ? 0 : i + 1); else { const f = items[i]; if (f && f.children) { this.openItem(f, false); e.preventDefault(); } } }
    else if (k === back) { if (grid) go(i < 0 ? 0 : i - 1); else { this.goUp(); e.preventDefault(); } }
    else if (k === 'Enter') { const f = items[i]; if (f) { this.openItem(f, mod || e.shiftKey); e.preventDefault(); } }
    else if (k.length === 1 && !mod && !e.altKey) {
      this.typed += k.toLowerCase();
      window.clearTimeout(this._tt); this._tt = window.setTimeout(() => { this.typed = ''; }, 700);
      const j = items.findIndex((f) => (f.children ? f.name : f.basename).toLowerCase().startsWith(this.typed));
      if (j >= 0) go(j);
    }
  }

  // ---- menus and actions ----
  tagMenu(e) {
    const tags = this.allTags();
    const m = new Menu(this.host);
    if (!tags.length) m.addItem((i) => i.setTitle('No tags in this project yet').setDisabled(true));
    for (const t of tags) m.addItem((i) => i.setTitle('#' + t).setChecked(this.tagSel.has(t)).onClick(() => {
      if (this.tagSel.has(t)) this.tagSel.delete(t); else this.tagSel.add(t);
      this.show = this.tagSel.size ? 'tags' : 'all';
      this.render();
    }));
    if (this.tagSel.size) { m.addSeparator(); m.addItem((i) => i.setTitle('Clear tag filter').onClick(() => { this.tagSel.clear(); this.show = 'all'; this.render(); })); }
    m.showAtMouseEvent(e);
  }
  bgMenu(e, folder) {
    e.preventDefault();
    const m = new Menu(this.host);
    m.addItem((i) => i.setTitle('New file').setIcon('file-plus').onClick(() => this.newFile(folder)));
    m.addItem((i) => i.setTitle('New folder').setIcon('folder-plus').onClick(() => this.newFolder(folder)));
    const clip = this.host.shelf.clip();
    if (clip && clip.paths.length) m.addItem((i) => i.setTitle('Paste').setIcon('clipboard-paste').onClick(() => this.paste(folder)));
    m.addSeparator();
    for (const [k, l] of [['manual', 'Manual'], ['name', 'Name'], ['recent', 'Date modified']]) m.addItem((i) => i.setTitle('Sort: ' + l).setChecked(this.host.settings.get().shelfSort === k).onClick(async () => { this.host.settings.get().shelfSort = k; await this.host.settings.save(); this.render(); }));
    m.showAtMouseEvent(e);
  }
  // ---- trash: inside a project, deleted items wait in _trash and can be restored ----
  trashFolder() { return this.rootPath ? this.host.files.get(this.rootPath + '/_trash') : null; }
  trashItems() {
    const t = this.trashFolder();
    return t && t.children ? t.children.filter((f) => f.children || f.extension === 'md' || f.extension === 'canvas').filter((f) => !f.name.startsWith('_') && !f.name.startsWith('.')) : [];
  }
  async trashIndex(fn) {
    const path = this.rootPath + '/_trash/_trash.md';
    let f = this.host.files.get(path);
    if (!(isFile(f))) f = await this.host.files.create(path, '# Trash\n\nWhere each deleted item came from, so it can be restored.\n\n');
    await this.host.files.process(f, (text) => {
      const map = new Map();
      for (const ln of text.split('\n')) { const m = /^- (.+?) \u2190 (.+)$/.exec(ln); if (m) map.set(m[1], m[2]); }
      fn(map);
      return '# Trash\n\nWhere each deleted item came from, so it can be restored.\n\n' + [...map.entries()].map(([k, v]) => '- ' + k + ' \u2190 ' + v).join('\n') + (map.size ? '\n' : '');
    });
  }
  async ensureFolder(path) {
    let dir = '';
    for (const q of path.split('/')) { dir = dir ? dir + '/' + q : q; if (!this.host.files.get(dir)) { try { await this.host.files.createFolder(dir); } catch { /* exists */ } } }
  }
  uniquePath(dir, name) {
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    let p = dir + '/' + name, n = 1;
    while (this.host.files.get(p)) p = dir + '/' + base + ' ' + (++n) + ext;
    return p;
  }
  async deleteFiles(targets, forever) {
    if (!this.rootPath || forever) { for (const x of targets) await this.host.files.trash(x); if (forever && this.rootPath) await this.trashIndex((map) => { for (const x of targets) map.delete(x.name); }); return; }
    const dir = this.rootPath + '/_trash';
    await this.ensureFolder(dir);
    const moved = [];
    for (const x of targets) { const orig = x.path, np = this.uniquePath(dir, x.name); await this.host.files.move(x, np); moved.push([np.split('/').pop(), orig]); }
    await this.trashIndex((map) => { for (const [n, o] of moved) map.set(n, o); });
    this.host.ui.notice(moved.length + (moved.length === 1 ? ' item' : ' items') + ' moved to the trash (Shelf > Show > Trash)');
  }
  async restore(targets) {
    const dest = [];
    await this.trashIndex((map) => { for (const x of targets) { dest.push([x, map.get(x.name) || (this.rootPath + '/' + x.name)]); map.delete(x.name); } });
    for (const [x, orig] of dest) {
      const parts = orig.split('/'), name = parts.pop(), dir = parts.join('/');
      if (dir) await this.ensureFolder(dir);
      await this.host.files.move(x, this.uniquePath(dir, name));
    }
    this.host.ui.notice('Restored ' + dest.length + (dest.length === 1 ? ' item' : ' items'));
  }
  trashMenu(e, f) {
    e.preventDefault();
    if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
    const targets = this.targetsFor(f);
    const m = new Menu(this.host);
    m.addItem((i) => i.setTitle('Restore').setIcon('undo-2').onClick(() => this.restore(targets)));
    if (!f.children) m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.openItem(f, false)));
    m.addItem((i) => i.setTitle('Delete forever').setIcon('trash-2').onClick(() => this.deleteFiles(targets, true)));
    m.showAtMouseEvent(e);
  }
  menu(e, f, folder) {
    if (this.show === 'trash') { this.trashMenu(e, f); return; }
    e.preventDefault();
    if (!this.sel.has(f.path)) { this.sel.clear(); this.refreshSel(); }
    const targets = this.targetsFor(f);
    const files = targets.filter((x) => !x.children);
    const many = targets.length > 1;
    const m = new Menu(this.host);
    if (!many) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.openItem(f, false)));
      if (!f.children) m.addItem((i) => i.setTitle('Open in a new tab').setIcon('file-plus').onClick(() => this.openItem(f, true)));
    }
    const convertible = files.filter((x) => ['pdf', 'docx', 'rtf'].includes(String(x.extension).toLowerCase()));
    if (convertible.length) m.addItem((i) => i.setTitle('Make an editable note').setIcon('pencil').onClick(() => { void this.makeNotes(convertible); }));
    const noteFiles = files.filter((x) => x.extension === 'md');
    if (noteFiles.length) {
      const allFav = noteFiles.every((x) => this.isFav(x));
      m.addItem((i) => i.setTitle(allFav ? 'Remove from favorites' : 'Favorite').setIcon('star').onClick(() => this.toggleFav(noteFiles, !allFav)));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('Copy').setIcon('copy').onClick(() => { this.host.shelf.setClip({ mode: 'copy', paths: files.map((x) => x.path) }); this.host.ui.notice('Copied ' + files.length + (files.length === 1 ? ' file' : ' files')); }));
    m.addItem((i) => i.setTitle('Cut').setIcon('scissors').onClick(() => { this.host.shelf.setClip({ mode: 'cut', paths: targets.map((x) => x.path) }); this.host.ui.notice('Cut ' + targets.length + (targets.length === 1 ? ' item' : ' items')); }));
    const clip = this.host.shelf.clip();
    if (clip && clip.paths.length) m.addItem((i) => i.setTitle('Paste').setIcon('clipboard-paste').onClick(() => this.paste(f.children ? f : folder)));
    if (files.length) m.addItem((i) => i.setTitle('Duplicate').setIcon('files').onClick(() => this.duplicate(files)));
    m.addSeparator();
    if (!many) m.addItem((i) => i.setTitle('Rename').setIcon('pencil').onClick(() => { this.leaveSlideIn(); this.host.ui.askName('Rename', f.children ? f.name : f.basename, async (v) => {
      const np = (f.parent && f.parent.path !== '/' ? f.parent.path + '/' : '') + v + (f.children ? '' : '.' + f.extension);
      if (this.host.files.get(np)) { this.host.ui.notice('That name is taken.'); return; }
      await this.host.files.move(f, np);
    }); }));
    if (noteFiles.length) m.addItem((i) => i.setTitle(many ? 'Add tags…' : 'Tags…').setIcon('tag').onClick(() => this.editTags(noteFiles)));
    if (!many && f.extension === 'md') m.addItem((i) => i.setTitle('Description…').setIcon('text').onClick(() => this.editDesc(f)));
    if (!many && f.children) m.addItem((i) => {
      i.setTitle('Folder color').setIcon('palette');
      let sub = null;
      try { sub = i.setSubmenu(); } catch { sub = null; }
      if (sub) {
        for (const [n, c] of SH_COLORS) sub.addItem((si) => si.setTitle(n).onClick(() => this.setColor(f, c)));
        sub.addItem((si) => si.setTitle('No color').onClick(() => this.setColor(f, null)));
      } else i.onClick(() => { const cur = (this.host.settings.get().shelfColors || {})[f.path]; const idx = SH_COLORS.findIndex((x) => x[1] === cur); this.setColor(f, idx + 1 >= SH_COLORS.length ? null : SH_COLORS[idx + 1][1]); });
    });
    m.addItem((i) => i.setTitle('Move to folder…').setIcon('folder-input').onClick(() => { this.leaveSlideIn(); this.host.ui.askFolder(async (dest) => { for (const x of targets) await this.moveInto(x, dest.path === '/' ? '' : dest.path); }); }));
    m.addSeparator();
    m.addItem((i) => i.setTitle(many ? 'Delete ' + targets.length + ' items' : 'Delete').setIcon('trash-2').onClick(async () => { await this.deleteFiles(targets, this.show === 'trash'); this.sel.clear(); }));
    m.showAtMouseEvent(e);
  }

  async setColor(f, color) {
    const s = this.host.settings.get();
    if (!s.shelfColors) s.shelfColors = {};
    if (color) s.shelfColors[f.path] = color; else delete s.shelfColors[f.path];
    await this.host.settings.save();
    this.render();
  }
  async toggleFav(files, value) {
    files = files.filter((x) => x.extension === 'md');
    const on = value === undefined ? !files.every((x) => this.isFav(x)) : value;
    for (const f of files) await this.host.files.processFrontMatter(f, (fm) => { if (on) fm.favorite = true; else delete fm.favorite; });
  }
  // The slide-in closes before a dialog opens, so the dialog is not hidden behind it.
  leaveSlideIn() { if (this.onPicked) this.onPicked(); }
  editDesc(f) {
    if (f.extension !== 'md') return;
    this.leaveSlideIn();
    this.host.ui.askName('Description', this.descOf(f), async (v) => {
      await this.host.files.processFrontMatter(f, (fm) => { if (v) fm.description = v; else delete fm.description; });
    }, true);
  }
  editTags(files) {
    files = files.filter((x) => x.extension === 'md');
    if (!files.length) return;
    const many = files.length > 1;
    const norm = (t) => Array.isArray(t) ? t.map((x) => String(x).replace(/^#/, '')) : typeof t === 'string' ? t.split(/[,\s]+/).filter(Boolean).map((x) => x.replace(/^#/, '')) : [];
    const cur = many ? '' : norm(this.fmOf(files[0]).tags).join(', ');
    this.leaveSlideIn();
    this.host.ui.askName(many ? 'Add tags to ' + files.length + ' files (comma separated)' : 'Tags (comma separated)', cur, async (v) => {
      const list = v.split(/[,\s]+/).map((x) => x.replace(/^#/, '').trim()).filter(Boolean);
      for (const f of files) await this.host.files.processFrontMatter(f, (fm) => {
        const next = many ? [...new Set([...norm(fm.tags), ...list])] : list;
        if (next.length) fm.tags = next; else delete fm.tags;
      });
    }, true);
  }
  async copyFile(f, destFolder) {
    const dir = destFolder && destFolder.path !== '/' ? destFolder.path : '';
    let n = 1, path;
    do { path = (dir ? dir + '/' : '') + f.basename + '_' + n + '.' + f.extension; n++; } while (this.host.files.get(path));
    return await this.host.files.copy(f, path);
  }
  async paste(destFolder) {
    const clip = this.host.shelf.clip();
    if (!clip || !clip.paths.length) return;
    const destPath = destFolder.path === '/' ? '' : destFolder.path;
    for (const p of clip.paths) {
      const src = this.host.files.get(p);
      if (!src) continue;
      if (clip.mode === 'cut') await this.moveInto(src, destPath);
      else if (src.children) this.host.ui.notice('Folders can\'t be copied here.');
      else await this.copyFile(src, destFolder);
    }
    if (clip.mode === 'cut') this.host.shelf.setClip(null);
  }

  // ---- creating and importing ----
  newFile(folder) {
    if (this.onPicked) this.onPicked();   // the slide-in closes so the dialog is not hidden behind it
    const pf = this.host.shelf.projectFolder({ parent: folder });
    const opts = pf ? { cats: this.host.shelf.wikiCatOptions(pf.path), cat: '' } : null;   // a wiki entry made inside a project can pick its category
    this.host.ui.askNewFile(folder, async (o) => { const f = await this.host.shelf.createKindFile(folder, o); if (f) { if (o.kind === 'outline') this.host.shelf.openOutline(f); else if (o.kind === 'cards') this.host.shelf.openCardstack(f); else if (o.kind === 'manuscript') this.host.shelf.openManuscript(f); else this.openItem(f, false); } }, opts);
  }
  newFolder(folder) {
    if (this.onPicked) this.onPicked();   // the slide-in closes so the dialog is not hidden behind it
    this.host.ui.askName('New folder', '', async (v) => {
      const path = (folder.path && folder.path !== '/' ? folder.path + '/' : '') + v;
      if (this.host.files.get(path)) { this.host.ui.notice('That name is taken.'); return; }
      await this.host.files.createFolder(path);
    });
  }
  importFiles(folder) {
    const inp = this.contentEl.ownerDocument.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = '.md,.markdown,.txt,.docx,.rtf,.pdf';
    inp.addEventListener('change', async () => {
      // the same as dropping the files on the Shelf: notes become notes, PDF, Word and RTF files are kept as they are
      await this.host.files.addDropped(Array.from(inp.files || []), folder.path);
    });
    inp.click();
  }
  // "Make an editable note": a note next to a PDF, Word or RTF file, with its text. The original file is kept.
  async makeNotes(files) {
    const made = [], failed = [];
    for (const f of files) {
      try {
        const ext = String(f.extension).toLowerCase(), buf = await this.host.files.readBinary(f);
        let text;
        if (ext === 'docx') text = await docxToMarkdown(buf);
        else if (ext === 'pdf') text = await this.host.files.pdfToMarkdown(buf);
        else text = rtfToText(new TextDecoder('utf-8').decode(buf));
        const dir = f.parent && f.parent.path && f.parent.path !== '/' ? f.parent.path + '/' : '';
        let path = dir + f.basename + '.md', n = 1;
        while (this.host.files.get(path)) path = dir + f.basename + ' ' + (++n) + '.md';
        made.push(await this.host.files.create(path, text));
      } catch (err) { console.error('Writer\u2019s Den make note', err); failed.push(f.name); }
    }
    this.host.ui.notice((made.length ? 'Made ' + (made.length === 1 ? 'a note' : made.length + ' notes') + ' from ' + (made.length === 1 ? 'the file' : 'the files') + '. The original ' + (made.length === 1 ? 'file is' : 'files are') + ' kept.' : 'No note made.') + (failed.length ? ' Could not read: ' + failed.join(', ') + '.' : ''));
    if (made.length === 1) this.openItem(made[0], false);
  }
}



module.exports = { ShelfUI };
