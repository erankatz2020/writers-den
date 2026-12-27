'use strict';
// The planning screens: the core's Outline, Organizer and Corkboard, each in a tab of its own, one per kind.
// Opened for another book, the same tab turns to that book. It is drawn again when brought forward and after
// files change, but never under a box being typed in.
const { OutlineUI } = require('../../core/src/ui/outline');
const { OrganizerUI } = require('../../core/src/ui/organizer');
const { CorkboardUI } = require('../../core/src/ui/corkboard');

const KINDS = {
  outline: { title: 'Outline', UI: OutlineUI },
  organizer: { title: 'Organizer', UI: OrganizerUI },
  corkboard: { title: 'Corkboard', UI: CorkboardUI },
};

function createScreens({ host, tabs, win }) {
  const open = new Map();   // kind -> the tab's view
  let timer = null;

  const typing = (view) => !!view.el.querySelector('textarea, .wr-og-edit, .wr-ol-titleinput');
  const draw = (view) => Promise.resolve(view.ui.draw()).catch((e) => console.error(e));

  function make(kind) {
    const { title, UI } = KINDS[kind];
    const el = createDiv({ cls: 'wd-screen' });
    const view = { kind, title, el, ui: null, book: '' };
    view.ui = new UI(host, el.createDiv(kind === 'outline' ? { cls: 'wr-og-view wr-ol-view' } : {}));
    if (view.ui.start) view.ui.start();
    view.shown = () => draw(view);
    view.closed = () => open.delete(kind);
    return view;
  }

  // file: for the Outline, which of the book's outline notes.
  function show(kind, book, file) {
    let view = open.get(kind);
    if (!view) { view = make(kind); open.set(kind, view); }
    const ui = view.ui;
    if (view.book !== book) {
      view.book = book;
      ui.scope = book; ui.manual = true;
      if (kind === 'outline') { ui.filePath = null; ui.cur = null; }
      else { ui.sel.clear(); ui.cwd = null; }
    }
    if (file) ui.filePath = file.path;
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
