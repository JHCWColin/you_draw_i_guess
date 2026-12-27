const path = require('node:path');
const { readdir } = require('node:fs/promises');
const fixedOrder = require('../fixed-order.cjs');

module.exports = async function listImages() {
  const entries = await readdir(path.join(__dirname, 'assets'), { withFileTypes: true });
  const names = new Set(entries.filter(entry => entry.isFile() && /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(entry.name))
    .map(entry => entry.name));
  const order = fixedOrder(__dirname, names) || [...names].sort();
  return order.map((file, i) => ({file, number:i+1})).filter(item => names.has(item.file));
};
