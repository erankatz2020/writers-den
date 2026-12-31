'use strict';
// The menu bar. Commands about notes are passed to the page.
const { app, Menu } = require('electron');
const { keysFor } = require('./shortcuts');
const { PAPERS } = require('./paper');

function setMenu(saved) {
  const mac = process.platform === 'darwin';
  const send = (name) => (item, win) => { if (win) win.webContents.send('app:command', name); };
  const keys = keysFor(saved);
  // A command with the writer's keys for it (none when they took them away).
  const item = (label, name) => Object.assign({ label, click: send(name) }, keys[name] ? { accelerator: keys[name] } : {});
  const settings = { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('settings') };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, settings, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      item('Open Library Folder…', 'open-folder'),
      { type: 'separator' },
      item('Save', 'save'),
      item('Close Tab', 'close-tab'),
      item('Export Book…', 'export'),
      { type: 'separator' },
      { label: 'Close Window', accelerator: 'Shift+CmdOrCtrl+W', role: 'close' },
      ...(mac ? [] : [{ type: 'separator' }, settings, { role: 'quit' }]),
    ] },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' },
      { type: 'separator' },
      item('Find…', 'find'),
      item('Replace in This Book…', 'replace'),
      { type: 'separator' },
      item('Comment on Selection…', 'comment'),
      item('Add a Task About Selection…', 'comment-task'),
      item('Send Selection to Notepad', 'send-notepad'),
      { type: 'separator' },
      item('Insert Picture…', 'insert-picture'),
      item('Insert Table…', 'insert-table'),
      item('Insert Citation…', 'cite'),
      item('Insert Citation: Smith (2020)…', 'cite-narrative'),
      item('Reference Library…', 'cite-library'),
      { label: 'Reference Style…', click: send('cite-style') },
      { label: 'Sources…', click: send('cite-sources') },
    ] },
    { label: 'Script', submenu: [
      item('New Scene…', 'script-scene'),
      item('Import a Script…', 'script-import'),
      { type: 'separator' },
      item('Dialogue Focus…', 'script-focus'),
      item('Character Report', 'script-report'),
      item('One Character’s Dialogue…', 'script-dialogue'),
    ] },
    // No Reload: it would throw away what is not saved yet.
    { label: 'View', submenu: [
      item('Show or Hide Left Sidebar', 'left-sidebar'),
      item('Show or Hide Right Sidebar', 'right-sidebar'),
      { type: 'separator' },
      item('Dark or Light Look', 'toggle-dark'),
      { label: 'Paper', submenu: PAPERS.map(([id, name]) => ({ label: name, click: send('paper-' + id) })) },
      { type: 'separator' },
      item('Focus Band', 'toggle-band'),
      item('Typewriter Scrolling', 'toggle-typewriter'),
      item('Lamp Glow', 'toggle-glow'),
      item('Page Frame', 'toggle-page'),
      { type: 'separator' },
      item('Zen', 'toggle-zen'),
      item('Hemingway Mode', 'toggle-hemingway'),
      item('Prose Check', 'toggle-prose'),
      item('Wiki Names', 'toggle-wiki'),
      { type: 'separator' },
      item('Writing Session…', 'toggle-session'),
      item('Start or Pause Timer', 'toggle-timer'),
      item('New Session', 'new-session'),
      item('Writing Log…', 'writing-log'),
      item('Writing History', 'writing-history'),
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
    { role: 'windowMenu' },
  ]));
}

module.exports = { setMenu };
