const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('photoPicker', {
  open: () => ipcRenderer.invoke('photos:pick'),
  read: (id, index) => ipcRenderer.invoke('photos:read', id, index),
  release: id => ipcRenderer.invoke('photos:release', id),
});
