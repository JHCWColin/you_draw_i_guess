'use strict';

const audio = document.querySelector('#ambient-audio');
audio.volume = 0;
let playlist = [];
let index = 0;
let enabled = false;
let loaded = false;
let fadeTimer;
let progressTimer;
let lastSavedAt = 0;
let pendingPosition = 0;

function savePosition(force = false) {
  if (!loaded || audio.seeking || !Number.isFinite(audio.currentTime)) return;
  const now = Date.now();
  if (!force && now - lastSavedAt < 3000) return;
  lastSavedAt = now;
  window.ambientService.savePlayback(index, audio.currentTime);
}

function fadeTo(target, duration, done) {
  clearInterval(fadeTimer);
  const startingVolume = audio.volume;
  const startedAt = performance.now();
  fadeTimer = setInterval(() => {
    const fraction = Math.min(1, (performance.now() - startedAt) / duration);
    const eased = .5 - .5 * Math.cos(Math.PI * fraction);
    audio.volume = startingVolume + (target - startingVolume) * eased;
    if (fraction < 1) return;
    clearInterval(fadeTimer);
    done?.();
  }, 25);
}

function startIfEnabled() {
  if (!loaded || !enabled || !playlist.length) return;
  audio.play().then(() => fadeTo(1, 550)).catch(() => {});
}

function selectTrack(positionSeconds = 0) {
  if (!playlist.length) return;
  loaded = false;
  pendingPosition = positionSeconds;
  audio.src = playlist[index];
  audio.load();
}

audio.addEventListener('loadedmetadata', () => {
  if (Number.isFinite(audio.duration) && pendingPosition > 0 && pendingPosition < audio.duration) {
    audio.currentTime = pendingPosition;
  }
  pendingPosition = 0;
  loaded = true;
  startIfEnabled();
});

audio.addEventListener('timeupdate', () => savePosition());
audio.addEventListener('pause', () => savePosition(true));
audio.addEventListener('ended', async () => {
  const next = await window.ambientService.advance().catch(() => null);
  if (!next || !playlist.length) return;
  index = next.index;
  selectTrack(next.positionSeconds);
});

function setEnabled(value) {
  enabled = value;
  clearTimeout(progressTimer);
  if (enabled) {
    startIfEnabled();
    progressTimer = setInterval(() => savePosition(true), 3000);
    return;
  }
  savePosition(true);
  fadeTo(0, 450, () => {
    if (!enabled) audio.pause();
  });
}

window.ambientService.onMode(setEnabled);
window.ambientService.playlist().then(result => {
  playlist = result.urls;
  index = result.index;
  if (playlist.length) selectTrack(result.positionSeconds);
}).catch(() => {});
window.addEventListener('pagehide', () => savePosition(true));
