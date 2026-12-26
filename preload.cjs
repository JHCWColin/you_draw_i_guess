const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('game', {
  puzzleImages: () => ipcRenderer.invoke('puzzle:images'),
  musicTracks: () => ipcRenderer.invoke('music:list'),
  photos: () => ipcRenderer.invoke('photos:list'),
  saveClips: selection => ipcRenderer.invoke('photos:save', selection),
});
