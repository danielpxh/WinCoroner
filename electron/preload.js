'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Secure bridge between the renderer and main process.
 * The renderer only ever sees this allow-listed API — no direct access to
 * Node, the filesystem, or ipcRenderer internals.
 */
contextBridge.exposeInMainWorld('coroner', {
  // settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  // runs
  runNow: () => ipcRenderer.invoke('run:start'),

  // history + reports
  getHistory: () => ipcRenderer.invoke('history:get'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  loadReport: (jsonPath) => ipcRenderer.invoke('report:load', jsonPath),

  // scheduler
  getNextFire: () => ipcRenderer.invoke('scheduler:next'),

  // shell helpers
  openPath: (p) => ipcRenderer.invoke('open:path', p),
  openFolder: (p) => ipcRenderer.invoke('open:folder', p),
  chooseExportDir: () => ipcRenderer.invoke('export:choose'),

  // platform
  platformInfo: () => ipcRenderer.invoke('platform:info'),

  // app / version
  appVersion: () => ipcRenderer.invoke('app:version'),

  // display mode + resolutions
  getResolutions: () => ipcRenderer.invoke('display:resolutions'),
  applyDisplay: (display) => ipcRenderer.invoke('display:apply', display),

  // frameless window controls
  winMinimize: () => ipcRenderer.invoke('window:minimize'),
  winMaximizeToggle: () => ipcRenderer.invoke('window:maximizeToggle'),
  winClose: () => ipcRenderer.invoke('window:close'),
  winIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),

  // events (main → renderer)
  on: (channel, cb) => {
    const allowed = [
      'log', 'run:state', 'run:progress', 'run:done', 'run:error',
      'window:state', 'display:mode'
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
