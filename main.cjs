const { app, BrowserWindow, Menu, ipcMain, powerSaveBlocker } = require('electron');
const path = require('node:path');
const listImages = require('./puzzle/images.cjs');
const musicLibrary = require('./tracks.cjs');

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
    const music = musicLibrary(path.join(root, 'music'), path.join(app.getPath('userData'), 'music-progress-2027.json'));
    ipcMain.handle('music:list', music.list);
    ipcMain.on('music:finish', (_, url, round) => music.finish(url, round));
    ipcMain.handle('music:details', (_, url) => music.details(url));
    // On the show computer both launchers use the folder beside the portable EXE.
    const portableMedia = path.join(__dirname, 'dist', '元旦联欢', 'programs');
    const media = !app.isPackaged && require('node:fs').existsSync(portableMedia)
      ? portableMedia : path.join(root, 'programs');
    ipcMain.handle('program:media', require('./programs.cjs')(media));
    const questionFile = path.join(path.dirname(media), '题库.json');
    ipcMain.handle('questions:list', require('./questions.cjs')(questionFile));
    ipcMain.handle('photos:list', photos.list);
    ipcMain.handle('photos:save', (_, selection) => photos.save(selection));

    kioskWindow = new BrowserWindow({
      kiosk: true,
      show: false,
      backgroundColor: '#000000',
      title: '元旦联欢',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        autoplayPolicy: 'no-user-gesture-required',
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
    powerSaveBlocker.start('prevent-display-sleep');
    kioskWindow.loadFile('gala.html');
  });

  app.on('window-all-closed', () => app.quit());
}
