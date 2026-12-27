'use strict';
// The planning screens: the core's Outline, Organizer, Corkboard and Wiki, each in a tab of its own, one per kind.
// Opened for another book, the same tab turns to that book. It is drawn again when brought forward and after
// files change, but never under a box being typed in.
const { OutlineUI } = require('../../core/src/ui/outline');
const { OrganizerUI } = require('../../core/src/ui/organizer');
const { CorkboardUI } = require('../../core/src/ui/corkboard');
const { WikiUI } = require('../../core/src/ui/wiki');

const KINDS = {
  outline: { title: 'Outline', UI: OutlineUI },
  organizer: { title: 'Organizer', UI: OrganizerUI },
  corkboard: { title: 'Corkboard', UI: CorkboardUI },
  wiki: { title: 'Wiki', UI: WikiUI },
};

function createScreens({ host, tabs, win }) {
  const open = new Map();   // kind -> the tab's view
  let timer = null;

  // The Wiki always has its text box, so there it is the cursor that tells.
  const typing = (view) => !!view.el.querySelector(view.kind === 'wiki' ? 'textarea:focus, input:focus' : 'textarea, .wr-og-edit, .wr-ol-titleinput');
  const draw = (view) => Promise.resolve(view.ui.draw()).catch((e) => console.error(e));

  function make(kind) {
    const { title, UI } = KINDS[kind];
    const el = createDiv({ cls: 'wd-screen' });
    const view = { kind, title, el, ui: null, book: '' };
    const cls = { outline: 'wr-og-view wr-ol-view', wiki: 'wr-wk' }[kind];
    view.ui = new UI(host, el.createDiv(cls ? { cls } : {}));
    // The Wiki keeps what is typed in an entry for a moment before writing it.
    if (kind === 'wiki') view.flush = () => view.ui.flushBody().catch((e) => console.error(e));
    if (view.ui.start) view.ui.start();
    view.shown = () => draw(view);
    view.closed = () => open.delete(kind);
    return view;
  }

  // file: for the Outline, which of the book's outline notes.
  async function show(kind, book, file) {
    let view = open.get(kind);
    if (!view) { view = make(kind); open.set(kind, view); }
    const ui = view.ui;
    if (kind === 'wiki') {
      // file: the entry to show.
      if (view.flush) await view.flush();
      if (view.book !== book) { ui.sel = null; ui.q = ''; ui.curCat = ''; ui.hints = null; ui.collapsed.clear(); }
      view.book = ui.projectPath = book;
      if (file) ui.sel = file.path;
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
  function changed() {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => { const view = tabs.activeView(); if (view && !typing(view)) draw(view); }, 500);
  }

  return { show, changed };
}

module.exports = { createScreens };
