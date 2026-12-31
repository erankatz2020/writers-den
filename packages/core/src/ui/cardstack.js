'use strict';
// The Cardstack screen: a note with type: cards, as sections of cards you can colour, resize, drag and write on. The
// Obsidian tab (CardstackView in src/plugin.js) only keeps the tab's state and the vault's events. Moved out of
// src/plugin.js (phase 6): it asks a Host (see ../host.js) instead of the plugin class and Obsidian.
const { applyDir, isRtlEl } = require('./direction');
const { fmtN } = require('../logic/format');
const { CS_COLORS, CS_WIDTHS, parseCards, serializeCards } = require('../logic/cards');
const { writeIfUnchanged } = require('../logic/write');

class CardstackUI {
  // tab: what the tab that holds this screen does: { retitle() }.
  constructor(host, el, tab) {
    this.host = host; this.contentEl = el; this.tab = tab;
    this.filePath = null; this.file = null; this.model = null; this.last = ''; this.collapsed = new Set(); this.drag = null;
  }
  // Undo and redo with the keys, while no box has the cursor.
  start() {
    // The screen can hold the keyboard focus itself, so the keys work after a click on the background or a button that
    // was drawn away again (a drawing replaces the buttons, and with them the focus).
    this.contentEl.setAttribute('tabindex', '-1');
    this.contentEl.addEventListener('mousedown', (e) => {
      // A click on a button lands on the icon in it. Taking the focus there would close the card's tools before the click counts.
      const t = e.target || {};
      if (t.closest ? t.closest('input, textarea, button') : /INPUT|TEXTAREA|BUTTON/.test(t.tagName)) return;
      if (this.contentEl.focus) this.contentEl.focus({ preventScroll: true });
    });
    this.contentEl.addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA/.test((e.target || {}).tagName)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); this.step(e.shiftKey ? 1 : -1); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.step(1); }
    });
  }
  // The note changed on disk: reload it in a moment, unless it is only what this screen wrote or a box has the cursor.
  onModified(f) {
    if (!this.file || f.path !== this.file.path) return;
    window.clearTimeout(this._t);
    this._t = window.setTimeout(() => this.refresh(), 400);
  }
  async refresh() {
    if (!this.file || this.host.files.get(this.filePath || '') !== this.file) return this.load();
    if (await this.host.files.read(this.file) === this.last) return;
    const a = this.contentEl.ownerDocument.activeElement;
    if (a && this.contentEl.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return;
    return this.load();
  }
  onRenamed(f) { if (this.file && f === this.file) { this.filePath = f.path; this.tab.retitle(); } }
  close() { window.clearTimeout(this._t); window.clearTimeout(this._save); }
  async load() {
    const f = this.host.files.get(this.filePath || '');
    if (!f || f.children) { this.contentEl.empty(); this.contentEl.createDiv({ cls: 'wr-og-empty', text: 'This card note no longer exists.' }); return; }
    this.file = f;
    this.last = await this.host.files.read(f);
    this.model = parseCards(this.last);
    this.tab.retitle();
    this.render();
  }
  hist() {
    const all = this.host.cards.histories();
    if (!all.has(this.file.path)) all.set(this.file.path, { undo: [], redo: [] });
    return all.get(this.file.path);
  }
  // Commits run one after another, so each one compares against what the previous one wrote.
  commit(redraw, typing) {
    const run = () => this._commit(redraw, typing);
    const p = (this._wq || Promise.resolve()).then(run, run);
    this._wq = p.catch(() => {});
    return p;
  }
  async _commit(redraw, typing) {
    if (!this.file || !this.model) return;
    const prev = this.last, out = serializeCards(this.model);
    if (out === prev) return;
    if (!(await writeIfUnchanged(this.host.files, this.file, prev, out))) { this.conflict(); return; }
    if (!(typing && Date.now() - (this._ht || 0) < 3000)) { const h = this.hist(); h.undo.push(prev); if (h.undo.length > 50) h.undo.shift(); h.redo.length = 0; }
    if (typing) this._ht = Date.now();
    this.last = out;
    if (redraw) this.render();
  }
  conflict() { this.host.ui.notice('This note changed elsewhere, so your last edit was not saved. Reloaded from disk.'); return this.load(); }
  later() { window.clearTimeout(this._save); this._save = window.setTimeout(() => this.commit(false, true), 500); }
  async flush() { window.clearTimeout(this._save); await this.commit(false, true); }
  async step(dir) {
    if (!this.file) return;
    await this.flush();
    const h = this.hist(), from = dir < 0 ? h.undo : h.redo, to = dir < 0 ? h.redo : h.undo;
    if (!from.length) return;
    const t = from.pop();
    if (!(await writeIfUnchanged(this.host.files, this.file, this.last, t))) { from.push(t); this.conflict(); return; }
    to.push(this.last);
    this.last = t; this.model = parseCards(t);
    this.render();
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    this.host.ui.icon(b.createSpan({ cls: 'wr-og-bi' }), icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  render() {
    const c = this.contentEl, m = this.model, host = this.host; if (!m) return;
    const st = (c.querySelector('.wr-cs-wrap') || {}).scrollTop || 0;
    const doc = c.ownerDocument, hadFocus = c.contains(doc.activeElement);
    c.empty();
    const bar = c.createDiv({ cls: 'wr-og-bar wr-cs-bar' });
    const pp = ((host.project.folderOf(this.file) || {}).path || '');
    applyDir(host, c, pp);
    this.btn(bar, 'chevron-left', host.backLabel(pp), 'Back to the project', () => host.goProject(c, pp));
    bar.createDiv({ cls: 'wr-cs-title', text: this.file.basename });
    this.btn(bar, 'undo-2', '', 'Undo (Ctrl/Cmd+Z)', () => this.step(-1));
    this.btn(bar, 'redo-2', '', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.step(1));
    this.btn(bar, 'plus', 'Section', 'Add a section', () => this.addSection());
    this.btn(bar, 'file-text', '', 'Open the note as text', () => host.workspace.openRaw(this.file));
    const wrap = c.createDiv({ cls: 'wr-cs-wrap' });
    if (!m.sections.length) {
      const es = wrap.createDiv({ cls: 'wr-ol-empty' });
      host.ui.icon(es.createDiv({ cls: 'wr-ol-empty-ic' }), 'layout-grid');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your cardstack' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: 'Sections hold cards: ideas, scenes, quotes, anything you want to arrange.' });
      es.createEl('button', { text: 'Add your first section', cls: 'mod-cta' }).addEventListener('click', () => this.addSection());
    }
    m.sections.forEach((s, si) => this.drawSection(wrap, s, si));
    let words = 0; for (const s of m.sections) for (const k of s.cards) words += host.project.countWords(k.title + ' ' + k.body);
    c.createDiv({ cls: 'wr-cs-foot', text: fmtN(words) + ' words' });
    wrap.scrollTop = st;
    if (hadFocus && !c.contains(doc.activeElement) && c.focus) c.focus({ preventScroll: true });
  }
  addSection() { this.model.sections.push({ title: 'Untitled Section', lvl: 2, size: 3, notes: [], cards: [] }); this.commit(true); }
  async addCard(si, at) {
    const s = this.model.sections[si]; const i = at == null ? s.cards.length : at;
    s.cards.splice(i, 0, { title: '', color: '', body: '' });
    this.collapsed.delete(si);
    await this.commit(true);
    const el = this.contentEl.querySelector('.wr-cs-card[data-s="' + si + '"][data-c="' + i + '"] input'); if (el) el.focus();
  }
  moveCard(d, si, idx) {
    const [x] = this.model.sections[d.s].cards.splice(d.c, 1);
    if (d.s === si && d.c < idx) idx--;
    this.model.sections[si].cards.splice(idx, 0, x);
    this.commit(true);
  }
  clearDrop() { this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after', 'is-drop-into'])); }
  drawSection(wrap, s, si) {
    const m = this.model, closed = this.collapsed.has(si);
    const box = wrap.createDiv({ cls: 'wr-cs-sec' });
    const h = box.createDiv({ cls: 'wr-cs-sech' });
    const chev = h.createSpan({ cls: 'wr-og-chev' }); this.host.ui.icon(chev, closed ? 'chevron-right' : 'chevron-down');
    chev.addEventListener('click', () => { if (closed) this.collapsed.delete(si); else this.collapsed.add(si); this.render(); });
    const mv = (icon, label, dis, fn) => { const b = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); this.host.ui.icon(b, icon); if (dis) b.disabled = true; else b.addEventListener('click', fn); };
    mv('arrow-up', 'Move section up', si === 0, () => { const [x] = m.sections.splice(si, 1); m.sections.splice(si - 1, 0, x); this.commit(true); });
    mv('arrow-down', 'Move section down', si === m.sections.length - 1, () => { const [x] = m.sections.splice(si, 1); m.sections.splice(si + 1, 0, x); this.commit(true); });
    const ti = h.createEl('input', { cls: 'wr-cs-sect', attr: { type: 'text', placeholder: 'Untitled Section', dir: 'auto' } });
    ti.value = s.title;
    ti.addEventListener('input', () => { s.title = ti.value; this.later(); });
    ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ti.blur(); } });
    ti.addEventListener('blur', () => this.flush());
    h.createDiv({ cls: 'wr-cs-sp' });
    const add = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Add a card' } }); this.host.ui.icon(add, 'copy-plus');
    add.addEventListener('click', () => this.addCard(si));
    const sz = h.createDiv({ cls: 'wr-cs-size' });
    const sb = (icon, label, delta) => { const b = sz.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); this.host.ui.icon(b, icon); b.addEventListener('click', () => { const n = Math.max(1, Math.min(5, s.size + delta)); if (n !== s.size) { s.size = n; this.commit(true); } }); };
    sb('minus', 'Smaller cards', -1);
    sz.createSpan({ cls: 'wr-cs-dots', text: '▪'.repeat(s.size) });
    sb('plus', 'Larger cards', 1);
    const del = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Delete section' } }); this.host.ui.icon(del, 'trash-2');
    del.addEventListener('click', () => { m.sections.splice(si, 1); this.commit(true); });
    if (closed) return;
    const grid = box.createDiv({ cls: 'wr-cs-grid' });
    grid.style.setProperty('--cs-w', CS_WIDTHS[s.size - 1] + 'px');
    s.cards.forEach((k, ci) => this.drawCard(grid, s, si, k, ci));
    if (!s.cards.length) grid.createDiv({ cls: 'wr-cs-hint', text: 'Drag cards here or use the + button to create new cards' });
    box.addEventListener('dragover', (e) => { if (!this.drag) return; e.preventDefault(); this.clearDrop(); grid.addClass('is-drop-into'); });
    box.addEventListener('drop', (e) => { if (!this.drag) return; e.preventDefault(); const d = this.drag; this.drag = null; this.clearDrop(); this.moveCard(d, si, s.cards.length); });
  }
  drawCard(grid, s, si, k, ci) {
    const card = grid.createDiv({ cls: 'wr-cs-card', attr: { 'data-s': String(si), 'data-c': String(ci) } });
    if (k.color) { card.addClass('is-coloured'); card.style.background = CS_COLORS[k.color]; }
    const tb = card.createDiv({ cls: 'wr-cs-tools' });
    const tool = (icon, label, fn) => { const b = tb.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': label } }); this.host.ui.icon(b, icon); b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); return b; };
    const pal = tb.createDiv({ cls: 'wr-cs-pal' });
    for (const col of ['', ...Object.keys(CS_COLORS)]) {
      const sw = pal.createEl('button', { cls: 'wr-cs-sw' + (k.color === col ? ' is-on' : ''), attr: { 'aria-label': col || 'No colour' } });
      sw.style.background = col ? CS_COLORS[col] : 'var(--wd-background-primary)';
      sw.addEventListener('click', (e) => { e.stopPropagation(); k.color = col; this.commit(true); });
    }
    tool('palette', 'Colour', () => pal.toggleClass('is-open', !pal.hasClass('is-open')));
    tool('copy-plus', 'Duplicate', () => { s.cards.splice(ci + 1, 0, { title: k.title, color: k.color, body: k.body }); this.commit(true); });
    tool('clipboard', 'Copy text', () => { navigator.clipboard.writeText((k.title ? k.title + '\n\n' : '') + k.body); this.host.ui.notice('Card copied'); });
    tool('trash-2', 'Delete card', () => { s.cards.splice(ci, 1); this.commit(true); });
    const grip = card.createDiv({ cls: 'wr-cs-grip', attr: { 'aria-label': 'Drag to move' } }); this.host.ui.icon(grip, 'grip-horizontal');
    grip.addEventListener('mousedown', () => { card.draggable = true; });
    card.ownerDocument.addEventListener('mouseup', () => { card.draggable = false; }, { once: true });
    const ti = card.createEl('input', { cls: 'wr-cs-ct', attr: { type: 'text', placeholder: 'Title', dir: 'auto' } }); ti.value = k.title;
    const ta = card.createEl('textarea', { cls: 'wr-cs-cb', attr: { placeholder: 'Content', dir: 'auto' } }); ta.value = k.body;
    ti.addEventListener('input', () => { k.title = ti.value; this.later(); });
    ta.addEventListener('input', () => { k.body = ta.value; this.later(); });
    ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ta.focus(); } });
    ti.addEventListener('blur', () => this.flush()); ta.addEventListener('blur', () => this.flush());
    card.addEventListener('dragstart', (e) => { this.drag = { s: si, c: ci }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k.title); window.setTimeout(() => card.addClass('is-dragging'), 0); });
    card.addEventListener('dragend', () => { this.drag = null; card.draggable = false; card.removeClass('is-dragging'); this.clearDrop(); });
    card.addEventListener('dragover', (e) => { if (!this.drag) return; e.preventDefault(); e.stopPropagation(); const r = card.getBoundingClientRect(); this.clearDrop(); card.addClass((e.clientX > r.left + r.width / 2) !== isRtlEl(card) ? 'is-drop-after' : 'is-drop-before'); });
    card.addEventListener('drop', (e) => { if (!this.drag) return; e.preventDefault(); e.stopPropagation(); const r = card.getBoundingClientRect(), after = (e.clientX > r.left + r.width / 2) !== isRtlEl(card), d = this.drag; this.drag = null; this.clearDrop(); this.moveCard(d, si, ci + (after ? 1 : 0)); });
  }
}

module.exports = { CardstackUI };
