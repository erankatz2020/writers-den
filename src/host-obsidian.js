'use strict';
// The Obsidian side of the Host contract (packages/core/src/host.js).
// It wraps the plugin object, so the core screens never touch the plugin class or Obsidian directly.
// Phase 3 of the shared core split: this grows one screen at a time.
const { addFilesToFolder } = require('../packages/core/src/ui/add-files');
const { createProjectFiles } = require('../packages/core/src/ui/project');
const { createNoteTrash } = require('../packages/core/src/ui/note-trash');
const { createCiteBook } = require('../packages/core/src/ui/cite-book');
const { createProjectCreate } = require('../packages/core/src/ui/project-create');
const { createSharedWikis } = require('../packages/core/src/ui/shared-wikis');
const { createReplace } = require('../packages/core/src/ui/replace');
const { citeKeyFixer } = require('../packages/core/src/editor/cite-extension');
const { pdfToMarkdown } = require('../packages/core/src/logic/import');
const { requestUrl, Component, MarkdownRenderer, MarkdownView, Menu, Notice, TFile, editorInfoField, editorLivePreviewField, getAllTags, loadPdfJs, normalizePath, sanitizeHTMLToDom, setIcon } = require('obsidian');

/** @param {any} plugin The Writer's Den plugin. @returns {import('../packages/core/src/host').Host} */
function createHost(plugin) {
  const app = plugin.app;
  const host = {
    today: () => plugin.today(),
    // Reading and writing a file by its path inside the vault folder, even a hidden one (the plugin's own folder).
    raw: {
      normalize: (p) => normalizePath(p),
      exists: (p) => app.vault.adapter.exists(p),
      read: (p) => app.vault.adapter.read(p),
      write: (p, text) => app.vault.adapter.write(p, text),
      mkdir: (p) => app.vault.adapter.mkdir(p),
      writeBinary: (p, data) => app.vault.adapter.writeBinary(p, data),
      remove: (p) => app.vault.adapter.remove(p),
      list: (p) => app.vault.adapter.list(p),
      readBinary: (p) => app.vault.adapter.readBinary(p),
    },
    pluginDir: () => plugin.manifest.dir || app.vault.configDir + '/plugins/' + plugin.manifest.id,
    // A web request: { status, json, text, headers }. It rejects when the address cannot be reached.
    http: { get: async (url, headers) => { const r = await requestUrl({ url, method: 'GET', headers, throw: false }); return { status: r.status, json: r.json, text: r.text, headers: r.headers }; } },
    currentProjectPath: () => {
      const pf = plugin.projectFolder(plugin.contextFile());
      return pf ? pf.path : null;
    },
    allProjects: () => plugin.allProjects(),
    logSources: () => plugin.logSources(),
    openHistory: () => plugin.openHistory(),
    openLogSidebar: () => plugin.toggleLogSidebar(true),
    backLabel: (path) => plugin.backLabel(path),
    goProject: (el, path) => plugin.goProject(plugin.leafOf(el), path),

    ui: {
      icon: (el, name) => setIcon(el, name),
      // text can be a document fragment; ms is how long it stays. Returns the notice, which has hide().
      notice: (text, ms) => new Notice(text, ms),
      html: (el, html) => { el.appendChild(sanitizeHTMLToDom(html)); },
      // A window the core fills in (spec: { title?, cls?, build(el, ctl), onClose? }) and a search list (spec: { placeholder, items, text, onChoose, onDone? }).
      folderSuggest: (input) => plugin.attachFolderSuggest(input),
      dialog: (spec) => plugin.openDialog(spec),
      pick: (spec) => plugin.openPicker(spec),
      suggest: (spec) => plugin.openSuggest(spec),
      pickNote: (onChoose, onDone) => plugin.pickNote(onChoose, onDone),
      editText: (title, quote, value, okText, onSubmit) => plugin.editText(title, quote, value, okText, onSubmit),
      askName: (title, value, onSubmit, allowEmpty) => plugin.askName(title, value, onSubmit, allowEmpty),
      pickChapterFile: (folder, taken, onChoose) => plugin.pickChapterFile(folder, taken, onChoose),
      askFolder: (onPick) => plugin.askFolder(onPick),
      askNewFile: (folder, onCreate, opts) => plugin.askNewFile(folder, onCreate, opts),
      askNewProject: () => plugin.askNewProject(),
      askKind: (onSubmit) => plugin.askKind(onSubmit),
      askWikiCategories: (projectPath, done) => plugin.askWikiCategories(projectPath, done),
      askDeleteEvent: (title, noteName, done) => plugin.askDeleteEvent(title, noteName, done),
      // items: { title, icon, checked, onClick, iconColor, iconFill } or { separator: true }
      menu: (e, items) => {
        const m = new Menu();
        for (const it of items) {
          if (it.separator) { m.addSeparator(); continue; }
          m.addItem((i) => {
            i.setTitle(it.title);
            if (it.icon) i.setIcon(it.icon);
            if ('checked' in it) i.setChecked(it.checked);
            if (it.disabled) i.setDisabled(true);
            if (it.onClick) i.onClick(it.onClick);
            if (it.iconColor && i.dom) {
              const ic = i.dom.querySelector('.menu-item-icon');
              if (ic) { ic.style.color = it.iconColor; const sv = ic.querySelector('svg'); if (sv && it.iconFill) sv.style.fill = it.iconColor; }
            }
          });
        }
        if (e instanceof MouseEvent) m.showAtMouseEvent(e); else m.showAtPosition(e || { x: 100, y: 100 });
      },
    },

    render: {
      // Markdown to HTML for previews. One session keeps what it rendered alive until dispose().
      session: () => {
        const comp = new Component();
        comp.load();
        return {
          markdown: (md, el, sourcePath) => MarkdownRenderer.render(app, md, el, sourcePath, comp),
          dispose: () => comp.unload(),
        };
      },
    },

    files: {
      get: (path) => app.vault.getAbstractFileByPath(path),
      root: () => app.vault.getRoot(),
      read: (file) => app.vault.read(file),
      cachedRead: (file) => app.vault.cachedRead(file),
      // The note a [[link]] points to (or null), as seen from the note that holds the link.
      resolveLink: (target, sourcePath) => app.metadataCache.getFirstLinkpathDest(target, sourcePath),
      // The [[links]] in a note: [{ link }].
      links: (file) => { const c = app.metadataCache.getFileCache(file); return (c && c.links) || []; },
      frontmatter: (file) => { const c = app.metadataCache.getFileCache(file); return (c && c.frontmatter) || null; },
      tags: (file) => { const c = app.metadataCache.getFileCache(file); return c ? (getAllTags(c) || []) : []; },
      processFrontMatter: (file, fn) => app.fileManager.processFrontMatter(file, fn),
      process: (file, fn) => app.vault.process(file, fn),
      create: (path, text) => app.vault.create(path, text),
      createFolder: (path) => app.vault.createFolder(path),
      trash: (file) => app.fileManager.trashFile(file),
      markdown: () => app.vault.getMarkdownFiles(),
      normalizePath: (path) => normalizePath(path),
      all: () => app.vault.getAllLoadedFiles(),
      readBinary: (file) => app.vault.readBinary(file),
      copy: (file, path) => app.vault.copy(file, path),
      // A [[link]] (or markdown link) to a file, as Obsidian writes it from the note at sourcePath.
      link: (file, sourcePath) => app.fileManager.generateMarkdownLink(file, sourcePath),
      // Calls fn after a file was created, deleted, renamed or its properties changed.
      onChange: (fn) => {
        for (const ev of ['create', 'delete', 'rename']) plugin.registerEvent(app.vault.on(ev, fn));
        plugin.registerEvent(app.metadataCache.on('changed', fn));
      },
      pdfToMarkdown: (buf) => pdfToMarkdown(buf, loadPdfJs),
      // The notes that link to each note: { source path: { target path: count } }.
      resolvedLinks: () => app.metadataCache.resolvedLinks,
      // Move or rename a file or folder to a new path, keeping links to it up to date.
      move: (file, newPath) => app.fileManager.renameFile(file, newPath),
      // Files dragged in from outside go into a folder (notes become notes; PDF, Word and RTF stay files).
      addDropped: (files, destPath) => addFilesToFolder(host, files, destPath),
      createBinary: (path, data) => app.vault.createBinary(path, data),
    },

    // Things about the writer's project that the plugin class still answers.
    project: {
      folderOf: (file) => plugin.projectFolder(file),
      create: (o) => plugin.createProject(o),
      notepadPath: (folderPath) => plugin.projectNotepadPath(folderPath),
      chapterMoveCandidates: (folder) => plugin.chapterMoveCandidates(folder),
      moveChaptersToFolder: (folder, dir, names) => plugin.moveChaptersToFolder(folder, dir, names),
      compile: (folder, chosen, o) => plugin.compileBook(folder, chosen, o),
      addChaptersToCanvas: (file, paths) => plugin.addChaptersToCanvas(file, paths),
      readDescs: (folder) => plugin.readDescs(folder),
      byChapterNumber: (items) => plugin.byChapterNumber(items),
      countWords: (text) => plugin.countWords(text),
      statCache: () => plugin.orgCache || (plugin.orgCache = new Map()),
      renumberFromOrder: (folder, names) => plugin.renumberFromOrder(folder, names),
      writeDescFile: (file, text) => plugin.writeDescFile(file, text),
    },

    workspace: {
      currentFile: () => plugin.contextFile(),
      openFile: (file) => app.workspace.getLeaf('tab').openFile(file),
      openRaw: (file) => plugin.openRaw(file),
      // Open a note in an editor tab: reuse an open one unless a new tab is wanted.
      openInEditor: async (file, newTab) => {
        const ws = app.workspace;
        let leaf = newTab ? null : ws.getLeavesOfType('markdown')[0];
        if (!leaf) leaf = ws.getLeaf('tab');
        await leaf.openFile(file);
        ws.revealLeaf(leaf);
      },
      // Open a note in a new tab and add the tab to Writer's Den.
      openInDen: async (file) => {
        const leaf = app.workspace.getLeaf('tab');
        await leaf.openFile(file);
        if (leaf.view instanceof MarkdownView) plugin.addToDen(leaf);
      },
      // Word and RTF files have no Obsidian view: they open in the computer's own app (when this Obsidian can).
      showInFolder: (path) => { try { if (app.showInFolder) app.showInFolder(path); } catch { /* not on every platform */ } },
      canOpenExternal: () => typeof app.openWithDefaultApp === 'function',
      openExternal: (path) => app.openWithDefaultApp(path),
      // A file already open in a tab is brought forward; otherwise it opens in a new tab.
      openOrFocus: (file) => {
        const ws = app.workspace;
        let leaf = null;
        ws.iterateAllLeaves((l) => { if (!leaf && l.view && l.view.file === file && l.getRoot && l.getRoot() === ws.rootSplit) leaf = l; });
        if (leaf) { ws.setActiveLeaf(leaf, { focus: true }); return; }
        ws.getLeaf('tab').openFile(file);
      },
      openLink: (link, sourcePath, newTab) => app.workspace.openLinkText(link, sourcePath, newTab),
      // Which note is being dragged? From the Shelf, the file explorer or a tab; or a [[link]] dropped as text.
      noteFromDrag: (e) => {
        let f = plugin.dragFile ? app.vault.getAbstractFileByPath(plugin.dragFile) : null;
        const dm = app.dragManager && app.dragManager.draggable;
        if (!f && dm) f = dm.file || (dm.files && dm.files[0]) || (dm.leaf && dm.leaf.view && dm.leaf.view.file) || (dm.view && dm.view.file) || null;
        if (!f && e.dataTransfer) {
          const t = (e.dataTransfer.getData('text/plain') || '').trim();
          const m = t.match(/^!?\[\[([^\]|#]+)/);
          if (m) f = app.metadataCache.getFirstLinkpathDest(m[1], '');
        }
        return f instanceof TFile && f.extension === 'md' ? f : null;
      },
    },

    // What the editor extensions need to know about the editor they are in.
    editor: {
      fileOf: (view) => { try { const i = view.state.field(editorInfoField, false); if (i && i.file) return i.file; } catch { /* none */ } return null; },
      activeFile: () => app.workspace.getActiveFile(),
      livePreview: (view) => { try { return !!view.state.field(editorLivePreviewField, false); } catch { return false; } },
      pane: (view) => view.dom.closest('.workspace-leaf-content'),
    },

    settings: {
      get: () => plugin.settings,
      save: () => plugin.saveSettings(),
    },

    // The project's timeline file (_timeline.json) and the wiki notes its events can have.
    timeline: {
      path: (folder) => plugin.timelinePath(folder),
      read: (folder) => plugin.readTimeline(folder),
      write: (folder, data) => plugin.writeTimeline(folder, data),
      noteIds: (projectPath) => plugin.tlNoteIds(projectPath),
      wikiEntries: (projectPath, category) => plugin.tlWikiEntries(projectPath, category),
      createWikiNote: (projectPath, opts) => plugin.createWikiNote(projectPath, opts),
      openWikiNote: (file, projectPath) => plugin.openWikiNote(file, projectPath),
      projectChapters: (projectPath) => plugin.projectChapters(projectPath),
      attachNote: (projectPath, kind, id, path) => plugin.tlAttachNote(projectPath, kind, id, path),
      open: (projectPath, sel) => plugin.openTimeline(projectPath, sel),
      edit: (projectPath, fn, create) => plugin.tlEdit(projectPath, fn, create),
      dataFor: (projectPath) => plugin.tlDataFor(projectPath),
    },

    // What the Shelf needs from the plugin: its copy and cut clipboard, the file being dragged, and the other screens it opens.
    shelf: {
      clip: () => plugin.drClip,
      setClip: (c) => { plugin.drClip = c; },
      setDragFile: (path) => { plugin.dragFile = path; },
      projectFolder: (fileOrLike) => plugin.projectFolder(fileOrLike),
      wikiCatOptions: (projectPath) => plugin.wikiCatOptions(projectPath),
      createKindFile: (folder, o) => plugin.createKindFile(folder, o),
      tlLink: (path) => (plugin.tlLinkOf ? plugin.tlLinkOf(path) : null),
      openOutline: (file) => plugin.openOutline(file),
      openCardstack: (file) => plugin.openCardstack(file),
      openManuscript: (file) => plugin.openManuscript(file),
      openCompile: (folder, only) => plugin.openCompile(folder, only),
    },

    cards: {
      histories: () => plugin.csHist || (plugin.csHist = new Map()),
    },

    // The Writing Projects screen: the other screens it opens, and a few things it asks the plugin to do.
    home: {
      setContext: (marker) => { plugin.ctxFile = marker; plugin.checkNotepadContext(); plugin.followShelf(); },
      openOutline: () => plugin.openOutline(),
      openOrganizer: () => plugin.openOrganizer(),
      openCorkboard: () => plugin.openCorkboard(),
      openWiki: (projectPath, sel) => plugin.openWiki(projectPath, sel),
      askDeleteProject: (path) => plugin.askDeleteProject(path),
      flushLog: () => plugin.flushLog(),
    },

    // A project's wiki (its story bible): categories, name hints, aliases, and linking an entry to a timeline event.
    wiki: {
      extraCats: (projectPath) => plugin.wikiExtraCats(projectPath),
      migrationPlan: (projectPath) => plugin.wikiMigrationPlan(projectPath),
      hints: (projectPath) => plugin.wikiHints(projectPath),
      hideHint: (projectPath, name) => plugin.wikiHideHint(projectPath, name),
      newEntry: (projectPath, cat, done) => plugin.newWikiEntry(projectPath, cat, done),
      addCat: (projectPath, key) => plugin.wikiAddCat(projectPath, key),
      dropCat: (projectPath, key) => plugin.wikiDropCat(projectPath, key),
      addNameAliases: (file, cat) => plugin.wikiAddNameAliases(file, cat),
      addNameAliasesAll: (projectPath) => plugin.wikiAddNameAliasesAll(projectPath),
      linkEvent: (file, patch, projectPath) => plugin.wikiLinkEvent(file, patch, projectPath),
      eventOf: (file, projectPath) => plugin.wikiEventOf(file, projectPath),
      namesOf: (file) => plugin.wikiNamesOf(file),
      applyPlan: (plan) => plugin.wikiApplyPlan(plan),
      undoPlan: (done) => plugin.wikiUndoPlan(done),
    },

    // Citations: the sources, and putting a citation in the text.
    cite: {
      all: () => plugin.citeAll(),
      loaded: () => plugin.zot.loaded,
      usesZotero: () => plugin.citeUsesZotero(),
      sync: (full) => plugin.zotSync(full),
      zotGet: (path) => plugin.zotGet(path),
      keys: () => plugin.zot.byKey.keys(),
      keyOf: (it) => plugin.citeKeyOf(it),
      item: (key) => plugin.citeItem(key),
      source: () => plugin.citeSrc(),
      insert: (target, list, narrative, locs) => plugin.insertCite(target, list, narrative, locs),
      openFromActive: () => { const ae = app.workspace.activeEditor; return plugin.openCite((ae && ae.editor) || null); },
      styleFor: (pf) => plugin.citeStyleFor(pf),
      setStyle: (pf, id) => plugin.setCiteStyle(pf, id),
      reload: (quiet) => plugin.citeReload(quiet),
      // Where the sources come from, for the Sources window.
      config: () => ({ source: plugin.citeSrc(), file: String(plugin.settings.cite.file || ''), zotero: plugin.zot.items.length, fileCount: plugin.zot.file.length }),
      setSource: async (v) => { plugin.settings.cite.source = v; await plugin.saveSettings(); plugin.zotIndex(); plugin.updateStatus(); },
      setFile: async (path) => { plugin.settings.cite.file = path; await plugin.saveSettings(); },
      loadFile: async () => { const r = await plugin.refLoad(); plugin.updateStatus(); return r; },
      errorText: (err) => plugin.zotErrorText(err),
      target: () => plugin.citeTarget(null),
      projectFile: (file) => plugin.citeProjectFile(file),
      ranges: (text) => plugin.citeRanges(text),
      hoverAt: (el) => plugin.citeHoverAt(el),
      keyFixer: (el) => citeKeyFixer(el),
    },

    // The project's outline note and what it drives (chapter order and numbers).
    outline: {
      find: (folder) => plugin.findOutlines(folder),
      create: (folder) => plugin.createOutline(folder),
      openRaw: (file) => plugin.openRaw(file),
      syncOrder: (file) => plugin.syncOutlineOrder(file),
      syncNumbers: (file) => plugin.syncChapterNumbers(file),
      chapterHome: (folder) => plugin.chapterHome(folder),
      chaptersFolder: (folder) => plugin.chaptersFolder(folder),
      newChapterFolder: (folder) => plugin.newChapterFolder(folder),
      // Undo and redo lists per outline note, kept for the session.
      histories: () => plugin.olHist || (plugin.olHist = new Map()),
    },

    notepad: {
      read: () => plugin.notepadRead(),
      update: (fn) => plugin.notepadUpdate(fn),
      file: () => plugin.notepadFile(),
      label: () => plugin.notepadLabel(),
      researchFile: () => plugin.researchFile(),
      setResearch: (f) => plugin.setResearch(f),
      jumpToPassage: (c) => plugin.jumpToPassage(c),
      insertIntoNote: (text) => plugin.insertIntoNote(text),
      overlay: () => plugin.spOverlay,
      renderAll: () => plugin.notepadUIs().forEach((u) => u.render()),
      send: (text) => plugin.sendToNotepad(text),
      scrollMemory: () => { if (!plugin.rsScroll) plugin.rsScroll = {}; return plugin.rsScroll; },
    },
  };
  // Replace in project lives in the core; it works through the rest of this host.
  host.sw = createSharedWikis(host);
  host.replace = createReplace(host);
  host.pf = createProjectFiles(host);
  host.nt = createNoteTrash(host);
  host.pc = createProjectCreate(host);
  host.cb = createCiteBook(host);
  return host;
}

module.exports = { createHost };
