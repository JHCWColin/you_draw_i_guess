'use strict';

const keyStatus = document.querySelector('#keyboard-status');
const checkList = document.querySelector('#checks');
const checkedAt = document.querySelector('#checked-at');
const sequenceStatus = document.querySelector('#sequence-status');
const blockedNames = document.querySelector('#blocked-names');
const missingNames = document.querySelector('#missing-names');
const mediaResults = document.querySelector('#media-results');
const progressSummary = document.querySelector('#progress-summary');
const resetStatus = document.querySelector('#reset-status');
const resetButton = document.querySelector('#reset-progress');
const gameNames = {
  drawing: '你画我猜', acting: '你演我猜', puzzle: '双人拼图', music: '听歌识曲', photo: '猜猜背',
};

const labels = {
  '1': '数字键 1', '2': '数字键 2', '3': '数字键 3', '4': '数字键 4', '5': '数字键 5',
  '6': '数字键 6', '7': '数字键 7', '8': '数字键 8', '9': '数字键 9', '0': '数字键 0',
  minus: '减号键', space: '空格', enter: 'Enter', letter: 'A-Z 字母键', p: 'P', 'ctrl-enter': 'Ctrl + Enter',
};

function markKey(key) {
  const chip = document.querySelector(`[data-key="${key}"]`);
  if (!chip) return;
  chip.dataset.seen = 'true';
  chip.setAttribute('aria-label', `${labels[key]} 已收到`);
  keyStatus.dataset.state = 'seen';
  keyStatus.textContent = `${labels[key]} 已收到`;
}

window.addEventListener('keydown', event => {
  if (event.repeat) return;
  let tested;
  if (event.ctrlKey && event.key === 'Enter') tested = 'ctrl-enter';
  else if (event.code === 'Minus') tested = 'minus';
  else if (event.code === 'Space') tested = 'space';
  else if (event.key === 'Enter') tested = 'enter';
  else if (/^Numpad[0-9]$/.test(event.code)) tested = event.code.slice(-1);
  else if (/^Digit[0-9]$/.test(event.code)) tested = event.code.slice(-1);
  else if (/^Key[A-Z]$/.test(event.code)) tested = event.code === 'KeyP' ? 'p' : 'letter';
  if (!tested) return;
  if (event.target.closest('button') && !event.ctrlKey) return;
  event.preventDefault();
  markKey(tested);
});

function statusCard(title, detail, state = 'ok') {
  const card = document.createElement('article');
  card.className = 'status-card';
  card.dataset.state = state;
  const top = document.createElement('div');
  top.className = 'card-top';
  const dot = document.createElement('i');
  dot.className = 'status-dot';
  dot.setAttribute('aria-hidden', 'true');
  const label = document.createElement('strong');
  label.textContent = title;
  const description = document.createElement('p');
  description.textContent = detail;
  top.append(dot, label);
  card.append(top, description);
  return card;
}

function seconds(value) {
  const time = Math.max(0, Math.floor(value));
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
}

function describeProgress(data) {
  const saved = data.gameProgress?.saved ?? [];
  const parts = ['drawing', 'acting', 'puzzle', 'music', 'photo']
    .filter(mode => saved.includes(mode)).map(mode => gameNames[mode]);
  if (data.musicGame?.progress?.present && !saved.includes('music')) parts.push('听歌识曲歌单游标');
  const invalid = data.gameProgress?.invalid?.length ?? 0;
  if (!parts.length && !invalid) return '当前没有本机游戏记录，所有游戏都从头开始。';
  let text = `已保存：${parts.join('、') || '无'}`;
  if (invalid) text += `；另有 ${invalid} 个记录文件格式需检查`;
  return text + '。';
}

function render(data) {
  const drawing = data.questions.drawing;
  const acting = data.questions.acting;
  const imageCount = data.photos.available;
  const checkRows = [
    ['启动方式', `${data.runtime.mode}，Electron ${data.runtime.electron}`, true],
    ['本机时钟与屏幕', `${data.runtime.localTime} ${data.runtime.timeZone}，${data.runtime.display.width} × ${data.runtime.display.height}，${data.runtime.display.kiosk ? '全屏' : '非全屏'}`, Boolean(data.runtime.display.kiosk)],
    ['拼音首字母名单', data.roster.ready
      ? `已读取 ${data.roster.entries} 条，姓名不显示`
      : data.roster.readable ? '名单中未找到拼音首字母记录' : '名单文件不可读', data.roster.ready],
    ['你画我猜题库', drawing.ready ? `${drawing.count} 题，内容隐藏` : '题库不可用', drawing.ready],
    ['你演我猜题库', acting.ready ? `${acting.count} 题，内容隐藏` : '题库不可用', acting.ready],
    ['猜猜背与放映名单', data.photos.ready
      ? `${imageCount} 张可用。名单${data.photos.consentList.available ? `已读取 ${data.photos.consentList.entries} 条` : '当前无文件'}，姓名不显示`
      : '照片题单不可用', data.photos.ready],
    ['双人拼图题图', `${data.puzzle.available} / ${data.puzzle.expected} 张素材可读`, data.puzzle.imagesValid],
    ['听歌识曲', data.musicGame.ready
      ? `${data.musicGame.tracks} 首，题目内容隐藏，${data.musicGame.fixedOrder ? '固定顺序可读' : '顺序需检查'}`
      : '曲库不可用', data.musicGame.ready && data.musicGame.fixedOrder],
    ['歌曲进度记录', data.musicGame.progress.readable
      ? '进度文件可读'
      : data.musicGame.progress.present ? '进度文件存在但格式需检查' : '尚无进度记录，将从头开始',
    !data.musicGame.progress.present || data.musicGame.progress.readable],
    ['主持背景音乐', `${data.backgroundMusic.loaded} / ${data.backgroundMusic.expected} 首，统一 ${data.backgroundMusic.targetLufs} LUFS`,
      data.backgroundMusic.loaded === data.backgroundMusic.expected],
    ['随机顺序与续播', data.backgroundMusic.positionMemory
      ? data.backgroundMusic.orderRemembered
        ? `顺序已保存，第 ${data.backgroundMusic.rememberedTrack} 首 ${seconds(data.backgroundMusic.rememberedSeconds)}`
        : '播放顺序与位置记忆可用，首次播放将自动记录'
      : '进度文件夹不可写', data.backgroundMusic.positionMemory],
    ['主界面背景音乐', data.programs.mainThemeReady ? '《方兴》素材可读' : '《方兴》素材缺失', data.programs.mainThemeReady],
  ];
  checkList.replaceChildren(...checkRows.map(([title, detail, ready]) => statusCard(title, detail, ready ? 'ok' : 'error')));
  const readyMedia = data.programs.media.filter(item => item.ready).length;
  sequenceStatus.textContent = `${data.programs.sequence}。节目媒体 ${readyMedia} / ${data.programs.mediaExpected} 项可读；2 号含相声音频条，3 号使用报幕页，6 号播放视频。`;
  checkedAt.textContent = `刚刚检查 ${data.checkedAt}`;
  blockedNames.textContent = data.photos.consentList.names.length
    ? data.photos.consentList.names.join('、') : '没有记录';
  missingNames.textContent = data.photos.missingNames.length
    ? data.photos.missingNames.join('、') : '没有发现缺少照片的名单';
  progressSummary.textContent = describeProgress(data);
}

async function refresh() {
  checkList.replaceChildren(statusCard('正在检查', '正在读取工作区配置与素材。'));
  sequenceStatus.textContent = '正在核对节目与视频';
  try {
    render(await window.game.diagnostics());
  } catch {
    checkList.replaceChildren(statusCard('诊断服务', '读取失败。请检查程序文件后重新启动。', 'error'));
    sequenceStatus.textContent = '节目列表读取失败';
    progressSummary.textContent = '读取游戏存档失败。';
  }
}

let resetTimer;
let resetting = false;
function disarmReset() {
  clearTimeout(resetTimer);
  resetButton.dataset.armed = 'false';
  resetButton.textContent = '重置本机答题记录';
}

resetButton.addEventListener('click', async () => {
  if (resetting) return;
  if (resetButton.dataset.armed !== 'true') {
    resetButton.dataset.armed = 'true';
    resetButton.textContent = '再次点击确认重置';
    clearTimeout(resetTimer);
    resetTimer = setTimeout(disarmReset, 4000);
    return;
  }
  disarmReset();
  resetting = true;
  resetButton.disabled = true;
  try {
    const result = await window.game.resetProgress();
    if (!result?.ok) throw new Error('reset failed');
    try {
      sessionStorage.removeItem('photo-next-v1');
      sessionStorage.removeItem('puzzle-next-v1');
    } catch { /* Session storage unavailable. */ }
    resetStatus.hidden = false;
    resetStatus.dataset.state = 'ok';
    resetStatus.textContent = '已重置本机答题记录，下次进入各游戏将从第 1 轮重新开始。';
    await refresh();
  } catch {
    resetStatus.hidden = false;
    resetStatus.dataset.state = 'error';
    resetStatus.textContent = '重置失败，请检查存档文件夹是否可写后重试。';
  } finally {
    resetting = false;
    resetButton.disabled = false;
  }
});

document.querySelector('#refresh').addEventListener('click', refresh);
document.querySelector('#enter').addEventListener('click', () => {
  window.game.setAmbientMode(false);
  location.replace('gala.html');
});
document.querySelector('#quit').addEventListener('click', () => window.game.quit());
document.querySelector('#media-test').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  mediaResults.hidden = false;
  mediaResults.textContent = '正在逐项读取音频与视频编码信息…';
  try {
    const rows = await window.game.mediaSelfTest();
    const failed = rows.filter(row => !row.ok);
    mediaResults.textContent = rows.length
      ? `已检查 ${rows.length} 项，${failed.length ? `失败 ${failed.length} 项：${failed.map(row => `${row.key}（${row.error}）`).join('、')}` : '全部通过，可正常读取媒体元数据。'}`
      : '没有找到可检查的音频或视频文件。';
  } catch {
    mediaResults.textContent = '音视频自检服务读取失败。';
  } finally {
    button.disabled = false;
  }
});
window.game.setAmbientMode(false);
refresh();
