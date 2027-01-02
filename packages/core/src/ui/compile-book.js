'use strict';
// Collecting a book for export, and the canvas helpers: what in a project can go on a canvas (and adding chapters to it),
// and compileBook, which gathers the chosen chapters, notes, citations and tasks, then writes the file in the chosen format.
// Moved out of src/plugin.js (phase 6). The PDF step needs Obsidian's own Chromium, so it comes in as hooks.pdf(htmlPath, pageNumbers).
const { scriptWords } = require('../logic/script-words');
const { dirMode } = require('../logic/direction');
const { exEpub, exBook, exDocx, exFootnotes, exHtmlDoc, exIsRtl, exMarkdown, exNotes, exPictures, exPlain } = require('../logic/export');
const { loadPictures } = require('./export-pictures');
const { parseNotepad } = require('../logic/notepad');
const { compileFountain } = require('../logic/script-compile');
const { scriptHtml, scriptDocx } = require('../logic/script-export');
const { scriptFdx } = require('../logic/script-fdx');

class CompileBook {
  constructor(host, hooks) { this.host = host; this.hooks = hooks || {}; }
  // Everything in the canvas's project that can go on it, grouped: chapters, wiki entries, other files.
  async canvasItems(canvasFile) {
    const folder = this.host.project.folderOf(canvasFile) || canvasFile.parent;
    let on = new Set();
    try { const d = JSON.parse((await this.host.files.read(canvasFile)) || '{}'); on = new Set((d.nodes || []).filter((n) => n.type === 'file').map((n) => n.file)); } catch { /* unreadable canvas: treat as empty */ }
    const mk = (f, name) => ({ file: f, name, onCanvas: on.has(f.path) });
    const chapters = (await this.host.pf.exCollect(folder)).map((c) => mk(c.file, c.name));
    const inChapters = new Set(chapters.map((c) => c.file.path));
    const prefix = folder.path && folder.path !== '/' ? folder.path + '/' : '';
    const files = this.host.files.all().filter((f) => !f.children)
      .filter((f) => f.path.startsWith(prefix) && f.path !== canvasFile.path && !f.path.slice(prefix.length).split('/').some((x) => x.startsWith('_') || x.startsWith('.')))
      .sort((a, b) => a.path.localeCompare(b.path));
    const wiki = [], other = [];
    for (const f of files) {
      if (inChapters.has(f.path)) continue;
      const fm = this.host.files.frontmatter(f) || {};
      if (f.extension === 'md' && String(fm.type || '').toLowerCase() === 'wiki') wiki.push(mk(f, f.basename));
      else other.push(mk(f, f.name));
    }
    for (const x of this.host.sw.entries(folder.path)) if (x.shared) wiki.push(mk(x.file, x.file.basename));   // the shared wikis this project uses
    return [{ label: 'Chapters', items: chapters }, { label: 'Wiki entries', items: wiki }, { label: 'Other files', items: other }].filter((g) => g.items.length);
  }
  // Adds a card for each chosen chapter below the cards already there; nothing that is there moves.
  async addChaptersToCanvas(canvasFile, paths) {
    let added = 0;
    await this.host.files.process(canvasFile, (text) => {
      let d; try { d = JSON.parse(text || '{}'); } catch { return text; }
      d.nodes = d.nodes || []; d.edges = d.edges || [];
      const have = new Set(d.nodes.filter((n) => n.type === 'file').map((n) => n.file));
      const todo = paths.filter((p) => !have.has(p));
      if (!todo.length) return text;
      const W = 320, H = 260, G = 40, per = 4;
      const y0 = d.nodes.length ? Math.max(...d.nodes.map((n) => (n.y || 0) + (n.height || 0))) + 60 : 0;
      const x0 = d.nodes.length ? Math.min(...d.nodes.map((n) => n.x || 0)) : 0;
      todo.forEach((p, i) => d.nodes.push({ id: Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10), type: 'file', file: p, x: x0 + (i % per) * (W + G), y: y0 + Math.floor(i / per) * (H + G), width: W, height: H }));
      added = todo.length;
      return JSON.stringify(d, null, 2);
    });
    return added;
  }
  // A script: the chosen scenes as one Fountain file, a screenplay PDF, a Word file or a Final Draft file in the project's _export folder.
  async compileScript(folder, chosen, o) {
    const ad = this.host.raw, scenes = [];
    for (const ch of chosen) scenes.push({ name: ch.name, text: await this.host.files.read(ch.file) });
    const dir = this.host.files.normalizePath(folder.path + '/_export');
    if (!(await ad.exists(dir))) await ad.mkdir(dir);
    const base = o.title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Script', path = (ext) => dir + '/' + base + '.' + ext;
    const pf = this.host.files.get(this.host.files.normalizePath(folder.path + '/_project.md')), pfm = (pf && !pf.children && this.host.files.frontmatter(pf)) || {};
    const lay = { dir: dirMode(pfm), lang: pfm.language, title: o.title, author: o.author, titlePage: o.titlePage, sceneNumbers: o.sceneNumbers, paper: o.paper, mode: o.mode };
    const plain = compileFountain(scenes, { sceneNumbers: false });   // the notes joined; the layout numbers the scenes itself
    if (o.format === 'fdx') { const p = path('fdx'); await ad.write(p, scriptFdx(plain, lay)); return { path: p }; }
    if (o.format === 'docx') { const p = path('docx'); await ad.writeBinary(p, scriptDocx(plain, lay).buffer); return { path: p }; }
    if (o.format === 'pdf') {
      const hp = path('html'); await ad.write(hp, scriptHtml(plain, lay));
      let pdf = null; try { pdf = await this.hooks.pdf(hp, false); } catch (e) { console.error('PDF', e); }
      if (pdf) { const p = path('pdf'); await ad.writeBinary(p, pdf); try { await ad.remove(hp); } catch { /* keep it */ } return { path: p }; }
      return { path: hp, note: 'Could not make the PDF directly here, so I saved a web page instead: ' + hp + '. Open it in a browser and print to PDF (no margins).' };
    }
    const p = path(o.format === 'txt' ? 'txt' : 'fountain');
    await ad.write(p, compileFountain(scenes, { portable: o.format !== 'txt', titlePage: o.titlePage, sceneNumbers: o.sceneNumbers, title: o.title, author: o.author, credit: o.author ? scriptWords(plain, pfm.language).by : '' }));
    return { path: p };
  }
  async compileBook(folder, chosen, o) {
    if (o.script) return this.compileScript(folder, chosen, o);
    const ad = this.host.raw;
    let notepad = null;
    if (o.comments || o.tasks) {
      const sf = this.host.files.get(this.host.project.notepadPath(folder.path));
      if (sf && !sf.children) notepad = parseNotepad(await this.host.files.read(sf));
    }
    const chapters = [];
    const pf = this.host.files.get(this.host.files.normalizePath(folder.path + '/_project.md'));
    const style = this.host.cite.styleFor(pf && !pf.children ? pf : null);
    const raw = [];
    const notes = [];
    for (const ch of chosen) raw.push(exFootnotes(await this.host.files.read(ch.file), notes));
    const cb = this.host.settings.get().cite.on !== false ? await this.host.cb.citeBook(raw, style, { fields: o.format === 'docx', notes }) : null;
    for (const [ci, ch] of chosen.entries()) {
      const text = cb ? cb.texts[ci] : raw[ci];
      const entries = notepad ? notepad.comments.filter((c) => c.path === ch.file.path) : [];
      chapters.push({ name: ch.name, text, notes: exNotes(entries, o) });
    }
    const pfm = (pf && !pf.children && this.host.files.frontmatter(pf)) || {}, mode = dirMode(pfm);
    const book = exBook(chapters, Object.assign({}, o, { lang: pfm.language, dir: mode === 'auto' ? '' : mode }));
    if (o.tasks && notepad && notepad.tasks.length) {
      const blocks = notepad.tasks.map((t) => ({ t: 'p', runs: [{ text: (t.done ? '☑ ' : '☐ ') + t.text, b: false, i: false }], rtl: exIsRtl(t.text, book.dir), note: true }));
      book.chapters.push({ title: 'Open tasks', blocks, rtl: false });
    }
    const refs = this.host.cb.citeRefsChapter(cb, style, book);
    if (refs) book.chapters.push(refs);
    book.notes = notes;
    if (cb && cb.fields) { book.fields = cb.fields; book.zoteroStyle = style; book.noteStyle = cb.noteStyle; if (refs) refs.bibField = true; }
    // Pictures: read from the vault into the book. Markdown keeps them as they were typed; the others say what they could not hold
    // (r.left, which the export window lists).
    let pnote = '', left = [];
    if (o.format === 'txt') { const n = exPictures(book).length; if (n) pnote = 'Plain text cannot hold pictures: ' + (n === 1 ? 'one is' : n + ' are') + ' marked by name, in [brackets].'; }
    else if (o.format !== 'md') left = await loadPictures(this.host, book, chosen.map((c) => c.file.path), o.format, this.hooks.convertPicture);
    const more = [this.host.cb.citeBookNote(cb), pnote].filter(Boolean).join(' ');
    const done = (r) => { if (more) r.note = (r.note ? r.note + ' ' : 'Exported to ' + r.path + '. ') + more; if (left.length) r.left = left; return r; };
    const dir = this.host.files.normalizePath(folder.path + '/_export');
    if (!(await ad.exists(dir))) await ad.mkdir(dir);
    const base = (o.title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Book');
    const path = (ext) => dir + '/' + base + '.' + ext;
    const f = o.format;
    if (f === 'docx') { const p = path('docx'); await ad.writeBinary(p, exDocx(book).buffer); return done({ path: p }); }
    if (f === 'epub') { const p = path('epub'); await ad.writeBinary(p, exEpub(book, typeof window !== 'undefined' && window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : '').buffer); return done({ path: p }); }
    if (f === 'md') { const p = path('md'); await ad.write(p, exMarkdown(book)); return done({ path: p }); }
    if (f === 'txt') { const p = path('txt'); await ad.write(p, exPlain(book)); return done({ path: p }); }
    const hp = path('html'); await ad.write(hp, exHtmlDoc(book));
    let pdf = null; try { pdf = await this.hooks.pdf(hp, o.pageNumbers); } catch (e) { console.error('PDF', e); }
    if (pdf) { const p = path('pdf'); await ad.writeBinary(p, pdf); try { await ad.remove(hp); } catch { /* keep it */ } return done({ path: p }); }
    return done({ path: hp, note: 'Could not make the PDF directly here, so I saved a web page instead: ' + hp + '. Open it in a browser and print to PDF.' });
  }
}

module.exports = { CompileBook };
