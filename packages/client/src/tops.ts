import * as THREE from 'three';
import { along, at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { piece } from './pieces';
import type { Paint, Piece, Put } from './pieces';
import { stripes } from './bottoms';

// What is worn above the waist, in two layers: the inner one, always there, and one over it that may be left out. The outer
// layer is a skin about 12 mm outside the inner one, open at the front, so that any two go together. Heights are written
// from the floor and measured from the hips. `s` is -1 or 1 for the side.
const HIP = 0.79, UPPER = 0.203, FORE = 0.21, P = Math.PI;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const up = (y: number) => y - HIP;
const raise = (rings: readonly Ring[]): Ring[] => rings.map(ring => ({ ...ring, y: up(ring.y) }));
const grown = (rings: readonly Ring[], by: number): Ring[] => rings.map(r => ({ ...r, x: r.x + by, f: r.f + by, b: (r.b ?? r.f) + by }));

const OUTER = raise([
  { y: 0.745, x: 0.158, f: 0.112, b: 0.112, p: 2.4 }, { y: 0.77, x: 0.176, f: 0.127, b: 0.122, p: 2.4 },
  { y: 0.83, x: 0.19, f: 0.142, b: 0.13, p: 2.4 }, { y: 0.92, x: 0.188, f: 0.14, b: 0.13, p: 2.45 },
  { y: 1.02, x: 0.194, f: 0.139, b: 0.135, p: 2.5 }, { y: 1.1, x: 0.197, f: 0.13, b: 0.134, p: 2.5 },
  { y: 1.155, x: 0.172, f: 0.108, b: 0.118, p: 2.3 }, { y: 1.198, x: 0.12, f: 0.084, b: 0.098, p: 2.1 }, { y: 1.215, x: 0.07, f: 0.06, b: 0.07 },
]);
// Without elastic at the waist it hangs straight, and lower.
const straight = (low: number) => [...raise([{ y: low, x: 0.184, f: 0.137, b: 0.128, p: 2.4 }, { y: 0.77, x: 0.187, f: 0.14, b: 0.13, p: 2.4 }]), ...OUTER.slice(2)];
const HEM = raise([
  { y: 0.73, x: 0.168, f: 0.119, b: 0.114, p: 2.4 }, { y: 0.736, x: 0.1765, f: 0.128, b: 0.1235, p: 2.4 },
  { y: 0.765, x: 0.1805, f: 0.132, b: 0.1265, p: 2.4 }, { y: 0.783, x: 0.177, f: 0.129, b: 0.123, p: 2.4 },
]);
const INNER = raise([
  { y: 0.722, x: 0.154, f: 0.108, p: 2.4 }, { y: 0.713, x: 0.169, f: 0.12, b: 0.116, p: 2.4 }, { y: 0.722, x: 0.1725, f: 0.1235, b: 0.1195, p: 2.4 },
  { y: 0.83, x: 0.177, f: 0.129, b: 0.118, p: 2.4 }, { y: 0.92, x: 0.174, f: 0.126, b: 0.117, p: 2.45 }, { y: 1.02, x: 0.18, f: 0.125, b: 0.122, p: 2.5 },
  { y: 1.1, x: 0.183, f: 0.117, b: 0.121, p: 2.5 }, { y: 1.15, x: 0.16, f: 0.096, b: 0.106, p: 2.3 }, { y: 1.19, x: 0.111, f: 0.075, b: 0.088, p: 2.1 }, { y: 1.206, x: 0.066, f: 0.056, b: 0.065 },
]);
const WAIST = INNER.slice(2);
export const torsoRings = (inner: string, outer: string) => (outer === 'None' ? INNER : outer === 'Puffer' ? grown(OUTER, 0.012) : OUTER);

const on = (rings: readonly Ring[], angle: number, y: number, lift = 0) => {
  const p = onLoft(rings, angle, up(y)), far = 1 + lift / Math.hypot(p.x, p.z);
  return at(p.x * far, p.y, p.z * far);
};
const circle = (points: (a: number) => THREE.Vector3, n = 40) => Array.from({ length: n + 1 }, (_, i) => points(i / n * P * 2));
// A band round the body or an arm.
const band = (rings: readonly Ring[], low: number, high: number, lift = 0.0016) => sheet((u, v) => on(rings, u * P * 2, lerp(low, high, v), lift), 56, 2, true);
const neckRing = (put: Put, paint: Paint, thick: number, y = 1.206) => put(paint, tube(circle(a => at(Math.sin(a) * 0.071, up(y - 0.006 * Math.cos(a)), -Math.cos(a) * 0.0665 + 0.003), 32), [thick, thick], { around: 8, steps: 48 }));

// A turned-down collar with two points. `wide` is how far out it reaches, `tip` where its points end.
function collar(put: Put, paint: Paint, front: (x: number, y: number) => number, wide: number, tip: [number, number], open = 0.1, round = false) {
  for (const s of [-1, 1]) {
    const edge = (a: number) => {
      const low = at(s * Math.sin(a) * wide, up(1.183 + 0.014 * (1 - Math.cos(a)) / 2), -Math.cos(a) * wide * 0.96 + 0.004);
      const [x, y] = tip, point = at(s * x, up(y), front(s * x, up(y)) - 0.007);
      return low.lerp(point, round ? clamp(1 - (a - open) / 1.5, 0, 1) ** 0.8 * smoothstep(a, open - 0.4, open + 0.35) : clamp(1 - (a - open) / 1.05, 0, 1) ** 1.25);
    };
    const inside = (a: number) => at(s * Math.sin(a) * 0.069, up(1.214 + 0.01 * (1 - Math.cos(a)) / 2 - 0.012 * smoothstep(Math.cos(a), 0.6, 1)), -Math.cos(a) * 0.066 + 0.004);
    const place = (u: number, v: number) => {
      const a = lerp(open, P, u), p = inside(a).lerp(edge(a), v), swell = Math.sin(v * P) * 0.006;
      p.y += swell;
      p.z = Math.cos(a) > 0.2 ? Math.min(p.z, front(p.x, Math.min(p.y, up(1.19))) - 0.005) : p.z;
      return p;
    };
    put(paint, sheet(place, 28, 6, s < 0), sheet((u, v) => place(u, v).add(at(0, -0.002, 0.0015)), 28, 6, s > 0));
  }
}
const buttons = (put: Put, front: (x: number, y: number) => number, x: number, ys: readonly number[], paint: Paint = 'zip', size = 0.0058) => {
  for (const y of ys) put(paint, ball(x, up(y), front(x, up(y)) - 0.003, size, size, 0.003, 12, 8));
};
const line = (put: Put, paint: Paint, front: (x: number, y: number) => number, points: readonly (readonly [number, number])[], thick = 0.002, lift = 0.001) =>
  put(paint, tube(points.map(([x, y]) => at(x, up(y), front(x, up(y)) - lift)), [thick, thick], { steps: points.length * 5 }));

// ---------- Inner layer ----------

const STRIPED: readonly (readonly [number, number])[] = [0.752, 0.802, 0.852, 0.902, 0.952, 1.002, 1.052, 1.102, 1.15].map(y => [y, y + 0.022]);
const TORSOS: Record<string, (put: Put, under: boolean) => void> = {
  'T-shirt': put => { put('inner', loft(INNER, 36, 3)); neckRing(put, 'inner', 0.0105); },
  'Striped tee': put => {
    put('inner', loft(INNER, 36, 3), ...[]);
    put('innerStripe', ...STRIPED.map(([a, b]) => band(WAIST, a, b)));
    neckRing(put, 'innerStripe', 0.0095);
  },
  Shirt: (put, under) => {
    const body = loft(INNER, 36, 3), { front } = surfaceOf(body);
    put('inner', body);
    put('inner', sheet((u, v) => { const [x, y] = [(u - 0.5) * 0.03, up(lerp(0.722, 1.19, v))]; return at(x, y, front(x, y) - 0.0035); }, 2, 24, true));
    for (const x of [-0.0155, 0.0155]) line(put, 'innerRib', front, [0.722, 0.8, 0.88, 0.96, 1.04, 1.12, 1.18].map(y => [x, y] as const), 0.0015, 0.0025);
    buttons(put, (x, y) => front(x, y) - 0.0035, 0, [0.76, 0.84, 0.92, 1, 1.08, 1.145]);
    if (!under) { const [x, y] = [-0.092, 1.03]; line(put, 'innerRib', front, [[x - 0.031, y + 0.033], [x - 0.031, y - 0.026], [x, y - 0.036], [x + 0.031, y - 0.026], [x + 0.031, y + 0.033], [x - 0.031, y + 0.033]], 0.0016); }
    collar(put, 'inner', front, under ? 0.079 : 0.088, under ? [0.037, 1.135] : [0.052, 1.128]);
  },
  Polo: (put, under) => {
    const body = loft(INNER, 36, 3), { front } = surfaceOf(body);
    put('inner', body);
    line(put, 'innerRib', front, [[-0.014, 1.19], [-0.014, 1.13], [-0.014, 1.075], [0, 1.073], [0.014, 1.075], [0.014, 1.13], [0.014, 1.19]], 0.0019);
    buttons(put, front, 0, [1.095, 1.135]);
    collar(put, 'innerRib', front, under ? 0.079 : 0.087, under ? [0.036, 1.15] : [0.049, 1.143]);
  },
  Sweater: put => {
    put('inner', loft(INNER, 36, 3));
    put('innerRib', band(WAIST, 0.723, 0.765, 0.004));
    put('innerStripe', band(WAIST, 0.952, 0.978, 0.002), band(WAIST, 0.988, 1.0, 0.002), band(WAIST, 0.93, 0.942, 0.002));
    neckRing(put, 'innerRib', 0.0145, 1.208);
  },
  Turtleneck: put => {
    put('inner', loft(INNER, 36, 3), loft(raise([
      { y: 1.17, x: 0.085, f: 0.07, b: 0.08 }, { y: 1.196, x: 0.0745, f: 0.0685, b: 0.074 }, { y: 1.226, x: 0.0725, f: 0.068, b: 0.0735, cz: 0.002 }, { y: 1.24, x: 0.0705, f: 0.066, b: 0.072, cz: 0.002 }, { y: 1.243, x: 0.062, f: 0.058, b: 0.064, cz: 0.002 },
    ]), 32, 3));
    put('innerRib', tube(circle(a => at(Math.sin(a) * 0.0735, up(1.204), -Math.cos(a) * 0.069 + 0.0025), 24), [0.0026, 0.0026], { steps: 40 }), band(WAIST, 0.723, 0.758, 0.003));
  },
  Blouse: (put, under) => {
    const flared = under ? INNER : [...raise([{ y: 0.712, x: 0.165, f: 0.12, p: 2.3 }, { y: 0.703, x: 0.194, f: 0.147, b: 0.141, p: 2.3 }, { y: 0.712, x: 0.196, f: 0.149, b: 0.143, p: 2.3 }, { y: 0.8, x: 0.176, f: 0.127, b: 0.12, p: 2.35 }]), ...INNER.slice(4)];
    const body = loft(flared, 48, 3), { front } = surfaceOf(body);
    put('inner', body);
    if (!under) put('innerRib', tube(circle(a => on(flared.slice(2), a, 0.8, 0.0005)), [0.0032, 0.0032], { steps: 60 }));
    collar(put, 'inner', front, under ? 0.08 : 0.09, under ? [0.03, 1.15] : [0.04, 1.14], 0.12, true);
    // A soft bow at the neck.
    const z = front(0, up(1.165)) - 0.02;
    for (const s of [-1, 1]) {
      put('innerRib', ball(0, 0, 0, 0.0245, 0.0155, 0.0095, 16, 10).rotateZ(-s * 0.18).translate(s * 0.026, up(1.166), z));
      put('innerRib', tube([[0.004, 1.158], [0.013, 1.12], [0.019, 1.075]].map(([x, y]) => at(s * x, up(y), front(s * x, up(y)) - 0.008)), [0.0055, 0.0095, 0.0105], { flat: 0.4, up: at(0, 0, 1), steps: 10 }));
    }
    put('innerRib', ball(0, up(1.165), z - 0.003, 0.0085, 0.0095, 0.0085));
  },
  'Tank top': put => {
    put('skin', loft(grown(INNER.slice(1), -0.004), 36, 3));
    // Low under the arms and at the neck, with a strap over each shoulder. The back is high, behind the name.
    const top = (a: number) => { const c = Math.cos(a), side = Math.abs(Math.sin(a)); return lerp(c > 0 ? lerp(1.052, 1.142, smoothstep(side, 0.16, 0.4)) : 1.142, 1.03, smoothstep(side, c > 0 ? 0.5 : 0.62, 0.96)); };
    put('inner', sheet((u, v) => on(INNER.slice(1), u * P * 2, lerp(0.7135, top(u * P * 2), v), 0.0015), 72, 26, true));
    put('innerRib', tube(circle(a => on(INNER.slice(1), a, top(a), 0.001), 72), [0.0036, 0.0036], { steps: 140 }));
    const body = loft(INNER, 36, 3), { front, back, top: over } = surfaceOf(body);
    for (const s of [-1, 1]) {
      const path = [at(0.083, up(1.08), front(s * 0.083, up(1.08))), at(0.088, up(1.13), front(s * 0.088, up(1.13))), at(0.092, up(1.165), front(s * 0.092, up(1.165))), at(0.094, over(s * 0.094, 0.005), 0.005), at(0.093, up(1.165), back(s * 0.093, up(1.165))), at(0.09, up(1.125), back(s * 0.09, up(1.125)))];
      put('inner', tube(path.map(p => at(s * p.x, p.y, p.z)), [0.0056, 0.0056], { around: 14, steps: 30, flat: 4.2, up: at(1, 0, 0) }));
    }
  },
};
export const SLEEVELESS: readonly string[] = ['Tank top'];

const SHOULDER = (s: number, less: number): Ring[] => [
  { y: -0.03, x: 0.068 - less, f: 0.073 - less }, { y: 0.022, x: 0.06 - less, f: 0.067 - less, cx: -s * 0.01 },
  { y: 0.05 - less * 0.3, x: 0.042 - less, f: 0.05 - less, cx: -s * 0.026 }, { y: 0.063 - less * 0.5, x: 0.01, f: 0.013, cx: -s * 0.038 },
];
const arm = (rings: readonly Ring[], around = 20) => loft(rings, around, 2);
const armBand = (rings: readonly Ring[], low: number, high: number, lift = 0.0014) => sheet((u, v) => { const p = onLoft(rings, u * P * 2, lerp(low, high, v)), k = 1 + lift / 0.05; return at(p.x * k, p.y, p.z * k); }, 26, 2, true);
const bareUpper = (put: Put, s: number) => put('skin', arm([
  { y: -UPPER - 0.036, x: 0.01, f: 0.01 }, { y: -UPPER - 0.03, x: 0.026, f: 0.026 }, { y: -UPPER, x: 0.0405, f: 0.0405 }, { y: -UPPER / 2, x: 0.0455, f: 0.047 }, ...SHOULDER(s, 0.014),
]));
const bareFore = (put: Put) => put('skin', arm([
  { y: -FORE - 0.012, x: 0.02, f: 0.022 }, { y: -FORE, x: 0.0285, f: 0.0315 }, { y: -FORE + 0.05, x: 0.033, f: 0.035 }, { y: -0.07, x: 0.0425, f: 0.0425 },
  { y: 0, x: 0.0405, f: 0.0405 }, { y: 0.03, x: 0.026, f: 0.026 }, { y: 0.037, x: 0.008, f: 0.008 },
]));
const shortSleeve = (s: number, less: number, low = -0.128, hem = 0.0655): Ring[] => [
  { y: low + 0.014, x: hem - less - 0.013, f: hem - less - 0.011 }, { y: low, x: hem - less - 0.003, f: hem - less - 0.001 }, { y: low + 0.004, x: hem - less, f: hem - less + 0.002 }, { y: -0.08, x: 0.0655 - less, f: 0.069 - less }, ...SHOULDER(s, less),
];
const LESS = 0.0085;
const longUpper = (s: number, less: number, loose = 0): Ring[] => [
  { y: -UPPER - 0.052, x: 0.012, f: 0.012 }, { y: -UPPER - 0.042, x: 0.036 - less / 2, f: 0.036 - less / 2 }, { y: -UPPER, x: 0.0565 - less + loose, f: 0.0565 - less + loose }, { y: -UPPER / 2, x: 0.0585 - less + loose * 0.7, f: 0.0605 - less + loose * 0.7 }, ...SHOULDER(s, less),
];
const longFore = (less: number, loose = 0): Ring[] => [
  { y: -FORE + 0.03, x: 0.044 - less, f: 0.044 - less }, { y: -FORE + 0.045, x: 0.052 - less + loose, f: 0.052 - less + loose }, { y: -FORE / 2, x: 0.0535 - less + loose * 1.2, f: 0.0535 - less + loose * 1.2 },
  { y: 0, x: 0.0565 - less + loose, f: 0.0565 - less + loose }, { y: 0.042, x: 0.036 - less / 2, f: 0.036 - less / 2 }, { y: 0.052, x: 0.01, f: 0.01 },
];
const cuff = (less: number): Ring[] => [{ y: -FORE - 0.012, x: 0.034, f: 0.034 }, { y: -FORE - 0.008, x: 0.041 - less, f: 0.041 - less * 0.8 }, { y: -FORE + 0.016, x: 0.044 - less, f: 0.044 - less }, { y: -FORE + 0.038, x: 0.044 - less, f: 0.044 - less }];

function innerUpper(put: Put, kind: string, sleeves: string, s: number) {
  if (SLEEVELESS.includes(kind)) return bareUpper(put, s);
  if (sleeves === 'Short') {
    bareUpper(put, s);
    const rings = kind === 'Blouse' ? [{ y: -0.1, x: 0.044, f: 0.046 }, { y: -0.112, x: 0.053, f: 0.055 }, { y: -0.098, x: 0.0665, f: 0.0695 }, { y: -0.06, x: 0.0735, f: 0.078 }, { y: -0.015, x: 0.07, f: 0.076, cx: -s * 0.002 }, ...SHOULDER(s, 0.002).slice(1)] : shortSleeve(s, LESS + 0.001);
    put('inner', arm(rings));
    if (kind === 'Blouse') put('innerRib', arm([{ y: -0.122, x: 0.044, f: 0.045 }, { y: -0.12, x: 0.051, f: 0.053 }, { y: -0.106, x: 0.053, f: 0.055 }, { y: -0.1, x: 0.05, f: 0.052 }]));
    else if (kind === 'Striped tee') put('innerStripe', ...[-0.112, -0.062, -0.012].map(y => armBand(rings.slice(2), y, y + 0.022)));
    else if (kind === 'Polo' || kind === 'Sweater' || kind === 'Turtleneck') put('innerRib', armBand(rings.slice(2), -0.1235, -0.1, 0.002));
    else put('innerRib', armBand(rings.slice(2), -0.111, -0.1085, 0.0008));
    return;
  }
  const rings = longUpper(s, LESS, kind === 'Blouse' ? 0.008 : 0);
  put('inner', arm(rings));
  if (kind === 'Striped tee') put('innerStripe', ...[-0.162, -0.112, -0.062, -0.012].map(y => armBand(rings.slice(1), y, y + 0.022)));
}
function innerFore(put: Put, kind: string, sleeves: string) {
  if (sleeves === 'Short' || SLEEVELESS.includes(kind)) return bareFore(put);
  const rings = longFore(LESS, kind === 'Blouse' ? 0.011 : 0);
  put('inner', arm(rings));
  put(kind === 'T-shirt' || kind === 'Striped tee' || kind === 'Shirt' ? 'inner' : 'innerRib', arm(cuff(0.0045)));
  if (kind === 'Striped tee') put('innerStripe', ...[-0.159, -0.109, -0.059, -0.009].map(y => armBand(rings.slice(1), y, y + 0.022)));
  if (kind === 'Shirt') put('innerRib', armBand(cuff(0.0045).slice(1), -FORE + 0.031, -FORE + 0.034, 0.001));
}

// ---------- Outer layer ----------

type Opening = (y: number) => number;
// A coat's cloth: over `rings` from the share `from` of its height to `to`, open at the front by `open` metres to each side.
function cloth(rings: readonly Ring[], open: Opening, from = 0, to = 1, puff?: (y: number) => number, rows = 34) {
  const of = (key: 'x' | 'f' | 'b' | 'y' | 'p', t: number) => along(rings.map(r => (key === 'b' ? r.b ?? r.f : key === 'p' ? r.p ?? 2 : r[key])), t);
  return sheet((u, v) => {
    const t = lerp(from, to, v), y = of('y', t), p = of('p', t), x = of('x', t), more = puff?.(y + HIP) ?? 0;
    const start = Math.asin(clamp(Math.max(0, open(y + HIP)) / x, 0, 1) ** (p / 2)), a = lerp(start, P * 2 - start, u), z = -Math.cos(a);
    const power = (n: number) => Math.sign(n) * Math.abs(n) ** (2 / p);
    return at(power(Math.sin(a)) * (x + more), y, power(z) * (of(z < 0 ? 'f' : 'b', t) + more));
  }, 88, rows, true);
}
const HOLE = 0.945;
const heights = (from: number, to: number, n = 9) => Array.from({ length: n }, (_, i) => lerp(from, to, i / (n - 1)));
const edges = (put: Put, paint: Paint, front: (x: number, y: number) => number, open: Opening, from: number, to: number, thick: number, flat = 1) => {
  for (const s of [-1, 1]) put(paint, tube(heights(from, to).map(y => { const x = s * open(y); return at(x, up(y), front(x, up(y)) - 0.001); }), [thick, thick], { around: 8, steps: 32, flat }));
};
const standing = (put: Put, paint: Paint, start = 0.62, thick = 0.0125, flat = 2.7, high = 0) => put(paint, tube(Array.from({ length: 17 }, (_, k) => {
  const angle = start + (P * 2 - start * 2) * k / 16, behind = (1 - Math.cos(angle)) / 2;
  return at(Math.sin(angle) * 0.088, up(1.2 + high + behind * 0.022), -Math.cos(angle) * 0.082 + 0.008 * behind);
}), [thick * 0.84, thick, thick, thick, thick * 0.84], { around: 10, steps: 32, flat, up: at(0, 1, 0) }));
const slanted = (put: Put, paint: Paint, front: (x: number, y: number) => number) => { for (const s of [-1, 1]) line(put, paint, front, [[s * 0.098, 0.905], [s * 0.112, 0.865], [s * 0.126, 0.82]], 0.0032); };

// The front of a coat, also just below its lowest and above its highest outline.
const frontOf = (rings: readonly Ring[]) => {
  const { front } = surfaceOf(loft(rings, 32, 3)), low = rings[0].y + 0.012;
  return (x: number, y: number) => front(x, Math.max(y, low));
};
const vee = (low: number, wide: number, high = 1.2): Opening => y => wide * clamp((y - low) / (high - low), 0, 1);
const COATS: Record<string, (put: Put) => void> = {
  'Track jacket': put => {
    const open: Opening = y => (y < 1.083 ? 0 : 0.004 + 0.052 * clamp((y - 1.083) / 0.115, 0, 1)), front = frontOf(OUTER);
    put('jacket', cloth(OUTER, open, 0, HOLE));
    put('jacketRib', loft(HEM, 32, 2));
    put('white', tube([0.76, 0.84, 0.92, 1, 1.085].map(y => at(0, up(y), front(0, up(y)) - 0.002)), [0.0048, 0.0048], { steps: 12 }));
    put('zip', ball(0, up(1.074), front(0, up(1.074)) - 0.008, 0.0065, 0.0125, 0.004, 8, 6));
    for (const s of [-1, 1]) put('jacketRib', tube([0, 0.33, 0.66, 1].map(v => { const [x, y] = [s * (0.007 + 0.052 * v), up(1.083 + v * 0.115)]; return at(x, y, front(x, y) - 0.004); }), [0.005, 0.0075, 0.0085, 0.0085]));
    slanted(put, 'jacketRib', front);
    standing(put, 'jacket');
  },
  Hoodie: put => {
    const open: Opening = y => lerp(0.022, 0.062, smoothstep(y, 0.85, 1.2)), front = frontOf(OUTER);
    put('jacket', cloth(OUTER, open, 0, HOLE));
    put('jacketRib', cloth(HEM, open, 0.1, 1, undefined, 8));
    edges(put, 'zip', front, open, 0.738, 1.19, 0.0042);
    slanted(put, 'jacketRib', front);
    // The hood lies on the shoulders, above the name.
    const fold = (r: number, y: number, thick: readonly number[], flat: number) => tube(Array.from({ length: 19 }, (_, k) => { const a = 0.72 + (P * 2 - 1.44) * k / 18, b = (1 - Math.cos(a)) / 2; return at(Math.sin(a) * r, up(y + b * 0.022), -Math.cos(a) * r * 0.9 + 0.016 * b); }), thick, { around: 12, steps: 40, flat, up: at(0, 1, 0) });
    put('jacket', fold(0.098, 1.186, [0.014, 0.023, 0.034, 0.038, 0.034, 0.023, 0.014], 0.85));
    put('jacketRib', fold(0.08, 1.206, [0.009, 0.014, 0.018, 0.019, 0.018, 0.014, 0.009], 0.95));
    for (const s of [-1, 1]) { put('white', tube([[0.066, 1.172], [0.07, 1.13], [0.069, s > 0 ? 1.07 : 1.055]].map(([x, y]) => at(s * x, up(y), front(s * x, up(y)) - 0.006)), [0.0038, 0.0038], { steps: 10 }), ball(s * 0.069, up(s > 0 ? 1.066 : 1.051), front(s * 0.069, up(1.06)) - 0.006, 0.0055, 0.009, 0.0055, 8, 6)); }
  },
  Varsity: put => {
    const open: Opening = y => lerp(0.024, 0.05, smoothstep(y, 0.9, 1.2)), front = frontOf(OUTER);
    put('jacket', cloth(OUTER, open, 0, HOLE));
    put('jacketRib', cloth(HEM, open, 0.1, 1, undefined, 8));
    for (const y of [0.744, 0.76]) put('jacketStripe', cloth(grown(HEM, 0.0018), open, (y - 0.728) / 0.055, (y - 0.728) / 0.055 + 0.13, undefined, 2));
    edges(put, 'jacketRib', front, open, 0.785, 1.185, 0.0055);
    buttons(put, front, open(0.8) + 0.013, [0.81, 0.89, 0.97, 1.05, 1.12], 'jacketStripe', 0.007);
    line(put, 'jacketStripe', front, [[0.105, 0.905], [0.118, 0.865], [0.131, 0.82]], 0.0042); line(put, 'jacketStripe', front, [[-0.105, 0.905], [-0.118, 0.865], [-0.131, 0.82]], 0.0042);
    standing(put, 'jacketRib', 0.7, 0.012, 2.2);
    standing(put, 'jacketStripe', 0.74, 0.0135, 0.55);
    // An H on the chest.
    const patch = (x0: number, x1: number, y0: number, y1: number) => put('jacketStripe', sheet((u, v) => { const [x, y] = [lerp(x0, x1, u), up(lerp(y0, y1, v))]; return at(x, y, front(x, y) - 0.0035); }, 3, 5, true));
    patch(-0.128, -0.114, 1.03, 1.09); patch(-0.092, -0.078, 1.03, 1.09); patch(-0.116, -0.09, 1.053, 1.067);
  },
  'Denim jacket': put => {
    const open: Opening = y => lerp(0.03, 0.055, smoothstep(y, 0.85, 1.2)), front = frontOf(OUTER);
    put('jacket', cloth(OUTER, open, 0, HOLE));
    put('jacketRib', cloth(grown(HEM, 0.001), open, 0.1, 1, undefined, 8));
    edges(put, 'jacketRib', front, open, 0.738, 1.18, 0.0055);
    for (const s of [-1, 1]) {
      line(put, 'stitch', front, heights(0.79, 1.15).map(y => [s * (open(y) + 0.016), y] as const), 0.0015);
      line(put, 'stitch', front, [[s * 0.085, 0.79], [s * 0.09, 0.9], [s * 0.1, 1.005]], 0.0015);
      const flap = (u: number, v: number) => { const x = s * (0.066 + 0.07 * u), y = up(1.056 - 0.016 * (1 - Math.abs(u * 2 - 1)) * (1 - v) + (v - 1) * 0.026); return at(x, y, front(x, y) - 0.005); };
      put('jacketRib', sheet(flap, 10, 3, s > 0));
      put('stitch', tube(Array.from({ length: 9 }, (_, i) => flap(i / 8, 0).add(at(0, 0.004, -0.001))), [0.0014, 0.0014], { steps: 20 }));
      buttons(put, (x, y) => front(x, y) - 0.005, s * 0.101, [1.026], 'metal');
    }
    buttons(put, front, 0.038, [0.755, 0.83, 0.91, 0.99, 1.07], 'metal');
    collar(put, 'jacket', front, 0.107, [0.083, 1.128], 0.6);
  },
  Blazer: put => {
    const rings = straight(0.685), open = vee(0.9, 0.056), front = frontOf(rings);
    const all: Opening = y => (y < 0.8 ? 0.02 * ((0.8 - y) / 0.115) ** 1.5 : open(y));
    put('jacket', cloth(rings, all, 0, HOLE));
    line(put, 'jacketRib', front, [[0.004, 0.8], [0.004, 0.85], [0.004, 0.9]], 0.0024);
    for (const s of [-1, 1]) {
      // The lapel, wider toward its notch.
      const wide = (v: number) => (v < 0.7 ? 0.012 + 0.052 * (v / 0.7) : lerp(0.043, 0.036, (v - 0.7) / 0.3));
      put('jacketRib', sheet((u, v) => { const y = lerp(0.905, 1.178, v), x = s * (open(y) + wide(v) * u); return at(x, up(y), front(x, up(y)) - 0.0045 - 0.003 * Math.sin(u * P)); }, 6, 40, s > 0));
      line(put, 'jacketRib', front, [[s * 0.075, 0.835], [s * 0.105, 0.833], [s * 0.135, 0.828]], 0.0048);
    }
    line(put, 'white', front, [[-0.128, 1.047], [-0.112, 1.052], [-0.096, 1.049]], 0.0048);
    buttons(put, front, -0.006, [0.83, 0.888], 'darkLens', 0.0078);
    standing(put, 'jacketRib', 0.75, 0.0115, 2.1);
  },
  Puffer: put => {
    const open: Opening = y => lerp(0.028, 0.058, smoothstep(y, 0.9, 1.2)), quilt = (y: number) => 0.015 * Math.abs(Math.sin((y - 0.745) / 0.066 * P)) ** 0.6 * smoothstep(1.21 - y, 0, 0.03), front = frontOf(OUTER);
    put('jacket', cloth(OUTER, open, 0.03, HOLE, quilt, 84));
    put('jacketRib', cloth(HEM, open, 0.1, 1, undefined, 8));
    edges(put, 'jacketRib', (x, y) => front(x, y) - 0.006, open, 0.738, 1.19, 0.0072);
    standing(put, 'jacket', 0.66, 0.0185, 1.7, 0.006);
  },
  Cardigan: put => {
    const rings = straight(0.705), open = vee(0.93, 0.058), front = frontOf(rings);
    put('jacket', cloth(rings, open, 0, HOLE));
    put('jacketRib', cloth(grown(rings, 0.0022), () => 0, 0, 0.1, undefined, 4));
    line(put, 'jacketRib', front, [[0, 0.71], [0, 0.78], [0, 0.86], [0, 0.93]], 0.0115, -0.006);
    edges(put, 'jacketRib', front, open, 0.925, 1.195, 0.0105, 0.6);
    buttons(put, (x, y) => front(x, y) - 0.0045, 0, [0.735, 0.79, 0.845, 0.9], 'white', 0.0072);
    for (const s of [-1, 1]) put('jacketRib', sheet((u, v) => { const [x, y] = [s * (0.062 + 0.07 * u), up(0.832 + 0.014 * v)]; return at(x, y, front(x, y) - 0.004); }, 6, 2, s > 0));
    standing(put, 'jacketRib', 0.6, 0.0105, 1.3, -0.002);
  },
};
function outerUpper(put: Put, kind: string, sleeves: string, s: number) {
  const main: Paint = kind === 'Varsity' ? 'jacketStripe' : 'jacket', puffy = kind === 'Puffer';
  const short = sleeves === 'Short', low = -0.14;
  const rings = short ? shortSleeve(s, 0, low, 0.067) : longUpper(s, 0);
  if (puffy) put(main, sheet((u, v) => { const y = lerp(short ? low + 0.004 : -UPPER - 0.03, 0.055, v), p = onLoft(rings.slice(short ? 2 : 1), u * P * 2, y), k = 1 + 0.2 * Math.abs(Math.sin((y - 0.03) / 0.058 * P)) ** 0.6 * smoothstep(0.055 - y, 0, 0.03); return at(p.x * k, y, p.z * k); }, 24, 44, true), arm(rings));
  else put(main, arm(rings));
  if (kind === 'Track jacket') put('jacketStripe', ...stripes(arm(rings), s, short ? low + 0.006 : -UPPER - 0.012, 0.034));
  if (short) {
    put('jacketRib', armBand(rings.slice(2), low + 0.004, low + (['Blazer', 'Denim jacket'].includes(kind) ? 0.009 : 0.024), 0.0022));
    if (kind === 'Denim jacket') put('stitch', armBand(rings.slice(2), low + 0.018, low + 0.0205, 0.001));
  } else if (kind === 'Denim jacket') put('stitch', tube(Array.from({ length: 25 }, (_, i) => { const p = onLoft(rings.slice(3), i / 24 * P * 2, -0.012 + 0.03 * 0); return p.multiply(at(1.012, 1, 1.012)); }), [0.0014, 0.0014], { steps: 40 }));
}
function outerFore(put: Put, kind: string, s: number) {
  const rings = longFore(0), main: Paint = kind === 'Varsity' ? 'jacketStripe' : 'jacket';
  put(main, arm(rings));
  if (kind === 'Puffer') put(main, sheet((u, v) => { const y = lerp(-FORE + 0.04, 0.03, v), p = onLoft(rings.slice(1), u * P * 2, y), k = 1 + 0.2 * Math.abs(Math.sin((y + 0.17) / 0.058 * P)) ** 0.6; return at(p.x * k, y, p.z * k); }, 24, 40, true));
  if (kind === 'Track jacket') put('jacketStripe', ...stripes(arm(rings), s, -FORE + 0.045, 0.014));
  put(kind === 'Blazer' ? 'jacket' : 'jacketRib', arm(cuff(0)));
  if (kind === 'Varsity') put('jacketStripe', armBand(cuff(0).slice(1), -FORE + 0.004, -FORE + 0.01), armBand(cuff(0).slice(1), -FORE + 0.018, -FORE + 0.024));
  if (kind === 'Blazer') for (const z of [-0.008, 0.006, 0.02]) put('darkLens', ball(s * 0.0428, -FORE + 0.02, z, 0.0025, 0.005, 0.005, 8, 6));
}

const some = (make: (put: Put) => void): Piece => piece(make);
export const innerTorso = (inner: string, under: boolean) => some(put => TORSOS[inner](put, under));
export const outerTorso = (outer: string) => (outer === 'None' ? undefined : some(COATS[outer]));
// The arms of both layers together: what a long outer sleeve covers is not made.
export const upperArm = (inner: string, innerSleeves: string, outer: string, outerSleeves: string, s: number) => some(put => {
  if (outer === 'None' || outerSleeves === 'Short') innerUpper(put, inner, innerSleeves, s);
  if (outer !== 'None') outerUpper(put, outer, outerSleeves, s);
});
export const forearm = (inner: string, innerSleeves: string, outer: string, outerSleeves: string, s: number) => some(put => {
  if (outer !== 'None' && outerSleeves === 'Long') outerFore(put, outer, s);
  else innerFore(put, inner, innerSleeves);
});
// How thick the lower arm is there, next to a jacket's sleeve: for what is worn round the wrist.
export const wristSize = (inner: string, innerSleeves: string, outer: string, outerSleeves: string) => (outer !== 'None' && outerSleeves === 'Long' ? 1 : innerSleeves === 'Short' || SLEEVELESS.includes(inner) ? 0.8 : 0.93);
