'use strict';
// The Organizer screen: every note of a project (or the vault) as a table, like Word-Smith's Organizer.
// Words, target, read time are computed live; flag, description, target and any other property live in
// each note's frontmatter, so everything stays plain markdown.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian. Files are Obsidian-shaped: a folder has `children`, a note has `stat`, `extension`, `basename`.
const { applyDir, isRtlEl } = require('./direction');
const { shownName } = require('../logic/fountain');
const { FLAGS, OG_COLS, OG_DEFAULT_COLS, ogLabel, ogWidth, fmtRead, emptyAgg } = require('../logic/organizer');
const { fmtN } = require('../logic/format');
const { Menu } = require('./menu');

class OrganizerUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el;
    this.scope = ''; this.manual = false;
    this.sel = new Set(); this.anchor = null; this.collapsed = new Set();
    this.undo = []; this.redo = []; this.msg = '';
    this.q = ''; this.flagFilter = new Set();
    this.nodes = []; this.rows = []; this.rootFolder = null; this.total = emptyAgg();
  }
  get cols() { const c = this.host.settings.get().orgCols; return Array.isArray(c) && c.length ? c : OG_DEFAULT_COLS; }
  visible(c) { return !c.name.startsWith('_') && !c.name.startsWith('.'); }
  fmOf(f) { return this.host.files.frontmatter(f) || {}; }
  isMd(f) { return f.extension === 'md'; }

  // ---- data ----
  async readOrder(folder) {
    const f = this.host.files.get((folder.path && folder.path !== '/' ? folder.path + '/' : '') + '_order.md');
    if (!f || f.children) return [];
    const t = await this.host.files.read(f);
    return t.split('\n').map((l) => /^ *- (.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim() }));
  }
  async statOf(f) {
    const cache = this.host.project.statCache();
    const hit = cache.get(f.path);
    if (hit && hit.mtime === f.stat.mtime) return hit;
    const t = await this.host.files.cachedRead(f);
    const body = t.replace(/^---\n[\s\S]*?\n---\n?/, '');
    const o = { mtime: f.stat.mtime, words: this.host.project.countWords(t), chars: body.replace(/\s/g, '').length, paras: body.split(/\n\s*\n/).filter((x) => x.trim()).length };
    cache.set(f.path, o);
    return o;
  }
  // Nodes follow _order.md (manual order, one line per file); numbered chapters follow their `chapter` number.
  async build(folder) {
    const kids = folder.children.filter((c) => this.visible(c));
    const order = await this.readOrder(folder);
    const dmap = await this.host.project.readDescs(folder);
    const idx = new Map(order.map((e, i) => [e.name, i]));
    const pos = (f) => (idx.has(f.name) ? idx.get(f.name) : 1e9);
    const items = this.host.project.byChapterNumber(kids.sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
    const top = [];
    for (const c of items) {
      const node = { f: c, isFolder: !!c.children, children: [], desc: c.children || c.extension === 'md' ? '' : String(dmap[c.name] || '') };
      if (node.isFolder) node.children = await this.build(c);
      top.push(node);
    }
    return top;
  }
  async fill(node) {
    const f = node.f, a = emptyAgg();
    if (!node.isFolder) {
      if (this.isMd(f)) {
        const s = await this.statOf(f);
        a.words = s.words; a.chars = s.chars; a.paras = s.paras; a.notes = 1;
        const fm = this.fmOf(f), fl = String(fm.flag || '').toLowerCase();
        if (FLAGS[fl]) a.flags[fl] = 1;
        const tg = Number(fm.target);
        if (tg > 0) { a.tt = tg; a.tw = s.words; }
      } else a.others = 1;
    }
    node.own = a;
    const t = emptyAgg();
    const add = (b) => { t.words += b.words; t.chars += b.chars; t.paras += b.paras; t.notes += b.notes; t.others += b.others; t.tw += b.tw; t.tt += b.tt; for (const k in t.flags) t.flags[k] += b.flags[k]; };
    add(a);
    for (const ch of node.children) { await this.fill(ch); add(ch.tot); }
    node.tot = t;
  }
  async load() {
    const host = this.host;
    if (!this.manual) this.scope = host.currentProjectPath() || '';
    const root = this.scope ? host.files.get(this.scope) : host.files.root();
    this.rootFolder = root && root.children ? root : host.files.root();
    this.nodes = await this.build(this.rootFolder);
    const t = emptyAgg();
    for (const n of this.nodes) { await this.fill(n); t.words += n.tot.words; t.notes += n.tot.notes; t.others += n.tot.others; }
    this.total = t;
  }
  async draw() {
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      do {
        this._again = false;
        const c = this.contentEl;
        const st = (c.querySelector('.wr-og-wrap') || {}).scrollTop || 0;
        await this.load();
        if (!c.isConnected) return;
        this.render();
        const w = c.querySelector('.wr-og-wrap'); if (w) w.scrollTop = st;
      } while (this._again);
    } finally { this._busy = false; }
  }

  // ---- sorting and filtering ----
  tagsOf(f) { return [...new Set(this.host.files.tags(f).map((x) => x.replace(/^#/, '')))]; }
  valOf(n, id) {
    const f = n.f, a = n.isFolder ? n.tot : n.own, fm = this.isMd(f) ? this.fmOf(f) : {};
    switch (id) {
      case 'name': return f.name.toLowerCase();
      case 'flag': return n.isFolder ? 0 : ['draft', 'revise', 'done'].indexOf(String(fm.flag || '').toLowerCase()) + 1;
      case 'words': case 'read': return a.words;
      case 'target': return a.tt ? a.tw / a.tt : -1;
      case 'paras': return a.paras;
      case 'chars': return a.chars;
      case 'modified': return f.stat ? f.stat.mtime : 0;
      case 'created': return f.stat ? f.stat.ctime : 0;
      case 'synopsis': return String(fm.description || '').toLowerCase();
      case 'type': return String(fm.type || '').toLowerCase();
      case 'tags': return this.tagsOf(f).join(' ');
      default: return String(fm[id.slice(3)] === undefined ? '' : fm[id.slice(3)]).toLowerCase();
    }
  }
  sortNodes(nodes) {
    const s = this.host.settings.get().orgSort;
    if (!s || !s.col) return nodes;
    const dir = s.dir === 'desc' ? -1 : 1;
    const out = nodes.slice().sort((a, b) => { const x = this.valOf(a, s.col), y = this.valOf(b, s.col); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
    return out.map((n) => (n.children.length ? Object.assign({}, n, { children: this.sortNodes(n.children) }) : n));
  }
  matches(n) {
    const f = n.f; let ok = true;
    if (this.q) { const q = this.q.toLowerCase(); ok = f.name.toLowerCase().includes(q) || String(this.fmOf(f).description || '').toLowerCase().includes(q); }
    if (ok && this.flagFilter.size) { const fl = String(this.fmOf(f).flag || '').toLowerCase(); ok = this.flagFilter.has(FLAGS[fl] ? fl : 'none'); }
    return ok;
  }
  filtering() { return !!this.q || this.flagFilter.size > 0; }
  passes(n) { if (!this.filtering()) return true; if (!n.isFolder && this.matches(n)) return true; return n.children.some((c) => this.passes(c)); }
  flatten(nodes, depth, out) {
    const filt = this.filtering();
    for (const n of nodes) {
      if (!this.passes(n)) continue;
      out.push({ n, depth });
      if (n.children.length && (filt || !this.collapsed.has(n.f.path))) this.flatten(n.children, depth + 1, out);
    }
  }
  allFolders(nodes, out) { for (const n of nodes) { if (n.children.length) { out.push(n.f.path); this.allFolders(n.children, out); } } return out; }

  // ---- drawing ----
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text || icon } });
    const i = b.createSpan({ cls: 'wr-og-bi' }); this.host.ui.icon(i, icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  render() {
    const c = this.contentEl, host = this.host;
    c.empty(); c.addClass('wr-og-view'); c.tabIndex = 0; applyDir(host, c, this.scope);
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of host.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const ov = sel.createEl('option', { text: 'Whole vault', value: '' }); if (!this.scope) ov.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.sel.clear(); this.draw(); });
    const t = this.total;
    head.createSpan({ cls: 'wr-og-sub', text: fmtN(t.words) + ' words · ' + t.notes + ' notes · ' + t.others + ' other files' });

    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', host.backLabel(this.scope), 'Back to the project', () => host.goProject(c, this.scope));
    this.btn(tb, 'arrow-up-down', 'Sort', 'Sort', (e) => this.sortMenu(e));
    const fb = this.btn(tb, 'filter', 'Filter', 'Filter by flag', (e) => this.filterMenu(e)); if (this.flagFilter.size) fb.addClass('is-on');
    this.btn(tb, 'table-properties', 'Properties', 'Choose columns', (e) => this.propsMenu(e));
    const anyOpen = this.allFolders(this.nodes, []).some((x) => !this.collapsed.has(x));
    this.btn(tb, anyOpen ? 'chevrons-down-up' : 'chevrons-up-down', '', anyOpen ? 'Collapse all' : 'Expand all', () => { if (anyOpen) this.allFolders(this.nodes, []).forEach((x) => this.collapsed.add(x)); else this.collapsed.clear(); this.render(); });
    const ub = this.btn(tb, 'undo-2', '', 'Undo (Cmd+Z)', () => this.doUndo()); if (!this.undo.length) ub.disabled = true;
    const rb = this.btn(tb, 'redo-2', '', 'Redo (Shift+Cmd+Z)', () => this.doRedo()); if (!this.redo.length) rb.disabled = true;
    this.statusEl = tb.createSpan({ cls: 'wr-og-status' });
    const q = tb.createEl('input', { cls: 'wr-og-q', attr: { type: 'search', placeholder: 'Find name or description…', dir: 'auto' } });
    q.value = this.q;
    q.addEventListener('input', () => { this.q = q.value.trim(); this.renderRows(); });
    this.updateStatus();

    const wrap = c.createDiv({ cls: 'wr-og-wrap' });
    this.table = wrap.createDiv({ cls: 'wr-og-table' });
    this.table.style.setProperty('--og-cols', ['minmax(240px, 1.3fr)'].concat(this.cols.map(ogWidth)).join(' '));
    const s = host.settings.get().orgSort;
    const hr = this.table.createDiv({ cls: 'wr-og-row wr-og-hrow' });
    for (const id of ['name'].concat(this.cols)) {
      const h = hr.createDiv({ cls: 'wr-og-cell wr-og-h' });
      h.createSpan({ text: ogLabel(id) });
      if (s && s.col === id) { const ar = h.createSpan({ cls: 'wr-og-arrow' }); host.ui.icon(ar, s.dir === 'desc' ? 'arrow-down' : 'arrow-up'); }
      h.addEventListener('click', () => this.sortBy(id));
      if (id !== 'name') this.colDnd(h, id);
      if (id !== 'name') h.addEventListener('contextmenu', (e) => { e.preventDefault(); const m = new Menu(host); m.addItem((i) => i.setTitle('Hide column').setIcon('eye-off').onClick(() => this.toggleCol(id))); m.showAtMouseEvent(e); });
    }
    this.bodyEl = this.table.createDiv({ cls: 'wr-og-body' });
    this.renderRows();
  }
  renderRows() {
    const body = this.bodyEl; if (!body) return;
    body.empty();
    const flat = []; this.flatten(this.sortNodes(this.nodes), 0, flat);
    this.rows = [];
    if (!flat.length) body.createDiv({ cls: 'wr-og-empty', text: this.filtering() ? 'Nothing matches.' : 'No notes here yet.' });
    flat.forEach(({ n, depth }, i) => {
      const f = n.f, md = this.isMd(f), collapsed = this.collapsed.has(f.path);
      const row = body.createDiv({ cls: 'wr-og-row' + (n.isFolder ? ' is-folder' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      this.rows.push({ n, el: row });
      const nm = row.createDiv({ cls: 'wr-og-cell wr-og-name' });
      nm.style.paddingInlineStart = (6 + depth * 18) + 'px';
      const chev = nm.createSpan({ cls: 'wr-og-chev' });
      if (n.children.length) { this.host.ui.icon(chev, collapsed ? 'chevron-right' : 'chevron-down'); chev.addEventListener('click', (e) => { e.stopPropagation(); if (collapsed) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }); }
      const ic = nm.createSpan({ cls: 'wr-og-ic' });
      this.host.ui.icon(ic, n.isFolder ? (collapsed ? 'folder' : 'folder-open') : md ? 'file-text' : 'file');
      const col = n.isFolder && this.host.settings.get().shelfColors ? this.host.settings.get().shelfColors[f.path] : null;
      if (col) { ic.style.color = col; const sv = ic.querySelector('svg'); if (sv) { sv.style.stroke = col; } }
      nm.createSpan({ cls: 'wr-og-nm', text: md ? shownName(f) : f.name, attr: { dir: 'auto' } });
      if (!md && !n.isFolder) nm.createSpan({ cls: 'wr-og-ext', text: (f.extension || '').toUpperCase() });
      for (const id of this.cols) this.cell(row, id, n);
      row.addEventListener('click', (e) => { this.pick(e, i); this.contentEl.focus({ preventScroll: true }); });
      row.addEventListener('dblclick', (e) => {
        if (n.isFolder) { if (collapsed) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }
        else this.open(f, e.metaKey || e.ctrlKey);
      });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.cursor = i; this.paintSel(); } this.rowMenu(e, n); });
    });
  }
  paintFlag(el, key) { const sv = el.querySelector('svg'); el.style.color = FLAGS[key].color; if (sv) sv.style.fill = FLAGS[key].color; }
  cell(row, id, n) {
    const f = n.f, md = this.isMd(f), a = n.isFolder ? n.tot : n.own, fm = md ? this.fmOf(f) : {};
    const c = row.createDiv({ cls: 'wr-og-cell wr-og-c-' + (OG_COLS[id] ? id : 'fm') });
    const editable = md && (id === 'synopsis' || id === 'target' || id === 'type' || id.startsWith('fm:'));
    switch (id) {
      case 'flag': {
        if (n.isFolder) {
          for (const k of ['draft', 'revise', 'done']) if (a.flags[k]) { const sp = c.createSpan({ cls: 'wr-og-fc' }); sp.createSpan({ text: String(a.flags[k]) }); const ic = sp.createSpan({ cls: 'wr-og-flag' }); this.host.ui.icon(ic, 'flag'); this.paintFlag(ic, k); }
        } else if (md) {
          const fl = String(fm.flag || '').toLowerCase();
          c.addClass('is-click');
          c.setAttribute('aria-label', 'Set a flag: Draft, Revise or Done');
          const ic = c.createSpan({ cls: 'wr-og-flag' }); this.host.ui.icon(ic, 'flag');
          if (FLAGS[fl]) { this.paintFlag(ic, fl); c.createSpan({ text: FLAGS[fl].label }); } else ic.addClass('is-empty');
          c.addEventListener('click', (e) => { e.stopPropagation(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.paintSel(); } this.flagMenu(e, n); });
        }
        break;
      }
      case 'words': if (md || n.isFolder) c.setText(fmtN(a.words)); c.addClass('is-num'); break;
      case 'read': if (md || n.isFolder) c.setText(fmtRead(a.words)); c.addClass('is-num'); break;
      case 'target': {
        if (a.tt) {
          const pct = Math.round(a.tw / a.tt * 100);
          const bar = c.createDiv({ cls: 'wr-og-bar-fill ' + (pct >= 100 ? 'is-high' : pct >= 50 ? 'is-mid' : 'is-low') });
          bar.style.width = Math.min(pct, 100) + '%';
          c.createSpan({ cls: 'wr-og-pct', text: pct + '%' });
          c.setAttr('title', fmtN(a.tw) + ' of ' + fmtN(a.tt) + ' words');
        }
        c.addClass('is-num');
        break;
      }
      case 'synopsis': {
        // The cell shows the first lines (see 05-organizer.css); the tooltip has the whole text.
        const d = fm.description ? String(fm.description) : '';
        c.createSpan({ cls: 'wr-og-txt', text: d, attr: { dir: 'auto' } });
        if (d) c.setAttr('title', d);
        break;
      }
      case 'tags': c.createSpan({ cls: 'wr-og-txt', text: md ? this.tagsOf(f).map((x) => '#' + x).join(' ') : '' }); break;
      case 'type': c.createSpan({ cls: 'wr-og-txt', text: md ? String(fm.type || '') : '' }); break;
      case 'paras': if (md || n.isFolder) c.setText(fmtN(a.paras)); c.addClass('is-num'); break;
      case 'chars': if (md || n.isFolder) c.setText(fmtN(a.chars)); c.addClass('is-num'); break;
      case 'modified': if (f.stat) c.setText(new Date(f.stat.mtime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })); break;
      case 'created': if (f.stat) c.setText(new Date(f.stat.ctime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })); break;
      default: { const v = fm[id.slice(3)]; c.createSpan({ cls: 'wr-og-txt', text: v === undefined || v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v), attr: { dir: 'auto' } }); }
    }
    if (editable) { c.addClass('is-editable'); c.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editCell(c, n, id); }); }
  }

  // ---- selection and opening ----
  pick(e, i) {
    const path = this.rows[i].n.f.path;
    if (e.shiftKey && this.anchor) {
      const a = Math.max(0, this.rows.findIndex((x) => x.n.f.path === this.anchor));
      const lo = Math.min(a, i), hi = Math.max(a, i);
      if (!(e.metaKey || e.ctrlKey)) this.sel.clear();
      for (let k = lo; k <= hi; k++) this.sel.add(this.rows[k].n.f.path);
    } else if (e.metaKey || e.ctrlKey || e.altKey) { if (this.sel.has(path)) this.sel.delete(path); else this.sel.add(path); this.anchor = path; }
    else { this.sel.clear(); this.sel.add(path); this.anchor = path; }
    this.cursor = i;
    this.paintSel();
  }
  paintSel() { for (const r of this.rows) r.el.toggleClass('is-selected', this.sel.has(r.n.f.path)); this.updateStatus(); }
  updateStatus() { if (this.statusEl) this.statusEl.setText(this.sel.size ? this.sel.size + ' selected' : this.msg); }
  async open(f, newTab) { await this.host.workspace.openInEditor(f, newTab); }
  targets(n) {
    const paths = this.sel.has(n.f.path) && this.sel.size > 1 ? [...this.sel] : [n.f.path];
    return paths.map((p) => this.host.files.get(p)).filter((f) => f && !f.children && this.isMd(f));
  }

  // ---- menus ----
  // Drag a column head onto another to put it before or after that one (the Name column stays first).
  colDnd(h, id) {
    h.draggable = true;
    const clear = () => { h.removeClass('is-col-over-before'); h.removeClass('is-col-over-after'); };
    const side = (e) => {
      const r = h.getBoundingClientRect ? h.getBoundingClientRect() : { left: 0, width: 0 };
      const leftHalf = e.clientX < r.left + r.width / 2;
      return leftHalf !== isRtlEl(h) ? 'before' : 'after';
    };
    h.addEventListener('dragstart', (e) => {
      this.colDrag = id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/x-wd-column', id);
      h.addClass('is-col-dragging');
    });
    h.addEventListener('dragend', () => { this.colDrag = null; h.removeClass('is-col-dragging'); clear(); });
    h.addEventListener('dragover', (e) => {
      if (!this.colDrag || this.colDrag === id) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      clear(); h.addClass('is-col-over-' + side(e));
    });
    h.addEventListener('dragleave', clear);
    h.addEventListener('drop', (e) => {
      const from = this.colDrag; clear();
      if (!from || from === id) return;
      e.preventDefault();
      this.colDrag = null;
      this.moveCol(from, id, side(e));
    });
  }
  async moveCol(from, to, where) {
    const list = this.cols.slice();
    const i = list.indexOf(from);
    if (i < 0 || !list.includes(to) || from === to) return;
    list.splice(i, 1);
    list.splice(list.indexOf(to) + (where === 'after' ? 1 : 0), 0, from);
    this.host.settings.get().orgCols = list;
    await this.host.settings.save();
    this.render();
  }
  async toggleCol(id) {
    const s = this.host.settings.get(), list = this.cols.slice(), i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    s.orgCols = list; await this.host.settings.save(); this.render();
  }
  async sortBy(id) {
    const s = this.host.settings.get(), cur = s.orgSort;
    if (!cur || cur.col !== id) s.orgSort = { col: id, dir: 'asc' };
    else if (cur.dir === 'asc') s.orgSort = { col: id, dir: 'desc' };
    else s.orgSort = null;
    await this.host.settings.save(); this.render();
  }
  sortMenu(e) {
    const m = new Menu(this.host), cur = this.host.settings.get().orgSort;
    m.addItem((i) => i.setTitle('Manual order').setChecked(!cur).onClick(async () => { this.host.settings.get().orgSort = null; await this.host.settings.save(); this.render(); }));
    m.addSeparator();
    for (const id of ['name'].concat(this.cols)) {
      const on = cur && cur.col === id;
      m.addItem((i) => i.setTitle(ogLabel(id) + (on ? (cur.dir === 'desc' ? '  (high to low)' : '  (low to high)') : '')).setChecked(!!on).onClick(() => this.sortBy(id)));
    }
    m.showAtMouseEvent(e);
  }
  filterMenu(e) {
    const m = new Menu(this.host);
    for (const [k, l] of [['none', 'No flag'], ['draft', 'Draft'], ['revise', 'Revise'], ['done', 'Done']]) {
      m.addItem((i) => i.setTitle(l).setChecked(this.flagFilter.has(k)).onClick(() => { if (this.flagFilter.has(k)) this.flagFilter.delete(k); else this.flagFilter.add(k); this.render(); }));
    }
    if (this.flagFilter.size) { m.addSeparator(); m.addItem((i) => i.setTitle('Clear filter').setIcon('x').onClick(() => { this.flagFilter.clear(); this.render(); })); }
    m.showAtMouseEvent(e);
  }
  propsMenu(e) {
    const m = new Menu(this.host), cur = this.cols;
    for (const id of Object.keys(OG_COLS)) m.addItem((i) => i.setTitle(ogLabel(id)).setChecked(cur.includes(id)).onClick(() => this.toggleCol(id)));
    for (const id of cur.filter((x) => x.startsWith('fm:'))) m.addItem((i) => i.setTitle(ogLabel(id)).setChecked(true).onClick(() => this.toggleCol(id)));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Add a property column…').setIcon('plus').onClick(() => this.host.ui.askName('Property name (a frontmatter key)', '', (v) => { const id = 'fm:' + v; if (!this.cols.includes(id)) this.toggleCol(id); })));
    m.showAtMouseEvent(e);
  }
  flagMenu(e, n) {
    const files = this.targets(n);
    if (!files.length) return;
    const flags = new Set(files.map((f) => { const v = String(this.fmOf(f).flag || '').toLowerCase(); return FLAGS[v] ? v : ''; }));
    const m = new Menu(this.host);
    for (const [k, l] of [['', 'No flag'], ['draft', 'Draft'], ['revise', 'Revise'], ['done', 'Done']]) {
      m.addItem((i) => {
        i.setTitle(l).setIcon('flag').setChecked(flags.size === 1 && flags.has(k)).onClick(() => this.setFlag(files, k));
        if (k) i.setIconColor(FLAGS[k].color, 'fill');
      });
    }
    m.showAtMouseEvent(e);
  }
  rowMenu(e, n) {
    const m = new Menu(this.host), f = n.f;
    if (!n.isFolder) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(f, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(f, true)));
      if (this.isMd(f)) {
        m.addSeparator();
        const files = this.targets(n);
        for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(() => this.setFlag(files, k)));
      }
      m.addSeparator();
      m.addItem((i) => i.setTitle('Delete…').setIcon('trash-2').onClick(() => this.deleteSelected(n)));
    } else m.addItem((i) => i.setTitle(this.collapsed.has(f.path) ? 'Expand' : 'Collapse').setIcon('chevrons-up-down').onClick(() => { if (this.collapsed.has(f.path)) this.collapsed.delete(f.path); else this.collapsed.add(f.path); this.renderRows(); }));
    m.showAtMouseEvent(e);
  }

  // Delete the selected notes (or the one the menu was opened on): asks first; they go to the project's trash.
  deleteSelected(n) {
    const files = (n ? this.targets(n) : [...this.sel].map((p) => this.host.files.get(p)).filter((f) => f && !f.children));
    if (files.length) this.host.nt.askDelete(files);
  }
  // ---- changing properties, with undo ----
  async applyChanges(changes, which) {
    for (const c of changes) {
      await this.host.files.processFrontMatter(c.f, (fm) => {
        const v = c[which];
        if (v === undefined || v === null || v === '') { if (c.key in fm) delete fm[c.key]; } else fm[c.key] = v;
      });
    }
    await new Promise((r) => window.setTimeout(r, 150));
  }
  async change(files, key, value, label) {
    const changes = files.map((f) => ({ f, key, before: this.fmOf(f)[key], after: value }));
    await this.applyChanges(changes, 'after');
    this.undo.push({ label, changes }); this.redo = []; this.msg = '';
  }
  async setFlag(files, key) {
    await this.change(files, 'flag', key, 'Flag ' + (key ? FLAGS[key].label : 'none') + ' on ' + files.length + (files.length === 1 ? ' note' : ' notes'));
    this.draw();
  }
  async doUndo() { const a = this.undo.pop(); if (!a) return; await this.applyChanges(a.changes, 'before'); this.redo.push(a); this.msg = 'Undone: ' + a.label; this.draw(); }
  async doRedo() { const a = this.redo.pop(); if (!a) return; await this.applyChanges(a.changes, 'after'); this.undo.push(a); this.msg = 'Redone: ' + a.label; this.draw(); }
  editCell(cell, n, id) {
    const f = n.f, key = id === 'synopsis' ? 'description' : id.startsWith('fm:') ? id.slice(3) : id;
    const cur = this.fmOf(f)[key], curS = cur === undefined || cur === null ? '' : Array.isArray(cur) ? cur.join(', ') : String(cur);
    cell.empty();
    // A description can be long, so it gets a box as tall as its text; Enter still saves.
    const long = id === 'synopsis';
    const inp = long ? cell.createEl('textarea', { cls: 'wr-og-edit is-long', attr: { rows: '1', dir: 'auto' } }) : cell.createEl('input', { cls: 'wr-og-edit', attr: { type: 'text', dir: 'auto' } });
    inp.value = curS; inp.focus(); inp.select();
    if (long) {
      const fit = () => { inp.style.removeProperty('height'); inp.style.height = (inp.scrollHeight + 2) + 'px'; };
      fit(); inp.addEventListener('input', fit);
    }
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok) {
        let v = inp.value.trim();
        if (key === 'target') { v = v === '' ? '' : Number(v.replace(/,/g, '')); if (v !== '' && !(v > 0)) v = ''; }
        if (String(v) !== curS) {
          const bulk = key !== 'description' && this.sel.has(f.path) && this.sel.size > 1;
          const files = bulk ? this.targets(n) : [f];
          await this.change(files, key, v, ogLabel(id) + ' on ' + files.length + (files.length === 1 ? ' note' : ' notes'));
        }
      }
      this.draw();
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }

  // ---- keyboard ----
  start() {
    this.contentEl.addEventListener('keydown', (e) => {
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) this.doRedo(); else this.doUndo(); }
      else if (mod && k === 'y') { e.preventDefault(); this.doRedo(); }
      else if (mod && k === 'a') { e.preventDefault(); for (const r of this.rows) this.sel.add(r.n.f.path); this.paintSel(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!this.rows.length) return;
        const ni = Math.max(0, Math.min(this.rows.length - 1, (this.cursor === undefined ? -1 : this.cursor) + (e.key === 'ArrowDown' ? 1 : -1)));
        this.pick({ shiftKey: e.shiftKey }, ni);
        this.rows[ni].el.scrollIntoView({ block: 'nearest' });
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && !e.shiftKey && !e.altKey) {
        // Right opens the folder the cursor is on, Left closes it (as in the Mac Finder); the other way round when the table runs right to left.
        const into = isRtlEl(this.contentEl) ? 'ArrowLeft' : 'ArrowRight';
        const r = this.cursor !== undefined ? this.rows[this.cursor] : null;
        if (!r || !r.n.isFolder || !r.n.children.length || this.filtering()) return;
        e.preventDefault();
        const path = r.n.f.path, open = !this.collapsed.has(path);
        if (e.key === into && !open) this.collapsed.delete(path);
        else if (e.key !== into && open) this.collapsed.add(path);
        else return;
        this.renderRows();
      } else if (e.key === 'Enter' && this.cursor !== undefined && this.rows[this.cursor]) { e.preventDefault(); const n = this.rows[this.cursor].n; if (!n.isFolder) this.open(n.f, mod); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !mod && this.sel.size) { e.preventDefault(); this.deleteSelected(null); }
      else if (e.key === 'Escape') { this.sel.clear(); this.paintSel(); }
    });
  }
}

module.exports = { OrganizerUI };
