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
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (file.rotate === 180) {
    x = iw - x - w;
    y = ih - y - h;
    ctx.translate(canvas.width, canvas.height);
    ctx.rotate(Math.PI);
  }
  ctx.drawImage(image, x,y,w,h, (canvas.width-w*scale)/2, (canvas.height-h*scale)/2, w*scale,h*scale);
  ctx.restore();
  canvas.style.filter = file.brightness > 1 ? 'brightness(' + file.brightness + ')' : '';
}

function createPhotoGame() {
  const canvas = $('#clue');
  let file, image, progress = 0, manualIndex = 0;
  const cursorKey = 'photo-next-v1';

  function paint(t) {
    progress = t;
    drawPhoto(canvas, image, file, t);
  }
  function resize() {
    if (!canvas.clientWidth || !image?.naturalWidth) return;
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    paint(progress);
  }
  new ResizeObserver(resize).observe(canvas);
  async function play() {
    enter('photo-loading');
    image = file = null;
    canvas.width = 1;
    $('#filename').textContent = '';
    $('#verdict').textContent = '';
    const library = await window.game.photos().catch(() => null);
    if (!library) return enter('no-photos');
    let {fixed, files} = library;
    // Use original slots, so dropping a photo cannot shift the next question.
    let start;
    if (fixed) {
      const next = Number(sessionStorage.getItem(cursorKey) || 0);
      start = Math.max(0, files.findIndex(f => f.order >= next));
    } else {
      files = files.flatMap(f => f.regions.map(region => ({
        ...f, region, reveal: {x:0, y:0, w:1, h:1}
      })));
      start = manualIndex;
    }
    for (let offset = 0; offset < files.length; offset++) {
      const i = (start + offset) % files.length;
      const candidate = files[i];
      const nextImage = new Image();
      nextImage.src = candidate.url;
      try { await nextImage.decode(); } catch { continue; }
      file = candidate;
      image = nextImage;
      if (fixed) {
        sessionStorage.setItem(cursorKey, String(file.order + 1));
        setRound(file.order + 1);
      } else manualIndex = i + 1;
      progress = 0;
      startPlaying();
      resize();
      return;
    }
    enter('no-photos');
  }
  async function reveal(winner) {
    enter('revealing');
    const current = await window.game.photos().catch(() => null);
    if (!current?.files.some(f => f.name === file.name && f.stamp === file.stamp &&
        f.answer === file.answer && f.order === file.order)) return beginRound();
    const start = performance.now();
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1650;
    const ratio = Math.max(file.region.w/file.reveal.w, file.region.h/file.reveal.h);
    function frame(now) {
      const t = duration ? Math.max(0, Math.min(1,(now-start)/duration)) : 1;
      const eased = t*t*(3-2*t);
      paint(ratio >= .999 ? eased : (ratio ** (1-eased)-ratio)/(1-ratio));
      if (t < 1) return requestAnimationFrame(frame);
      $('#filename').textContent = file.answer || file.name;
      $('#verdict').textContent = (winner ? winner + ' 回答正确！' : '本轮无人答对') + '　·　按空格键进入下一轮';
      enter('photo-result');
      const title = $('#filename');
      title.style.fontSize = '';
      let size = parseFloat(getComputedStyle(title).fontSize);
      while (title.scrollHeight > title.clientHeight + 1 && size > 12) {
        size *= .9;
        title.style.fontSize = size + 'px';
      }
    }
    requestAnimationFrame(frame);
  }
  return {play, reveal};
}
