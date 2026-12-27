const startButton = document.querySelector('#start');
const resetButton = document.querySelector('#reset');
const roulette = document.querySelector('#roulette');
const reel = roulette.querySelector('.reel');
const reelWindow = roulette.querySelector('.reel-window');
const drawTitle = roulette.querySelector('h2');
const puzzleSize = document.querySelector('#puzzle-size');
const tugBar = document.querySelector('#tug-bar');
const tugMarker = tugBar.querySelector('.tug-marker');
const tugStatus = document.querySelector('#tug-status');
const teamScores = [document.querySelector('#red-score'), document.querySelector('#blue-score')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
window.game.setAmbientMode(true);
const topicNames = {
  '151288374_p0_master1200.jpg': '星野',
  'mountains.jpg': '群山',
};

function puzzleGrid(ratio) {
  let best;
  let bestScore = Infinity;
  for (let columns = 2; columns <= 10; columns++) {
    for (let rows = 2; rows <= 10; rows++) {
      const count = columns * rows;
      if (count < 20 || count > 25) continue;
      const score = Math.abs(Math.log(columns / rows / ratio)) + Math.abs(count - 22) * 0.022;
      if (score >= bestScore) continue;
      best = { columns, rows };
      bestScore = score;
    }
  }
  return best;
}

function scaledImage(source, limit) {
  const width = source.naturalWidth ?? source.width;
  const height = source.naturalHeight ?? source.height;
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function loadPool() {
  const puzzles = [];
  for (const {file, number} of await window.game.puzzleImages()) {
    const image = new Image();
    image.src = `assets/${encodeURIComponent(file)}`;
    try {
      await image.decode();
      const photo = scaledImage(image, 1600);
      puzzles.push({ number, name: Object.hasOwn(topicNames, file) ? topicNames[file] : file.replace(/\.[^.]+$/, ''),
        photo, preview: scaledImage(photo, 320), ...puzzleGrid(photo.width / photo.height) });
    } catch {
      console.warn('跳过无法读取的题图', file);
    } finally {
      image.removeAttribute('src');
    }
  }
  return puzzles;
}
const players = Array.from(document.querySelectorAll('.player'), (element) => ({
  element,
  status: element.querySelector('.player-status'),
  name: element.querySelector('h2').textContent,
  timer: element.querySelector('.timer'),
  progress: element.querySelector('.progress'),
  count: element.querySelector('.progress b'),
  total: element.querySelector('.progress-total'),
  countdown: element.querySelector('.countdown'),
  result: element.querySelector('.player-result'),
  celebration: new Celebration(element.querySelector('.celebration')),
  finish: null,
}));

let phase = 'ready';
let startAt = 0;
let raceFrame;
let drawTimer;
let drawAnimation;
let currentPuzzle;
let pool;
const cursorKey = 'puzzle-next-v1';
function nextPuzzle() {
  const next = Number(sessionStorage.getItem(cursorKey) || 1);
  return pool.find(p => p.number >= next) || pool[0];
}

function formatTime(centiseconds) {
  const minutes = Math.floor(centiseconds / 6000);
  const seconds = Math.floor(centiseconds / 100) % 60;
  const fraction = centiseconds % 100;
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(minutes)}:${pad(seconds)}.${pad(fraction)}`;
}

function displayTime(player, elapsed) {
  const time = formatTime(elapsed);
  if (player.timer.textContent !== time) player.timer.textContent = time;
}

function setProgress(player, count) {
  const total = currentPuzzle.columns * currentPuzzle.rows - 1;
  player.count.textContent = count;
  player.total.textContent = ` / ${total}`;
  player.progress.setAttribute('aria-label', `已拼合 ${count} 次，共 ${total} 次`);
  updateTugOfWar(total);
}

function updateTugOfWar(total = currentPuzzle.columns * currentPuzzle.rows - 1) {
  const red = Number(players[0].count.textContent);
  const blue = Number(players[1].count.textContent);
  const position = Math.max(5, Math.min(95, 50 + (blue - red) / total * 45));
  const difference = Math.abs(red - blue);
  tugMarker.style.left = `${position}%`;
  tugBar.setAttribute('aria-valuenow', String(Math.round(position)));
  tugStatus.textContent = difference
    ? `${red > blue ? '红队' : '蓝队'}领先 ${difference} 片`
    : '双方进度相同';
  tugBar.setAttribute('aria-valuetext', `红队 ${red} 片，蓝队 ${blue} 片，${tugStatus.textContent}`);
  teamScores[0].textContent = String(red);
  teamScores[1].textContent = String(blue);
}

function onJoined(player, groups, timestamp) {
  setProgress(player, currentPuzzle.columns * currentPuzzle.rows - groups);
  if (groups > 1) return;

  player.finish = Math.max(0, Math.floor((timestamp - startAt) / 10));
  displayTime(player, player.finish);
  const other = players.find((candidate) => candidate !== player);
  if (other.finish === null) {
    player.status.textContent = '已完成';
    player.element.classList.add('winner');
    player.result.textContent = `${player.name}率先完成`;
    player.result.hidden = false;
    player.celebration.play();
    return;
  }

  phase = 'finished';
  startButton.disabled = false;
  startButton.textContent = '再来一局';
  const gap = Math.abs(player.finish - other.finish);
  for (const candidate of players) {
    const winner = candidate.finish === Math.min(player.finish, other.finish);
    candidate.element.classList.toggle('winner', winner);
    candidate.status.textContent = gap === 0 ? '并列第一' : winner ? '获胜' : '已完成';
    candidate.result.textContent = gap === 0 ? '并列第一' : winner ? `${candidate.name}获胜` : `慢 ${(gap / 100).toFixed(2)} 秒`;
    candidate.result.hidden = false;
    if (winner && candidate === player) candidate.celebration.play();
  }
}

function raceTick(now) {
  if (phase === 'countdown') {
    const remaining = Math.ceil((startAt - now) / 1000);
    if (remaining > 0) {
      for (const player of players) {
        const number = String(remaining);
        if (player.countdown.textContent !== number) player.countdown.textContent = number;
        player.countdown.hidden = false;
      }
    } else {
      phase = 'playing';
      startButton.textContent = '比赛进行中';
      for (const player of players) {
        player.countdown.hidden = true;
        player.status.textContent = '拼图中';
      }
    }
  }

  if (phase === 'playing') {
    const elapsed = Math.floor((now - startAt) / 10);
    for (const player of players) {
      if (player.finish === null) displayTime(player, elapsed);
    }
  }

  if (phase === 'countdown' || phase === 'playing') raceFrame = requestAnimationFrame(raceTick);
}

function resetRound(puzzle = currentPuzzle) {
  cancelAnimationFrame(raceFrame);
  clearTimeout(drawTimer);
  drawAnimation?.cancel();
  roulette.hidden = true;
  phase = 'ready';
  currentPuzzle = puzzle;
  puzzleSize.textContent = `第 ${puzzle.number} 题 · ${puzzle.columns} × ${puzzle.rows}`;
  startButton.disabled = false;
  startButton.textContent = '开始比赛';
  const seed = Math.floor(Math.random() * 4294967296);
  for (const player of players) {
    clearTimeout(player.rejectTimer);
    player.board.reset(puzzle, seed);
    player.celebration.stop();
    player.finish = null;
    player.element.classList.remove('winner');
    player.countdown.hidden = true;
    player.result.hidden = true;
    player.status.textContent = '等待开始';
    setProgress(player, 0);
    player.rejectTimer = undefined;
    displayTime(player, 0);
  }
}

function countdown(puzzle) {
  sessionStorage.setItem(cursorKey, String(puzzle.number + 1));
  resetRound(puzzle);
  phase = 'countdown';
  startButton.disabled = true;
  startButton.textContent = '准备开赛';
  for (const player of players) player.status.textContent = '准备';
  startAt = performance.now() + 3000;
  raceTick(performance.now());
}

startButton.addEventListener('click', () => {
  // The reel can show different previews, but the winner follows the printed order.
  const chosen = nextPuzzle();
  const pick = (choices) => choices[Math.floor(Math.random() * choices.length)];
  phase = 'drawing';
  startButton.disabled = true;
  startButton.textContent = '抽题中';
  for (const player of players) player.celebration.stop();

  const still = reducedMotion.matches;
  const previews = [chosen];
  const chosenIndex = still ? 0 : 13;
  if (!still) {
    const nextCard = (previous) => pool.length === 1 ? previous : pick(pool.filter((topic) => topic !== previous));
    while (previews.length <= chosenIndex) previews.unshift(nextCard(previews[0]));
    previews.push(nextCard(chosen));
  }
  reel.replaceChildren(...previews.map((puzzle) => {
    const card = document.createElement('div');
    card.className = 'topic-card';
    card.append(scaledImage(puzzle.preview, 320));
    const label = document.createElement('span');
    label.textContent = puzzle.name;
    card.append(label);
    return card;
  }));
  drawTitle.textContent = still ? chosen.name : '正在抽取本局题目';
  roulette.hidden = false;
  const center = (index) => {
    const card = reel.children[index];
    return `translateX(${(reelWindow.clientWidth - card.offsetWidth) / 2 - card.offsetLeft}px)`;
  };
  reel.style.transform = center(chosenIndex);
  const duration = still ? 0 : 1650;
  if (!still) {
    drawAnimation = reel.animate([{ transform: center(0) }, { transform: center(chosenIndex) }], {
      duration, easing: 'cubic-bezier(.14,.61,.19,1)',
    });
  }
  drawTimer = setTimeout(() => {
    drawTitle.textContent = `第 ${chosen.number} 题 · ${chosen.name} · ${chosen.columns} × ${chosen.rows}`;
    drawTimer = setTimeout(() => countdown(chosen), 550);
  }, duration);
});

resetButton.addEventListener('click', () => resetRound());

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === ' ') {
    event.preventDefault();
    startButton.click();
  }
});
window.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('blur', () => {
  for (const player of players) player.board?.cancelAll();
});

loadPool().then((loaded) => {
  pool = loaded;
  if (!pool.length) throw new Error('No usable puzzle images');
  for (const player of players) {
    player.board = new PuzzleBoard(
      player.element,
      () => phase === 'playing' && player.finish === null,
      (groups, timestamp) => onJoined(player, groups, timestamp),
      () => {
        player.status.textContent = '重叠超限，拼片已弹回';
        clearTimeout(player.rejectTimer);
        player.rejectTimer = setTimeout(() => {
          if (phase === 'playing' && player.finish === null) player.status.textContent = '拼图中';
        }, 1600);
      },
    );
  }
  resetRound(nextPuzzle());
  resetButton.disabled = false;
}).catch(() => {
  startButton.textContent = '图片不可用';
  document.querySelector('#load-error').hidden = false;
});
