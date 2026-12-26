'use strict';

const INPUT_TIMEOUT = 1000;
const MISSED_TIME = 2400;
const $ = selector => document.querySelector(selector);
const stage = $('#stage');
const prefixes = new Set();
for (const code of roster.keys()) {
  for (let length = 1; length < code.length; length += 1) {
    prefixes.add(code.slice(0, length));
  }
}

let questions;
let round = 0;
let artist;
let typed = '';
let expiresAt = 0;
let inputTimer;
let transitionTimer;
let clockTimer;
let elapsed = 0;
let runningSince;
let audioContext;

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

async function loadGame() {
  enter('loading');
  try {
    questions = await window.game.readQuestions();
  } catch {
    questions = null;
  }
  enter(questions ? 'home' : 'error');
}

function selectArtist() {
  enter('select');
  board.reset();
  $('#answer').textContent = '';
  for (const label of document.querySelectorAll('.round')) {
    label.textContent = `第 ${round + 1} 轮 · 第 ${round % questions.length + 1} 题`;
  }
}

function introduce(name) {
  artist = name;
  $('#artist').textContent = name;
  elapsed = 0;
  enter('intro');
  transitionTimer = setTimeout(() => {
    startDrawing();
    cue('start');
  }, 2000);
}

function displayTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const digits = n => String(n).padStart(2, '0');
  $('#clock').textContent = digits(Math.floor(seconds / 60)) + ':' + digits(seconds % 60);
}

function startDrawing() {
  enter('drawing');
  runningSince = performance.now();
  displayTime(elapsed);
  clockTimer = setInterval(() => displayTime(elapsed + performance.now() - runningSince), 100);
}

function stopClock() {
  elapsed += performance.now() - runningSince;
  displayTime(elapsed);
}

function showResult(winner) {
  const answer = $('#answer');
  answer.textContent = questions[round % questions.length];
  $('#by').textContent = artist;
  $('#winner').textContent = winner || '无人答对';
  $('#duration').textContent = $('#clock').textContent;
  board.preview($('#artwork'));
  enter('result');
  answer.style.fontSize = '';
  let size = parseFloat(getComputedStyle(answer).fontSize);
  while (answer.scrollHeight > answer.clientHeight && size > 16) {
    size *= 0.9;
    answer.style.fontSize = size + 'px';
  }
  answer.scrollTop = 0;
}

function finishRound(winner) {
  stopClock();
  if (!winner) {
    enter('missed');
    cue('miss');
    transitionTimer = setTimeout(() => showResult(null), MISSED_TIME);
    return;
  }
  enter('celebrating');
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

  if (key === ' ') {
    if (state === 'error') loadGame();
    if (state === 'home' || state === 'result') {
      if (state === 'result') round++;
      selectArtist();
      cue('select');
    }
  } else if (key === '0') {
    if (['intro', 'drawing', 'pause'].includes(state)) selectArtist();
  } else if (key === '9') {
    if (state === 'drawing') {
      stopClock();
      enter('pause');
    } else if (state === 'pause') startDrawing();
  } else if (key === 'Enter' && state === 'drawing') {
    finishRound(null);
  } else if (letter && (state === 'select' || state === 'drawing')) {
    acceptLetter(letter);
  }
});

window.addEventListener('blur', clearInput);
window.addEventListener('contextmenu', event => event.preventDefault());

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

for (let i = 0; i < 65; i++) {
  const star = document.createElement('i');
  star.style.left = Math.random() * 100 + '%';
  star.style.top = Math.random() * 100 + '%';
  star.style.animationDelay = -Math.random() * 4 + 's';
  $('#stars').append(star);
}
// Distribute the falling paper along the sides, keeping the centre clear.
for (let i = 0; i < 18; i++) {
  const ribbon = document.createElement('i');
  const duration = 8 + Math.random() * 7;
  ribbon.style.left = (i % 2 ? 79 : 1) + Math.random() * 19 + '%';
  ribbon.style.animationDuration = duration + 's';
  ribbon.style.animationDelay = -Math.random() * duration + 's';
  $('#ribbons').append(ribbon);
}
loadGame();
