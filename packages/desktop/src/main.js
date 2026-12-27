'use strict';
// The desktop app's main process: it opens the window. Only packages/desktop imports electron.
const path = require('path');
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const { serveLibrary } = require('./library-ipc');
const { setMenu } = require('./menu');
const { saveOnClose } = require('./save-on-close');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 640,
    minHeight: 480,
    title: "Writer's Den",
    // The paper's colour, so the window does not flash white before the page draws.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a1f18' : '#f8f1e1',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true },   // plugins: the built-in PDF viewer
  });
  saveOnClose(win);
  // The window shows the app's own page and nothing else.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  serveLibrary();
  setMenu();
  // The writer's own shortcuts, and keeping the menu quiet while a new one is pressed.
  ipcMain.on('app:keys', (e, keys) => { try { setMenu(keys); } catch (err) { console.error(err); setMenu(); } });
  ipcMain.on('app:fullscreen', (e, on) => { const win = BrowserWindow.fromWebContents(e.sender); if (win) win.setFullScreen(!!on); });
  ipcMain.on('app:record', (e, on) => e.sender.setIgnoreMenuShortcuts(!!on));
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
