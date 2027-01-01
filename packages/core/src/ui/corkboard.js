'use strict';
// The Corkboard screen: the notes of a folder as index cards (title, description, words, flag). Drag cards to
// reorder them (saved to _order.md, the same order the Shelf and Organizer use). It builds on the Organizer screen.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the plugin
// class and Obsidian.
const { applyDir, isRtlEl } = require('./direction');
const { shownName } = require('../logic/fountain');
const { FLAGS } = require('../logic/organizer');
const { fmtN } = require('../logic/format');
const { OrganizerUI } = require('./organizer');
const { Menu } = require('./menu');

class CorkboardUI extends OrganizerUI {
  constructor(host, el) { super(host, el); this.cwd = null; this.drag = null; }
  cwdPath() { return this.cwd === null ? this.rootFolder.path : this.cwd; }
  topNodes() {
    const p = this.cwdPath();
    if (p === this.rootFolder.path) return this.nodes;
    const find = (list) => { for (const n of list) { if (n.isFolder && n.f.path === p) return n; const r = find(n.children); if (r) return r; } return null; };
    const fn = find(this.nodes);
    return fn ? fn.children : this.nodes;
  }
  collect(list, depth, out) {
    for (const n of list) {
      if (!this.passes(n)) continue;
      out.push({ n, depth });
      // one flat list: a folder card holds its own files (open it to see them); only a search looks inside folders
      if (n.isFolder && n.children.length && this.filtering()) this.collect(n.children, depth + 1, out);
    }
  }
  render() {
    const c = this.contentEl, host = this.host, s = host.settings.get();
    c.empty(); c.addClass('wr-og-view'); c.tabIndex = 0; applyDir(host, c, this.scope);
    if (this.cwd !== null && !(this.cwd + '/').startsWith(this.rootFolder.path === '/' ? '' : this.rootFolder.path + '/')) this.cwd = null;
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    for (const pr of host.allProjects()) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    const ov = sel.createEl('option', { text: 'Whole vault', value: '' }); if (!this.scope) ov.selected = true;
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.cwd = null; this.sel.clear(); this.draw(); });
    // breadcrumb
    const root = this.rootFolder, here = this.cwdPath();
    const crumbs = head.createDiv({ cls: 'wr-cb-crumbs' });
    const parts = [{ name: root.path === '/' ? 'Vault' : root.name, path: root.path }];
    if (here !== root.path) { let acc = root.path === '/' ? '' : root.path; for (const q of here.slice(acc ? acc.length + 1 : 0).split('/')) { acc = acc ? acc + '/' + q : q; parts.push({ name: q, path: acc }); } }
    parts.forEach((pt, i) => {
      if (i) crumbs.createSpan({ cls: 'wr-cb-sep', text: '›' });
      const a = crumbs.createSpan({ cls: 'wr-cb-crumb' + (i === parts.length - 1 ? ' is-last' : ''), text: pt.name });
      if (i < parts.length - 1) a.addEventListener('click', () => { this.cwd = pt.path === root.path ? null : pt.path; this.sel.clear(); this.render(); });
    });

    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', host.backLabel(this.scope), 'Back to the project', () => host.goProject(c, this.scope));
    this.btn(tb, 'plus', 'New note', 'New note in this folder', () => this.newNote());
    this.btn(tb, 'folder-plus', 'New folder', 'New folder in this folder', () => this.newFolder());
    const fb = this.btn(tb, 'filter', 'Filter', 'Filter by flag', (e) => this.filterMenu(e)); if (this.flagFilter.size) fb.addClass('is-on');
    const ub = this.btn(tb, 'undo-2', '', 'Undo (Cmd+Z)', () => this.doUndo()); if (!this.undo.length) ub.disabled = true;
    const rb = this.btn(tb, 'redo-2', '', 'Redo (Shift+Cmd+Z)', () => this.doRedo()); if (!this.redo.length) rb.disabled = true;
    this.statusEl = tb.createSpan({ cls: 'wr-og-status' });
    const zoom = tb.createEl('input', { cls: 'wr-cb-zoom', attr: { type: 'range', min: '150', max: '420', step: '10', 'aria-label': 'Card size' } });
    zoom.value = String(s.cardSize || 240);
    zoom.addEventListener('input', () => { s.cardSize = +zoom.value; this.board && this.board.style.setProperty('--cb-w', s.cardSize + 'px'); window.clearTimeout(this._zt); this._zt = window.setTimeout(() => host.settings.save(), 600); });
    const q = tb.createEl('input', { cls: 'wr-og-q', attr: { type: 'search', placeholder: 'Find name or description…', dir: 'auto' } });
    q.value = this.q;
    q.addEventListener('input', () => { this.q = q.value.trim(); this.renderRows(); });
    this.updateStatus();

    const wrap = c.createDiv({ cls: 'wr-og-wrap wr-cb-wrap' });
    // files dragged in from Finder or the desktop go into the folder shown (or into the folder card they are dropped on)
    const outside = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const folderUnder = (e) => { const card = e.target.closest && e.target.closest('.wr-cb-card.is-folder'); const row = card && this.rows.find((r) => r.el === card); return row ? row.n.f.path : this.cwdPath(); };
    const clearFiles = () => { wrap.removeClass('is-drop-files'); wrap.querySelectorAll('.wr-cb-card.is-drop-files').forEach((x) => x.removeClass('is-drop-files')); };
    wrap.addEventListener('dragover', (e) => {
      if (!outside(e)) { if (this.drag) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } return; }   // a card being moved: the whole board is a fair target
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
      // show where the files would go: the folder card under the pointer, or else the folder shown
      clearFiles();
      const card = e.target.closest && e.target.closest('.wr-cb-card.is-folder');
      if (card) card.addClass('is-drop-files'); else wrap.addClass('is-drop-files');
    });
    wrap.addEventListener('dragleave', (e) => { if (!wrap.contains(e.relatedTarget)) clearFiles(); });
    wrap.addEventListener('drop', async (e) => {
      clearFiles();
      if (!outside(e)) return;
      e.preventDefault(); e.stopPropagation();
      const dest = folderUnder(e);
      await host.files.addDropped(Array.from(e.dataTransfer.files || []), dest);
      this.draw();
    });
    this.board = wrap.createDiv({ cls: 'wr-cb-board' });
    this.board.style.setProperty('--cb-w', (s.cardSize || 240) + 'px');
    this.renderRows();
  }
  renderRows() {
    const board = this.board; if (!board) return;
    board.empty();
    const items = []; this.collect(this.topNodes(), 0, items);
    this.items = items; this.rows = [];
    const canDrag = !this.filtering();
    if (!items.length) board.createDiv({ cls: 'wr-og-empty', text: this.filtering() ? 'Nothing matches.' : 'No notes here yet.' });
    items.forEach(({ n, depth }, i) => {
      const f = n.f, md = this.isMd(f), a = n.isFolder ? n.tot : n.own, fm = md ? this.fmOf(f) : {};
      const fl = String(fm.flag || '').toLowerCase();
      const card = board.createDiv({ cls: 'wr-cb-card' + (n.isFolder ? ' is-folder' : '') + (this.sel.has(f.path) ? ' is-selected' : ''), attr: { 'data-path': f.path } });
      this.rows.push({ n, el: card });
      if (FLAGS[fl]) card.style.borderTopColor = FLAGS[fl].color;
      else if (n.isFolder) { const col = (this.host.settings.get().shelfColors || {})[f.path]; if (col) card.style.borderTopColor = col; }
      const top = card.createDiv({ cls: 'wr-cb-top' });
      const ic = top.createSpan({ cls: 'wr-og-ic' }); this.host.ui.icon(ic, n.isFolder ? 'folder' : md ? 'file-text' : 'file');
      top.createSpan({ cls: 'wr-cb-title', text: md ? shownName(f) : f.name, attr: { dir: 'auto' } });
      if (md) { const fi = top.createSpan({ cls: 'wr-og-flag wr-cb-flag' }); this.host.ui.icon(fi, 'pin'); if (FLAGS[fl]) this.paintFlag(fi, fl); else fi.addClass('is-empty'); fi.addEventListener('click', (e) => { e.stopPropagation(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.paintSel(); } this.flagMenu(e, n); }); }
      const desc = card.createDiv({ cls: 'wr-cb-desc', attr: { dir: 'auto' } });
      const dt = md ? (fm.description ? String(fm.description) : '') : (n.desc || '');
      if (dt) desc.setText(dt); else if (!n.isFolder) { desc.setText('Double-click to add a description'); desc.addClass('is-empty'); }
      if (!n.isFolder) desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editDesc(desc, n); });
      const foot = card.createDiv({ cls: 'wr-cb-foot' });
      if (n.isFolder) foot.createSpan({ text: a.notes + (a.notes === 1 ? ' note' : ' notes') + ' · ' + fmtN(a.words) + ' words' });
      else if (md) {
        foot.createSpan({ text: fmtN(a.words) + ' words' });
        if (a.tt) { const pct = Math.round(a.tw / a.tt * 100); const tg = foot.createSpan({ cls: 'wr-cb-tg ' + (pct >= 100 ? 'is-high' : pct >= 50 ? 'is-mid' : 'is-low'), text: pct + '%' }); tg.setAttr('title', fmtN(a.tw) + ' of ' + fmtN(a.tt) + ' words'); }
      } else foot.createSpan({ text: (f.extension || '').toUpperCase() });
      card.addEventListener('click', (e) => { this.pick(e, i); this.contentEl.focus({ preventScroll: true }); });
      card.addEventListener('dblclick', (e) => { if (n.isFolder) { this.cwd = f.path; this.sel.clear(); this.render(); } else this.open(f, e.metaKey || e.ctrlKey); });
      card.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(f.path)) { this.sel.clear(); this.sel.add(f.path); this.anchor = f.path; this.cursor = i; this.paintSel(); } this.cardMenu(e, n); });
      if (canDrag) {
        card.draggable = true;
        card.addEventListener('dragstart', (e) => { const set = this.sel.has(f.path) ? new Set(this.sel) : new Set([f.path]); this.drag = set; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.path); window.setTimeout(() => this.rows.forEach((r) => r.el.toggleClass('is-dragging', set.has(r.n.f.path))), 0); });
        card.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); this.rows.forEach((r) => r.el.removeClass('is-dragging')); });
        // On a folder card the middle half means "into this folder"; the outer quarters mean before or after it, as on any card.
        const zone = (e) => {
          const r = card.getBoundingClientRect(), x = r.width ? (e.clientX - r.left) / r.width : 0.5;
          if (n.isFolder && x > 0.25 && x < 0.75) return 'into';
          return (e.clientX > r.left + r.width / 2) !== isRtlEl(card) ? 'after' : 'before';
        };
        card.addEventListener('dragover', (e) => { if (!this.drag || this.drag.has(f.path)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; this.clearDrop(); card.addClass('is-drop-' + zone(e)); });
        card.addEventListener('drop', (e) => {
          if (!this.drag) return; e.preventDefault(); e.stopPropagation();
          const z = zone(e), set = this.drag; this.drag = null; this.clearDrop();
          if (z === 'into') this.moveInto(set, f.path); else this.moveCards(set, f.path, z === 'after');
        });
      }
    });
  }
  clearDrop() { if (this.board) this.board.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into').forEach((x) => { x.removeClass('is-drop-before'); x.removeClass('is-drop-after'); x.removeClass('is-drop-into'); }); }
  // Drag cards onto a folder card: the files move into that folder, and the order lists of both folders are kept tidy.
  async moveInto(set, destPath) {
    const host = this.host, dest = host.files.get(destPath);
    if (!dest || !dest.children) return;
    const here = this.cwdPath(), moved = [];
    for (const row of this.items) {
      const f = row.n.f;
      if (!set.has(f.path)) continue;
      if (destPath === f.path || destPath.startsWith(f.path + '/')) continue;
      const to = destPath + '/' + f.name;
      if (host.files.get(to)) { host.ui.notice('"' + f.name + '" already exists in ' + dest.name + '.'); continue; }
      await host.files.move(f, to);
      moved.push(f.name);
    }
    if (!moved.length) { this.draw(); return; }
    // out of the old folder's order list, onto the end of the new folder's (when it has one)
    const dir = (p) => (p && p !== '/' ? p + '/' : '');
    const src = host.files.get(dir(here) + '_order.md');
    if (src && !src.children) {
      const lines = (await host.files.read(src)).split('\n');
      const drop = new Set(moved.map((m) => '- ' + m));
      await host.files.process(src, () => lines.filter((l) => !drop.has(l.trimEnd())).join('\n'));
    }
    const dst = host.files.get(destPath + '/_order.md');
    if (dst && !dst.children) {
      const t = await host.files.read(dst);
      await host.files.process(dst, () => t.replace(/\n*$/, '\n') + moved.map((m) => '- ' + m).join('\n') + '\n');
    }
    this.msg = 'Moved ' + moved.length + (moved.length === 1 ? ' card' : ' cards') + ' to ' + dest.name;
    host.ui.notice('Moved ' + moved.length + (moved.length === 1 ? ' item' : ' items') + ' to ' + dest.name + '.');
    this.sel.clear();
    await new Promise((r) => window.setTimeout(r, 150));
    this.draw();
  }
  async moveCards(set, targetPath, after) {
    const all = this.items.map((x) => ({ path: x.n.f.path, name: x.n.f.name }));
    const moving = all.filter((x) => set.has(x.path)), rest = all.filter((x) => !set.has(x.path));
    let ti = rest.findIndex((x) => x.path === targetPath);
    if (ti < 0 || !moving.length) return;
    if (after) ti++;
    rest.splice(ti, 0, ...moving);
    const here = this.cwdPath();
    const dir = here && here !== '/' ? here + '/' : '';
    const text = '---\ntype: order\n---\n\nManual order of the Shelf. Edited by dragging tiles.\n\n' + rest.map((e) => '- ' + e.name).join('\n') + '\n';
    const file = this.host.files.get(dir + '_order.md');
    if (file && !file.children) await this.host.files.process(file, () => text); else await this.host.files.create(dir + '_order.md', text);
    const fo = here && here !== '/' ? this.host.files.get(here) : this.host.files.root();
    if (fo && fo.children) await this.host.project.renumberFromOrder(fo, rest.map((e) => e.name));
    // the chapter numbers just written take a moment to reach the property cache the cards are read from (the Organizer waits the same way)
    await new Promise((r) => window.setTimeout(r, 250));
    this.msg = 'Moved ' + moving.length + (moving.length === 1 ? ' card' : ' cards');
    this.draw();
  }
  editDesc(el, n) {
    const f = n.f, cur = f.extension === 'md' ? String(this.fmOf(f).description || '') : (n.desc || '');
    el.empty(); el.removeClass('is-empty');
    const ta = el.createEl('textarea', { cls: 'wr-cb-edit', attr: { dir: 'auto' } });
    ta.value = cur; ta.focus();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok && ta.value.trim() !== cur) {
        if (f.extension === 'md') await this.change([f], 'description', ta.value.trim(), 'Description on 1 note');
        else await this.host.project.writeDescFile(f, ta.value.trim());
      }
      this.draw();
    };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
    ta.addEventListener('blur', () => finish(true));
    ta.addEventListener('click', (e) => e.stopPropagation());
    ta.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  cardMenu(e, n) {
    const m = new Menu(this.host), f = n.f;
    if (n.isFolder) m.addItem((i) => i.setTitle('Open folder').setIcon('folder-open').onClick(() => { this.cwd = f.path; this.sel.clear(); this.render(); }));
    else {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(f, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(f, true)));
      if (this.isMd(f)) {
        m.addSeparator();
        const files = this.targets(n);
        for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(() => this.setFlag(files, k)));
      }
      m.addSeparator();
      m.addItem((i) => i.setTitle('Delete…').setIcon('trash-2').onClick(() => this.deleteSelected(n)));
    }
    m.showAtMouseEvent(e);
  }
  newFolder() {
    const here = this.cwdPath(), dir = here && here !== '/' ? here + '/' : '';
    this.host.ui.askName('New folder', '', async (v) => {
      const path = dir + v;
      if (this.host.files.get(path)) { this.host.ui.notice('That name is taken.'); return; }
      await this.host.files.createFolder(path);
      this.draw();
    });
  }
  newNote() {
    const here = this.cwdPath(), dir = here && here !== '/' ? here + '/' : '';
    this.host.ui.askName('New note', '', async (v) => {
      let path = dir + v + '.md', k = 1;
      while (this.host.files.get(path)) path = dir + v + ' ' + (++k) + '.md';
      const f = await this.host.files.create(path, '');
      this.open(f, false);
    });
  }
}

module.exports = { CorkboardUI };
