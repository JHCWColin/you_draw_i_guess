const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');

function validRegion(r) {
  return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.x >= 0 && r.y >= 0 &&
    r.w > 0 && r.h > 0 && r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001;
}

function validClue({region: r, reveal: frame}) {
  return validRegion(r) && validRegion(frame) &&
    r.x >= frame.x && r.y >= frame.y &&
    r.x + r.w <= frame.x + frame.w + 1e-6 && r.y + r.h <= frame.y + frame.h + 1e-6 &&
    r.w * r.h <= .15 * frame.w * frame.h;
}

// The saved portrait bounds constrain the clue only. Preview and gameplay
// both zoom out to the entire original photo, including group shots.
const CLUE_SCALE = 1.6;
function expandClue(region, frame, scale = CLUE_SCALE) {
  const w = Math.min(frame.w, region.w * scale);
  const h = Math.min(frame.h, region.h * scale);
  const x = Math.max(frame.x, Math.min(region.x - (w - region.w) / 2, frame.x + frame.w - w));
  const y = Math.max(frame.y, Math.min(region.y - (h - region.h) / 2, frame.y + frame.h - h));
  return {...region, x, y, w, h};
}

const aliases = new Map([['大海主任','王连海'], ['腾翔宇','滕翔宇'], ['晓蓓','晓蓓主任']]);
const canonical = name => aliases.get(name) || name;
function subjects(name) {
  return path.parse(name).name.replace(/\s*\(\d+\)$/, '').split('+').map(s => canonical(s.trim()));
}

module.exports = function photoLibrary(folder) {
  const config = path.join(folder, 'clips.json');
  const stamps = new Map();
  async function fingerprint(file) {
    const {size, mtimeMs, ctimeMs} = await fs.stat(file);
    const cached = stamps.get(file);
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs && cached.ctimeMs === ctimeMs) return cached.stamp;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const stamp = hash.digest('hex');
    stamps.set(file, {size, mtimeMs, ctimeMs, stamp});
    return stamp;
  }
  async function settings() {
    try {
      return JSON.parse(await fs.readFile(config, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  }
  async function list() {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    const names = new Set(entries.filter(e => e.isFile()).map(e => e.name));
    const fixed = names.has('questions.json');
    const blocked = new Set();
    if (names.has('不投屏.txt')) {
      const text = await fs.readFile(path.join(folder, '不投屏.txt'), 'utf8');
      for (const line of text.split(/\r?\n/)) {
        const name = line.split('#')[0].trim();
        if (name) blocked.add(canonical(name));
      }
    }
    const images = new Set([...names].filter(n => /\.(jpe?g|png|webp|avif|bmp)$/i.test(n) &&
      !subjects(n).some(person => blocked.has(person))));
    const saved = fixed ? null : await settings();
    const deck = fixed ? JSON.parse(await fs.readFile(path.join(folder, 'questions.json'), 'utf8'))
      : [...images].map(name => ({name}));
    if (!Array.isArray(deck)) throw new Error('Invalid photo deck');
    const results = [];
    const used = new Set();
    for (const [order, entry] of deck.entries()) {
      if (!images.has(entry?.name)) continue;
      const {name, answer, region, reveal, rotate, brightness} = entry;
      const file = path.join(folder, name);
      // Keep selections valid when a USB copy or git checkout changes timestamps.
      let stamp;
      try { stamp = await fingerprint(file); } catch { continue; }
      const url = pathToFileURL(file).href;
      if (fixed) {
        const person = canonical(answer);
        const key = person + ':' + stamp;
        if (entry.stamp !== stamp || !validClue(entry) || !answer || used.has(key) ||
            !subjects(name).includes(person)) continue;
        used.add(key);
        const difficulty = entry.difficulty === '进阶' ? '进阶' : '简单';
        const clueScale = difficulty === '进阶' ? .62 : CLUE_SCALE;
        results.push({ name, stamp, url, order, answer, difficulty, region: expandClue(region, reveal, clueScale),
          reveal: { x: 0, y: 0, w: 1, h: 1 },
          rotate: rotate === 180 ? 180 : 0, brightness: brightness > 1 && brightness <= 2 ? Number(brightness) : 1 });
        continue;
      }
      const data = saved[name];
      const regions = data?.stamp === stamp && Array.isArray(data.regions) ? data.regions.filter(validRegion) : [];
      results.push({ name, stamp, url, regions });
    }
    if (!fixed) results.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    return {fixed, files: results, total: deck.length};
  }
  async function save({ name, stamp, regions }) {
    if (!Array.isArray(regions) || !regions.every(validRegion) ||
        !(await list()).files.some(file => file.regions && file.name === name && file.stamp === stamp)) {
      throw new Error('Invalid crop or changed photo');
    }
    const saved = await settings();
    saved[name] = { stamp, regions };
    await fs.writeFile(config + '.tmp', JSON.stringify(saved, null, 2));
    await fs.rename(config + '.tmp', config);
  }
  return { list, save };
};
