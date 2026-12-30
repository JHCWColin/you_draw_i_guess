'use strict';
// Run with Electron against the local fixed deck. No screenshots or photo copies.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const root = process.env.KIOSK_TEST_APP || path.resolve(__dirname, '..');
const library = require(path.join(root, 'photos.cjs'))(process.env.KIOSK_PHOTOS || path.join(root, 'photos'));

function recordDraws() {
  window.draws = [];
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.drawImage;
  proto.drawImage = function(image, x, y, w, h, dx, dy, dw, dh) {
    if (this.canvas.matches('#clue, #photo, #options canvas')) {
      const iw = image.naturalWidth, ih = image.naturalHeight;
      draws.push({
        full: Math.abs(x) + Math.abs(y) + Math.abs(iw-w) + Math.abs(ih-h) < 1e-5,
        fits: dx >= -1e-5 && dy >= -1e-5 && dw + dx <= this.canvas.width + 1e-5 &&
          dh + dy <= this.canvas.height + 1e-5 && Math.abs(dw/dh - iw/ih) < 1e-5,
      });
    }
    return original.apply(this, arguments);
  };
  window.checkReveal = label => {
    const last = draws.at(-1);
    if (!last || draws[0].full || !last.full || !last.fits) throw Error('Incorrect framing: ' + label);
  };
}

async function preview() {
  while (!files.length) await new Promise(resolve => setTimeout(resolve, 50));
  for (let i = 0; i < files.length; i++) {
    draws.length = 0;
    await openPhoto(i);
    checkReveal(i + 1);
  }
  return 'PASS: complete previews ' + files.length;
}

async function game() {
  for (const winner of ['test', '']) {
    draws.length = 0;
    await photos.play();
    await photos.reveal(winner);
    while (stage.dataset.state === 'revealing') await new Promise(resolve => setTimeout(resolve, 50));
    if (stage.dataset.state !== 'photo-result') throw Error('Missing result');
    checkReveal('game');
  }
  return 'PASS: complete game reveal for both outcomes';
}

async function test() {
  const deck = await library.list();
  if (!deck.fixed || !deck.files.length) throw Error('Requires a fixed photo deck');
  ipcMain.handle('photos:list', library.list);
  const fs = require('node:fs');
  const progress = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'photo-reveal-'));
  require(path.join(root, 'game-progress.cjs'))(ipcMain, progress);
  app.on('will-quit', () => fs.rmSync(progress, { recursive: true, force: true }));
  const win = new BrowserWindow({show:false, width:1280, height:720, webPreferences:{
    preload:path.join(root,'preload.cjs'), offscreen:true, backgroundThrottling:false, partition:'photo-test',
  }});
  const run = fn => win.webContents.executeJavaScript('(' + fn.toString() + ')()');
  await win.loadFile(path.join(root,'prepare.html'));
  await run(recordDraws);
  console.log(await run(preview));
  await win.loadFile(path.join(root,'guess.html'), {hash:'photo'});
  await run(recordDraws);
  console.log(await run(game));
}
app.commandLine.appendSwitch('mute-audio');
app.whenReady().then(test).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
setTimeout(() => app.exit(2), 90000);
