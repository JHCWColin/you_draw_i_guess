'use strict';

// The player is only created in 听歌识曲. Never put the filename in the playback UI.
function createMusicPlayer() {
  let tracks = [];
  let current;
  let audio;
  let fading;
  let frame;
  const fadeMs = 1600;
  const title = $('#recap-title');
  const cover = $('#cover');
  const credits = $('#credits');
  const stats = $('#result .stats');
  const sleeve = $('#sleeve');
  cover.onerror = () => { sleeve.hidden = true; };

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

  function endFade() {
    cancelAnimationFrame(frame);
    fading?.pause();
    fading = null;
    if (audio) audio.volume = 1;
  }

  function crossfade() {
    const start = performance.now();
    function step(now) {
      const fraction = Math.min(1, Math.max(0, (now - start) / fadeMs));
      fading.volume = 1 - fraction;
      audio.volume = fraction;
      if (fraction < 1) frame = requestAnimationFrame(step);
      else endFade();
    }
    frame = requestAnimationFrame(step);
  }

  async function playRound(saved) {
    const advance = stage.dataset.state === 'result';
    enter('music-loading');
    endFade();
    title.textContent = '';
    credits.replaceChildren();
    credits.hidden = sleeve.hidden = true;
    cover.removeAttribute('src');
    if (!tracks.length) {
      try {
        const playlist = await window.game.musicTracks();
        tracks = playlist.tracks;
        const finished = saved?.state === 'result';
        const index = tracks.findIndex(track => track.url === saved?.media?.url);
        if (!saved || index === -1 || saved.round + Number(finished) !== playlist.round) {
          saved = undefined;
          elapsed = 0;
        } else if (!finished) {
          tracks = tracks.slice(index).concat(tracks.slice(0, index));
        }
        setRound(saved?.round ?? playlist.round);
      } catch {
        return message('无法读取音乐文件夹', '请检查 music 文件夹是否存在');
      }
      if (!tracks.length) {
        return message('还没有歌曲', '请把 MP3 文件放进 music 文件夹');
      }
    }
    // Start a fresh player so a delayed event from a previous round cannot end this one.
    if (audio) {
      audio.onended = audio.onerror = null;
      if (advance && !audio.paused && !audio.ended) fading = audio;
      else audio.pause();
    }
    audio = new Audio();
    if (fading) audio.volume = 0;
    audio.onended = () => {
      if (stage.dataset.state !== 'music') return;
      stopClock();
      enter('ended');
      $('#music-status').textContent = '播放完毕 · 按 0 重播';
      saveGame();
    };
    while (tracks.length) {
      current = { ...(saved?.state === 'result'
        ? tracks.find(track => track.url === saved.media.url) : tracks[0]) };
      audio.src = current.url;
      try {
        if (saved) {
          await new Promise((resolve, reject) => {
            audio.onloadedmetadata = resolve;
            audio.onerror = reject;
          });
          audio.onloadedmetadata = audio.onerror = null;
          if (Number.isFinite(saved.media.position)) audio.currentTime = Math.min(audio.duration, saved.media.position);
        }
        if (!saved || saved.state === 'music') await audio.play();
      } catch {
        // Remove unreadable files from this session without revealing their names.
        if (saved?.state === 'result') setRound(saved.round + 1);
        else tracks.shift();
        saved = undefined;
        elapsed = 0;
        continue;
      }
      audio.onerror = failed;
      setRound(round, current.number);
      if (fading) crossfade();
      const track = current;
      const details = window.game.musicDetails(track.url).then(tags => {
        if (current !== track) return;
        Object.assign(current, tags, { title: tags.title || track.title,
          translation: tags.translation || track.translation, artist: tags.artist || track.artist });
        if (stage.dataset.state === 'result') reveal();
      }).catch(() => {}); // The filename is enough for a playable round.
      if (saved) {
        // Restoring a result page waits for tags so the revealed title is complete on first paint.
        if (saved.state === 'result') await details;
        if (current !== track) return;
        $('#music-status').textContent = saved.state === 'ended' ? '播放完毕 · 按 0 重播' : '请听音乐';
        restorePlayState(saved);
      } else listen();
      return;
    }
    endFade();
    failed();
  }

  function fitResult() {
    if (stage.dataset.state !== 'result') return;
    stats.style.fontSize = '';
    let size = parseFloat(getComputedStyle(stats).fontSize);
    while (stats.scrollHeight > stats.clientHeight && size > 14) {
      size = Math.max(14, size * .94);
      stats.style.fontSize = size + 'px';
    }
  }
  window.addEventListener('resize', fitResult);

  function reveal() {
    title.textContent = current.translation ? `${current.title}（${current.translation}）` : current.title;
    if (current.cover) {
      cover.src = current.cover;
      sleeve.hidden = false;
    }
    const seconds = Math.floor(audio.duration);
    const length = Number.isFinite(seconds)
      ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
    credits.replaceChildren();
    for (const [label, value] of [
      ['艺人', current.artist], ['专辑', current.album], ['作曲', current.composer],
      ['作词', current.lyricist], ['时长', length],
    ]) {
      if (!value) continue;
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      credits.append(term, detail);
    }
    credits.hidden = !credits.childElementCount;
    fitResult();
  }

  return {
    playRound,
    reveal,
    snapshot: () => current && { url: current.url, position: audio.currentTime },
    get title() { return current.title; },
    finish(round) {
      audio.onended = audio.onerror = null;
      window.game.finishTrack(tracks[0].url, round);
      tracks.push(tracks.shift());
    },
    pause() {
      audio.pause();
      endFade();
    },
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
