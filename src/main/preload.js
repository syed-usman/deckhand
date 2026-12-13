// The only bridge between the UI and the system. Keep it small.
'use strict';

const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  createProject: (name) => ipcRenderer.invoke('projects:create', name),
  createSession: (opts) => ipcRenderer.invoke('session:create', opts),
  listThreads: () => ipcRenderer.invoke('threads:list'),
  write: (id, data) => ipcRenderer.send('session:write', id, data),
  resize: (id, cols, rows) => ipcRenderer.send('session:resize', id, cols, rows),
  kill: (id) => ipcRenderer.send('session:kill', id),
  onData: (fn) => ipcRenderer.on('session:data', (_e, id, bytes) => fn(id, bytes)),
  onExit: (fn) => ipcRenderer.on('session:exit', (_e, id, code) => fn(id, code)),
  gitSummary: (cwd) => ipcRenderer.invoke('git:summary', cwd),
  gitDiff: (cwd, file, status) => ipcRenderer.invoke('git:diff', cwd, file, status),
  gitRevert: (cwd, file, status) => ipcRenderer.invoke('git:revert', cwd, file, status),
  padStatus: () => ipcRenderer.invoke('pad:status'),
  onPad: (fn) => ipcRenderer.on('pad:state', (_e, st) => fn(st)),
  onPadStatus: (fn) => ipcRenderer.on('pad:status', (_e, st) => fn(st)),
  quit: () => ipcRenderer.send('app:quit'),
  checkClaude: () => ipcRenderer.invoke('claude:check'),
  sessionActivity: (id) => ipcRenderer.invoke('session:activity', id),
  activity: () => ipcRenderer.send('app:activity'),
  restart: (tabs) => ipcRenderer.invoke('app:restart', tabs),
  takeRestore: () => ipcRenderer.invoke('app:take-restore'),
  updateReady: () => ipcRenderer.invoke('app:update-ready'),
  toggleFullscreen: () => ipcRenderer.send('app:toggle-fullscreen'),
  openConfig: () => ipcRenderer.send('app:open-config'),
  setZoom: (f) => webFrame.setZoomFactor(Math.max(0.7, Math.min(1.6, Number(f) || 1))),
  onSessionStatus: (fn) => ipcRenderer.on('session:status', (_e, id, data) => fn(id, data)),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  writeClipboard: (text) => ipcRenderer.send('clipboard:write', String(text)),
  openUrl: (url) => ipcRenderer.send('app:open-url', String(url)),
  diag: (line) => ipcRenderer.send('diag:log', String(line).slice(0, 2000)),
  selftestDone: (report) => ipcRenderer.send('selftest:done', report),
});
