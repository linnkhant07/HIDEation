import * as THREE from 'three';
import { at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { piece } from './pieces';
import type { Paint, Piece, Put } from './pieces';

// What is worn on the legs: the part round the hips, and for each leg one down to the knee and one below it. Heights are
// from the joint each hangs from: the hips (0.79 m), the top of the leg (0.77) and the knee (0.43). `s` is -1 or 1.
type Bottom = { hips: (put: Put) => void; thigh: (put: Put, s: number) => void; shin: (put: Put, s: number) => void; skirt?: () => Piece };
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const KNEE = 0.34;
const leg = (rings: readonly Ring[]) => loft(rings, 24, 2);

// Two stripes down the outside of a leg.
export function stripes(limb: THREE.BufferGeometry, s: number, low: number, high: number) {
  const { side } = surfaceOf(limb);
  return [-0.0145, 0.0145].map(middle => sheet((u, v) => {
    const [y, z] = [low + (high - low) * v, middle + (u - 0.5) * 0.017];
    return at(side(s, y, z) + s * 0.003, y, z);
  }, 2, 9, s > 0));
}
const seat = (paint: Paint, more = 0) => (put: Put) => put(paint, loft([
  { y: -0.088, x: 0.03, f: 0.05, b: 0.06 }, { y: -0.075, x: 0.1 + more, f: 0.075 + more, b: 0.085 + more, p: 2.4 },
  { y: -0.045, x: 0.155, f: 0.107, b: 0.112, p: 2.4 }, { y: 0, x: 0.14, f: 0.103, b: 0.107, p: 2.3 }, { y: 0.04, x: 0.1, f: 0.075 },
], 24, 2));

// The leg itself, `more` thicker for something tight over it.
const bareThigh = (paint: Paint, more = 0) => (put: Put) => put(paint, leg([
  { y: -0.39, x: 0.018, f: 0.018 }, { y: -0.375, x: 0.04 + more, f: 0.04 + more }, { y: -KNEE, x: 0.0525 + more, f: 0.055 + more }, { y: -0.18, x: 0.063 + more, f: 0.067 + more, b: 0.066 + more },
  { y: -0.085, x: 0.073 + more, f: 0.08 + more, b: 0.084 + more }, { y: -0.035, x: 0.063, f: 0.07, b: 0.076 }, { y: 0.03, x: 0.03, f: 0.035 },
]));
const bareShin = (paint: Paint, more = 0, low = -0.345) => (put: Put) => put(paint, leg([
  { y: low, x: 0.02, f: 0.02 }, { y: low + 0.004, x: 0.035 + more, f: 0.036 + more }, { y: -0.27, x: 0.0375 + more, f: 0.039 + more, b: 0.041 + more }, { y: -0.13, x: 0.051 + more, f: 0.0475 + more, b: 0.0605 + more },
  { y: -0.03, x: 0.05 + more, f: 0.0505 + more, b: 0.053 + more }, { y: 0.005, x: 0.0525 + more, f: 0.055 + more }, { y: 0.04, x: 0.038, f: 0.04 }, { y: 0.055, x: 0.012, f: 0.012 },
]));
const bare = (put: Put) => bareShin('skin')(put);
const FOOT: Ring[] = [{ y: -0.345, x: 0.03, f: 0.03 }, { y: -0.335, x: 0.041, f: 0.0425 }];
const SOCKS: Record<string, Ring[]> = {
  Ankle: [...FOOT, { y: -0.284, x: 0.0415, f: 0.043, b: 0.045 }, { y: -0.272, x: 0.0425, f: 0.044, b: 0.046 }, { y: -0.268, x: 0.036, f: 0.037, b: 0.039 }],
  Crew: [...FOOT, { y: -0.26, x: 0.0415, f: 0.043, b: 0.0455 }, { y: -0.222, x: 0.0445, f: 0.0455, b: 0.05 }, { y: -0.216, x: 0.038, f: 0.04, b: 0.044 }],
  'Knee-high': [...FOOT, { y: -0.26, x: 0.0425, f: 0.0435, b: 0.0465 }, { y: -0.13, x: 0.0555, f: 0.052, b: 0.065 }, { y: -0.088, x: 0.0555, f: 0.054, b: 0.063 }, { y: -0.084, x: 0.0575, f: 0.056, b: 0.0645 }, { y: -0.056, x: 0.0575, f: 0.0575, b: 0.061 }, { y: -0.052, x: 0.048, f: 0.048, b: 0.05 }],
};
// The socks up the shin, seen only with nothing long over them.
export const BARE_LEGS: readonly string[] = ['Shorts', 'Sport shorts', 'Underwear'];
// Where a sock's stripes start, how wide they are and how far apart.
const STRIPES: Record<string, [number, number, number]> = { Ankle: [-0.2765, 0.0055, 0.0045], Crew: [-0.23, 0.01, 0.008], 'Knee-high': [-0.098, 0.015, 0.012] };
export const sockPiece = (kind: string, count: number) => piece(put => {
  put('sock', leg(SOCKS[kind]));
  const [top, wide, gap] = STRIPES[kind];
  for (let i = 0; i < count; i++) put('sockStripe', sheet((u, v) => {
    const on = onLoft(SOCKS[kind], u * Math.PI * 2, top - i * (wide + gap) - wide * (1 - v)), out = 1 + 0.0016 / Math.hypot(on.x, on.z);
    return at(on.x * out, on.y, on.z * out);
  }, 40, 3, true));
});
const hem = (y: number, x: number, f: number, b: number, thick: number, cx = 0) => tube(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2; return at(cx + Math.sin(a) * x, y, -Math.cos(a) * (Math.cos(a) > 0 ? f : b)); }), [thick, thick], { around: 8, steps: 64 });

const sweatThigh = (put: Put, s: number, striped = true) => {
  const cloth = leg([
    { y: -KNEE - 0.06, x: 0.02, f: 0.02 }, { y: -KNEE - 0.046, x: 0.05, f: 0.05 }, { y: -KNEE, x: 0.0745, f: 0.077 },
    { y: -KNEE / 2, x: 0.0795, f: 0.084, b: 0.082 }, { y: -0.095, x: 0.083, f: 0.093, b: 0.097 },
    { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
  ]);
  put('trousers', cloth);
  if (striped) put('trousersStripe', ...stripes(cloth, s, -KNEE - 0.014, -0.035));
  return cloth;
};
// A pocket's edge down the front of the hip.
const pocket = (put: Put, cloth: THREE.BufferGeometry, s: number, paint: Paint) => {
  const { front } = surfaceOf(cloth);
  put(paint, tube([[0.022, -0.066], [0.036, -0.088], [0.058, -0.1]].map(([x, y]) => at(s * x, y, front(s * x, y) - 0.001)), [0.0022, 0.0026, 0.0022], { steps: 8 }));
};
// A trouser leg of shorts, open below.
const shortLeg = (put: Put, s: number, low: number, wide: number) => {
  const cloth = leg([
    { y: low + 0.012, x: wide - 0.03, f: wide - 0.024 }, { y: low, x: wide - 0.006, f: wide }, { y: low + 0.004, x: wide, f: wide + 0.006, b: wide + 0.007, cx: s * 0.004 }, { y: -0.14, x: wide - 0.004, f: wide + 0.003, b: wide + 0.007, cx: s * 0.002 },
    { y: -0.085, x: 0.084, f: 0.094, b: 0.098 }, { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
  ]);
  put('trousers', cloth);
  bareThigh('skin')(put);
  return cloth;
};

const PLEATS = 26, SKIRT = { low: -0.325, high: 0.005 };
const onSkirt = (a: number, v: number, out = 0) => {
  const fold = Math.abs(((a / (Math.PI * 2) * PLEATS) % 1 + 1) % 1 * 2 - 1) * 0.017 * smoothstep(v, 0.25, 0.8) + out;
  // Straight down to the hem of the top worn over it, then wider.
  const wide = clamp((v - 0.24) / 0.76, 0, 1) ** 0.85;
  return at(Math.sin(a) * (lerp(0.164, 0.214, wide) + fold), lerp(SKIRT.high, SKIRT.low, v), -Math.cos(a) * (lerp(0.115, 0.18, wide) + fold));
};
// The front and the back swing out with the legs: two shapes to blend toward (see swing).
export const SWING = { front: 1.15, back: 0.85 };
const skirt = () => {
  const made = piece(put => {
    put('trousers', sheet((u, v) => onSkirt(u * Math.PI * 2, 1 - v), PLEATS * 4, 12, true));
    put('trousersStripe', sheet((u, v) => onSkirt(u * Math.PI * 2, 0.9 - 0.07 * v, 0.0022), PLEATS * 4, 2, true));
  });
  const place = made.geometry.attributes.position;
  const toward = (most: number, sign: number) => {
    const moved = new Float32Array(place.count * 3);
    for (let i = 0; i < place.count; i++) {
      const [y, z] = [place.getY(i) + 0.02, place.getZ(i)];
      const angle = sign * most * smoothstep(-sign * z, -0.05, 0.12) * clamp(-y / 0.08, 0, 1);
      moved[i * 3 + 1] = y * Math.cos(angle) - z * Math.sin(angle) - y;
      moved[i * 3 + 2] = z * Math.cos(angle) + y * Math.sin(angle) - z;
    }
    return new THREE.BufferAttribute(moved, 3);
  };
  made.geometry.morphAttributes.position = [toward(SWING.front, 1), toward(SWING.back, -1)];
  made.geometry.morphTargetsRelative = true;
  return made;
};

const BOTTOMS: Record<string, Bottom> = {
  Sweatpants: {
    hips: seat('trousers'),
    thigh: (put, s) => { sweatThigh(put, s); },
    shin: (put, s) => {
      const cloth = leg([
        { y: -0.3, x: 0.05, f: 0.053 }, { y: -0.288, x: 0.062, f: 0.066 }, { y: -0.255, x: 0.0705, f: 0.075, b: 0.077 },
        { y: -0.165, x: 0.072, f: 0.075, b: 0.08 }, { y: 0, x: 0.0745, f: 0.077 }, { y: 0.046, x: 0.048, f: 0.05 }, { y: 0.06, x: 0.015, f: 0.015 },
      ]);
      put('trousers', cloth);
      put('trousersStripe', ...stripes(cloth, s, -0.28, 0.014));
      put('trousersRib', leg([{ y: -0.33, x: 0.05, f: 0.054 }, { y: -0.326, x: 0.0555, f: 0.06 }, { y: -0.305, x: 0.057, f: 0.061 }, { y: -0.284, x: 0.057, f: 0.061 }]));
    },
  },
  Jeans: {
    hips: seat('trousers'),
    thigh: (put, s) => {
      const cloth = leg([
        { y: -KNEE - 0.056, x: 0.02, f: 0.02 }, { y: -KNEE - 0.042, x: 0.046, f: 0.047 }, { y: -KNEE, x: 0.0685, f: 0.0715 }, { y: -0.17, x: 0.0755, f: 0.08, b: 0.079 },
        { y: -0.095, x: 0.0815, f: 0.0905, b: 0.095 }, { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
      ]);
      const { side, back } = surfaceOf(cloth);
      put('trousers', cloth);
      pocket(put, cloth, s, 'stitch');
      put('stitch', tube([-0.07, -0.15, -0.24, -KNEE].map(y => at(side(s, y, 0) + s * 0.0005, y, 0)), [0.0019, 0.0019], { steps: 14 }));
      // A patch pocket behind.
      const on = (x: number, y: number) => at(x, y, back(x, y) + 0.003);
      put('trousersRib', sheet((u, v) => on(s * 0.004 + (u - 0.5) * 0.064, -0.148 + v * 0.058), 6, 4, true));
      put('stitch', tube([[-0.028, -0.094], [-0.028, -0.138], [0, -0.146], [0.028, -0.138], [0.028, -0.094]].map(([x, y]) => on(s * 0.004 + x, y).add(at(0, 0, 0.001))), [0.0016, 0.0016], { steps: 24 }));
    },
    shin: (put, s) => {
      const cloth = leg([
        { y: -0.318, x: 0.05, f: 0.052 }, { y: -0.316, x: 0.0635, f: 0.068, b: 0.069 }, { y: -0.2, x: 0.066, f: 0.069, b: 0.073 }, { y: 0, x: 0.0685, f: 0.0715 }, { y: 0.042, x: 0.045, f: 0.046 }, { y: 0.056, x: 0.015, f: 0.015 },
      ]);
      put('trousers', cloth);
      // Turned up at the bottom, where the paler inside shows.
      put('trousersLight', leg([{ y: -0.328, x: 0.052, f: 0.056 }, { y: -0.326, x: 0.0665, f: 0.071, b: 0.072 }, { y: -0.284, x: 0.0685, f: 0.0725, b: 0.0745 }, { y: -0.28, x: 0.062, f: 0.066, b: 0.068 }]));
      const { side } = surfaceOf(cloth);
      put('stitch', tube([0.0, -0.1, -0.2, -0.28].map(y => at(side(s, y, 0) + s * 0.0005, y, 0)), [0.0019, 0.0019], { steps: 12 }));
    },
  },
  Cargos: {
    hips: seat('trousers'),
    thigh: (put, s) => {
      const cloth = leg([
        { y: -KNEE - 0.06, x: 0.02, f: 0.02 }, { y: -KNEE - 0.046, x: 0.052, f: 0.053 }, { y: -KNEE, x: 0.079, f: 0.082 }, { y: -0.17, x: 0.0825, f: 0.088, b: 0.087 },
        { y: -0.095, x: 0.084, f: 0.094, b: 0.098 }, { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
      ]);
      put('trousers', cloth);
      pocket(put, cloth, s, 'trousersRib');
      const { side } = surfaceOf(cloth);
      // The big side pocket: puffed out, with a flap and a button.
      const on = (z: number, y: number, out: number) => at(side(s, y, z) + s * out, y, z);
      const puff = (u: number, v: number) => 0.0035 + 0.0135 * Math.min(1, 7 * u * (1 - u)) * Math.min(1, 5 * v * (1 - v) + 0.15);
      put('trousers', sheet((u, v) => on((u - 0.5) * 0.086, -0.292 + v * 0.1, puff(u, v)), 14, 10, s > 0));
      put('trousersRib', sheet((u, v) => on((u - 0.5) * 0.091, -0.222 + v * 0.036, 0.007 + 0.0125 * Math.min(1, 7 * u * (1 - u))), 14, 5, s > 0));
      put('trousersRib', tube([[-0.043, -0.196], [-0.043, -0.288], [0.043, -0.288], [0.043, -0.196]].flatMap(([z, y], i, all) => (i ? [0.5, 1].map(k => { const [a, b] = all[i - 1]; return on(lerp(a, z, k), lerp(b, y, k), 0.004); }) : [on(z, y, 0.004)])), [0.0019, 0.0019], { steps: 40 }));
      const button = on(0, -0.213, 0.0205);
      put('zip', ball(button.x, button.y, button.z, 0.0035, 0.0055, 0.0055, 10, 8));
    },
    shin: (put, s) => {
      void s;
      put('trousers', leg([
        { y: -0.306, x: 0.05, f: 0.053 }, { y: -0.292, x: 0.066, f: 0.07 }, { y: -0.245, x: 0.078, f: 0.082, b: 0.085 }, { y: -0.13, x: 0.0775, f: 0.081, b: 0.0855 }, { y: 0, x: 0.079, f: 0.082 }, { y: 0.046, x: 0.05, f: 0.052 }, { y: 0.06, x: 0.015, f: 0.015 },
      ]));
      put('trousersRib', leg([{ y: -0.33, x: 0.05, f: 0.054 }, { y: -0.326, x: 0.057, f: 0.0615 }, { y: -0.306, x: 0.0585, f: 0.063 }, { y: -0.294, x: 0.057, f: 0.061 }]), hem(-0.06, 0.0788, 0.082, 0.083, 0.0018));
    },
  },
  'Wide pants': {
    hips: seat('trousers', 0.01),
    thigh: (put, s) => {
      const cloth = leg([
        { y: -KNEE - 0.066, x: 0.02, f: 0.02 }, { y: -KNEE - 0.05, x: 0.058, f: 0.06 }, { y: -KNEE, x: 0.0845, f: 0.0905, cx: s * 0.004 }, { y: -0.17, x: 0.084, f: 0.092, b: 0.0925, cx: s * 0.002 },
        { y: -0.095, x: 0.0845, f: 0.0955, b: 0.099 }, { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
      ]);
      put('trousers', cloth);
      pocket(put, cloth, s, 'trousersRib');
      const { front } = surfaceOf(cloth);
      put('trousersRib', tube([-0.12, -0.2, -0.28, -KNEE].map(y => at(s * 0.003, y, front(s * 0.003, y) - 0.0002)), [0.0014, 0.0014], { steps: 12 }));
    },
    shin: (put, s) => {
      const cloth = leg([
        { y: -0.362, x: 0.07, f: 0.08, cx: s * 0.012 }, { y: -0.374, x: 0.09, f: 0.1, b: 0.102, cx: s * 0.012 }, { y: -0.37, x: 0.0945, f: 0.106, b: 0.107, cx: s * 0.012 }, { y: -0.2, x: 0.0885, f: 0.097, b: 0.098, cx: s * 0.008 },
        { y: 0, x: 0.0845, f: 0.0905, cx: s * 0.004 }, { y: 0.05, x: 0.055, f: 0.058 }, { y: 0.066, x: 0.015, f: 0.015 },
      ]);
      put('trousers', cloth);
      const { front } = surfaceOf(cloth);
      put('trousersRib', tube([0, -0.12, -0.24, -0.362].map(y => at(s * 0.006, y, front(s * 0.006, y) - 0.0002)), [0.0014, 0.0014], { steps: 12 }));
    },
  },
  Shorts: {
    hips: seat('trousers', 0.01),
    thigh: (put, s) => { const cloth = shortLeg(put, s, -0.232, 0.087); pocket(put, cloth, s, 'trousersRib'); put('trousersRib', hem(-0.21, 0.0868, 0.0925, 0.0938, 0.0017, s * 0.004)); },
    shin: bare,
  },
  'Sport shorts': {
    hips: seat('trousers', 0.01),
    thigh: (put, s) => { const cloth = shortLeg(put, s, -0.288, 0.094); put('trousersStripe', ...stripes(cloth, s, -0.27, -0.035), hem(-0.281, 0.0935, 0.0995, 0.1005, 0.0042, s * 0.004)); },
    shin: bare,
  },
  Leggings: {
    hips: seat('trousers'), thigh: bareThigh('trousers', 0.0045),
    shin: put => { bareShin('trousers', 0.004, -0.315)(put); put('trousersRib', leg([{ y: -0.322, x: 0.03, f: 0.032 }, { y: -0.319, x: 0.0415, f: 0.043, b: 0.0445 }, { y: -0.3, x: 0.043, f: 0.0445, b: 0.0465 }, { y: -0.296, x: 0.038, f: 0.04 }])); },
  },
  Skirt: { hips: seat('legging'), thigh: bareThigh('legging', 0.003), shin: put => { bareShin('legging', 0.003)(put); }, skirt },
};
// Plain full-cut briefs. The part on each leg ends on a slant, higher at the outside, with a trim round it.
const BRIEF: readonly (readonly [number, number, number, number])[] = [[-0.18, 0.063, 0.067, 0.066], [-0.085, 0.073, 0.08, 0.084], [-0.035, 0.066, 0.073, 0.079], [0.02, 0.045, 0.05, 0.05]];
const onBrief = (s: number, a: number, v: number, out: number) => {
  const y = lerp(-0.094 + 0.034 * Math.sin(a) * s, 0.015, v);
  const i = clamp(BRIEF.findIndex(([high]) => high > y), 1, BRIEF.length - 1), [low, high] = [BRIEF[i - 1], BRIEF[i]], k = (y - low[0]) / (high[0] - low[0]);
  const [x, f, b] = [1, 2, 3].map(n => lerp(low[n], high[n], k) + out);
  return at(Math.sin(a) * x, y, -Math.cos(a) * (Math.cos(a) > 0 ? f : b));
};
BOTTOMS.Underwear = {
  hips: seat('trousers', 0.004),
  thigh: (put, s) => {
    bareThigh('skin')(put);
    put('trousers', sheet((u, v) => onBrief(s, u * Math.PI * 2, v, 0.006), 40, 10, true));
    put('trousersStripe', tube(Array.from({ length: 41 }, (_, i) => onBrief(s, i / 40 * Math.PI * 2, 0, 0.0045)), [0.0048, 0.0048], { around: 8, steps: 80 }));
  },
  shin: bare,
};
export const hipsPiece = (kind: string) => piece(BOTTOMS[kind].hips);
export const thighPiece = (kind: string, s: number) => piece(put => BOTTOMS[kind].thigh(put, s));
// `tucked` into a boot, a turned-up end is not made.
export const shinPiece = (kind: string, s: number, tucked: boolean) => piece(put => BOTTOMS[kind].shin(tucked ? (paint, ...shapes) => { if (paint !== 'trousersLight') put(paint, ...shapes); } : put, s));
export const skirtPiece = (kind: string) => BOTTOMS[kind].skirt?.();
// Moves a skirt with the legs, given how far forward each thigh is swung.
export function swing(mesh: THREE.Mesh | undefined, thighs: readonly number[]) {
  if (!mesh?.morphTargetInfluences) return;
  mesh.morphTargetInfluences[0] = clamp(Math.max(...thighs) / SWING.front, 0, 1.4);
  mesh.morphTargetInfluences[1] = clamp(-Math.min(...thighs) / SWING.back, 0, 1.4);
}
