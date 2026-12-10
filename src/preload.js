const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('webbing', {
  list: () => ipcRenderer.invoke('list'),
  add: (bytes, ext, title) => ipcRenderer.invoke('add', bytes, ext, title),
  update: (id, patch) => ipcRenderer.invoke('update', id, patch),
  remove: id => ipcRenderer.invoke('remove', id),
  pick: () => ipcRenderer.invoke('pick'),
  folder: () => ipcRenderer.invoke('folder'),
});
