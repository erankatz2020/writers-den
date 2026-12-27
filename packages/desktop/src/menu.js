'use strict';
// The menu bar. Commands about notes are passed to the page.
const { app, Menu } = require('electron');

function setMenu() {
  const mac = process.platform === 'darwin';
  const send = (name) => (item, win) => { if (win) win.webContents.send('app:command', name); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open Library Folder…', accelerator: 'CmdOrCtrl+O', click: send('open-folder') },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
      { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: send('close-tab') },
      { label: 'Export Book…', accelerator: 'Shift+CmdOrCtrl+E', click: send('export') },
      { type: 'separator' },
      { label: 'Close Window', accelerator: 'Shift+CmdOrCtrl+W', role: 'close' },
      ...(mac ? [] : [{ type: 'separator' }, { role: 'quit' }]),
    ] },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' },
      { type: 'separator' },
      { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: send('find') },
      { label: 'Replace in This Book…', accelerator: 'Shift+CmdOrCtrl+H', click: send('replace') },
      { type: 'separator' },
      { label: 'Insert Citation…', accelerator: 'Shift+CmdOrCtrl+C', click: send('cite') },
      { label: 'Insert Citation: Smith (2020)…', click: send('cite-narrative') },
      { label: 'Reference Library…', click: send('cite-library') },
      { label: 'Reference Style…', click: send('cite-style') },
      { label: 'Sources…', click: send('cite-sources') },
    ] },
    // No Reload: it would throw away what is not saved yet.
    { label: 'View', submenu: [
      { label: 'Show or Hide Left Sidebar', accelerator: 'CmdOrCtrl+\\', click: send('left-sidebar') },
      { label: 'Show or Hide Right Sidebar', accelerator: 'Shift+CmdOrCtrl+\\', click: send('right-sidebar') },
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
    { role: 'windowMenu' },
  ]));
}

module.exports = { setMenu };
