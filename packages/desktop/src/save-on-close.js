'use strict';
// A window closes only after its page has saved, or the writer has agreed to lose what could not be saved.
const { app, dialog, ipcMain } = require('electron');

let quitting = false;

function saveOnClose(win) {
  let asking = false, timer = null;
  const finish = () => { win.destroy(); if (quitting) app.quit(); };
  async function answer(ok) {
    if (!asking) return;
    asking = false;
    clearTimeout(timer);
    if (ok) return finish();
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Keep open', 'Close and lose changes'], defaultId: 0, cancelId: 0, message: 'Some changes are not saved.' });
    if (r.response === 1) finish(); else quitting = false;
  }
  const heard = (e, ok) => { if (e.sender === win.webContents) answer(ok === true); };
  ipcMain.on('app:flushed', heard);
  win.on('closed', () => ipcMain.removeListener('app:flushed', heard));
  win.on('close', (e) => {
    e.preventDefault();
    if (asking) return;
    asking = true;
    timer = setTimeout(() => answer(false), 5000);   // a page that does not answer must not trap the window
    win.webContents.send('app:flush');
  });
}

app.on('before-quit', () => { quitting = true; });

module.exports = { saveOnClose };
