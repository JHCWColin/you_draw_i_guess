const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');

function validRegion(r) {
  return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.x >= 0 && r.y >= 0 &&
    r.w > 0 && r.h > 0 && r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001;
}

module.exports = function photoLibrary(folder) {
  const config = path.join(folder, 'clips.json');
  const stamps = new Map();
  async function fingerprint(file) {
    const {size, mtimeMs} = await fs.stat(file);
    const cached = stamps.get(file);
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.stamp;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const stamp = hash.digest('hex');
    stamps.set(file, {size, mtimeMs, stamp});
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
    const saved = await settings();
    const files = await fs.readdir(folder, { withFileTypes: true });
    const results = [];
    for (const entry of files) {
      const {name} = entry;
      if (!entry.isFile() || !/\.(jpe?g|png|webp|avif|bmp)$/i.test(name)) continue;
      const file = path.join(folder, name);
      // Keep selections valid when a USB copy or git checkout changes timestamps.
      const stamp = await fingerprint(file);
      const data = saved[name];
      const regions = data?.stamp === stamp && Array.isArray(data.regions) ? data.regions.filter(validRegion) : [];
      results.push({ name, stamp, url: pathToFileURL(file).href, regions });
    }
    return results.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
  }
  async function save({ name, stamp, regions }) {
    if (!Array.isArray(regions) || !regions.every(validRegion) ||
        !(await list()).some(file => file.name === name && file.stamp === stamp)) {
      throw new Error('Invalid crop or changed photo');
    }
    const saved = await settings();
    saved[name] = { stamp, regions };
    await fs.writeFile(config + '.tmp', JSON.stringify(saved, null, 2));
    await fs.rename(config + '.tmp', config);
  }
  return { list, save };
};
