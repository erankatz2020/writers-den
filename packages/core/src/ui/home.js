'use strict';
// The Writing Projects screen and a project's Home (the open-book "desk"): your books with the last lines of what you wrote
// most recently, the writing log across projects, and, inside a project, its contents, the chapter you are on, the views
// to open and the other files. The Obsidian tab (HomeView in src/plugin.js) only keeps the tab's state and the vault's
// events; opening a file in this tab and a few other things go through the Host's `home` group. Moved out of
// src/plugin.js (phase 6): it asks a Host (see ../host.js) instead of the plugin class and Obsidian.
const { applyDir, projectDirection, setProjectDirection } = require('./direction');
const { chapterFile } = require('../logic/trash');
const { shownName } = require('../logic/fountain');
const { chNumber } = require('../logic/chapters');
const { parseLog } = require('../logic/log');
const { parseOutline } = require('../logic/outline');
const { parseManuscript } = require('../logic/manuscript');
const { parseCards } = require('../logic/cards');
const { TYPE_ICONS } = require('../logic/shelf');
const { DESK_RAIL } = require('../logic/desk');
const { scriptLength, stripFrontmatter, fmtPages, fmtLength } = require('../logic/script-compile');
const { Menu } = require('./menu');
const { canMakeNote, makeNotes } = require('./make-notes');
const { scriptKindOf } = require('../logic/project');
const { importScriptDialog } = require('./script-import');
const { newFileDialog, chapterMoveDialog } = require('./dialogs-project');

class HomeUI {
  // tab: what the tab that holds this screen does: { retitle(), openHere(file, isChapter), pickUp(file, isChapter) } (the title,
  // and opening a file in this very tab, are the tab's business, not the screen's).
  constructor(host, el, tab) {
    this.host = host; this.contentEl = el; this.tab = tab; this.projectPath = null; this.deskSel = null; this._t = null;
  }
  // The vault changed (or this tab came forward): draw again in a moment, if the screen is still on show.
  later() { window.clearTimeout(this._t); this._t = window.setTimeout(() => { if (this.contentEl.isConnected) this.draw(); }, 800); }
  close() { window.clearTimeout(this._t); this.endRender('_hpComp'); this.endRender('_spComp'); }
  // Rendered chapter ends are kept alive until the next drawing (the Host's render session).
  endRender(key) { if (this[key]) { this[key].dispose(); this[key] = null; } }
  // ---- data ----
  files(path) {
    return this.inBook(path).filter((f) => f.extension === 'md' || f.extension === 'canvas');
  }
  inBook(path) {
    return this.host.files.all().filter((f) => !f.children && f.path.startsWith(path + '/') && !f.path.slice(path.length + 1).split('/').some((s) => s.startsWith('_') || s.startsWith('.')));
  }
  fmType(f) { const fm = this.host.files.frontmatter(f); return fm && fm.type ? String(fm.type) : ''; }
  isChapter(f) { return f.extension === 'md' && ['', 'chapter', 'scene'].includes(this.fmType(f)); }
  // A project's chapters: the notes in its chapters folder, or (older projects) every chapter-like note in it.
  chapterFiles(path) {
    const cf = this.host.outline.chaptersFolder(this.host.files.get(path));
    return this.files(cf ? cf.path : path).filter((f) => this.isChapter(f));
  }
  iconOf(f) { return f.extension === 'canvas' ? 'layout-dashboard' : (TYPE_ICONS[this.fmType(f)] || 'file-text'); }
  newest(list) { return list.slice().sort((a, b) => b.stat.mtime - a.stat.mtime); }
  when(ms) { return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  mins(m) { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  // Open a file in this tab (like navigating), with the Den on for chapters.
  openFile(f) { return this.tab.openHere(f, this.isChapter(f)); }
  projectTo(path) {
    this.projectPath = path;
    this.deskSel = null;
    this.bookTab = 'contents';
    this.tab.retitle();
    this.draw();
  }
  btn(parent, icon, label, tip, fn) {
    const b = parent.createEl('button', { cls: 'wr-hm-btn', attr: { 'aria-label': tip || label } });
    if (icon) this.host.ui.icon(b.createSpan({ cls: 'wr-hm-btn-icon' }), icon);
    if (label) b.createSpan({ text: label });
    b.addEventListener('click', fn);
    return b;
  }
  // ---- drawing ----
  syncTitle() { this.tab.retitle(); }
  isFile(f) { return !!f && !f.children; }
  async draw() {
    const c = this.contentEl;
    c.empty();
    if (this.projectPath && !this.isFile(this.host.files.get(this.host.files.normalizePath(this.projectPath + '/_project.md')))) this.projectPath = null;
    applyDir(this.host, c, this.projectPath);
    this.syncTitle();
    if (this.projectPath) await this.drawProject(c); else await this.drawProjects(c);
  }
  async drawProjects(c) {
    const host = this.host;
    const top = c.createDiv({ cls: 'wr-hm-top wr-bs-top' });
    top.createEl('h2', { text: 'Writing Projects' });
    top.createDiv({ cls: 'wr-bs-spacer' });
    const projects = host.allProjects().map((pr) => {
      const fs = this.files(pr.path), chs = this.chapterFiles(pr.path);
      return Object.assign({ fs, chs, latest: this.newest(chs)[0] || null }, pr, { last: fs.length ? Math.max(...fs.map((f) => f.stat.mtime)) : 0 });
    }).sort((x, y) => y.last - x.last);
    if (!projects.length) {
      this.btn(top, 'plus', 'New project', 'New project', () => host.ui.askNewProject());
      c.createDiv({ cls: 'wr-hm-empty', text: 'No projects yet. Click New project to create one.' });
      return;
    }
    const best = projects.filter((pr) => pr.latest).map((pr) => ({ f: pr.latest, project: pr.name })).sort((x, y) => y.f.stat.mtime - x.f.stat.mtime)[0];
    const desk = c.createDiv({ cls: 'wr-dk wr-hp' });
    // left: the paper with the last lines of whatever you wrote most recently
    const left = desk.createDiv({ cls: 'wr-dk-mid wr-hp-left' });
    const paper = left.createDiv({ cls: 'wr-dk-paper' });
    if (best) {
      paper.createDiv({ cls: 'wr-hm-eyebrow', text: 'Continue writing · ' + best.project }).setAttribute('dir', 'auto');
      paper.createEl('h1', { cls: 'wr-dk-title', text: shownName(best.f) }).setAttribute('dir', 'auto');
      let raw = '';
      try { raw = await host.files.cachedRead(best.f); } catch { /* unreadable */ }
      const paras = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).slice(-3);
      this.endRender('_hpComp');
      this._hpComp = host.render.session();
      const lines = paper.createDiv({ cls: 'wr-dk-lines markdown-rendered' });
      if (!paras.length) lines.createDiv({ cls: 'wr-dk-empty', text: 'Empty so far. Pick up here to begin.' });
      for (let i2 = 0; i2 < paras.length; i2++) {
        const fade = paras.length - 1 - i2;
        const el = lines.createDiv({ cls: 'wr-dk-p' + (fade === 2 ? ' is-far' : fade === 1 ? ' is-near' : '') });
        el.setAttribute('dir', 'auto');
        const t = paras[i2];
        try { await this._hpComp.markdown(t.length > 900 ? t.slice(-900).replace(/^\S*\s/, '') : t, el, best.f.path); } catch { el.setText(t); }
        if (fade === 0) (el.lastElementChild || el).createSpan({ cls: 'wr-dk-caret' });
      }
      const act = left.createDiv({ cls: 'wr-hp-actions' });
      act.createEl('button', { cls: 'mod-cta', text: 'Pick up here' }).addEventListener('click', () => this.pickUp(best.f));
      act.createSpan({ cls: 'wr-hm-sub', text: 'edited ' + this.when(best.f.stat.mtime) });
    } else {
      paper.createDiv({ cls: 'wr-dk-empty', text: 'Open a project and start a chapter. Your last lines will show up here.' });
    }
    // right: your books, plain rows
    const side = desk.createDiv({ cls: 'wr-dk-margin wr-hp-side' });
    const hd = side.createDiv({ cls: 'wr-hp-head' });
    hd.createEl('h3', { text: 'Your books' });
    hd.createSpan({ cls: 'wr-hm-sub', text: projects.length + (projects.length === 1 ? ' project' : ' projects') });
    const list = side.createDiv({ cls: 'wr-hp-list' });
    const paintList = () => {
      list.empty();
      const q = (this.shelfQ || '').trim().toLowerCase();
      const vis = projects.filter((pr) => !q || pr.name.toLowerCase().includes(q));
      for (const pr of vis) {
        const r = list.createDiv({ cls: 'wr-hp-row', attr: { role: 'button', tabindex: '0' } });
        r.createSpan({ cls: 'wr-hp-name', text: pr.name }).setAttribute('dir', 'auto');
        const n = pr.chs.length, w = (this.scriptKind(pr.path) || { unit: 'chapter' }).unit;
        r.createSpan({ cls: 'wr-hm-sub wr-hp-meta', text: n + ' ' + w + (n === 1 ? '' : 's') + (pr.last ? ' · ' + this.when(pr.last) : '') });
        r.addEventListener('click', () => this.projectTo(pr.path));
        r.addEventListener('contextmenu', (e) => { e.preventDefault(); const m = new Menu(host); m.addItem((i) => i.setTitle('Delete project…').setIcon('trash-2').onClick(() => host.home.askDeleteProject(pr.path))); m.showAtMouseEvent(e); });
        r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.projectTo(pr.path); } });
      }
      if (!vis.length) list.createDiv({ cls: 'wr-hm-sub wr-bs-none', text: 'No project matches that.' });
    };
    // header controls: search and New
    const lab = top.createEl('label', { cls: 'wr-bs-search' });
    host.ui.icon(lab.createSpan({ cls: 'wr-bs-search-icon' }), 'search');
    const qi = lab.createEl('input', { attr: { type: 'search', placeholder: 'Find a project', 'aria-label': 'Find a project' } });
    qi.value = this.shelfQ || '';
    qi.addEventListener('input', () => { this.shelfQ = qi.value; paintList(); });
    this.btn(top, 'plus', 'New project', 'New project', () => host.ui.askNewProject());
    paintList();
    await this.drawTotals(c);
  }
  // Writing log across all projects: totals, streaks and a calendar of the last 16 weeks.
  async drawTotals(c) {
    const host = this.host;
    let srcs = [];
    try { srcs = (await host.logSources()).filter((x) => x.key !== 'general'); } catch (e) { console.error(e); }
    const byDay = new Map();
    for (const x of srcs) for (const [d, r] of x.rows) { const e = byDay.get(d) || { added: 0, mins: 0, projects: [] }; e.added += r.added || 0; e.mins += r.mins || 0; if ((r.added || 0) > 0 || (r.mins || 0) > 0) e.projects.push({ name: x.name, added: r.added || 0 }); byDay.set(d, e); }
    const wrote = (d) => { const e = byDay.get(d); return !!e && (e.added > 0 || e.mins > 0); };
    const ymd = (d) => d.toLocaleDateString('en-CA');
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const day = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return ymd(d); };
    let cur = 0, k = wrote(day(0)) ? 0 : -1;
    while (wrote(day(k))) { cur++; k--; }
    const dates = [...byDay.keys()].filter(wrote).sort();
    let best = 0, run = 0, prev = null;
    for (const d of dates) { run = prev && (Date.parse(d) - Date.parse(prev)) / 86400000 === 1 ? run + 1 : 1; if (run > best) best = run; prev = d; }
    let words = 0, mins = 0, max = 0;
    for (const e of byDay.values()) { words += e.added; mins += e.mins; if (e.added > max) max = e.added; }
    const sec = c.createDiv({ cls: 'wr-hm-totals' });
    sec.createDiv({ cls: 'wr-hm-eyebrow', text: 'Writing log · all projects' });
    const stats = sec.createDiv({ cls: 'wr-hm-stats wr-hm-stats-wide' });
    const dn = (n) => n + (n === 1 ? ' day' : ' days');
    for (const [big, small] of [[String(dates.length), 'days written'], [words.toLocaleString(), 'words written'], [this.mins(mins), 'writing time'], [dn(cur), 'current streak'], [dn(best), 'longest streak']]) {
      const st = stats.createDiv({ cls: 'wr-hm-stat' }); st.createDiv({ cls: 'wr-hm-stat-big', text: big }); st.createDiv({ cls: 'wr-hm-sub', text: small });
    }
    const weeks = 16, start = -(today.getDay() + (weeks - 1) * 7);
    const heat = sec.createDiv({ cls: 'wr-hm-heat' });
    for (let i = 0; i < weeks * 7; i++) {
      const n = start + i, d = day(n), e = byDay.get(d);
      const lvl = !e ? 0 : e.added > 0 ? Math.min(4, Math.max(1, Math.ceil(e.added / (max || 1) * 4))) : (e.mins > 0 ? 1 : 0);
      const cell = heat.createDiv({ cls: 'wr-hm-cell lv' + lvl + (n > 0 ? ' is-future' : '') + (n === 0 ? ' is-today' : '') });
      const dmy = d.split('-').reverse().join('-');
      cell.setAttribute('aria-label', dmy + (e && (e.added > 0 || e.mins > 0) ? ': ' + e.added.toLocaleString() + ' words, ' + this.mins(e.mins) + ' · ' + e.projects.sort((a, b) => b.added - a.added).map((q) => q.name + ' (' + q.added.toLocaleString() + ')').join(', ') : ''));
    }
  }
  // Chapters of a project in reading order: by their `chapter` property, then the Shelf's order (_order.md, folders first, names).
  async orderedChapters(folder) {
    const host = this.host, out = [];
    const walk = async (fo) => {
      const kids = (fo.children || []).filter((x) => !x.name.startsWith('_') && !x.name.startsWith('.'));
      const of = host.files.get(fo.path + '/_order.md');
      let names = [];
      if (this.isFile(of)) { try { names = (await host.files.read(of)).split('\n').map((l) => /^( *)- (.+)$/.exec(l)).filter(Boolean).map((m) => m[2].trim()); } catch { /* no order */ } }
      const idx = new Map(names.map((n, i) => [n, i]));
      const pos = (x) => (idx.has(x.name) ? idx.get(x.name) : 1e9);
      kids.sort((a, b) => pos(a) - pos(b) || (a.children ? 0 : 1) - (b.children ? 0 : 1) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      for (const k of kids) { if (k.children) await walk(k); else if (this.isFile(k) && k.extension === 'md' && this.isChapter(k)) out.push(k); }
    };
    await walk(host.outline.chapterHome(folder));
    // The outline is the book's order: its chapters first, in its order. Chapters it does not list follow, marked.
    this.offOutline = new Set();
    const ol = host.outline.find(folder)[0];
    const listed = [];
    if (ol) {
      try {
        for (const a of parseOutline(await host.files.read(ol)).acts) for (const ch of a.chapters) {
          if (!ch.link) continue;
          const f = chapterFile(host.files, ch.link.target, ol.path);
          if (this.isFile(f) && f.extension === 'md' && this.isChapter(f) && !listed.includes(f)) listed.push(f);
        }
      } catch { /* an outline that cannot be read: use the folder */ }
    }
    // the `chapter` property wins: Burn Notice with chapter: 16 is chapter 16, wherever its file sits
    if (!listed.length) return host.project.byChapterNumber(out);
    const rest = host.project.byChapterNumber(out.filter((f) => !listed.includes(f)));
    for (const f of rest) this.offOutline.add(f.path);
    return listed.concat(rest);
  }
  // The number shown for a chapter: its `chapter` property, else its place in the list.
  chapterLabel(f, chapters) {
    const n = chNumber(this.host.files.frontmatter(f));
    return n != null ? n : chapters.indexOf(f) + 1;
  }
  // A screenplay project calls its parts scenes, and a new one is a script scene (Fountain), not a plain chapter note.
  // A script project (screenplay, stage play, comic script): its kind, { mode, unit, folder, first }, or null.
  scriptKind(path) { return scriptKindOf(this.host.files.frontmatter(this.host.files.get(this.host.files.normalizePath(path + '/_project.md')))); }
  isScreenplay(path) { return !!this.scriptKind(path); }
  // Create something in the project through the usual dialog, then open it. A chapter goes in the chapters folder.
  async createKind(k, folder, path) {
    const host = this.host;
    if (k === 'text' && this.isScreenplay(path)) k = 'script';
    if (k === 'wiki') { host.wiki.newEntry(path, '', (f) => f && host.home.openWiki(path, f.path)); return; }
    if (k === 'text' || k === 'script') folder = await host.outline.newChapterFolder(folder);
    newFileDialog(host, folder, async (o) => {
      const f = await host.shelf.createKindFile(folder, o);
      if (!f) return;
      if (k === 'wiki') await host.home.openWiki(path);
      else if (k === 'outline') await host.shelf.openOutline(f);
      else if (k === 'cards') await host.shelf.openCardstack(f);
      else if (k === 'manuscript') await host.shelf.openManuscript(f);
      else if (k === 'text' || k === 'script') await this.openFile(f);
      else await host.workspace.openFile(f);   // a canvas and the rest open in a new tab, like the Materials page
    }, k, true);
  }
  // The project's other things, sorted into what the Materials page shows: manuscripts, cards, canvases, and the rest.
  // documents: PDF, Word and RTF files.
  materials(path, chapterSet) {
    const g = { manuscript: [], cards: [], canvas: [], document: this.inBook(path).filter(canMakeNote), other: [] };
    for (const f of this.files(path)) {
      if (chapterSet.has(f.path) || f.path.startsWith(path + '/Wiki/')) continue;
      const t = this.fmType(f);
      if (f.extension === 'canvas') g.canvas.push(f);
      else if (t === 'manuscript') g.manuscript.push(f);
      else if (t === 'cards') g.cards.push(f);
      else if (['outline', 'order', 'wiki', 'project'].includes(t)) continue;
      else g.other.push(f);
    }
    for (const k of Object.keys(g)) g[k] = this.newest(g[k]);
    return g;
  }
  // The right page turned to Materials: every manuscript, card stack and canvas of the project, each with a way to make another.
  async drawMaterials(rp, g, folder, path) {
    const host = this.host;
    rp.createDiv({ cls: 'wr-np-eyebrow', text: 'MATERIALS' });
    rp.createEl('h2', { cls: 'wr-np-ctitle', text: 'Everything else in this project' });
    rp.createDiv({ cls: 'wr-hm-sub', text: 'Things you can have more than one of. Click one to open it.' });
    const hasOutline = host.outline.find(folder).length > 0;
    // newKind: what the "+ New" button does ({ text, run } for a button of another name).
    const group = async (label, files, newKind, icon, info, open) => {
      const box = rp.createDiv({ cls: 'wr-mt-group' });
      const h = box.createDiv({ cls: 'wr-mt-head' });
      h.createEl('h3', { text: label });
      h.createSpan({ cls: 'wr-mt-count', text: String(files.length) });
      if (newKind && newKind.run) h.createEl('button', { cls: 'wr-mt-add', text: newKind.text }).addEventListener('click', newKind.run);
      else if (newKind) h.createEl('button', { cls: 'wr-mt-add', text: '+ New' }).addEventListener('click', () => this.createKind(newKind, folder, path));
      if (!files.length) box.createDiv({ cls: 'wr-mt-none', text: 'None yet.' });
      for (const f of files) {
        const r = box.createEl('button', { cls: 'wr-mt-item', attr: { 'aria-label': shownName(f) } });
        host.ui.icon(r.createSpan({ cls: 'wr-mt-icon' }), icon(f));
        const nm = r.createSpan({ cls: 'wr-mt-name' }); nm.setText(shownName(f)); nm.setAttribute('dir', 'auto');
        const sub = r.createSpan({ cls: 'wr-mt-sub' });
        r.addEventListener('click', () => open(f));
        if (canMakeNote(f)) r.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const m = new Menu(host);
          m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => open(f)));
          m.addItem((i) => i.setTitle('Make an editable note').setIcon('pencil').onClick(async () => { const made = await makeNotes(host, [f]); if (made.length) await this.openFile(made[0]); }));
          m.showAtMouseEvent(e);
        });
        let text = '';
        try { text = await info(f, nm); } catch { /* unreadable: show only the date */ }
        sub.setText((text ? text + ' · ' : '') + 'edited ' + this.when(f.stat.mtime));
      }
    };
    await group('Manuscripts', g.manuscript, 'manuscript', () => 'book-open', async (f, nm) => {
      const m = parseManuscript(await host.files.cachedRead(f));
      const picks = m.pre.some((l) => /^chapters:\s*picked\s*$/.test(l));
      if (hasOutline && !picks) nm.createSpan({ cls: 'wr-mt-badge', text: 'follows the outline' });
      return hasOutline && !picks ? '' : m.items.length + (m.items.length === 1 ? ' chapter' : ' chapters');
    }, (f) => host.shelf.openManuscript(f));
    await group('Cards', g.cards, 'cards', () => 'layout-grid', async (f) => {
      const m = parseCards(await host.files.cachedRead(f));
      const cards = m.sections.reduce((n, s) => n + s.cards.length, 0);
      return m.sections.length + (m.sections.length === 1 ? ' section · ' : ' sections · ') + cards + (cards === 1 ? ' card' : ' cards');
    }, (f) => host.shelf.openCardstack(f));
    await group('Canvases', g.canvas, 'grid', () => 'layout-dashboard', async (f) => {
      const n = (JSON.parse(await host.files.cachedRead(f)).nodes || []).length;
      return n ? n + (n === 1 ? ' item' : ' items') : 'empty';
    }, (f) => host.workspace.openFile(f));
    await group('Documents', g.document, { text: '+ Add', run: () => this.addDocuments(path) }, () => 'file-text', async (f) => ({ pdf: 'PDF', docx: 'Word', rtf: 'RTF' })[String(f.extension).toLowerCase()], (f) => this.openDocument(f));
    if (g.other.length) await group('Other files', g.other, null, (f) => this.iconOf(f), async (f) => (this.fmType(f) || f.extension), (f) => host.workspace.openFile(f));
  }
  // Word and RTF files open in the computer's own app where the Host can do that; a PDF opens here.
  openDocument(f) {
    const w = this.host.workspace;
    return String(f.extension).toLowerCase() !== 'pdf' && w.canOpenExternal && w.canOpenExternal() ? w.openExternal(f.path) : w.openFile(f);
  }
  // PDF, Word and RTF files chosen on the computer, copied into the project's Documents folder.
  addDocuments(path) {
    const inp = this.contentEl.ownerDocument.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = '.pdf,.docx,.rtf';
    inp.addEventListener('change', () => this.keepDocuments(path, Array.from(inp.files || [])));
    inp.click();
  }
  async keepDocuments(path, files) {
    if (!files.length) return;
    const host = this.host, dir = path + '/Documents';
    if (!host.files.get(dir)) await host.files.createFolder(dir);
    await host.files.addDropped(files, dir);
    await this.draw();
  }
  // Today's words, minutes and the run of days in a row, from the writing log's rows (date to { words, added, mins }).
  progressFigures(rows) {
    const host = this.host, today = host.today();
    const day = (iso) => rows.get(iso);
    const active = (r) => !!r && (r.added > 0 || r.words > 0 || r.mins > 0);
    const back = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const t = day(today);
    let streak = 0, i = active(t) ? 0 : 1;
    while (active(day(back(today, i)))) { streak++; i++; }
    return { words: t ? Math.max(t.added, t.words, 0) : 0, mins: t ? t.mins : 0, streak, back: (n) => back(today, n), day };
  }
  // The right page turned to Progress: today, the streak and the last two weeks.
  drawProgress(rp, rows, words) {
    const host = this.host, p = this.progressFigures(rows);
    rp.createDiv({ cls: 'wr-np-eyebrow', text: 'PROGRESS' });
    rp.createEl('h2', { cls: 'wr-np-ctitle', text: 'Your writing log' });
    const stats = rp.createDiv({ cls: 'wr-pg-stats' });
    const stat = (big, small) => { const s = stats.createDiv({ cls: 'wr-pg-stat' }); s.createEl('b', { text: big }); s.createSpan({ text: small }); };
    stat(p.words.toLocaleString(), 'words today');
    stat(p.streak + (p.streak === 1 ? ' day' : ' days'), 'in a row');
    stat(this.mins(p.mins), 'at the desk today');
    rp.createDiv({ cls: 'wr-np-eyebrow', text: 'LAST 14 DAYS' });
    const vals = [];
    for (let i = 13; i >= 0; i--) { const r = p.day(p.back(i)); vals.push(r ? Math.max(r.added, r.words, 0) : 0); }
    const top = Math.max(1, ...vals);
    const chart = rp.createDiv({ cls: 'wr-pg-chart' });
    vals.forEach((v, i) => {
      const bar = chart.createDiv({ cls: 'wr-pg-bar' + (i === 13 ? ' is-today' : ''), attr: { 'aria-label': p.back(13 - i) + ': ' + v + ' words' } });
      bar.style.height = Math.max(v ? 4 : 0, Math.round((v / top) * 100)) + '%';
    });
    const ax = rp.createDiv({ cls: 'wr-pg-axis' });
    ax.createSpan({ text: this.when(new Date(p.back(13) + 'T12:00:00').getTime()) });
    ax.createSpan({ text: this.when(new Date(p.back(0) + 'T12:00:00').getTime()) });
    let days = 0, mins = 0;
    for (const r of rows.values()) { if (r.mins > 0 || r.added > 0) days++; mins += r.mins; }
    rp.createDiv({ cls: 'wr-hm-sub', text: words.toLocaleString() + ' words in the book so far' + (days ? ' · ' + days + (days === 1 ? ' day' : ' days') + ' written · ' + this.mins(mins) + ' at the desk' : '') });
    rp.createEl('button', { cls: 'wr-dk-link', text: 'Open the full writing log ›' }).addEventListener('click', () => host.openHistory());
  }
  // Text direction: found from the writing itself, or set for the whole project.
  dirMenu(e, path) {
    const cur = projectDirection(this.host, path), m = new Menu(this.host);
    const set = (mode) => setProjectDirection(this.host, path, mode);   // the open screens follow when _project.md changes (refreshDir)
    for (const [mode, title, icon] of [['auto', 'Automatic (each paragraph by its own letters)', 'languages'], ['ltr', 'Always left to right', 'pilcrow-right'], ['rtl', 'Always right to left', 'pilcrow-left']]) {
      m.addItem((i) => i.setTitle(title).setIcon(icon).setChecked(!!cur && cur.mode === mode).onClick(() => { set(mode).catch((x) => { console.error(x); this.host.ui.notice('The direction could not be saved: ' + (x && x.message ? x.message : x)); }); }));
    }
    m.showAtMouseEvent(e);
  }
  // Open a chapter and put the cursor at its very end, ready to carry on.
  async pickUp(f) { await this.tab.pickUp(f, this.isChapter(f)); }
  async drawProject(c) {
    const host = this.host;
    const path = this.projectPath, name = path.split('/').pop();
    const folder = host.files.get(path);
    const marker = host.files.get(host.files.normalizePath(path + '/_project.md'));
    host.home.setContext(marker);
    const top = c.createDiv({ cls: 'wr-hm-top' });
    this.btn(top, 'chevron-left', '', 'Back to Writing Projects', () => this.projectTo(null));
    const crumb = top.createEl('h2'); const cl = crumb.createSpan({ cls: 'wr-hm-crumb is-link', text: 'Writing Projects / ' }); cl.addEventListener('click', () => this.projectTo(null)); crumb.createSpan({ text: name }).setAttribute('dir', 'auto');
    top.createDiv({ cls: 'wr-bs-spacer' });
    this.btn(top, 'languages', '', 'Text direction of this project', (e) => this.dirMenu(e, path));
    this.btn(top, 'trash-2', '', 'Delete this project (moves the whole folder to the trash)', () => host.home.askDeleteProject(path));
    const desk = c.createDiv({ cls: 'wr-dk' });
    const chapters = await this.orderedChapters(folder);
    const latest = chapters.slice().sort((x, y) => y.stat.mtime - x.stat.mtime)[0];
    const sel = chapters.find((f) => f.path === this.deskSel) || latest || null;
    const show = (f) => { this.deskSel = f ? f.path : null; this.bookTab = 'contents'; this.draw(); };
    // left rail: views you open, plus New
    const rail = desk.createDiv({ cls: 'wr-dk-rail' });
    const rbtn = (icon, label, tip, fn) => {
      const b = rail.createEl('button', { cls: 'wr-dk-rbtn', attr: { 'aria-label': tip || label } });
      host.ui.icon(b.createSpan({ cls: 'wr-dk-ricon' }), icon);
      b.createSpan({ cls: 'wr-dk-rlabel', text: label });
      b.addEventListener('click', fn);
      return b;
    };
    const open = {
      outline: () => host.home.openOutline(),
      organizer: () => host.home.openOrganizer(),
      wiki: () => host.home.openWiki(path),
      timeline: () => host.timeline.open(path),
      corkboard: () => host.home.openCorkboard(),
      manuscript: () => { const ms = host.pf.findManuscripts(folder); if (ms.length) host.shelf.openManuscript(ms[0]); else this.createKind('manuscript', folder, path); },
    };
    for (const [key, icon, label, tip] of DESK_RAIL) rbtn(icon, label, tip, open[key]);
    rbtn('plus', 'New', 'Create something new', (ev) => {
      const m = new Menu(host);
      m.addItem((i) => i.setTitle(unit === 'page' ? 'Page' : unit === 'scene' ? 'Scene' : 'Chapter').setIcon(sk ? 'clapperboard' : 'file-text').onClick(() => this.createKind('text', folder, path)));
      m.addSeparator();
      for (const [k, label, icon] of [['cards', 'Cards', 'layout-grid'], ['wiki', 'Wiki entry', 'users']]) m.addItem((i) => i.setTitle(label).setIcon(icon).onClick(() => this.createKind(k, folder, path)));
      if (sk && sk.mode === 'screenplay') { m.addSeparator(); m.addItem((i) => i.setTitle('Import a script…').setIcon('file-input').onClick(async () => importScriptDialog(host, await host.outline.newChapterFolder(folder)))); }
      m.addSeparator();
      for (const [k, label] of [['grid', 'Blank canvas']]) m.addItem((i) => i.setTitle(label).setIcon('layout-dashboard').onClick(() => this.createKind(k, folder, path)));
      m.showAtMouseEvent(ev);
    }).addClass('is-new');
    // the open book: contents on the left page; the right page turns between the chapter preview, Materials and Progress
    const academic = (host.files.frontmatter(marker) || {}).kind === 'academic';
    const sk = academic ? null : this.scriptKind(path), unit = academic ? 'section' : sk ? sk.unit : 'chapter', UNIT = unit.toUpperCase();
    const chSet = new Set(chapters.map((f) => f.path));
    const mats = this.materials(path, chSet);
    const matCount = mats.manuscript.length + mats.cards.length + mats.canvas.length + mats.document.length + mats.other.length;
    let rows = new Map();
    try { await host.home.flushLog(); const lf = host.files.get(host.files.normalizePath(path + '/_writing-log.md')); if (this.isFile(lf)) rows = parseLog(await host.files.read(lf)); } catch (e) { console.error(e); }
    const tabName = ['contents', 'materials', 'progress'].includes(this.bookTab) ? this.bookTab : 'contents';
    const mid = desk.createDiv({ cls: 'wr-dk-mid' });
    const tabs = mid.createDiv({ cls: 'wr-bk-tabs', attr: { role: 'tablist' } });
    const tab = (key, icon, label, count) => {
      const b = tabs.createEl('button', { cls: 'wr-bk-tab' + (key === tabName ? ' is-on' : ''), attr: { role: 'tab', 'aria-selected': String(key === tabName) } });
      host.ui.icon(b.createSpan({ cls: 'wr-bk-ticon' }), icon);
      b.createSpan({ text: label });
      if (count) b.createSpan({ cls: 'wr-bk-count', text: String(count) });
      b.addEventListener('click', () => { if (this.bookTab !== key) { this.bookTab = key; this.draw(); } });
    };
    tab('contents', academic ? 'list-ordered' : 'list', academic ? 'Sections' : 'Contents');
    tab('materials', 'library', 'Materials', matCount);
    tab('progress', 'trending-up', 'Progress');
    const book = mid.createDiv({ cls: 'wr-np-book' });
    const lp = book.createDiv({ cls: 'wr-np-page wr-np-left' });
    const rp = book.createDiv({ cls: 'wr-np-page wr-np-right' });
    const wc = new Map(), pg = new Map(), texts = []; let words = 0;
    const screenplay = this.isScreenplay(path), smode = (this.scriptKind(path) || {}).mode;   // a script shows pages and minutes next to the words
    for (const f of chapters) {
      let n = 0;
      try { const t = await host.files.cachedRead(f); n = host.project.countWords(t); if (screenplay) { texts.push(stripFrontmatter(t)); { const L = scriptLength(t, smode); pg.set(f.path, smode === 'comic' ? fmtLength(L, 'comic') : fmtPages(L.pages)); } } } catch { /* skip */ }
      wc.set(f.path, n); words += n;
    }
    lp.createDiv({ cls: 'wr-np-eyebrow', text: academic ? 'SECTIONS' : 'CONTENTS' });
    lp.createEl('h1', { cls: 'wr-np-title', text: name }).setAttribute('dir', 'auto');
    if (!chapters.length) lp.createDiv({ cls: 'wr-hm-sub', text: 'No ' + unit + 's yet.' });
    chapters.forEach((f) => {
      const r = lp.createDiv({ cls: 'wr-np-ch' + (f === sel ? ' is-sel' : ''), attr: { role: 'button', tabindex: '0' } });
      r.createSpan({ cls: 'wr-np-num', text: String(this.chapterLabel(f, chapters)).padStart(2, '0') });
      r.createSpan({ cls: 'wr-np-chname', text: shownName(f) }).setAttribute('dir', 'auto');
      if (f === latest) host.ui.icon(r.createSpan({ cls: 'wr-np-here', attr: { 'aria-label': 'Last edited' } }), 'bookmark');
      if (this.offOutline && this.offOutline.has(f.path)) r.createSpan({ cls: 'wr-np-off', text: 'not in the outline' });
      r.createSpan({ cls: 'wr-np-dots' });
      r.createSpan({ cls: 'wr-np-words', text: screenplay ? (pg.get(f.path) || '') : (wc.get(f.path) || 0).toLocaleString() });
      r.addEventListener('click', () => show(f));
      r.addEventListener('dblclick', () => this.openFile(f));
      r.addEventListener('contextmenu', (e) => { e.preventDefault(); const m = new Menu(host); m.addItem((i) => i.setTitle('Open').setIcon('file-text').onClick(() => this.openFile(f))); m.addSeparator(); m.addItem((i) => i.setTitle('Delete…').setIcon('trash-2').onClick(() => host.nt.askDelete([f]))); m.showAtMouseEvent(e); });
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(f); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); host.nt.askDelete([f]); } });
    });
    const nc = lp.createEl('button', { cls: 'wr-np-new', text: '+ New ' + unit });
    nc.addEventListener('click', () => this.createKind('text', folder, path));
    if (tabName === 'materials') await this.drawMaterials(rp, mats, folder, path);
    else if (tabName === 'progress') this.drawProgress(rp, rows, words);
    else {
      if (!sel) {
        rp.createDiv({ cls: 'wr-np-eyebrow', text: UNIT + ' 1' });
        rp.createDiv({ cls: 'wr-dk-empty', text: 'Nothing written here yet.' });
        rp.createEl('button', { cls: 'mod-cta', text: 'Start the first ' + unit }).addEventListener('click', () => this.createKind('text', folder, path));
      } else {
        rp.createDiv({ cls: 'wr-np-ribbon' });
        rp.createDiv({ cls: 'wr-np-eyebrow', text: UNIT + ' ' + this.chapterLabel(sel, chapters) });
        rp.createEl('h2', { cls: 'wr-np-ctitle', text: shownName(sel) }).setAttribute('dir', 'auto');
        let raw = '';
        try { raw = await host.files.cachedRead(sel); } catch { /* unreadable */ }
        const paras = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).slice(-3);
        this.endRender('_spComp');
        this._spComp = host.render.session();
        const act = rp.createDiv({ cls: 'wr-np-actions' });
        act.createEl('button', { cls: 'mod-cta', text: 'Pick up here' }).addEventListener('click', () => this.pickUp(sel));
        act.createEl('button', { cls: 'wr-dk-link', text: 'Open full ' + unit }).addEventListener('click', () => this.openFile(sel));
        const lines = rp.createDiv({ cls: 'wr-dk-lines wr-np-lines markdown-rendered' });
        if (!paras.length) lines.createDiv({ cls: 'wr-dk-empty', text: 'Empty so far. Pick up here to begin.' });
        for (let i2 = 0; i2 < paras.length; i2++) {
          const fade = paras.length - 1 - i2;
          const el = lines.createDiv({ cls: 'wr-dk-p' + (fade === 2 ? ' is-far' : fade === 1 ? ' is-near' : '') });
          el.setAttribute('dir', 'auto');
          const t = paras[i2];
          try { await this._spComp.markdown(t.length > 900 ? t.slice(-900).replace(/^\S*\s/, '') : t, el, sel.path); } catch { el.setText(t); }
          if (fade === 0) (el.lastElementChild || el).createSpan({ cls: 'wr-dk-caret' });
        }
      }
      }
    // under the book: today and the streak as one italic line, and the way into Progress
    const today = this.progressFigures(rows);
    const foot = mid.createDiv({ cls: 'wr-np-foot' });
    foot.createSpan({ text: screenplay ? fmtLength(scriptLength(texts.join('\n\n'), smode), smode) : words.toLocaleString() + ' words so far' });
    foot.createSpan({ text: 'Today ' + today.words.toLocaleString() + ' words' });
    if (today.streak > 1) foot.createSpan({ text: today.streak + '-day streak' });
    foot.createEl('button', { cls: 'wr-dk-link', text: 'Progress ›' }).addEventListener('click', () => { this.bookTab = 'progress'; this.draw(); });
    // An older project with its chapters loose at the top: offer to move them into a Chapters folder.
    if (!host.outline.chaptersFolder(folder) && host.project.chapterMoveCandidates(folder).length) {
      const mv = mid.createDiv({ cls: 'wr-np-foot wr-np-move' });
      mv.createSpan({ text: 'Chapters and working notes share the project folder.' });
      mv.createEl('button', { cls: 'wr-dk-link', text: 'Move the chapters into a Chapters folder…' }).addEventListener('click', () => chapterMoveDialog(host, folder, () => this.draw()));
    }
  }

}

module.exports = { HomeUI };
