'use strict';
// The planning screens: the core's Outline, Organizer, Corkboard, Wiki and Timeline, the Writing history, and the board and PDF viewer, each in a tab of its own, one per kind.
// Opened for another book, the same tab turns to that book. It is drawn again when brought forward and after
// files change, but never under a box being typed in.
const { OutlineUI } = require('../../core/src/ui/outline');
const { OrganizerUI } = require('../../core/src/ui/organizer');
const { CorkboardUI } = require('../../core/src/ui/corkboard');
const { WikiUI } = require('../../core/src/ui/wiki');
const { TimelineUI } = require('../../core/src/ui/timeline');
const { HistoryUI } = require('../../core/src/ui/history');
const { BoardUI } = require('../../core/src/ui/board');
const { PdfUI } = require('./pdf-view');

const KINDS = {
  outline: { title: 'Outline', UI: OutlineUI },
  organizer: { title: 'Organizer', UI: OrganizerUI },
  corkboard: { title: 'Corkboard', UI: CorkboardUI },
  wiki: { title: 'Wiki', UI: WikiUI },
  timeline: { title: 'Timeline', UI: TimelineUI },
  history: { title: 'Writing history', UI: HistoryUI },
  board: { title: 'Board', UI: BoardUI },
  pdf: { title: 'PDF', UI: PdfUI },
};

function createScreens({ host, tabs, win }) {
  const open = new Map();   // kind -> the tab's view
  let timer = null;

  // The Wiki always has its text box, so there it is the cursor that tells.
  const typing = (view) => !!view.el.querySelector(view.kind === 'wiki' ? 'textarea:focus, input:focus' : view.kind === 'history' ? 'select:focus' : 'textarea, .wr-og-edit, .wr-ol-titleinput');
  const draw = (view) => Promise.resolve(view.ui.draw()).catch((e) => console.error(e));

  function make(kind) {
    const { title, UI } = KINDS[kind];
    const el = createDiv({ cls: 'wd-screen' });
    const view = { kind, title, el, ui: null, book: '' };
    const cls = { outline: 'wr-og-view wr-ol-view', wiki: 'wr-wk', timeline: 'wr-tl', history: 'wr-hi-view', board: 'wr-bd', pdf: 'wd-pdf' }[kind];
    view.ui = new UI(host, el.createDiv(cls ? { cls } : {}));
    // The Wiki keeps what is typed in an entry for a moment before writing it.
    if (kind === 'wiki') view.flush = () => view.ui.flushBody().catch((e) => console.error(e));
    if (view.ui.start) view.ui.start();
    // A card's text is written when the writer leaves it, or here.
    if (kind === 'board') view.flush = () => view.ui.commit().catch((e) => console.error(e));
    // The Timeline saves a moment after a change, and reads its file again when brought forward.
    if (kind === 'timeline') view.flush = () => view.ui.flush().catch((e) => console.error(e));
    view.shown = kind === 'timeline' ? () => view.ui.flush().then(() => view.ui.load()).catch((e) => console.error(e)) : () => draw(view);
    view.closed = () => { open.delete(kind); if (view.ui.dispose) view.ui.dispose(); };
    return view;
  }

  // file: for the Outline, which of the book's outline notes; for the Wiki, the entry. sel: the Timeline's event.
  async function show(kind, book, file, sel) {
    let view = open.get(kind);
    if (!view) { view = make(kind); open.set(kind, view); }
    const ui = view.ui;
    if (kind === 'wiki') {
      // file: the entry to show.
      if (view.flush) await view.flush();
      if (view.book !== book) { ui.sel = null; ui.q = ''; ui.curCat = ''; ui.hints = null; ui.collapsed.clear(); }
      view.book = ui.projectPath = book;
      if (file) ui.sel = file.path;
    } else if (kind === 'timeline') {
      await view.flush();
      if (view.book !== book) { ui.sel = null; ui.calKey = null; ui.relPick = []; ui.data = null; }
      view.book = ui.projectPath = book;
      if (sel) { ui.sel = sel; ui._reveal = true; }
    } else if (kind === 'board' || kind === 'pdf') {
      // file: the .canvas or PDF to show.
      if (view.flush) await view.flush();
      view.book = book;
      ui.file = file;
      view.title = file.basename;
    } else if (kind === 'history') {
      // Outside any book: all the writing. The book chosen in the screen's own list stays until another one opens it.
      if (view.book !== book || !ui.manual) { view.book = book; ui.scope = book || 'all'; ui.manual = true; }
    } else if (view.book !== book) {
      view.book = book;
      ui.scope = book; ui.manual = true;
      if (kind === 'outline') { ui.filePath = null; ui.cur = null; }
      else { ui.sel.clear(); ui.cwd = null; }
    }
    if (kind === 'outline' && file) ui.filePath = file.path;
    tabs.openView(view);
  }

  // Something changed on disk: draw the one in front again, once it has been quiet for a moment.
  // The open timeline of a book, so an edit from elsewhere lands on what it holds and not under it.
  function timelineTab(book) { const view = open.get('timeline'); return view && view.book === book && view.ui.data ? view.ui : null; }

  // One file was written: the Timeline reads its own again, also while another tab is in front.
  function fileChanged(file) {
    const view = open.get('timeline');
    if (view) Promise.resolve(view.ui.onFileModified(file)).catch((e) => console.error(e));
  }

  function changed() {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => { const view = tabs.activeView(); if (view && view.kind !== 'timeline' && !view.ui.busy && !typing(view)) draw(view); }, 500);
  }

  return { show, changed, fileChanged, timelineTab };
}

module.exports = { createScreens };
