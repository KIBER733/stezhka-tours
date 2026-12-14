// Ілюстрації на полотні поверх <img>: беремо контури з того самого SVG і малюємо їх самі.
// data-draw — вимальовується при появі, data-live — ще й оживає після цього (рухи в illustration-motion.ts).
import { gsap } from './gsap';
import { motions, pens, type Layer } from './illustration-motion';

const FPS = 14; // рваний крок, як у мальованій покадровій анімації
const MAX_DPR = 2;
const DRAW_TIME = { pen: 1.8, outline: 3.2, live: 2.2 }; // с

interface Contour {
  ops: string[]; // M | L | C | Z
  points: number[]; // абсолютні координати підряд
}
interface Art {
  paths: string[];
  rule: CanvasFillRule;
  color: string;
  width: number;
  height: number;
}

async function loadArt(src: string): Promise<Art> {
  const svg = await (await fetch(src)).text();
  const [width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)!.slice(1).map(Number);
  return {
    paths: [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]),
    rule: svg.includes('evenodd') ? 'evenodd' : 'nonzero',
    color: svg.match(/fill="(#[^"]+)"/)![1],
    width,
    height,
  };
}

/** Експорт Figma містить лише абсолютні M L H V C Z */
function parse(d: string): Contour {
  const ops: string[] = [];
  const points: number[] = [];
  let x = 0;
  let y = 0;
  let command = '';
  const tokens = d.match(/[A-Z]|-?[\d.]+(?:e-?\d+)?/g) ?? [];
  for (let i = 0; i < tokens.length; ) {
    if (/[A-Z]/.test(tokens[i])) command = tokens[i++];
    if (command === 'Z') {
      ops.push('Z');
      continue;
    }
    if (command === 'H') x = Number(tokens[i++]);
    else if (command === 'V') y = Number(tokens[i++]);
    const pairs = command === 'C' ? 3 : command === 'H' || command === 'V' ? 0 : 1;
    for (let n = 0; n < pairs; n++) {
      x = Number(tokens[i++]);
      y = Number(tokens[i++]);
      points.push(x, y);
    }
    if (!pairs) points.push(x, y);
    ops.push(command === 'C' || command === 'M' ? command : 'L');
    if (command === 'M') command = 'L';
  }
  return { ops, points };
}

function trace(ctx: CanvasRenderingContext2D, { ops, points }: Contour, warp: Layer['warp']) {
  let p = points;
  if (warp) {
    p = new Array(points.length);
    for (let i = 0; i < points.length; i += 2) [p[i], p[i + 1]] = warp(points[i], points[i + 1]);
  }
  let i = 0;
  for (const op of ops) {
    if (op === 'Z') ctx.closePath();
    else if (op === 'C') {
      ctx.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]);
      i += 6;
    } else {
      if (op === 'M') ctx.moveTo(p[i], p[i + 1]);
      else ctx.lineTo(p[i], p[i + 1]);
      i += 2;
    }
  }
}

interface Stage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  scale: number; // пікселів полотна на одиницю viewBox
  /** Перемикає ctx у координати малюнка */
  useArt: (ctx: CanvasRenderingContext2D) => void;
  onResize?: () => void;
  destroy: () => void;
}

/** Полотно точно поверх картинки (із запасом по краях); стежить за її розміром і місцем */
function createStage(img: HTMLImageElement, art: Art, pad = [0, 0, 0, 0], maxDpr = MAX_DPR): Stage {
  const canvas = document.createElement('canvas');
  canvas.className = 'illustration';
  canvas.setAttribute('aria-hidden', 'true');
  img.after(canvas);
  const stage: Stage = { canvas, ctx: canvas.getContext('2d')!, scale: 1, useArt: () => {}, destroy: () => {} };

  const layout = () => {
    const [w, h] = [img.offsetWidth, img.offsetHeight];
    if (!w || !h) return;
    const [top, right, bottom, left] = [pad[0] * h, pad[1] * w, pad[2] * h, pad[3] * w];
    canvas.style.left = `${img.offsetLeft - left}px`;
    canvas.style.top = `${img.offsetTop - top}px`;
    const dpr = Math.min(devicePixelRatio, maxDpr);
    const [cw, ch] = [Math.round((w + left + right) * dpr), Math.round((h + top + bottom) * dpr)];
    if (canvas.width === cw && canvas.height === ch) return;
    canvas.width = cw;
    canvas.height = ch;
    canvas.style.width = `${cw / dpr}px`;
    canvas.style.height = `${ch / dpr}px`;
    const [sx, sy] = [(w / art.width) * dpr, (h / art.height) * dpr];
    stage.scale = sx;
    stage.useArt = (ctx) => ctx.setTransform(sx, 0, 0, sy, left * dpr, top * dpr);
    stage.onResize?.(); // зміна розміру стирає полотно
  };
  layout();
  const observer = new ResizeObserver(layout);
  observer.observe(img);
  if (img.offsetParent) observer.observe(img.offsetParent);
  stage.destroy = () => {
    observer.disconnect();
    canvas.remove();
  };
  return stage;
}

function clear({ ctx, canvas }: Stage) {
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

const whenVisible = (img: HTMLImageElement, options: IntersectionObserverInit) =>
  new Promise<void>((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      resolve();
    }, options);
    observer.observe(img);
  });

/** Віддає хід браузеру, щоб важка підготовка не злипалася в одне довге завдання */
const pause = () => new Promise((resolve) => setTimeout(resolve));

/** Контури готуємо заздалегідь, малюємо — коли ілюстрація вже на екрані */
async function prepare(img: HTMLImageElement) {
  await whenVisible(img, { rootMargin: '100% 0px' });
  const art = await loadArt(img.src);
  await pause();
  const contours = art.paths.map(parse);
  await whenVisible(img, { threshold: 0.2 });
  return { art, contours };
}

function paintLayer(ctx: CanvasRenderingContext2D, stage: Stage, art: Art, contours: Contour[], layer: Layer) {
  const { matrix, warp, alpha = 1 } = layer;
  ctx.save();
  stage.useArt(ctx);
  if (matrix) ctx.transform(...matrix);
  clipTo(ctx, layer);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = art.color;
  contours.forEach((contour) => {
    ctx.beginPath();
    trace(ctx, contour, warp);
    ctx.fill(art.rule);
  });
  ctx.restore();
}

function clipTo(ctx: CanvasRenderingContext2D, { clip, holes = [] }: Layer) {
  if (!clip) return;
  ctx.beginPath();
  [clip, ...holes].forEach((shape) => {
    shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  });
  ctx.clip('evenodd');
}

/** Розбиває складений контур на окремі лінії з їхньою довжиною */
function splitLines(contour: Contour) {
  const lines: (Contour & { length: number; left: number })[] = [];
  let i = 0;
  contour.ops.forEach((op) => {
    if (op === 'M') lines.push({ ops: [], points: [], length: 0, left: Infinity });
    const line = lines[lines.length - 1];
    line.ops.push(op);
    const count = op === 'C' ? 6 : op === 'Z' ? 0 : 2;
    const added = contour.points.slice(i, i + count);
    if (count && line.points.length) {
      const [px, py] = line.points.slice(-2);
      line.length += Math.hypot(added[count - 2] - px, added[count - 1] - py);
    }
    for (let n = 0; n < count; n += 2) line.left = Math.min(line.left, added[n]);
    line.points.push(...added);
    i += count;
  });
  return lines;
}

const copyOf = (canvas: HTMLCanvasElement) => {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  return copy;
};

/** Програє render(0 → 1); після зміни розміру полотна reset готує все наново */
function play(stage: Stage, duration: number, ease: string, reset: () => void, render: (p: number) => void) {
  return new Promise<void>((resolve) => {
    const state = { p: 0 };
    const update = () => {
      clear(stage);
      render(state.p);
    };
    stage.onResize = () => {
      reset();
      update();
    };
    stage.onResize();
    gsap.to(state, { p: 1, duration, ease, onUpdate: update, onComplete: resolve });
  });
}

/** Спершу біжить контур, за ним зліва направо йде заливка. layer — поза, у якій малюємо */
function drawOutline(stage: Stage, art: Art, contours: Contour[], layer: Layer, duration: number) {
  const { ctx, canvas } = stage;
  const lines = contours.flatMap(splitLines);
  let fill: HTMLCanvasElement;
  // Дописані лінії лишаються тут, щоб не обводити їх щокадру
  let finished: HTMLCanvasElement;
  let done: Set<number>;

  const stroke = (target: CanvasRenderingContext2D, indexes: [number, number][]) => {
    if (!indexes.length) return;
    target.save();
    stage.useArt(target);
    clipTo(target, layer);
    target.strokeStyle = art.color;
    target.lineWidth = (1.2 * Math.min(devicePixelRatio, 1.5)) / stage.scale;
    // Завершені лінії обводимо одним шляхом — це в рази швидше, ніж кожну окремо
    target.beginPath();
    indexes.forEach(([i, t]) => t >= 1 && trace(target, lines[i], layer.warp));
    target.stroke();
    indexes.forEach(([i, t]) => {
      if (t >= 1) return;
      const line = lines[i];
      // Довгий контур ведуть кілька пер одразу
      const count = gsap.utils.clamp(1, 14, Math.round(line.length / (art.width * 0.5)));
      const part = (line.length * 1.02) / count;
      target.setLineDash([part * t, part * (1 - t)]);
      target.beginPath();
      trace(target, line, layer.warp);
      target.stroke();
    });
    target.restore();
  };

  return play(
    stage,
    duration,
    'none',
    () => {
      fill = copyOf(canvas);
      paintLayer(fill.getContext('2d')!, stage, art, contours, layer);
      finished = copyOf(canvas);
      done = new Set();
    },
    (p) => {
      // Заливка йде слідом за контуром м'яким фронтом
      const front = gsap.utils.clamp(0, 1, (p - 0.3) / 0.7) * 1.5;
      if (front > 0) {
        ctx.drawImage(fill, 0, 0);
        stage.useArt(ctx);
        const ink = ctx.createLinearGradient((front - 0.35) * art.width, 0, front * art.width, 0);
        ink.addColorStop(0, '#000');
        ink.addColorStop(1, 'transparent');
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = ink;
        ctx.fillRect(-2 * art.width, -2 * art.height, 5 * art.width, 5 * art.height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.resetTransform();
      }
      const active: [number, number][] = [];
      const complete: [number, number][] = [];
      lines.forEach((line, i) => {
        if (done.has(i) || !line.length) return;
        // Дрібні рисочки з'являються одним дотиком пера
        const time = line.length < art.width * 0.015 ? 0.02 : 0.45;
        const t = gsap.utils.clamp(0, 1, (p - (0.5 * Math.max(0, line.left)) / art.width) / time);
        if (t >= 1) {
          complete.push([i, 1]);
          done.add(i);
        } else if (t > 0) active.push([i, t]);
      });
      stroke(finished.getContext('2d')!, complete);
      ctx.globalAlpha = gsap.utils.clamp(0, 1, (1 - p) / 0.15);
      ctx.drawImage(finished, 0, 0);
      stroke(ctx, active);
      ctx.globalAlpha = 1;
    }
  );
}

/** Іконка: штрих пензля відкривається вздовж лінії пера */
function drawPen(stage: Stage, art: Art, contours: Contour[], pen: (typeof pens)[string]) {
  const { ctx, canvas } = stage;
  const strokes = pen.paths.map((d) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    return { path: new Path2D(d), length: path.getTotalLength() };
  });
  let fill: HTMLCanvasElement;
  return play(
    stage,
    DRAW_TIME.pen,
    'sine.inOut',
    () => {
      fill = copyOf(canvas);
      paintLayer(fill.getContext('2d')!, stage, art, contours, {});
    },
    (p) => {
      if (!p) return;
      stage.useArt(ctx);
      ctx.lineWidth = pen.width;
      ctx.lineCap = ctx.lineJoin = 'round';
      strokes.forEach(({ path, length }) => {
        ctx.setLineDash([length * p, length * 2]);
        ctx.stroke(path);
      });
      ctx.resetTransform();
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(fill, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
  );
}

/** Статична ілюстрація: вималювалась — і далі це знову звичайна картинка */
async function initDraw(img: HTMLImageElement) {
  const { art, contours } = await prepare(img);
  const pen = pens[img.dataset.draw!];
  // Малюнки на всю ширину — без подвійної щільності, інакше кадри важкі
  const stage = createStage(img, art, undefined, img.offsetWidth > 1000 ? 1 : MAX_DPR);
  await (pen ? drawPen(stage, art, contours, pen) : drawOutline(stage, art, contours, {}, DRAW_TIME.outline));
  img.classList.add('is-ready');
  stage.destroy();
}

/** Жива ілюстрація: вимальовується, тоді оживає й рухається, поки вона на екрані */
async function initLive(img: HTMLImageElement) {
  const motion = motions[img.dataset.live!];
  const { art, contours } = await prepare(img);
  const stage = createStage(img, art, motion.pad);
  // Перша поза — та, з якої почнеться рух (у солов'я це ще порожня гілка)
  await drawOutline(stage, art, contours, motion.frame(0)[0], DRAW_TIME.live);

  let time = 0;
  let step = 0;
  const render = () => {
    clear(stage);
    motion.frame(step / FPS).forEach((layer) => paintLayer(stage.ctx, stage, art, contours, layer));
  };
  const tick = (_: number, delta: number) => {
    time += delta / 1000;
    const next = Math.floor(time * FPS);
    if (next === step) return;
    step = next;
    render();
  };
  stage.onResize = render;
  render();
  img.style.visibility = 'hidden';
  img.classList.add('is-ready');
  new IntersectionObserver(
    (entries) => {
      gsap.ticker.remove(tick);
      if (entries[entries.length - 1].isIntersecting) gsap.ticker.add(tick);
    },
    { threshold: 0.2 }
  ).observe(img);
}

export function initIllustrations() {
  const start = (selector: string, init: (img: HTMLImageElement) => Promise<void>) =>
    document.querySelectorAll<HTMLImageElement>(selector).forEach((img) => {
      // Якщо щось пішло не так, лишається звичайна картинка
      init(img).catch(() => {
        img.style.visibility = '';
        img.classList.add('is-ready');
      });
    });
  start('[data-live]', initLive);
  start('[data-draw]', initDraw);
}
