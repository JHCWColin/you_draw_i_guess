const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('game', {
  puzzleImages: () => ipcRenderer.invoke('puzzle:images'),
  readProgress: mode => ipcRenderer.invoke('game-progress:read', mode),
  saveProgress: (mode, state) => ipcRenderer.sendSync('game-progress:save', mode, state),
  musicTracks: () => ipcRenderer.invoke('music:list'),
  finishTrack: (url, round) => ipcRenderer.send('music:finish', url, round),
  musicDetails: url => ipcRenderer.invoke('music:details', url),
  programMedia: key => ipcRenderer.invoke('program:media', key),
  questions: game => ipcRenderer.invoke('questions:list', game),
  photos: () => ipcRenderer.invoke('photos:list'),
  saveClips: selection => ipcRenderer.invoke('photos:save', selection),
  diagnostics: () => ipcRenderer.invoke('diagnostics:status'),
  mediaSelfTest: () => ipcRenderer.invoke('diagnostics:media-test'),
  resetProgress: () => ipcRenderer.invoke('diagnostics:reset-progress'),
  quit: () => ipcRenderer.invoke('app:quit'),
  setAmbientMode: enabled => ipcRenderer.send('ambient:mode', enabled === true),
});
