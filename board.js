'use strict';

const board = (() => {
  const get = id => document.getElementById(id);
  const paper = get('paper');
  const ctx = paper.getContext('2d');
  const toolbar = get('toolbar');
  const pen = get('pen');
  const eraser = get('eraser');
  const sizes = get('sizes');
  const slider = get('size');
  const sample = get('eraser-sample');
  const guides = get('eraser-guides');
  const dots = new Map();
  const confirm = get('confirm');
  const colors = [
    ['白色', '#ffffff'], ['红色', '#ff525d'], ['橙色', '#ff9738'], ['黄色', '#ffe045'],
    ['绿色', '#49e687'], ['蓝色', '#42baff'], ['紫色', '#ac82ff'], ['粉色', '#ff83c5'],
  ];
  let enabled = false;
  let colorIndex = 0;
  let erasing = false;
  let brushWidth = 7;
  let eraserWidth = 48;
  let confirmTimer;
  const pointers = new Map();
  const history = [];
  const redo = [];
  let segments = [];

  function hideDot(id) {
    dots.get(id)?.remove();
    dots.delete(id);
  }

  function clearDots() {
    guides.replaceChildren();
    dots.clear();
  }

  // Keep the overlay separate from both the drawing history and the result image.
  function positionDot(event, stroke) {
    const id = event.pointerId;
    const hovering = erasing && event.pointerType !== 'touch';
    if (!enabled || !(stroke ? stroke.erase : hovering)) {
      hideDot(id);
      return;
    }
    let dot = dots.get(id);
    if (!dot) {
      dot = document.createElement('div');
      dot.className = 'eraser-dot';
      guides.append(dot);
      dots.set(id, dot);
    }
    const diameter = stroke ? stroke.width * Math.min(innerWidth, innerHeight) : eraserWidth;
    dot.style.width = diameter + 'px';
    dot.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
  }

  function renderSegment(segment) {
    const { stroke, from, to } = segment;
    if (stroke.clear) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      return;
    }
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width * Math.min(innerWidth, innerHeight);
    ctx.beginPath();
    if (from.x === to.x && from.y === to.y) {
      ctx.fillStyle = stroke.color;
      ctx.arc(to.x * innerWidth, to.y * innerHeight, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.moveTo(from.x * innerWidth, from.y * innerHeight);
    ctx.lineTo(to.x * innerWidth, to.y * innerHeight);
    ctx.stroke();
  }

  // Keep segment order when different fingers draw and erase at the same time.
  function replay() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const segment of segments) {
      if (!segment.stroke.undone) renderSegment(segment);
    }
  }

  function resize() {
    clearDots();
    const density = Math.min(devicePixelRatio, 2);
    paper.width = Math.round(innerWidth * density);
    paper.height = Math.round(innerHeight * density);
    ctx.setTransform(paper.width / innerWidth, 0, 0, paper.height / innerHeight, 0, 0);
    ctx.lineCap = 'round';
    replay();
  }

  function updateHistory() {
    get('undo').disabled = !history.length || pointers.size > 0;
    get('redo').disabled = !redo.length || pointers.size > 0;
    get('clear').disabled = !history.length || history.at(-1).clear || pointers.size > 0;
  }

  function addStroke(stroke) {
    if (redo.length) {
      segments = segments.filter(segment => !segment.stroke.undone);
      redo.length = 0;
    }
    history.push(stroke);
    updateHistory();
  }

  function draw(pointer, event) {
    const to = { x: event.clientX / innerWidth, y: event.clientY / innerHeight };
    if (pointer.last?.x === to.x && pointer.last.y === to.y) return;
    const segment = { stroke: pointer.stroke, from: pointer.last || to, to };
    segments.push(segment);
    renderSegment(segment);
    pointer.last = to;
  }

  paper.addEventListener('pointerdown', event => {
    if (!enabled || (event.button !== 0 && event.button !== 5)) return;
    event.preventDefault();
    closePopups();
    paper.setPointerCapture(event.pointerId);
    const contact = Math.max(event.width, event.height);
    const palm = event.pointerType === 'touch' && contact >= 55;
    const erase = erasing || palm || event.button === 5;
    const width = palm ? Math.min(contact, 180) : erase ? eraserWidth : brushWidth;
    const stroke = { color: colors[colorIndex][1], erase, width: width / Math.min(innerWidth, innerHeight) };
    const pointer = { stroke };
    pointers.set(event.pointerId, pointer);
    addStroke(stroke);
    draw(pointer, event);
    positionDot(event, stroke);
  });

  paper.addEventListener('pointerenter', event => positionDot(event, pointers.get(event.pointerId)?.stroke));
  paper.addEventListener('pointerleave', event => hideDot(event.pointerId));
  paper.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    positionDot(event, pointer?.stroke);
    if (!pointer) return;
    const samples = event.getCoalescedEvents?.();
    if (samples?.length) {
      for (const sample of samples) draw(pointer, sample);
    } else draw(pointer, event);
  });

  function endStroke(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    if (event.type === 'pointerup') draw(pointer, event);
    pointers.delete(event.pointerId);
    if (event.type === 'pointerup') positionDot(event);
    else hideDot(event.pointerId);
    updateHistory();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    paper.addEventListener(type, endStroke);
  }

  function closePopups() {
    clearTimeout(confirmTimer);
    confirm.hidden = true;
    sizes.hidden = true;
    get('thickness').setAttribute('aria-expanded', 'false');
  }

  function setTool(erase) {
    closePopups();
    erasing = erase;
    paper.classList.toggle('erasing', erase);
    for (const id of dots.keys()) {
      if (!pointers.has(id)) hideDot(id);
    }
    sample.hidden = !erase;
    sample.style.width = eraserWidth + 'px';
    pen.setAttribute('aria-pressed', String(!erase));
    eraser.setAttribute('aria-pressed', String(erase));
    [...get('colors').children].forEach((button, i) => {
      button.setAttribute('aria-pressed', String(!erase && colorIndex === i));
    });
    get('size-label').textContent = erase ? '橡皮大小' : '画笔粗细';
    slider.min = erase ? 10 : 2;
    slider.max = erase ? 120 : 40;
    slider.value = erase ? eraserWidth : brushWidth;
    get('size-value').value = slider.value;
  }

  colors.forEach(([name, color], i) => {
    const swatch = document.createElement('button');
    swatch.title = name;
    swatch.setAttribute('aria-label', name);
    swatch.style.setProperty('--color', color);
    swatch.onclick = () => {
      colorIndex = i;
      setTool(false);
    };
    get('colors').append(swatch);
  });

  pen.onclick = () => setTool(false);
  eraser.onclick = () => setTool(true);
  get('thickness').onclick = () => {
    const open = sizes.hidden;
    closePopups();
    sizes.hidden = !open;
    get('thickness').setAttribute('aria-expanded', String(open));
  };
  slider.oninput = () => {
    if (erasing) {
      eraserWidth = slider.valueAsNumber;
      sample.style.width = eraserWidth + 'px';
      for (const [id, dot] of dots) {
        if (!pointers.has(id)) dot.style.width = eraserWidth + 'px';
      }
    } else brushWidth = slider.valueAsNumber;
    get('size-value').value = slider.value;
  };

  get('undo').onclick = () => {
    closePopups();
    const stroke = history.pop();
    stroke.undone = true;
    redo.push(stroke);
    replay();
    updateHistory();
  };
  get('redo').onclick = () => {
    closePopups();
    const stroke = redo.pop();
    stroke.undone = false;
    history.push(stroke);
    replay();
    updateHistory();
  };
  get('clear').onclick = () => {
    closePopups();
    confirm.hidden = false;
    confirmTimer = setTimeout(closePopups, 3500);
  };
  confirm.onclick = () => {
    closePopups();
    const stroke = { clear: true };
    addStroke(stroke);
    segments.push({ stroke });
    renderSegment({ stroke });
  };

  function fold(collapsed) {
    closePopups();
    toolbar.classList.toggle('folded', collapsed);
    const button = get('fold');
    button.title = collapsed ? '展开工具栏' : '收起工具栏';
    button.setAttribute('aria-label', button.title);
  }
  get('fold').onclick = () => fold(!toolbar.classList.contains('folded'));

  function setEnabled(value) {
    enabled = value;
    pointers.clear();
    clearDots();
    closePopups();
    updateHistory();
  }

  function reset() {
    segments = [];
    history.length = redo.length = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    colorIndex = 0;
    brushWidth = 7;
    eraserWidth = 48;
    setTool(false);
    fold(false);
    updateHistory();
  }

  function preview(target) {
    target.width = paper.width;
    target.height = paper.height;
    target.getContext('2d').drawImage(paper, 0, 0);
  }

  function snapshot() {
    const strokes = [...history, ...redo];
    const ids = new Map(strokes.map((stroke, index) => [stroke, index]));
    return { strokes, undoCount: history.length, colorIndex, erasing, brushWidth, eraserWidth,
      folded: toolbar.classList.contains('folded'),
      segments: segments.map(({ stroke, from, to }) => stroke.clear
        ? [ids.get(stroke)] : [ids.get(stroke), from.x, from.y, to.x, to.y]) };
  }

  function restore(saved) {
    if (!saved) return;
    const { strokes, undoCount } = saved;
    history.splice(0, history.length, ...strokes.slice(0, undoCount));
    redo.splice(0, redo.length, ...strokes.slice(undoCount));
    segments = saved.segments.map(([id, x, y, toX, toY]) => ({
      stroke: strokes[id], from: { x, y }, to: { x: toX, y: toY },
    }));
    ({ colorIndex, brushWidth, eraserWidth } = saved);
    setTool(saved.erasing);
    fold(saved.folded);
    replay();
    updateHistory();
  }

  window.addEventListener('blur', () => setEnabled(enabled));
  window.addEventListener('resize', resize);
  resize();
  reset();
  return { setEnabled, reset, preview, snapshot, restore };
})();
