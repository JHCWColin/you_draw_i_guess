const CELEBRATION_TIME = 2550;
const canvas = document.querySelector('#fireworks');
const paint = canvas.getContext('2d');

const bursts = [
  { time: 0, x: 0.17, y: 0.34, hue: 43 },
  { time: 140, x: 0.83, y: 0.29, hue: 154 },
  { time: 420, x: 0.50, y: 0.14, hue: 49 },
  { time: 700, x: 0.21, y: 0.69, hue: 164 },
  { time: 940, x: 0.79, y: 0.66, hue: 330 },
  { time: 1220, x: 0.12, y: 0.21, hue: 339 },
  { time: 1490, x: 0.88, y: 0.44, hue: 49 },
];

let width;
let height;
let scale;
let particles = [];
let nextBurst;
let startedAt;
let lastFrame;
let animationFrame;

function sizeCanvas() {
  width = window.innerWidth;
  height = window.innerHeight;
  scale = Math.min(width, height);
  const density = Math.min(window.devicePixelRatio, 2);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  paint.setTransform(density, 0, 0, density, 0, 0);
}

window.addEventListener('resize', sizeCanvas);
sizeCanvas();

function startFireworks() {
  cancelAnimationFrame(animationFrame);
  particles = [];
  nextBurst = 0;
  startedAt = lastFrame = performance.now();
  launchConfetti(1);
  launchConfetti(-1);
  drawFireworks(startedAt);
}

function launchConfetti(direction) {
  const colors = ['#ffe091', '#99ffc9', '#fcf9d7', '#c5b8ff', '#ff97ac', '#54e1c3'];
  for (let i = 0; i < 76; i += 1) {
    const angle = -1.44 + Math.random() * 1.03;
    const speed = scale * (0.57 + Math.random() * 0.71);
    particles.push({
      kind: 'confetti',
      x: width * (direction === 1 ? 0.08 : 0.92),
      y: height * 0.96,
      vx: direction * Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: scale * 0.79,
      life: 1.25 + Math.random() * 1.20,
      age: 0,
      size: Math.max(4, scale * (0.007 + Math.random() * 0.011)),
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 9,
      color: colors[i % colors.length],
    });
  }
}

function burstFirework({ x, y, hue }) {
  const sparkCount = 80;
  for (let i = 0; i < sparkCount; i += 1) {
    const angle = (i + Math.random()) * Math.PI * 2 / sparkCount;
    const speed = scale * (0.12 + Math.random() * 0.37);
    particles.push({
      kind: 'spark',
      x: width * x,
      y: height * y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: scale * 0.13,
      life: 0.63 + Math.random() * 0.60,
      age: 0,
      size: Math.max(1.6, scale * (0.0019 + Math.random() * 0.0011)),
      color: `hsl(${hue - 17 + Math.random() * 34}, 100%, ${66 + Math.random() * 22}%)`,
    });
  }
}

function drawFireworks(now) {
  const elapsed = now - startedAt;
  const seconds = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  paint.clearRect(0, 0, width, height);

  while (nextBurst < bursts.length && elapsed >= bursts[nextBurst].time) {
    burstFirework(bursts[nextBurst]);
    nextBurst += 1;
  }

  for (const burst of bursts) {
    const progress = (elapsed - burst.time) / 420;
    if (progress >= 0 && progress < 1) drawBurstGlow(burst, progress);
  }

  particles = particles.filter((particle) => {
    particle.age += seconds;
    if (particle.age >= particle.life) return false;

    particle.vx *= 0.45 ** seconds;
    particle.vy += particle.gravity * seconds;
    particle.x += particle.vx * seconds;
    particle.y += particle.vy * seconds;
    paint.globalAlpha = Math.min(1, 3 * (1 - particle.age / particle.life));

    if (particle.kind === 'spark') {
      drawSpark(particle);
    } else {
      drawConfetti(particle);
    }

    return true;
  });
  paint.globalAlpha = 1;

  if (elapsed < CELEBRATION_TIME + 500 && (particles.length || nextBurst < bursts.length)) {
    animationFrame = requestAnimationFrame(drawFireworks);
  } else {
    paint.clearRect(0, 0, width, height);
  }
}

function drawBurstGlow({ x, y, hue }, progress) {
  const centerX = x * width;
  const centerY = y * height;
  const radius = scale * (0.055 + progress * 0.14);
  const strength = (1 - progress) ** 2;
  const light = paint.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
  light.addColorStop(0, `hsl(${hue} 100% 90% / ${strength * 0.84})`);
  light.addColorStop(0.24, `hsl(${hue} 100% 66% / ${strength * 0.42})`);
  light.addColorStop(1, 'transparent');
  paint.fillStyle = light;
  paint.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);
}

function drawSpark({ x, y, vx, vy, size, color }) {
  paint.lineWidth = size;
  paint.lineCap = 'round';
  paint.strokeStyle = color;
  paint.beginPath();
  paint.moveTo(x - vx * 0.085, y - vy * 0.085);
  paint.lineTo(x, y);
  paint.stroke();
  paint.fillStyle = '#fff8df';
  paint.fillRect(x, y, size, size);
}

function drawConfetti({ x, y, size, rotation, spin, age, color }) {
  paint.save();
  paint.translate(x, y);
  paint.rotate(rotation + age * spin);
  paint.fillStyle = color;
  const flip = 0.2 + Math.abs(Math.cos(rotation + age * 9));
  paint.fillRect(-size / 2, -size / 2, size * flip, size * 0.53);
  paint.restore();
}
