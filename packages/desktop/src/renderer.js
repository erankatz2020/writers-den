'use strict';
// The window's own script, bundled by scripts/build-desktop.js: the library folder, its notes, and the tabs.
const { installDomHelpers } = require('./dom-helpers');
const { followSystemPaper } = require('./paper');
const { createVault } = require('./vault');
const { createTabs } = require('./tabs');
const { createFileList } = require('./file-list');
const { createDesktopHost } = require('./host');
const { loadSettings } = require('./settings');
const { HomeUI } = require('../../core/src/ui/home');

installDomHelpers(window);
followSystemPaper(window);

const page = document.body.createDiv({ cls: 'wd-app' });
let vault = null, tabs = null, list = null, home = null;

function message(text) {
  page.empty();
  const box = page.createDiv({ cls: 'wd-empty' }).createDiv();
  box.createDiv({ text });
  return box;
}

function welcome() {
  message("Writer's Den").createEl('button', { cls: 'wd-open', text: 'Open library folder…' }).addEventListener('click', choose);
}

async function openLibrary(folder) {
  if (!folder) return welcome();
  if (home) home.close();
  if (tabs) tabs.destroy();
  tabs = null; home = null;
  message('Reading ' + folder.name + '…');
  const next = createVault(window.library.io(folder.path));
  vault = next;
  await next.load();
  const settings = await loadSettings(next.raw);
  page.empty();
  const side = page.createDiv({ cls: 'wd-side' }), main = page.createDiv({ cls: 'wd-main' });
  const screen = createDiv({ cls: 'wr-home wd-home' });
  const openNote = (file) => tabs.open(file).catch((e) => window.alert('The note could not be opened: ' + e.message));
  const host = createDesktopHost({ vault: next, settings, doc: document, app: {
    openNote,
    showBook: (path) => { tabs.goHome(); home.projectTo(path); },
    currentProject: () => home.projectPath,
    closeUnder: (inside) => tabs.closeUnder(inside),
  } });
  home = new HomeUI(host, screen, {
    retitle: () => tabs.redraw(),
    openHere: openNote,
    pickUp: (file) => tabs.openAtEnd(file),
  });
  const title = () => (home && home.projectPath ? home.projectPath.split('/').pop() : 'Library');
  // The list of notes stays beside a note; the Library and the book have the page to themselves.
  let shown = null;
  tabs = createTabs(main, next, { home: { el: screen, title }, onActive: (file) => {
    side.toggle(!!file);
    if (list) list.select(file);
    if (!file && shown) home.draw();   // back from a note: the last lines and counts are new
    shown = file;
  } });
  side.toggle(false);
  list = createFileList(side, next, { folder, choose, open: openNote });
  await home.draw();
  let pending = false;
  next.files.onChange((type) => {
    if (tabs && vault === next && tabs.onHome()) home.later();
    if (pending || type === 'modify') return;
    pending = true;
    setTimeout(() => { pending = false; if (vault === next) list.draw(); }, 50);
  });
}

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
  if (name === 'save') tabs.saveActive();
  if (name === 'close-tab') tabs.closeActive();
});
// The window is closing: save, then say whether everything is on disk.
window.library.onFlush(async () => {
  let ok = false;
  try { ok = !tabs || !(await tabs.flush()).length; } catch (e) { console.error(e); }
  window.library.flushed(ok);
});
window.addEventListener('blur', () => { if (tabs) tabs.flush().catch((e) => console.error(e)); });
window.library.current().then(openLibrary).catch(failed);
