'use strict';

const INPUT_TIMEOUT = 1000;
const MISSED_TIME = 2400;
const $ = selector => document.querySelector(selector);
const stage = $('#stage');
const acting = location.hash === '#acting';
const music = location.hash === '#music' ? createMusicPlayer() : null;
const photos = location.hash === '#photo' ? createPhotoGame() : null;
const playState = photos ? 'photo' : music ? 'music' : acting ? 'acting' : 'drawing';
window.game.setAmbientMode(!music);
const clock = photos ? $('#photo-time') : playState === 'drawing' ? $('#clock') : $('#stage-time');
stage.dataset.mode = playState;
if (photos) {
  document.title = '元旦联欢 · 猜猜背';
  document.querySelectorAll('h1 span').forEach((el, i) => el.textContent = '猜猜背'[i] || '');
  $('.pencil').src = 'camera.svg';
  for (const el of document.querySelectorAll('.action')) el.textContent = '竞猜';
} else if (music) {
  document.title = '元旦联欢 · 听歌识曲';
  document.querySelectorAll('h1 span').forEach((el, i) => el.textContent = '听歌识曲'[i]);
  $('.pencil').src = 'headphones.svg';
  for (const el of document.querySelectorAll('.action')) el.textContent = '播放';
} else if (acting) {
  document.title = '元旦联欢 · 你演我猜';
  $('#verb').textContent = '演';
  $('.pencil').src = 'masks.svg';
  for (const el of document.querySelectorAll('.action')) el.textContent = '表演';
  $('#player-role').textContent = '表演选手';
}
const prefixes = new Set();
for (const code of roster.keys()) {
  for (let length = 1; length < code.length; length += 1) {
    prefixes.add(code.slice(0, length));
  }
}

let questions;
let round = 1;
let artist;
let typed = '';
let expiresAt = 0;
let inputTimer;
let transitionTimer;
let clockTimer;
let elapsed = 0;
let runningSince;
let audioContext;
let resultWinner = null;

function saveGame() {
  const state = stage.dataset.state;
  if (!['select', 'intro', playState, 'pause', 'ended', 'result', 'missed',
    'celebrating', 'revealing', 'photo-result'].includes(state)) return;
  const finished = ['result', 'missed', 'celebrating', 'revealing', 'photo-result'].includes(state);
  window.game.saveProgress(playState, {
    version: 1, round, state: finished ? 'result' : state, artist,
    elapsed: elapsed + (state === playState ? performance.now() - runningSince : 0),
    winner: resultWinner,
    question: questions ? currentQuestion() : undefined,
    drawing: playState === 'drawing' && state !== 'select' ? board.snapshot() : undefined,
    media: music?.snapshot() ?? photos?.snapshot(),
  });
}

function clearInput() {
  clearTimeout(inputTimer);
  typed = '';
  expiresAt = 0;
  $('#letter-count').textContent = '';
  $('#dots').textContent = '';
}

function enter(state) {
  clearInput();
  clearTimeout(transitionTimer);
  clearInterval(clockTimer);
  board.setEnabled(state === 'drawing');
  stage.dataset.state = state;
}

function setRound(number, printedNumber = number) {
  round = number;
  for (const label of document.querySelectorAll('.round')) {
    label.textContent = `第 ${printedNumber} 轮`;
  }
}

async function beginRound(saved, advance = false) {
  setRound(round);
  resultWinner = saved?.winner ?? null;
  if (photos) {
    elapsed = saved?.elapsed ?? 0;
    await photos.play(saved, advance);
    return;
  }
  if (music) {
    elapsed = saved?.elapsed ?? 0;
    await music.playRound(saved);
    return;
  }
  if (!questions) {
    enter('question-loading');
    const deck = await window.game.questions(acting ? '你演我猜' : '你画我猜').catch(() => null);
    if (!deck?.questions) {
      $('#question-notice').textContent = deck?.error || '无法读取题库';
      enter('question-error');
      return;
    }
    questions = deck.questions;
  }
  if (saved?.question?.answer !== currentQuestion().answer ||
      saved?.question?.type !== currentQuestion().type) saved = undefined;
  $('#category').textContent = currentQuestion().type;
  $('#recap-title').textContent = '';
  if (!acting) board.reset();
  if (!saved || saved.state === 'select') {
    elapsed = 0;
    artist = undefined;
    enter('select');
    saveGame();
    return;
  }
  showArtist(saved.artist);
  if (!acting) board.restore(saved.drawing);
  elapsed = saved.elapsed;
  if (saved.state === 'intro') introduce(artist);
  else restorePlayState(saved);
}

function currentQuestion() {
  return questions[(round - 1) % questions.length];
}

function showArtist(name) {
  artist = name;
  $('#artist').textContent = name;
  if (acting) $('#performer').textContent = name;
}

function introduce(name) {
  showArtist(name);
  elapsed = 0;
  enter('intro');
  saveGame();
  transitionTimer = setTimeout(() => {
    startPlaying();
    cue('start');
  }, 2000);
}

function displayTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const digits = n => String(n).padStart(2, '0');
  clock.textContent = digits(Math.floor(seconds / 60)) + ':' + digits(seconds % 60);
}

function startPlaying() {
  enter(playState);
  runningSince = performance.now();
  displayTime(elapsed);
  clockTimer = setInterval(() => displayTime(elapsed + performance.now() - runningSince), 100);
  saveGame();
}

function restorePlayState(saved) {
  if (saved.state === 'result') {
    displayTime(elapsed);
    showResult(saved.winner);
  } else if (saved.state === 'pause' || saved.state === 'ended') {
    enter(saved.state);
    displayTime(elapsed);
    saveGame();
  } else {
    startPlaying();
  }
}

function stopClock() {
  elapsed += performance.now() - runningSince;
  displayTime(elapsed);
}

function showResult(winner) {
  if (!music) {
    $('#by').textContent = artist;
    $('#recap-title').textContent = currentQuestion().answer;
  }
  if (music) $('#winner-label').textContent = winner ? '答对者' : '本轮结果';
  $('#winner').textContent = winner || '无人答对';
  $('#duration').textContent = clock.textContent;
  if (playState === 'drawing') board.preview($('#artwork'));
  enter('result');
  if (music) music.reveal();
  else fitAnswer();
  saveGame();
}

function fitAnswer() {
  const title = $('#recap-title');
  title.style.fontSize = '';
  let size = parseFloat(getComputedStyle(title).fontSize);
  // CJK glyphs can extend past a single line box even when the answer fits.
  const limit = parseFloat(getComputedStyle(title).maxHeight);
  while ((title.scrollHeight > limit + 1 || title.scrollWidth > title.clientWidth + 1) && size > 12) {
    size *= .92;
    title.style.fontSize = size + 'px';
  }
}
window.addEventListener('resize', () => {
  if (questions && stage.dataset.state === 'result') fitAnswer();
});

function finishRound(winner) {
  if (stage.dataset.state === playState) stopClock();
  resultWinner = winner;
  music?.finish(round);
  if (photos) {
    cue(winner ? 'win' : 'miss');
    photos.reveal(winner);
    return;
  }
  if (!winner) {
    enter('missed');
    saveGame();
    cue('miss');
    transitionTimer = setTimeout(() => showResult(null), MISSED_TIME);
    return;
  }
  enter('celebrating');
  saveGame();
  $('#student-name').textContent = winner;
  startFireworks();
  cue('win');
  transitionTimer = setTimeout(() => showResult(winner), CELEBRATION_TIME);
}

function acceptLetter(letter) {
  const now = performance.now();
  if (now >= expiresAt) clearInput();
  const candidate = typed + letter.toLowerCase();
  const name = roster.get(candidate);
  if (name) {
    if (stage.dataset.state === 'select') introduce(name);
    else finishRound(name);
    return;
  }
  if (!prefixes.has(candidate)) {
    clearInput();
    return;
  }
  clearTimeout(inputTimer);
  typed = candidate;
  expiresAt = now + INPUT_TIMEOUT;
  $('#letter-count').textContent = String(typed.length);
  $('#dots').textContent = '●'.repeat(typed.length);
  inputTimer = setTimeout(clearInput, INPUT_TIMEOUT);
}

window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const state = stage.dataset.state;
  // With Num Lock off the keypad reports Insert/PageUp instead of 0/9.
  const key = /^Numpad[09]$/.test(event.code) ? event.code.slice(-1) : event.key;
  const letter = /^[a-z]$/i.test(key) ? key :
    (/^Key[A-Z]$/.test(event.code) ? event.code.slice(-1) : '');
  if (!letter && ![' ', 'Enter', '0', '9'].includes(key)) return;
  // Never let a focused toolbar button consume the host's Space or Enter.
  event.preventDefault();
  if (event.repeat) return;

  if (photos && ['home', 'no-photos'].includes(state) && letter.toLowerCase() === 'p') {
    location.replace('prepare.html');
  } else if (key === ' ') {
    if (['home', 'result', 'photo-result', 'music-error', 'no-photos', 'question-error'].includes(state)) {
      if (state === 'result' || state === 'photo-result') round++;
      beginRound(undefined, state === 'result' || state === 'photo-result');
      if (!music) cue('select');
    }
  } else if (key === '0') {
    if (['intro', playState, 'pause', 'ended'].includes(state)) beginRound(undefined, Boolean(photos));
  } else if (key === '9') {
    if (state === playState) {
      stopClock();
      music?.pause();
      enter('pause');
      saveGame();
    } else if (state === 'pause') {
      if (music) music.resume();
      else startPlaying();
    }
  } else if (key === 'Enter' && (state === playState || state === 'ended')) {
    finishRound(null);
  } else if (letter && ['select', playState, 'ended'].includes(state)) {
    acceptLetter(letter);
  }
});

window.addEventListener('blur', clearInput);
window.addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('beforeunload', saveGame);
window.setInterval(() => {
  if (stage.dataset.state === playState) saveGame();
}, 5000);

window.game.readProgress(playState).then(savedGame => {
  if (savedGame?.version !== 1 || !Number.isSafeInteger(savedGame.round) || savedGame.round < 1 ||
      stage.dataset.state !== 'home') return;
  round = savedGame.round;
  beginRound(savedGame);
});

// Short, locally synthesized UI sounds. The game also works without audio output.
function cue(kind) {
  try {
    audioContext ??= new AudioContext();
    const ctx = audioContext;
    const pop = (delay, from, to, length) => {
      const start = ctx.currentTime + delay;
      const wave = ctx.createOscillator();
      const gain = ctx.createGain();
      wave.frequency.setValueAtTime(from, start);
      wave.frequency.exponentialRampToValueAtTime(to, start + length);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      wave.connect(gain).connect(ctx.destination);
      wave.start(start);
      wave.stop(start + length);
    };
    if (kind === 'win') {
      for (let i = 0; i < 12; i++) pop(i * 0.07, 600 + Math.random() * 900, 200, 0.22);
    } else if (kind === 'miss') pop(0.15, 430, 115, 1.1);
    else if (kind === 'start') pop(0, 1040, 920, 0.42);
    else pop(0, 360, 780, 0.18);
  } catch { /* audio device unavailable */ }
}
