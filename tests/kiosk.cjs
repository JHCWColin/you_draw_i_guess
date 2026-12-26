'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const readQuestions = require('../questions.cjs');

app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

async function test() {
  require('../setup-roster.cjs')();
  const questions = await readQuestions();
  assert.ok(questions?.length);
  let failLoad = false;
  ipcMain.handle('read-questions', () => failLoad ? null : readQuestions());
  const win = new BrowserWindow({
    show: false, width: 1280, height: 720, frame: false,
    webPreferences: {
      preload: path.resolve(__dirname, '../preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      offscreen: true, backgroundThrottling: false,
    },
  });
  const web = win.webContents;
  const errors = [];
  web.on('console-message', ({ level, message }) => {
    if (level === 'error') {
      errors.push(message);
      console.error(message);
    }
  });
  await win.loadFile(path.resolve(__dirname, '../index.html'));
  web.debugger.attach('1.3');
  const run = code => web.executeJavaScript(code, true);
  const state = async expected => assert.equal(await run('stage.dataset.state'), expected);
  const content = id => run(`document.getElementById("${id}").textContent`);
  const click = id => run(`document.getElementById("${id}").click()`);
  const key = async (key, code = '') => {
    for (const type of ['keyDown', 'keyUp']) {
      await web.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, code });
    }
  };
  const typeName = async name => {
    for (const letter of name) await key(letter);
  };
  const snap = async name => {
    if (!process.env.KIOSK_PREVIEWS) return;
    const image = await web.capturePage();
    fs.writeFileSync(path.join(process.env.KIOSK_PREVIEWS, name + '.png'), image.toPNG());
  };
  const touch = (type, touchPoints) =>
    web.debugger.sendCommand('Input.dispatchTouchEvent', { type, touchPoints });
  const hover = (x, y) =>
    web.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const dots = () => run(`Array.from(document.querySelectorAll('#eraser-guides .eraser-dot'), dot => {
    const r = dot.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height];
  })`);
  const pixel = (id, x, y) =>
    run(`Array.from(document.getElementById('${id}').getContext('2d').getImageData(${x},${y},1,1).data)`);

  await sleep(1250);
  await state('home');
  const entries = await run('Array.from(roster)');
  const [short, shortName] = entries.find(([code]) => code.length === 2);
  const [medium, mediumName] = entries.find(([code]) => code.length === 3);
  const [long, longName] = entries.find(([code]) => code.length === 4);
  const invalid = [...'abcdefghijklmnopqrstuvwxyz'].map(c => medium.slice(0, 2) + c)
    .find(prefix => !entries.some(([code]) => code.startsWith(prefix)));
  const moving = () => run("document.querySelector('#ribbons i').getAnimations().length > 0");
  await web.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  assert.equal(await moving(), false);
  await web.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  assert.equal(await moving(), true);
  await sleep(1150);
  assert.ok(await run('Array.from(document.images).every(i=>i.naturalWidth>0)'));
  await snap('home');
  await key(' ');
  await state('select');
  await typeName(medium.slice(0, 2));
  assert.equal(await moving(), true);
  assert.equal(await content('dots'), '●●');
  await sleep(1100);
  assert.equal(await content('dots'), '');
  await snap('select');
  await typeName(invalid);
  await state('select');
  await typeName(medium.toUpperCase());
  await state('intro');
  assert.equal(await content('artist'), mediumName);
  await key('Escape');
  await state('intro');
  await key('0');
  await state('select');
  await typeName(medium);
  await key('Insert', 'Numpad0');
  await state('select');
  await typeName(long);
  await sleep(550);
  await snap('intro');
  assert.equal(await content('artist'), longName);
  await state('intro');
  await sleep(1600);
  await state('drawing');
  assert.equal(await moving(), false);
  assert.equal(await content('clock'), '00:00');
  assert.equal(await content('answer'), '');
  assert.ok(await run("document.getElementById('toolbar').getBoundingClientRect().bottom === innerHeight"));
  await snap('drawing');
  await touch('touchStart', [{ id: 1, x: 100, y: 180 }, { id: 2, x: 100, y: 300 }]);
  await touch('touchMove', [{ id: 1, x: 350, y: 180 }, { id: 2, x: 350, y: 300 }]);
  await touch('touchEnd', []);
  assert.deepEqual(await pixel('paper', 200, 180), [255,255,255,255]);
  assert.deepEqual(await pixel('paper', 200, 300), [255,255,255,255]);
  await click('eraser');
  await hover(400, 220);
  assert.deepEqual(await dots(), [[400, 220, 48, 48]]);
  await click('thickness');
  await run("document.getElementById('size').value=64; document.getElementById('size').dispatchEvent(new Event('input'))");
  assert.equal(await run("document.getElementById('eraser-sample').getBoundingClientRect().width"), 64);
  assert.deepEqual(await dots(), [[400, 220, 64, 64]]);
  await hover(640, 700);
  assert.deepEqual(await dots(), []);
  await touch('touchStart', [{ x: 200, y: 180 }]);
  assert.deepEqual(await dots(), [[200, 180, 64, 64]]);
  await snap('eraser');
  await touch('touchMove', [{ x: 200, y: 212 }]);
  assert.deepEqual(await dots(), [[200, 212, 64, 64]]);
  await touch('touchEnd', []);
  assert.deepEqual(await dots(), []);
  assert.equal((await pixel('paper', 169, 180))[3], 0);
  assert.equal((await pixel('paper', 167, 180))[3], 255);
  assert.equal((await pixel('paper', 200, 180))[3], 0);
  await click('undo');
  assert.equal((await pixel('paper', 200, 180))[3], 255);
  await click('redo');
  assert.equal((await pixel('paper', 200, 180))[3], 0);
  await click('clear');
  assert.equal((await pixel('paper', 200, 300))[3], 255);
  await click('confirm');
  assert.equal((await pixel('paper', 200, 300))[3], 0);
  await click('undo');
  await click('fold');
  await click('fold');
  await run("document.querySelector('#colors button:nth-child(2)').click()");
  await click('thickness');
  await run("document.getElementById('size').value=28; document.getElementById('size').dispatchEvent(new Event('input'))");
  await touch('touchStart', [{ x: 500, y: 350 }]);
  await touch('touchEnd', []);
  assert.deepEqual(await pixel('paper', 500, 360), [255,82,93,255]);
  await touch('touchStart', [{ x: 500, y: 350, radiusX: 40, radiusY: 40 }]);
  assert.deepEqual(await dots(), [[500, 350, 80, 80]]);
  await touch('touchEnd', []);
  assert.equal((await pixel('paper', 500, 350))[3], 0);
  await click('undo');
  win.setSize(1024, 768);
  await sleep(250);
  assert.deepEqual(await pixel('paper', 400, 373), [255,82,93,255]);
  assert.ok(await run("document.getElementById('toolbar').offsetWidth <= innerWidth"));
  win.setSize(1280, 720);
  await sleep(1100);
  await key('F8');
  await state('drawing');
  await click('eraser');
  await hover(300, 100);
  assert.deepEqual(await dots(), [[300, 100, 64, 64]]);
  await key('9');
  await state('pause');
  assert.deepEqual(await dots(), []);
  const locked = await content('clock');
  assert.notEqual(locked, '00:00');
  await typeName(short);
  await sleep(1150);
  await state('pause');
  assert.equal(await content('clock'), locked);
  await key('PageUp', 'Numpad9');
  await state('drawing');
  await typeName(short);
  await state('celebrating');
  await typeName(medium);
  await key(' ');
  assert.equal(await content('student-name'), shortName);
  assert.equal(await content('answer'), '');
  const stopped = await content('clock');
  await sleep(650);
  await snap('celebration');
  await sleep(2070);
  await state('result');
  assert.equal(await moving(), true);
  assert.equal(await content('winner'), shortName);
  assert.equal(await content('by'), longName);
  assert.equal(await content('answer'), questions[0]);
  assert.equal(await content('duration'), stopped);
  assert.equal((await pixel('artwork', 200, 300))[3], 255);
  await sleep(400);
  await snap('result');
  await key(' ');
  await state('select');
  assert.equal(await content('answer'), '');
  assert.equal((await pixel('paper', 200, 300))[3], 0);
  await typeName(medium);
  await sleep(2150);
  await state('drawing');
  await touch('touchStart', [{ x: 600, y: 200 }]);
  await touch('touchEnd', []);
  await key('Enter');
  await state('missed');
  const missedTime = await content('clock');
  await typeName(short);
  await key(' ');
  await key('Enter');
  await sleep(1250);
  await state('missed');
  assert.equal(await content('answer'), '');
  await snap('missed');
  await sleep(1300);
  await state('result');
  assert.equal(await content('duration'), missedTime);
  assert.equal((await pixel('artwork', 600, 200))[3], 255);
  assert.equal(await content('winner'), '无人答对');
  assert.equal(await content('answer'), questions[1 % questions.length]);
  await run("questions = ['下雪天戴着红色围巾的企鹅在冰面上滑倒了']; showResult(null)");
  assert.ok(await run("document.getElementById('answer').scrollHeight <= document.getElementById('answer').clientHeight"));
  await key(' ');
  assert.match(await run("document.querySelector('.round').textContent"), /第 3 轮 · 第 1 题/);
  failLoad = true;
  await run('loadGame()');
  await state('error');
  failLoad = false;
  await key(' ');
  await sleep(200);
  await state('home');
  assert.equal(win.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('PASS: hidden Electron, keyboard, timer, touch, drawing history, recap, skip and question loading');
}

app.whenReady().then(test).then(() => app.exit(0), error => {
  console.error(error);
  app.exit(1);
});
