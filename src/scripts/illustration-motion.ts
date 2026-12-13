// Рухи ілюстрацій: чисті функції «час → шари». Координати — у viewBox відповідного SVG.
// Малює їх illustrations.ts; контури беруться з наших SVG, тут лише те, як вони гнуться.

export type Point = [number, number];
export type Warp = (x: number, y: number) => Point; // нове положення точки контуру
export interface Layer {
  clip?: Point[]; // видно лише цю частину малюнка
  holes?: Point[][]; // …крім цих ділянок усередині неї
  matrix?: [number, number, number, number, number, number];
  warp?: Warp;
  alpha?: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Плавний перехід 0 → 1 між a та b */
const ramp = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function rotateAround(cx: number, cy: number, deg: number, sx = 1, sy = 1, dx = 0, dy = 0): Layer['matrix'] {
  const r = (deg * Math.PI) / 180;
  const [a, b, c, d] = [Math.cos(r) * sx, Math.sin(r) * sx, -Math.sin(r) * sy, Math.cos(r) * sy];
  return [a, b, c, d, cx + dx - a * cx - c * cy, cy + dy - b * cx - d * cy];
}

/** Прапор: хвиля біжить від держака до вільного краю; спершу сильний порив, далі легкий вітер */
function flag(t: number): Layer[] {
  const wind = 0.5 + 0.9 * Math.exp(-t / 1.8);
  return [
    {
      warp: (x, y) => {
        const w = ramp(74, 190, x) * (1 - ramp(128, 150, y));
        if (!w) return [x, y];
        const phase = x * 0.05 - t * 5.5 + y * 0.008;
        return [x + w * wind * 5 * Math.cos(phase), y + w * wind * (11 * Math.sin(phase) + 3 * Math.sin(phase * 1.9 + 1))];
      },
    },
  ];
}

// Спина чаплі: усе, що лівіше й вище цієї лінії, — листя
const HERON_BACK: Point[] = [[73, 156], [52, 176], [36, 201], [20, 225], [11, 250], [4, 285]];

const HERON_LOOP = 7; // с

/** Чапля озирається — коротко рухає головою й завмирає, а листя й гілки за нею гойдаються на вітрі */
function heron(t: number): Layer[] {
  const gust = 0.75 + 0.25 * Math.sin(t * 0.7);
  const beat = t % HERON_LOOP;
  const low = ramp(0.8, 1.3, beat) * (1 - ramp(3, 3.5, beat)); // дивиться вниз
  const high = ramp(3.6, 4, beat) * (1 - ramp(5.6, 6.2, beat)); // задирає дзьоб
  const look = 11 * low - 6 * high + Math.sin(t * 1.6);
  const lean = 5 * low - 3 * high;
  return [
    {
      warp: (x, y) => {
        // Голова повертається навколо потилиці, шия плавно гнеться за нею
        if (y < 150 && (x > 76 || y < 88)) {
          const a = (look * (1 - ramp(45, 110, y)) * Math.PI) / 180;
          const [dx, dy] = [x - 116, y - 45];
          const shift = lean * (1 - ramp(50, 150, y));
          return [116 + dx * Math.cos(a) - dy * Math.sin(a) + shift, 45 + dx * Math.sin(a) + dy * Math.cos(a) + shift * 0.4];
        }
        let left = 0;
        if (y > 88 && y < 285 && x < 76) {
          // Відстань по горизонталі до спини: біля пера листя нерухоме
          let edge = HERON_BACK[0][0];
          for (let i = 1; i < HERON_BACK.length; i++) {
            const [x1, y1] = HERON_BACK[i - 1];
            const [x2, y2] = HERON_BACK[i];
            if (y >= y1 && y <= y2) edge = x1 + ((x2 - x1) * (y - y1)) / (y2 - y1);
          }
          left = ramp(1, 34, edge - x);
        }
        const right = ramp(84, 122, x) * ramp(236, 275, y) * (1 - ramp(322, 350, y));
        const w = Math.max(left, right);
        if (!w) return [x, y];
        const a = w * gust;
        return [
          x + a * (7 * Math.sin(t * 2.1 + y * 0.018) + 1.3 * Math.sin(t * 4.7 + x * 0.12)),
          y + a * (2.2 * Math.sin(t * 2.1 + x * 0.05 + 1) + 1.1 * Math.sin(t * 5.3 + y * 0.1)),
        ];
      },
    },
  ];
}

// Соловей разом із лапами; там, де лапи обхоплюють гілку, контур заходить на неї
const BIRD: Point[] = [
  [-20, -20], [-20, 101], [19, 101], [50, 110], [60, 116],
  [60, 126], [62, 130.5], [65, 132.5], [70, 132], [75, 130], [74, 126], [72, 117.5],
  [76, 117.5], [100, 130], [114.5, 136.6],
  [113, 142], [111.5, 148], [111, 153], [114, 158.5], [120, 159], [121.5, 152], [121, 147], [127, 148.5], [132, 148.5], [131, 141.5], [122, 139.3],
  [127, 138.5], [132, 129], [150, 121], [158, 123], [170, 133], [180, 140], [230, 142], [230, -20],
];
// Гілка з листям без пташиних пальців
const BRANCH: Point[] = [
  [-20, 101], [19, 101], [50, 110], [60, 116], [76, 117.5], [100, 130], [110, 136.4],
  [130.5, 147.3], [131.8, 143], [127, 140.3], [127, 138.5], [132, 129], [150, 121], [158, 123], [170, 133], [180, 140], [230, 142],
  [230, 240], [-20, 240],
];
const TOES: Point[][] = [
  [[58.5, 124.2], [76, 130], [70, 133.2], [64, 133.2], [58.5, 130]],
  [[110, 147], [131, 159.8], [124, 159.6], [114, 159.2], [110, 154]],
];
const WING: Point[] = [[68, 34], [80, 34], [102, 43], [125, 62], [146, 80], [172, 96], [172, 101], [158, 93], [130, 86], [104, 74], [84, 62], [70, 50]];
const LANDING = 1.5; // с

/** Соловей прилітає справа згори, сідає — гілка прогинається, листя тріпоче й заспокоюється */
function nightingale(t: number): Layer[] {
  const since = t - LANDING;
  const landed = since >= 0;
  const bounce = landed ? Math.exp(-since * 2.4) * Math.sin(since * 13) : 0;
  const flutter = 1 + (landed ? 3.2 * Math.exp(-since * 1.3) : 0);
  // Нахил голови: короткий рух раз на кілька секунд
  const beat = landed ? since % 5.2 : 0;
  const nod = ramp(2, 2.25, beat) * (1 - ramp(3.1, 3.35, beat));

  const branch: Warp = (x, y) => {
    const dip = bounce * 6 * (1 - 0.35 * ramp(110, 165, x));
    const leaf = ramp(132, 205, y) * (1 - ramp(92, 112, x)) + 0.6 * (1 - ramp(8, 40, x)) * ramp(112, 135, y);
    return [
      x + leaf * flutter * 2.6 * Math.sin(t * 2.6 + y * 0.02),
      y + dip + leaf * flutter * 1.1 * Math.sin(t * 3.4 + x * 0.06),
    ];
  };

  if (landed) {
    const angle = (-7 * nod * Math.PI) / 180;
    return [
      {
        warp: (x, y) => {
          const head = (1 - ramp(38, 78, x * 0.75 + y * 0.8)) * (y < 70 ? 1 : 0);
          const a = angle * head;
          const [dx, dy] = [x - 52, y - 46];
          const [bx, by] = branch(x, y);
          return [bx + dx * Math.cos(a) - dy * Math.sin(a) - dx, by + dx * Math.sin(a) + dy * Math.cos(a) - dy];
        },
      },
    ];
  }

  // Політ по дузі з гальмуванням біля гілки
  const p = clamp(t / LANDING);
  const rest = (1 - p) ** 1.8;
  const dx = 190 * rest;
  const dy = -105 * rest - 16 * Math.sin(p * Math.PI) + 5 * Math.sin(t * 22) * (1 - p);
  const tilt = 16 * Math.sin(p * Math.PI * 0.95); // задирає груди перед посадкою
  const alpha = ramp(0, 0.2, t);
  const body = rotateAround(90, 80, tilt, 1, 1, dx, dy)!;
  const flap = Math.sin(t * 20);
  const fold = 1 - ramp(0.86, 1, p); // крила складаються в останню мить
  const wing = (offset: number): Layer => {
    const local = rotateAround(78, 46, (-62 + 42 * flap + offset) * fold, 1 + 0.12 * fold, 1 + 0.75 * fold)!;
    return { clip: WING, alpha, matrix: multiply(body, local) };
  };
  return [{ clip: BRANCH, holes: TOES, warp: branch }, wing(-16), { clip: BIRD, alpha, matrix: body }, wing(0)];
}

function multiply(m: number[], n: number[]): NonNullable<Layer['matrix']> {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

const HEDGEHOG_LOOP = 7; // с

/** Їжачок опускає голову, принюхується до землі, тоді піднімає носа й відпочиває */
function hedgehog(t: number): Layer[] {
  const beat = t % HEDGEHOG_LOOP;
  const down = ramp(0.2, 1, beat) * (1 - ramp(4, 4.8, beat));
  const sniff = ramp(0.9, 1.1, beat) * (1 - ramp(3.8, 4, beat)) + ramp(5, 5.1, beat) * (1 - ramp(5.8, 5.9, beat)) * 0.7;
  const sweep = down * Math.sin((beat - 1) * 2.4); // водить носом уперед-назад
  return [
    {
      warp: (x, y) => {
        const legs = Math.max(ramp(100, 112, y) * ramp(38, 56, x), ramp(108, 118, y)); // лапи стоять на місці
        const head = (1 - ramp(22, 98, x)) * (1 - legs);
        const nose = (1 - ramp(6, 26, Math.hypot(x - 4, y - 94)));
        const a = (-(21 * down + 2.5 * sweep) * head * Math.PI) / 180;
        const [dx, dy] = [x - 84, y - 84];
        const breath = Math.sin(t * 2.4) * ramp(60, 120, x) * (1 - ramp(80, 112, y));
        return [
          84 + dx * Math.cos(a) - dy * Math.sin(a) + sweep * 3 * head + nose * sniff * 1.2 * Math.sin(t * 19),
          84 + dx * Math.sin(a) + dy * Math.cos(a) + down * 4 * head - breath * 1.1 + nose * sniff * 2.2 * Math.sin(t * 26),
        ];
      },
    },
  ];
}

interface Motion {
  frame: (t: number) => Layer[];
  /** Запас полотна навколо малюнка (частки його розміру): верх, право, низ, ліво */
  pad: [number, number, number, number];
}

export const motions: Record<string, Motion> = {
  flag: { frame: flag, pad: [0.12, 0.12, 0, 0] },
  heron: { frame: heron, pad: [0.06, 0.08, 0, 0.08] },
  nightingale: { frame: nightingale, pad: [0.75, 1.1, 0.12, 0.08] },
  hedgehog: { frame: hedgehog, pad: [0.05, 0.02, 0.05, 0.08] },
};

/** Лінії пера для іконок About (viewBox 64): за ними відкривається мальований штрих */
const PERSON = (x: number) => [
  `M${x + 28} 14.6A11.2 11.2 0 1 0 ${x + 28} 15.4`,
  `M${x + 16.5} 27.8C${x + 9} 28 ${x + 5} 34 ${x + 5} 42V59.8H${x + 29.5}V40C${x + 29.5} 33 ${x + 24} 28.2 ${x + 17} 28.2`,
];
export const pens: Record<string, { width: number; paths: string[] }> = {
  direction: {
    width: 8,
    paths: [
      'M29.6 60C29 50 24 41 16.5 39.5L14 44L5.5 30.5H22.5L19.5 34.5L29.6 44.5V18H24L32 3.5',
      'M34.4 60C35 50 40 41 47.5 39.5L50 44L58.5 30.5H41.5L44.5 34.5L34.4 44.5V18H40L32 3.5',
    ],
  },
  group: { width: 7, paths: [...PERSON(0), ...PERSON(30)] },
  guide: {
    width: 8,
    paths: [
      'M49.5 30.5A19.6 19.6 0 1 0 14.5 30.5L32 61.5L49.5 30',
      'M43 21.4A11 11 0 1 0 43 22.2',
      'M17.5 37L6 41L3 60.5L17 55.5L32 61L47 55.5L62 60.5L58 41L46.5 37',
      'M17.6 37L16.8 55',
      'M46.6 37L47.2 55',
    ],
  },
};
