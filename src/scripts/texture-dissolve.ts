// Коричневі текстури проступають плямами, коли блок заходить на екран, і так само розчиняються, коли виходить.
// Полотно лежить над текстурою, під контентом і малює колір сторінки там, де текстури «ще немає».
import { gsap } from './gsap';

const OUTSET = 100; // px: рваний край виходить за межі блоку
const ZONE = 0.5; // висота зони розчинення, частка екрана

const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FRAGMENT = `
precision highp float;
uniform vec2 size;      // px полотна
uniform float dpr;
uniform float progress; // 0 — текстури немає, 1 — видно повністю
uniform float edge;     // 1 — зовнішній край зверху, 0 — знизу
uniform float seed;
uniform vec3 color;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; }
  return v;
}
void main() {
  float up = gl_FragCoord.y / size.y;
  float depth = mix(up, 1. - up, edge); // 0 біля краю блоку, 1 — у глибині
  // Під час скролу плями ще й повільно перетікають
  vec2 p = gl_FragCoord.xy / dpr / 210. + seed + vec2(0., progress * .5);
  float n = clamp((clouds(p) - .48) * 3., -1., 1.);
  float reach = (1. - progress) * 1.8 - .4 + n * .4;
  float hidden = smoothstep(-.008, .008, reach - depth);
  gl_FragColor = vec4(color, 1.) * hidden;
}`;

function createPainter(canvas: HTMLCanvasElement, edge: 'top' | 'bottom', seed: number) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (!gl) return;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);

  const rgb = getComputedStyle(canvas).color.match(/[\d.]+/g)!.map((v) => Number(v) / 255);
  gl.uniform3f(uniform('color'), rgb[0], rgb[1], rgb[2]);
  gl.uniform1f(uniform('edge'), edge === 'top' ? 1 : 0);
  gl.uniform1f(uniform('seed'), seed);
  const [uSize, uDpr, uProgress] = ['size', 'dpr', 'progress'].map(uniform);

  return (progress: number) => {
    // Повністю видна текстура полотна не потребує
    canvas.style.visibility = progress >= 1 ? 'hidden' : 'visible';
    if (progress >= 1) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uSize, canvas.width, canvas.height);
    gl.uniform1f(uDpr, canvas.width / canvas.clientWidth);
    gl.uniform1f(uProgress, progress);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export function initTextureDissolve() {
  const init = (canvas: HTMLCanvasElement, i: number) => {
    const edge = canvas.dataset.dissolve as 'top' | 'bottom';
    const block = canvas.parentElement!;
    const paint = createPainter(canvas, edge, i * 7.3);
    if (!paint) return;
    const state = { p: edge === 'top' ? 0 : 1 };
    const render = () => paint(state.p);

    const resize = () => {
      const dpr = Math.min(devicePixelRatio, 1.5);
      const height = Math.min(innerHeight * ZONE, block.offsetHeight * 0.5) + OUTSET;
      const [w, h] = [Math.round(block.offsetWidth * dpr), Math.round(height * dpr)];
      if (canvas.width === w && canvas.height === h) return;
      canvas.style.height = `${height}px`;
      canvas.width = w;
      canvas.height = h;
      render();
    };
    new ResizeObserver(resize).observe(block);
    resize();

    gsap.to(state, {
      p: edge === 'top' ? 1 : 0,
      ease: 'none',
      onUpdate: render,
      scrollTrigger:
        edge === 'top'
          ? // clamp: футер останній, тож має встигнути проявитися до кінця сторінки
            { trigger: block, start: 'top bottom', end: 'clamp(top 60%)', scrub: 0.5 }
          : { trigger: block, start: 'bottom 45%', end: 'bottom top', scrub: 0.5 },
    });
  };

  // Шейдери готуємо, лише коли полотно вже близько: на старті вони гальмували б телефон
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>('[data-dissolve]')];
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return;
        observer.unobserve(target);
        init(target as HTMLCanvasElement, canvases.indexOf(target as HTMLCanvasElement));
      }),
    { rootMargin: '100% 0px' }
  );
  canvases.forEach((canvas) => observer.observe(canvas));
}
