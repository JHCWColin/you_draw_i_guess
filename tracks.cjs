const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { open, readdir } = require('node:fs/promises');
const { readFileSync, writeFileSync, renameSync, unlinkSync } = require('node:fs');
const id3 = require('node-id3');
const fixedOrder = require('./fixed-order.cjs');

const translations = new Map([
  ['きゅうくらりん', '晕乎乎'],
  ['幽霊東京', '幽灵东京'],
  ['ねぇねぇねぇ。', '呐，呐，呐。'],
  ['あの夏が飽和する', '那个夏天过于饱和'],
  ['バケモノの唄', '怪物之歌'],
  ['雑魚', '杂鱼'],
  ['花腐誕生', '花腐病的诞生'],
]);
const translateTitle = title => translations.get(title) || '';

// Read just the ID3v2 tag of the current song, not the entire playlist.
async function readTags(file) {
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(10);
    const { bytesRead } = await handle.read(header);
    if (bytesRead !== 10 || header.toString('ascii', 0, 3) !== 'ID3') return {};
    const sizeBytes = header.subarray(6);
    if (sizeBytes.some(byte => byte > 127)) return {};
    const size = sizeBytes.reduce((total, byte) => total * 128 + byte, 0);
    if (size > 16 * 1024 * 1024) return {};
    const tag = Buffer.alloc(size + 10);
    header.copy(tag);
    if ((await handle.read(tag, 10, size)).bytesRead !== size) return {};
    return id3.read(tag, { noRaw: true, include: [
      'TIT2', 'TPE1', 'TALB', 'TCOM', 'TEXT', 'APIC', 'TT2', 'TP1', 'TAL', 'TCM', 'PIC',
    ] });
  } finally {
    await handle.close();
  }
}

function coverURL(bytes) {
  // Some files label PNG artwork as JPEG. Trust the image signature.
  if (!bytes) return '';
  const type = bytes.toString('hex', 0, 8) === '89504e470d0a1a0a' ? 'png'
    : bytes.toString('hex', 0, 3) === 'ffd8ff' ? 'jpeg' : '';
  return type ? 'data:image/' + type + ';base64,' + bytes.toString('base64') : '';
}

function clean(value) {
  return typeof value === 'string' ? value.replace(/\ufeff/g, '').replace(/\0+$/, '').trim().replace(/\0+/g, ' / ') : '';
}

module.exports = function musicLibrary(folder, progressPath, random = Math.random) {
  const files = new Map();
  let progress;
  try {
    const saved = JSON.parse(readFileSync(progressPath, 'utf8'));
    if (Array.isArray(saved.order) && saved.order.every(name => typeof name === 'string')
      && saved.order.includes(saved.next) && Number.isSafeInteger(saved.completed) && saved.completed >= 0) {
      progress = saved;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('无法读取听歌识曲进度，将重新生成歌单', error.message);
  }

  // Keep this small write synchronous so leaving the game immediately cannot race a later save.
  function save() {
    try {
      writeFileSync(progressPath + '.tmp', JSON.stringify(progress, null, 2));
      renameSync(progressPath + '.tmp', progressPath);
    } catch (error) {
      console.warn('听歌识曲进度仅保留到软件关闭', error.message);
    }
  }

  async function list() {
    const entries = await readdir(folder, { withFileTypes: true });
    files.clear();
    const names = new Set(entries.filter(entry => entry.isFile() && /^.+\.mp3$/i.test(entry.name))
      .map(entry => entry.name));
    if (!names.size) return { tracks: [], round: 1 };

    const fixed = fixedOrder(folder, names);
    if (fixed) {
      const next = fixed.includes(progress?.next) ? progress.next : fixed[0];
      progress = {order: fixed, next, completed: progress?.completed ?? 0};
    } else {
      updateLocalOrder(new Set(names));
    }
    const {order, completed} = progress;
    const start = order.indexOf(progress.next);
    const tracks = order.slice(start).concat(order.slice(0, start)).filter(name => names.has(name)).map(name => {
      const file = path.join(folder, name);
      const url = pathToFileURL(file).href;
      files.set(url, file);
      const stem = path.parse(file).name;
      const split = stem.match(/^(.+?)\s+-\s+(.+)$/);
      const title = split ? split[2].trim() : stem;
      return { url, number: fixed ? fixed.indexOf(name) + 1 : undefined,
        title, translation: translateTitle(title), artist: split ? split[1].trim() : '' };
    });
    return { tracks, round: completed + 1 };
  }

  // Other installations without a printed order still shuffle new files once.
  function updateLocalOrder(names) {
    const previous = progress?.order || [];
    const next = previous.slice(previous.indexOf(progress?.next)).find(name => names.has(name));
    const order = previous.filter(name => names.delete(name));
    const added = [...names].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
    for (let i = added.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [added[i], added[j]] = [added[j], added[i]];
    }
    const completed = order.length ? progress.completed : 0;
    order.push(...added);
    progress = { order, completed, next: next || added[0] || order[0] };
    if (added.length || order.length !== previous.length) save();
  }

  function finish(url, round) {
    if (!files.has(url) || round !== progress.completed + 1) return;
    const index = progress.order.indexOf(path.basename(files.get(url)));
    progress.completed = round;
    progress.next = progress.order[(index + 1) % progress.order.length];
    save();
  }

  async function details(url) {
    const file = files.get(url);
    if (!file) return {};
    const tags = await readTags(file).catch(() => ({}));
    return {
      title: clean(tags.title), translation: translateTitle(clean(tags.title)),
      artist: clean(tags.artist), album: clean(tags.album),
      composer: clean(tags.composer), lyricist: clean(tags.textWriter),
      cover: coverURL(tags.image?.imageBuffer),
    };
  }
  // Forget the saved playlist cursor so the next entry starts from the first song again.
  function reset() {
    progress = undefined;
    files.clear();
    let ok = true;
    for (const file of [progressPath, progressPath + '.tmp']) {
      try {
        unlinkSync(file);
      } catch (error) {
        if (error.code !== 'ENOENT') {
          ok = false;
          console.warn('无法重置听歌识曲进度', error.message);
        }
      }
    }
    return ok;
  }

  return { list, details, finish, reset };
};
