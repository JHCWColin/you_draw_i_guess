const TAB_MARGIN = 0.24;
const MIN_FIELD_WIDTH = 10.5;
const MIN_FIELD_HEIGHT = 9;
const SNAP_DURATION = 115;
const SNAP_GLOW_DURATION = 440;
const REVEAL_DELAY = 95;
const REVEAL_DURATION = 540;
const MIN_ZOOM = 0.88;
const MAX_ZOOM = 1.14;
const SNAP_DISTANCE = 0.26;
const JOIN_OFFSETS = [-0.12, 0, 0.09, -0.055, 0.12, -0.09, 0.045];

function puzzleRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shuffle(values, random) {
  for (let index = values.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

function edge(path, x, y, dx, dy, join, reverse = false) {
  if (join < 0) {
    path.lineTo(x + dx, y + dy);
    return;
  }

  // Neighbors traverse the same curve in opposite directions.
  const direction = reverse ? -1 : 1;
  const center = 0.5 + direction * JOIN_OFFSETS[join % JOIN_OFFSETS.length];
  const tab = direction * ((join * 13 + (join >> 2)) % 5 < 2 ? -1 : 1);
  const depth = 0.16 + 0.01 * ((join * 3) % 5);
  const point = (along, out) => [x + dx * (center + along) + dy * tab * out,
    y + dy * (center + along) - dx * tab * out];
  path.lineTo(...point(-0.14, 0));
  path.bezierCurveTo(...point(-0.03, 0), ...point(-0.16, depth), ...point(0, depth));
  path.bezierCurveTo(...point(0.16, depth), ...point(0.03, 0), ...point(0.14, 0));
  path.lineTo(x + dx, y + dy);
}

function pieceEdges(column, row, columns, rows) {
  const verticalOffset = columns * (rows - 1) + row * (columns - 1);
  return [
    [0, 0, 1, 0, row === 0 ? -1 : (row - 1) * columns + column],
    [1, 0, 0, 1, column === columns - 1 ? -1 : verticalOffset + column],
    [1, 1, -1, 0, row === rows - 1 ? -1 : row * columns + column, true],
    [0, 1, 0, -1, column === 0 ? -1 : verticalOffset + column - 1, true],
  ];
}

function piecePath(column, row, columns, rows) {
  const path = new Path2D();
  path.moveTo(0, 0);
  for (const side of pieceEdges(column, row, columns, rows)) edge(path, ...side);
  path.closePath();
  return path;
}

function groupOutline(pieces, columns, rows, tileHeight) {
  const occupied = new Set(pieces.map(({ column, row }) => `${column},${row}`));
  const outline = new Path2D();
  for (const { column, row } of pieces) {
    const exposed = new Path2D();
    for (const side of pieceEdges(column, row, columns, rows)) {
      const [x, y, dx, dy] = side;
      // Find the cell across the edge from this clockwise path.
      if (occupied.has(`${column + dy},${row - dx}`)) continue;
      exposed.moveTo(x, y);
      edge(exposed, ...side);
    }
    outline.addPath(exposed, new DOMMatrix().translateSelf(column, row * tileHeight).scaleSelf(1, tileHeight));
  }
  return outline;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function scatter(count, tileHeight, fieldWidth, fieldHeight, seed) {
  const random = puzzleRandom(seed);
  const slots = [];
  const stepY = Math.max(1.18, 1.18 * tileHeight);
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 6; column++) {
      slots.push({
        x: fieldWidth / 2 + (column - 2.5) * 1.42 + (random() - 0.5) * 0.17,
        y: fieldHeight / 2 + (row - 2.5) * stepY + (random() - 0.5) * (stepY - 1.08 * tileHeight),
      });
    }
  }
  const positions = shuffle(slots, random).slice(0, count);
  for (const spot of positions) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const x = spot.x + (random() - 0.5) * 1.9;
      const y = spot.y + (random() - 0.5) * 1.5;
      if (x < 0.85 || x > fieldWidth - 0.85 || y < 0.84 * tileHeight || y > fieldHeight - 0.84 * tileHeight) continue;
      if (Math.abs(x - fieldWidth / 2) < 1.2 && Math.abs(y - fieldHeight / 2) < 0.65 * tileHeight) continue;
      if (positions.some((other) => other !== spot && Math.abs(x - other.x) < 1.36 &&
          Math.abs(y - other.y) < 1.48 * tileHeight)) continue;
      spot.x = x;
      spot.y = y;
      break;
    }
  }
  return positions;
}

class PuzzleBoard {
  constructor(element, canDrag, onJoined, onRejected, onMoved) {
    this.canvas = element.querySelector('.board-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.canDrag = canDrag;
    this.onJoined = onJoined;
    this.onRejected = onRejected;
    this.onMoved = onMoved;
    this.groups = [];
    this.drags = new Map();
    this.panPointers = new Map();
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    this.canvas.addEventListener('pointerdown', (event) => this.grab(event));
    this.canvas.addEventListener('pointermove', (event) => this.move(event));
    this.canvas.addEventListener('pointerup', (event) => this.release(event));
    this.canvas.addEventListener('pointercancel', (event) => this.cancelDrag(event.pointerId));
    this.canvas.addEventListener('lostpointercapture', (event) => this.cancelDrag(event.pointerId));
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  reset(puzzle, seed) {
    this.cancelAll();
    this.puzzle = puzzle;
    const { ratio, columns, rows } = puzzle;
    const tileHeight = columns / (ratio * rows);
    this.tileHeight = tileHeight;
    this.fieldWidth = MIN_FIELD_WIDTH;
    this.fieldHeight = MIN_FIELD_HEIGHT * Math.max(1, tileHeight);
    const spots = scatter(columns * rows, tileHeight, this.fieldWidth, this.fieldHeight, seed);
    this.groups = spots.map((spot, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const path = new Path2D();
      path.addPath(piecePath(column, row, columns, rows),
        new DOMMatrix().translateSelf(column, row * tileHeight).scaleSelf(1, tileHeight));
      const piece = { column, row, path };
      return this.makeGroup([piece], spot.x - column - 0.5, spot.y - (row + 0.5) * tileHeight);
    });
    this.resetCamera();
    this.invalidate();
  }

  snapshot() {
    const held = new Map([...this.drags.values()].map(drag => [drag.group, { x: drag.startX, y: drag.startY }]));
    return this.groups.map(group => {
      const { x, y } = held.get(group) ?? group.returning ?? group;
      return { x, y, pieces: group.pieces.map(({ column, row }) => row * this.puzzle.columns + column) };
    });
  }

  restore(groups) {
    const pieces = this.groups.map(group => group.pieces[0]);
    if (!Array.isArray(groups) || groups.some(group => !Number.isFinite(group?.x) ||
        !Number.isFinite(group?.y) || !Array.isArray(group?.pieces) || !group.pieces.length)) return false;
    const indices = groups.flatMap(group => group.pieces);
    if (indices.length !== pieces.length || new Set(indices).size !== pieces.length ||
        indices.some(index => !Number.isInteger(index) || !pieces[index])) return false;
    this.groups = groups.map(group => this.makeGroup(group.pieces.map(index => pieces[index]), group.x, group.y));
    if (this.groups.length === 1) this.groups[0].revealStart = 0;
    this.invalidate();
    return true;
  }

  makeGroup(pieces, x, y) {
    const path = new Path2D();
    const { columns, rows } = this.puzzle;
    const edges = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const piece of pieces) {
      const { column, row } = piece;
      path.addPath(piece.path);
      edges.left = Math.min(edges.left, column - (column ? TAB_MARGIN : 0.02));
      edges.top = Math.min(edges.top, (row - (row ? TAB_MARGIN : 0.02)) * this.tileHeight);
      edges.right = Math.max(edges.right, column + 1 + (column < columns - 1 ? TAB_MARGIN : 0.02));
      edges.bottom = Math.max(edges.bottom, (row + 1 + (row < rows - 1 ? TAB_MARGIN : 0.02)) * this.tileHeight);
    }
    return { pieces, x, y, path, edges };
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    if (!width || !height || (width === this.width && height === this.height && dpr === this.dpr)) return;
    this.cancelAll();
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.resetCamera();
    this.invalidate();
  }

  resetCamera() {
    if (!this.width || !this.fieldHeight) return;
    this.baseScale = Math.min(this.width / this.fieldWidth, this.height / this.fieldHeight);
    this.camera = {
      scale: this.baseScale,
      x: (this.width - this.fieldWidth * this.baseScale) / 2,
      y: (this.height - this.fieldHeight * this.baseScale) / 2,
    };
  }

  world({ x, y }) {
    return { x: (x - this.camera.x) / this.camera.scale, y: (y - this.camera.y) / this.camera.scale };
  }

  screen(event) {
    return { x: event.clientX - this.pointerOrigin.x, y: event.clientY - this.pointerOrigin.y };
  }

  fieldLimits() {
    const topLeft = this.world({ x: 3, y: 3 });
    const bottomRight = this.world({ x: this.width - 3, y: this.height - 3 });
    return {
      left: Math.max(0.09, topLeft.x), top: Math.max(0.09, topLeft.y),
      right: Math.min(this.fieldWidth - 0.09, bottomRight.x),
      bottom: Math.min(this.fieldHeight - 0.09, bottomRight.y),
    };
  }

  constrain(group, x, y) {
    const limits = this.fieldLimits();
    const { edges } = group;
    group.x = clamp(x, limits.left - edges.left, limits.right - edges.right);
    group.y = clamp(y, limits.top - edges.top, limits.bottom - edges.bottom);
  }

  hitTest(point, pointerType) {
    const slop = pointerType === 'touch' ? Math.min(0.18, 7 / this.camera.scale) : 0;
    const { ctx } = this;
    ctx.save();
    ctx.resetTransform();
    if (slop) ctx.lineWidth = 2 * slop;
    let near;
    let exact;
    for (let index = this.groups.length - 1; index >= 0; index--) {
      const group = this.groups[index];
      const x = point.x - group.x;
      const y = point.y - group.y;
      const { left, right, top, bottom } = group.edges;
      if (x < left - slop || x > right + slop || y < top - slop || y > bottom + slop) continue;
      if (ctx.isPointInPath(group.path, x, y)) {
        exact = group;
        break;
      }
      if (!near && slop && ctx.isPointInStroke(group.path, x, y)) near = group;
    }
    ctx.restore();
    return exact ?? near;
  }

  grab(event) {
    if (event.button !== 0 || !this.camera || !this.canDrag()) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerOrigin = { x: rect.left, y: rect.top };
    const screen = this.screen(event);
    const point = this.world(screen);
    const group = this.hitTest(point, event.pointerType);
    if (group) {
      if (group.held || group.animation || group.returning) return;
      group.held = true;
      this.groups.splice(this.groups.indexOf(group), 1);
      this.groups.push(group);
      this.drags.set(event.pointerId, {
        group, screen, startX: group.x, startY: group.y,
        offsetX: point.x - group.x, offsetY: point.y - group.y,
      });
    } else {
      if (this.panPointers.size === 2) return;
      this.panPointers.set(event.pointerId, screen);
      this.beginGesture();
    }
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add('dragging');
    event.preventDefault();
    this.invalidate();
  }

  move(event) {
    const drag = this.drags.get(event.pointerId);
    if (drag) {
      const last = drag.screen;
      drag.screen = this.screen(event);
      const point = this.world(drag.screen);
      this.constrain(drag.group, point.x - drag.offsetX, point.y - drag.offsetY);
      drag.moved ||= Math.hypot(last.x - drag.screen.x, last.y - drag.screen.y) > 0;
      this.invalidate();
    } else if (this.panPointers.has(event.pointerId)) {
      this.panPointers.set(event.pointerId, this.screen(event));
      this.moveCamera();
    }
  }

  release(event) {
    const drag = this.drags.get(event.pointerId);
    if (drag) this.move(event);
    this.releasePointer(event.pointerId);
    if (!drag?.moved) return;
    if (this.hasExcessiveOverlap(drag.group)) {
      this.returnToStart(drag);
      this.onRejected?.();
      return;
    }
    this.connect(drag.group, event.timeStamp);
    this.onMoved?.();
  }

  cancelDrag(pointerId) {
    const drag = this.drags.get(pointerId);
    this.releasePointer(pointerId);
    if (drag?.moved) this.returnToStart(drag);
  }

  returnToStart(drag) {
    drag.group.returning = { x: drag.startX, y: drag.startY, started: performance.now() };
    this.invalidate();
  }

  hasExcessiveOverlap(group) {
    const steps = [0.18, 0.4, 0.6, 0.82];
    const { ctx } = this;
    ctx.save();
    ctx.resetTransform();
    for (const piece of group.pieces) {
      for (const horizontal of steps) {
        for (const vertical of steps) {
          const x = group.x + piece.column + horizontal;
          const y = group.y + (piece.row + vertical) * this.tileHeight;
          let overlaps = 0;
          for (const other of this.groups) {
            if (other === group) continue;
            if (!ctx.isPointInPath(other.path, x - other.x, y - other.y)) continue;
            overlaps += 1;
            if (overlaps > 4) {
              ctx.restore();
              return true;
            }
          }
        }
      }
    }
    ctx.restore();
    return false;
  }

  releasePointer(pointerId) {
    const drag = this.drags.get(pointerId);
    const panning = this.panPointers.delete(pointerId);
    if (!drag && !panning) return;
    if (drag) {
      drag.group.held = false;
      this.drags.delete(pointerId);
    }
    if (panning) this.beginGesture();
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    this.canvas.classList.toggle('dragging', Boolean(this.drags.size || this.panPointers.size));
    this.invalidate();
  }

  cancelAll() {
    for (const id of this.drags.keys()) this.cancelDrag(id);
    for (const id of this.panPointers.keys()) this.releasePointer(id);
  }

  gesturePoints() {
    const [a, b] = this.panPointers.values();
    if (!b) return { center: a, distance: 0 };
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  beginGesture() {
    const { center, distance } = this.gesturePoints();
    this.gesture = center ? { anchor: this.world(center), distance, scale: this.camera.scale } : undefined;
  }

  occupiedBounds() {
    const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const group of this.groups) {
      const positions = [group, ...(group.animation?.parts ?? [])];
      for (const { x, y, edges } of positions) {
        bounds.left = Math.min(bounds.left, x + edges.left);
        bounds.top = Math.min(bounds.top, y + edges.top);
        bounds.right = Math.max(bounds.right, x + edges.right);
        bounds.bottom = Math.max(bounds.bottom, y + edges.bottom);
      }
    }
    return bounds;
  }

  moveCamera() {
    const { anchor, scale: startScale, distance: startDistance } = this.gesture;
    const { center, distance } = this.gesturePoints();
    const bounds = this.occupiedBounds();
    const xPan = this.width * 0.075;
    const yPan = this.height * 0.075;
    const cap = (length, fieldSize, pan, min, max) => Math.min(
      (length - 6) / (max - min),
      (length / 2 + pan - 3) / Math.max(fieldSize / 2 - min, max - fieldSize / 2),
    );
    const scaleMax = Math.min(this.baseScale * MAX_ZOOM,
      cap(this.width, this.fieldWidth, xPan, bounds.left, bounds.right),
      cap(this.height, this.fieldHeight, yPan, bounds.top, bounds.bottom));
    const desired = startScale * (startDistance ? distance / startDistance : 1);
    const scale = Math.min(scaleMax, Math.max(this.baseScale * MIN_ZOOM, desired));
    const axis = (point, pin, length, fieldSize, pan, min, max) => {
      const origin = (length - fieldSize * scale) / 2;
      return clamp(point - pin * scale, Math.max(origin - pan, 3 - min * scale),
        Math.min(origin + pan, length - 3 - max * scale));
    };
    this.camera = {
      scale,
      x: axis(center.x, anchor.x, this.width, this.fieldWidth, xPan, bounds.left, bounds.right),
      y: axis(center.y, anchor.y, this.height, this.fieldHeight, yPan, bounds.top, bounds.bottom),
    };
    for (const drag of this.drags.values()) {
      const point = this.world(drag.screen);
      drag.offsetX = point.x - drag.group.x;
      drag.offsetY = point.y - drag.group.y;
    }
    this.invalidate();
  }

  connect(group, timestamp) {
    let match;
    let distance = SNAP_DISTANCE;
    const neighbors = (a, b) => Math.abs(a.column - b.column) + Math.abs(a.row - b.row) === 1;
    const adjacent = (pieces, other) => pieces.some((a) => other.pieces.some((b) => neighbors(a, b)));
    for (const other of this.groups) {
      if (other === group || other.held) continue;
      const gap = Math.hypot(group.x - other.x, (group.y - other.y) / this.tileHeight);
      if (gap > distance || !adjacent(group.pieces, other)) continue;
      match = other;
      distance = gap;
    }
    if (!match) return;

    const parts = [match, group];
    const pieces = [...match.pieces, ...group.pieces];
    // Include any stationary neighbors already aligned with the same image origin.
    let added;
    do {
      added = false;
      for (const other of this.groups) {
        if (other.held || parts.includes(other) || Math.hypot(match.x - other.x, match.y - other.y) > 0.015 ||
            !adjacent(pieces, other)) continue;
        parts.push(other);
        pieces.push(...other.pieces);
        added = true;
      }
    } while (added);

    const merged = this.makeGroup(pieces, match.x, match.y);
    this.constrain(merged, merged.x, merged.y);
    const start = performance.now();
    const { columns, rows } = this.puzzle;
    merged.glow = {
      path: groupOutline(pieces, columns, rows, this.tileHeight),
      start: start + (this.reducedMotion.matches ? 0 : SNAP_DURATION),
    };
    if (!this.reducedMotion.matches) {
      for (const part of parts) part.glow = undefined;
      merged.animation = { parts, start };
    }
    this.groups = this.groups.filter((other) => !parts.includes(other));
    this.groups.push(merged);
    if (this.groups.length === 1) {
      merged.revealStart = merged.glow.start + REVEAL_DELAY;
      this.cancelAll();
    }
    this.invalidate();
    this.onJoined(this.groups.length, timestamp);
  }

  invalidate() {
    if (this.frame !== undefined) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = undefined;
      if (this.camera) this.draw(now);
    });
  }

  drawGroup(group, x, y, now) {
    const { left, right, top, bottom } = group.edges;
    const { photo, columns, rows } = this.puzzle;
    const resolution = Math.ceil(this.baseScale * this.dpr * MAX_ZOOM);
    if (group.resolution !== resolution) {
      const sprite = group.sprite ?? document.createElement('canvas');
      sprite.width = Math.ceil((right - left) * resolution);
      sprite.height = Math.ceil((bottom - top) * resolution);
      const ctx = sprite.getContext('2d');
      ctx.scale(sprite.width / (right - left), sprite.height / (bottom - top));
      ctx.translate(-left, -top);
      ctx.save();
      ctx.clip(group.path);
      ctx.drawImage(photo, 0, 0, columns, rows * this.tileHeight);
      if (group.pieces.length === 1) {
        ctx.lineWidth = 0.025;
        ctx.strokeStyle = '#ffffff66';
        ctx.stroke(group.path);
      }
      ctx.restore();
      group.sprite = sprite;
      group.resolution = resolution;
    }
    this.ctx.drawImage(group.sprite, x + left, y + top, right - left, bottom - top);
    this.drawGlow(group, x, y, this.camera.scale, now);
  }

  drawGlow(group, x, y, scale, now) {
    if (!group.glow) return;
    const progress = clamp((now - group.glow.start) / SNAP_GLOW_DURATION, 0, 1);
    if (progress >= 1) {
      group.glow = undefined;
      return;
    }
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = this.reducedMotion.matches ? 0.85 : (1 - progress) ** 1.5;
    ctx.strokeStyle = '#87ffad';
    ctx.lineWidth = 2.6 / scale;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#36ff7a';
    ctx.shadowBlur = 12 * this.dpr;
    ctx.stroke(group.glow.path);
    ctx.restore();
    this.invalidate();
  }

  drawCompleted(group, now) {
    const { photo, columns, rows } = this.puzzle;
    const imageHeight = rows * this.tileHeight;
    const fit = Math.min(this.width / columns, this.height / imageHeight);
    const progress = this.reducedMotion.matches ? 1 :
      clamp((now - group.revealStart) / REVEAL_DURATION, 0, 1);
    const eased = 1 - (1 - progress) ** 3;
    const { camera } = this;
    const startX = camera.x + group.x * camera.scale;
    const startY = camera.y + group.y * camera.scale;
    const endX = (this.width - columns * fit) / 2;
    const endY = (this.height - imageHeight * fit) / 2;
    const scale = camera.scale + (fit - camera.scale) * eased;
    const x = startX + (endX - startX) * eased;
    const y = startY + (endY - startY) * eased;
    this.ctx.drawImage(photo, x, y, columns * scale, imageHeight * scale);
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.scale(scale, scale);
    this.drawGlow(group, 0, 0, scale, now);
    this.ctx.restore();
    if (progress < 1) this.invalidate();
  }

  draw(now) {
    const { ctx, camera } = this;
    ctx.resetTransform();
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.scale(this.canvas.width / this.width, this.canvas.height / this.height);
    if (this.groups.length === 1) {
      const [group] = this.groups;
      if (!group.animation || now >= group.animation.start + SNAP_DURATION) {
        group.animation = undefined;
        this.drawCompleted(group, now);
        return;
      }
    }
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.scale, camera.scale);
    for (const group of this.groups) {
      if (group.held) continue;
      if (group.returning) {
        const { x, y, started } = group.returning;
        const progress = clamp((now - started) / 190, 0, 1);
        const eased = 1 - (1 - progress) ** 3;
        this.drawGroup(group, group.x + (x - group.x) * eased, group.y + (y - group.y) * eased, now);
        if (progress < 1) this.invalidate();
        else {
          group.x = x;
          group.y = y;
          group.returning = undefined;
        }
        continue;
      }
      if (group.animation) {
        const { parts, start } = group.animation;
        const time = clamp((now - start) / SNAP_DURATION, 0, 1);
        if (time < 1) {
          const eased = 1 - (1 - time) ** 3;
          for (const part of parts) {
            this.drawGroup(part, part.x + (group.x - part.x) * eased, part.y + (group.y - part.y) * eased, now);
          }
          this.invalidate();
          continue;
        }
        group.animation = undefined;
      }
      this.drawGroup(group, group.x, group.y, now);
    }
    for (const { group } of this.drags.values()) this.drawGroup(group, group.x, group.y, now);
  }
}
