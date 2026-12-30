'use strict';
window.game.setAmbientMode(false);

const programs = {
  2: { title: '踩雷', type: '相声', performers: '刘昱灿、陈元希', audio: true, back: true },
  3: { title: '欢迎校长致辞！', caption: '接下来，让我们以热烈的掌声', speech: true, back: true },
  4: { title: '打上花火', type: '歌曲', performers: '董顺航、王景弘', video: true },
  5: { title: '欢迎王主任致辞！', caption: '接下来，让我们以热烈的掌声', speech: true, back: true },
  6: { title: '拼接遗憾', type: '歌曲', performers: '曲洪涛', video: true },
  7: { title: 'BEYANGDE', type: '歌曲', performers: '历承然、王睿、刘家瑞、潘峻锋、刘增瑞', video: true },
  8: { title: '羌羌水越来', type: '歌曲', performers: '董顺航', video: true, versions: true },
};

const stage = document.querySelector('#stage');
const winter = document.querySelector('#winter');
const movie = document.querySelector('#performance');
const greeting = document.querySelector('#opening-greeting');
const greetingVideo = document.querySelector('#greeting-video');
const startMovie = document.querySelector('#start-movie');
const versions = document.querySelector('#versions');
const backgroundMusic = createBackgroundMusic();
const crosstalk = document.querySelector('#crosstalk-music');
const crosstalkPanel = document.querySelector('#crosstalk-panel');
const crosstalkStatus = document.querySelector('#crosstalk-status');
const crosstalkToggle = document.querySelector('#crosstalk-toggle');
const crosstalkSeek = document.querySelector('#crosstalk-seek');
const crosstalkSound = document.querySelector('#crosstalk-sound');
const crosstalkVolume = document.querySelector('#crosstalk-volume');
const controls = document.querySelector('#controls');
const toggle = document.querySelector('#toggle');
const seek = document.querySelector('#seek');
const sound = document.querySelector('#sound');
const volume = document.querySelector('#volume');
const back = document.querySelector('#back');
const intro = document.querySelector('#intro');
const title = document.querySelector('#title');
const clock = document.querySelector('#clock');
const fields = clock.querySelectorAll('b');
const newYear = Date.parse('2027-01-01T00:00:00+08:00');
let current = '';
let timer;
let hideTimer;
let request = 0;
const films = { '0': '元旦开场影片', '-': '写给六月的我们·青岛五十八中高三三班' };
let openingFade;
let greetingReady;
let previousSound;

function tick(now = Date.now()) {
  const seconds = Math.ceil((newYear - now) / 1000);
  if (seconds <= 0) {
    clock.hidden = true;
    document.querySelector('#caption').textContent = '新年快乐';
    document.querySelector('#welcome').classList.add('midnight');
    return;
  }
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60, seconds % 60];
  fields.forEach((field, i) => {
    const next = String(values[i]).padStart(2, '0');
    if (field.textContent !== next) field.textContent = next;
  });
  timer = setTimeout(tick, 1000 - Date.now() % 1000);
}

function clearCrosstalk() {
  crosstalk.pause();
  crosstalkPanel.hidden = true;
  crosstalkStatus.textContent = '';
  if (crosstalk.hasAttribute('src')) {
    crosstalk.removeAttribute('src');
    crosstalk.load();
  }
}

async function startCrosstalk() {
  const id = ++request;
  stage.dataset.state = 'crosstalk';
  back.hidden = true;
  crosstalkPanel.hidden = false;
  crosstalkStatus.textContent = '正在读取背景音乐…';
  const url = await window.game.programMedia('2').catch(() => null);
  if (id !== request) return;
  if (!url) {
    crosstalkStatus.textContent = '未找到 programs/2.flac';
    return;
  }
  crosstalk.src = url;
  crosstalk.load();
  updateCrosstalkPlayback();
  crosstalkStatus.textContent = '';
}

function clearMovie() {
  clearCrosstalk();
  openingFade?.cancel();
  if (previousSound) {
    movie.muted = previousSound.muted;
    movie.volume = previousSound.volume;
    previousSound = null;
  }
  movie.onplaying = null;
  request++;
  clearTimeout(timer);
  clearTimeout(hideTimer);
  startMovie.hidden = true;
  controls.hidden = true;
  movie.onloadeddata = null;
  if (movie.hasAttribute('src')) {
    movie.hidden = true;
    movie.removeAttribute('src');
    movie.load();
  }
  greetingReady = null;
  greeting.hidden = true;
  if (greetingVideo.hasAttribute('src')) {
    greetingVideo.removeAttribute('src');
    greetingVideo.load();
  }
}

function resumeLandscape() {
  clearMovie();
  winter.play().catch(() => {}); // The landscape still has a local poster.
}

function welcome(fadeIn = false) {
  const fromOpening = Object.hasOwn(films, current);
  clearTimeout(timer);
  current = '';
  stage.dataset.state = 'gala';
  back.hidden = true;
  resumeLandscape();
  if (fromOpening || fadeIn === true) fadeInStage();
  backgroundMusic.fadeIn();
  tick();
}

function leaveIntro() {
  if (programs[current]?.speech && stage.dataset.state === 'intro') {
    back.hidden = true;
    stage.dataset.state = 'farewell';
    openingFade = stage.animate({ opacity: [1, 0] },
      { duration: 900, easing: 'ease-in', fill: 'forwards' });
    openingFade.onfinish = () => welcome(true);
    return;
  }
  welcome();
}

function fadeInStage() {
  openingFade = stage.animate({ opacity: [0, 1] }, { duration: 1000, easing: 'ease-out' });
}

async function playFilm(key) {
  clearTimeout(timer);
  current = key;
  const id = ++request;
  backgroundMusic.fadeOut();
  openingFade = stage.animate({ opacity: [1, 0] },
    { duration: 1200, easing: 'ease-in', fill: 'forwards' });
  const faded = openingFade.finished.catch(() => {});
  const url = await window.game.programMedia(key).catch(() => null);
  if (id !== request) return;
  if (!url) return welcome();
  if (key === '0') {
    greetingReady = window.game.programMedia('0-ding').then(greetingUrl => {
      if (id === request && greetingUrl) greetingVideo.src = greetingUrl;
    }).catch(() => {});
  }
  movie.setAttribute('aria-label', films[key]);
  if (key === '-') {
    previousSound = { muted: movie.muted, volume: movie.volume };
    movie.muted = false;
    movie.volume = 1;
  }
  movie.onloadeddata = async () => {
    movie.onloadeddata = null;
    await faded;
    if (request !== id) return;
    winter.pause();
    stage.dataset.state = 'video';
    movie.hidden = false;
    movie.onplaying = () => {
      movie.onplaying = null;
      openingFade.cancel();
      fadeInStage();
    };
    togglePlayback();
  };
  movie.src = url;
}

async function playOpeningGreeting() {
  const id = request;
  await greetingReady;
  if (id !== request) return;
  if (!greetingVideo.hasAttribute('src')) return finishMovie();
  try {
    await greetingVideo.play();
  } catch {
    if (id === request) finishMovie();
    return;
  }
  if (id !== request) return;
  greeting.hidden = false;
  movie.hidden = true;
}

function finishMovie() {
  if (!Object.hasOwn(films, current)) return welcome();
  if (current === '0') backgroundMusic.reset();
  hideControls();
  stage.dataset.state = 'closing';
  openingFade = stage.animate({ opacity: [1, 0] },
    { duration: 1000, easing: 'ease-in', fill: 'forwards' });
  openingFade.onfinish = welcome;
}

function announce(key, videoIntro = false) {
  clearTimeout(timer);
  current = key;
  const item = programs[key];
  if (item.speech) backgroundMusic.pause();
  intro.classList.toggle('ensemble', key === '7');
  intro.textContent = item.caption || '接下来请欣赏' + item.performers + '带来的' + item.type;
  title.textContent = item.title;
  stage.dataset.state = videoIntro ? 'overture' : 'intro';
  back.hidden = videoIntro || (!item.back && !item.video);
  if (item.audio) timer = setTimeout(startCrosstalk, 5000);
}

function prepareVideo(key) {
  announce(key, true);
  winter.pause();
  if (programs[key].versions) {
    timer = setTimeout(() => chooseVersion(), 2100);
    return;
  }
  loadMovie(key, programs[key].title, false);
}

function chooseVersion(message = '请选择播放版本') {
  stage.dataset.state = 'versions';
  intro.textContent = message;
  back.hidden = true;
  versions.inert = false;
}

versions.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || versions.inert || stage.dataset.state !== 'versions') return;
  versions.inert = true;
  loadMovie(button.dataset.media, programs[current].title + ' · ' + button.textContent.trim(), true);
});

async function loadMovie(media, label, playImmediately) {
  const id = ++request;
  const revealAt = performance.now() + (playImmediately ? 0 : 2100);
  movie.setAttribute('aria-label', label);
  const url = await window.game.programMedia(media).catch(() => null);
  if (id !== request) return;
  if (!url) return restoreIntro();
  movie.onloadeddata = () => {
    movie.onloadeddata = null;
    timer = setTimeout(() => {
      if (id !== request) return;
      stage.dataset.state = 'video';
      movie.hidden = false;
      startMovie.hidden = playImmediately;
      refreshTime();
      updatePlayback();
      if (playImmediately) togglePlayback();
    }, Math.max(0, revealAt - performance.now()));
  };
  movie.src = url;
  movie.load();
}

function restoreIntro() {
  if (Object.hasOwn(films, current)) return welcome();
  if (!['video', 'overture', 'versions'].includes(stage.dataset.state)) return;
  if (programs[current].versions) {
    clearMovie();
    chooseVersion('该版本无法播放，请重新选择');
    return;
  }
  resumeLandscape();
  announce(current);
}

function formatTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function refreshTime() {
  const duration = Number.isFinite(movie.duration) ? movie.duration : 0;
  seek.max = duration;
  seek.value = movie.currentTime;
  document.querySelector('#position').textContent = formatTime(movie.currentTime);
  document.querySelector('#length').textContent = formatTime(duration);
}

function updatePlayback() {
  if (movie.hidden) return;
  if (!movie.paused) startMovie.hidden = true;
  toggle.classList.toggle('paused', movie.paused);
  toggle.setAttribute('aria-label', movie.paused ? '播放' : '暂停');
  back.hidden = controls.hidden || !movie.paused || movie.ended;
}

function refreshCrosstalkTime() {
  const duration = Number.isFinite(crosstalk.duration) ? crosstalk.duration : 0;
  crosstalkSeek.max = duration;
  crosstalkSeek.value = crosstalk.currentTime;
  document.querySelector('#crosstalk-position').textContent = formatTime(crosstalk.currentTime);
  document.querySelector('#crosstalk-length').textContent = formatTime(duration);
}

function updateCrosstalkPlayback() {
  crosstalkToggle.classList.toggle('paused', crosstalk.paused);
  crosstalkToggle.setAttribute('aria-label', crosstalk.paused ? '从头播放' : '暂停');
}

function toggleCrosstalk() {
  if (!crosstalk.hasAttribute('src')) return;
  if (crosstalk.paused) {
    // The crosstalk backing track intentionally restarts after every pause.
    crosstalk.currentTime = 0;
    crosstalk.play().catch(error => {
      if (error.name !== 'AbortError') crosstalkStatus.textContent = '背景音乐无法播放';
    });
  } else crosstalk.pause();
}

function hideControls() {
  clearTimeout(hideTimer);
  controls.hidden = true;
  back.hidden = true;
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideControls, 2800);
}

function togglePlayback(player = movie) {
  if (!player.hasAttribute('src') || (player === movie && current === '0' && movie.ended)) return;
  if (player.paused) player.play().catch(error => {
    if (error.name === 'AbortError') return;
    if (player === greetingVideo) finishMovie();
    else restoreIntro();
  });
  else player.pause();
}

startMovie.addEventListener('click', () => {
  hideControls();
  togglePlayback();
});
stage.addEventListener('pointermove', event => {
  if (Object.hasOwn(films, current) || stage.dataset.state !== 'video') return;
  if (movie.hidden || event.pointerType !== 'mouse' || !(event.movementX || event.movementY)) return;
  controls.hidden = false;
  updatePlayback();
  scheduleHide();
});
movie.addEventListener('pause', updatePlayback);
movie.addEventListener('play', updatePlayback);
movie.addEventListener('timeupdate', refreshTime);
movie.addEventListener('durationchange', refreshTime);
controls.addEventListener('pointerdown', () => clearTimeout(hideTimer));
controls.addEventListener('pointerup', scheduleHide);
controls.addEventListener('pointercancel', scheduleHide);
toggle.addEventListener('click', () => togglePlayback());
seek.addEventListener('input', () => {
  movie.currentTime = seek.valueAsNumber;
  scheduleHide();
});
volume.addEventListener('input', () => {
  movie.muted = false;
  movie.volume = volume.valueAsNumber;
  scheduleHide();
});
sound.addEventListener('click', () => {
  if (movie.volume === 0) {
    movie.volume = 1;
    movie.muted = false;
  } else movie.muted = !movie.muted;
  scheduleHide();
});
movie.addEventListener('volumechange', () => {
  const silent = movie.muted || movie.volume === 0;
  sound.classList.toggle('silent', silent);
  sound.setAttribute('aria-label', silent ? '取消静音' : '静音');
  volume.value = movie.muted ? 0 : movie.volume;
});
crosstalk.addEventListener('pause', updateCrosstalkPlayback);
crosstalk.addEventListener('ended', updateCrosstalkPlayback);
crosstalk.addEventListener('play', () => {
  crosstalkStatus.textContent = '';
  updateCrosstalkPlayback();
});
crosstalk.addEventListener('timeupdate', refreshCrosstalkTime);
crosstalk.addEventListener('durationchange', refreshCrosstalkTime);
crosstalkToggle.addEventListener('click', toggleCrosstalk);
crosstalkSeek.addEventListener('input', () => {
  crosstalk.currentTime = crosstalkSeek.valueAsNumber;
});
crosstalkVolume.addEventListener('input', () => {
  crosstalk.muted = false;
  crosstalk.volume = crosstalkVolume.valueAsNumber;
});
crosstalkSound.addEventListener('click', () => {
  if (crosstalk.volume === 0) {
    crosstalk.volume = 1;
    crosstalk.muted = false;
  } else crosstalk.muted = !crosstalk.muted;
});
crosstalk.addEventListener('volumechange', () => {
  const silent = crosstalk.muted || crosstalk.volume === 0;
  crosstalkSound.classList.toggle('silent', silent);
  crosstalkSound.setAttribute('aria-label', silent ? '取消静音' : '静音');
  crosstalkVolume.value = crosstalk.muted ? 0 : crosstalk.volume;
});
crosstalk.addEventListener('error', () => {
  if (crosstalk.hasAttribute('src')) crosstalkStatus.textContent = '背景音乐无法播放';
});
movie.addEventListener('error', restoreIntro);
movie.addEventListener('ended', () => {
  if (current === '0') playOpeningGreeting();
  else finishMovie();
});
greetingVideo.addEventListener('ended', finishMovie);
greetingVideo.addEventListener('error', () => {
  if (!greeting.hidden && stage.dataset.state === 'video') finishMovie();
});
back.addEventListener('click', () => leaveIntro());
stage.addEventListener('click', event => {
  if (stage.dataset.state !== 'crosstalk' || event.target.closest('#crosstalk-panel')) return;
  back.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { back.hidden = true; }, 5000);
});
window.addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('keydown', event => {
  if (stage.dataset.state === 'leaving' || stage.dataset.state === 'farewell') return;
  // A touched slider or button may retain focus. Block its native keyboard actions.
  if (stage.dataset.state === 'video') {
    event.preventDefault();
    if (event.repeat || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.ctrlKey && event.key === 'Enter') welcome();
    else if (!event.ctrlKey && event.key === ' ') togglePlayback(greeting.hidden ? movie : greetingVideo);
    return;
  }
  if (event.repeat || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (current) leaveIntro();
    }
    return;
  }
  if (event.shiftKey) return;
  if (stage.dataset.state === 'crosstalk') {
    if (event.key === ' ') {
      event.preventDefault();
      toggleCrosstalk();
    }
    return;
  }
  if (!current) {
    const key = /^Numpad[0-9]$/.test(event.code) ? event.code.slice(-1) : event.key;
    const filmKey = event.code === 'Minus' ? '-' : key;
    if (Object.hasOwn(films, filmKey) && event.code !== 'NumpadSubtract') {
      event.preventDefault();
      playFilm(filmKey);
    } else if (key === '9') {
      event.preventDefault();
      stage.dataset.state = 'leaving';
      backgroundMusic.fadeOut(() => location.replace('diagnostics.html'));
    } else if (key === '1') {
      stage.dataset.state = 'leaving';
      backgroundMusic.fadeOut(() => location.replace('index.html'));
    }
    else if (Object.hasOwn(programs, key)) {
      if (!programs[key].speech) backgroundMusic.fadeOut();
      if (programs[key].video) prepareVideo(key);
      else announce(key);
    }
  } else if (stage.dataset.state === 'intro' && event.key === ' ' && programs[current].video) {
    event.preventDefault();
    prepareVideo(current);
  }
});
tick();
