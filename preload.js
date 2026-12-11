const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webbingShare', {
  start: state => ipcRenderer.invoke('share:start', state),
  stop: () => ipcRenderer.invoke('share:stop'),
});
