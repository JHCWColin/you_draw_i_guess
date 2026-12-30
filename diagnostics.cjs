'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { open } = require('node:fs/promises');
const { fileURLToPath } = require('node:url');

const PROGRAM_KEYS = ['0', '0-ding', '-', '2', '4', '6', '7', '8-伴奏', '8-原唱'];
const LFS_POINTER = 'version https://git-lfs.github.com/spec/';

async function readyFile(file) {
  try {
    const info = await fs.stat(file);
    if (info.size < 128) return false;
    const handle = await open(file, 'r');
    try {
      const header = Buffer.alloc(Math.min(LFS_POINTER.length, info.size));
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      return header.subarray(0, bytesRead).toString('utf8') !== LFS_POINTER.slice(0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
}

module.exports = function createDiagnostics({
  root,
  rosterPath,
  questionList,
  photos,
  gameMusic,
  puzzleImages,
  programMedia,
  ambient,
  gameProgressFolder,
  musicProgressPath,
  displayInfo,
  runtimeMode = '工作区启动',
}) {
  return async function loadDiagnostics() {
    const [drawing, acting, photoDeck, songs, puzzleList, ambientState, ambientPlaylist] = await Promise.all([
      questionList(null, '你画我猜').catch(() => null),
      questionList(null, '你演我猜').catch(() => null),
      photos.list().catch(() => null),
      gameMusic.list().catch(() => null),
      puzzleImages().catch(() => []),
      ambient.status().catch(() => null),
      ambient.playlist().catch(() => ({ urls: [] })),
    ]);

    let consentList = { available: false, entries: 0, names: [] };
    try {
      const content = await fs.readFile(path.join(root, 'photos', '不投屏.txt'), 'utf8');
      consentList = {
        available: true,
        names: content.split(/\r?\n/).map(line => line.split('#')[0].trim()).filter(Boolean),
      };
      consentList.entries = consentList.names.length;
    } catch (error) {
      if (error.code !== 'ENOENT') consentList = { available: false, entries: 0 };
    }

    let roster = { ready: false, readable: false, entries: 0, names: [] };
    try {
      const content = await fs.readFile(rosterPath, 'utf8');
      const entries = content.match(/^[ \t]*\[[ \t]*['"][a-z]+['"][ \t]*,/gm) ?? [];
      const names = [...content.matchAll(/\[[ \t]*['"][a-z]+['"][ \t]*,[ \t]*['"]([^'"]+)['"]/g)].map(match => match[1]);
      roster = { ready: entries.length > 0, readable: true, entries: entries.length,
        names };
    } catch { /* A broken roster does not hide the other checks. */ }

    let musicProgress = { present: false, readable: false };
    try {
      const saved = JSON.parse(await fs.readFile(musicProgressPath, 'utf8'));
      musicProgress = {
        present: true,
        readable: Array.isArray(saved.order) && typeof saved.next === 'string' &&
          saved.order.includes(saved.next) && Number.isSafeInteger(saved.completed),
      };
    } catch (error) {
      if (error.code !== 'ENOENT') musicProgress = { present: true, readable: false };
    }

    const savedGames = [];
    const invalidGames = [];
    if (gameProgressFolder) {
      for (const mode of ['drawing', 'acting', 'music', 'photo', 'puzzle']) {
        try {
          const saved = JSON.parse(await fs.readFile(path.join(gameProgressFolder, mode + '.json'), 'utf8'));
          (saved?.version === 1 ? savedGames : invalidGames).push(mode);
        } catch (error) {
          if (error.code !== 'ENOENT') invalidGames.push(mode);
        }
      }
    }

    const puzzleAssets = await Promise.all(puzzleList.map(async item =>
      readyFile(path.join(root, 'puzzle', 'assets', item.file))));
    const programStatus = await Promise.all(PROGRAM_KEYS.map(async key => {
      const url = await programMedia(null, key).catch(() => null);
      return { key, ready: Boolean(url && await readyFile(fileURLToPath(url))) };
    }));
    const mainTheme = await programMedia(null, 'fangxing').catch(() => null);
    const mainThemeReady = Boolean(mainTheme && await readyFile(fileURLToPath(mainTheme)));
    const backgroundAssets = await Promise.all((ambientPlaylist.urls ?? []).map(url =>
      readyFile(fileURLToPath(url))));
    const trackRows = songs?.tracks ?? [];
    const canonical = name => ({ '大海主任': '王连海', '腾翔宇': '滕翔宇' }[name] || name);
    const subjects = name => path.parse(name).name.replace(/\s*\(\d+\)$/, '').split('+').map(part => canonical(part.trim()));
    const photoNames = new Set((photoDeck?.files ?? []).flatMap(file => subjects(file.name)));
    const blockedNames = new Set(consentList.names.map(canonical));

    return {
      runtime: {
        electron: process.versions.electron,
        node: process.versions.node,
        operatingSystem: `${os.type()} ${os.release()}`,
        localTime: new Date().toLocaleString('zh-CN', { hour12: false }),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        display: displayInfo?.() ?? { width: 0, height: 0, kiosk: false },
        mode: runtimeMode,
      },
      keyboard: {
        ready: true,
        testKeys: ['数字键 0-9', '减号键', '空格', '回车', 'A-Z', 'P', 'Ctrl + Enter'],
        quitShortcut: 'Ctrl + Shift + Q',
      },
      roster,
      questions: {
        drawing: { ready: Boolean(drawing?.questions), count: drawing?.questions?.length ?? 0 },
        acting: { ready: Boolean(acting?.questions), count: acting?.questions?.length ?? 0 },
        answersHidden: true,
      },
      photos: {
        ready: Boolean(photoDeck?.fixed),
        available: photoDeck?.files?.length ?? 0,
        total: photoDeck?.total ?? 0,
        answersHidden: true,
        consentList,
        missingNames: roster.names.filter(name => !blockedNames.has(name) && !photoNames.has(name)),
      },
      musicGame: {
        ready: trackRows.length > 0,
        tracks: trackRows.length,
        fixedOrder: trackRows.length > 0 && trackRows.every(track => Number.isSafeInteger(track.number)),
        progress: musicProgress,
        answersHidden: true,
      },
      gameProgress: {
        saved: savedGames,
        invalid: invalidGames,
      },
      puzzle: {
        expected: puzzleList.length,
        available: puzzleAssets.filter(Boolean).length,
        imagesValid: puzzleAssets.length > 0 && puzzleAssets.every(Boolean),
      },
      backgroundMusic: {
        targetLufs: -35.06,
        loaded: backgroundAssets.filter(Boolean).length,
        expected: 5,
        positionMemory: Boolean(ambientState?.progressWritable),
        rememberedTrack: ambientState?.trackNumber ?? 0,
        rememberedSeconds: Math.floor(ambientState?.positionSeconds ?? 0),
        orderRemembered: Boolean(ambientState?.progressSaved),
      },
      programs: {
        mainThemeReady,
        sequence: '0、-、1-8，9 返回自检',
        media: programStatus,
        mediaReady: programStatus.filter(program => program.ready).length,
        mediaExpected: programStatus.length,
      },
      checkedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    };
  };
};
