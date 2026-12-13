// Фото згоряє: у точці займання з'являється дірка з обвугленим краєм, що жевріє, і росте, доки фото не зникне.
// Форму дірки рахуємо самі (шум + відстань від точки), тому вона однакова для clip-path фото й полотна з вогнем.
import { gsap } from './gsap';

const CELL = 6; // крок сітки, px: менший — дрібніші зазубрини
const ROUGH = 0.5; // наскільки нерівний край
const SCALE = 95; // розмір плям шуму, px
const PAD = 80; // поле навколо фото для попелу, px
const MAX_DPR = 1.5;
const FAR = 1e3;

export interface Point {
  x: number;
  y: number;
}

/** Плавний шум із кількох октав, 0…1 */
function createNoise() {
  const size = 256;
  const table = Float32Array.from({ length: size * size }, Math.random);
  const at = (x: number, y: number) => table[(y & 255) * size + (x & 255)];
  const smooth = (x: number, y: number) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy].map((f) => f * f * (3 - 2 * f));
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  return (x: number, y: number) => {
    let [value, amp, freq] = [0, 0.5, 1];
    for (let i = 0; i < 4; i++) {
      value += amp * smooth(x * freq + i * 31.7, y * freq + i * 17.3);
      amp *= 0.5;
      freq *= 2.1;
    }
    return value / 0.9375;
  };
}

/** Коли згорає кожна точка сітки: 0 — першою, 1 — останньою. Сітка ширша за фото на 2 клітинки з кожного боку */
export function createField(width: number, height: number, origin: Point) {
  const cols = Math.ceil(width / CELL) + 5;
  const rows = Math.ceil(height / CELL) + 5;
  const noise = createNoise();
  const reach = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const values = new Float32Array(cols * rows);
  let [min, max] = [Infinity, -Infinity];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, y] = [(i - 2) * CELL, (j - 2) * CELL];
      const v = Math.hypot(x - origin.x, y - origin.y) / reach + (noise(x / SCALE, y / SCALE) - 0.5) * ROUGH;
      values[j * cols + i] = v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      // Зовнішнє кільце «не горить ніколи» — так контури завжди замкнені
      const rim = i === 0 || j === 0 || i === cols - 1 || j === rows - 1;
      values[k] = rim ? FAR : (values[k] - min) / (max - min);
    }
  }
  return { cols, rows, values };
}

// Сторони клітинки: 0 — верх, 1 — право, 2 — низ, 3 — ліво. Згоріле завжди ліворуч від напрямку руху.
// Біти: 1 — верхній лівий кут, 2 — верхній правий, 4 — нижній правий, 8 — нижній лівий
const SEGMENTS: number[][][] = [
  [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], [],
];

/** Замкнені контури згорілого на момент t (marching squares), px фото */
export function traceContours({ cols, rows, values }: ReturnType<typeof createField>, t: number): Point[][] {
  const next = new Map<number, number>();
  const edge = (i: number, j: number, side: number) =>
    side === 0 ? (j * cols + i) * 2 : side === 2 ? ((j + 1) * cols + i) * 2 : side === 3 ? (j * cols + i) * 2 + 1 : (j * cols + i + 1) * 2 + 1;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i;
      const mask =
        (values[k] < t ? 1 : 0) | (values[k + 1] < t ? 2 : 0) | (values[k + cols + 1] < t ? 4 : 0) | (values[k + cols] < t ? 8 : 0);
      for (const [from, to] of SEGMENTS[mask]) next.set(edge(i, j, from), edge(i, j, to));
    }
  }
  const point = (id: number): Point => {
    const vertical = id & 1;
    const k = id >> 1;
    const [a, b] = [values[k], values[vertical ? k + cols : k + 1]];
    const f = (t - a) / (b - a);
    return { x: ((k % cols) - 2 + (vertical ? 0 : f)) * CELL, y: (Math.floor(k / cols) - 2 + (vertical ? f : 0)) * CELL };
  };
  const loops: Point[][] = [];
  while (next.size) {
    const start = next.keys().next().value!;
    const loop: Point[] = [];
    let id: number | undefined = start;
    while (id !== undefined && next.has(id)) {
      loop.push(point(id));
      const to: number = next.get(id)!;
      next.delete(id);
      id = to;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

const toPath = (loops: Point[][]) =>
  loops.map((loop) => `M${loop.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`).join('');

interface Flake extends Point {
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  age: number;
  life: number;
  spark: boolean;
  shape: number[];
}

/**
 * Спалює layer. Полотно з вогнем лягає в host (позиціонований предок): попіл видно в його межах.
 * onBurnt — шар згорів (попіл може ще долітати).
 */
export function burn(layer: HTMLElement, host: HTMLElement, origin: Point, duration: number, onBurnt: () => void) {
  const [width, height] = [layer.offsetWidth, layer.offsetHeight];
  const [inner, outside] = [layer.getBoundingClientRect(), host.getBoundingClientRect()];
  const field = createField(width, height, origin);
  const outer = `M${-PAD} ${-PAD}H${width + PAD}V${height + PAD}H${-PAD}Z`;

  const canvas = document.createElement('canvas');
  canvas.className = 'fire';
  canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(devicePixelRatio, MAX_DPR);
  canvas.width = (width + PAD * 2) * dpr;
  canvas.height = (height + PAD * 2) * dpr;
  Object.assign(canvas.style, {
    left: `${inner.left - outside.left - PAD}px`,
    top: `${inner.top - outside.top - PAD}px`,
    width: `${width + PAD * 2}px`,
    height: `${height + PAD * 2}px`,
  });
  host.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const css = getComputedStyle(host);
  const [char, ember, flame] = ['--color-char', '--color-ember', '--color-flame'].map((name) => css.getPropertyValue(name).trim());

  const flakes: Flake[] = [];
  const state = { t: 0 };
  const fire = gsap.to(state, { t: 1.02, duration, ease: 'sine.inOut', paused: true });
  let burnt = false;

  const spawn = (loops: Point[][], delta: number) => {
    const points = loops.flat().filter((p) => p.x > 0 && p.y > 0 && p.x < width && p.y < height);
    if (!points.length) return;
    // Що довший край, то більше летить
    const count = Math.min(points.length * 0.004, 1.4) * (delta / 16.7);
    for (let n = Math.floor(count + Math.random()); n > 0 && flakes.length < 160; n--) {
      const spark = Math.random() < 0.45;
      flakes.push({
        ...points[Math.floor(Math.random() * points.length)],
        vx: gsap.utils.random(-25, 25),
        vy: gsap.utils.random(-30, -90),
        size: spark ? gsap.utils.random(0.8, 1.8) : gsap.utils.random(2.5, 7),
        angle: Math.random() * Math.PI * 2,
        spin: gsap.utils.random(-3, 3),
        age: 0,
        life: gsap.utils.random(0.6, 1.5),
        spark,
        shape: Array.from({ length: 5 }, () => gsap.utils.random(0.45, 1)),
      });
    }
  };

  const drawFlakes = (dt: number) => {
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i];
      f.age += dt;
      if (f.age > f.life) {
        flakes.splice(i, 1);
        continue;
      }
      const left = 1 - f.age / f.life;
      f.vy -= 35 * dt; // тепле повітря піднімає
      f.x += (f.vx + Math.sin(f.age * 6 + f.angle) * 22) * dt;
      f.y += f.vy * dt;
      ctx.globalAlpha = Math.min(1, left * 2);
      ctx.beginPath();
      if (f.spark) {
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fillStyle = left > 0.5 ? flame : ember;
        ctx.fill();
        continue;
      }
      const turn = f.angle + f.spin * f.age;
      // Клаптик обертається в повітрі: сплющуємо його по одній осі
      const tilt = 0.35 + 0.65 * Math.abs(Math.cos(f.age * 4 + f.angle));
      f.shape.forEach((r, n) => {
        const a = turn + (n / f.shape.length) * Math.PI * 2;
        ctx.lineTo(f.x + Math.cos(a) * r * f.size, f.y + Math.sin(a) * r * f.size * tilt);
      });
      ctx.closePath();
      ctx.fillStyle = char;
      ctx.fill();
      // Краєчок ще жевріє
      ctx.globalAlpha = Math.max(0, left * 2 - 1);
      ctx.strokeStyle = ember;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const stroke = (path: Path2D, color: string, lineWidth: number, alpha: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.globalAlpha = alpha;
    ctx.stroke(path);
  };

  const frame = (time: number, delta: number) => {
    const dt = Math.min(delta, 50) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width + PAD * 2, height + PAD * 2);
    ctx.translate(PAD, PAD);
    if (!burnt) {
      const loops = traceContours(field, state.t);
      const hole = toPath(loops);
      layer.style.clipPath = `path(evenodd, "${outer}${hole}")`;

      const contour = new Path2D(hole);
      const flicker = 0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 37);
      ctx.lineJoin = 'round';
      ctx.save();
      const area = new Path2D();
      area.rect(0, 0, width, height);
      ctx.clip(area);
      ctx.save();
      // Обвуглений папір — лише на тому, що ще не згоріло
      ctx.clip(new Path2D(outer + hole), 'evenodd');
      // Багато тонких шарів — плавний перехід від паперу до вугілля
      for (let w = 40; w > 7; w -= 4) stroke(contour, char, w, 0.06 + (40 - w) * 0.007);
      stroke(contour, char, 7, 0.85);
      ctx.restore();
      // Жар: широке світіння, розпечена смужка і тонкий вогонь по самому краю
      ctx.globalCompositeOperation = 'lighter';
      stroke(contour, ember, 20, 0.1 * flicker);
      stroke(contour, ember, 9, 0.22 * flicker);
      ctx.globalCompositeOperation = 'source-over';
      stroke(contour, ember, 2.4, 0.9);
      stroke(contour, flame, 1.1, flicker * 0.9);
      ctx.restore();
      spawn(loops, delta);

      if (fire.progress() === 1) {
        burnt = true;
        onBurnt();
      }
    }
    drawFlakes(dt);
    if (burnt && !flakes.length) {
      gsap.ticker.remove(frame);
      canvas.remove();
    }
  };
  gsap.ticker.add(frame);
  fire.play();
}
