'use strict';
// The only door from the page to the computer: the library calls, and nothing else.
const { contextBridge, ipcRenderer } = require('electron');

const call = (method) => (...args) => ipcRenderer.invoke('library:call', method, args);
const io = {};
for (const method of ['stat', 'scan', 'read', 'readBinary', 'write', 'create', 'mkdir', 'rename', 'remove', 'trash', 'list']) io[method] = call(method);

contextBridge.exposeInMainWorld('library', {
  io,
  current: () => ipcRenderer.invoke('library:current'),
  choose: () => ipcRenderer.invoke('library:choose'),
  onChanged: (fn) => { ipcRenderer.on('library:changed', (e, paths) => fn(paths)); },
});
