'use strict';
// The Manuscript screen: a note with type: manuscript that lists chapter files in order (- [[Chapter]]). It shows those
// files as one continuous page you can write in. Comments live in the chapter files as ==selected text==%%💬 comment%%
// (plain highlight and comment markup). The Obsidian tab (ManuscriptView in src/plugin.js) only keeps the tab's state and
// the vault's events. Moved out of src/plugin.js (phase 6): it asks a Host (see ../host.js) instead of the plugin class.
const { applyDir } = require('./direction');
const { chapterFile } = require('../logic/trash');
const { shownName } = require('../logic/fountain');
const { dirMode } = require('../logic/direction');
const { fmtN } = require('../logic/format');
const { joinChapter, msCmt, parseManuscript, serializeManuscript, splitChapter } = require('../logic/manuscript');
const { makeChapter, parseOutline, serializeOutline } = require('../logic/outline');
const { writeIfUnchanged } = require('../logic/write');
const { CITE_STYLES } = require('../logic/cite');
const { commentMarks, findPassage, placeOf } = require('../editor/comment-marks');
const { parseNotepad } = require('../logic/notepad');
const { leftOutText, loadPictures } = require('./export-pictures');
const { exBlocksHtml, exBook, exFnCtx, exFootnotes, exIsRtl, exNotesHtml, exStrip } = require('../logic/export');
const { Menu } = require('./menu');
const { askTakeOther, deleteManuscriptDialog, manuscriptSourceDialog, msAddDialog, msCommentDialog } = require('./dialogs-misc');
const { newFileDialog } = require('./dialogs-project');
const { citeSuggestBox } = require('./cite-suggest');
const { citeStyleDialog, libraryDialog, sourcesDialog } = require('./dialogs-cite');

const isNote = (f) => !!f && !f.children && f.extension === 'md';

// The chapters a manuscript note lists, in its order, for the Export window.
async function msCollect(host, msFile) {
  const m = parseManuscript(await host.files.read(msFile)), out = [];
  for (const name of m.items) {
    const f = chapterFile(host.files, name, msFile.path);
    if (!isNote(f)) continue;
    const fm = host.files.frontmatter(f) || {};
    out.push({ file: f, name: shownName(f), words: host.project.countWords(exStrip(await host.files.cachedRead(f))), flag: String(fm.flag || '').toLowerCase() });
  }
  return out;
}

class ManuscriptUI {
  // tab: what the tab that holds this screen does: { retitle(), saveLayout() }, and if it counts words as they are typed,
  // opened(file, text) (the writer is in this chapter now) and edited(file, getText).
  constructor(host, el, tab) {
    this.host = host; this.contentEl = el; this.tab = tab;
    this.filePath = null; this.file = null; this.model = null; this.last = ''; this.chs = []; this.cmList = []; this.showOutline = true; this.showComments = false;
    this.parts = [];
  }
  // What the chapters on the page hold open: their editors, or the lists of sources of the plain text boxes.
  closeParts() { for (const x of this.parts) x.close(); this.parts = []; }
  start() {
    this.contentEl.ownerDocument.addEventListener('mousedown', this._hide = (e) => { if (this.tip && !this.tip.contains(e.target)) this.hideTip(); });
    // The boxes are as tall as their text, so another width needs another height.
    const Watch = this.contentEl.ownerDocument.defaultView && this.contentEl.ownerDocument.defaultView.ResizeObserver;
    if (Watch) {
      let width = 0;
      this._size = new Watch(() => { const w = this.contentEl.clientWidth; if (w && w !== width) { width = w; this.fitAll(); } });
      this._size.observe(this.contentEl);
    }
  }
  // A note changed on disk: look at it in a moment.
  onModified(f) {
    if (f && f.name === '_notepad.md') { this.refreshMarks(); return; }
    (this._seen = this._seen || new Set()).add(f);
    window.clearTimeout(this._t);
    this._t = window.setTimeout(async () => { const all = [...this._seen]; this._seen.clear(); for (const x of all) await this.external(x); }, 400);
  }
  // A note was made or deleted: a chapter may be missing now, or back.
  onFiles() {
    window.clearTimeout(this._f);
    this._f = window.setTimeout(() => { if (this.file && !this.typing()) void this.refresh(); }, 400);
  }
  typing() { const a = this.contentEl.ownerDocument.activeElement; return !!a && this.contentEl.contains(a) && (/INPUT|TEXTAREA/.test(a.tagName) || !!a.isContentEditable); }
  onRenamed(f) { if (this.file && f === this.file) { this.filePath = f.path; this.tab.retitle(); } else this.onFiles(); }   // a chapter deleted or put back is a move
  close() { this.closeParts(); window.clearTimeout(this._t); window.clearTimeout(this._f); this.contentEl.ownerDocument.removeEventListener('mousedown', this._hide); this.hideTip(); if (this._size) this._size.disconnect(); for (const ch of this.chs) { window.clearTimeout(ch.timer); void this.saveChapter(ch); } }
  async external(f) {
    if (!this.file) return;
    const typing = this.typing();
    { const of = this.outlineFile(); if (of && f === of) { if (!typing) this.load(); return; } }
    if (f === this.file) { const t = await this.host.files.read(f); if (t !== this.last && !typing) this.load(); return; }
    const ch = this.chs.find((x) => x.file === f); if (ch) await this.look(ch);
  }
  // What is on the disk for a chapter: shown when nothing here waits to be saved, else the writer is asked.
  look(ch) {
    return this.inTurn(ch, async () => {
      let t; try { t = await this.host.files.read(ch.file); } catch { return; }
      if (t === ch.last && !ch.problem) return;
      const body = splitChapter(t).body;
      if (body === ch.body || !this.dirty(ch)) this.take(ch, t);
      else if (body === splitChapter(ch.last).body) { ch.last = t; if (ch.problem === 'changed') this.setProblem(ch, null); }
      else this.setProblem(ch, 'changed');
    });
  }
  take(ch, t) {
    ch.last = t; const body = splitChapter(t).body;
    if (body !== ch.body || (ch.ta && ch.ta.value !== body)) {
      ch.body = body;
      if (ch.ta && ch.ta.sync) ch.ta.sync(body);
      else if (ch.ta) {
        const at = Math.min(ch.ta.selectionStart || 0, body.length), here = this.contentEl.ownerDocument.activeElement === ch.ta;
        ch.ta.value = body; if (here) ch.ta.setSelectionRange(at, at);
        this.fit(ch.ta);
      }
      this.refreshCounts();
    }
    this.setProblem(ch, null);
  }
  // The tab is in front again: take in what changed meanwhile, keeping the page as it is when only text did.
  async refresh() {
    if (!this.model || this.host.files.get(this.filePath || '') !== this.file) return this.load();
    const same = async () => {
      if (await this.host.files.read(this.file) !== this.last) return false;
      const ol = this.outlineFile(), names = ol ? this.outlineNames(ol, await this.host.files.read(ol)) : this.model.items;
      return names.length === this.chs.length && names.every((n, i) => { const f = chapterFile(this.host.files, n, this.file.path); return n === this.chs[i].name && (isNote(f) ? f : null) === this.chs[i].file; });
    };
    if (!(await same())) return this.load();
    for (const ch of this.chs) if (ch.file) await this.look(ch);
    await this.refreshMarks(); this.fitAll();
  }
  fitAll() { for (const ch of this.chs) if (ch.ta) this.fit(ch.ta); }
  async load() {
    const f = this.host.files.get(this.filePath || '');
    if (!f || f.children) { this.contentEl.empty(); this.contentEl.createDiv({ cls: 'wr-og-empty', text: 'This manuscript note no longer exists.' }); return; }
    const turn = this._turn = (this._turn || 0) + 1;
    for (const ch of this.chs) await this.saveChapter(ch);
    const last = await this.host.files.read(f);
    if (turn !== this._turn) return;
    this.file = f; this.last = last; this.model = parseManuscript(last);
    const olf = this.outlineFile();
    if (olf) this.model.items = this.outlineNames(olf, await this.host.files.read(olf));
    const chs = [];
    for (const name of this.model.items.slice()) {
      const cf = chapterFile(this.host.files, name, f.path);
      if (!isNote(cf)) { chs.push({ name, file: null, body: '', last: '' }); continue; }
      const t = await this.host.files.read(cf);
      chs.push({ name, file: cf, body: splitChapter(t).body, last: t });
    }
    if (turn !== this._turn) return;
    // Text not saved yet (typed a moment ago, or waiting for the writer to choose) comes along.
    for (const old of this.chs) {
      window.clearTimeout(old.timer);
      if (!this.dirty(old)) continue;
      const lost = chs.findIndex((x) => !x.file && x.name === old.name), ch = chs.find((x) => x.file === old.file);
      if (!ch && lost >= 0) { old.problem = 'gone'; chs[lost] = old; }   // deleted under unsaved text: the text stays, with a way to save it
      if (ch) { Object.assign(ch, { body: old.body, last: old.last, problem: old.problem, message: old.message, q: old.q }); this.later(ch); }
    }
    this.chs = chs;
    this.tab.retitle();
    await this.moveOldComments();
    await this.loadMarks();
    this.render();
  }
  // The comments and tasks kept in the Notepad, to highlight in the chapters.
  async loadMarks() { try { this.cmList = parseNotepad(await this.host.notepad.read()).comments; } catch { this.cmList = []; } }
  async refreshMarks(force) {
    await this.loadMarks();
    for (const ch of this.chs) if (ch.ta) this.paintCites(ch.ta);
    const a = this.contentEl.ownerDocument.activeElement;
    if (this.cmPanel && (force || !(a && this.cmPanel.contains(a)))) this.fillPanel();
    else if (!this.cmPanel) this.drawBadge();
  }
  // The button that opens the Comments panel, with how many are open; there once the chapters have any.
  drawBadge() {
    const all = this.comments(), n = String(all.filter((x) => x.c.kind !== 'done').length);
    if (this.cmBadge) { this.cmBadge.setText(n); return; }
    if (!all.length || !this.lay) return;
    const b = this.lay.createEl('button', { cls: 'wr-ms-badge', attr: { 'aria-label': 'Show comments and tasks' } });
    this.host.ui.icon(b.createSpan(), 'message-square'); this.cmBadge = b.createSpan({ cls: 'wr-ms-badge-n', text: n });
    b.addEventListener('click', () => { this.showComments = true; this.render(); });
  }
  commit(redraw) {
    const run = () => this._commit(redraw);
    const p = (this._wq || Promise.resolve()).then(run, run);
    this._wq = p.catch(() => {});
    return p;
  }
  async _commit(redraw) {
    const prev = this.last, out = serializeManuscript(this.model); if (out === prev) return;
    if (!(await writeIfUnchanged(this.host.files, this.file, prev, out))) { this.host.ui.notice('This note changed elsewhere, so your last edit was not saved. Reloaded from disk.'); await this.load(); return; }
    this.last = out;
    if (this.outlineFile()) await this.pushOrderToOutline();
    if (redraw) await this.load();
  }
  // The chapters for the Export window: the ones the screen shows, in the order it shows them (a manuscript that
  // follows the outline has no chapter links of its own, so reading the note alone would find none).
  async collect() {
    const out = [];
    for (const ch of this.chs) {
      if (!ch.file) continue;
      const fm = this.host.files.frontmatter(ch.file) || {};
      out.push({ file: ch.file, name: shownName(ch.file), words: this.host.project.countWords(exStrip(await this.host.files.cachedRead(ch.file))), flag: String(fm.flag || '').toLowerCase() });
    }
    return out;
  }
  // The project's outline (the source of truth for chapter order), or null.
  // A manuscript marked `chapters: picked` has its own list; any other follows the project's outline when there is one.
  picksOwn() { return !!(this.model && this.model.pre.some((l) => /^chapters:\s*picked\s*$/.test(l))); }
  outlineFile() { if (this.picksOwn()) return null; const folder = this.host.project.folderOf(this.file) || this.file.parent; return this.host.outline.find(folder)[0] || null; }
  // Chapter names the outline lists, in outline order.
  outlineNames(ol, text) {
    const names = [];
    for (const a of parseOutline(text).acts) for (const ch of a.chapters) {
      if (!ch.link) continue;
      const f = chapterFile(this.host.files, ch.link.target, ol.path);
      if (!isNote(f)) continue;
      const n = this.linkFor(f); if (!names.includes(n)) names.push(n);
    }
    return names;
  }
  // Put the manuscript's order into the outline: chapters already in the outline keep their slots and
  // take the manuscript's order; chapters the outline does not have yet are added at the end.
  async pushOrderToOutline() {
    const ol = this.outlineFile(); if (!ol) return;
    const members = this.model.items.slice();
    await this.host.files.process(ol, (t) => {
      const m = parseOutline(t), slots = [], seen = new Set();
      for (const a of m.acts) a.chapters.forEach((ch, ci) => {
        if (!ch.link) return;
        const f = chapterFile(this.host.files, ch.link.target, ol.path);
        const n = f && !f.children ? this.linkFor(f) : ch.link.target;
        if (!members.includes(n) || seen.has(n)) return;
        seen.add(n); slots.push({ a, ci, n, ch });
      });
      const byName = new Map(slots.map((x) => [x.n, x.ch]));
      const seq = members.filter((n) => byName.has(n)).map((n) => byName.get(n));
      slots.forEach((x, k) => { x.a.chapters[x.ci] = seq[k]; });
      const missing = members.filter((n) => !seen.has(n));
      if (missing.length) {
        let last = m.acts[m.acts.length - 1];
        if (!last) { last = { raw: null, title: '', notes: [], chapters: [], implicit: true }; m.acts.push(last); }
        for (const n of missing) last.chapters.push(makeChapter('## [[' + n + ']]', '[[' + n + ']]'));
      }
      return serializeOutline(m);
    });
    await this.host.outline.syncOrder(ol);
  }
  linkFor(f) { const d = this.host.files.resolveLink(f.basename, ''); return d === f ? f.basename : f.path.replace(/\.md$/, ''); }
  candidates() {
    const folder = this.host.project.folderOf(this.file) || this.file.parent, out = [], have = new Set(this.chs.filter((c) => c.file).map((c) => c.file.path));
    const skip = new Set(['wiki', 'outline', 'cards', 'manuscript', 'order', 'project']);
    const walk = (fo) => { for (const c of fo.children) { if (c.children) { if (!c.name.startsWith('.') && c.name !== '_trash') walk(c); } else if (c.extension === 'md' && c !== this.file && !c.name.startsWith('_') && !have.has(c.path)) { const fm = this.host.files.frontmatter(c); if (!(fm && skip.has(fm.type))) out.push(c); } } };
    walk(folder); return out;
  }
  addExisting() { msAddDialog(this.host, this.candidates(), async (fs) => { for (const f of fs) this.model.items.push(this.linkFor(f)); await this.commit(true); }); }
  async addNew() {
    const proj = this.host.project.folderOf(this.file), folder = proj ? await this.host.outline.newChapterFolder(proj) : this.file.parent;
    newFileDialog(this.host, folder, async (o) => { const f = await this.host.shelf.createKindFile(folder, o); if (f) { this.model.items.push(this.linkFor(f)); await this.commit(true); } }, 'text', true);
  }
  btn(parent, icon, text, title, cb) {
    const b = parent.createEl('button', { cls: 'wr-og-btn', attr: { 'aria-label': title || text } });
    this.host.ui.icon(b.createSpan({ cls: 'wr-og-bi' }), icon);
    if (text) b.createSpan({ text });
    b.addEventListener('click', cb); return b;
  }
  // Everything typed goes to its file; false when some of it could not.
  async flush() { for (const ch of this.chs) await this.saveChapter(ch); return !this.unsaved().length; }
  unsaved() { return this.chs.filter((ch) => this.dirty(ch)); }
  // The text selected in the chapter box last used, with its file; null when there is none.
  selection() {
    const ta = this.lastTa, ch = ta && this.chs.find((x) => x.ta === ta); if (!ch) return null;
    return { file: ch.file, text: ta.value.slice(ta.selectionStart, ta.selectionEnd), at: placeOf(ta.value, ta.selectionStart, ta.selectionEnd) };
  }
  // Puts text where the caret last was. False when no chapter box has been used.
  insert(text) {
    const ta = this.lastTa, ch = ta && this.chs.find((x) => x.ta === ta); if (!ch) return false;
    if (ta.insert) { ta.insert(text); return true; }
    const a = ta.selectionStart, end = a + text.length;
    ta.value = ta.value.slice(0, a) + text + ta.value.slice(ta.selectionEnd);
    ta.focus(); ta.setSelectionRange(end, end);
    this.typed(ch);
    return true;
  }
  typed(ch) {
    ch.body = ch.ta.value; if (!ch.ta.repaint) this.fit(ch.ta); this.later(ch); this.refreshCounts();
    if (this.tab.edited) this.tab.edited(ch.file, () => ch.body);
  }
  later(ch) { window.clearTimeout(ch.timer); ch.timer = window.setTimeout(() => this.saveChapter(ch), 600); }
  // A box as tall as its text. While it is measured the page is shorter, which must not move the writer's place in it.
  fit(ta) {
    this.paintCites(ta);
    if (ta.repaint) return;   // an editor has its own size
    const page = ta.closest('.wr-ms-wrap'), top = page ? page.scrollTop : 0;
    ta.style.removeProperty('height'); ta.style.height = ta.scrollHeight + 'px';
    if (page && page.scrollTop !== top) page.scrollTop = top;
  }
  // Citations in a chapter box: a layer behind the see-through text box draws the text with [@key] tags coloured.
  paintCites(ta) {
    if (ta.repaint) { ta.repaint(); return; }
    const back = ta._back;
    if (!back) return;
    const v = ta.value, cites = this.host.settings.get().cite.on ? this.host.cite.ranges(v) : [];
    const ch = this.chs.find((x) => x.ta === ta), marks = ch && ch.file ? commentMarks(v, this.cmList, ch.file.path) : [];
    const ranges = cites.concat(marks.map((m) => ({ from: m.from, to: m.to, cls: m.cls, attrs: {} })));
    ta.toggleClass('wr-ms-ta-painted', ranges.length > 0);
    back.empty();
    if (!ranges.length) return;
    const cuts = Array.from(new Set([0, v.length].concat(...ranges.map((r) => [r.from, r.to])))).sort((x, y) => x - y);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], on = ranges.filter((r) => r.from <= a && r.to >= b);
      if (!on.length) { back.appendText(v.slice(a, b)); continue; }
      const sp = back.createSpan({ cls: on.map((r) => r.cls).join(' '), text: v.slice(a, b) });
      for (const r of on) for (const k of Object.keys(r.attrs)) sp.setAttribute(k, r.attrs[k]);
    }
    back.appendText('\n');
  }
  // Scrolls to the passage of a comment (as saved in the Notepad) in the chapter file at path, and selects it. False when it is not here.
  revealPassage(path, c) {
    const ch = this.chs.find((x) => x.file && x.file.path === path && x.ta); if (!ch) return false;
    const m = findPassage(ch.ta.value, c);
    if (ch.ta.reveal) { if (!m) this.goTo(this.chs.indexOf(ch)); ch.ta.reveal(m); return !!m; }
    ch.ta.focus({ preventScroll: true });
    if (m) ch.ta.setSelectionRange(m.from, m.to);
    const h = ch.ta.offsetHeight || 0, frac = m && ch.ta.value.length ? m.from / ch.ta.value.length : 0;
    const box = ch.ta.closest('.wr-ms-ch') || ch.ta;
    if (box.scrollIntoView) box.scrollIntoView({ block: 'start' });
    let sc = ch.ta.parentElement; while (sc && sc !== this.contentEl && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(this.contentEl.ownerDocument.defaultView.getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (m && sc && sc.scrollBy) sc.scrollBy(0, Math.max(0, h * frac - 80));
    return !!m;
  }
  // The comments and tasks the Notepad keeps about the text of these chapters, in book order.
  comments() {
    const out = [];
    this.chs.forEach((ch, i) => { if (ch.file) for (const c of this.cmList) if (c.path === ch.file.path) out.push({ ch, i, c }); });
    return out;
  }
  // Changes one Notepad entry (found by what it says, not by its place) and brings both sides up to date.
  async changeEntry(c, fn) {
    await this.host.notepad.update((m) => { const k = m.comments.findIndex((x) => x.path === c.path && x.passage === c.passage && x.kind === c.kind && x.text === c.text && x.at === c.at); if (k >= 0) fn(m, k); });
    this.host.notepad.renderAll(); await this.refreshMarks(true);
  }
  // Comments an older version wrote into the chapter text (==words==%%comment%%) move to the Notepad, so there is one place.
  async moveOldComments() {
    const found = [];
    for (const ch of this.chs) {
      if (!ch.file) continue;
      const made = []; let cut = 0;
      const body = ch.body.replace(msCmt(), (all, sel, text, at) => { made.push({ from: at - cut, to: at - cut + sel.length, text: String(text).trim() }); cut += all.length - sel.length; return sel; });
      for (const x of made) found.push({ path: ch.file.path, date: this.host.today(), kind: 'comment', passage: body.slice(x.from, x.to).replace(/\s+/g, ' ').trim(), at: placeOf(body, x.from, x.to), text: x.text });
      if (made.length) { ch.body = body; await this.saveChapter(ch); }
    }
    if (found.length) { await this.host.notepad.update((m) => { for (const c of found.reverse()) m.comments.unshift(c); }); this.host.notepad.renderAll(); }
  }

  refreshCounts() {
    let total = 0;
    this.chs.forEach((ch, i) => { const w = ch.file ? this.host.project.countWords(ch.body) : 0; total += w; if (ch.wEl) ch.wEl.setText(fmtN(w) + ' words'); if (ch.oEl) ch.oEl.setText(fmtN(w)); });
    if (this.foot) this.foot.setText(fmtN(total) + ' words');
  }
  render() {
    const c = this.contentEl, m = this.model; if (!m) return;
    this.hideTip();
    const st = (c.querySelector('.wr-ms-wrap') || {}).scrollTop || 0, at = st ? this.topChapter() : null;
    this.closeParts();
    this.lay = null; this.cmBadge = null;
    c.empty(); applyDir(this.host, c, (this.host.project.folderOf(this.file) || {}).path || '');
    const bar = c.createDiv({ cls: 'wr-og-bar wr-cs-bar' });
    this.btn(bar, 'chevron-left', this.host.backLabel(((this.host.project.folderOf(this.file) || {}).path || '')), 'Back to the project', () => this.host.goProject(c, ((this.host.project.folderOf(this.file) || {}).path || '')));
    const pfold = this.host.project.folderOf(this.file) || this.file.parent, all = this.host.pf.findManuscripts(pfold);
    if (all.length > 1) {
      const sw = bar.createEl('select', { cls: 'dropdown wr-ms-sw' });
      for (const f of all) { const o = sw.createEl('option', { text: f.basename, value: f.path }); if (f === this.file) o.selected = true; }
      sw.addEventListener('change', async () => { if (!(await this.flush())) { sw.value = this.file.path; this.host.ui.notice('A chapter here is not saved yet. Choose what to do with it first.'); return; } this.filePath = sw.value; await this.load(); this.tab.saveLayout(); });
      bar.createDiv({ cls: 'wr-cs-sp' });
    } else bar.createDiv({ cls: 'wr-cs-title', text: this.file.basename });
    this.btn(bar, 'book-plus', 'New manuscript', 'Create another manuscript in this project', () => newFileDialog(this.host, pfold, async (o) => {
      // In a project with an outline, ask: follow the outline (the usual way) or pick just some chapters.
      const hasOutline = this.host.outline.find(pfold).length > 0;
      const pick = hasOutline ? await new Promise((res) => manuscriptSourceDialog(this.host, res)) : true;
      if (hasOutline && pick) o = { ...o, fm: [...(o.fm || []), 'chapters: picked'] };
      const f = await this.host.shelf.createKindFile(pfold, o); if (!f) return;
      const v = await this.host.shelf.openManuscript(f);
      if (!pick) return;
      if (v && v.candidates().length) v.addExisting();
    }, 'manuscript', true));
    this.btn(bar, 'trash-2', '', 'Delete this manuscript (the chapters stay)', () => deleteManuscriptDialog(this.host, this.file.basename, async () => { await this.host.files.trash(this.file); }));
    this.btn(bar, 'list', '', 'Show or hide the outline', () => { this.showOutline = !this.showOutline; this.render(); });
    this.btn(bar, 'file-plus', '', 'Add existing file', () => this.addExisting());
    this.btn(bar, 'plus', 'New file', 'Create a new file in this manuscript', () => this.addNew());
    // Citations: one menu, shown once Zotero has been connected or in a project with citations (other writers never see it).
    const pfm0 = this.host.files.frontmatter(this.host.cite.projectFile(this.file) || this.file) || {};
    if (this.host.cite.loaded() || pfm0.kind === 'academic' || pfm0.kind === 'nonfiction') {
      const pfile = this.host.cite.projectFile(this.file), st = this.host.cite.styleFor(this.file);
      const sname = (CITE_STYLES.find((x) => x[0] === st) || [])[1] || st;
      this.btn(bar, 'quote', 'References', 'Citations: insert one, reference style (' + sname + '), reload the sources', (e) => {
        const mn = new Menu(this.host);
        mn.addItem((it) => it.setTitle('Sources…').setIcon('database').onClick(() => sourcesDialog(this.host, () => this.render())));
        if (!this.preview) mn.addItem((it) => it.setTitle('Insert citation…').setIcon('quote').onClick(() => this.host.cite.openFromActive()));
        mn.addItem((it) => it.setTitle('Reference style: ' + sname + '…').setIcon('library').onClick(() => citeStyleDialog(this.host, pfile, () => window.setTimeout(() => this.render(), 300))));
        mn.addItem((it) => it.setTitle('Show library…').setIcon('library-big').onClick(async () => {
          if (!this.host.cite.all().length) await this.host.cite.reload(true);
          if (!this.host.cite.all().length) { this.host.ui.notice('No sources yet. Choose your reference file in Settings, Citations, or connect Zotero.'); return; }
          libraryDialog(this.host, this.preview ? null : (src) => {
            const target = this.host.cite.target();
            if (!target) { this.host.ui.notice('Click in the text first, where the citation should go.'); return; }
            void this.host.cite.insert(target, [src], false, ['']);
          });
        }));
        mn.addItem((it) => it.setTitle('Reload the sources').setIcon('refresh-cw').onClick(async () => {
          await this.host.cite.reload();
          if (this.preview) this.render();
        }));
        if (e && typeof e.clientX === 'number') mn.showAtMouseEvent(e); else mn.showAtPosition({ x: 100, y: 100 });
      });
    }
    this.btn(bar, this.preview ? 'pencil' : 'eye', this.preview ? 'Edit' : 'Preview', this.preview ? 'Back to editing' : 'See the manuscript as it will export: citations formatted, reference list at the end', () => { this.preview = !this.preview; this.render(); });
    this.btn(bar, 'download', 'Export', 'Export this manuscript (Word, PDF, ePub, Markdown, text)', async () => {
      for (const ch of this.chs) { window.clearTimeout(ch.timer); await this.saveChapter(ch); }
      await this.host.shelf.openCompile(pfold, await this.collect());
    });
    this.btn(bar, 'file-text', '', 'Open the note as text', () => this.host.workspace.openRaw(this.file));
    if (this.preview) { void this.drawPreview(c); return; }
    this.cmPanel = null;
    if (!this.chs.length) {
      const es = c.createDiv({ cls: 'wr-ol-empty' });
      this.host.ui.icon(es.createDiv({ cls: 'wr-ol-empty-ic' }), 'book-open');
      es.createDiv({ cls: 'wr-ol-empty-t', text: 'Start your manuscript' });
      es.createDiv({ cls: 'wr-ol-empty-s', text: 'Gather chapters into one continuous page you can read and write in.' });
      const row = es.createDiv({ cls: 'wr-ms-btns' });
      this.btn(row, 'file-plus', 'Add existing file', '', () => this.addExisting());
      this.btn(row, 'plus', 'Create new file', '', () => this.addNew());
      return;
    }
    const lay = this.lay = c.createDiv({ cls: 'wr-ms-layout' });
    if (this.showOutline) {
      const side = lay.createDiv({ cls: 'wr-ms-outline' });
      const oh = side.createDiv({ cls: 'wr-ms-ch-h' });
      oh.createSpan({ text: 'OUTLINE' }); oh.createSpan({ cls: 'wr-ms-ol-w', text: String(this.chs.length) });
      const ox = oh.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Fold outline' } }); this.host.ui.icon(ox, 'panel-left-close');
      ox.addEventListener('click', () => { this.showOutline = false; this.render(); });
      this.chs.forEach((ch, i) => {
        const r = side.createDiv({ cls: 'wr-ms-ol-i' + (ch.file ? '' : ' is-missing') });
        r.draggable = true; this.host.ui.icon(r.createSpan({ cls: 'wr-ms-ol-g' }), 'grip-vertical');
        r.createSpan({ cls: 'wr-ms-ol-t', text: ch.file ? shownName(ch.file) : ch.name + ' (missing)' });
        r.addEventListener('dragstart', (e) => { this.drag = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.textContent); window.setTimeout(() => r.addClass('is-dragging'), 0); });
        r.addEventListener('dragend', () => { this.drag = null; r.removeClass('is-dragging'); this.contentEl.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after'])); });
        r.addEventListener('click', () => this.goTo(i, 'smooth'));
      });
      const clear = () => side.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => x.removeClasses(['is-drop-before', 'is-drop-after']));
      const slot = (y) => { const rows = Array.from(side.querySelectorAll('.wr-ms-ol-i')); let to = 0; rows.forEach((r) => { const b = r.getBoundingClientRect(); if (y > b.top + b.height / 2) to++; }); return { rows, to }; };
      side.addEventListener('dragover', (e) => {
        if (this.drag == null) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clear();
        const { rows, to } = slot(e.clientY); if (!rows.length) return;
        if (to < rows.length) rows[to].addClass('is-drop-before'); else rows[rows.length - 1].addClass('is-drop-after');
      });
      side.addEventListener('drop', async (e) => {
        if (this.drag == null) return; e.preventDefault(); clear();
        const from = this.drag; this.drag = null;
        let { to } = slot(e.clientY); const a = this.model.items;
        try { const [x] = a.splice(from, 1); if (from < to) to--; a.splice(to, 0, x); await this.commit(true); } catch (err) { console.error(err); this.host.ui.notice('Could not reorder: ' + err.message); }
      });
    }
    else {
      const ob = lay.createEl('button', { cls: 'wr-ms-obadge', attr: { 'aria-label': 'Show outline' } });
      this.host.ui.icon(ob.createSpan(), 'list'); ob.createSpan({ text: 'Outline' }); this.host.ui.icon(ob.createSpan(), 'chevron-right');
      ob.addEventListener('click', () => { this.showOutline = true; this.render(); });
    }
    const wrap = lay.createDiv({ cls: 'wr-ms-wrap' });
    this.chs.forEach((ch, i) => this.drawChapter(wrap, ch, i));
    if (this.showComments) {
      this.cmPanel = lay.createDiv({ cls: 'wr-ms-comments' }); this.fillPanel();
    } else this.drawBadge();
    this.foot = c.createDiv({ cls: 'wr-cs-foot' });
    this.refreshCounts();
    if (at && this.parts.some((x) => x.repaint)) this.keepAt(at.i, at.top); else wrap.scrollTop = st;
    for (const ch of this.chs) if (ch.ta) this.fit(ch.ta);
  }
  drawChapter(wrap, ch, i) {
    const box = wrap.createDiv({ cls: 'wr-ms-ch', attr: { 'data-i': String(i) } });
    const h = box.createDiv({ cls: 'wr-ms-chh' });
    h.createDiv({ cls: 'wr-ms-cht', text: ch.file ? shownName(ch.file) : ch.name });
    ch.wEl = h.createSpan({ cls: 'wr-ms-ol-w' });
    // Small buttons on the chapter: open it as a note, move it up or down, take it out of the manuscript.
    const sq = (icon, title, fn, off) => {
      const b = h.createEl('button', { cls: 'wr-cs-sq' + (off ? ' is-off' : ''), attr: { 'aria-label': title } }); this.host.ui.icon(b, icon);
      if (!off) b.addEventListener('click', fn);
      else b.setAttribute('disabled', 'true');
      return b;
    };
    if (ch.file) sq('file-text', 'Open note', () => this.host.workspace.openFile(ch.file));
    sq('arrow-up', 'Move up', async () => { const a = this.model.items; [a[i - 1], a[i]] = [a[i], a[i - 1]]; await this.commit(true); }, i === 0);
    sq('arrow-down', 'Move down', async () => { const a = this.model.items; [a[i + 1], a[i]] = [a[i], a[i + 1]]; await this.commit(true); }, i >= this.chs.length - 1);
    sq('trash', 'Remove from manuscript', async () => { if (this.outlineFile()) { this.host.ui.notice('This manuscript follows the outline. Remove the chapter from the outline instead.'); return; } this.model.items.splice(i, 1); await this.commit(true); });
    if (!ch.file) { box.createDiv({ cls: 'wr-cs-hint', text: 'This link has no file.' }); return; }
    ch.warn = box.createDiv({ cls: 'wr-ms-warn', attr: { role: 'alert' } }); this.drawProblem(ch);
    const tw = box.createDiv({ cls: 'wr-ms-tawrap' });
    if (this.host.editor && this.host.editor.chapterBox) {
      ch.ta = this.host.editor.chapterBox(tw, {
        file: () => ch.file, text: ch.body, onInput: () => this.typed(ch), onBlur: () => { void this.saveChapter(ch); },
        onFocus: () => { this.lastTa = ch.ta; if (this.tab.opened) this.tab.opened(ch.file, ch.body); },
      });
      this.parts.push(ch.ta);
      return;
    }
    const back = tw.createDiv({ cls: 'wr-ms-back', attr: { dir: 'auto', 'aria-hidden': 'true' } });
    const ta = tw.createEl('textarea', { cls: 'wr-ms-ta', attr: { dir: 'auto', placeholder: 'Start writing…', spellcheck: 'true' } });
    ta.value = ch.body; ch.ta = ta; ta._back = back;
    this.paintCites(ta);
    // The text box sits on top of the coloured layer, so find the citation under the mouse by position.
    ta.addEventListener('mousemove', (e) => {
      if (!ta.hasClass('wr-ms-ta-painted')) return;
      const hit = Array.from(back.querySelectorAll('.wr-cite-key')).find((sp) => Array.from(sp.getClientRects()).some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
      this.host.cite.hoverAt(hit || null);
    });
    ta.addEventListener('mouseleave', () => this.host.cite.hoverAt(null));
    ta.addEventListener('focus', () => { this.lastTa = ta; if (this.tab.opened) this.tab.opened(ch.file, ch.body); });
    ta.addEventListener('input', () => this.typed(ch));
    // The sources listed at @, as in a note. Its keys are listened to first.
    this.parts.push(citeSuggestBox(this.host, ta, () => this.typed(ch)));
    ta.addEventListener('blur', () => { window.clearTimeout(ch.timer); this.saveChapter(ch); });
    ta.addEventListener('mouseup', (e) => this.maybeTip(ch, ta, e));
    ta.addEventListener('keyup', (e) => { if (e.shiftKey) this.maybeTip(ch, ta, null); });
  }
  // Preview: the whole manuscript as it will export (citations formatted, reference list at the end), read-only.
  // A click on a chapter goes back to editing it.
  async drawPreview(c) {
    const wrap = c.createDiv({ cls: 'wr-ms-wrap wr-ms-preview' });
    const page = wrap.createDiv({ cls: 'wr-ms-pv-page' });
    page.createDiv({ cls: 'wr-cs-hint', text: 'Preparing the preview…' });
    const chs = this.chs.filter((ch) => ch.file);
    for (const ch of chs) { window.clearTimeout(ch.timer); await this.saveChapter(ch); }
    const style = this.host.cite.styleFor(this.file);
    let cb = null;
    const notes = [], bodies = chs.map((ch) => exFootnotes(ch.body, notes));
    try { cb = this.host.settings.get().cite.on !== false ? await this.host.cb.citeBook(bodies, style, { notes }) : null; } catch (e) { console.error('Writer’s Den preview', e); }
    const pf = this.host.cite.projectFile(this.file), pfm = (pf && this.host.files.frontmatter(pf)) || {}, mode = dirMode(pfm);
    const book = exBook(chs.map((ch, i) => ({ name: shownName(ch.file), text: cb ? cb.texts[i] : bodies[i] })), { title: this.file.basename, titlePage: false, lang: pfm.language, dir: mode === 'auto' ? '' : mode });
    book.notes = notes;
    const fc = exFnCtx(book);
    const refs = this.host.cb.citeRefsChapter(cb, style, book);
    if (refs) book.chapters.push(refs);
    const left = leftOutText(await loadPictures(this.host, book, chs.map((ch) => ch.file.path), 'pdf'));
    if (!this.preview || !page.isConnected) return;
    page.empty();
    page.setAttribute('dir', book.rtl ? 'rtl' : 'ltr');
    const note = [this.host.cb.citeBookNote(cb), left].filter(Boolean).join(' ');
    if (note) page.createDiv({ cls: 'wr-ms-pv-note', text: note });
    book.chapters.forEach((bc, i) => {
      const sec = page.createDiv({ cls: 'wr-ms-pv-ch' + (bc.refs ? ' is-refs' : '') });
      sec.createEl('h1', { text: bc.title, attr: { dir: exIsRtl(bc.title, book.dir) ? 'rtl' : 'ltr' } });
      this.host.ui.html(sec, exBlocksHtml(bc.blocks, fc) + exNotesHtml(fc));
      if (bc.refs || i >= chs.length) return;
      sec.setAttribute('aria-label', 'Click to edit this chapter');
      sec.addEventListener('click', () => {
        this.preview = false; this.render();
        const idx = this.chs.indexOf(chs[i]);
        this.goTo(idx);
      });
    });
    if (!book.chapters.length) page.createDiv({ cls: 'wr-cs-hint', text: 'This manuscript has no chapters yet.' });
  }
  dirty(ch) { return !!ch.file && ch.body !== splitChapter(ch.last).body; }
  // One thing at a time per chapter: a save and a look at the disk never cross.
  inTurn(ch, work) { const done = (ch.q || Promise.resolve()).then(work); ch.q = done.catch(() => {}); return done; }
  // Writes a chapter, but never over text the writer has not seen: when the file's text is no longer what was read or
  // saved here, the chapter says so and waits. True when nothing is left unsaved.
  saveChapter(ch, over) {
    window.clearTimeout(ch.timer);
    if (!ch.file) return Promise.resolve(true);
    return this.inTurn(ch, async () => {
      if (!over && !this.dirty(ch)) return true;
      if (!over && ch.problem === 'changed') return false;
      if (this.host.files.get(ch.file.path) !== ch.file) { this.setProblem(ch, 'gone'); return false; }
      let clash = false, out = '';
      try {
        await this.host.files.process(ch.file, (t) => {
          const disk = splitChapter(t);
          clash = !over && t !== ch.last && disk.body !== splitChapter(ch.last).body && disk.body !== ch.body;
          if (clash) return t;
          out = joinChapter(disk, ch.body); return out;
        });
      } catch (e) { this.setProblem(ch, 'error', e.message); return false; }
      if (clash) { this.setProblem(ch, 'changed'); return false; }
      ch.last = out; this.setProblem(ch, null);
      return !this.dirty(ch);
    });
  }
  setProblem(ch, problem, message) {
    if ((ch.problem || null) === problem && (ch.message || '') === (message || '')) return;
    ch.problem = problem; ch.message = message || ''; this.drawProblem(ch);
  }
  // The line over a chapter that could not be saved, with the ways out.
  drawProblem(ch) {
    const w = ch.warn; if (!w) return;
    w.empty(); w.toggle(!!ch.problem);
    if (!ch.problem) return;
    w.createSpan({ text: { changed: 'This chapter was changed somewhere else, and what you typed here is not saved.', gone: 'This chapter was deleted or moved, and what you typed here is not saved.', error: 'This chapter could not be saved: ' }[ch.problem] + ch.message });
    const button = (text, fn) => w.createEl('button', { text }).addEventListener('click', fn);
    if (ch.problem === 'changed') {
      button('Keep my text', () => this.saveChapter(ch, true));
      button('Use the other version', () => askTakeOther(this.host, ch.file.basename, () => this.inTurn(ch, async () => this.take(ch, await this.host.files.read(ch.file)))));
    } else if (ch.problem === 'gone') button('Save it again', () => this.saveAgain(ch));
    else button('Try again', () => this.saveChapter(ch));
  }
  async saveAgain(ch) {
    try {
      const out = joinChapter(splitChapter(ch.last), ch.body), there = this.host.files.get(ch.file.path);
      if (there) { ch.file = there; ch.last = await this.host.files.read(there); this.setProblem(ch, 'changed'); return; }
      ch.file = await this.host.files.create(ch.file.path, out); ch.last = out; this.setProblem(ch, null);
    } catch (e) { this.setProblem(ch, 'gone', ' ' + e.message); }
  }
  chapterEl(i) { return this.contentEl.querySelector('.wr-ms-ch[data-i="' + i + '"]'); }
  // To the start of a chapter. The editors above it get their real sizes only when they come near, so it looks again after.
  goTo(i, behavior) {
    const el = this.chapterEl(i); if (!el) return;
    if (this.parts.some((x) => x.repaint)) this.keepAt(i, 0); else el.scrollIntoView(behavior ? { block: 'start', behavior } : { block: 'start' });
  }
  // The chapter at the top of the page and how far it is scrolled, which outlasts drawing the page again.
  topChapter() {
    const wrap = this.contentEl.querySelector('.wr-ms-wrap'), top = wrap && wrap.getBoundingClientRect().top;
    const el = wrap && Array.from(wrap.querySelectorAll('.wr-ms-ch')).find((x) => x.getBoundingClientRect().bottom > top);
    return el ? { i: Number(el.getAttribute('data-i')), top: el.getBoundingClientRect().top - top } : null;
  }
  keepAt(i, top, times = 4) {
    const el = this.chapterEl(i), wrap = el && el.closest('.wr-ms-wrap'), win = this.contentEl.ownerDocument.defaultView;
    if (!wrap) return;
    wrap.scrollTop += el.getBoundingClientRect().top - wrap.getBoundingClientRect().top - top;
    if (times > 1) win.requestAnimationFrame(() => this.keepAt(i, top, times - 1));
  }
  hideTip() { if (this.tip) { this.tip.remove(); this.tip = null; } }
  maybeTip(ch, ta, e) {
    window.setTimeout(() => {
      const a = ta.selectionStart, b = ta.selectionEnd;
      if (a === b) { this.hideTip(); return; }
      this.hideTip();
      const tip = ta.ownerDocument.body.createDiv({ cls: 'wr-ms-tip' }); this.tip = tip;
      const r = ta.getBoundingClientRect();
      tip.style.left = Math.max(8, (e ? e.clientX : r.left + 40) - 90) + 'px';
      tip.style.top = Math.max(8, (e ? e.clientY : r.top + 40) - 52) + 'px';
      tip.addEventListener('mousedown', (ev) => ev.preventDefault());
      const mk = (icon, text, fn) => { const bt = tip.createEl('button', { cls: 'wr-ms-tipb' }); this.host.ui.icon(bt.createSpan(), icon); bt.createSpan({ text }); bt.addEventListener('click', fn); };
      mk('sticky-note', 'Notepad', () => { const sel = ta.value.slice(a, b); this.hideTip(); this.host.notepad.send(sel); });
      const add = (kind) => {
        const sel = ta.value.slice(a, b), at = placeOf(ta.value, a, b); this.hideTip();
        msCommentDialog(this.host, sel, (v) => {
          const text = v.trim(); if (!text) return;
          this.host.notepad.update((m) => { m.comments.unshift({ path: ch.file.path, date: this.host.today(), kind, passage: sel.replace(/\s+/g, ' ').trim(), at, text }); })
            .then(() => { this.host.notepad.renderAll(); return this.refreshMarks(); });
        }, kind);
      };
      mk('message-square', 'Comment', () => add('comment'));
      mk('check-square', 'Task', () => add('task'));
    }, 0);
  }
  fillPanel() {
    const pn = this.cmPanel, cmts = this.comments();
    pn.empty();
    const h = pn.createDiv({ cls: 'wr-ms-ch-h' });
    h.createSpan({ text: 'COMMENTS' }); h.createSpan({ cls: 'wr-ms-ol-w', text: String(cmts.filter((x) => x.c.kind !== 'done').length) });
    const x = h.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': 'Fold comments' } }); this.host.ui.icon(x, 'panel-right-close');
    x.addEventListener('click', () => { this.showComments = false; this.render(); });
    if (!cmts.length) pn.createDiv({ cls: 'wr-cs-hint', text: 'Select text in a chapter and choose Comment or Task. They are the same as in the Notepad.' });
    for (const cm of cmts) this.drawComment(pn, cm);
  }
  drawComment(pn, cm) {
    const c = cm.c, done = c.kind === 'done';
    const card = pn.createDiv({ cls: 'wr-ms-cm' + (done ? ' is-done' : '') });
    card.createDiv({ cls: 'wr-ms-cm-ch', text: (c.kind === 'comment' ? '\u{1F4AC} ' : '\u2611 ') + shownName(cm.ch.file) + (c.date ? ' \u00b7 ' + c.date : '') });
    const q = card.createDiv({ cls: 'wr-ms-cm-q', text: c.passage.length > 90 ? c.passage.slice(0, 90) + '…' : c.passage });
    q.addEventListener('click', () => this.revealPassage(c.path, c));
    const ta = card.createEl('textarea', { cls: 'wr-ms-cm-t', attr: { dir: 'auto' } }); ta.value = c.text; window.setTimeout(() => this.fit(ta), 0);
    ta.addEventListener('input', () => this.fit(ta));
    ta.addEventListener('blur', () => { const v = ta.value.trim(); if (v && v !== c.text) this.changeEntry(c, (m, k) => { m.comments[k].text = v; }); });
    const bar = card.createDiv({ cls: 'wr-ms-cm-bar' });
    if (c.kind !== 'comment') {
      const dn = bar.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': done ? 'Mark open again' : 'Mark done' } }); this.host.ui.icon(dn, done ? 'square' : 'check-square');
      dn.addEventListener('click', () => this.changeEntry(c, (m, k) => { m.comments[k].kind = done ? 'task' : 'done'; }));
    }
    const del = bar.createEl('button', { cls: 'wr-cs-sq', attr: { 'aria-label': c.kind === 'comment' ? 'Resolve: remove the comment and its highlight' : 'Delete' } }); this.host.ui.icon(del, 'trash-2');
    del.addEventListener('click', () => this.changeEntry(c, (m, k) => { m.comments.splice(k, 1); }));
  }
}

module.exports = { ManuscriptUI, msCollect };
