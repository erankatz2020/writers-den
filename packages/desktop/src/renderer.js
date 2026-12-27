'use strict';
// The window's own script, bundled by scripts/build-desktop.js: the library folder, its notes, and the tabs.
const { installDomHelpers } = require('./dom-helpers');
const { followSystemPaper } = require('./paper');
const { createVault } = require('./vault');
const { createTabs } = require('./tabs');
const { createFileList } = require('./file-list');

installDomHelpers(window);
followSystemPaper(window);

const page = document.body.createDiv({ cls: 'wd-app' });
let vault = null, tabs = null, list = null;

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
  if (tabs) tabs.destroy();
  tabs = null;
  message('Reading ' + folder.name + '…');
  const next = createVault(window.library.io(folder.path));
  vault = next;
  await next.load();
  page.empty();
  const side = page.createDiv({ cls: 'wd-side' }), main = page.createDiv({ cls: 'wd-main' });
  tabs = createTabs(main, next, { onActive: (file) => list && list.select(file) });
  list = createFileList(side, next, { folder, choose, open: (file) => tabs.open(file).catch((e) => window.alert('The note could not be opened: ' + e.message)) });
  let pending = false;
  next.files.onChange((type) => {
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
