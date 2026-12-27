'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ambientService', {
  playlist: () => ipcRenderer.invoke('ambient:playlist'),
  advance: () => ipcRenderer.invoke('ambient:advance'),
  savePlayback: (index, positionSeconds) => ipcRenderer.send('ambient:save', index, positionSeconds),
  onMode: callback => ipcRenderer.on('ambient:mode', (_, enabled) => callback(Boolean(enabled))),
});
