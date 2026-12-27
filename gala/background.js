'use strict';

// The track is already mastered 12 LU below the videos. Only automate its fades here.
function createBackgroundMusic() {
  const audio = document.querySelector('#background-music');
  const positionKey = 'gala.fangxing.seconds';
  let active = true;
  let interval;
  audio.volume = 0;

  function savePosition() {
    if (audio.readyState < 1 || audio.seeking) return;
    try { localStorage.setItem(positionKey, String(audio.currentTime)); } catch { /* Storage unavailable. */ }
  }

  function fadeTo(target, duration, done) {
    clearInterval(interval);
    const initial = audio.volume;
    const start = performance.now();
    interval = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / duration);
      audio.volume = initial + (target - initial) * (.5 - .5 * Math.cos(Math.PI * t));
      if (t === 1) {
        clearInterval(interval);
        done?.();
      }
    }, 25);
  }

  function fadeIn() {
    active = true;
    clearInterval(interval);
    if (audio.readyState < 1) return;
    audio.play().then(() => {
      if (active) fadeTo(1, 1600);
    }).catch(() => {});
  }

  function fadeOut(done) {
    active = false;
    const stop = () => {
      audio.pause();
      savePosition();
      done?.();
    };
    if (audio.paused || audio.volume === 0) {
      clearInterval(interval);
      stop();
    } else fadeTo(0, 1200, stop);
  }

  audio.addEventListener('loadedmetadata', () => {
    let saved = 0;
    try { saved = Number(localStorage.getItem(positionKey)); } catch { /* Start at zero. */ }
    if (saved > 0 && saved < audio.duration) audio.currentTime = saved;
    if (active) fadeIn();
  }, { once: true });
  window.addEventListener('pagehide', savePosition);
  setInterval(() => { if (!audio.paused) savePosition(); }, 5000);
  window.game.programMedia('fangxing').then(url => {
    if (url) audio.src = url;
  }).catch(() => {});
  return { fadeIn, fadeOut };
}
