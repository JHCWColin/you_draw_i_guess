'use strict';

function createPhotoGame() {
  const canvas = $('#clue');
  const ctx = canvas.getContext('2d');
  let deck = [], lastName, file, image, region, progress = 0;
  const pick = list => Math.floor(Math.random() * list.length);

  // Only the approved source rectangle is painted until the host ends the round.
  function paint(t) {
    progress = t;
    const iw = image.naturalWidth, ih = image.naturalHeight;
    const x = region.x * iw * (1-t), y = region.y * ih * (1-t);
    const w = iw * (region.w + (1-region.w)*t), h = ih * (region.h + (1-region.h)*t);
    const scale = Math.min(canvas.width/w, canvas.height/h);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, x,y,w,h, (canvas.width-w*scale)/2, (canvas.height-h*scale)/2, w*scale,h*scale);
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
    $('#filename').textContent = '';
    $('#verdict').textContent = '';
    if (!deck.length) {
      try {
        deck = (await window.game.photos()).filter(f => f.regions.length);
      } catch { deck = []; }
    }
    while (deck.length) {
      const options = deck.length > 1 ? deck.filter(f => f.name !== lastName) : deck;
      file = options[pick(options)];
      deck.splice(deck.indexOf(file), 1);
      image = new Image();
      image.src = file.url;
      try { await image.decode(); } catch { continue; }
      lastName = file.name;
      region = file.regions[pick(file.regions)];
      progress = 0;
      startPlaying();
      resize();
      return;
    }
    enter('no-photos');
  }
  function reveal(winner) {
    enter('revealing');
    const start = performance.now();
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1650;
    // Interpolate magnification logarithmically for a smooth close-up to full-frame zoom.
    const ratio = Math.max(region.w,region.h);
    function frame(now) {
      const t = duration ? Math.max(0, Math.min(1,(now-start)/duration)) : 1;
      const eased = t*t*(3-2*t);
      paint(ratio >= .999 ? eased : (ratio ** (1-eased)-ratio)/(1-ratio));
      if (t < 1) return requestAnimationFrame(frame);
      $('#filename').textContent = file.name;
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
