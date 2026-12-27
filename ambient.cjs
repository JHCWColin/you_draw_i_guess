'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomInt } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } = require('node:fs');

function shuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

module.exports = function ambientMusic(folder, progressPath) {
  let names = [];
  let signature;
  let progress;
  let restored = false;
  let loading;

  function save() {
    if (!progress) return false;
    try {
      mkdirSync(path.dirname(progressPath), { recursive: true });
      writeFileSync(progressPath + '.tmp', JSON.stringify(progress, null, 2));
      renameSync(progressPath + '.tmp', progressPath);
      return true;
    } catch (error) {
      console.warn('无法保存背景音乐进度', error.message);
      return false;
    }
  }

  function load() {
    if (loading) return loading;
    loading = (async () => {
      const current = readdirSync(folder, { withFileTypes: true })
        .filter(entry => entry.isFile() && /^.+\.mp3$/i.test(entry.name))
        .map(entry => entry.name)
        .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
      const nextSignature = JSON.stringify(current);
      if (signature === nextSignature) return;

      const currentNames = new Set(current);
      let saved;
      try {
        saved = JSON.parse(readFileSync(progressPath, 'utf8'));
      } catch (error) {
        if (error.code !== 'ENOENT') console.warn('无法读取背景音乐进度', error.message);
      }
      const savedOrder = saved?.order;
      const savedNames = Array.isArray(savedOrder) ? new Set(savedOrder) : new Set();
      const unchanged = current.length === savedNames.size && current.every(name => savedNames.has(name)) &&
        savedNames.size === savedOrder?.length;
      if (unchanged && Number.isSafeInteger(saved.index) && saved.index >= 0 && saved.index < savedOrder.length &&
          Number.isFinite(saved.positionSeconds) && saved.positionSeconds >= 0) {
        progress = {
          order: savedOrder,
          index: saved.index,
          positionSeconds: saved.positionSeconds,
        };
        restored = true;
      } else {
        progress = { order: shuffle(current), index: 0, positionSeconds: 0 };
        restored = false;
        if (current.length) save();
      }
      names = current;
      signature = nextSignature;
    })().finally(() => {
      loading = undefined;
    });
    return loading;
  }

  async function playlist() {
    await load();
    return {
      urls: progress.order.map(name => pathToFileURL(path.join(folder, name)).href),
      index: progress.index,
      positionSeconds: progress.positionSeconds,
    };
  }

  async function savePlayback(index, positionSeconds) {
    await load();
    if (!Number.isSafeInteger(index) || index < 0 || index >= names.length ||
        !Number.isFinite(positionSeconds) || positionSeconds < 0) return false;
    progress.index = index;
    progress.positionSeconds = positionSeconds;
    return save();
  }

  async function advance() {
    await load();
    if (!names.length) return { index: 0, positionSeconds: 0 };
    if (progress.index + 1 < progress.order.length) {
      progress.index += 1;
    } else {
      const previous = progress.order.at(-1);
      progress.order = shuffle(names);
      if (progress.order.length > 1 && progress.order[0] === previous) {
        [progress.order[0], progress.order[1]] = [progress.order[1], progress.order[0]];
      }
      progress.index = 0;
    }
    progress.positionSeconds = 0;
    save();
    return { index: progress.index, positionSeconds: 0 };
  }

  async function status() {
    await load();
    const writable = names.length > 0 && save();
    return {
      available: names.length,
      progressRestored: restored,
      progressSaved: existsSync(progressPath),
      progressWritable: writable,
      trackNumber: names.length ? progress.index + 1 : 0,
      positionSeconds: names.length ? progress.positionSeconds : 0,
    };
  }

  return { playlist, savePlayback, advance, status };
};
