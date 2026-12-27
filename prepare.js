'use strict';
window.game.setAmbientMode(true);
const $ = selector => document.querySelector(selector);
const menu = $('select');
const canvas = $('#photo');
const ctx = canvas.getContext('2d');
const statusLine = $('#status');
const choices = new Map();
let files = [], index = 0, source, drag, saving = false, fixed = false;
const selected = () => [...choices].filter(([, btn]) => btn.ariaPressed === 'true').map(([r]) => r);
function count() { $('#count').textContent = ' · 已选 ' + selected().length; }
function updateLabel(i) {
  const f = files[i];
  menu.options[i].textContent = (fixed ? '第 ' + (f.order+1) + ' 题' : (i+1) + ' / ' + files.length) + '   ' +
    (fixed ? f.answer + ' · ' + f.region.label : f.name + (f.regions.length ? '  ✓' : ''));
}
function draw(region) {
  if (!source) return;
  const {width, height} = canvas;
  ctx.drawImage(source, 0, 0, width, height);
  if (!region) return;
  const x = region.x*width, y = region.y*height, w = region.w*width, h = region.h*height;
  ctx.fillStyle = '#07041b88';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, x,y,w,h,x,y,w,h);
  ctx.strokeStyle = '#ffdc60';
  ctx.lineWidth = width / 240;
  ctx.strokeRect(x,y,w,h);
}
function resize() {
  const scale = Math.min($('#source').clientWidth/canvas.width, $('#source').clientHeight/canvas.height);
  canvas.style.width = canvas.width * scale + 'px';
  canvas.style.height = canvas.height * scale + 'px';
}
new ResizeObserver(resize).observe($('#source'));
function add(region, checked = false, manual = false) {
  if ([...choices.keys()].some(r => r.x === region.x && r.y === region.y && r.w === region.w && r.h === region.h)) return;
  const button = document.createElement('button');
  button.ariaPressed = String(checked);
  const thumb = document.createElement('canvas');
  thumb.width = 320;
  thumb.height = 200;
  const x = region.x*canvas.width, y = region.y*canvas.height, w = region.w*canvas.width, h = region.h*canvas.height;
  const s = Math.min(320/w, 200/h);
  thumb.getContext('2d').drawImage(source, x,y,w,h,(320-w*s)/2,(200-h*s)/2,w*s,h*s);
  button.append(thumb, region.label);
  button.onclick = () => {
    button.ariaPressed = String(button.ariaPressed !== 'true');
    draw(region);
    count();
    statusLine.textContent = '选择后请按「保存选择」';
  };
  choices.set(region, button);
  if (manual) {
    $('#options').prepend(button);
    $('#options').scrollTop = 0;
  } else $('#options').append(button);
  count();
}
let request = 0;
async function openPhoto(i) {
  if (saving || !files.length) return;
  const id = ++request;
  index = menu.selectedIndex = (i+files.length)%files.length;
  const file = files[index];
  source = drag = null;
  $('#save').disabled = true;
  $('#options').replaceChildren();
  choices.clear();
  if (!fixed) count();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (fixed) {
    const current = await window.game.photos().catch(() => null);
    if (id !== request) return;
    if (!current?.files.some(f => f.order === file.order && f.stamp === file.stamp && f.answer === file.answer)) {
      statusLine.textContent = '该题已停用，请重新进入预览以刷新题单';
      return;
    }
  }
  const image = new Image();
  image.src = file.url;
  try { await image.decode(); } catch {
    if (id === request) statusLine.textContent = '无法打开照片，请换一张';
    return;
  }
  if (id !== request) return;
  if (fixed) {
    canvas.width = 1280;
    canvas.height = 800;
    const result = canvas.cloneNode();
    result.removeAttribute('id');
    result.removeAttribute('style');
    $('#options').append(result);
    resize();
    drawPhoto(canvas, image, file, 0);
    drawPhoto(result, image, file, 1);
    statusLine.textContent = '固定题单 · ' + file.answer + ' · ' + file.region.label + '　按 Ctrl + Enter 返回';
    return;
  }
  source = image;
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  resize();
  draw();
  file.regions.forEach(r => add(r, true));
  $('#save').disabled = false;
  statusLine.textContent = '正在本机定位五官和估算头型、衣着位置…';
  try {
    await new Promise(resolve => setTimeout(resolve, 70));
    if (id !== request) return;
    const results = await suggestions(image);
    if (id !== request) return;
    results.forEach(r => add(r));
    statusLine.textContent = results.length ? '请核对候选局部，只有勾选并保存的区域会入选' : '没有识别到清晰人脸，请直接在原图上框选';
  } catch {
    if (id === request) statusLine.textContent = '自动定位不可用，请在原图上手动框选';
  }
}
function point(e) {
  const rect = canvas.getBoundingClientRect();
  const limit = n => Math.max(0,Math.min(1,n));
  return {x:limit((e.clientX-rect.x)/rect.width),y:limit((e.clientY-rect.y)/rect.height)};
}
function box(e) {
  const p = point(e);
  return {label:'自选',x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(drag.x-p.x),h:Math.abs(drag.y-p.y)};
}
canvas.onpointerdown = e => {
  if (!source || drag || e.button !== 0) return;
  drag = {...point(e),id:e.pointerId};
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = e => { if (drag?.id === e.pointerId) draw(box(e)); };
canvas.onpointerup = e => {
  if (drag?.id !== e.pointerId) return;
  const region = box(e);
  drag = null;
  if (region.w*canvas.width < 4 || region.h*canvas.height < 4) return draw();
  draw(region);
  add(region,true,true);
  statusLine.textContent = '已添加自选区域，记得保存';
};
canvas.onpointercancel = () => { drag = null; draw(); };
$('#save').onclick = async () => {
  const {name, stamp} = files[index];
  const regions = selected();
  saving = menu.disabled = $('#save').disabled = true;
  try {
    await window.game.saveClips({name, stamp, regions});
    files[index].regions = regions;
    updateLabel(index);
    statusLine.textContent = '本张已保存 ' + regions.length + ' 个局部 · 共 ' + files.filter(f => f.regions.length).length + ' 张照片可用';
  } catch { statusLine.textContent = '保存失败，请检查文件权限或重新进入'; }
  finally { saving = menu.disabled = $('#save').disabled = false; }
};
menu.onchange = () => openPhoto(menu.selectedIndex);
$('#next').onclick = () => openPhoto(index+1);
$('#previous').onclick = () => openPhoto(index-1);
$('#save').disabled = true;
window.game.photos().then(library => {
  ({files, fixed} = library);
  if (fixed) {
    document.body.classList.add('fixed');
    $('h1').textContent = '猜猜背 · 题目预览';
    $('section:first-child h2').textContent = '开局线索';
    $('section:last-child h2').textContent = '揭晓画面';
    $('#save').hidden = true;
    $('#previous').textContent = '上一题';
    $('#next').textContent = '下一题';
    if (!files.length) {
      statusLine.textContent = '没有可用题目，请检查题单、照片和不投屏名单';
      return;
    }
  }
  if (!files.length) { statusLine.textContent = '请先把照片放进 photos 文件夹，再重新进入'; return; }
  files.forEach((_,i) => { menu.add(new Option()); updateLabel(i); });
  openPhoto(0);
}).catch(() => { statusLine.textContent = '请检查 photos 文件夹、题单和选区记录'; });
