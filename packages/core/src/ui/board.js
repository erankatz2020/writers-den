'use strict';
// The board: one .canvas file as cards and arrows, for hosts that have no board of their own (Obsidian has Canvas,
// on the same files). Every change is made to the file as it is on disk at that moment, one change at a time, so
// an edit made elsewhere is never written over. Takes (host, el); set `file` and call draw().
const { boardParse, boardSerialize, boardId, boardNode, boardMove, boardAddText, boardSetText, boardRemove, boardAddEdge, boardRemoveEdge, boardBox, boardNearestSide, boardEdgePath, boardFit } = require('../logic/board');
const { canvasChaptersDialog } = require('./dialogs-project');
const { Menu } = require('./menu');

const isFile = (f) => !!f && !f.children;
const SVGNS = 'http://www.w3.org/2000/svg';
const ZOOM = { min: 0.2, max: 2 };

class BoardUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el; this.file = null;
    this.view = null;                 // { zoom, x, y }, kept while the same file is shown
    this.data = null; this.sel = null;   // sel: { node } or { edge }
    this.busy = false;                // a drag is under way: not the moment to draw again
    this._undo = []; this._turn = 0; this._edit = null; this._shown = null;
  }

  start() {
    this.contentEl.setAttribute('tabindex', '0');
    this.contentEl.addEventListener('keydown', (e) => this.key(e));
  }

  get alive() { return isFile(this.file) && this.host.files.get(this.file.path) === this.file; }

  // ---- changing the file ----
  async change(fn) {
    if (!this.alive) return;
    let before = null, after = null;
    await this.host.files.process(this.file, (text) => {
      const d = boardParse(text);
      if (!d) return text;
      const was = boardSerialize(d);
      fn(d);
      const out = boardSerialize(d);
      if (out === was) return text;
      before = text; after = out;
      return out;
    });
    if (before !== null) this._undo.push({ file: this.file, before, after });
    if (this._undo.length > 50) this._undo.shift();
    await this.draw();
  }
  // Only while the file is still as that change left it: never back over someone else's edit.
  async undo() {
    const last = this._undo.pop();
    if (!last || last.file !== this.file || !this.alive) return;
    let done = false;
    await this.host.files.process(this.file, (text) => { if (text !== last.after) return text; done = true; return last.before; });
    if (!done) { this._undo = []; this.host.ui.notice('The board was changed elsewhere since, so there is nothing to undo.'); }
    await this.draw();
  }

  // The text being typed on a card goes to the file.
  async commit() {
    const edit = this._edit;
    if (!edit) return;
    this._edit = null;
    if (edit.box.value !== edit.was) await this.change((d) => boardSetText(d, edit.id, edit.box.value));
    else await this.draw();
  }

  async addChapters() {
    await this.commit();
    const groups = await this.host.project.canvasItems(this.file);
    canvasChaptersDialog(this.host, this.file, groups, () => { this.view = null; this.draw(); });
  }
  async addText(at) {
    await this.commit();
    const id = boardId(), r = this.stage.getBoundingClientRect(), p = at || this.world(r.left + r.width / 2, r.top + r.height / 2);
    await this.change((d) => boardAddText(d, id, p.x - 130, p.y - 70, ''));
    this.editCard(id);
  }
  async removeSelected() {
    const s = this.sel;
    if (!s) return;
    this.sel = null;
    await this.change((d) => (s.node ? boardRemove(d, s.node) : boardRemoveEdge(d, s.edge)));
  }

  // ---- drawing ----
  async draw() {
    const turn = ++this._turn, c = this.contentEl, host = this.host;
    if (!this.alive) { c.empty(); c.createDiv({ cls: 'wr-hm-empty', text: 'This board is gone.' }); return; }
    if (this._shown !== this.file) { this._shown = this.file; this.view = null; this.sel = null; this._undo = []; }
    const d = boardParse(await host.files.read(this.file));
    const cards = d ? await Promise.all(d.nodes.map((n) => this.contents(n))) : [];
    if (turn !== this._turn || this._edit) return;
    this.data = d;
    const focused = c.contains(c.ownerDocument.activeElement);
    c.empty();
    const bar = c.createDiv({ cls: 'wr-bd-bar' });
    bar.createEl('h2', { text: this.file.basename, attr: { dir: 'auto' } });
    if (!d) { c.createDiv({ cls: 'wr-hm-empty', text: 'This file can’t be read as a board, so Writer’s Den will not change it.' }); return; }
    const button = (text, fn, cls, label) => { const b = bar.createEl('button', { cls: cls || 'wr-hm-btn', text, attr: label ? { 'aria-label': label, title: label } : {} }); b.addEventListener('click', fn); return b; };
    button('+ Add chapters…', () => this.addChapters(), 'mod-cta');
    button('+ Text card', () => this.addText());
    button('↩', () => this.undo(), '', 'Undo').disabled = !this._undo.length;
    bar.createDiv({ cls: 'wr-bd-gap' });
    button('−', () => this.zoomBy(1 / 1.2), '', 'Zoom out');
    this.zoomLabel = bar.createSpan({ cls: 'wr-hm-sub wr-bd-zoom' });
    button('+', () => this.zoomBy(1.2), '', 'Zoom in');
    button('Fit', () => { this.view = null; this.place(); }, '', 'Show all the cards');

    const stage = this.stage = c.createDiv({ cls: 'wr-bd-stage' });
    const world = this.plane = stage.createDiv({ cls: 'wr-bd-world' });
    this.svg = this.makeSvg(world, 'svg', { class: 'wr-bd-lines', width: 1, height: 1 });
    const marker = this.makeSvg(this.makeSvg(this.svg, 'defs'), 'marker', { id: 'wr-bd-head', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto-start-reverse' });
    this.makeSvg(marker, 'path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'wr-bd-head' });
    this.cardEls = new Map();
    d.nodes.forEach((n, i) => this.drawCard(world, n, cards[i]));
    this.drawEdges();
    if (!d.nodes.length) stage.createDiv({ cls: 'wr-bd-empty', text: 'This board is empty. Add chapters, or double-click anywhere for a text card.' });
    this.wireStage(stage);
    this.place();
    if (focused) c.focus({ preventScroll: true });
  }

  // What a card says: read before drawing, so the board appears whole.
  async contents(n) {
    const host = this.host;
    if (n.type === 'text') return { body: String(n.text || '') };
    if (n.type === 'link') return { title: String(n.url || ''), kind: 'link' };
    if (n.type === 'group') return { title: String(n.label || ''), kind: 'group' };
    if (n.type !== 'file') return { title: String(n.type || 'card'), kind: 'other' };
    const f = host.files.get(String(n.file || ''));
    if (!isFile(f)) return { title: String(n.file || ''), body: 'This file is gone.', kind: 'gone' };
    if (f.extension !== 'md') return { title: f.name, file: f };
    let text = '';
    try { text = await host.files.cachedRead(f); } catch { /* the title alone */ }
    const prose = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    const words = host.project.countWords(text);
    return { title: f.basename, file: f, body: prose.replace(/^#+\s.*$/gm, '').replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[*_`>]/g, '').trim().slice(0, 300), foot: words + (words === 1 ? ' word' : ' words') };
  }

  drawCard(world, n, say) {
    const box = boardBox(n), group = n.type === 'group';
    const el = world.createDiv({ cls: 'wr-bd-card is-' + (say.kind || n.type) + (this.sel && this.sel.node === n.id ? ' is-sel' : '') });
    this.put(el, box);
    if (/^#[0-9a-fA-F]{3,8}$/.test(n.color || '') || /^[1-6]$/.test(n.color || '')) el.setAttribute('data-color', n.color);
    if (/^#/.test(n.color || '')) el.style.setProperty('--wr-bd-c', n.color);
    if (say.title) el.createDiv({ cls: 'wr-bd-title', text: say.title, attr: { dir: 'auto' } });
    if (say.body) el.createDiv({ cls: 'wr-bd-body', text: say.body, attr: { dir: 'auto' } });
    if (say.foot) el.createDiv({ cls: 'wr-bd-foot', text: say.foot });
    this.cardEls.set(n.id, el);
    if (!group) for (const side of ['top', 'right', 'bottom', 'left']) {
      const h = el.createDiv({ cls: 'wr-bd-handle is-' + side, attr: { title: 'Drag to another card to draw an arrow' } });
      h.addEventListener('pointerdown', (e) => this.dragArrow(e, n, side));
    }
    el.addEventListener('pointerdown', (e) => this.dragCard(e, n, el));
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (n.type === 'text') this.editCard(n.id);
      else if (say.file) this.host.workspace.openFile(say.file);
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation(); this.select({ node: n.id });
      const m = new Menu(this.host);
      if (say.file) m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.host.workspace.openFile(say.file)));
      if (n.type === 'text') m.addItem((i) => i.setTitle('Edit text').setIcon('pencil').onClick(() => this.editCard(n.id)));
      m.addItem((i) => i.setTitle('Remove from the board').setIcon('x').onClick(() => this.removeSelected()));
      m.showAtMouseEvent(e);
    });
  }

  put(el, box) { Object.assign(el.style, { left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px' }); }
  makeSvg(parent, tag, attrs) {
    const e = parent.ownerDocument.createElementNS(SVGNS, tag);
    for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  drawEdges() {
    for (const old of Array.from(this.svg.querySelectorAll('g'))) old.remove();
    for (const edge of this.data.edges) {
      const a = boardNode(this.data, edge.fromNode), b = boardNode(this.data, edge.toNode);
      if (!a || !b) continue;
      const g = this.makeSvg(this.svg, 'g', { class: 'wr-bd-edge' + (this.sel && this.sel.edge === edge.id ? ' is-sel' : '') });
      const path = boardEdgePath(a, b, edge);
      const line = this.makeSvg(g, 'path', { class: 'wr-bd-line', d: path });
      if (edge.toEnd !== 'none') line.setAttribute('marker-end', 'url(#wr-bd-head)');
      if (edge.fromEnd === 'arrow') line.setAttribute('marker-start', 'url(#wr-bd-head)');
      this.makeSvg(g, 'path', { class: 'wr-bd-hit', d: path }).addEventListener('pointerdown', (e) => { e.stopPropagation(); this.contentEl.focus({ preventScroll: true }); this.select({ edge: edge.id }); });
      if (edge.label) {
        const at = line.getPointAtLength ? line.getPointAtLength(line.getTotalLength() / 2) : null;
        if (at) this.makeSvg(g, 'text', { class: 'wr-bd-label', x: at.x, y: at.y - 6, 'text-anchor': 'middle' }).textContent = edge.label;
      }
    }
  }
  select(sel) {
    this.sel = sel;
    for (const [id, el] of this.cardEls) el.toggleClass('is-sel', !!sel && sel.node === id);
    this.drawEdges();
  }

  editCard(id) {
    const el = this.cardEls.get(id), n = this.data && boardNode(this.data, id);
    if (!el || !n || n.type !== 'text' || this._edit) return;
    const body = el.querySelector('.wr-bd-body');
    if (body) body.remove();
    const box = el.createEl('textarea', { cls: 'wr-bd-edit', attr: { dir: 'auto', 'aria-label': 'Card text' } });
    box.value = String(n.text || '');
    this._edit = { id, box, was: box.value };
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.addEventListener('blur', () => this.commit());
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); box.blur(); } });
    box.focus();
  }

  // ---- looking around ----
  place() {
    if (!this.view) this.view = boardFit(this.data.nodes, this.stage.clientWidth, this.stage.clientHeight);
    const v = this.view;
    this.plane.style.transform = 'translate(' + v.x + 'px, ' + v.y + 'px) scale(' + v.zoom + ')';
    this.zoomLabel.setText(Math.round(v.zoom * 100) + '%');
  }
  // From the screen to the board.
  world(clientX, clientY) {
    const r = this.stage.getBoundingClientRect(), v = this.view;
    return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom };
  }
  zoomBy(factor, clientX, clientY) {
    if (!this.view) return;
    const r = this.stage.getBoundingClientRect(), v = this.view;
    const px = clientX === undefined ? r.width / 2 : clientX - r.left, py = clientY === undefined ? r.height / 2 : clientY - r.top;
    const zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, v.zoom * factor));
    this.view = { zoom, x: px - (px - v.x) * (zoom / v.zoom), y: py - (py - v.y) * (zoom / v.zoom) };
    this.place();
  }

  // Follows the pointer until it is let go.
  drag(e, move, done) {
    const doc = this.contentEl.ownerDocument, x = e.clientX, y = e.clientY;
    let moved = false;
    this.busy = true;
    const onMove = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
      moved = true;
      move(ev.clientX - x, ev.clientY - y, ev);
    };
    const onUp = (ev) => {
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerup', onUp);
      this.busy = false;
      if (done) done(moved, ev);
    };
    doc.addEventListener('pointermove', onMove);
    doc.addEventListener('pointerup', onUp);
  }
  dragCard(e, n, el) {
    e.stopPropagation();
    if (e.button !== 0) return;
    e.preventDefault();
    this.contentEl.focus({ preventScroll: true });
    if (this._edit && this._edit.id !== n.id) this.commit();
    this.select({ node: n.id });
    const from = boardBox(n), zoom = this.view.zoom;
    this.drag(e, (dx, dy) => {
      n.x = from.x + dx / zoom; n.y = from.y + dy / zoom;
      this.put(el, boardBox(n));
      this.drawEdges();
    }, (moved) => { if (moved) this.change((d) => boardMove(d, n.id, n.x, n.y)); });
  }
  dragArrow(e, n, side) {
    e.stopPropagation(); e.preventDefault();
    const line = this.makeSvg(this.svg, 'path', { class: 'wr-bd-line is-new' });
    const start = this.world(e.clientX, e.clientY);
    this.drag(e, (dx, dy, ev) => {
      const p = this.world(ev.clientX, ev.clientY);
      line.setAttribute('d', 'M ' + start.x + ' ' + start.y + ' L ' + p.x + ' ' + p.y);
    }, (moved, ev) => {
      line.remove();
      if (!moved) return;
      const p = this.world(ev.clientX, ev.clientY);
      const to = this.data.nodes.filter((o) => o.type !== 'group' && o.id !== n.id).reverse().find((o) => { const b = boardBox(o); return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height; });
      if (to) this.change((d) => boardAddEdge(d, boardId(), n.id, side, to.id, boardNearestSide(to, p)));
    });
  }
  wireStage(stage) {
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this.contentEl.focus({ preventScroll: true });
      this.commit();
      if (this.sel) this.select(null);
      const from = Object.assign({}, this.view);
      this.drag(e, (dx, dy) => { this.view = { zoom: from.zoom, x: from.x + dx, y: from.y + dy }; this.place(); });
    });
    stage.addEventListener('dblclick', (e) => this.addText(this.world(e.clientX, e.clientY)));
    // Two fingers move the board; a pinch, or the wheel with Cmd/Ctrl, zooms about the pointer.
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { this.zoomBy(Math.exp(-e.deltaY / 200), e.clientX, e.clientY); return; }
      this.view = { zoom: this.view.zoom, x: this.view.x - e.deltaX, y: this.view.y - e.deltaY };
      this.place();
    }, { passive: false });
  }
  key(e) {
    if (e.target && e.target.tagName === 'TEXTAREA') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) { e.preventDefault(); this.removeSelected(); }
    else if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey) { e.preventDefault(); this.undo(); }
    else if (e.key === 'Escape' && this.sel) this.select(null);
  }
}

module.exports = { BoardUI };
