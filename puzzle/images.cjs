const path = require('node:path');
const { readdir } = require('node:fs/promises');

module.exports = async function listImages() {
  const entries = await readdir(path.join(__dirname, 'assets'), { withFileTypes: true });
  return entries.filter(entry => entry.isFile() && /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(entry.name))
    .map(entry => entry.name).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
};
