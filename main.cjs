const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('node:path');
const listImages = require('./puzzle/images.cjs');
const listTracks = require('./tracks.cjs');

let kioskWindow;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => kioskWindow?.focus());
  app.whenReady().then(() => {
    require('./setup-roster.cjs')();
    Menu.setApplicationMenu(null);
    ipcMain.handle('puzzle:images', listImages);
    const root = app.isPackaged ? path.dirname(process.execPath) : __dirname;
    const photos = require('./photos.cjs')(path.join(root, 'photos'));
    ipcMain.handle('music:list', () => listTracks(path.join(root, 'music')));
    ipcMain.handle('photos:list', photos.list);
    ipcMain.handle('photos:save', (_, selection) => photos.save(selection));

    kioskWindow = new BrowserWindow({
      kiosk: true,
      show: false,
      backgroundColor: '#000000',
      title: '元旦联欢',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: false,
      },
    });

    kioskWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.control && input.shift && input.code === 'KeyQ') {
        event.preventDefault();
        app.quit();
      }
    });

    kioskWindow.once('ready-to-show', () => kioskWindow.show());
    kioskWindow.loadFile('index.html');
  });

  app.on('window-all-closed', () => app.quit());
}
