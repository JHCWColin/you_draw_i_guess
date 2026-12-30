'use strict';
const { readdir } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// Look up the file on demand so the host can add it between performances.
module.exports = folder => async (_, key) => {
  if (!['0', '0-ding', '-', '2', '4', '6', '7', '8-伴奏', '8-原唱', 'fangxing'].includes(key)) return null;
  const entries = await readdir(folder, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const extensions = key === '2' ? ['flac'] : key === 'fangxing' ? ['m4a'] : ['mp4', 'webm'];
  for (const ext of extensions) {
    const file = entries.find(entry => entry.isFile() && entry.name.toLowerCase() === key + '.' + ext);
    if (file) return pathToFileURL(path.join(folder, file.name)).href;
  }
  return null;
};
