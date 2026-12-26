const fs = require('node:fs');
const path = require('node:path');

module.exports = function setupRoster() {
  try {
    fs.copyFileSync(path.join(__dirname, 'roster.example.js'),
      path.join(__dirname, 'roster.js'), fs.constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
};
