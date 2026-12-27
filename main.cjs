const { app, BrowserWindow, Menu, ipcMain, powerSaveBlocker, screen } = require('electron');
const path = require('node:path');
const listImages = require('./puzzle/images.cjs');
const musicLibrary = require('./tracks.cjs');

let kioskWindow;
let ambientWindow;
let ambientEnabled = false;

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
    const questionList = require('./questions.cjs')(questionFile);
    ipcMain.handle('questions:list', questionList);
    ipcMain.handle('photos:list', photos.list);
    ipcMain.handle('photos:save', (_, selection) => photos.save(selection));
    const ambient = require('./ambient.cjs')(
      path.join(root, 'ambient'),
      path.join(app.getPath('userData'), 'ambient-progress.json'),
    );
    ipcMain.handle('ambient:playlist', ambient.playlist);
    ipcMain.handle('ambient:advance', ambient.advance);
    ipcMain.on('ambient:save', (_, index, positionSeconds) => ambient.savePlayback(index, positionSeconds));
    ipcMain.on('ambient:mode', (_, enabled) => {
      ambientEnabled = enabled === true;
      if (ambientWindow && !ambientWindow.isDestroyed() && ambientWindow.webContents.isLoadingMainFrame() === false) {
        ambientWindow.webContents.send('ambient:mode', ambientEnabled);
      }
    });
    ipcMain.handle('diagnostics:status', require('./diagnostics.cjs')({
      root,
      rosterPath: path.join(__dirname, 'roster.js'),
      questionList,
      photos,
      gameMusic: music,
      puzzleImages: listImages,
      programMedia: require('./programs.cjs')(media),
      ambient,
      musicProgressPath: path.join(app.getPath('userData'), 'music-progress-2027.json'),
      runtimeMode: app.isPackaged ? '打包程序' : '工作区启动',
      displayInfo: () => ({
        width: screen.getPrimaryDisplay().size.width,
        height: screen.getPrimaryDisplay().size.height,
        kiosk: kioskWindow?.isKiosk() ?? false,
      }),
    }));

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

    ambientWindow = new BrowserWindow({
      width: 1,
      height: 1,
      show: false,
      focusable: false,
      skipTaskbar: true,
      webPreferences: {
        preload: path.join(__dirname, 'ambient-preload.cjs'),
        autoplayPolicy: 'no-user-gesture-required',
        backgroundThrottling: false,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: false,
      },
    });
    ambientWindow.webContents.once('did-finish-load', () => {
      ambientWindow.webContents.send('ambient:mode', ambientEnabled);
    });
    ambientWindow.loadFile(path.join(__dirname, 'ambient.html'));

    kioskWindow.once('ready-to-show', () => kioskWindow.show());
    powerSaveBlocker.start('prevent-display-sleep');
    kioskWindow.loadFile(path.join(__dirname, 'diagnostics.html'));
  });

  app.on('window-all-closed', () => app.quit());
}
