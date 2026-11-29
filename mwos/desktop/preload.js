const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mwosDesktop', {
  platform: process.platform,
  request: (request) => ipcRenderer.invoke('mwos:api', request),
});
