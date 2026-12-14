const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webbingShare', {
  start: state => ipcRenderer.invoke('share:start', state),
  stop: () => ipcRenderer.invoke('share:stop'),
  info: () => ipcRenderer.invoke('share:info'),
  onChanged: cb => { ipcRenderer.removeAllListeners('share:changed'); ipcRenderer.on('share:changed', (_e, info) => cb(info)); },
});
