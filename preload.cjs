const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('game', {
  readQuestions: () => ipcRenderer.invoke('read-questions'),
});
