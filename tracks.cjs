const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { readdir } = require('node:fs/promises');

module.exports = async function listTracks(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  return entries.filter(entry => entry.isFile() && /^.+\.mp3$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
    .map(entry => ({
      title: path.parse(entry.name).name,
      url: pathToFileURL(path.join(folder, entry.name)).href,
    }));
};
