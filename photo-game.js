'use strict';

// Both the preview and game use the same two rectangles in upright coordinates.
function drawPhoto(canvas, image, file, t) {
  const ctx = canvas.getContext('2d');
  const from = file.region, to = file.reveal;
  const mix = key => from[key] + (to[key] - from[key]) * t;
  const iw = image.naturalWidth, ih = image.naturalHeight;
  let x = mix('x') * iw, y = mix('y') * ih;
  const w = mix('w') * iw, h = mix('h') * ih;
  const scale = Math.min(canvas.width/w, canvas.height/h);
  const height = h * scale;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (file.rotate === 180) {
    x = iw - x - w;
    y = ih - y - h;
    ctx.translate(canvas.width, canvas.height);
    ctx.rotate(Math.PI);
  }
  ctx.drawImage(image, x,y,w,h, (canvas.width-w*scale)/2, (canvas.height-height)/2, w*scale,height);
  ctx.restore();
  canvas.style.filter = file.brightness > 1 ? 'brightness(' + file.brightness + ')' : '';
  return height / canvas.height;
}

function createPhotoGame() {
  const canvas = $('#clue');
  const watermark = $('#answer-watermark');
  let watermarkRepeats = 0;
  let file, image, progress = 0;
  const clueKey = clue => JSON.stringify([clue.name, clue.stamp, clue.answer,
    clue.order, clue.region, clue.rotate, clue.brightness]);

  function paint(t) {
    progress = t;
    return drawPhoto(canvas, image, file, t);
  }
  function showWatermark(answer, heightFraction) {
    watermark.style.top = `${(1 - heightFraction) * 50}%`;
    watermark.style.height = `${heightFraction * 100}%`;
    const repeat = document.createElement('div');
    repeat.className = 'answer-watermark-repeat';
    const name = document.createElement('span');
    name.textContent = answer;
    repeat.append(name);
    watermark.append(repeat);
    const count = Math.ceil(watermark.clientWidth / name.getBoundingClientRect().width);
    repeat.remove();
    if (count === watermarkRepeats) return;
    watermarkRepeats = count;
    for (let i = 1; i < count; i++) repeat.append(name.cloneNode(true));
    const rows = Array.from({length: 5}, () => {
      const row = document.createElement('div');
      row.className = 'answer-watermark-row';
      const track = document.createElement('div');
      track.className = 'answer-watermark-track';
      track.append(repeat.cloneNode(true), repeat.cloneNode(true));
      row.append(track);
      return row;
    });
    watermark.replaceChildren(...rows);
  }
  function resize() {
    if (!canvas.clientWidth || !image?.naturalWidth) return;
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    const heightFraction = paint(progress);
    if (stage.dataset.state === 'photo-result') showWatermark($('#filename').textContent, heightFraction);
  }
  new ResizeObserver(resize).observe(canvas);
  async function play(saved, advance = false) {
    const previous = saved?.media?.key ?? (file && clueKey(file));
    enter('photo-loading');
    image = file = null;
    canvas.width = 1;
    watermark.replaceChildren();
    watermarkRepeats = 0;
    $('#filename').textContent = '';
    $('#verdict').textContent = '';
    const library = await window.game.photos().catch(() => null);
    if (!library) return enter('no-photos');
    let {fixed, files} = library;
    if (!fixed) {
      files = files.flatMap(f => f.regions.map(region => ({
        ...f, region, reveal: {x:0, y:0, w:1, h:1}
      })));
    }
    const index = files.findIndex(candidate => clueKey(candidate) === previous);
    const nextSlot = saved?.media?.order ?? Number(sessionStorage.getItem('photo-next-v1') || 0);
    const start = index >= 0 ? index + Number(advance) : fixed
      ? Math.max(0, files.findIndex(candidate => candidate.order >= nextSlot)) : 0;
    if (index < 0) saved = undefined;
    for (let offset = 0; offset < files.length; offset++) {
      const i = (start + offset) % files.length;
      const candidate = files[i];
      const nextImage = new Image();
      nextImage.src = candidate.url;
      try { await nextImage.decode(); } catch { continue; }
      file = candidate;
      image = nextImage;
      if (index !== i) saved = undefined;
      if (!saved) elapsed = 0;
      if (fixed) setRound(round, file.order + 1);
      progress = 0;
      if (saved?.state === 'result') showPhotoResult(saved.winner);
      else if (saved) restorePlayState(saved);
      else startPlaying();
      resize();
      return;
    }
    enter('no-photos');
  }
  async function reveal(winner) {
    enter('revealing');
    saveGame();
    const current = await window.game.photos().catch(() => null);
    if (!current?.files.some(f => f.name === file.name && f.stamp === file.stamp &&
        (current.fixed ? clueKey(f) === clueKey(file) : f.regions.some(region => clueKey({ ...f, region }) === clueKey(file))))) {
      return beginRound(undefined, true);
    }
    const start = performance.now();
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1650;
    const ratio = Math.max(file.region.w/file.reveal.w, file.region.h/file.reveal.h);
    function frame(now) {
      const t = duration ? Math.max(0, Math.min(1,(now-start)/duration)) : 1;
      const eased = t*t*(3-2*t);
      paint(ratio >= .999 ? eased : (ratio ** (1-eased)-ratio)/(1-ratio));
      if (t < 1) return requestAnimationFrame(frame);
      showPhotoResult(winner);
    }
    requestAnimationFrame(frame);
  }

  function showPhotoResult(winner) {
    const title = $('#filename');
    title.textContent = file.answer || file.name;
    $('#verdict').textContent = (winner ? winner + ' 回答正确！' : '本轮无人答对') + '　·　按空格键进入下一轮';
    progress = 1;
    enter('photo-result');
    resize();
    title.style.fontSize = '';
    let size = parseFloat(getComputedStyle(title).fontSize);
    while (title.scrollHeight > title.clientHeight + 1 && size > 12) {
      size *= .9;
      title.style.fontSize = size + 'px';
    }
    saveGame();
  }

  return { play, reveal, snapshot: () => file && { key: clueKey(file), order: file.order } };
}
