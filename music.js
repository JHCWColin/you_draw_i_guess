'use strict';

// The player is only created in 听歌识曲. Never put the filename in the playback UI.
function createMusicPlayer() {
  let tracks = [];
  let current;
  let audio;

  function message(heading, tip) {
    tracks = [];
    $('#music-notice').textContent = heading;
    $('#music-tip').textContent = tip;
    enter('music-error');
  }

  function failed() {
    message('无法播放音乐', '请检查 music 文件夹里的 MP3 文件');
  }

  function listen() {
    $('#music-status').textContent = '请听音乐';
    startPlaying();
  }

  async function playRound(number) {
    enter('music-loading');
    $('#recap-title').textContent = '';
    audio?.pause();
    if (!tracks.length) {
      try {
        tracks = await window.game.musicTracks();
      } catch {
        return message('无法读取音乐文件夹', '请检查 music 文件夹是否存在');
      }
      if (!tracks.length) {
        return message('还没有歌曲', '请把 MP3 文件放进 music 文件夹');
      }
    }
    // Start a fresh player so a delayed event from a previous round cannot end this one.
    if (audio) audio.onended = audio.onerror = null;
    audio = new Audio();
    audio.onended = () => {
      if (stage.dataset.state !== 'music') return;
      stopClock();
      enter('ended');
      $('#music-status').textContent = '播放完毕 · 按 0 重播';
    };
    while (tracks.length) {
      const index = (number - 1) % tracks.length;
      current = tracks[index];
      audio.src = current.url;
      try {
        await audio.play();
      } catch {
        // Remove unreadable files from this session without revealing their names.
        tracks.splice(index, 1);
        continue;
      }
      audio.onerror = failed;
      listen();
      return;
    }
    failed();
  }

  function fitTitle() {
    const title = $('#recap-title');
    title.style.fontSize = '';
    let size = parseFloat(getComputedStyle(title).fontSize);
    while (title.scrollHeight > title.clientHeight && size > 16) {
      size *= .9;
      title.style.fontSize = size + 'px';
    }
  }

  return {
    playRound,
    fitTitle,
    get title() { return current.title; },
    pause() { audio?.pause(); },
    async resume() {
      enter('music-loading');
      try {
        await audio.play();
        listen();
      } catch {
        failed();
      }
    },
  };
}
