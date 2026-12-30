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
  app.whenReady().then(() => {
    require('./setup-roster.cjs')();
    Menu.setApplicationMenu(null);
    const gameProgressFolder = path.join(app.getPath('userData'), 'game-progress');
    const gameProgress = require('./game-progress.cjs')(ipcMain, gameProgressFolder);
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
      gameProgressFolder,
      musicProgressPath: path.join(app.getPath('userData'), 'music-progress-2027.json'),
      runtimeMode: app.isPackaged ? '打包程序' : '工作区启动',
      displayInfo: () => ({
        width: screen.getPrimaryDisplay().size.width,
        height: screen.getPrimaryDisplay().size.height,
        kiosk: kioskWindow?.isKiosk() ?? false,
      }),
    }));
    ipcMain.handle('diagnostics:reset-progress', () => {
      const games = gameProgress.reset();
      const musicCursor = music.reset();
      return { ok: games && musicCursor };
    });
    ipcMain.handle('diagnostics:media-test', async () => {
      const mediaItems = [];
      const resolveProgram = require('./programs.cjs')(media);
      for (const key of ['0', '0-ding', '-', '2', '4', '6', '7', '8-伴奏', '8-原唱']) {
        const url = await resolveProgram(null, key).catch(() => null);
        if (url) mediaItems.push({ type: key === '2' ? 'audio' : 'video', key, url });
      }
      const tracks = (await music.list().catch(() => ({ tracks: [] }))).tracks ?? [];
      mediaItems.push(...tracks.map(track => ({ type: 'audio', key: track.title || track.number, url: track.url })));
      const playlist = await ambient.playlist().catch(() => ({ urls: [] }));
      mediaItems.push(...(playlist.urls ?? []).map((url, index) => ({ type: 'audio', key: `背景音乐 ${index + 1}`, url })));
      const tester = new BrowserWindow({ show: false, width: 1, height: 1,
        webPreferences: { contextIsolation: true, sandbox: true } });
      await tester.loadFile(path.join(__dirname, 'media-probe.html'));
      const results = [];
      try {
        for (const item of mediaItems) {
          const result = await tester.webContents.executeJavaScript(`(async () => {
            const media = document.createElement(${JSON.stringify(item.type === 'video' ? 'video' : 'audio')});
            media.muted = true;
            media.preload = 'metadata';
            document.body.append(media);
            const outcome = await new Promise(resolve => {
              const timer = setTimeout(() => resolve({ ok: false, error: '读取超时' }), 10000);
              media.addEventListener('loadedmetadata', () => {
                clearTimeout(timer);
                resolve({ ok: media.readyState >= 1, duration: media.duration,
                  width: media.videoWidth || 0, height: media.videoHeight || 0 });
              }, { once: true });
              media.addEventListener('error', () => {
                clearTimeout(timer);
                resolve({ ok: false, error: media.error?.message || '媒体解码失败' });
              }, { once: true });
              media.src = ${JSON.stringify(item.url)};
              media.load();
            });
            media.remove();
            return outcome;
          })()`, true).catch(error => ({ ok: false, error: error.message }));
          results.push({ ...item, ...result });
        }
      } finally {
        tester.destroy();
      }
      return results;
    });
    ipcMain.handle('app:quit', () => app.quit());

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
