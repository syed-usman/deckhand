// The only bridge between the UI and the system. Keep it small.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  createProject: (name) => ipcRenderer.invoke('projects:create', name),
  createSession: (opts) => ipcRenderer.invoke('session:create', opts),
  write: (id, data) => ipcRenderer.send('session:write', id, data),
  resize: (id, cols, rows) => ipcRenderer.send('session:resize', id, cols, rows),
  kill: (id) => ipcRenderer.send('session:kill', id),
  onData: (fn) => ipcRenderer.on('session:data', (_e, id, bytes) => fn(id, bytes)),
  onExit: (fn) => ipcRenderer.on('session:exit', (_e, id, code) => fn(id, code)),
  quit: () => ipcRenderer.send('app:quit'),
  toggleFullscreen: () => ipcRenderer.send('app:toggle-fullscreen'),
  openConfig: () => ipcRenderer.send('app:open-config'),
  selftestDone: (report) => ipcRenderer.send('selftest:done', report),
});
