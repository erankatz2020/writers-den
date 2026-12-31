'use strict';
// The main process's answers to the page about the library folder: which folder, its files, and changes.
const fs = require('fs');
const path = require('path');
const { app, dialog, ipcMain, shell, BrowserWindow } = require('electron');
const { createLibraryFs } = require('./library-fs');
const { zoteroGet } = require('./zotero-http');

const CALLS = ['stat', 'scan', 'read', 'readBinary', 'write', 'create', 'mkdir', 'rename', 'remove', 'trash', 'list'];

// An exported page printed by the app's own browser, out of sight. It runs no scripts and goes nowhere.
async function printPdf(file, pageNumbers) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadFile(file);
    const buf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: false, preferCSSPageSize: true, displayHeaderFooter: !!pageNumbers, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;font-family:serif;color:#444"><span class="pageNumber"></span></div>' });
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } finally { win.destroy(); }
}

function serveLibrary() {
  const memory = () => path.join(app.getPath('userData'), 'library.json');
  let folder = null, disk = null, stop = null;

  const remembered = () => { try { return JSON.parse(fs.readFileSync(memory(), 'utf8')).folder; } catch { return null; } };
  const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

  function open(next) {
    if (stop) stop();
    folder = next;
    disk = createLibraryFs(folder, (full) => shell.trashItem(full));
    try {
      stop = disk.watch((paths) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send('library:changed', paths); });
    } catch (e) { stop = null; console.error('Cannot watch the library:', e.message); }
    return { path: folder, name: path.basename(folder) };
  }

  ipcMain.handle('library:current', () => {
    const last = folder || remembered();
    return last && isFolder(last) ? open(last) : null;
  });
  // Only the writer can point the app at a folder, through the computer's own window.
  ipcMain.handle('library:choose', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Open library folder', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    fs.writeFileSync(memory(), JSON.stringify({ folder: r.filePaths[0] }));
    return open(r.filePaths[0]);
  });
  // Pictures for a note, chosen in the computer's own window: only what the writer picks there is read.
  ipcMain.handle('library:pictures', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Insert picture', buttonLabel: 'Insert', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'] }] });
    return Promise.all((r.canceled ? [] : r.filePaths).map(async (p) => { const b = await fs.promises.readFile(p); return { name: path.basename(p), data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }));
  });
  ipcMain.handle('library:call', (e, wanted, method, args) => {
    if (!disk || wanted !== folder) throw new Error('That library folder is no longer open');
    // Handing a file to the computer can run it, so only a PDF goes.
    if (method === 'openPdf') return shell.openPath(disk.pdfPath(args[0])).then((failed) => { if (failed) throw new Error(failed); });
    if (method === 'zoteroGet') return zoteroGet(args[0], args[1]);
    if (method === 'showItem') return shell.showItemInFolder(disk.itemPath(args[0]));
    if (method === 'printPdf') return printPdf(disk.htmlPath(args[0]), args[1]);
    if (!CALLS.includes(method)) throw new Error('No such call: ' + method);
    return disk[method](...args);
  });
}

module.exports = { serveLibrary };
