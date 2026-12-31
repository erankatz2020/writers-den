'use strict';
// The only door from the page to the computer: the library calls, the menu's commands and saving before closing.
const { contextBridge, ipcRenderer } = require('electron');

const METHODS = ['stat', 'scan', 'read', 'readBinary', 'write', 'create', 'mkdir', 'rename', 'remove', 'trash', 'list', 'openPdf', 'printPdf', 'showItem', 'zoteroGet'];

contextBridge.exposeInMainWorld('library', {
  // The disk calls name the folder they are meant for, so none can land in a folder opened afterwards.
  io(folder) {
    const io = {};
    for (const method of METHODS) io[method] = (...args) => ipcRenderer.invoke('library:call', folder, method, args);
    return io;
  },
  current: () => ipcRenderer.invoke('library:current'),
  choose: () => ipcRenderer.invoke('library:choose'),
  choosePictures: () => ipcRenderer.invoke('library:pictures'),
  onChanged: (fn) => { ipcRenderer.on('library:changed', (e, paths) => fn(paths)); },
  onCommand: (fn) => { ipcRenderer.on('app:command', (e, name) => fn(name)); },
  onFlush: (fn) => { ipcRenderer.on('app:flush', () => fn()); },
  setKeys: (keys) => ipcRenderer.send('app:keys', keys),
  setFullScreen: (on) => ipcRenderer.send('app:fullscreen', on),
  recordKeys: (on) => ipcRenderer.send('app:record', on),
  updates: {
    check: (asked) => ipcRenderer.invoke('app:update-check', asked),
    skip: () => ipcRenderer.invoke('app:update-skip'),
    openPage: () => ipcRenderer.invoke('app:update-page'),
  },
  flushed: (ok) => ipcRenderer.send('app:flushed', ok),
});
