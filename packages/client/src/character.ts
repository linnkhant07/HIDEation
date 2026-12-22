import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { along, at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';

// The default character: a cartoon man in a tracksuit, on a humanoid skeleton. This file is only how a character is built
// and looks; avatar.ts poses it, and nothing in play depends on it. See docs/CHARACTER.md for adding characters.
//
// The origin is on the floor between the feet and the figure faces -z, so its right is +x. Metres.

// Joint heights and half widths. Every character shares them, so nobody is easier to see or tag.
export const SKELETON = {
  hip: 0.79, hipX: 0.083, legTop: 0.77, knee: 0.43, ankle: 0.1,
  shoulder: 1.118, shoulderX: 0.2, elbow: 0.915, wrist: 0.705, neck: 1.19, head: 1.46,
} as const;
const S = SKELETON;

// What makes one character look different from another.
export type Look = Readonly<{ suit: string; skin: string; hair: string; iris: string }>;
export const DEFAULT_LOOK: Omit<Look, 'suit'> = { skin: '#e8b08a', hair: '#4a2c1c', iris: '#5a3a22' };

const tint = (color: string, by: number) => new THREE.Color(color).multiplyScalar(by);
const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
// The lights are warm: whites are bluer and brighter than white so that they look white.
export const CLOTH_WHITE = new THREE.Color(1.02, 1.17, 1.6);

// Every colour on the body, from the few in a look.
const palette = ({ suit, skin, hair, iris }: Look) => ({
  suit: new THREE.Color(suit), rib: tint(suit, 0.76), white: CLOTH_WHITE,
  skin: new THREE.Color(skin), neck: tint(skin, 0.95), lid: tint(skin, 0.93), lip: tint(skin, 0.84),
  nose: mix(skin, '#d9805c', 0.07), ear: mix(skin, '#b5553c', 0.35), cheek: mix(skin, '#e06a4c', 0.15), mouth: new THREE.Color('#6b2a22'),
  hair: new THREE.Color(hair), streak: mix(hair, '#a8683c', 0.3), brow: tint(hair, 0.8), lash: new THREE.Color('#2a1a16'),
  eye: new THREE.Color('#fffaf0'), iris: new THREE.Color(iris), pupil: new THREE.Color('#15100e'), glint: new THREE.Color(2.5, 2.5, 2.5),
  zip: new THREE.Color('#b9b9b6'), shoe: new THREE.Color('#eeece8'), sole: new THREE.Color('#ffffff'), lace: new THREE.Color('#a9aeb6'),
});
type Paint = keyof ReturnType<typeof palette>;

// ---------- Shapes ----------

// One separate piece of the body: its shapes, each in one paint, merged into a single geometry.
type Piece = { geometry: THREE.BufferGeometry; paints: { paint: Paint; count: number }[] };
function piece(add: (put: (paint: Paint, ...shapes: THREE.BufferGeometry[]) => void) => void): Piece {
  const shapes: THREE.BufferGeometry[] = [];
  const paints: Piece['paints'] = [];
  add((paint, ...more) => {
    for (const geometry of more) {
      shapes.push(geometry);
      paints.push({ paint, count: geometry.attributes.position.count });
    }
  });
  return { geometry: mergeGeometries(shapes), paints };
}

const HEAD: readonly Ring[] = [
  { y: -0.215, x: 0.03, f: 0.035, cz: -0.055 }, { y: -0.205, x: 0.075, f: 0.07, b: 0.06, cz: -0.05, p: 2.2 },
  { y: -0.17, x: 0.115, f: 0.11, b: 0.105, cz: -0.036, p: 2.25 }, { y: -0.11, x: 0.147, f: 0.142, b: 0.15, cz: -0.02, p: 2.25 },
  { y: -0.04, x: 0.163, f: 0.163, b: 0.172, cz: -0.006, p: 2.2 }, { y: 0.03, x: 0.168, f: 0.17, b: 0.18, p: 2.15 },
  { y: 0.1, x: 0.16, f: 0.163, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.13, f: 0.132, b: 0.14, cz: 0.004 },
  { y: 0.19, x: 0.075, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
];

const head = () => piece(put => {
  put('skin', loft(HEAD, 28, 3));
  for (const s of [-1, 1]) {
    put('skin', ball(s * 0.169, -0.008, 0.012, 0.02, 0.043, 0.03));
    put('ear', ball(s * 0.181, -0.006, 0.004, 0.0095, 0.026, 0.017, 10, 6));
  }
});

const face = () => piece(put => {
  const { front } = surfaceOf(loft(HEAD, 28, 3));
  const on = (x: number, y: number, lift: number) => at(x, y, front(x, y) - lift);
  for (const s of [-1, 1]) {
    // Each eye is made round its own middle, then turned and set into the head.
    const set = new THREE.Matrix4().makeRotationY(s * -0.3).setPosition(on(s * 0.066, 0.012, -0.012));
    const lid = new THREE.SphereGeometry(1, 16, 5, 0, Math.PI * 2, 0, 1.02).scale(0.041, 0.0505, 0.0265).rotateX(-0.18);
    lid.deleteAttribute('uv');
    const lash = [-1, -0.5, 0, 0.5, 1].map(t => at(t * 0.0385, 0.0245 - t * t * 0.0135, -0.0243 + t * t * 0.0205));
    const eye: [Paint, THREE.BufferGeometry][] = [
      ['eye', ball(0, 0, 0, 0.038, 0.047, 0.023, 18, 12)],
      ['iris', ball(-s * 0.002, -0.004, -0.0138, 0.0245, 0.0305, 0.0125, 16, 8)],
      ['pupil', ball(-s * 0.002, -0.004, -0.0188, 0.014, 0.0185, 0.0085, 12, 6)],
      ['glint', ball(-s * 0.004 - 0.008, 0.009, -0.0262, 0.0055, 0.0065, 0.003, 8, 5)],
      ['lid', lid],
      ['lash', tube(lash, [0.0018, 0.0034, 0.0038, 0.0034, 0.0018], { steps: 8 })],
    ];
    for (const [paint, geometry] of eye) put(paint, geometry.applyMatrix4(set));
    put('brow', tube([[0.03, 0.073], [0.055, 0.084], [0.082, 0.085], [0.108, 0.071]].map(([x, y]) => on(s * x, y, 0.003)),
      [0.006, 0.0088, 0.008, 0.0035], { around: 8, flat: 0.75 }));
    put('cheek', sheet((u, v) => {
      const [a, b] = [u * 2 - 1, v * 2 - 1];
      const edge = Math.max(Math.abs(a), Math.abs(b)) > 0.99;
      return on(s * 0.098 + a * Math.sqrt(1 - b * b / 2) * 0.024, -0.068 + b * Math.sqrt(1 - a * a / 2) * 0.0155, edge ? 0.0004 : 0.0012);
    }, 8, 6, true));
  }
  const nose = front(0, -0.045);
  put('nose', ball(0, -0.047, nose - 0.006, 0.0215, 0.018, 0.021), ball(0, -0.028, nose + 0.004, 0.0135, 0.03, 0.0125));
  put('mouth', tube([-1, -0.6, -0.2, 0.2, 0.6, 1].map(t => on(t * 0.05 + 0.004, -0.122 + t * t * 0.0175 + t * 0.003, 0.001)),
    [0.0022, 0.0042, 0.0048, 0.0048, 0.0044, 0.0026], { steps: 14 }));
  put('lip', tube([-0.5, 0, 0.5].map(t => on(t * 0.034 + 0.004, -0.1435 + t * t * 0.01, -0.001)), [0.001, 0.0042, 0.001], { steps: 6 }));
});

// The hairline: its height at each angle round the head, from the forehead past the sideburn and ear to the nape.
const HAIRLINE = [
  [0, 0.112], [0.55, 0.112], [0.85, 0.097], [1.08, 0.05], [1.2, 0], [1.3, -0.028], [1.39, -0.026],
  [1.48, 0.036], [1.84, 0.038], [2.0, -0.02], [2.25, -0.09], [2.65, -0.116], [3.2, -0.12],
];
function hairline(angle: number) {
  const next = Math.max(1, HAIRLINE.findIndex(([a]) => a >= angle));
  const [[a, low], [b, high]] = [HAIRLINE[next - 1], HAIRLINE[next]];
  return THREE.MathUtils.lerp(low, high, THREE.MathUtils.smoothstep(angle, a, b));
}

const hair = () => {
  const made = piece(put => {
    // A cap whose columns run from the hairline to the crown, tucked into the head along its edge.
    const [around, rows] = [64, 9];
    put('hair', sheet((u, v) => {
      const angle = u * Math.PI * 2;
      const row = Math.round(v * rows);
      const rise = row < 2 ? 0 : (row - 1) / (rows - 1);
      const y = THREE.MathUtils.lerp(hairline(Math.min(angle, 2 * Math.PI - angle)), 0.1995, Math.sin(rise * Math.PI / 2));
      const skull = onLoft(HEAD, angle, y);
      const thick = row === 0 ? -0.006 : row === 1 ? 0.012 : 0.02 + 0.0016 * Math.sin(angle * 11 + y * 14);
      return skull.addScaledVector(at(skull.x, y * 0.9 + 0.01, skull.z).normalize(), thick);
    }, around, rows, true), ball(0, 0.205, 0.006, 0.03, 0.017, 0.03, 10, 6));
    const lock = (paint: Paint, points: number[][], radii: number[], flat = 0.55) => put(paint,
      tube(points.map(([x, y, z]) => at(x, y, z)), radii, { around: 8, steps: 9, flat, up: at(0, 0.75, -0.66) }));
    // The fringe, swept up and across from a parting.
    lock('hair', [[0.085, 0.165, -0.085], [0.07, 0.205, -0.13], [0.02, 0.196, -0.162], [-0.04, 0.152, -0.163]], [0.03, 0.043, 0.036, 0.004]);
    lock('streak', [[0.03, 0.185, -0.07], [0.01, 0.222, -0.117], [-0.045, 0.205, -0.152], [-0.1, 0.142, -0.143]], [0.034, 0.045, 0.038, 0.004]);
    lock('hair', [[-0.03, 0.18, -0.05], [-0.055, 0.21, -0.096], [-0.105, 0.18, -0.12], [-0.15, 0.1, -0.104]], [0.034, 0.045, 0.036, 0.004]);
    lock('streak', [[0.105, 0.15, -0.07], [0.115, 0.17, -0.11], [0.1, 0.15, -0.138], [0.066, 0.106, -0.153]], [0.026, 0.033, 0.027, 0.004]);
    lock('hair', [[0.12, 0.14, -0.05], [0.148, 0.13, -0.089], [0.155, 0.09, -0.101], [0.147, 0.045, -0.096]], [0.026, 0.03, 0.023, 0.004]);
    lock('hair', [[0.03, 0.18, 0.02], [0, 0.228, -0.03], [-0.05, 0.222, -0.075], [-0.1, 0.19, -0.092]], [0.03, 0.045, 0.038, 0.005]);
    lock('streak', [[0.09, 0.15, 0.02], [0.095, 0.2, -0.02], [0.062, 0.215, -0.075], [0.015, 0.21, -0.11]], [0.03, 0.042, 0.036, 0.005]);
    // Crown, back and sides.
    for (const [paint, x0, x1, x2, z] of [['streak', 0, 0.02, 0.045, 0.1], ['hair', -0.07, -0.085, -0.075, 0.095], ['hair', 0.07, 0.092, 0.105, 0.09]] as const) {
      lock(paint, [[x0, 0.18, z - 0.06], [x1, 0.185, z + 0.02], [x1, 0.13, z + 0.075], [x2, 0.055, z + 0.098]], [0.03, 0.046, 0.042, 0.004], 0.5);
    }
    for (const [paint, x, y, z, w] of [['hair', -0.05, 0.03, 0.17, 1], ['hair', 0.05, 0.03, 0.172, 1], ['streak', 0, -0.02, 0.182, 1], ['hair', -0.105, 0.01, 0.14, 0.9], ['hair', 0.105, 0.01, 0.14, 0.9]] as const) {
      lock(paint, [[x * 0.9, y + 0.09, z - 0.012], [x, y + 0.02, z + 0.012], [x, y - 0.05, z + 0.006], [x * 0.92, y - 0.11, z - 0.022]],
        [0.028 * w, 0.042 * w, 0.034 * w, 0.004], 0.45);
    }
    for (const s of [-1, 1]) lock('hair', [[s * 0.12, 0.155, -0.01], [s * 0.158, 0.12, 0], [s * 0.175, 0.085, 0.015], [s * 0.18, 0.052, 0.034]], [0.024, 0.032, 0.026, 0.004], 0.42);
  });
  // The top of the hair is the top of the character: 1.71 m.
  made.geometry.scale(1, 0.96, 1);
  return made;
};

const neck = () => piece(put => put('neck', loft([
  { y: -0.06, x: 0.07, f: 0.062, b: 0.066 }, { y: 0, x: 0.062, f: 0.057, b: 0.06 },
  { y: 0.06, x: 0.058, f: 0.054, b: 0.06, cz: 0.003 }, { y: 0.13, x: 0.06, f: 0.055, b: 0.07, cz: 0.006 },
], 16, 2)));

// The jacket and the T-shirt under it, measured from the hips.
const up = (y: number) => y - S.hip;
const raise = (rings: readonly Ring[]) => rings.map(ring => ({ ...ring, y: up(ring.y) }));
const jacket = () => loft(raise([
  { y: 0.745, x: 0.158, f: 0.112, b: 0.112, p: 2.4 }, { y: 0.77, x: 0.176, f: 0.127, b: 0.122, p: 2.4 },
  { y: 0.83, x: 0.19, f: 0.142, b: 0.13, p: 2.4 }, { y: 0.92, x: 0.188, f: 0.14, b: 0.13, p: 2.45 },
  { y: 1.02, x: 0.194, f: 0.139, b: 0.135, p: 2.5 }, { y: 1.1, x: 0.197, f: 0.13, b: 0.134, p: 2.5 },
  { y: 1.155, x: 0.172, f: 0.108, b: 0.118, p: 2.3 }, { y: 1.198, x: 0.12, f: 0.084, b: 0.098, p: 2.1 }, { y: 1.215, x: 0.07, f: 0.06, b: 0.07 },
]), 32, 3);

const torso = () => piece(put => {
  const body = jacket();
  const { front } = surfaceOf(body);
  const on = (x: number, y: number, lift: number) => at(x, up(y), front(x, up(y)) - lift);
  put('suit', body);
  put('rib', loft(raise([
    { y: 0.728, x: 0.155, f: 0.108, p: 2.4 }, { y: 0.735, x: 0.172, f: 0.124, b: 0.119, p: 2.4 },
    { y: 0.765, x: 0.179, f: 0.131, b: 0.125, p: 2.4 }, { y: 0.783, x: 0.177, f: 0.129, b: 0.123, p: 2.4 },
  ]), 32, 2));
  // T-shirt: below the jacket, in its open neck, and round the neck.
  put('white', loft(raise([
    { y: 0.712, x: 0.15, f: 0.105, p: 2.4 }, { y: 0.715, x: 0.17, f: 0.121, b: 0.117, p: 2.4 }, { y: 0.75, x: 0.172, f: 0.123, b: 0.119, p: 2.4 },
  ]), 32, 2));
  put('white', sheet((u, v) => on((u * 2 - 1) * (0.004 + 0.05 * v), 1.085 + v * 0.117, 0.0035), 8, 6, true));
  put('white', tube(Array.from({ length: 11 }, (_, k) => {
    const angle = -2 + 0.4 * k;
    return at(Math.sin(angle) * 0.072, up(1.21 - 0.005 * Math.cos(angle)), -Math.cos(angle) * 0.073);
  }), [0.0105, 0.0105], { around: 8, steps: 18 }));
  // Zip, the open edges above it, and the stand-up collar.
  put('white', tube([0.76, 0.84, 0.92, 1, 1.085].map(y => on(0, y, 0.002)), [0.0048, 0.0048], { steps: 12 }));
  put('zip', ball(0, up(1.074), front(0, up(1.074)) - 0.008, 0.0065, 0.0125, 0.004, 8, 6));
  for (const s of [-1, 1]) {
    put('rib', tube([0, 0.33, 0.66, 1].map(v => on(s * (0.007 + 0.052 * v), 1.083 + v * 0.115, 0.004)), [0.005, 0.0075, 0.0085, 0.0085]));
    put('rib', tube([[0.098, 0.905], [0.112, 0.865], [0.126, 0.82]].map(([x, y]) => on(s * x, y, 0.001)), [0.0028, 0.0034, 0.0028], { steps: 5 }));
  }
  put('suit', tube(Array.from({ length: 17 }, (_, k) => {
    const angle = 0.62 + (Math.PI * 2 - 1.24) * k / 16;
    const behind = (1 - Math.cos(angle)) / 2;
    return at(Math.sin(angle) * 0.088, up(1.2 + behind * 0.022), -Math.cos(angle) * 0.082 + 0.008 * behind);
  }), [0.0105, 0.0125, 0.0125, 0.0125, 0.0105], { around: 10, steps: 26, flat: 2.7, up: at(0, 1, 0) }));
});

// The name tag lies on the curve of the upper back. `u` runs to the right as someone behind reads it.
const TAG = { half: 0.124, low: 1.012, high: 1.13 };
export const TAG_ASPECT = 2 * TAG.half / (TAG.high - TAG.low);
function tag() {
  const { back } = surfaceOf(jacket());
  const place = (u: number, v: number, lift = 0.008) => {
    const [x, y] = [(u * 2 - 1) * TAG.half, up(TAG.low + (TAG.high - TAG.low) * v)];
    return at(x, y, back(x, y) + lift);
  };
  const [across, rows] = [16, 4];
  const cloth = sheet(place, across, rows);
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(
    Array.from({ length: (across + 1) * (rows + 1) }, (_, k) => [k % (across + 1) / across, Math.floor(k / (across + 1)) / rows]).flat(), 2));
  const edge = piece(put => {
    for (const [a, b] of [[[0, 0], [1, 0]], [[0, 1], [1, 1]], [[0, 0], [0, 1]], [[1, 0], [1, 1]]]) {
      put('white', tube(Array.from({ length: 9 }, (_, k) => place(along([a[0], b[0]], k / 8), along([a[1], b[1]], k / 8), 0.006)), [0.004, 0.004], { steps: 12 }));
    }
  });
  return { cloth, edge };
}

const pelvis = () => piece(put => put('suit', loft([
  { y: -0.088, x: 0.03, f: 0.05, b: 0.06 }, { y: -0.075, x: 0.1, f: 0.075, b: 0.085, p: 2.4 },
  { y: -0.045, x: 0.155, f: 0.107, b: 0.112, p: 2.4 }, { y: 0, x: 0.14, f: 0.103, b: 0.107, p: 2.3 }, { y: 0.04, x: 0.1, f: 0.075 },
], 24, 2)));

// Two white stripes down the outside of a limb.
function stripes(limb: THREE.BufferGeometry, s: number, low: number, high: number) {
  const { side } = surfaceOf(limb);
  return [-0.0145, 0.0145].map(middle => sheet((u, v) => {
    const [y, z] = [low + (high - low) * v, middle + (u - 0.5) * 0.017];
    return at(side(s, y, z) + s * 0.003, y, z);
  }, 2, 9, s > 0));
}

// Limbs hang from their joint; each end is rounded and overlaps the next, so a bend stays closed. `s` is -1 or 1 for the side.
const upperArm = (s: number) => piece(put => {
  const length = S.shoulder - S.elbow;
  const sleeve = loft([
    { y: -length - 0.052, x: 0.012, f: 0.012 }, { y: -length - 0.042, x: 0.036, f: 0.036 }, { y: -length, x: 0.0565, f: 0.0565 },
    { y: -length / 2, x: 0.0585, f: 0.0605 }, { y: -0.03, x: 0.068, f: 0.073 }, { y: 0.022, x: 0.06, f: 0.067, cx: -s * 0.01 },
    { y: 0.05, x: 0.042, f: 0.05, cx: -s * 0.026 }, { y: 0.063, x: 0.012, f: 0.016, cx: -s * 0.038 },
  ], 18, 2);
  put('suit', sleeve);
  put('white', ...stripes(sleeve, s, -length - 0.012, 0.034));
});
const forearm = (s: number) => piece(put => {
  const length = S.elbow - S.wrist;
  const sleeve = loft([
    { y: -length + 0.03, x: 0.044, f: 0.044 }, { y: -length + 0.045, x: 0.052, f: 0.052 }, { y: -length / 2, x: 0.0535, f: 0.0535 },
    { y: 0, x: 0.0565, f: 0.0565 }, { y: 0.042, x: 0.036, f: 0.036 }, { y: 0.052, x: 0.01, f: 0.01 },
  ], 18, 2);
  put('suit', sleeve);
  put('white', ...stripes(sleeve, s, -length + 0.045, 0.014));
  put('rib', loft([
    { y: -length - 0.012, x: 0.034, f: 0.034 }, { y: -length - 0.008, x: 0.041, f: 0.041 },
    { y: -length + 0.016, x: 0.044, f: 0.044 }, { y: -length + 0.038, x: 0.044, f: 0.044 },
  ], 18, 2));
});
const hand = (s: number) => {
  const made = piece(put => {
    put('skin', ball(0, 0, 0, 0.026, 0.034, 0.029), loft([
      { y: -0.082, x: 0.012, f: 0.028, p: 2.3 }, { y: -0.074, x: 0.0195, f: 0.038, p: 2.5 }, { y: -0.045, x: 0.0215, f: 0.0415, p: 2.5 },
      { y: -0.015, x: 0.021, f: 0.034, p: 2.3 }, { y: 0.01, x: 0.02, f: 0.024 },
    ], 14, 2));
    [0.043, 0.05, 0.047, 0.037].forEach((length, i) => {
      const [z, curl] = [-0.0285 + i * 0.019, -s * (0.007 + i * 0.002)];
      put('skin', tube([at(0, -0.066, z), at(curl * 0.4, -0.07 - length / 2, z * 1.02), at(curl * 1.8, -0.07 - length, z * 0.98)], [0.0108, 0.0106, 0.009], { steps: 4 }));
    });
    put('skin', tube([at(-s * 0.004, -0.022, -0.026), at(-s * 0.01, -0.045, -0.047), at(-s * 0.013, -0.072, -0.053)], [0.0135, 0.0125, 0.0095], { steps: 4 }));
  });
  made.geometry.scale(1.17, 1.17, 1.17);
  return made;
};

const thigh = (s: number) => piece(put => {
  const length = S.legTop - S.knee;
  const leg = loft([
    { y: -length - 0.06, x: 0.02, f: 0.02 }, { y: -length - 0.046, x: 0.05, f: 0.05 }, { y: -length, x: 0.0745, f: 0.077 },
    { y: -length / 2, x: 0.0795, f: 0.084, b: 0.082 }, { y: -0.095, x: 0.083, f: 0.093, b: 0.097 },
    { y: -0.045, x: 0.07, f: 0.078, b: 0.085 }, { y: 0.02, x: 0.045, f: 0.055 }, { y: 0.045, x: 0.02, f: 0.025 },
  ], 20, 2);
  put('suit', leg);
  put('white', ...stripes(leg, s, -length - 0.014, -0.035));
});
const shin = (s: number) => piece(put => {
  const length = S.knee - S.ankle;
  const leg = loft([
    { y: -length + 0.03, x: 0.05, f: 0.053 }, { y: -length + 0.042, x: 0.062, f: 0.066 }, { y: -length + 0.075, x: 0.0705, f: 0.075, b: 0.077 },
    { y: -length / 2, x: 0.072, f: 0.075, b: 0.08 }, { y: 0, x: 0.0745, f: 0.077 }, { y: 0.046, x: 0.048, f: 0.05 }, { y: 0.06, x: 0.015, f: 0.015 },
  ], 20, 2);
  put('suit', leg);
  put('white', ...stripes(leg, s, -length + 0.05, 0.014));
  put('rib', loft([
    { y: -length, x: 0.05, f: 0.054 }, { y: -length + 0.004, x: 0.0555, f: 0.06 }, { y: -length + 0.025, x: 0.057, f: 0.061 }, { y: -length + 0.046, x: 0.057, f: 0.061 },
  ], 20, 2));
});
const foot = () => piece(put => {
  const y = (height: number) => height - S.ankle;
  put('sole', loft([
    { y: y(0), x: 0.052, f: 0.145, b: 0.078, p: 2.5, cz: -0.012 }, { y: y(0.005), x: 0.059, f: 0.153, b: 0.085, p: 2.5, cz: -0.012 },
    { y: y(0.026), x: 0.0605, f: 0.155, b: 0.086, p: 2.5, cz: -0.012 }, { y: y(0.036), x: 0.057, f: 0.15, b: 0.081, p: 2.5, cz: -0.012 },
    { y: y(0.038), x: 0.04, f: 0.12, b: 0.06, p: 2.5, cz: -0.012 },
  ], 24, 1));
  const shoe = loft([
    { y: y(0.03), x: 0.053, f: 0.142, b: 0.076, p: 2.4, cz: -0.012 }, { y: y(0.05), x: 0.0555, f: 0.142, b: 0.078, p: 2.35, cz: -0.012 },
    { y: y(0.072), x: 0.053, f: 0.118, b: 0.07, p: 2.2, cz: -0.012 }, { y: y(0.092), x: 0.048, f: 0.078, b: 0.06, cz: -0.008 },
    { y: y(0.115), x: 0.043, f: 0.05, b: 0.05 }, { y: y(0.128), x: 0.036, f: 0.04, b: 0.042, cz: 0.002 },
  ], 24, 3);
  put('shoe', shoe);
  put('sole', loft([
    { y: y(0.03), x: 0.0555, f: 0.058, b: 0.012, p: 2.5, cz: -0.101 }, { y: y(0.05), x: 0.0565, f: 0.0585, b: 0.012, p: 2.5, cz: -0.101 },
    { y: y(0.067), x: 0.048, f: 0.049, b: 0.012, p: 2.5, cz: -0.101 }, { y: y(0.077), x: 0.03, f: 0.032, b: 0.011, p: 2.5, cz: -0.101 },
    { y: y(0.079), x: 0.01, f: 0.012, b: 0.008, cz: -0.101 },
  ], 24, 2));
  const { top } = surfaceOf(shoe);
  for (const z of [-0.082, -0.068, -0.054]) put('lace', tube([-0.024, 0, 0.024].map(x => at(x, top(x, z) + 0.002, z)), [0.0042, 0.0046, 0.0042], { steps: 4 }));
});

// ---------- Putting a character together ----------

// The shapes are the same for everyone, so they are made once and shared; only the colours differ.
const SIDES = [-1, 1] as const;
const pair = (make: (s: number) => Piece) => SIDES.map(make) as [Piece, Piece];
const makeKit = () => ({
  head: head(), face: face(), hair: hair(), neck: neck(), torso: torso(), tag: tag(), pelvis: pelvis(),
  upperArm: pair(upperArm), forearm: pair(forearm), hand: pair(hand), thigh: pair(thigh), shin: pair(shin), foot: pair(foot),
});
let kit: ReturnType<typeof makeKit> | undefined;

// `piece` with a look's colours on it. The same look reuses what it painted before.
const painted = new Map<string, WeakMap<Piece, THREE.BufferGeometry>>();
function paint(made: Piece, look: Look) {
  const key = JSON.stringify([look.suit, look.skin, look.hair, look.iris]);
  if (!painted.has(key)) painted.set(key, new WeakMap());
  const done = painted.get(key)!;
  let geometry = done.get(made);
  if (!geometry) {
    const colors = palette(look);
    geometry = new THREE.BufferGeometry();
    geometry.setIndex(made.geometry.index);
    for (const name of ['position', 'normal']) geometry.setAttribute(name, made.geometry.attributes[name]);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(
      made.paints.flatMap(({ paint, count }) => Array.from({ length: count }, () => colors[paint].toArray()).flat()), 3));
    done.set(made, geometry);
  }
  return geometry;
}

export type Character = ReturnType<typeof createCharacter>;

export function createCharacter(look: Look) {
  kit ??= makeKit();
  const shapes = kit;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const joint = new THREE.Bone();
    joint.name = name;
    joint.position.set(x, y, z);
    parent.add(joint);
    return joint;
  };
  const wear = (name: string, joint: THREE.Object3D, made: Piece) => {
    const mesh = new THREE.Mesh(paint(made, look), material);
    mesh.name = name;
    // Other characters use the same geometry: it is not thrown away with this one.
    mesh.userData.shared = true;
    joint.add(mesh);
    return mesh;
  };

  const root = new THREE.Group();
  const figure = new THREE.Group();
  root.add(figure);
  const hips = bone('hips', figure, 0, S.hip);
  const upper = bone('spine', hips, 0, 0);
  const neck = bone('neck', upper, 0, S.neck - S.hip);
  const head = bone('head', neck, 0, S.head - S.neck);
  wear('head', head, shapes.head);
  wear('face', head, shapes.face);
  wear('hair', head, shapes.hair);
  wear('neck', neck, shapes.neck);
  const torso = wear('torso', upper, shapes.torso);
  wear('pelvis', hips, shapes.pelvis);

  const nameTag = new THREE.Group();
  nameTag.name = 'nameTag';
  upper.add(nameTag);
  // Blank until writeNameTag (name-tag.ts) puts the name on it.
  const tagCloth = new THREE.Mesh(shapes.tag.cloth, new THREE.MeshStandardMaterial({ color: CLOTH_WHITE, roughness: 0.85 }));
  tagCloth.userData.shared = true;
  nameTag.add(tagCloth);
  wear('tagEdge', nameTag, shapes.tag.edge);

  const arms = SIDES.map((s, i) => {
    const side = s < 0 ? 'left' : 'right';
    const shoulder = bone(`shoulder.${side}`, upper, s * S.shoulderX, S.shoulder - S.hip, 0.004);
    const elbow = bone(`elbow.${side}`, shoulder, 0, S.elbow - S.shoulder);
    const wrist = bone(`wrist.${side}`, elbow, 0, S.wrist - S.elbow);
    wear(`upperArm.${side}`, shoulder, shapes.upperArm[i]);
    wear(`forearm.${side}`, elbow, shapes.forearm[i]);
    wear(`hand.${side}`, wrist, shapes.hand[i]);
    return { shoulder, elbow, wrist };
  });
  const legs = SIDES.map((s, i) => {
    const side = s < 0 ? 'left' : 'right';
    const hip = bone(`hip.${side}`, hips, s * S.hipX, S.legTop - S.hip);
    const knee = bone(`knee.${side}`, hip, 0, S.knee - S.legTop);
    const ankle = bone(`ankle.${side}`, knee, 0, S.ankle - S.knee);
    wear(`thigh.${side}`, hip, shapes.thigh[i]);
    wear(`shin.${side}`, knee, shapes.shin[i]);
    wear(`foot.${side}`, ankle, shapes.foot[i]);
    return { hip, knee, ankle };
  });
  return { root, figure, hips, upper, neck, head, torso, tagCloth, arms, legs };
}
