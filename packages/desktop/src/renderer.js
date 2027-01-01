'use strict';
// The window's own script, bundled by scripts/build-desktop.js: the library folder, its notes, and the tabs.
const { installDomHelpers } = require('./dom-helpers');
const { shownName } = require('../../core/src/logic/fountain');
const { createPaper, PAPERS } = require('./paper');
const { createWritingRoom } = require('./writing-room');
const { createModes } = require('./modes');
const { createDenBar } = require('./den-bar');
const { pickTable } = require('./table-picker');
const { pageMenu } = require('./page-menu');
const { createProse } = require('./prose');
const { createSession } = require('./session');
const { createWikiNames } = require('./wiki-names');
const { createComments } = require('./comments');
const { createScripts } = require('./scripts');
const { createAddPictures } = require('./add-pictures');
const { typewriterExtension } = require('../../core/src/editor/writing-modes-extension');
const { createPopups } = require('./popups');
const { createUpdateCard } = require('./update-card');
const { openSettings } = require('./settings-window');
const { keysFor, pretty } = require('./shortcuts');
const { createVault } = require('./vault');
const { createTabs } = require('./tabs');
const { createFileList } = require('./file-list');
const { createLayout } = require('./layout');
const { createLeftSidebar } = require('./sidebar-left');
const { createRightSidebar } = require('./sidebar-right');
const { createDesktopHost } = require('./host');
const { createPdfText } = require('./pdf-text');
const { createFindPanel } = require('./find-panel');
const { createScreens } = require('./screens');
const { setIcon } = require('./icons');
const { loadSettings } = require('./settings');
const { citeExtension } = require('../../core/src/editor/cite-extension');
const { HoverCards } = require('../../core/src/ui/hover-cards');
const { isManuscriptPage } = require('../../core/src/logic/manuscript');
const { HomeUI } = require('../../core/src/ui/home');

installDomHelpers(window);
// The writing page's own look follows the paper too.
let room = null, modes = null, denBar = null, prose = null, session = null, wikiNames = null, comments = null, scripts = null, addPictures = null;
let lookButton = null;   // the moon (or sun) at the top of the window
const paper = createPaper(window, () => { if (room) room.apply(); if (lookButton) lookButton.draw(); });

const page = document.body.createDiv({ cls: 'wd-app' });
let vault = null, tabs = null, list = null, home = null, layout = null, finder = null, exportBook = null, cards = null, citeCommand = null, showSettings = null, toggleLook = null, showWriting = null, newTable = null;

// One card for the window, whichever library is open; the check at the start runs once.
const updateCard = createUpdateCard(document, { updates: window.library.updates, notice: createPopups(document, { setIcon }).notice });
let lookedForUpdate = false;

const APP = "Writer's Den";

function message(text) {
  document.title = APP;
  page.empty();
  const box = page.createDiv({ cls: 'wd-empty' }).createDiv();
  box.createDiv({ text });
  return box;
}

const pdfText = createPdfText(new URL('../dist/pdfjs/', document.baseURI).href, () => import('./pdfjs/pdf.min.mjs'));   // beside this script in dist

function welcome() {
  message(APP).createEl('button', { cls: 'wd-open', text: 'Open library folder…' }).addEventListener('click', choose);
}

async function openLibrary(folder) {
  if (!folder) return welcome();
  if (finder) finder.close();
  if (home) home.close();
  if (tabs) tabs.destroy();
  if (layout) layout.destroy();
  lookButton = null;
  tabs = null; home = null; layout = null; finder = null; exportBook = null; citeCommand = null; showSettings = null; showWriting = null; newTable = null;
  if (modes) { modes.destroy(); modes = null; }
  if (denBar) { denBar.destroy(); denBar = null; }
  if (prose) { prose.destroy(); prose = null; }
  if (wikiNames) { wikiNames.destroy(); wikiNames = null; }
  comments = null; scripts = null; addPictures = null;
  if (session) { session.destroy().catch((e) => console.error(e)); session = null; }
  if (room) { room.destroy(); room = null; }
  if (cards) { cards.dispose(); cards = null; }
  message('Reading ' + folder.name + '…');
  const io = window.library.io(folder.path);
  const next = createVault(io);
  vault = next;
  await next.load();
  const settings = await loadSettings(next.raw);
  paper.use(settings.get());
  window.library.setKeys(settings.get().keys);
  page.empty();
  const main = createDiv({ cls: 'wd-main' });
  const screen = createDiv({ cls: 'wr-home wd-home' });
  const keysOf = (command) => pretty(keysFor(settings.get().keys)[command], /Mac/.test(navigator.platform));
  layout = createLayout(page, main, { win: window, keysOf });
  const notOpened = (e) => window.alert('The note could not be opened: ' + e.message);
  const openAsText = (file) => tabs.open(file).catch(notOpened);
  // A manuscript opens as its page and a cards note as its Cardstack, whichever way they are opened; anything else is text.
  const openNote = async (file) => {
    const fm = next.files.frontmatter(file);
    try {
      if (fm && fm.type === 'cards') { await host.shelf.openCardstack(file); return; }
      if (fm && fm.type === 'manuscript' && isManuscriptPage(await next.files.cachedRead(file))) { await host.shelf.openManuscript(file); return; }
    } catch (e) { notOpened(e); return; }
    await openAsText(file);
  };
  const failedDraw = (e) => console.error(e);

  // The book the sidebars are about: that of the note in front, else the one the first tab has open. A note outside
  // every book (a shared wiki entry, a loose note) keeps the book you came from.
  let context = null, left = null, right = null, tree = null, loose = null;
  function sidebars() {
    if (!tabs || !left) return;
    const file = tabs.activeFile(), screenTab = tabs.activeView();
    if (screenTab) context = screenTab.book || null;
    else if (file) { const folder = host.project.folderOf(file); if (folder) context = folder.path; }
    else context = home.projectPath;
    if (context && !next.files.get(context)) context = null;
    document.title = APP + (context ? ' — ' + context.split('/').pop() : '');   // which book this is, in the window's title
    // Outside any book there is no tree, so the plain list of notes stands in. The Library has the page to itself.
    const listed = !context && !!file;
    tree.toggle(!!context);
    loose.toggle(listed);
    layout.show(context || '', !!context || listed, !!context || listed);
    if (context) left.draw(context, file, screenTab && screenTab.kind).catch(failedDraw);
    if (listed) list.select(file);
    if (context || listed) right.show(context);
    if (comments) comments.load().catch(failedDraw);   // the Notepad follows the book, and may have changed
    if (finder) finder.refresh();   // "This chapter" and "This book" are the ones now in front
  }

  let screens = null;
  const manuscript = () => (screens ? screens.manuscript(true) : null);   // the Manuscript page, when it is in front
  const host = createDesktopHost({ vault: next, settings, doc: document, app: {
    openNote,
    showBook: (path) => { tabs.goHome(); home.projectTo(path); },
    currentProject: () => home.projectPath,
    closeUnder: (inside) => tabs.closeUnder(inside),
    contextProject: () => context,
    activeFile: () => tabs.activeFile(),
    openAsText,
    revealInManuscript: (path, comment) => (screens ? screens.reveal(path, comment) : null),
    insert: (text) => { const page = manuscript(); return page ? page.insert(text) : tabs.insert(text); },
    openSelecting: (file, find) => tabs.openSelecting(file, find),
    redrawNotepad: () => right.refresh(),
    flush: () => tabs.flush(),
    screen: (kind, book, file, sel) => screens.show(kind, book, file, sel),
    timelineTab: (book) => (screens ? screens.timelineTab(book) : null),
    openPdf: (path) => io.openPdf(path),
    pdfText,
    printPdf: (path, pageNumbers) => io.printPdf(path, pageNumbers),
    showItem: (path) => io.showItem(path),
    zoteroGet: (url, headers) => io.zoteroGet(url, headers),
    flushLog: () => (session ? session.flush() : Promise.resolve()),
    // The note in front, or the chapter box last typed in on the Manuscript page.
    editorTarget: () => { const page = manuscript(); return page ? (page.lastTa && page.lastTa.isConnected ? page.lastTa.target() : null) : tabs ? tabs.editorTarget() : null; },
    targetName: () => { const at = tabs && tabs.frontFile(); return at ? shownName(at) : ''; },
    citingFile: () => { const page = manuscript(); return page ? page.file : tabs.activeFile(); },
    repaint: () => { if (tabs) tabs.repaint(); if (screens && screens.manuscript()) screens.manuscript().fitAll(); if (denBar) denBar.draw(); },
    hoverAt: (el) => { if (cards) cards.citeHoverAt(el); },
    pane: (view) => (tabs && !tabs.isChapter(view) ? tabs.pane : null),
    fileOf: (view) => tabs.fileOf(view),
    chapterBox: (parent, o) => tabs.chapterBox(parent, o),
  } });
  home = new HomeUI(host, screen, {
    retitle: () => { tabs.redraw(); sidebars(); },
    openFile: openNote,
    pickUp: (file) => tabs.openAtEnd(file),
  });
  const panel = createFindPanel({ host, doc: document, openSelecting: (file, find) => tabs.openSelecting(file, find), currentBook: () => (context && next.files.get(context)) || null, activeFile: () => tabs.activeFile(), flush: () => tabs.flush() });
  // Find looks in the book in front, or wider; Replace is about that book only. With text selected, they start with it.
  const search = (replacing) => {
    const book = (context && next.files.get(context)) || null;
    // A window already open keeps its own keys.
    if (document.querySelector('.modal-container')) return;
    const picked = String(window.getSelection()).trim(), typed = picked && !picked.includes('\n') ? picked : panel.query();
    if (!replacing) { panel.open(picked); return; }
    if (!book) { host.ui.notice('Open a book or a chapter first.'); return; }
    panel.close();
    host.replace.open(book, typed ? { find: typed } : undefined);
  };
  finder = { close: panel.close, refresh: panel.refresh, find: () => search(false), replace: () => search(true) };
  const findButton = createEl('button', { cls: 'wd-find-button', attr: { 'aria-label': 'Find' } });
  const findTitle = () => { const keys = keysOf('find'); findButton.title = keys ? 'Find (' + keys + ')' : 'Find'; };
  findTitle();
  setIcon(findButton, 'search');
  findButton.addEventListener('click', finder.find);
  // One click changes between the dark look and the light one; a right-click has every paper.
  const look = createEl('button', { cls: 'wd-look-button' });
  lookButton = { draw() {
    const does = paper.dark ? 'Light look' : 'Dark look', keys = keysOf('toggle-dark');
    setIcon(look, paper.dark ? 'sun' : 'moon');
    look.setAttribute('aria-label', does);
    look.title = does + (keys ? ' (' + keys + ')' : '') + '. Right-click for all the papers.';
  } };
  lookButton.draw();
  look.addEventListener('click', () => toggleLook('toggle-dark'));
  look.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    host.ui.menu(e, PAPERS.map(([id, name]) => ({ title: name, checked: (settings.get().paper || 'auto') === id, onClick: () => toggleLook('paper-' + id) })));
  });
  const tools = createSpan({ cls: 'wd-tools' });
  tools.append(look, findButton);
  const title = () => (home && home.projectPath ? home.projectPath.split('/').pop() : 'Library');
  let shown = null;
  modes = createModes({ win: window, settings, host, tabs: () => tabs, fullscreen: (on) => window.library.setFullScreen(on), written: () => (session ? session.words : 0), onChange: () => { if (denBar) denBar.draw(); } });
  prose = createProse({ win: window, settings, host, tabs: () => tabs, onChange: () => { if (denBar) denBar.draw(); } });
  session = createSession({
    win: window, settings, host, tabs: () => tabs,
    anchor: () => (denBar ? denBar.sessionButton : null),
    openLog: () => showWriting('writing-log'),
    onChange: () => { if (denBar) denBar.tick(); if (modes) modes.drawCount(); },
  });
  wikiNames = createWikiNames({ win: window, settings, host, files: next.files, tabs: () => tabs, openNote });
  comments = createComments({ host, tabs: () => tabs, page: manuscript });
  scripts = createScripts({ settings, host, tabs: () => tabs, book: () => (context && next.files.get(context)) || null, flush: () => tabs.flush(), openAtEnd: (file) => tabs.openAtEnd(file) });
  // A link to a Wiki entry in a report (who speaks) opens the entry on the Wiki screen.
  const follow = async (file, from) => {
    const note = from && next.files.get(from.path), fm = note && next.files.frontmatter(note), book = fm && fm.type === 'report' ? host.project.folderOf(note) : null;
    if (book && host.sw.entries(book.path).some((x) => x.file.path === file.path)) await host.home.openWiki(book.path, file.path);
    else await openNote(file);
  };
  addPictures = createAddPictures({ host, blocked: (e, view) => modes.blocked(e, view), choose: () => window.library.choosePictures() });
  const rightClick = pageMenu({
    pictures: addPictures,
    menu: (e, items) => host.ui.menu(e, items), notice: (text) => host.ui.notice(text), blocked: (e, view) => modes.blocked(e, view),
    more: (e, selected) => [
      { separator: true },
      ...(selected ? comments.buttons.map(([icon, title, , onClick]) => ({ title, icon, onClick })) : []),
      ...(selected ? [{ separator: true }] : []),
      { title: 'Insert picture…', icon: 'image', onClick: () => insertPicture() },
      { title: 'Insert table…', icon: 'table', onClick: () => { tabs.focus(); newTable({ left: e.clientX, top: e.clientY, bottom: e.clientY }); } },
      ...(scripts.isScript(tabs.activeFile()) ? [{ title: 'Dialogue focus…', icon: 'message-square-quote', onClick: () => scriptCommand('script-focus') }] : []),
      ...(settings.get().cite.on && host.cite.loaded() ? [{ title: 'Insert citation…', icon: 'quote', onClick: () => { tabs.focus(); citeCommand('cite'); } }] : []),
    ],
  });
  tabs = createTabs(main, next, { openNote: follow, editor: { chapterExtensions: [citeExtension(host, host.citations.editorHooks), wikiNames.extension, comments.extension, scripts.extensions, addPictures.extension, rightClick], isScript: scripts.isScript, pasteInCell: addPictures.pasteInCell, settings: () => settings.get(), menu: (e, items) => host.ui.menu(e, items), blocked: (e, view) => modes.blocked(e, view), extensions: [citeExtension(host, host.citations.editorHooks), typewriterExtension(host, { active: () => true }), ...modes.extensions, ...prose.extensions, ...session.extensions, wikiNames.extension, comments.extension, scripts.extensions, addPictures.extension, rightClick], buttons: comments.buttons, complete: [host.citations.complete, scripts.complete] }, home: { el: screen, title }, ends: Object.assign({ tools }, layout.slots), onActive: (file, screenTab) => {
    if (!file && !screenTab && shown) home.draw();   // back from a note or a screen: the last lines and counts are new
    shown = file || screenTab;
    // The tabs are still changing hands while this runs; look once they have.
    setTimeout(() => { if (modes) modes.changed(file); if (denBar) denBar.show(!!file); if (prose) prose.count(0); if (session) session.opened(file); }, 0);
    setTimeout(sidebars, 0);
  } });

  room = createWritingRoom(tabs.pane, settings, window);
  denBar = createDenBar(main, { settings, modes, prose, session, run: (name) => {
    if (name === 'cite') citeCommand(name);
    else if (name === 'insert-table') newTable(denBar.chipFor(name).getBoundingClientRect());
    else if (name === 'prose-legend') prose.legend();
    else toggleLook(name);
  }, citing: () => !!(settings.get().cite.on && host.cite.loaded()) });
  screens = createScreens({ host, tabs, win: window, session: () => session });
  const showBook = (path) => { tabs.goHome(); home.projectTo(path); };
  // A window already open keeps its own keys.
  exportBook = async (path) => { if (!document.querySelector('.modal-container')) await host.shelf.openCompile(path ? next.files.get(path) : null); };
  // The card shown over a citation. The copy of the sources is read in the background, so opening does not wait for it.
  cards = new HoverCards(host);
  cards.start();
  // The writing log (a window) and the Writing history (a tab).
  showWriting = (name) => {
    if (document.querySelector('.modal-container')) return;
    Promise.resolve(name === 'writing-log' ? host.openLog() : host.openHistory()).catch((e) => console.error(e));
  };
  // Insert Table: the size is asked for beside the button, or beside the caret.
  newTable = (at) => {
    if (document.querySelector('.modal-container')) return;
    const file = tabs.frontFile();
    if (!file) { host.ui.notice('Click in a chapter first, then insert the table.'); return; }
    pickTable(document, at || tabs.caretBox() || tabs.pane.getBoundingClientRect(), (rows, cols) => { if (tabs.frontFile() === file) tabs.insertTable(rows, cols); });
  };
  citeCommand = (name) => {
    if (document.querySelector('.modal-container')) return;
    if (name === 'cite' || name === 'cite-narrative') host.citations.open(name === 'cite-narrative').catch(failed);
    else if (name === 'cite-library') host.citations.library();
    else if (name === 'cite-style') host.citations.style();
    else if (name === 'cite-sources') host.citations.sources();
  };
  const popups = createPopups(document, { setIcon });
  // What a changed setting has to draw again at once.
  const settingChanged = (path) => {
    paper.use(settings.get());
    room.apply();
    if (path === 'keys') { window.library.setKeys(settings.get().keys); findTitle(); lookButton.draw(); }
    if (path === 'embeds') tabs.redrawEmbeds();
    if (path.startsWith('cite.')) host.citations.repaint();
    screens.changed();
    sidebars();
    if (path.startsWith('script.')) { tabs.readScripts(); tabs.repaint(); }
    if (path.startsWith('prose.')) prose.refresh();
    if (path.startsWith('wiki.')) wikiNames.refresh();
    session.refresh(path);
    denBar.draw();
  };
  showSettings = () => {
    if (document.querySelector('.modal-container')) return;
    openSettings({
      dialog: popups.dialog, settings, changed: settingChanged, mac: /Mac/.test(navigator.platform),
      recording: (on) => window.library.recordKeys(on),
      actions: { folderName: folder.name, changeFolder: () => choose().catch(failed), sources: () => host.citations.sources(), proseLegend: () => prose.legend(), checkUpdates: () => updateCard.check(true) },
    });
  };
  // The View menu's switches for the writing page.
  toggleLook = (name) => {
    const s = settings.get();
    if (name === 'toggle-band') s.frame = !s.frame;
    else if (name === 'toggle-typewriter') s.typewriter = !s.typewriter;
    else if (name === 'toggle-glow') s.glow.on = !s.glow.on;
    else if (name === 'toggle-page') s.pageLook = !s.pageLook;
    else if (name === 'toggle-zen') { modes.setZen(!modes.zen); return; }
    else if (name === 'toggle-hemingway') { modes.setForward(!modes.forward); return; }
    else if (name === 'toggle-prose') { prose.toggle(); return; }
    else if (name === 'toggle-wiki') { wikiNames.toggle(); denBar.draw(); return; }
    else if (name === 'toggle-session') { session.togglePanel(); return; }
    else if (name === 'toggle-timer') { session.toggleTimer(); return; }
    else if (name === 'toggle-dark') {
      Object.assign(s, paper.other());
      paper.use(s);
    } else if (name.startsWith('paper-')) {
      s.paper = name.slice('paper-'.length);
      paper.use(s);
    } else if (name === 'next-paper') {
      const papers = ['auto', 'lamplight', 'parchment', 'white', 'library'];
      s.paper = papers[(papers.indexOf(s.paper) + 1) % papers.length];
      paper.use(s);
    } else return;
    settings.save().catch((e) => console.error(e));
    room.apply();
    denBar.draw();
  };
  const nav = {
    exportBook: (path) => exportBook(path).catch(failed),
    open: openNote,
    book: showBook,
    library: () => showBook(null),
    bookTab: (path, name) => { showBook(path); home.bookTab = name; home.draw(); },
    manuscript: async (path) => {
      const folder = next.files.get(path), found = host.pf.findManuscripts(folder)[0];
      if (found) host.shelf.openManuscript(found);
      else await home.createKind('manuscript', folder, path);
    },
    screen: (kind, path) => screens.show(kind, path),
    sources: () => host.citations.library(),   // the list with its search; where they come from is a button in it
    log: (path) => host.openLog(path).catch((e) => console.error(e)),
    history: () => showWriting('writing-history'),
  };
  tree = layout.left.createDiv({ cls: 'wd-pane' });
  loose = layout.left.createDiv({ cls: 'wd-pane wd-side' });
  left = createLeftSidebar(tree, { host, home, nav });
  right = createRightSidebar(layout.right, { host, home, nav, head: layout.heads.right });
  list = createFileList(loose, next, { folder, choose, open: openNote });
  await home.draw();
  sidebars();
  host.citations.load().catch(failed);
  if (!lookedForUpdate && settings.get().checkUpdates !== false) { lookedForUpdate = true; updateCard.check(false); }

  // After changes on disk, draw again what shows them (a note being typed in only changes its own counts).
  let pending = 0, structure = false;
  next.files.onChange((type, file, oldPath) => {
    if (screens && vault === next) screens.fileChanged(type, file, oldPath);
    if (tabs && vault === next && tabs.onHome()) home.later();
    if (type !== 'modify') structure = true;
    clearTimeout(pending);
    pending = setTimeout(() => {
      if (vault !== next) return;
      if (structure) list.draw();
      structure = false;
      sidebars();
      screens.changed();
    }, 400);
  });
}

// Insert Picture: the computer's own window asks which.
const insertPicture = () => {
  if (document.querySelector('.modal-container')) return;
  if (!tabs.frontFile()) { createPopups(document, { setIcon }).notice('Click in a chapter first, then insert the picture.'); return; }
  tabs.insertPicture(addPictures).catch((e) => console.error(e));
};
// The Script menu. A window already open keeps its own keys.
const scriptCommand = (name) => {
  if (!document.querySelector('.modal-container')) scripts.run[name]().catch((e) => console.error(e));
};

const failed = (e) => { console.error(e); message('The library could not be opened: ' + e.message); };

// Everything is saved before the folder changes; if something cannot be, the writer deals with it first.
async function choose() {
  if (tabs && (await tabs.flush()).length) { window.alert('Some notes are not saved yet. Save or close them first.'); return; }
  const next = await window.library.choose();
  if (next) await openLibrary(next).catch(failed);
}

window.library.onChanged((paths) => { if (vault) vault.refresh(paths).catch((e) => console.error(e)); });
window.library.onCommand((name) => {
  if (name === 'open-folder') choose().catch(failed);
  if (!tabs) return;
  if (name === 'settings' && showSettings) showSettings();
  if (/^(toggle|paper)-/.test(name) && toggleLook) toggleLook(name);
  if (name === 'new-session' && session) session.newSession();
  if (name.startsWith('writing-') && showWriting) showWriting(name);
  if (comments && comments.run[name] && !document.querySelector('.modal-container')) comments.run[name]();
  if (scripts && scripts.run[name]) scriptCommand(name);
  if (name === 'save') tabs.saveActive();
  if (name === 'insert-table' && newTable) newTable();
  if (name === 'insert-picture' && addPictures) insertPicture();
  if (name.startsWith('cite') && citeCommand) citeCommand(name);
  if (name === 'export' && exportBook) exportBook().catch(failed);
  if (name === 'find' && finder) finder.find();
  if (name === 'replace' && finder) finder.replace();
  if (name === 'close-tab') tabs.closeActive();
  if (name === 'left-sidebar') layout.toggle('left');
  if (name === 'right-sidebar') layout.toggle('right');
});
// The window is closing: save, then say whether everything is on disk.
window.library.onFlush(async () => {
  let ok = false;
  try { ok = !tabs || !(await tabs.flush()).length; } catch (e) { console.error(e); }
  try { if (session) await session.flush(); } catch (e) { console.error(e); }
  window.library.flushed(ok);
});
window.addEventListener('blur', () => { if (tabs) tabs.flush().catch((e) => console.error(e)); });
window.library.current().then(openLibrary).catch(failed);
