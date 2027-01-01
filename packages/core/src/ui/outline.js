'use strict';
// The Outline screen: one plain markdown note per project (frontmatter type: outline).
//   # Act            (heading level 1)
//   ## [[Chapter]]   (level 2; with a link = written chapter, without = planned chapter)
//   body lines       (notes to self under the heading above)
// The outline owns the chapter order: whenever it changes, the linked chapters are put in the same
// order in _order.md, which the Shelf, Organizer and Corkboard all follow.
// Moved out of src/plugin.js (phase 3 of the shared core split): it asks a Host (see ../host.js) instead of the
// plugin class and Obsidian.
const { applyDir } = require('./direction');
const { chapterFile } = require('../logic/trash');
const { shownName } = require('../logic/fountain');
const { FLAGS } = require('../logic/organizer');
const { fmtN } = require('../logic/format');
const { OL_LINK, plannedDesc, makeChapter, parseOutline, serializeOutline, safeName } = require('../logic/outline');
const { Menu } = require('./menu');
const { scriptKindOf } = require('../logic/project');

class OutlineUI {
  constructor(host, el) {
    this.host = host; this.contentEl = el;
    this.scope = ''; this.manual = false; this.filePath = null;
    this.collapsed = new Set(); this.details = true; this.drag = null; this.cur = null; this.model = null; this.file = null; this.msg = '';
  }
  fmOf(f) { return this.host.files.frontmatter(f) || {}; }
  async wordsOf(f) {
    const cache = this.host.project.statCache();
    const hit = cache.get(f.path);
    if (hit && hit.mtime === f.stat.mtime) return hit.words;
    const t = await this.host.files.cachedRead(f);
    const body = t.replace(/^---\n[\s\S]*?\n---\n?/, '');
    cache.set(f.path, { mtime: f.stat.mtime, words: this.host.project.countWords(t), chars: body.replace(/\s/g, '').length, paras: body.split(/\n\s*\n/).filter((x) => x.trim()).length });
    return cache.get(f.path).words;
  }
  async draw() {
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      do {
        this._again = false;
        const c = this.contentEl, host = this.host;
        const st = (c.querySelector('.wr-ol-wrap') || {}).scrollTop || 0;
        if (!this.manual) { const pp = host.currentProjectPath(); if (pp) this.scope = pp; }
        const folder = this.scope ? host.files.get(this.scope) : null;
        this.folder = folder && folder.children ? folder : null;
        this.outlines = this.folder ? host.outline.find(this.folder) : [];
        this.file = this.outlines.find((f) => f.path === this.filePath) || this.outlines[0] || null;
        this.filePath = this.file ? this.file.path : null;
        this.model = null;
        if (this.file) {
          this.model = parseOutline(await host.files.read(this.file));
          for (const a of this.model.acts) for (const ch of a.chapters) {
            ch.file = null; ch.words = 0;
            if (ch.link) { const d = chapterFile(host.files, ch.link.target, this.file.path); if (d && d.extension === 'md') { ch.file = d; ch.words = await this.wordsOf(d); } }
          }
        }
        if (!c.isConnected) return;
        this.render();
        const w = c.querySelector('.wr-ol-wrap'); if (w) { w.scrollTop = st; if (this.cur && !c.querySelector('input, textarea')) w.focus({ preventScroll: true }); }
      } while (this._again);
    } finally { this._busy = false; }
  }
  // A screenplay project calls its parts scenes.
  t(text) {
    const mk = this.folder ? this.host.files.get(this.host.files.normalizePath(this.folder.path + '/_project.md')) : null;
    const k = mk ? scriptKindOf(this.host.files.frontmatter(mk)) : null, w = k ? k.unit : '';
    return w ? text.replace(/chapter/g, w).replace(/Chapter/g, w[0].toUpperCase() + w.slice(1)) : text;
  }
  render() {
    const c = this.contentEl, host = this.host;
    c.empty(); c.addClass('wr-ol-view'); applyDir(host, c, this.scope);
    const head = c.createDiv({ cls: 'wr-og-head' });
    const sel = head.createEl('select', { cls: 'dropdown' });
    const projs = host.allProjects();
    if (!this.scope) sel.createEl('option', { text: 'Choose a project', value: '' });
    for (const pr of projs) { const o = sel.createEl('option', { text: pr.name, value: pr.path }); if (this.scope === pr.path) o.selected = true; }
    sel.addEventListener('change', () => { this.manual = true; this.scope = sel.value; this.filePath = null; this.draw(); });
    if (this.outlines.length > 1) {
      const os = head.createEl('select', { cls: 'dropdown' });
      for (const f of this.outlines) { const o = os.createEl('option', { text: f.basename, value: f.path }); if (this.file && f.path === this.file.path) o.selected = true; }
      os.addEventListener('change', () => { this.filePath = os.value; this.draw(); });
    }
    if (!this.folder) { c.createDiv({ cls: 'wr-og-empty', text: 'Open a note inside a project (a folder with a _project.md file) to see its outline.' }); return; }
    if (!this.file) {
      const box = c.createDiv({ cls: 'wr-og-empty' });
      box.createDiv({ text: 'This project has no outline yet.' });
      const b = box.createEl('button', { text: this.t('Create an outline from the current chapters'), cls: 'mod-cta' });
      b.addEventListener('click', async () => { const f = await host.outline.create(this.folder); if (f) { this.filePath = f.path; this.draw(); } });
      return;
    }
    const acts = this.model.acts;
    let planned = 0, written = 0, words = 0;
    for (const a of acts) for (const ch of a.chapters) { if (ch.file) { written++; words += ch.words; } else planned++; }
    head.createSpan({ cls: 'wr-og-sub', text: written + ' written · ' + planned + ' planned · ' + fmtN(words) + ' words' });
    const tb = c.createDiv({ cls: 'wr-og-bar' });
    this.btn(tb, 'chevron-left', host.backLabel((this.folder ? this.folder.path : '')), 'Back to the project', () => host.goProject(c, (this.folder ? this.folder.path : '')));
    this.btn(tb, 'plus', 'Add act', 'Add an act (# heading)', () => this.addAct());
    this.btn(tb, 'undo-2', '', 'Undo (Ctrl/Cmd+Z)', () => this.step(-1));
    this.btn(tb, 'redo-2', '', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.step(1));
    const db = this.btn(tb, 'align-left', 'Details', this.t('Show or hide the details under each chapter'), () => { this.details = !this.details; this.render(); });
    if (this.details) db.addClass('is-on');
    this.btn(tb, 'file-text', 'Edit as text', 'Open the outline note', () => host.outline.openRaw(this.file));
    this.statusEl = tb.createSpan({ cls: 'wr-og-status', text: this.msg });
    tb.createSpan({ cls: 'wr-ol-hint', text: host.settings.get().outlineOwnsOrder ? this.t('The outline sets the chapter order.') : this.t('Chapter order is not synced (turn it on in settings).') });

    const wrap = c.createDiv({ cls: 'wr-ol-wrap' });
    wrap.tabIndex = 0;
    wrap.addEventListener('keydown', (e) => this.onKey(e));
    if (!acts.length) {
      const es = wrap.createDiv({ cls: 'wr-ol-empty' });
      const ic = es.createDiv({ cls: 'wr-ol-empty-ic' }); host.ui.icon(ic, 'list-tree');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your outline' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: this.t('Acts hold chapters, and chapters can hold details. Plan first, create the files when you are ready.') });
      const eb = es.createEl('button', { text: 'Add your first act', cls: 'mod-cta' });
      eb.addEventListener('click', () => this.addAct());
      const hints = es.createDiv({ cls: 'wr-ol-empty-h' });
      for (const [k, t] of [['Enter', this.t('new chapter below')], ['Tab', this.t('make it a detail of the chapter above')], ['Alt + ↑ ↓', this.t('move a chapter')], ['Ctrl/Cmd + Z', 'undo']]) { const r = hints.createDiv(); r.createEl('kbd', { text: k }); r.createSpan({ text: ' ' + t }); }
    }
    acts.forEach((a, ai) => this.drawAct(wrap, a, ai));
    const linked = new Set();
    for (const a of acts) for (const ch of a.chapters) if (ch.link) linked.add(ch.link.target.split('/').pop().replace(/\.md$/, ''));
    const skipT = ['wiki', 'outline', 'cards', 'manuscript', 'order', 'project'];
    const unlisted = (host.outline.chapterHome(this.folder).children || []).filter((f) => f.extension === 'md' && !f.name.startsWith('_') && !f.name.startsWith('.') && !linked.has(f.basename) && !skipT.includes(this.fmOf(f).type));
    if (unlisted.length) {
      const box = wrap.createDiv({ cls: 'wr-ol-unlisted' });
      const bh = box.createDiv({ cls: 'wr-ol-unhead' });
      bh.createSpan({ cls: 'wr-ol-empty-s', text: this.t('Chapter files not in the outline') });
      const all = bh.createEl('button', { text: 'Import all (' + unlisted.length + ')', cls: 'wr-og-btn' });
      all.addEventListener('click', () => this.addUnlisted(unlisted.map((f) => f.basename)));
      for (const f of unlisted) {
        const row = box.createDiv({ cls: 'wr-ol-unrow' });
        row.createSpan({ text: shownName(f) });
        const add = row.createEl('button', { text: 'Add to outline', cls: 'wr-og-btn' });
        add.addEventListener('click', () => this.addUnlisted([f.basename]));
      }
    }
    if (this.cur && !this.contentEl.querySelector('input, textarea')) { const w0 = this.contentEl.querySelector('.wr-ol-wrap'); if (w0) w0.focus({ preventScroll: true }); }
  }
  addUnlisted(names) {
    return this.mutate((m) => {
      let a = m.acts[m.acts.length - 1];
      if (!a) { a = { raw: null, title: '', notes: [], chapters: [], implicit: true }; m.acts.push(a); }
      for (const name of names) a.chapters.push(makeChapter('## [[' + name + ']]', '[[' + name + ']]'));
    });
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    const i = b.createSpan({ cls: 'wr-og-bi' }); this.host.ui.icon(i, icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb);
    return b;
  }
  drawAct(wrap, a, ai) {
    const key = a.title || '(untitled)', closed = this.collapsed.has(key);
    const box = wrap.createDiv({ cls: 'wr-ol-act', attr: { 'data-a': String(ai) } });
    if (!a.implicit) {
      const h = box.createDiv({ cls: 'wr-ol-ahead' });
      h.draggable = true;
      const chev = h.createSpan({ cls: 'wr-og-chev' }); this.host.ui.icon(chev, closed ? 'chevron-right' : 'chevron-down');
      chev.addEventListener('click', () => { if (closed) this.collapsed.delete(key); else this.collapsed.add(key); this.render(); });
      h.createSpan({ cls: 'wr-ol-atitle', text: a.title, attr: { dir: 'auto' } });
      const w = a.chapters.reduce((s, ch) => s + ch.words, 0);
      h.createSpan({ cls: 'wr-ol-acount', text: a.chapters.length + this.t(a.chapters.length === 1 ? ' chapter' : ' chapters') + (w ? ' · ' + fmtN(w) + ' words' : '') });
      const add = h.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': this.t('Add chapter') } }); this.host.ui.icon(add, 'plus');
      add.addEventListener('click', (e) => { e.stopPropagation(); this.addChapter(ai); });
      const more = h.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': 'More' } }); this.host.ui.icon(more, 'more-horizontal');
      more.addEventListener('click', (e) => { e.stopPropagation(); this.actMenu(e, ai); });
      h.addEventListener('contextmenu', (e) => { e.preventDefault(); this.actMenu(e, ai); });
      h.addEventListener('dragstart', (e) => { this.drag = { kind: 'act', a: ai }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.title); });
      h.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); });
      h.addEventListener('dragover', (e) => {
        if (!this.drag) return; e.preventDefault(); this.clearDrop();
        if (this.drag.kind === 'act') { if (this.drag.a === ai) return; const r = box.getBoundingClientRect(); h.addClass(e.clientY > r.top + r.height / 2 ? 'is-drop-after' : 'is-drop-before'); }
        else h.addClass('is-drop-into');
      });
      h.addEventListener('drop', (e) => {
        if (!this.drag) return; e.preventDefault();
        const d = this.drag; this.drag = null; this.clearDrop();
        if (d.kind === 'act') { const r = box.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2; this.mutate((m) => { const [x] = m.acts.splice(d.a, 1); let to = ai + (after ? 1 : 0); if (d.a < to) to--; m.acts.splice(to, 0, x); }); }
        else this.moveChapter(d, ai, 0);
      });
      if (a.notes.length) box.createDiv({ cls: 'wr-ol-anotes', text: a.notes.join('\n').trim(), attr: { dir: 'auto' } });
    }
    if (closed) return;
    const list = box.createDiv({ cls: 'wr-ol-chs' });
    a.chapters.forEach((ch, ci) => this.drawChapter(list, a, ai, ch, ci));
    if (!a.chapters.length) list.createDiv({ cls: 'wr-ol-none', text: this.t('No chapters yet') });
    list.addEventListener('dragover', (e) => { if (this.drag && this.drag.kind === 'chapter' && e.target === list) { e.preventDefault(); this.clearDrop(); list.addClass('is-drop-into'); } });
    list.addEventListener('drop', (e) => { if (this.drag && this.drag.kind === 'chapter' && e.target === list) { e.preventDefault(); const d = this.drag; this.drag = null; this.clearDrop(); this.moveChapter(d, ai, a.chapters.length); } });
  }
  drawChapter(list, a, ai, ch, ci) {
    const planned = !ch.file;
    const fm = ch.file ? this.fmOf(ch.file) : {};
    const fl = String(fm.flag || '').toLowerCase();
    const cur = this.host.workspace.currentFile();
    const row = list.createDiv({ cls: 'wr-ol-ch' + (planned ? ' is-planned' : '') + (ch.file && cur && cur.path === ch.file.path ? ' is-current' : '') + (this.cur === ai + ':' + ci ? ' is-selected' : '') });
    if (FLAGS[fl]) row.style.borderInlineStartColor = FLAGS[fl].color;
    row.draggable = true;
    const grip = row.createDiv({ cls: 'wr-ol-grip' }); this.host.ui.icon(grip, 'grip-vertical');
    const main = row.createDiv({ cls: 'wr-ol-main' });
    const tl = main.createDiv({ cls: 'wr-ol-titleline' });
    tl.createSpan({ cls: 'wr-ol-num', text: String(this.chapterNumber(ai, ci)), attr: { 'aria-label': this.t('Chapter number, from the outline order') } });
    const shown = ch.link ? (ch.link.alias || ch.link.target.split('/').pop()) : ch.text;
    const tt = tl.createSpan({ cls: 'wr-ol-title', text: ch.link ? shownName({ basename: shown }) : shown, attr: { dir: 'auto' } });
    tt.addEventListener('click', (e) => { if (this.cur === ai + ':' + ci) { e.stopPropagation(); this.renameChapter(tl, tt, ai, ci, ch, shown); } });
    const extra = ch.link ? ch.text.replace(OL_LINK, '').replace(/^[\s\-–—:]+/, '').trim() : '';
    if (extra) tl.createSpan({ cls: 'wr-ol-sub', text: extra, attr: { dir: 'auto' } });
    if (FLAGS[fl]) { const fi = tl.createSpan({ cls: 'wr-og-flag' }); this.host.ui.icon(fi, 'flag'); this.paintFlag(fi, fl); }
    if (ch.file) {
      const desc = main.createDiv({ cls: 'wr-ol-desc', attr: { dir: 'auto' } });
      const dt = fm.description ? String(fm.description) : '';
      if (dt) desc.setText(dt); else { desc.setText('No description – double-click to add one'); desc.addClass('is-empty'); }
      desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editDesc(desc, ch.file); });
    } else {
      const pd = plannedDesc(ch);
      const desc = main.createDiv({ cls: 'wr-ol-desc', attr: { dir: 'auto' } });
      if (pd) desc.setText(pd); else { desc.setText('No description – double-click to add one'); desc.addClass('is-empty'); }
      desc.addEventListener('dblclick', (e) => { e.stopPropagation(); this.editPlannedDesc(ai, ci, ch); });
    }
    const details = ch.body.filter((x) => !/^\s*>/.test(x));
    if (this.details && details.length) main.createDiv({ cls: 'wr-ol-body', text: details.map((x) => x.replace(/^\s*[-*]\s+/, '• ')).join('\n'), attr: { dir: 'auto' } });
    const side = row.createDiv({ cls: 'wr-ol-side' });
    if (ch.file) side.createSpan({ cls: 'wr-ol-words', text: fmtN(ch.words) });
    else {
      const lb = side.createEl('button', { text: 'Link file' }); lb.addEventListener('click', (e) => { e.stopPropagation(); this.linkFile(ai, ci); });
      const cb = side.createEl('button', { text: 'Create file' }); cb.addEventListener('click', (e) => { e.stopPropagation(); this.createFile(ai, ci); });
    }
    const more = side.createSpan({ cls: 'wr-ol-iconbtn', attr: { 'aria-label': 'More' } }); this.host.ui.icon(more, 'more-horizontal');
    more.addEventListener('click', (e) => { e.stopPropagation(); this.chapterMenu(e, ai, ci, ch); });
    row.addEventListener('click', () => { this.cur = ai + ':' + ci; this.contentEl.querySelectorAll('.wr-ol-ch.is-selected').forEach((x) => x.removeClass('is-selected')); row.addClass('is-selected'); });
    row.addEventListener('dblclick', (e) => { if (ch.file) this.open(ch.file, e.metaKey || e.ctrlKey); else this.createFile(ai, ci); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); this.chapterMenu(e, ai, ci, ch); });
    row.addEventListener('dragstart', (e) => { this.drag = { kind: 'chapter', a: ai, c: ci }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', shown); window.setTimeout(() => row.addClass('is-dragging'), 0); e.stopPropagation(); });
    row.addEventListener('dragend', () => { this.drag = null; this.clearDrop(); row.removeClass('is-dragging'); });
    row.addEventListener('dragover', (e) => { if (!this.drag || this.drag.kind !== 'chapter') return; e.preventDefault(); e.stopPropagation(); const r = row.getBoundingClientRect(); this.clearDrop(); row.addClass(e.clientY > r.top + r.height / 2 ? 'is-drop-after' : 'is-drop-before'); });
    row.addEventListener('drop', (e) => {
      if (!this.drag || this.drag.kind !== 'chapter') return; e.preventDefault(); e.stopPropagation();
      const r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2, d = this.drag; this.drag = null; this.clearDrop();
      this.moveChapter(d, ai, ci + (after ? 1 : 0));
    });
  }
  paintFlag(el, key) { const sv = el.querySelector('svg'); el.style.color = FLAGS[key].color; if (sv) sv.style.fill = FLAGS[key].color; }
  clearDrop() { this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into').forEach((x) => { x.removeClass('is-drop-before'); x.removeClass('is-drop-after'); x.removeClass('is-drop-into'); }); }

  // ---- changing the outline ----
  async mutate(fn) {
    if (!this.file) return;
    const h = this.hist();
    await this.host.files.process(this.file, (t) => { const m = parseOutline(t); fn(m); const out = serializeOutline(m); if (out !== t) { h.undo.push(t); if (h.undo.length > 50) h.undo.shift(); h.redo.length = 0; } return out; });
    await this.host.outline.syncOrder(this.file);
    await this.host.outline.syncNumbers(this.file);
    this.draw();
  }
  hist() {
    const all = this.host.outline.histories();
    if (!all.has(this.file.path)) all.set(this.file.path, { undo: [], redo: [] });
    return all.get(this.file.path);
  }
  async step(dir) {
    if (!this.file) return;
    const h = this.hist(), from = dir < 0 ? h.undo : h.redo, to = dir < 0 ? h.redo : h.undo;
    if (!from.length) return;
    const t = from.pop();
    await this.host.files.process(this.file, (cur) => { to.push(cur); return t; });
    await this.host.outline.syncOrder(this.file);
    await this.host.outline.syncNumbers(this.file);
    this.draw();
  }
  // keyboard: Enter = new chapter after the selected one, Alt+Up/Down = move, Tab = make it a detail of the chapter above
  onKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); this.step(e.shiftKey ? 1 : -1); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); this.step(1); return; }
    const sel = (this.cur || '').split(':').map(Number);
    if (!this.model || sel.length !== 2 || isNaN(sel[0])) return;
    const [ai, ci] = sel, act = this.model.acts[ai]; if (!act || !act.chapters[ci]) return;
    const pick = (a, c) => { this.cur = a + ':' + c; };
    if (e.key === 'Enter') { e.preventDefault(); pick(ai, ci + 1); this.addChapter(ai, ci + 1); }
    else if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); if (ci > 0) { pick(ai, ci - 1); this.moveChapter({ a: ai, c: ci }, ai, ci - 1); } }
    else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); if (ci < act.chapters.length - 1) { pick(ai, ci + 1); this.moveChapter({ a: ai, c: ci }, ai, ci + 2); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (ci > 0) { pick(ai, ci - 1); this.render(); } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (ci < act.chapters.length - 1) { pick(ai, ci + 1); this.render(); } }
    else if (e.key === 'Tab' && !e.shiftKey && ci > 0) {
      e.preventDefault(); pick(ai, ci - 1);
      this.mutate((m) => { const [x] = m.acts[ai].chapters.splice(ci, 1); const prev = m.acts[ai].chapters[ci - 1]; prev.body.push('- ' + x.text.replace(/^\[\[|\]\]$/g, '')); x.body.forEach((l) => prev.body.push('  ' + l.trim().replace(/^[-*]\s*/, '- '))); });
    }
  }
  renameChapter(tl, tt, ai, ci, ch, shown) {
    const inp = tl.createEl('input', { cls: 'wr-ol-titleinput', attr: { dir: 'auto', type: 'text' } });
    inp.value = shown; tt.hide(); inp.focus(); inp.select();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      const v = inp.value.trim().replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
      if (!ok || !v || v === shown) { this.draw(); return; }
      if (ch.file) {
        const pp = ch.file.parent && ch.file.parent.path && ch.file.parent.path !== '/' ? ch.file.parent.path + '/' : '';
        if (this.host.files.get(pp + v + '.md')) { this.host.ui.notice('A file named "' + v + '" already exists.'); this.draw(); return; }
        await this.host.files.move(ch.file, pp + v + '.md');
        this.draw();
        return;
      }
      await this.mutate((m) => { const c = m.acts[ai] && m.acts[ai].chapters[ci]; if (!c) return; c.raw = '## [[' + v + ']]'; c.text = '[[' + v + ']]'; c.link = { target: v, alias: '' }; });
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('click', (e) => e.stopPropagation());
    inp.addEventListener('blur', () => finish(true));
  }
  moveChapter(d, toAct, toIdx) {
    this.mutate((m) => {
      const [x] = m.acts[d.a].chapters.splice(d.c, 1);
      let idx = toIdx; if (d.a === toAct && d.c < idx) idx--;
      m.acts[toAct].chapters.splice(idx, 0, x);
    });
  }
  addAct() {
    this.host.ui.askName('New act', '', (v) => this.mutate((m) => { m.acts.push({ raw: '# ' + v, title: v, notes: [], chapters: [] }); }));
  }
  addChapter(ai, at) {
    this.host.ui.askName(this.t('New chapter (planned, no file yet)'), '', (v) => this.mutate((m) => { const l = m.acts[ai].chapters; l.splice(at == null ? l.length : at, 0, makeChapter('## ' + v, v)); }));
  }
  addDetail(ai, ci) {
    this.host.ui.askName('New detail', '', (v) => this.mutate((m) => { m.acts[ai].chapters[ci].body.push('- ' + v); }));
  }
  linkFile(ai, ci) {
    const taken = new Set();
    for (const a of this.model.acts) for (const c of a.chapters) if (c.link) taken.add(c.link.target.split('/').pop());
    this.host.ui.pickChapterFile((this.folder && this.host.outline.chaptersFolder(this.folder)) || this.file.parent, taken, (f) => this.mutate((m) => {
      const c = m.acts[ai].chapters[ci]; c.raw = '## [[' + f.basename + ']]'; c.text = '[[' + f.basename + ']]'; c.link = { target: f.basename, alias: '' };
    }));
  }
  // Position in the outline, counted across acts; shown in the row, never part of a file name.
  chapterNumber(ai, ci) {
    let n = ci + 1;
    for (let k = 0; k < ai; k++) n += this.model.acts[k].chapters.length;
    return n;
  }
  editPlannedDesc(ai, ci, ch) {
    this.host.ui.askName('Description', plannedDesc(ch), (v) => this.mutate((m) => {
      const c = m.acts[ai].chapters[ci];
      c.body = c.body.filter((x) => !/^\s*>/.test(x));
      if (v.trim()) c.body.unshift('> ' + v.trim());
    }), true);
  }
  async createFile(ai, ci) {
    const ch = this.model.acts[ai].chapters[ci];
    const base = safeName(ch.link ? ch.link.target.split('/').pop() : ch.text) || 'Chapter';
    const cf = this.folder ? await this.host.outline.newChapterFolder(this.folder) : null;
    const home = cf && cf !== this.folder ? cf : this.file.parent;
    const dir = home.path && home.path !== '/' ? home.path + '/' : '';
    let path = dir + base + '.md', k = 1;
    while (this.host.files.get(path)) path = dir + base + ' ' + (++k) + '.md';
    const f = await this.host.files.create(path, '');
    const name = f.basename, pd = plannedDesc(ch);
    if (pd) await this.host.files.processFrontMatter(f, (fm) => { fm.description = pd; });
    await this.mutate((m) => { const c = m.acts[ai].chapters[ci]; c.raw = '## [[' + name + ']]'; c.text = '[[' + name + ']]'; c.link = { target: name, alias: '' }; c.body = c.body.filter((x) => !/^\s*>/.test(x)); });
    this.open(f, false);
  }
  open(f, newTab) { return this.host.workspace.openInEditor(f, newTab); }
  editDesc(el, f) {
    const cur = String(this.fmOf(f).description || '');
    el.empty(); el.removeClass('is-empty');
    const ta = el.createEl('textarea', { cls: 'wr-cb-edit', attr: { dir: 'auto' } });
    ta.value = cur; ta.focus();
    let done = false;
    const finish = async (ok) => {
      if (done) return; done = true;
      if (ok && ta.value.trim() !== cur) await this.host.files.processFrontMatter(f, (fm) => { const v = ta.value.trim(); if (v) fm.description = v; else delete fm.description; });
      window.setTimeout(() => this.draw(), 150);
    };
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
    ta.addEventListener('blur', () => finish(true));
    ta.addEventListener('click', (e) => e.stopPropagation());
    ta.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  chapterMenu(e, ai, ci, ch) {
    const m = new Menu(this.host);
    if (ch.file) {
      m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.open(ch.file, false)));
      m.addItem((i) => i.setTitle('Open in new tab').setIcon('file-plus').onClick(() => this.open(ch.file, true)));
      m.addSeparator();
      for (const [k, l] of [['', 'No flag'], ['draft', 'Flag: Draft'], ['revise', 'Flag: Revise'], ['done', 'Flag: Done']]) m.addItem((i) => i.setTitle(l).setIcon('flag').onClick(async () => { await this.host.files.processFrontMatter(ch.file, (fm) => { if (k) fm.flag = k; else delete fm.flag; }); window.setTimeout(() => this.draw(), 150); }));
    } else {
      m.addItem((i) => i.setTitle('Link existing file').setIcon('link').onClick(() => this.linkFile(ai, ci)));
      m.addItem((i) => i.setTitle('Create file').setIcon('file-plus').onClick(() => this.createFile(ai, ci)));
    }
    m.addSeparator();
    m.addItem((i) => i.setTitle('Add detail').setIcon('list-plus').onClick(() => this.addDetail(ai, ci)));
    if (!ch.file) m.addItem((i) => i.setTitle('Rename').setIcon('pencil').onClick(() => this.host.ui.askName(this.t('Rename chapter'), ch.text, (v) => this.mutate((mm) => { const c = mm.acts[ai].chapters[ci]; c.raw = '## ' + v; c.text = v; c.link = null; }))));
    m.addItem((i) => i.setTitle('Move up').setIcon('arrow-up').onClick(() => { if (ci > 0) this.moveChapter({ a: ai, c: ci }, ai, ci - 1); else if (ai > 0) this.moveChapter({ a: ai, c: ci }, ai - 1, this.model.acts[ai - 1].chapters.length); }));
    m.addItem((i) => i.setTitle('Move down').setIcon('arrow-down').onClick(() => { const n = this.model.acts[ai].chapters.length; if (ci < n - 1) this.moveChapter({ a: ai, c: ci }, ai, ci + 2); else if (ai < this.model.acts.length - 1) this.moveChapter({ a: ai, c: ci }, ai + 1, 0); }));
    m.addItem((i) => i.setTitle('Remove from outline').setIcon('trash').onClick(() => this.mutate((mm) => { mm.acts[ai].chapters.splice(ci, 1); })));
    if (ch.file) m.addItem((i) => i.setTitle(this.t('Delete chapter file…')).setIcon('trash-2').onClick(() => this.host.nt.askDelete([ch.file], {
      extra: { label: 'Delete note and remove from outline' },
      after: (_deleted, alsoHeading) => { if (alsoHeading) this.mutate((mm) => { const a = mm.acts[ai]; if (a && a.chapters[ci]) a.chapters.splice(ci, 1); }); },
    })));
    m.showAtMouseEvent(e);
  }
  actMenu(e, ai) {
    const m = new Menu(this.host);
    m.addItem((i) => i.setTitle(this.t('Add chapter')).setIcon('plus').onClick(() => this.addChapter(ai)));
    m.addItem((i) => i.setTitle('Rename act').setIcon('pencil').onClick(() => this.host.ui.askName('Rename act', this.model.acts[ai].title, (v) => this.mutate((mm) => { mm.acts[ai].title = v; mm.acts[ai].raw = '# ' + v; }))));
    m.addItem((i) => i.setTitle('Move up').setIcon('arrow-up').onClick(() => { if (ai > 0) this.mutate((mm) => { const [x] = mm.acts.splice(ai, 1); mm.acts.splice(ai - 1, 0, x); }); }));
    m.addItem((i) => i.setTitle('Move down').setIcon('arrow-down').onClick(() => { if (ai < this.model.acts.length - 1) this.mutate((mm) => { const [x] = mm.acts.splice(ai, 1); mm.acts.splice(ai + 1, 0, x); }); }));
    m.addSeparator();
    m.addItem((i) => i.setTitle('Remove act and its chapter lines').setIcon('trash').onClick(() => this.mutate((mm) => { mm.acts.splice(ai, 1); })));
    m.showAtMouseEvent(e);
  }
}

module.exports = { OutlineUI };
