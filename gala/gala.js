'use strict';
window.game.setAmbientMode(false);

const programs = {
  2: { title: '踩雷', type: '相声', performers: '刘昱灿、陈元希', blackout: true, back: true },
  3: { title: '致：黯淡星', type: '歌曲', performers: '陈元希、王景弘', video: true },
  4: { title: '打上花火', type: '歌曲', performers: '董顺航、王景弘', video: true },
  5: { title: '修炼爱情', type: '歌曲', performers: '鞠昊宇', video: true },
  6: { title: '拼接遗憾', type: '歌曲', performers: '曲洪涛', back: true },
  7: { title: 'BEYANGDE', type: '歌曲', performers: '历承然、王睿、刘家瑞、潘峻锋', video: true },
  8: { title: '羌羌水越来', type: '歌曲', performers: '董顺航', video: true, versions: true },
};

const stage = document.querySelector('#stage');
const winter = document.querySelector('#winter');
const movie = document.querySelector('#performance');
const startMovie = document.querySelector('#start-movie');
const versions = document.querySelector('#versions');
const backgroundMusic = createBackgroundMusic();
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

function clearMovie() {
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
}

function resumeLandscape() {
  clearMovie();
  winter.play().catch(() => {}); // The landscape still has a local poster.
}

function welcome() {
  const fromOpening = Object.hasOwn(films, current);
  clearTimeout(timer);
  current = '';
  stage.dataset.state = 'gala';
  back.hidden = true;
  resumeLandscape();
  if (fromOpening) fadeInStage();
  backgroundMusic.fadeIn();
  tick();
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

function finishMovie() {
  if (!Object.hasOwn(films, current)) return welcome();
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
  intro.classList.toggle('ensemble', key === '7');
  intro.textContent = '接下来请欣赏' + item.performers + '带来的' + item.type;
  title.textContent = item.title;
  stage.dataset.state = videoIntro ? 'overture' : 'intro';
  back.hidden = videoIntro || (!item.back && !item.video);
  if (item.blackout) {
    timer = setTimeout(() => {
      stage.dataset.state = 'black';
      back.hidden = true;
      winter.pause();
    }, 5000);
  }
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

function hideControls() {
  clearTimeout(hideTimer);
  controls.hidden = true;
  back.hidden = true;
}

function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideControls, 2800);
}

function togglePlayback() {
  if (!movie.hasAttribute('src')) return;
  if (movie.paused) movie.play().catch(error => {
    if (error.name !== 'AbortError') restoreIntro();
  });
  else movie.pause();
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
toggle.addEventListener('click', togglePlayback);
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
movie.addEventListener('error', restoreIntro);
movie.addEventListener('ended', finishMovie);
back.addEventListener('click', welcome);
stage.addEventListener('click', event => {
  if (stage.dataset.state !== 'black') return;
  back.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { back.hidden = true; }, 5000);
});
window.addEventListener('contextmenu', event => event.preventDefault());
window.addEventListener('keydown', event => {
  if (stage.dataset.state === 'leaving') return;
  // A touched slider or button may retain focus. Block its native keyboard actions.
  if (stage.dataset.state === 'video') {
    event.preventDefault();
    if (event.repeat || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.ctrlKey && event.key === 'Enter') welcome();
    else if (!event.ctrlKey && event.key === ' ') togglePlayback();
    return;
  }
  if (event.repeat || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (current) welcome();
    }
    return;
  }
  if (event.shiftKey) return;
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
      backgroundMusic.fadeOut();
      if (programs[key].video) prepareVideo(key);
      else announce(key);
    }
  } else if (stage.dataset.state === 'intro' && event.key === ' ' && programs[current].video) {
    event.preventDefault();
    prepareVideo(current);
  }
});
tick();
