'use strict';

// Resolve against this script, also when running in puzzle/index.html.
const lobbyURL = new URL('index.html', document.currentScript.src);
window.addEventListener('keydown', event => {
  if (event.ctrlKey && event.key === 'Enter' && !event.altKey && !event.metaKey) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) location.replace(lobbyURL);
  }
}, true);
