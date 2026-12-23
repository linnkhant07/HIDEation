import * as THREE from 'three';
import { at, ball, loft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { piece } from './pieces';
import type { Piece, Put } from './pieces';

// Everything worn on the feet. A shoe is made in two pieces: what moves with the foot, and for tall ones the part up the
// shin. Written in heights above the floor. None reaches past the default sneaker's heel or toe, so walking is the same.
type Shoe = { foot: (put: Put, s: number, bare: boolean) => void; shaft?: (put: Put, s: number) => void };
const { lerp } = THREE.MathUtils;
const raised = (rings: readonly Ring[], around = 28, between = 3) => loft(rings, around, between);
const Z = -0.012;

// The flat bottom, `high` thick and `wide` times the usual width.
const sole = (put: Put, high: number, wide = 1, long = 1) => put('sole', raised([
  { y: 0, x: 0.052 * wide, f: 0.145 * long, b: 0.078, p: 2.5, cz: Z }, { y: 0.005, x: 0.059 * wide, f: 0.153 * long, b: 0.085, p: 2.5, cz: Z },
  { y: high - 0.008, x: 0.0605 * wide, f: 0.155 * long, b: 0.086, p: 2.5, cz: Z }, { y: high, x: 0.057 * wide, f: 0.15 * long, b: 0.081, p: 2.5, cz: Z },
  { y: high + 0.002, x: 0.04 * wide, f: 0.12 * long, b: 0.06, p: 2.5, cz: Z },
], 28, 1));
// A bottom with a heel and an arch.
const heeled = (put: Put, paint: 'sole' | 'shoeDark', high: number, wide = 1) => {
  put(paint, raised([{ y: 0, x: 0.05 * wide, f: 0.03, b: 0.078, p: 2.6, cz: Z + 0.012 }, { y: high, x: 0.054 * wide, f: 0.034, b: 0.086, p: 2.6, cz: Z + 0.012 }, { y: high + 0.002, x: 0.03, f: 0.02, b: 0.06, cz: Z + 0.012 }], 24, 1));
  put(paint, raised([{ y: 0, x: 0.053 * wide, f: 0.066, b: 0.05, p: 2.4, cz: -0.095 }, { y: 0.005, x: 0.0575 * wide, f: 0.0705, b: 0.054, p: 2.4, cz: -0.095 }, { y: high * 0.8, x: 0.0585 * wide, f: 0.0715, b: 0.056, p: 2.4, cz: -0.095 }], 24, 1));
  put(paint, raised([{ y: high * 0.42, x: 0.052 * wide, f: 0.148, b: 0.08, p: 2.45, cz: Z }, { y: high * 0.5, x: 0.0595 * wide, f: 0.155, b: 0.086, p: 2.45, cz: Z }, { y: high, x: 0.0595 * wide, f: 0.155, b: 0.086, p: 2.45, cz: Z }, { y: high + 0.004, x: 0.057 * wide, f: 0.151, b: 0.082, p: 2.45, cz: Z }, { y: high + 0.005, x: 0.03, f: 0.1, b: 0.05, cz: Z }], 28, 1));
};
const sock = (put: Put, bare = false) => put('sock', raised([
  { y: 0.02, x: 0.045, f: bare ? 0.108 : 0.128, b: 0.068, p: 2.3, cz: Z }, { y: 0.045, x: 0.0485, f: bare ? 0.112 : 0.132, b: 0.071, p: 2.25, cz: Z }, { y: 0.068, x: 0.0475, f: bare ? 0.096 : 0.108, b: 0.066, cz: Z },
  ...(bare ? [{ y: 0.09, x: 0.041, f: 0.06, b: 0.052, cz: -0.006 }, { y: 0.115, x: 0.037, f: 0.041, b: 0.042 }, { y: 0.14, x: 0.034, f: 0.035, b: 0.036 }]
    : [{ y: 0.09, x: 0.045, f: 0.066, b: 0.057, cz: -0.006 }, { y: 0.115, x: 0.044, f: 0.05, b: 0.05 }, { y: 0.14, x: 0.042, f: 0.046, b: 0.048 }]),
]));
// Five toes, the big one on the inside.
const toes = (put: Put, s: number) => put('sock', ...[[-0.03, -0.128, 0.0145], [-0.0095, -0.133, 0.0105], [0.0075, -0.129, 0.0098], [0.0225, -0.121, 0.0092], [0.0355, -0.11, 0.0086]].map(([x, z, r]) => ball(s * x, 0.029 + r, z, r, r * 0.95, r * 1.7, 14, 10)));
const laces = (put: Put, shoe: THREE.BufferGeometry, rows: readonly number[], half = 0.024) => {
  const { top } = surfaceOf(shoe);
  for (const z of rows) put('lace', tube([-half, 0, half].map(x => at(x, top(x, z) + 0.002, z)), [0.0042, 0.0046, 0.0042], { steps: 4 }));
};
const ring = (y: number, x: number, f: number, b: number, thick: number, cz = 0) => tube(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2; return at(Math.sin(a) * x, y, cz - Math.cos(a) * (Math.cos(a) > 0 ? f : b)); }), [thick, thick], { around: 8, steps: 64 });
const disc = (radius: number, thick: number) => { const made = new THREE.CylinderGeometry(radius, radius, thick, 24); made.deleteAttribute('uv'); return made; };
const SNEAKER: readonly Ring[] = [
  { y: 0.03, x: 0.053, f: 0.142, b: 0.076, p: 2.4, cz: Z }, { y: 0.05, x: 0.0555, f: 0.142, b: 0.078, p: 2.35, cz: Z },
  { y: 0.072, x: 0.053, f: 0.118, b: 0.07, p: 2.2, cz: Z }, { y: 0.092, x: 0.048, f: 0.078, b: 0.06, cz: -0.008 },
  { y: 0.115, x: 0.043, f: 0.05, b: 0.05 }, { y: 0.128, x: 0.036, f: 0.04, b: 0.042, cz: 0.002 },
];
const toeCap = (put: Put, high: number) => put('sole', raised([
  { y: 0.03, x: 0.0555, f: 0.058, b: 0.012, p: 2.5, cz: -0.101 }, { y: 0.05, x: 0.0565, f: 0.0585, b: 0.012, p: 2.5, cz: -0.101 },
  { y: high - 0.012, x: 0.048, f: 0.049, b: 0.012, p: 2.5, cz: -0.101 }, { y: high - 0.002, x: 0.03, f: 0.032, b: 0.011, p: 2.5, cz: -0.101 }, { y: high, x: 0.01, f: 0.012, b: 0.008, cz: -0.101 },
], 24, 2));
// Laces up the front of a shaft.
const shinLaces = (put: Put, shaft: THREE.BufferGeometry, rows: readonly number[], half: number) => {
  const { front } = surfaceOf(shaft);
  for (const y of rows) put('lace', tube([-half, 0, half].map(x => at(x, y, front(x, y) - 0.002)), [0.0042, 0.0046, 0.0042], { steps: 5 }));
};

const SHOES: Record<string, Shoe> = {
  Sneakers: { foot: put => {
    const shoe = raised(SNEAKER);
    sole(put, 0.036);
    put('shoe', shoe);
    toeCap(put, 0.079);
    laces(put, shoe, [-0.082, -0.068, -0.054]);
  } },
  'High-tops': {
    foot: put => {
      const shoe = raised(SNEAKER);
      sole(put, 0.034);
      put('shoe', shoe);
      toeCap(put, 0.077);
      laces(put, shoe, [-0.085, -0.071, -0.057]);
    },
    shaft: (put, s) => {
      const shaft = raised([{ y: 0.062, x: 0.05, f: 0.066, b: 0.064 }, { y: 0.09, x: 0.0595, f: 0.069, b: 0.067 }, { y: 0.125, x: 0.0665, f: 0.07, b: 0.07 }, { y: 0.158, x: 0.0715, f: 0.0755, b: 0.0775 }, { y: 0.163, x: 0.068, f: 0.0715, b: 0.074 }]);
      put('shoe', shaft);
      put('shoeDark', ring(0.16, 0.0705, 0.0745, 0.0765, 0.0042));
      shinLaces(put, shaft, [0.1, 0.116, 0.132, 0.147], 0.022);
      const x = surfaceOf(shaft).side(s, 0.118, 0.004);
      put('sole', disc(0.0165, 0.005).rotateZ(Math.PI / 2 - s * 0.22).translate(x + s * 0.001, 0.118, 0.004));
      put('shoe', disc(0.0095, 0.007).rotateZ(Math.PI / 2 - s * 0.22).translate(x + s * 0.0015, 0.118, 0.004));
    },
  },
  Runners: { foot: put => {
    put('sole', raised([
      { y: 0, x: 0.046, f: 0.118, b: 0.066, p: 2.4, cz: Z }, { y: 0.007, x: 0.058, f: 0.143, b: 0.081, p: 2.4, cz: Z }, { y: 0.028, x: 0.065, f: 0.155, b: 0.09, p: 2.4, cz: Z },
      { y: 0.046, x: 0.0615, f: 0.152, b: 0.087, p: 2.4, cz: Z }, { y: 0.05, x: 0.04, f: 0.12, b: 0.06, p: 2.4, cz: Z },
    ]));
    const shoe = raised([
      { y: 0.04, x: 0.0555, f: 0.146, b: 0.08, p: 2.25, cz: Z }, { y: 0.06, x: 0.055, f: 0.14, b: 0.08, p: 2.2, cz: Z }, { y: 0.08, x: 0.0515, f: 0.11, b: 0.074, cz: Z },
      { y: 0.1, x: 0.047, f: 0.07, b: 0.064, cz: -0.006 }, { y: 0.122, x: 0.044, f: 0.05, b: 0.056 }, { y: 0.132, x: 0.036, f: 0.042, b: 0.047, cz: 0.002 },
    ]);
    put('shoe', shoe);
    const { side } = surfaceOf(shoe);
    // Two slanted bars on each side.
    for (const s of [-1, 1]) for (const z of [-0.024, -0.046]) put('sole', tube([[0.056, z + 0.016], [0.072, z], [0.087, z - 0.006]].map(([y, at_]) => at(side(s, y, at_) + s * 0.0005, y, at_)), [0.0042, 0.0046, 0.0036], { steps: 8 }));
    put('shoeDark', raised([{ y: 0.044, x: 0.04, f: 0.012, b: 0.029, p: 2.3, cz: 0.044 }, { y: 0.075, x: 0.034, f: 0.012, b: 0.024, cz: 0.044 }, { y: 0.12, x: 0.02, f: 0.01, b: 0.0145, cz: 0.044 }, { y: 0.134, x: 0.009, f: 0.006, b: 0.01, cz: 0.046 }], 20, 3));
    put('shoeDark', ball(0, 0.052, -0.128, 0.041, 0.018, 0.032, 18, 10));
    laces(put, shoe, [-0.092, -0.077, -0.062, -0.047], 0.022);
  } },
  Boots: {
    foot: put => {
      heeled(put, 'sole', 0.03, 1.05);
      const shoe = raised([
        { y: 0.03, x: 0.057, f: 0.148, b: 0.079, p: 2.4, cz: Z }, { y: 0.058, x: 0.0595, f: 0.147, b: 0.081, p: 2.3, cz: Z }, { y: 0.084, x: 0.0555, f: 0.122, b: 0.075, p: 2.2, cz: Z },
        { y: 0.105, x: 0.051, f: 0.078, b: 0.066, cz: -0.006 }, { y: 0.13, x: 0.048, f: 0.058, b: 0.057 }, { y: 0.142, x: 0.03, f: 0.036, b: 0.036 },
      ]);
      put('shoe', shoe);
      put('shoeDark', ring(0.04, 0.0585, 0.1495, 0.0805, 0.0034, Z));
      laces(put, shoe, [-0.084, -0.068], 0.026);
    },
    shaft: put => {
      const shaft = raised([{ y: 0.066, x: 0.052, f: 0.068, b: 0.066 }, { y: 0.095, x: 0.061, f: 0.072, b: 0.071 }, { y: 0.14, x: 0.074, f: 0.079, b: 0.081 }, { y: 0.19, x: 0.0795, f: 0.084, b: 0.089 }, { y: 0.238, x: 0.081, f: 0.086, b: 0.091 }, { y: 0.246, x: 0.076, f: 0.08, b: 0.086 }]);
      put('shoe', shaft);
      put('shoeDark', ring(0.24, 0.0795, 0.0845, 0.0895, 0.0075));
      shinLaces(put, shaft, [0.108, 0.13, 0.152, 0.174, 0.196, 0.218], 0.025);
    },
  },
  'Rain boots': {
    foot: put => {
      heeled(put, 'sole', 0.024, 1.04);
      put('shoe', raised([
        { y: 0.024, x: 0.057, f: 0.148, b: 0.079, p: 2.4, cz: Z }, { y: 0.05, x: 0.061, f: 0.149, b: 0.082, p: 2.25, cz: Z }, { y: 0.082, x: 0.0575, f: 0.127, b: 0.077, p: 2.1, cz: Z },
        { y: 0.108, x: 0.054, f: 0.082, b: 0.069, cz: -0.006 }, { y: 0.135, x: 0.052, f: 0.06, b: 0.06 }, { y: 0.15, x: 0.03, f: 0.036, b: 0.036 },
      ]));
    },
    shaft: put => {
      put('shoe', raised([{ y: 0.068, x: 0.054, f: 0.07, b: 0.068 }, { y: 0.1, x: 0.064, f: 0.075, b: 0.073 }, { y: 0.15, x: 0.077, f: 0.082, b: 0.085 }, { y: 0.22, x: 0.0815, f: 0.087, b: 0.093 }, { y: 0.318, x: 0.0835, f: 0.09, b: 0.095 }, { y: 0.326, x: 0.079, f: 0.084, b: 0.09 }]));
      put('sole', raised([{ y: 0.29, x: 0.0825, f: 0.0885, b: 0.0945 }, { y: 0.292, x: 0.085, f: 0.0915, b: 0.0965 }, { y: 0.318, x: 0.0855, f: 0.092, b: 0.097 }, { y: 0.327, x: 0.081, f: 0.087, b: 0.092 }], 28, 2));
    },
  },
  Loafers: { foot: (put, _s, bare) => {
    heeled(put, 'sole', 0.022, 0.98);
    sock(put, bare);
    const shoe = raised([
      { y: 0.022, x: 0.0555, f: 0.148, b: 0.079, p: 2.35, cz: Z }, { y: 0.042, x: 0.0565, f: 0.147, b: 0.08, p: 2.3, cz: Z }, { y: 0.062, x: 0.054, f: 0.124, b: 0.077, p: 2.2, cz: Z },
      { y: 0.078, x: 0.0505, f: 0.092, b: 0.072, cz: -0.01 }, { y: 0.09, x: 0.048, f: 0.071, b: 0.0655, cz: -0.007 },
    ]);
    put('shoe', shoe);
    put('shoeDark', ring(0.09, 0.0475, 0.0705, 0.065, 0.0038, -0.007));
    // The strap across the top, and the seam round the toe.
    const { top } = surfaceOf(shoe);
    const over = (x: number, z: number, lift: number) => at(x, top(x, z) + lift, z);
    put('shoeDark', sheet((u, v) => over((u * 2 - 1) * 0.043, -0.099 + v * 0.021, 0.003), 18, 4));
    put('lace', tube([-0.014, 0, 0.014].map(x => over(x, -0.0885, 0.0045)), [0.003, 0.0036, 0.003], { steps: 6 }));
    put('shoeDark', tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * 2.7; return over(Math.sin(a) * 0.036, -0.102 - Math.cos(a) * 0.028, 0.0006); }), [0.0016, 0.0016], { around: 6, steps: 30 }));
  } },
  Slides: { foot: (put, s, bare) => {
    sole(put, 0.03, 1.02);
    sock(put, bare);
    if (bare) toes(put, s);
    const strap = (u: number, v: number, lift: number) => { const a = (u - 0.5) * Math.PI, z = -0.05 - 0.062 * v, high = lerp(0.108, 0.075, v); return at(Math.sin(a) * (lerp(0.0565, 0.0475, v) + lift), 0.024 + Math.abs(Math.cos(a)) ** 0.72 * (high - 0.024 + lift), z); };
    put('shoe', sheet((u, v) => strap(u, v, 0.004), 30, 8), sheet((u, v) => strap(u, v, -0.001), 30, 8, true));
    for (const v of [0, 1]) put('shoeDark', tube(Array.from({ length: 15 }, (_, i) => strap(i / 14, v, 0.0015)), [0.0036, 0.0036], { around: 8, steps: 30 }));
    put('sole', sheet((u, v) => strap(0.33 + 0.34 * u, 0.3 + 0.4 * v, 0.006), 12, 4));
  } },
};
const ANKLE = 0.1, KNEE = 0.43;
const down = (made: Piece, by: number) => { made.geometry.translate(0, -by, 0); return made; };
export const shoePiece = (kind: string, s: number, bare = false) => down(piece(put => SHOES[kind].foot(put, s, bare)), ANKLE);
export const shaftPiece = (kind: string, s: number) => (SHOES[kind].shaft ? down(piece(put => SHOES[kind].shaft!(put, s)), KNEE) : undefined);
