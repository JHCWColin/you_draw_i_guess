'use strict';

const keyStatus = document.querySelector('#keyboard-status');
const checkList = document.querySelector('#checks');
const checkedAt = document.querySelector('#checked-at');
const sequenceStatus = document.querySelector('#sequence-status');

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
  sequenceStatus.textContent = `${data.programs.sequence}。节目视频 ${readyMedia} / ${data.programs.mediaExpected} 项可读，节目 2 与 6 使用报幕页。`;
  checkedAt.textContent = `刚刚检查 ${data.checkedAt}`;
}

async function refresh() {
  checkList.replaceChildren(statusCard('正在检查', '正在读取工作区配置与素材。'));
  sequenceStatus.textContent = '正在核对节目与视频';
  try {
    render(await window.game.diagnostics());
  } catch {
    checkList.replaceChildren(statusCard('诊断服务', '读取失败。请检查程序文件后重新启动。', 'error'));
    sequenceStatus.textContent = '节目列表读取失败';
  }
}

document.querySelector('#refresh').addEventListener('click', refresh);
document.querySelector('#enter').addEventListener('click', () => {
  window.game.setAmbientMode(false);
  location.replace('gala.html');
});
window.game.setAmbientMode(false);
refresh();
