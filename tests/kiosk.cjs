'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { setTimeout: sleep } = require('node:timers/promises');
const root = process.env.KIOSK_TEST_APP || path.resolve(__dirname, '..');
const listImages = require(path.join(root, 'puzzle/images.cjs'));
const musicLibrary = require(path.join(root, 'tracks.cjs'));
const tempMusic = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosk-music-'));

app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

async function test() {
  require(path.join(root, 'setup-roster.cjs'))();
  const saveDir = path.join(tempMusic, 'game-progress');
  require(path.join(root, 'game-progress.cjs'))(ipcMain, saveDir);
  ipcMain.handle('puzzle:images', listImages);
  const questionFile = path.join(tempMusic, '题库.json');
  const row = (题目类型, 题目原文) => ({题目类型, 题目原文});
  fs.writeFileSync(questionFile, JSON.stringify({
    你画我猜: [row('成语','画蛇添足'), row('地理现象','日食')],
    你演我猜: [row('生物概念','食物链'), row('成语','掩耳盗铃')],
  }));
  ipcMain.handle('questions:list', require(path.join(root, 'questions.cjs'))(questionFile));
  const photoDir = path.join(tempMusic, 'photos');
  fs.mkdirSync(photoDir);
  const library = require(path.join(root, 'photos.cjs'))(photoDir);
  ipcMain.handle('photos:list', library.list);
  ipcMain.handle('photos:save', (_, data) => library.save(data));
  ipcMain.handle('diagnostics:status', () => null);
  const progress = path.join(tempMusic, 'music-progress.json');
  // Keep the fixture sequence deterministic, including the unreadable first file.
  const tracks = musicLibrary(tempMusic, progress, () => .999);
  ipcMain.handle('music:list', tracks.list);
  ipcMain.on('music:finish', (_, url, round) => tracks.finish(url, round));
  ipcMain.handle('music:details', (_, url) => tracks.details(url));
  const resolveMedia = require(path.join(root, 'programs.cjs'));
  const opening = resolveMedia(process.env.KIOSK_PROGRAMS || path.join(root, 'programs'));
  const fixture = resolveMedia(tempMusic);
  ipcMain.handle('program:media', (event, key) => (['0', '0-ding', '-', '2'].includes(key) ? opening : fixture)(event, key));
  const theme = path.join(process.env.KIOSK_PROGRAMS || path.join(root, 'programs'), 'fangxing.m4a');
  const hasTheme = fs.existsSync(theme);
  if (hasTheme) fs.copyFileSync(theme, path.join(tempMusic, 'fangxing.m4a'));
  const win = new BrowserWindow({
    show: false, width: 1280, height: 720, frame: false,
    webPreferences: {
      preload: path.join(root, 'preload.cjs'),
      autoplayPolicy: 'no-user-gesture-required',
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      offscreen: true, backgroundThrottling: false,
    },
  });
  const web = win.webContents;
  const errors = [];
  web.on('console-message', ({ level, message }) => {
    if (level === 'error') {
      errors.push(message);
      console.error(web.getURL(), message);
    }
  });
  await win.loadFile(path.join(root, 'gala.html'));
  web.debugger.attach('1.3');
  const run = code => web.executeJavaScript(code, true);
  const state = async expected => {
    if (expected === 'select') await until("stage.dataset.state !== 'question-loading'");
    assert.equal(await run('stage.dataset.state'), expected);
  };
  const content = id => run(`document.getElementById("${id}").textContent`);
  const click = id => run(`document.getElementById("${id}").click()`);
  const key = async (key, code = '') => {
    for (const type of ['keyDown', 'keyUp']) {
      const ctrl = key === 'Ctrl+Enter';
      await web.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: ctrl ? 'Enter' : key, code, modifiers: ctrl ? 2 : 0 });
    }
  };
  const until = async (condition, timeout = 5000) => {
    const limit = Date.now() + timeout;
    while (!await run(condition)) {
      if (Date.now() >= limit) {
        const actual = await run(`JSON.stringify({
          page: location.pathname,
          state: document.querySelector('#stage')?.dataset.state,
          notice: document.querySelector('#question-notice, #status')?.textContent,
        })`);
        assert.fail(`Timeout: ${condition} actual ${actual}`);
      }
      await sleep(50);
    }
  };
  const navigate = async (keyName, expected, code) => {
    const loaded = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Navigation failed: ' + keyName)), 5000);
      web.once('did-finish-load', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    await key(keyName, code);
    await loaded;
    if (expected === 'puzzle') await until('!startButton.disabled', 20000);
    else if (expected === 'playing') await until("phase === 'playing'", 20000);
    else if (expected === 'prepare') await until("choices.size > 0", 20000);
    else if (expected === 'diagnostics') assert.match(web.getURL(), /\/diagnostics\.html$/);
    else if (expected === 'menu') assert.match(web.getURL(), /\/index\.html$/);
    else await until(`stage.dataset.state === '${expected}'`);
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

  await until('winter.currentTime > 1.8', 12000);
  await state('gala');
  if (hasTheme) {
    await until("document.querySelector('audio').volume === 1 && !document.querySelector('audio').paused");
    await run("document.querySelector('audio').currentTime = document.querySelector('audio').duration - .25");
    await until("document.querySelector('audio').currentTime < 1 && !document.querySelector('audio').paused");
  }
  assert.ok(await run('winter.muted && winter.loop && !winter.paused && back.hidden'));
  await snap('gala');
  for (const [shortcut, code] of [['0', 'Digit0'], ['-', 'Minus']]) {
    if (!await opening(null, shortcut)) continue;
    if (shortcut === '-') await run('movie.muted = true; movie.volume = .25');
    await key(shortcut, code);
    await until("stage.dataset.state === 'video' && movie.currentTime > .1", 15000);
    assert.ok(await run("movie.videoWidth === 3840 && movie.videoHeight === 2160 && startMovie.hidden && winter.paused"));
    assert.ok(await run(`movie.src.endsWith('/${shortcut}.mp4') && !movie.muted && movie.volume === 1 && movie.clientWidth === innerWidth && movie.clientHeight === innerHeight`));
    await until("getComputedStyle(stage).opacity === '1'");
    if (hasTheme) await until("document.querySelector('audio').paused");
    await key(' ');
    await until('movie.paused');
    await hover(420, 310);
    await hover(620, 450);
    assert.ok(await run('controls.hidden && startMovie.hidden && back.hidden && !movie.controls'));
    await key(' ');
    await until('!movie.paused');
    await hover(720, 320);
    assert.ok(await run('controls.hidden && startMovie.hidden && back.hidden'));
    if (hasTheme) await run("document.querySelector('audio').currentTime = 12; localStorage.setItem('gala.fangxing.seconds', '12')");
    await run('movie.currentTime = movie.duration - .6');
    if (shortcut === '0' && await opening(null, '0-ding')) {
      await until("stage.dataset.state === 'video' && !greeting.hidden && greetingVideo.currentTime > .1", 15000);
      assert.equal(await content('greeting-title'), '还有丁老师的迟到的视频');
      assert.ok(await run(`movie.hidden && controls.hidden && greetingVideo.src.endsWith('/0-ding.mp4') &&
        !greetingVideo.muted && greetingVideo.volume > 0 && greetingVideo.videoHeight > greetingVideo.videoWidth &&
        greetingVideo.getBoundingClientRect().top >= document.querySelector('#greeting-title').getBoundingClientRect().bottom`));
      if (hasTheme) assert.ok(await run("document.querySelector('#background-music').paused"));
      await key(' ');
      await until('greetingVideo.paused');
      await key(' ');
      await until('!greetingVideo.paused');
      await run('greetingVideo.currentTime = greetingVideo.duration - .6');
    }
    await until("stage.dataset.state === 'closing' && Number(getComputedStyle(stage).opacity) < .95", 15000);
    await until("stage.dataset.state === 'gala' && movie.hidden && !winter.paused && getComputedStyle(stage).opacity === '1'");
    if (hasTheme) await until("!document.querySelector('audio').paused && document.querySelector('audio').volume === 1");
    if (hasTheme && shortcut === '0') {
      assert.ok(await run("document.querySelector('audio').currentTime < 5 && Number(localStorage.getItem('gala.fangxing.seconds')) < 1"));
    }
    assert.ok(await run("greeting.hidden && !greetingVideo.hasAttribute('src')"));
    if (hasTheme && shortcut === '-') {
      assert.ok(await run("document.querySelector('audio').currentTime > 12"));
    }
    if (shortcut === '-') {
      assert.ok(await run('movie.muted && movie.volume === .25'));
      await run('movie.muted = false; movie.volume = 1');
      await key('-', 'Minus');
    } else await key('Insert', 'Numpad0');
    await until("stage.dataset.state === 'video' && movie.currentTime > .1", 15000);
    await key('Ctrl+Enter');
    await state('gala');
    console.log('PASS: 4K film, original volume, hidden controls, automatic return and replay', shortcut);
  }
  await run('winter.currentTime = winter.duration - .3');
  await until('winter.currentTime > .05 && winter.currentTime < 1.5 && !winter.paused');
  win.setSize(1024, 768);
  await sleep(350);
  await snap('gala-4-3');
  win.setSize(1280, 720);
  await navigate('9', 'diagnostics');
  await win.loadFile(path.join(root, 'media-probe.html'));
  if (hasTheme) {
    const localAudioUrl = await win.webContents.executeJavaScript("window.game.programMedia('fangxing')");
    assert.ok(localAudioUrl?.startsWith('file:'));
    const localAudioMetadata = await win.webContents.executeJavaScript(`(async () => {
      const audio = new Audio();
      audio.muted = true;
      audio.preload = 'metadata';
      const outcome = new Promise(resolve => {
        audio.addEventListener('loadedmetadata', () => resolve({ ready: audio.readyState, duration: audio.duration }), { once: true });
        audio.addEventListener('error', () => resolve({ error: audio.error?.code }), { once: true });
      });
      audio.src = ${JSON.stringify(localAudioUrl)};
      audio.load();
      return outcome;
    })()`);
    assert.ok(localAudioMetadata.ready >= 1, JSON.stringify(localAudioMetadata));
    console.log('PASS: muted local audio metadata loads from the file-origin probe page');
  }
  await win.loadFile(path.join(root, 'gala.html'));
  await run('clearTimeout(timer); tick(newYear - 90061000); clearTimeout(timer)');
  assert.equal(await run('clock.textContent.trim()'), '01天01时01分01秒');
  await run('clearTimeout(timer); tick(newYear)');
  assert.ok(await run("clock.hidden && caption.textContent === '新年快乐'"));
  await sleep(1600);
  await snap('midnight');
  await win.loadFile(path.join(root, 'gala.html'));
  await key('ArrowDown', 'Numpad2');
  await state('intro');
  assert.equal(await content('title'), '踩雷');
  assert.equal(await content('intro'), '接下来请欣赏刘昱灿、陈元希带来的相声');
  await sleep(1400);
  await snap('intro-2');
  assert.equal((await content('back')).trim(), '返回上一页');
  await click('back');
  await state('gala');
  await key('2');
  if (hasTheme) await until("document.querySelector('audio').paused && document.querySelector('audio').volume === 0");
  await until("stage.dataset.state === 'crosstalk' && back.hidden && !crosstalkPanel.hidden", 6500);
  assert.ok(await run(`winter.loop && winter.muted && !winter.paused &&
    getComputedStyle(winter.parentElement).visibility === 'visible' &&
    getComputedStyle(winter.parentElement).opacity === '1'`));
  await run('winter.currentTime = winter.duration - .3');
  await until('winter.currentTime > .05 && winter.currentTime < 1.5 && !winter.paused');
  if (await opening(null, '2')) {
    await until('crosstalk.readyState >= 2');
    assert.ok(await run("crosstalk.paused && crosstalk.currentTime === 0 && crosstalkToggle.classList.contains('paused')"));
    await click('crosstalk-toggle');
    await until('crosstalk.currentTime > .1');
    assert.ok(await run("crosstalkStatus.textContent === '' && getComputedStyle(crosstalkStatus).display === 'none'"));
    await key(' ');
    await until('crosstalk.paused && !winter.paused');
    await key(' ');
    await until('!crosstalk.paused');
  }
  await touch('touchStart', [{ x: 640, y: 360 }]);
  await touch('touchEnd', []);
  await until('!back.hidden');
  await click('back');
  await until("stage.dataset.state === 'gala' && !winter.paused && back.hidden");
  await key('8');
  await state('overture');
  await key('Ctrl+Enter');
  await state('gala');
  const options = ['8-伴奏', '8-原唱'];
  for (const media of options) {
    const video = process.env.KIOSK_PROGRAMS
      ? path.join(process.env.KIOSK_PROGRAMS, media + '.mp4') : path.join(root, 'gala/winter.mp4');
    fs.copyFileSync(video, path.join(tempMusic, media + '.mp4'));
    const since = Date.now();
    await key('8', 'Numpad8');
    await state('overture');
    assert.equal(await content('title'), '羌羌水越来');
    assert.equal(await content('intro'), '接下来请欣赏董顺航带来的歌曲');
    await until("stage.dataset.state === 'versions'");
    assert.ok(Date.now() - since >= 2000);
    await sleep(550);
    assert.ok(await run("movie.hidden && !movie.hasAttribute('src') && !versions.inert && document.querySelectorAll('#versions button').length === 2"));
    if (hasTheme) assert.ok(await run("document.querySelector('audio').paused"));
    await snap('versions-8');
    const point = await run(`(() => {
      const rect = document.querySelector('[data-media="${media}"]').getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await touch('touchStart', [point]);
    await touch('touchEnd', []);
    await until("stage.dataset.state === 'video' && !movie.paused && movie.currentTime > 0");
    assert.ok(await run(`decodeURI(movie.src).endsWith('/${media}.mp4') && controls.hidden && startMovie.hidden && movie.clientWidth === innerWidth && movie.clientHeight === innerHeight`));
    await key(' ', 'Space');
    await until('movie.paused && controls.hidden');
    await key(' ', 'Space');
    await until('!movie.paused');
    await run('movie.currentTime = movie.duration - .3');
    await until("stage.dataset.state === 'gala' && !winter.paused && movie.hidden && controls.hidden");
    if (hasTheme) await until("!document.querySelector('audio').paused");
    console.log('PASS: version selection, playback and automatic return for', media);
  }
  for (const [number, name] of [[3, '欢迎校长致辞！'], [5, '欢迎王主任致辞！'], [4, '打上花火'], [7, 'BEYANGDE']]) {
    const isSpeech = number === 3 || number === 5;
    if (isSpeech && hasTheme) await until("!document.querySelector('#background-music').paused && document.querySelector('#background-music').volume === 1");
    await key(String(number));
    await until("stage.dataset.state === 'intro'");
    assert.equal(await content('title'), name);
    assert.equal(await run('back.hidden'), false);
    if (isSpeech) {
      if (hasTheme) assert.ok(await run("document.querySelector('#background-music').paused && document.querySelector('#background-music').volume === 0"));
      assert.equal(await content('intro'), '接下来，让我们以热烈的掌声');
      assert.ok(await run("movie.hidden && !movie.hasAttribute('src')"));
      await key(' ');
      await state('intro');
      const speechStopped = await run("document.querySelector('audio').currentTime");
      await click('back');
      await until("stage.dataset.state === 'farewell' && Number(getComputedStyle(stage).opacity) < 1");
      await until("stage.dataset.state === 'gala' && !winter.paused && back.hidden");
      if (hasTheme) await until(`!document.querySelector('audio').paused && document.querySelector('audio').currentTime >= ${speechStopped} && document.querySelector('audio').currentTime < ${speechStopped + 2}`);
      await until("getComputedStyle(stage).opacity === '1'");
      console.log('PASS: speech announcement', number, 'farewell fade and music resume');
      continue;
    }
    const artists = { 4: '董顺航、王景弘', 7: '历承然、王睿、刘家瑞、潘峻锋、刘增瑞' };
    assert.equal(await content('intro'), '接下来请欣赏' + artists[number] + '带来的歌曲');
    if (number === 7) {
      await sleep(1100);
      await snap('intro-7');
      fs.copyFileSync(path.join(root, 'gala/winter.mp4'), path.join(tempMusic, '7.mp4'));
      await key(' ');
      await state('overture');
      await sleep(1350);
      assert.ok(await run('intro.scrollWidth <= innerWidth && intro.clientHeight < innerHeight * .08'));
      await until("stage.dataset.state === 'video' && !startMovie.hidden && movie.src.endsWith('/7.mp4')");
      await key(' ');
      await until('!movie.paused && movie.currentTime > 0');
      await key('Ctrl+Enter');
      await state('gala');
      await key('7');
      await until("stage.dataset.state === 'video' && !startMovie.hidden");
      await key('Ctrl+Enter');
      await state('gala');
      console.log('PASS: live addition of 7.mp4 and cast announcements');
      continue;
    }
    await key(' ');
    await until("stage.dataset.state === 'intro'");
    await click('back');
    await state('gala');
  }
  for (const number of ['4', '6']) {
    const video = process.env.KIOSK_PROGRAMS
      ? path.join(process.env.KIOSK_PROGRAMS, number + '.mp4') : path.join(root, 'gala/winter.mp4');
    fs.copyFileSync(video, path.join(tempMusic, number + '.MP4'));
    if (hasTheme) await until("document.querySelector('audio').volume === 1 && !document.querySelector('audio').paused");
    const since = Date.now();
    await key(number);
    await state('overture');
    await sleep(850);
    if (hasTheme) assert.ok(await run("document.querySelector('audio').volume > 0 && document.querySelector('audio').volume < 1"));
    await snap('bill-' + number);
    await until("stage.dataset.state === 'video' && movie.readyState >= 2 && !startMovie.hidden");
    assert.ok(Date.now() - since >= 2000);
    await sleep(300);
    assert.ok(await run('movie.paused && movie.currentTime === 0 && controls.hidden && back.hidden'));
    const stopped = await run("document.querySelector('audio').currentTime");
    if (hasTheme) assert.ok(await run("document.querySelector('audio').paused && document.querySelector('audio').volume === 0"));
    await snap('ready-' + number);
    assert.ok(await run('movie.clientWidth === innerWidth && movie.clientHeight === innerHeight && !movie.muted'));
    await touch('touchStart', [{ x: 640, y: 360 }]);
    await touch('touchEnd', []);
    await until('!movie.paused && movie.currentTime > 0 && startMovie.hidden && controls.hidden && back.hidden');
    await key(' ', 'Space');
    await until('movie.paused && controls.hidden && back.hidden');
    await key(' ', 'Space');
    await until('!movie.paused && controls.hidden');
    await hover(240, 340);
    await hover(250, 350);
    await until('!controls.hidden');
    await click('toggle');
    await until('movie.paused && !controls.hidden');
    await until('!back.hidden');
    await run("seek.value = 7; seek.dispatchEvent(new Event('input'))");
    await until('!movie.seeking && Math.abs(movie.currentTime - 7) < .1');
    await run('seek.focus()');
    await key('ArrowRight', 'ArrowRight');
    await key('5', 'Digit5');
    await run('toggle.focus()');
    await key('Enter', 'Enter');
    assert.ok(await run("movie.paused && movie.currentTime === 7 && stage.dataset.state === 'video'"));
    await key(' ', 'Space');
    await until('!movie.paused');
    await key(' ', 'Space');
    await until('movie.paused');
    await run('toggle.blur()');
    await snap('movie-' + number);
    await click('back');
    await until("stage.dataset.state === 'gala' && !winter.paused && movie.hidden && !movie.hasAttribute('src') && back.hidden");
    if (hasTheme) await until(`!document.querySelector('audio').paused && document.querySelector('audio').currentTime > ${stopped} && document.querySelector('audio').currentTime < ${stopped + 1} && document.querySelector('audio').volume > 0 && document.querySelector('audio').volume < 1`);
    await key(number);
    await until("stage.dataset.state === 'video' && movie.paused && !startMovie.hidden");
    await click('start-movie');
    await until("movie.currentTime > 0 && !movie.paused");
    await key(' ');
    await hover(500, 300);
    await hover(520, 300);
    await until('movie.paused && !back.hidden');
    await click('sound');
    assert.ok(await run('movie.muted'));
    await click('sound');
    await key(' ');
    await until('!movie.paused && !movie.muted');
    if (number === '4') {
      await until('controls.hidden');
      await touch('touchStart', [{ x: 640, y: 360 }]);
      await touch('touchEnd', []);
      await sleep(150);
      assert.ok(await run('controls.hidden'));
    }
    await run('movie.currentTime = movie.duration - .3');
    await until("stage.dataset.state === 'gala' && !winter.paused && movie.hidden && controls.hidden && back.hidden");
    console.log('PASS: program', number, 'manual and automatic return to gala');
  }
  if (hasTheme) await until("document.querySelector('audio').volume === 1");
  const leftAt = await run("document.querySelector('audio').currentTime");
  await navigate('1', 'menu');
  const checkpoint = await run("Number(localStorage.getItem('gala.fangxing.seconds'))");
  if (hasTheme) assert.ok(checkpoint > leftAt + .8);
  await sleep(1250);
  assert.match(web.getURL(), /\/index\.html$/);
  assert.equal(await run("document.querySelectorAll('.games li').length"), 5);
  await snap('menu');
  await touch('touchStart', [{ x: 640, y: 360 }]);
  await touch('touchEnd', []);
  await key(' ');
  await navigate('Ctrl+Enter', 'gala');
  if (hasTheme) await until(`!document.querySelector('audio').paused && document.querySelector('audio').currentTime > ${checkpoint} && document.querySelector('audio').currentTime < ${checkpoint + 1}`);
  await navigate('End', 'menu', 'Numpad1');
  win.setSize(1024, 768);
  await sleep(250);
  await snap('menu-4-3');
  win.setSize(1280, 720);
  await navigate('1', 'home');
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
  assert.ok(await run("Array.from(document.images).every(i => i.id === 'cover' ? !i.hasAttribute('src') : i.naturalWidth > 0)"));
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
  await key('2');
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
  assert.ok(await run("document.getElementById('toolbar').getBoundingClientRect().bottom === innerHeight"));
  assert.equal(await content('question'), '请答一成语');
  assert.equal(await content('recap-title'), '');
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
  const stopped = await content('clock');
  await sleep(650);
  await snap('celebration');
  await sleep(2070);
  await state('result');
  assert.equal(await moving(), true);
  assert.equal(await content('winner'), shortName);
  assert.equal(await content('by'), longName);
  assert.equal(await content('duration'), stopped);
  assert.equal((await pixel('artwork', 200, 300))[3], 255);
  await sleep(400);
  assert.equal(await content('recap-title'), '画蛇添足');
  await snap('result');
  await key(' ');
  await state('select');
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
  await snap('missed');
  await sleep(1300);
  await state('result');
  assert.equal(await content('duration'), missedTime);
  assert.equal(await content('recap-title'), '日食');
  assert.equal((await pixel('artwork', 600, 200))[3], 255);
  assert.equal(await content('winner'), '无人答对');
  await key(' ');
  assert.equal(await run("document.querySelector('.round').textContent"), '第 3 轮');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(saveDir, 'drawing.json'))),
    JSON.parse(JSON.stringify(await run('window.game.readProgress("drawing")'))));
  await navigate('Ctrl+Enter', 'menu');
  await navigate('1', 'select');
  assert.equal(await run("document.querySelector('.round').textContent"), '第 3 轮');
  await typeName(short);
  await until("stage.dataset.state === 'drawing'");
  await touch('touchStart', [{ x: 600, y: 200 }]);
  await touch('touchEnd', []);
  await key('9');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('1', 'pause');
  assert.equal((await pixel('paper', 600, 200))[3], 255);
  assert.equal(JSON.parse(fs.readFileSync(path.join(saveDir, 'drawing.json'))).round, 3);
  await navigate('Ctrl+Enter', 'menu');
  await navigate('ArrowDown', 'home', 'Numpad2');
  await sleep(1250);
  await snap('acting-home');
  assert.equal(await content('verb'), '演');
  await key(' ');
  await state('select');
  await typeName(medium);
  await key('0');
  await state('select');
  await typeName(long);
  await until("stage.dataset.state === 'acting'");
  await sleep(1150);
  assert.equal(await content('performer'), longName);
  assert.equal(await run("document.querySelector('#performance .round').textContent"), '第 1 轮');
  assert.ok(await run("['paper','tools','clock'].every(id => !document.getElementById(id).offsetWidth)"));
  assert.notEqual(await content('stage-time'), '00:00');
  assert.equal(await content('question'), '请答一生物概念');
  assert.equal(await content('recap-title'), '');
  assert.ok(await run("!document.querySelector('.sky').offsetWidth && clock.offsetLeft > innerWidth * .8 && clock.offsetTop < innerHeight * .1"));
  await snap('acting');
  await key('9');
  await state('pause');
  const pausedTime = await content('stage-time');
  await typeName(short);
  await sleep(1100);
  await state('pause');
  assert.equal(await content('stage-time'), pausedTime);
  await key('9');
  await state('acting');
  await typeName(short);
  await state('celebrating');
  await until("stage.dataset.state === 'result'");
  assert.equal(await content('winner'), shortName);
  assert.equal(await content('by'), longName);
  assert.equal(await content('duration'), await content('stage-time'));
  assert.equal(await run("document.getElementById('artwork').offsetWidth"), 0);
  await sleep(500);
  assert.equal(await content('recap-title'), '食物链');
  await snap('acting-result');
  await key(' ');
  await typeName(medium);
  await until("stage.dataset.state === 'acting'");
  await key('Enter');
  await state('missed');
  await until("stage.dataset.state === 'result'");
  assert.equal(await content('winner'), '无人答对');
  assert.equal(await run("document.querySelector('#result .round').textContent"), '第 2 轮');
  assert.equal(await content('recap-title'), '掩耳盗铃');
  await run("round = 999");
  await key(' ');
  await state('select');
  assert.equal(await run("document.querySelector('.round').textContent"), '第 1000 轮');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('2', 'select');
  assert.equal(await run("document.querySelector('.round').textContent"), '第 1000 轮');
  await typeName(short);
  await navigate('Ctrl+Enter', 'menu');
  await navigate('4', 'home');
  await sleep(1200);
  await snap('music-home');
  assert.equal(await run("document.querySelector('h1').textContent"), '听歌识曲');
  fs.writeFileSync(path.join(tempMusic, 'ignored.txt'), '');
  await key(' ');
  await until("stage.dataset.state === 'music-error'");
  assert.equal(await content('music-notice'), '还没有歌曲');
  await sleep(500);
  await snap('music-empty');
  // MPEG-1 Layer III silence, 128 kbps at 44.1 kHz, with zero side information.
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const silence = Buffer.concat(Array(450).fill(frame));
  const song = '2 测试 #50% & 第一次.现场';
  fs.writeFileSync(path.join(tempMusic, song + '.MP3'), silence);
  const tagged = require('node-id3').create({
    title: '测试歌名', artist: '甲 / 乙', album: '新年专辑', composer: '丙', textWriter: '丁',
    image: fs.readFileSync(path.join(root, 'gala/winter.jpg')),
  });
  fs.writeFileSync(path.join(tempMusic, '10 艺人 - 下一首.mp3'), Buffer.concat([tagged, silence]));
  fs.writeFileSync(path.join(tempMusic, '11 HOYO-MiX - 没有标签 - Live.mp3'), silence);
  fs.writeFileSync(path.join(tempMusic, '1 读取失败.mp3'), 'invalid audio');
  await run(`{
    const Player = window.Audio;
    window.players = [];
    window.Audio = function () {
      const player = new Player();
      players.push(player);
      return player;
    };
    void 0;
  }`);
  await key(' ');
  await until("stage.dataset.state === 'music'");
  await sleep(1150);
  assert.notEqual(await content('stage-time'), '00:00');
  assert.ok(!await run(`document.body.innerText.includes('${song}')`));
  assert.equal(await content('recap-title'), '');
  await snap('music');
  await key('9');
  await state('pause');
  await key('9');
  await until("stage.dataset.state === 'music'");
  await key('0');
  await until("stage.dataset.state === 'music'");
  assert.equal(await content('stage-time'), '00:00');
  await typeName(short);
  await state('celebrating');
  assert.equal(await content('recap-title'), '');
  assert.ok(await run('!players.at(-1).paused'));
  await until("stage.dataset.state === 'result'");
  assert.ok(await run('!players.at(-1).paused && players.at(-1).currentTime > 1'));
  assert.equal(await content('duration'), '00:00');
  assert.equal(await content('recap-title'), song);
  assert.equal(await content('winner'), shortName);
  await sleep(500);
  await snap('music-result');
  await key(' ');
  await until("stage.dataset.state === 'music'");
  await until("music.title === '测试歌名'");
  await until('players.at(-2).volume < .9 && players.at(-2).volume > .1 && players.at(-1).volume > .1 && players.at(-1).volume < .9');
  await until('players.at(-2).paused && players.at(-1).volume === 1');
  assert.equal(await content('credits'), '');
  assert.ok(await run("!document.body.innerText.includes('测试歌名') && !cover.hasAttribute('src')"));
  await key('Enter');
  await state('missed');
  assert.ok(await run('!players.at(-1).paused'));
  assert.equal(await content('recap-title'), '');
  await until("stage.dataset.state === 'result'");
  assert.ok(await run('!players.at(-1).paused && players.at(-1).currentTime > 3'));
  assert.equal(JSON.parse(fs.readFileSync(progress)).completed, 2);
  assert.equal(await content('recap-title'), '测试歌名');
  assert.match(await content('credits'), /艺人甲 \/ 乙专辑新年专辑作曲丙作词丁时长0:1/);
  await until('cover.naturalWidth > 0 && !sleeve.hidden');
  await sleep(650);
  await snap('music-tagged');
  assert.equal(JSON.parse(fs.readFileSync(path.join(saveDir, 'music.json'))).state, 'result');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('4', 'result');
  assert.equal(await content('recap-title'), '测试歌名');
  await key(' ');
  await until("stage.dataset.state === 'music'");
  assert.equal(await run('round'), 3);
  assert.equal(await run('music.title'), '没有标签 - Live');
  await sleep(1200);
  await key('9');
  const savedMusic = await run('music.snapshot().position');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('4', 'pause');
  assert.ok(Math.abs(await run('music.snapshot().position') - savedMusic) < .1);
  await key('9');
  await until("stage.dataset.state === 'music'");
  assert.equal(await run('round'), 3);
  assert.ok(await run("sleeve.hidden && !cover.hasAttribute('src') && !credits.textContent"));
  await key('Enter');
  await until("stage.dataset.state === 'result'");
  assert.equal(await content('recap-title'), '没有标签 - Live');
  assert.match(await content('credits'), /^艺人11 HOYO-MiX时长/);
  assert.ok(await run('sleeve.hidden'));
  await key(' ');
  await until("stage.dataset.state === 'music'");
  assert.equal(await run('music.title'), song);
  assert.equal(await run('round'), 4);
  await key('9');
  await state('pause');
  await key('9');
  await until("stage.dataset.state === 'music'");
  await navigate('Ctrl+Enter', 'menu');
  const sampleDir = process.env.KIOSK_PHOTOS || path.join(root,'photos');
  const names = fs.readdirSync(sampleDir).filter(n => /\.jpg$/i.test(n)).slice(0,2);
  for (const n of names) fs.copyFileSync(path.join(sampleDir,n), path.join(photoDir,n));
  await navigate('5','home');
  await key(' ');
  await until("stage.dataset.state === 'no-photos'");
  await navigate('p','prepare');
  await snap('prepare');
  assert.equal(await run('selected().length'), 0);
  await run("document.querySelector('#options button').click()");
  await click('save');
  await until('!saving');
  assert.equal((await library.list()).files[0].regions.length, 1);
  await click('next');
  await until('choices.size > 0', 20000);
  const pos = await run('(() => { const r=canvas.getBoundingClientRect(); return [r.x+r.width*.4,r.y+r.height*.4] })()');
  await touch('touchStart', [{x: pos[0],y:pos[1]}]);
  await touch('touchMove', [{x: pos[0]+60,y:pos[1]+40}]);
  await touch('touchEnd', []);
  await until('selected().length === 1');
  await click('save');
  await until('!saving');
  assert.equal((await library.list()).files[1].regions[0].label,'自选');
  await navigate('Ctrl+Enter','menu');
  await navigate('5','home');
  await key(' ');
  await until("stage.dataset.state === 'photo'");
  await snap('photo');
  assert.equal(await content('filename'),'');
  await key('9');
  await state('pause');
  await key('9');
  await typeName(short);
  await state('revealing');
  await until("stage.dataset.state === 'photo-result'");
  const first = await content('filename');
  assert.ok(names.slice(0,2).includes(first));
  await sleep(500);
  await snap('photo-result');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('5', 'photo-result');
  assert.equal(await content('filename'), first);
  await key(' ');
  await until("stage.dataset.state === 'photo'");
  await key('Enter');
  await until("stage.dataset.state === 'photo-result'");
  assert.notEqual(await content('filename'),first);
  assert.match(await content('verdict'),/无人答对/);
  await navigate('Ctrl+Enter','menu');
  await navigate('3', 'puzzle');
  assert.equal(await run('pool.length'), (await listImages()).length);
  assert.equal(await run('document.querySelectorAll("button.exit").length'), 0);
  await key(' ');
  await until("phase === 'countdown'");
  await until("phase === 'playing'");
  const chosenFile = await run('currentPuzzle.file');
  assert.equal(await run('new Set([...drawn, ...queue]).size'), await run('pool.length'));
  await sleep(300);
  await snap('puzzle');
  assert.ok(await run('players.every(p => p.board.groups.length === currentPuzzle.columns * currentPuzzle.rows && p.timer.textContent !== "00:00.00")'));
  const points = await run(`players.map(({ board }, i) => {
    const rect = board.canvas.getBoundingClientRect();
    const group = board.groups.at(-1);
    const { column, row } = group.pieces[0];
    return { id: i + 1,
      x: rect.x + board.camera.x + (group.x + column + .5) * board.camera.scale,
      y: rect.y + board.camera.y + (group.y + (row + .5) * board.tileHeight) * board.camera.scale };
  })`);
  await touch('touchStart', points);
  await touch('touchMove', points.map(p => ({ ...p, y: p.y + 14 })));
  await until('players.every(p => p.board.drags.size === 1)');
  await touch('touchEnd', []);
  await until('players.every(p => !p.board.drags.size)');
  const boards = await run('players.map(p => p.board.snapshot())');
  await navigate('Ctrl+Enter', 'menu');
  await navigate('3', 'playing');
  assert.equal(await run('currentPuzzle.file'), chosenFile);
  assert.deepEqual(await run('players.map(p => p.board.snapshot())'), boards);
  // Align the pieces and let the normal snapping and finish callbacks decide the race.
  await run(`players.forEach(({ board }, i) => {
    for (const group of board.groups) group.x = group.y = 2;
    board.connect(board.groups[0], performance.now() + 100 * i);
  })`);
  await until("phase === 'finished'");
  assert.equal(await run('players[0].status.textContent'), '获胜');
  const before = await run('({ queue, drawn })');
  assert.ok(await run(`(() => {
    const pending = queue.slice(), picked = drawn.slice();
    for (let i = 0; i < pending.length; i++) {
      const topic = nextPuzzle();
      if (topic.file !== pending[i] || drawn.includes(topic.file)) return false;
      drawn.push(queue.shift());
    }
    const all = new Set(drawn);
    const next = nextPuzzle();
    const passed = all.size === pool.length && queue[0] === next.file && drawn.length === 0
      && queue.length === pool.length && (pool.length === 1 || next.file !== pending.at(-1));
    queue = pending;
    drawn = picked;
    return passed;
  })()`));
  assert.deepEqual(await run('({ queue, drawn })'), before);
  await click('reset');
  assert.equal(await run('phase'), 'ready');
  await click('start');
  await navigate('Ctrl+Enter', 'menu');
  assert.equal(win.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log('PASS: gala, countdown, looping, announcements, video, keyboard navigation, drawing, acting, MP3 playback, photo detection, crop, reveal, touch and puzzle race');
}

app.whenReady().then(test).finally(() => {
  fs.rmSync(tempMusic, { recursive: true, force: true, maxRetries: 3 });
}).then(() => app.exit(0), error => {
  console.error(error);
  app.exit(1);
});
