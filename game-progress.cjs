'use strict';

const { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const MODES = ['drawing', 'acting', 'music', 'photo', 'puzzle'];

module.exports = function registerGameProgress(ipc, folder) {
  const modes = new Set(MODES);
  const latest = new Map();

  ipc.handle('game-progress:read', async (_, mode) => {
    if (!modes.has(mode)) return null;
    if (latest.has(mode)) return latest.get(mode);
    try {
      const state = JSON.parse(readFileSync(path.join(folder, mode + '.json'), 'utf8'));
      latest.set(mode, state);
      return state;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('无法读取游戏存档', mode, error.message);
      latest.set(mode, null);
      return null;
    }
  });

  ipc.on('game-progress:save', (event, mode, state) => {
    event.returnValue = false;
    if (!modes.has(mode) || state?.version !== 1) return;
    latest.set(mode, state);
    const file = path.join(folder, mode + '.json');
    try {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file + '.tmp', JSON.stringify(state));
      renameSync(file + '.tmp', file);
      event.returnValue = true;
    } catch (error) {
      console.warn('无法写入游戏存档', mode, error.message);
    }
  });

  // Clear both the on-disk saves and the in-memory cache so every game starts from round 1.
  function reset() {
    latest.clear();
    let ok = true;
    for (const mode of modes) {
      for (const suffix of ['.json', '.json.tmp']) {
        try {
          rmSync(path.join(folder, mode + suffix), { force: true });
        } catch (error) {
          ok = false;
          console.warn('无法重置游戏存档', mode, error.message);
        }
      }
    }
    return ok;
  }

  ipc.handle('game-progress:reset', async () => reset());
  return { reset };
};
