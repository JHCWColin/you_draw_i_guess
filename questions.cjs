const { readFile } = require('node:fs/promises');
const path = require('node:path');

module.exports = async function readQuestions() {
  try {
    const file = await readFile(path.join(__dirname, 'questions.json'), 'utf8');
    const items = JSON.parse(file.replace(/^\uFEFF/, ''));
    if (Array.isArray(items) && items.length &&
        items.every(item => typeof item === 'string' && item.trim())) {
      return items.map(item => item.trim());
    }
  } catch {
    // Avoid displaying any question text from JSON parse errors on the projector.
  }
  return null;
};
