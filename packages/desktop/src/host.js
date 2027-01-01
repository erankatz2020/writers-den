'use strict';
// The desktop side of the Host contract (core/src/host.js), as far as the screens built so far need it:
// the Library screen and the book view, with their dialogs. Each later step adds the groups its screens use.
const { createProjectFiles } = require('../../core/src/ui/project');
const { canMakeNote } = require('../../core/src/ui/make-notes');
const { createNoteTrash } = require('../../core/src/ui/note-trash');
const { createProjectCreate } = require('../../core/src/ui/project-create');
const { createSharedWikis } = require('../../core/src/ui/shared-wikis');
const { ProjectBookkeeping } = require('../../core/src/ui/project-bookkeeping');
const { WikiTools } = require('../../core/src/ui/wiki-tools');
const { CompileBook } = require('../../core/src/ui/compile-book');
const { createReplace } = require('../../core/src/ui/replace');
const { addFilesToFolder } = require('../../core/src/ui/add-files');
const { wikiCategoryDialog } = require('../../core/src/ui/dialogs-wiki');
const { askDeleteEvent, askKind, askName, pickChapterFile, pickNote, editText } = require('../../core/src/ui/dialogs');
const { writingLogDialog } = require('../../core/src/ui/dialogs-misc');
const { findPassage } = require('../../core/src/editor/comment-marks');
const { parseNotepad } = require('../../core/src/logic/notepad');
const { newFileDialog, newProjectDialog, compileDialog } = require('../../core/src/ui/dialogs-project');
const { countWords } = require('../../core/src/logic/words');
const { tlForgetPath, tlRemapPath } = require('../../core/src/logic/timeline');
const { parseLog, parseLogFiles } = require('../../core/src/logic/log');
const { createCiteBook } = require('../../core/src/ui/cite-book');
const { createCite } = require('./cite');
const { addSafeHtml } = require('./safe-html');
const { setIcon } = require('./icons');
const { createPopups } = require('./popups');
const { renderMarkdown } = require('./markdown-view');

const today = () => new Date().toLocaleDateString('en-CA');

/**
 * @param {object} o vault (createVault), settings (loadSettings), doc (the page), and `app`, what only the window can do:
 *   openNote(file), showBook(projectPath), currentProject(), closeUnder(inside); and for the Notepad in the right
 *   sidebar: contextProject() (the book of the note in front), activeFile(), insert(text), openSelecting(file, find),
 *   redrawNotepad(), revealInManuscript(path, comment) (null when no open Manuscript page has it), openAsText(file); for Find and Replace: flush() (save what is open); and screen(kind, bookPath, file) (a
 *   planning screen's tab), timelineTab(bookPath) (the open timeline of that book, or null), openPdf(path) (in the computer's own app), pdfText(buf) (the text of a PDF as markdown),
 *   printPdf(htmlPath, pageNumbers) (an exported page as PDF bytes) and showItem(path) (in the computer's file window); and for citations: zoteroGet(url, headers),
 *   citingFile() (the note or manuscript in front), editorTarget() (the note a citation goes into), repaint() (the citations shown changed) and hoverAt(el).
 */
function createDesktopHost({ vault, settings, doc, app }) {
  const files = vault.files;
  const popups = createPopups(doc, { setIcon });
  const later = (what) => popups.notice(what + ' comes in a later version of the desktop app.');
  const host = {};
  const isFile = (f) => !!f && !f.children;

  // The nearest folder above a note that holds a _project.md.
  const folderOf = (file) => {
    for (let f = file && file.parent; f && !f.isRoot(); f = f.parent) if (files.get(f.path + '/_project.md')) return f;
    return null;
  };
  const current = () => files.get(app.currentProject() || '');
  const open = (file) => {
    if (!isFile(file)) return undefined;
    if (file.extension === 'md') return app.openNote(file);
    if (file.extension === 'canvas') { const book = folderOf(file); return app.screen('board', book ? book.path : '', file); }
    if (file.extension === 'pdf') { const book = folderOf(file); return app.screen('pdf', book ? book.path : '', file); }
    if (canMakeNote(file)) popups.notice('The app cannot show this kind of file. Right-click it in Materials and choose “Make an editable note” to read it here.');
    else later('Opening this kind of file');
    return undefined;
  };

  // The Notepad follows the note in front: its book's _notepad.md, or the general one outside any book.
  const contextPath = () => (app.contextProject ? app.contextProject() : app.currentProject()) || '';
  const noteBook = () => files.get(contextPath());
  const notepadPath = () => {
    const book = noteBook();
    return book ? host.pbk.projectNotepadPath(book.path) : files.normalizePath(settings.get().notepadPath || 'Notepad.md');
  };
  const researchKey = () => { const book = noteBook(); return book ? book.path : ''; };
  const scroll = {};

  const notepad = {
    // Looking at the Notepad makes no file; the first thing written to it does.
    read: async () => { const f = files.get(notepadPath()); return isFile(f) ? files.read(f) : '# Notepad\n'; },
    update: (fn) => host.pbk.notepadUpdateAt(notepadPath(), fn),
    file: () => host.pbk.notepadFileAt(notepadPath()),
    label: () => { const book = noteBook(); return book ? book.name : 'General (no project)'; },
    researchFile: () => { const f = files.get((settings.get().research || {})[researchKey()] || ''); return isFile(f) ? f : null; },
    setResearch: (f) => {
      const s = settings.get();
      s.research = Object.assign({}, s.research, { [researchKey()]: f.path });
      settings.save().catch((e) => console.error(e));
      app.redrawNotepad();
    },
    jumpToPassage: async (c) => {
      const f = files.get(c.path);
      if (!isFile(f)) { popups.notice('That note is gone.'); return; }
      // A chapter on the open Manuscript page: to its place in the book, unless the chapter itself is in front.
      const there = app.revealInManuscript && app.activeFile() !== f ? app.revealInManuscript(f.path, c) : null;
      if (there !== null) { if (!there) popups.notice('The passage is no longer in the note.'); return; }
      const found = await app.openSelecting(f, (text) => findPassage(text, c));
      if (!found) popups.notice('The passage is no longer in the note.');
    },
    insertIntoNote: (text) => { if (!app.insert(text)) popups.notice('Open a note and put the cursor where the text should go.'); },
    overlay: () => null,
    renderAll: () => app.redrawNotepad(),
    send: async (text) => { await notepad.update((m) => { m.notes.unshift({ text, comment: '', pinned: false }); }); app.redrawNotepad(); },
    scrollMemory: () => scroll,
  };

  async function logSources() {
    const out = [];
    const read = async (file, key, name) => {
      if (!isFile(file)) return;
      const text = await files.read(file);
      out.push({ key, name, rows: parseLog(text), files: parseLogFiles(text) });
    };
    await read(files.get(settings.get().logPath || 'Writing Log.md'), 'general', 'General (no project)');
    for (const f of files.markdown()) if (f.name === '_writing-log.md' && f.parent) await read(f, f.parent.path, f.parent.name);
    return out;
  }

  const statCache = new Map(), outlineHistories = new Map(), cardHistories = new Map();
  const bookOf = (path) => path || app.currentProject() || '';

  // Compile / export: the book given, or the one in front. What is typed but not yet saved goes to disk first.
  const openCompile = async (folder, only) => {
    await app.flush();
    const book = folder || noteBook() || current();
    if (!book) { popups.notice('Open a book first.'); return; }
    const chapters = only || await host.pf.exCollect(book);
    if (!chapters.length) { popups.notice(only ? 'This manuscript has no chapters yet.' : 'No chapters found in ' + book.name + '.'); return; }
    compileDialog(host, book, chapters);
  };

  Object.assign(host, {
    today,
    backLabel: (path) => (path ? path.split('/').pop() : 'Writing Projects'),
    goProject: (el, path) => app.showBook(path || null),
    raw: vault.raw,
    files: Object.assign({}, files, { addDropped: (dropped, destPath) => addFilesToFolder(host, dropped, destPath), pdfToMarkdown: (buf) => app.pdfText(buf) }),
    settings,
    currentProjectPath: () => app.currentProject() || null,
    allProjects: () => vault.books(),
    logSources,
    notepad,
    // What was just written is logged first, so the figures are up to date.
    openHistory: async () => { const book = contextPath(); await host.home.flushLog(); app.screen('history', book); },
    openLog: async (path) => { const book = path || contextPath(); await host.home.flushLog(); writingLogDialog(host, book); },
    openPdf: (file) => app.openPdf(file.path),

    ui: {
      icon: setIcon,
      askName: (title, value, onSubmit, allowEmpty) => askName(host, title, value, onSubmit, allowEmpty),
      pickChapterFile: (folder, taken, onChoose) => pickChapterFile(host, folder, taken, onChoose),
      askKind: (onSubmit) => askKind(host, onSubmit),
      askDeleteEvent: (title, noteName, done) => askDeleteEvent(host, title, noteName, done),
      askWikiCategories: (projectPath, done) => wikiCategoryDialog(host, projectPath, done),
      notice: popups.notice,
      html: addSafeHtml,
      suggest: popups.suggest,
      dialog: popups.dialog,
      menu: popups.menu,
      pick: popups.pick,
      pickNote: (onChoose, onDone) => pickNote(host, onChoose, onDone),
      editText: (title, quote, value, okText, onSubmit) => editText(host, title, quote, value, okText, onSubmit),
      folderSuggest: (input) => {
        const id = 'wd-folders';
        const old = doc.getElementById(id);
        if (old) old.detach();
        const list = doc.body.createEl('datalist', { attr: { id } });
        for (const f of files.all()) if (f.children && !f.isRoot()) list.createEl('option', { attr: { value: f.path } });
        input.setAttribute('list', id);
      },
      askNewProject: () => newProjectDialog(host),
      askNewFile: (folder, onCreate, opts) => newFileDialog(host, folder, onCreate, undefined, false, opts),
    },

    render: {
      session: () => ({ markdown: (md, el) => renderMarkdown(md, el), dispose: () => {} }),
    },

    project: {
      folderOf,
      countWords,
      notepadPath: (folderPath) => host.pbk.projectNotepadPath(folderPath),
      compile: (folder, chosen, o) => host.cbook.compileBook(folder, chosen, o),
      canvasItems: (file) => host.cbook.canvasItems(file),
      addChaptersToCanvas: (file, paths) => host.cbook.addChaptersToCanvas(file, paths),
      statCache: () => statCache,
      readDescs: (folder) => host.pbk.readDescs(folder),
      writeDescFile: (file, text) => host.pbk.writeDescFile(file, text),
      renumberFromOrder: (folder, names) => host.pf.renumberFromOrder(folder, names),
      byChapterNumber: (items) => host.pf.byChapterNumber(items),
      chapterMoveCandidates: (folder) => host.pf.chapterMoveCandidates(folder),
      moveChaptersToFolder: (folder, dir, names) => host.pf.moveChaptersToFolder(folder, dir, names),
      // What opens afterwards: the first chapter (or an academic project's manuscript), else the book.
      create: (o) => host.pc.createProject(o, async (r) => {
        const note = r.kind === 'academic' ? (r.o.chapter1 ? r.ms : null) : r.first;
        app.showBook(r.folder);
        if (note) await app.openNote(note);
      }),
    },

    workspace: {
      openFile: open,
      openRaw: (file) => (app.openAsText ? app.openAsText(file) : open(file)),
      openInEditor: open,
      openInDen: open,
      showInFolder: (path) => app.showItem(path),
      currentFile: () => app.activeFile(),
      openLink: (link, sourcePath) => { const f = files.resolveLink(link, sourcePath); if (f) open(f); },
      noteFromDrag: () => null,
    },

    outline: {
      find: (folder) => host.pf.findOutlines(folder),
      chaptersFolder: (folder) => host.pf.chaptersFolder(folder),
      chapterHome: (folder) => host.pf.chapterHome(folder),
      newChapterFolder: (folder) => host.pf.newChapterFolder(folder),
      create: (folder) => host.wk.createOutline(folder),
      openRaw: open,
      syncOrder: (file) => host.pf.syncOutlineOrder(file),
      syncNumbers: (file) => host.wk.syncChapterNumbers(file),
      histories: () => outlineHistories,
    },

    cards: { histories: () => cardHistories },

    shelf: {
      createKindFile: (folder, o) => host.wk.createKindFile(folder, o),
      openOutline: (file) => { const book = folderOf(file); return book ? app.screen('outline', book.path, file) : open(file); },
      openCardstack: (file) => { const book = folderOf(file); return app.screen('cards', book ? book.path : '', file); },
      openManuscript: async (file) => { const book = folderOf(file), view = await app.screen('manuscript', book ? book.path : '', file); return view && view.ui; },
      openCompile,
    },

    home: {
      setContext: () => {},
      openOutline: async () => {
        const folder = current();
        if (!folder) return;
        if (!host.pf.findOutlines(folder).length) await host.wk.createOutline(folder);
        app.screen('outline', folder.path);
      },
      openOrganizer: () => app.screen('organizer', bookOf()),
      openCorkboard: () => app.screen('corkboard', bookOf()),
      openWiki: (projectPath, sel) => app.screen('wiki', bookOf(projectPath), sel ? files.get(sel) : null),
      askDeleteProject: (path) => host.pbk.askDeleteProject(path),
      flushLog: () => (app.flushLog ? app.flushLog() : Promise.resolve()),
    },

    timeline: {
      open: (projectPath, sel) => app.screen('timeline', bookOf(projectPath), null, sel),
      path: (folder) => host.pbk.timelinePath(folder),
      write: (folder, data) => host.pbk.writeTimeline(folder, data),
      openWikiNote: (file, projectPath) => app.screen('wiki', bookOf(projectPath), file),
      edit: (projectPath, fn, create) => host.pbk.tlEdit(projectPath, fn, create),
      noteIds: (projectPath) => host.pbk.tlNoteIds(projectPath),
      read: (folder) => host.pbk.readTimeline(folder),
      dataFor: (projectPath) => host.pbk.tlDataFor(projectPath),
      projectChapters: (projectPath) => host.pf.projectChapters(projectPath),
      wikiEntries: (projectPath, category) => host.wk.tlWikiEntries(projectPath, category),
      createWikiNote: (projectPath, opts) => host.wk.createWikiNote(projectPath, opts),
      attachNote: (projectPath, kind, id, path) => host.wk.tlAttachNote(projectPath, kind, id, path),
    },

    wiki: {
      newEntry: (projectPath, cat, done) => host.wk.newWikiEntry(projectPath, cat, done),
      namesOf: (file) => host.wk.namesOf(file),
      extraCats: (projectPath) => host.wk.wikiExtraCats(projectPath),
      addCat: (projectPath, key) => host.wk.wikiAddCat(projectPath, key),
      dropCat: (projectPath, key) => host.wk.wikiDropCat(projectPath, key),
      migrationPlan: (projectPath) => host.wk.wikiMigrationPlan(projectPath),
      applyPlan: (plan) => host.wk.wikiApplyPlan(plan),
      undoPlan: (done) => host.wk.wikiUndoPlan(done),
      hints: (projectPath) => host.wk.wikiHints(projectPath),
      hideHint: (projectPath, name) => host.wk.wikiHideHint(projectPath, name),
      addNameAliases: (file, cat) => host.wk.wikiAddNameAliases(file, cat),
      addNameAliasesAll: (projectPath) => host.wk.wikiAddNameAliasesAll(projectPath),
      linkEvent: (file, patch, projectPath) => host.pc.wikiLinkEvent(file, patch, projectPath),
      eventOf: (file, projectPath) => host.pbk.wikiEventOf(file, projectPath),
    },

    pluginDir: () => '.writers-den',
    http: { get: (url, headers) => app.zoteroGet(url, headers) },
    editor: {
      fileOf: (view) => (app.fileOf ? app.fileOf(view) : app.activeFile()), activeFile: () => app.activeFile(), livePreview: () => true,
      pane: (view) => (app.pane ? app.pane(view) : null),   // the writing modes are for a note, not for the Manuscript's chapters
      chapterBox: app.chapterBox,
    },
  });

  // A file thrown away to the computer's trash takes along what was typed a moment before.
  const trash = files.trash;
  files.trash = async (file) => { if (app.flush) await app.flush(); return trash(file); };

  host.replace = createReplace(host);
  // Replace reads and writes the files, so what is typed but not yet saved goes to disk first.
  for (const name of ['scan', 'replace', 'undo']) {
    const run = host.replace[name];
    host.replace[name] = async (...args) => { await app.flush(); return run(...args); };
  }
  host.cbook = new CompileBook(host, { pdf: (htmlPath, pageNumbers) => app.printPdf(htmlPath, pageNumbers) });
  host.sw = createSharedWikis(host);
  host.citations = createCite(host, app);
  host.cite = host.citations.cite;
  host.cb = createCiteBook(host);
  host.pf = createProjectFiles(host);
  host.nt = createNoteTrash(host);
  host.pc = createProjectCreate(host);
  host.wk = new WikiTools(host);
  host.pbk = new ProjectBookkeeping(host, {
    closeViews: (inside) => app.closeUnder(inside),
    openHome: (path) => app.showBook(path),
    timelineTab: (path) => (app.timelineTab ? app.timelineTab(path) : null),
  });
  // Timelines and wiki names follow a note (or folder) that is renamed, moved or deleted, as in the plugin.
  files.onChange((type, file, oldPath) => {
    const failed = (e) => console.error(e);
    if (type === 'rename') {
      const isNote = !file.children;
      host.pbk.tlFollow(file, oldPath, (d) => tlRemapPath(d, oldPath, file.path, isNote)).catch(failed);
      Promise.resolve(host.wk.wikiOnRename(file, oldPath)).catch(failed);
    } else if (type === 'delete') {
      const path = file.path;
      host.pbk.tlFollow(file, null, (d) => tlForgetPath(d, path)).catch(failed);
    }
  });
  return host;
}

module.exports = { createDesktopHost };
