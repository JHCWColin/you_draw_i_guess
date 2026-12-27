'use strict';

const games = ['guess.html', 'guess.html#acting', 'puzzle/index.html', 'guess.html#music', 'guess.html#photo'];
window.game.setAmbientMode(true);
window.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key === 'Enter' && !event.altKey && !event.metaKey) {
    event.preventDefault();
    if (!event.repeat) location.replace('gala.html');
    return;
  }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  // The numeric keypad also works when Num Lock is off.
  const key = /^Numpad[1-5]$/.test(event.code) ? event.code.slice(-1) : event.key;
  if (!/^[1-5]$/.test(key)) return;
  event.preventDefault();
  location.replace(games[Number(key) - 1]);
});
window.addEventListener('contextmenu', event => event.preventDefault());
