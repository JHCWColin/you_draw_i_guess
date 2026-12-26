const FESTIVAL_COLORS = ['#ffd67d', '#ff807e', '#85f1cf', '#b9a9ff', '#83c7ff', '#fff4c7'];
const BURSTS = [
  [0.44, 0.28, 0.28, 0],
  [0.68, 0.72, 0.26, 2],
  [0.90, 0.51, 0.16, 1],
  [1.18, 0.23, 0.47, 3],
  [1.43, 0.77, 0.42, 4],
  [1.69, 0.50, 0.34, 0],
];

function randomBetween(low, high) {
  return low + Math.random() * (high - low);
}

class Celebration {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  play() {
    this.stop();
    this.canvas.hidden = false;
    const { width, height } = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = width;
    this.height = height;
    const scale = Math.min(width, height);
    this.bursts = BURSTS.map(([time, x, y, color]) => ({
      time,
      x: width * x,
      y: height * y,
      color: FESTIVAL_COLORS[color],
      sparks: Array.from({ length: 42 }, (_, index) => {
        const angle = (index * Math.PI * 2) / 42 + randomBetween(-0.08, 0.08);
        const speed = scale * randomBetween(0.13, 0.34);
        return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: randomBetween(0.52, 1.15) };
      }),
    }));
    this.confetti = Array.from({ length: 100 }, (_, index) => {
      const side = index % 2;
      return {
        x: width * (side ? 0.96 : 0.04),
        y: height * 0.94,
        vx: (side ? -1 : 1) * width * randomBetween(0.10, 0.48),
        vy: -height * randomBetween(0.50, 0.92),
        time: randomBetween(0.06, 0.25) + (index < 64 ? 0 : 0.68),
        spin: randomBetween(-8, 8),
        wobble: randomBetween(0, Math.PI * 2),
        size: randomBetween(3.0, 7.5),
        color: FESTIVAL_COLORS[index % FESTIVAL_COLORS.length],
      };
    });

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.draw(0.72, true);
      this.timer = setTimeout(() => this.stop(), 1500);
      return;
    }

    const start = performance.now();
    const tick = (now) => {
      const elapsed = (now - start) / 1000;
      if (elapsed >= 3.5) {
        this.stop();
        return;
      }
      this.draw(elapsed, false);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.frame = undefined;
    this.timer = undefined;
    this.canvas.hidden = true;
  }

  draw(elapsed, still) {
    const { ctx, height, width } = this;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';

    for (const burst of this.bursts) {
      const age = still ? 0.33 : elapsed - burst.time;
      if (age < 0) {
        if (age < -0.31) continue;
        const progress = 1 + age / 0.31;
        const y = burst.y + (height * 0.9 - burst.y) * (1 - progress) ** 1.5;
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = burst.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(burst.x, y + 19 * (1 - progress));
        ctx.lineTo(burst.x, y);
        ctx.stroke();
        continue;
      }
      const spread = (1 - Math.exp(-1.4 * age)) / 1.4;
      const tail = (1 - Math.exp(-1.4 * Math.max(0, age - 0.07))) / 1.4;
      ctx.strokeStyle = burst.color;
      ctx.lineWidth = 2.3;
      for (const spark of burst.sparks) {
        if (age >= spark.life) continue;
        const x = burst.x + spark.vx * spread;
        const y = burst.y + spark.vy * spread + height * 0.07 * age * age;
        ctx.globalAlpha = 1 - (age / spark.life) ** 2;
        ctx.beginPath();
        ctx.moveTo(burst.x + spark.vx * tail, burst.y + spark.vy * tail + height * 0.06 * age * age);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    ctx.restore();

    for (const piece of this.confetti) {
      const age = still ? 0.62 + piece.wobble / 14 : elapsed - piece.time;
      if (age < 0 || age > 2.6) continue;
      const y = piece.y + piece.vy * age + height * 0.40 * age * age;
      if (y > height + 12) continue;
      const x = piece.x + piece.vx * age / (1 + age * 0.34) + 8 * Math.sin(age * 5 + piece.wobble);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (2.6 - age) * 2);
      ctx.fillStyle = piece.color;
      ctx.translate(x, y);
      ctx.rotate(piece.wobble + piece.spin * age);
      ctx.fillRect(-piece.size / 2, -2, piece.size, 2 + 4 * Math.abs(Math.sin(age * 7 + piece.wobble)));
      ctx.restore();
    }
  }
}
