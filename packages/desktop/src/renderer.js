'use strict';
// The window's own script, bundled by scripts/build-desktop.js. For now it opens the library folder and says what
// is in it; the screens come in later steps.
const { installDomHelpers } = require('./dom-helpers');
const { followSystemPaper } = require('./paper');
const { createVault } = require('./vault');
const { showLibrary } = require('./library-screen');

installDomHelpers(window);
followSystemPaper(window);

const page = document.body.createDiv({ cls: 'wd-empty' }).createDiv();
let vault = null, folder = null;

const draw = () => showLibrary(page, { folder, vault, choose });

async function openLibrary(next) {
  if (!next) return draw();
  folder = next;
  vault = createVault(window.library.io);
  page.empty();
  page.createDiv({ text: 'Reading ' + folder.name + '…' });
  await vault.load();
  let pending = false;
  vault.files.onChange(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; draw(); }, 50);
  });
  draw();
}

const failed = (e) => { console.error(e); page.empty(); page.createDiv({ text: 'The library could not be opened: ' + e.message }); };
function choose() { window.library.choose().then((next) => next && openLibrary(next)).catch(failed); }

window.library.onChanged((paths) => { if (vault) vault.refresh(paths).catch((e) => console.error(e)); });
window.library.current().then(openLibrary).catch(failed);
