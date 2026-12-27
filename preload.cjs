const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('game', {
  puzzleImages: () => ipcRenderer.invoke('puzzle:images'),
  musicTracks: () => ipcRenderer.invoke('music:list'),
  finishTrack: (url, round) => ipcRenderer.send('music:finish', url, round),
  musicDetails: url => ipcRenderer.invoke('music:details', url),
  programMedia: key => ipcRenderer.invoke('program:media', key),
  questions: game => ipcRenderer.invoke('questions:list', game),
  photos: () => ipcRenderer.invoke('photos:list'),
  saveClips: selection => ipcRenderer.invoke('photos:save', selection),
  diagnostics: () => ipcRenderer.invoke('diagnostics:status'),
  setAmbientMode: enabled => ipcRenderer.send('ambient:mode', enabled === true),
});
