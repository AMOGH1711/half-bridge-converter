'use strict';
/* Bridge between the program's page and the main process. The page sees window.desktop only; it never gets Node.js or the
   file system. */
const { contextBridge, ipcRenderer } = require('electron');
const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const send = (channel) => (...args) => ipcRenderer.send(channel, ...args);

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  loadSession: invoke('session:load'), saveSession: invoke('session:save'), loadLibrary: invoke('library:load'), saveLibrary: invoke('library:save'),
  openProject: invoke('project:open'), saveProject: invoke('project:save'),
  saveText: invoke('file:saveText'), saveBinary: invoke('file:saveBinary'), openText: invoke('file:openText'),
  openDatasheets: invoke('datasheet:open'), storeDatasheet: invoke('datasheet:store'), readDatasheet: invoke('datasheet:read'), openDatasheetFile: send('datasheet:show'),
  ask: invoke('dialog:ask'), getSettings: invoke('settings:get'), setTheme: send('settings:theme'), clearRecent: send('settings:clearRecent'), appInfo: invoke('app:info'),
  setTitle: send('win:title'), window: send('win:do'), setMenu: send('menu:set'),
  copyText: (t) => ipcRenderer.send('clipboard:write', String(t)), openExternal: (u) => ipcRenderer.send('shell:open', String(u)),
  openDataFolder: send('app:dataFolder'), pageReady: send('page:ready'), quit: send('app:quit'),
  onMenu: (cb) => { ipcRenderer.on('menu', (_e, action, arg) => cb(action, arg)); },
});
