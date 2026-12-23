import * as THREE from 'three';
import { at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { openMouth } from './heads';
import { piece } from './pieces';
import type { Head, Mood, Paint } from './pieces';

// Characters modelled on real people. Only the head differs from the default character.
// The heads are made the same way from different measurements. His right is +x, his left -x.

const { lerp, smoothstep } = THREE.MathUtils;
type Point = readonly number[];
// Lays a lock of hair on the head. Each point is an angle round from the front (towards his right), a height, and how far
// it stands off the skull.
type Lock = (paint: Paint, points: readonly Point[], radii: readonly number[], flat?: number) => void;

type Design = {
  colors: Head['colors'];
  skull: readonly Ring[];
  // How far out the ears are, and how much bigger than usual.
  ear: number;
  earSize?: number;
  // How far the corners of the mouth go up, and how much wider than usual it is.
  smile?: { up: number; wider: number };
  eye: { x: number; size: [number, number, number]; iris: [number, number]; open: number };
  // The right eyebrow from the nose outwards.
  brow: { points: readonly Point[]; radii: readonly number[] };
  nose: { tip: [number, number, number]; lift: number; wing: [number, number, number, number] };
  mole?: { x: number; y: number; size: number };
  // Half of a thin moustache, from the middle outwards.
  moustache?: { points: readonly Point[]; radii: readonly number[] };
  // The hairline's height at each angle from the forehead, past the ear, to the nape.
  hairline: readonly Point[];
  locks: (lock: Lock) => void;
};

function makeHead(design: Design): Head {
  const { skull } = design;
  const head = () => piece(put => {
    put('skin', loft(skull, 28, 3));
    for (const s of [-1, 1]) {
      const big = design.earSize ?? 1;
      put('skin', ball(s * design.ear, -0.012, 0.012, 0.021 * big, 0.046 * big, 0.031 * big));
      put('ear', ball(s * (design.ear + 0.013 * big), -0.009, 0.004, 0.0095 * big, 0.028 * big, 0.018 * big, 10, 6));
    }
  });

  const face = (mood: Mood) => piece(put => {
    const shocked = mood === 'shocked';
    const { front } = surfaceOf(loft(skull, 28, 3));
    const on = (x: number, y: number, lift: number) => at(x, y, front(x, y) - lift);
    const { eye, brow, nose, mole } = design;
    const [rx, ry, rz] = [eye.size[0], eye.size[1] * (shocked ? 1.3 : 1), eye.size[2]];
    const open = shocked ? 0.86 : eye.open;
    const iris = eye.iris.map(size => size * (shocked ? 0.76 : 1)) as [number, number];
    const pupil = shocked ? 0.76 : 1;
    for (const s of [-1, 1]) {
      // An almond eye: an eyeball between a heavy upper lid and a soft lower one, the outer corner a little higher. It is
      // made round its own middle, then turned and set into the head. `u` runs across it from -1 to 1.
      const set = new THREE.Matrix4().makeRotationY(s * -0.3).multiply(new THREE.Matrix4().makeRotationZ(s * 0.07)).setPosition(on(s * eye.x, 0.008, -0.011));
      const over = (u: number, y: number, size: number) =>
        at(u * rx * size, y * size, -rz * size * Math.sqrt(Math.max(0, 1 - u * u - (y / ry) ** 2)));
      const edge = (u: number) => ry * Math.sqrt(Math.max(0, 1 - u * u)) * 0.995;
      const upper = (u: number) => ry * (open * (1 - u * u) - 0.02);
      const lower = (u: number) => -ry * (shocked ? 0.84 : 0.62) * (1 - u * u);
      const across = (a: number) => (a * 2 - 1) * 0.985;
      const lashes = [0.0026, 0.0046, 0.0044, 0.004, 0.0032, 0.0018];
      const parts: [Paint, THREE.BufferGeometry][] = [
        ['eye', ball(0, 0, 0, rx, ry, rz, 20, 12)],
        ['iris', ball(0, -0.001, -0.0105, ...iris, 0.0135, 24, 14)],
        ['pupil', ball(0, -0.001, -0.0172, 0.0145 * pupil, 0.0165 * pupil, 0.009, 20, 12)],
        ['glint', ball(-0.0075, 0.006, -0.0254, 0.0048, 0.0052, 0.0025, 10, 6)],
        ['lid', sheet((a, b) => over(across(a), lerp(upper(across(a)), edge(across(a)), b), 1.27), 16, 5, true)],
        ['lid', sheet((a, b) => over(across(a), lerp(-edge(across(a)), lower(across(a)), b), 1.2), 16, 5, true)],
        ['lash', tube((shocked ? [-0.8, -0.5, -0.17, 0.17, 0.5, 0.8] : [-0.97, -0.6, -0.2, 0.2, 0.6, 0.97]).map(u => over(u, upper(u), 1.29)), s > 0 ? [...lashes].reverse() : lashes, { steps: 14 })],
      ];
      for (const [paint, geometry] of parts) put(paint, geometry.applyMatrix4(set));
      put('brow', tube(brow.points.map(([x, y]) => on(s * x, y + (shocked ? 0.021 : 0), 0.003)), brow.radii, { around: 8, steps: 12, flat: 0.75 }));
    }
    const bridge = front(0, -0.055);
    put('nose', ball(0, -0.056, bridge - nose.lift, ...nose.tip), ball(0, -0.028, bridge + 0.0045, 0.0135, 0.036, 0.0125));
    const [wingX, wingY, wingWidth, wingDepth] = nose.wing;
    for (const s of [-1, 1]) put('nose', ball(s * wingX, wingY, bridge + 0.001, wingWidth, 0.0125, wingDepth));
    if (shocked) openMouth(put, on, 'lowerLip');
    else {
      // Full lips with a small, calm smile, dipping in the middle of the upper one.
      const { up, wider } = design.smile ?? { up: 0.009, wider: 1 };
      const lips = (above: number, width: number, lift: number) => [-1, -0.6, -0.22, 0, 0.22, 0.6, 1].map(t =>
        on(t * width * wider, -0.119 + t * t * up + above * (1 - t * t) - (t === 0 && above > 0 ? 0.0018 : 0), lift));
      put('upperLip', tube(lips(0.0046, 0.044, 0.0005), [0.002, 0.0046, 0.0058, 0.0055, 0.0058, 0.0046, 0.002], { around: 8, steps: 16, flat: 0.95 }));
      put('lowerLip', tube(lips(-0.0064, 0.04, 0.001), [0.002, 0.0058, 0.0072, 0.0075, 0.0072, 0.0058, 0.002], { around: 8, steps: 16, flat: 0.95 }));
      put('mouth', tube(lips(-0.0008, 0.049, 0.005), [0.0014, 0.0022, 0.0024, 0.0024, 0.0024, 0.0022, 0.0014], { steps: 16 }));
    }
    if (design.moustache) {
      const { points, radii } = design.moustache, drop = shocked ? 0.008 : 0;
      for (const s of [-1, 1]) put('moustache', tube(points.map(([x, y]) => on(s * x, y + drop, 0.0002)), radii, { around: 8, steps: 14, flat: 0.4 }));
    }
    if (mole) put('mole', ball(mole.x, mole.y, front(mole.x, mole.y), mole.size, mole.size, mole.size * 0.75, 8, 6));
  });

  const hair = () => {
    const hairline = (angle: number) => {
      const next = Math.max(1, design.hairline.findIndex(([a]) => a >= angle));
      const [[a, low], [b, high]] = [design.hairline[next - 1], design.hairline[next]];
      return lerp(low, high, smoothstep(angle, a, b));
    };
    const outward = (skin: THREE.Vector3, off: number, tilt = 0.8, rise = 0) => skin.addScaledVector(at(skin.x, skin.y * tilt + rise, skin.z).normalize(), off);
    const made = piece(put => {
      // A cap under the locks, from the hairline to the crown, tucked into the head along its edge.
      const [around, rows] = [64, 9];
      put('hair', sheet((u, v) => {
        const angle = u * Math.PI * 2;
        const row = Math.round(v * rows);
        const rise = row < 2 ? 0 : (row - 1) / (rows - 1);
        const y = lerp(hairline(Math.min(angle, 2 * Math.PI - angle)), 0.1995, Math.sin(rise * Math.PI / 2));
        return outward(onLoft(skull, angle, y), row === 0 ? -0.006 : row === 1 ? 0.01 : 0.021 + 0.0014 * Math.sin(angle * 13 + y * 12), 0.9, 0.01);
      }, around, rows, true), ball(0, 0.205, 0.006, 0.03, 0.017, 0.03, 10, 6));
      design.locks((paint, points, radii, flat = 0.5) => {
        const path = points.map(([angle, y, off]) => outward(onLoft(skull, angle, Math.min(y, 0.196)), off));
        const middle = path[Math.floor(path.length / 2)];
        put(paint, tube(path, radii, { around: 8, steps: 11, flat, up: at(middle.x, middle.y * 0.8, middle.z).normalize() }));
      });
    });
    // The top of the hair is the top of the character: 1.71 m.
    made.geometry.computeBoundingBox();
    made.geometry.scale(1, 0.25 / made.geometry.boundingBox!.max.y, 1);
    return made;
  };
  return { colors: design.colors, head, face, hair };
}

// ---------- LKTY ----------

export const LKTY = makeHead({
  colors: {
    skin: '#dfa884', hair: '#111318', iris: '#3a2418',
    paints: { streak: '#20232b', brow: '#121215', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#5a231f',
      ear: '#d09474', lid: '#d6a07d', nose: '#dda581', upperLip: '#cd9073', lowerLip: '#d69478', mole: '#3a1f16',
    },
  },
  skull: [
    { y: -0.213, x: 0.04, f: 0.04, cz: -0.058 }, { y: -0.203, x: 0.08, f: 0.075, b: 0.063, cz: -0.052, p: 2.3 },
    { y: -0.168, x: 0.119, f: 0.112, b: 0.107, cz: -0.038, p: 2.35 }, { y: -0.11, x: 0.149, f: 0.141, b: 0.15, cz: -0.02, p: 2.4 },
    { y: -0.04, x: 0.165, f: 0.162, b: 0.172, cz: -0.006, p: 2.3 }, { y: 0.03, x: 0.167, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.159, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.13, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.075, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.17,
  eye: { x: 0.067, size: [0.0345, 0.032, 0.021], iris: [0.0245, 0.027], open: 0.46 },
  brow: { points: [[0.024, 0.063], [0.05, 0.068], [0.082, 0.071], [0.106, 0.066], [0.121, 0.055]], radii: [0.0068, 0.0098, 0.0098, 0.0075, 0.003] },
  nose: { tip: [0.0215, 0.0175, 0.021], lift: 0.005, wing: [0.0155, -0.0585, 0.0135, 0.0165] },
  mole: { x: -0.094, y: -0.108, size: 0.0042 },
  hairline: [
    [0, 0.128], [0.5, 0.122], [0.8, 0.1], [1.05, 0.055], [1.2, 0.005], [1.3, -0.03], [1.4, -0.03],
    [1.48, 0.036], [1.84, 0.038], [2.0, -0.015], [2.25, -0.075], [2.65, -0.1], [3.2, -0.105],
  ],
  locks: lock => {
    // Parted a little to his left (-x). The long side sweeps across to his right, the short side falls to his left.
    const big = [0.02, 0.036, 0.036, 0.026, 0.003];
    lock('hair', [[-0.25, 0.188, 0.024], [0.15, 0.176, 0.036], [0.5, 0.142, 0.036], [0.82, 0.1, 0.026], [1.02, 0.05, 0.014]], big);
    lock('streak', [[-0.35, 0.192, 0.024], [0.3, 0.188, 0.04], [0.72, 0.158, 0.04], [1.02, 0.108, 0.03], [1.2, 0.045, 0.018]], big);
    lock('hair', [[-0.1, 0.194, 0.024], [0.7, 0.19, 0.04], [1.02, 0.158, 0.04], [1.28, 0.105, 0.032], [1.42, 0.036, 0.022]], big);
    lock('hair', [[0.5, 0.195, 0.026], [1.1, 0.186, 0.038], [1.38, 0.15, 0.038], [1.6, 0.1, 0.032], [1.72, 0.03, 0.022]], big);
    lock('hair', [[-0.2, 0.18, 0.02], [-0.02, 0.166, 0.03], [0.22, 0.138, 0.03], [0.42, 0.108, 0.02], [0.52, 0.078, 0.012]], [0.012, 0.022, 0.021, 0.014, 0.002]);
    lock('hair', [[-0.32, 0.188, 0.024], [-0.52, 0.17, 0.036], [-0.76, 0.135, 0.036], [-0.98, 0.09, 0.026], [-1.1, 0.04, 0.014]], big);
    lock('streak', [[-0.5, 0.193, 0.024], [-0.86, 0.18, 0.038], [-1.08, 0.145, 0.038], [-1.26, 0.095, 0.03], [-1.38, 0.03, 0.02]], big);
    lock('hair', [[-0.8, 0.195, 0.026], [-1.2, 0.184, 0.038], [-1.42, 0.148, 0.038], [-1.6, 0.1, 0.032], [-1.72, 0.03, 0.022]], big);
    lock('hair', [[-0.3, 0.182, 0.018], [-0.36, 0.166, 0.026], [-0.46, 0.14, 0.024], [-0.56, 0.112, 0.016], [-0.6, 0.085, 0.01]], [0.01, 0.017, 0.016, 0.011, 0.002]);
    // Crown to nape, in two overlapping layers.
    const crown = [[1.95, 'hair'], [2.35, 'streak'], [2.75, 'hair'], [3.14, 'hair'], [3.53, 'streak'], [3.93, 'hair'], [4.33, 'hair']] as const;
    for (const [a, paint] of crown) {
      lock(paint, [[a, 0.193, 0.022], [a, 0.17, 0.034], [a, 0.115, 0.034], [a, 0.055, 0.024], [a, 0.005, 0.012]], [0.02, 0.036, 0.04, 0.03, 0.003]);
    }
    const nape = [[2.15, 'hair'], [2.55, 'hair'], [2.95, 'streak'], [3.34, 'hair'], [3.73, 'hair'], [4.13, 'hair']] as const;
    for (const [a, paint] of nape) {
      lock(paint, [[a, 0.09, 0.012], [a, 0.045, 0.024], [a, -0.01, 0.024], [a, -0.06, 0.014], [a, -0.108, 0.004]], [0.02, 0.034, 0.034, 0.024, 0.003]);
    }
  },
});

// ---------- AKMK ----------

export const AKMK = makeHead({
  colors: {
    skin: '#f0c6ab', hair: '#101116', iris: '#3a2418',
    paints: { streak: '#20232b', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#5a231f',
      brow: '#57483f', ear: '#dead94', lid: '#e6bca1', nose: '#edc1a6', upperLip: '#dba591', lowerLip: '#e4a894', mole: '#977967',
    },
  },
  skull: [
    { y: -0.217, x: 0.032, f: 0.034, cz: -0.066 }, { y: -0.207, x: 0.066, f: 0.066, b: 0.06, cz: -0.06, p: 2.2 },
    { y: -0.172, x: 0.101, f: 0.106, b: 0.102, cz: -0.044, p: 2.3 }, { y: -0.115, x: 0.131, f: 0.139, b: 0.146, cz: -0.022, p: 2.35 },
    { y: -0.045, x: 0.149, f: 0.16, b: 0.17, cz: -0.006, p: 2.3 }, { y: 0.03, x: 0.156, f: 0.167, b: 0.179, p: 2.2 },
    { y: 0.1, x: 0.151, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.125, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.073, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.158,
  eye: { x: 0.064, size: [0.033, 0.0295, 0.021], iris: [0.0225, 0.0245], open: 0.5 },
  brow: { points: [[0.026, 0.066], [0.048, 0.071], [0.075, 0.073], [0.098, 0.067], [0.114, 0.057]], radii: [0.007, 0.0104, 0.0098, 0.0074, 0.0026] },
  nose: { tip: [0.0235, 0.0185, 0.0225], lift: 0.006, wing: [0.019, -0.0595, 0.0145, 0.0165] },
  // Small and softened, so that it shows only up close.
  mole: { x: -0.05, y: 0.103, size: 0.0028 },
  hairline: [
    [0, 0.14], [0.45, 0.134], [0.75, 0.108], [0.98, 0.06], [1.14, 0.01], [1.26, -0.035], [1.38, -0.035],
    [1.47, 0.024], [1.84, 0.024], [2.0, -0.035], [2.25, -0.105], [2.65, -0.13], [3.2, -0.135],
  ],
  locks: lock => {
    // Parted on his left (-x). The top lifts off the part and sweeps over to his right in separate strands.
    const big = [0.016, 0.034, 0.037, 0.028, 0.003], fine = [0.008, 0.019, 0.022, 0.016, 0.0015];
    lock('hair', [[-0.56, 0.182, 0.018], [-0.1, 0.174, 0.034], [0.4, 0.16, 0.034], [0.8, 0.12, 0.026], [1.02, 0.066, 0.012]], big);
    lock('hair', [[-0.56, 0.192, 0.022], [0.4, 0.188, 0.04], [0.92, 0.16, 0.034], [1.18, 0.105, 0.024], [1.3, 0.035, 0.012]], big);
    lock('hair', [[0.2, 0.195, 0.026], [1.0, 0.187, 0.036], [1.32, 0.15, 0.03], [1.52, 0.095, 0.022], [1.6, 0.03, 0.012]], big);
    lock('hair', [[1.0, 0.195, 0.024], [1.45, 0.184, 0.032], [1.68, 0.142, 0.03], [1.84, 0.085, 0.024], [1.92, 0.01, 0.014]], big);
    // Each strand: the angle and height where it ends, its height over the forehead, and how far it lifts off.
    const strands = [
      [0.78, 0.112, 0.16, 0.036], [0.94, 0.09, 0.172, 0.044], [1.08, 0.068, 0.181, 0.05], [1.22, 0.05, 0.187, 0.052],
      [1.38, 0.04, 0.191, 0.052], [1.56, 0.034, 0.194, 0.048], [1.76, 0.024, 0.195, 0.044],
    ];
    for (const [i, [end, low, top, off]] of strands.entries()) {
      lock(i % 2 ? 'streak' : 'hair', [
        [-0.58 + i * 0.05, Math.min(0.196, top + 0.014), 0.024], [-0.14 + i * 0.13, top, off], [end * 0.55 + i * 0.03, top - 0.012, off],
        [end * 0.86, (top + low) / 2 + 0.004, off * 0.72], [end + 0.05, low, 0.02],
      ], [0.009, 0.021, 0.024, 0.018, 0.0015], 0.6);
    }
    // The short side of the part, combed down and back, close to the head.
    lock('hair', [[-0.62, 0.178, 0.018], [-0.76, 0.158, 0.027], [-0.92, 0.118, 0.026], [-1.06, 0.072, 0.019], [-1.17, 0.02, 0.01]], [0.014, 0.029, 0.031, 0.024, 0.003]);
    lock('hair', [[-0.66, 0.19, 0.022], [-1.0, 0.174, 0.032], [-1.2, 0.13, 0.029], [-1.36, 0.08, 0.022], [-1.48, 0.026, 0.012]], big);
    lock('hair', [[-0.9, 0.195, 0.024], [-1.45, 0.182, 0.032], [-1.66, 0.14, 0.03], [-1.82, 0.085, 0.024], [-1.92, 0.01, 0.014]], big);
    for (const [i, a] of [-0.86, -1.06, -1.26, -1.48, -1.72].entries()) {
      lock(i % 2 ? 'hair' : 'streak', [
        [a * 0.5 - 0.2, 0.19, 0.024], [a * 0.84, 0.172, 0.04], [a, 0.128, 0.037], [a - 0.14, 0.078, 0.028], [a - 0.25, i === 0 ? 0.046 : 0.026, 0.013],
      ], fine, 0.55);
    }
    // A few loose hairs in front of the ears.
    for (const s of [-1, 1]) {
      lock('hair', [[s * 1.36, 0.05, 0.01], [s * 1.34, 0.01, 0.013], [s * 1.3, -0.03, 0.009], [s * 1.23, -0.066, 0.003]], [0.013, 0.016, 0.011, 0.0015]);
      lock('hair', [[s * 1.42, 0.04, 0.01], [s * 1.42, 0, 0.012], [s * 1.41, -0.03, 0.009], [s * 1.38, -0.054, 0.003]], [0.012, 0.013, 0.009, 0.0015]);
    }
    // The back: full at the crown, then close into the neck, in three layers of pointed locks that lean and vary so that no
    // row shows.
    for (const a of [1.5, 2.1, 2.7, 3.3, 3.9, 4.5]) {
      lock('hair', [[a + 0.5, 0.199, 0.02], [a + 0.2, 0.196, 0.04], [a, 0.18, 0.044], [a - 0.1, 0.13, 0.036], [a - 0.15, 0.07, 0.02]], [0.012, 0.034, 0.04, 0.03, 0.003]);
    }
    for (const a of [2.0, 2.4, 2.8, 3.2, 3.6, 4.0, 4.3]) {
      lock('hair', [[a, 0.194, 0.018], [a, 0.165, 0.025], [a, 0.1, 0.024], [a, 0.03, 0.016], [a, -0.05, 0.004]], [0.022, 0.044, 0.05, 0.042, 0.01]);
    }
    const layer = (count: number, top: number, end: number, off: number, wide: number, seed: number) => {
      const vary = (i: number, k: number) => Math.sin(i * 2.399 + seed + k);
      for (let i = 0; i < count; i++) {
        const a = 1.98 + (i + 0.5 + vary(i, 0) * 0.25) * (2.32 / count);
        const lean = 0.2 + vary(i, 1) * 0.08;
        const [from, to] = [top + vary(i, 2) * 0.014, end + vary(i, 3) * 0.02];
        lock('hair', [
          [a - lean, from, off - 0.016], [a - lean * 0.6, lerp(from, to, 0.22), off], [a, lerp(from, to, 0.48), off + 0.002],
          [a + lean * 0.45, lerp(from, to, 0.76), off * 0.8], [a + lean * 0.5, to, off * 0.3],
        ], [0.008, wide * 0.8, wide, wide * 0.68, 0.0015]);
      }
    };
    layer(9, 0.02, -0.15, 0.012, 0.024, 0.4);
    layer(10, 0.13, -0.1, 0.02, 0.03, 1.7);
    layer(10, 0.19, -0.035, 0.03, 0.032, 3.1);
  },
});

// ---------- KMSM ----------

export const KMSM = makeHead({
  colors: {
    skin: '#d9a27c', hair: '#0f1013', iris: '#33200f',
    paints: { streak: '#1f2126', brow: '#1c1613', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#54201b',
      ear: '#c68464', lid: '#cd9671', nose: '#d79d77', upperLip: '#bf7a63', lowerLip: '#cd8973',
    },
  },
  // A slim face, narrowing to a small chin.
  skull: [
    { y: -0.215, x: 0.03, f: 0.034, cz: -0.064 }, { y: -0.205, x: 0.056, f: 0.064, b: 0.06, cz: -0.06, p: 2.2 },
    { y: -0.17, x: 0.09, f: 0.104, b: 0.102, cz: -0.044, p: 2.25 }, { y: -0.112, x: 0.127, f: 0.139, b: 0.147, cz: -0.022, p: 2.3 },
    { y: -0.042, x: 0.155, f: 0.161, b: 0.171, cz: -0.006, p: 2.25 }, { y: 0.03, x: 0.16, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.153, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.126, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.073, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.178, earSize: 1.5,
  smile: { up: 0.02, wider: 1.18 },
  eye: { x: 0.065, size: [0.034, 0.0305, 0.021], iris: [0.0235, 0.026], open: 0.44 },
  brow: { points: [[0.027, 0.06], [0.05, 0.067], [0.078, 0.071], [0.102, 0.066], [0.119, 0.054]], radii: [0.0055, 0.0085, 0.0085, 0.0062, 0.0024] },
  nose: { tip: [0.025, 0.0185, 0.0225], lift: 0.005, wing: [0.0205, -0.0595, 0.0145, 0.0165] },
  hairline: [
    [0, 0.132], [0.45, 0.128], [0.75, 0.106], [0.98, 0.07], [1.12, 0.034], [1.24, 0.008], [1.36, 0.008],
    [1.46, 0.05], [1.84, 0.036], [2.0, -0.01], [2.25, -0.07], [2.65, -0.095], [3.2, -0.1],
  ],
  locks: lock => {
    // Short at the sides and messy on top, from a part on his left (-x) over to his right.
    const big = [0.016, 0.033, 0.035, 0.025, 0.003], fine = [0.009, 0.019, 0.02, 0.013, 0.0012];
    lock('hair', [[-0.5, 0.186, 0.02], [0.0, 0.18, 0.036], [0.45, 0.158, 0.036], [0.8, 0.124, 0.026], [1.0, 0.084, 0.012]], big);
    lock('hair', [[-0.4, 0.194, 0.024], [0.55, 0.189, 0.042], [0.95, 0.158, 0.036], [1.18, 0.112, 0.024], [1.28, 0.06, 0.012]], big);
    lock('hair', [[0.3, 0.195, 0.026], [1.05, 0.186, 0.036], [1.36, 0.148, 0.03], [1.55, 0.098, 0.022], [1.64, 0.044, 0.012]], big);
    lock('hair', [[-0.5, 0.188, 0.02], [-0.68, 0.168, 0.032], [-0.88, 0.13, 0.03], [-1.04, 0.094, 0.02], [-1.14, 0.056, 0.01]], big);
    lock('hair', [[-0.6, 0.194, 0.024], [-1.0, 0.182, 0.036], [-1.24, 0.142, 0.032], [-1.42, 0.092, 0.022], [-1.52, 0.044, 0.012]], big);
    // The fringe: pointed strands of different lengths over the forehead. Each ends at an angle and a height.
    const fringe = [[-0.24, 0.122], [-0.04, 0.092], [0.14, 0.108], [0.36, 0.07], [0.5, 0.096], [0.72, 0.066], [0.84, 0.088], [1.02, 0.05]];
    for (const [i, [end, low]] of fringe.entries()) {
      const from = end * 0.6 - 0.72;
      lock(i % 2 ? 'streak' : 'hair', [
        [from, 0.193, 0.026], [lerp(from, end, 0.35), 0.182, 0.042 + (i % 3) * 0.004], [lerp(from, end, 0.68), 0.156, 0.04], [lerp(from, end, 0.9), (0.15 + low) / 2, 0.026], [end + 0.04, low, 0.013],
      ], fine, 0.6);
    }
    // His left of the part, falling the other way.
    for (const [i, [end, low]] of [[-0.62, 0.112], [-0.8, 0.09], [-0.96, 0.072]].entries()) {
      lock(i % 2 ? 'hair' : 'streak', [[end * 0.7, 0.19, 0.024], [end * 0.86, 0.174, 0.036], [end * 0.96, 0.146, 0.034], [end, (0.14 + low) / 2, 0.023], [end - 0.05, low, 0.012]], fine, 0.6);
    }
    // Tufts over the crown that stand off unevenly.
    for (let i = 0; i < 11; i++) {
      const a = i * 2.399, out = 0.034 + 0.012 * Math.sin(i * 1.7);
      lock(i % 3 ? 'hair' : 'streak', [[a - 0.5, 0.196, 0.026], [a - 0.2, 0.19, out], [a, 0.172, out + 0.006], [a + 0.12, 0.146, out], [a + 0.18, 0.118, 0.022]], [0.008, 0.021, 0.024, 0.016, 0.0015], 0.6);
    }
    // The back, cut close, in two layers.
    for (const [i, a] of [1.8, 2.2, 2.6, 3.0, 3.4, 3.8, 4.2, 4.5].entries()) {
      lock(i % 3 === 1 ? 'streak' : 'hair', [[a, 0.193, 0.022], [a, 0.17, 0.034], [a + 0.04, 0.115, 0.032], [a + 0.07, 0.06, 0.022], [a + 0.08, 0.008, 0.01]], [0.02, 0.034, 0.037, 0.028, 0.003]);
    }
    for (const [i, a] of [2.1, 2.42, 2.74, 3.06, 3.38, 3.7, 4.02, 4.2].entries()) {
      lock(i % 3 === 2 ? 'streak' : 'hair', [[a, 0.08, 0.01], [a, 0.04, 0.02], [a + 0.03, -0.01, 0.02], [a + 0.05, -0.055, 0.012], [a + 0.05, -0.1, 0.003]], [0.018, 0.03, 0.03, 0.021, 0.0025]);
    }
  },
});

// Close to the head at the back, in two layers.
const closeBack = (lock: Lock, low: number) => {
  for (const [i, a] of [1.8, 2.2, 2.6, 3.0, 3.4, 3.8, 4.2, 4.5].entries()) {
    lock(i % 3 === 1 ? 'streak' : 'hair', [[a, 0.193, 0.022], [a, 0.17, 0.032], [a + 0.03, 0.115, 0.03], [a + 0.05, 0.06, 0.021], [a + 0.05, 0.008, 0.01]], [0.02, 0.034, 0.038, 0.028, 0.003]);
  }
  for (const [i, a] of [2.08, 2.4, 2.72, 3.04, 3.36, 3.68, 4.0, 4.22].entries()) {
    lock(i % 3 === 2 ? 'streak' : 'hair', [[a, 0.08, 0.01], [a, 0.04, 0.02], [a + 0.02, lerp(0.04, low, 0.4), 0.02], [a + 0.03, lerp(0.04, low, 0.72), 0.012], [a + 0.03, low, 0.003]], [0.018, 0.03, 0.031, 0.022, 0.0025]);
  }
};

// ---------- TZ ----------

export const TZ = makeHead({
  colors: {
    skin: '#ebbd97', hair: '#0e0f12', iris: '#24170f',
    paints: { streak: '#212329', brow: '#231c18', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#5a231f',
      ear: '#d59a78', lid: '#deab84', nose: '#e5b189', upperLip: '#cc8276', lowerLip: '#dc8f85', mole: '#6e4a35', moustache: '#94694d',
    },
  },
  // Long, with broad cheeks and a narrow chin.
  skull: [
    { y: -0.219, x: 0.03, f: 0.036, cz: -0.066 }, { y: -0.209, x: 0.062, f: 0.068, b: 0.06, cz: -0.06, p: 2.25 },
    { y: -0.174, x: 0.1, f: 0.108, b: 0.102, cz: -0.044, p: 2.35 }, { y: -0.115, x: 0.138, f: 0.14, b: 0.147, cz: -0.022, p: 2.4 },
    { y: -0.045, x: 0.159, f: 0.161, b: 0.171, cz: -0.006, p: 2.3 }, { y: 0.03, x: 0.161, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.154, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.127, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.073, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.169, earSize: 1.12,
  smile: { up: 0.008, wider: 1.02 },
  eye: { x: 0.066, size: [0.034, 0.029, 0.021], iris: [0.0235, 0.0255], open: 0.47 },
  brow: { points: [[0.027, 0.066], [0.05, 0.0705], [0.078, 0.073], [0.101, 0.068], [0.118, 0.057]], radii: [0.0072, 0.0095, 0.0085, 0.0062, 0.0022] },
  nose: { tip: [0.0255, 0.0195, 0.024], lift: 0.007, wing: [0.0215, -0.0595, 0.015, 0.017] },
  mole: { x: 0.036, y: 0.1, size: 0.0026 },
  moustache: { points: [[0.001, -0.0955], [0.014, -0.0935], [0.028, -0.096], [0.04, -0.1015], [0.048, -0.107]], radii: [0.0022, 0.0034, 0.0034, 0.0024, 0.0006] },
  hairline: [
    [0, 0.128], [0.45, 0.124], [0.78, 0.104], [0.98, 0.066], [1.12, 0.03], [1.24, -0.002], [1.36, -0.002],
    [1.46, 0.04], [1.84, 0.04], [2.0, 0], [2.25, -0.06], [2.65, -0.085], [3.2, -0.09],
  ],
  locks: lock => {
    // Short, combed across the forehead to his left, with a few loose hairs.
    const big = [0.016, 0.032, 0.034, 0.024, 0.003];
    for (const s of [-1, 1]) {
      lock('hair', [[s * 0.45, 0.19, 0.02], [s * 0.72, 0.168, 0.028], [s * 0.92, 0.13, 0.026], [s * 1.05, 0.092, 0.018], [s * 1.13, 0.05, 0.009]], big);
      lock('hair', [[s * 0.6, 0.194, 0.022], [s * 1.0, 0.182, 0.03], [s * 1.25, 0.142, 0.028], [s * 1.42, 0.096, 0.02], [s * 1.5, 0.048, 0.01]], big);
      lock('hair', [[s * 0.9, 0.195, 0.022], [s * 1.35, 0.184, 0.032], [s * 1.6, 0.142, 0.03], [s * 1.75, 0.09, 0.022], [s * 1.82, 0.04, 0.01]], big);
    }
    for (let i = 0; i < 9; i++) {
      const end = 0.72 - i * 0.18, low = 0.108 - Math.abs(end) * 0.024 + 0.006 * Math.sin(i * 2.4) - (i > 6 ? 0.018 : 0);
      lock(i % 3 === 1 ? 'streak' : 'hair', [
        [end + 0.75, 0.194, 0.024], [end + 0.5, 0.187, 0.036], [end + 0.26, 0.166, 0.036], [end + 0.08, 0.138, 0.026], [end - 0.08, low, 0.012],
      ], [0.01, 0.022, 0.025, 0.018, 0.0015], 0.6);
    }
    lock('streak', [[-0.3, 0.15, 0.026], [-0.42, 0.132, 0.026], [-0.52, 0.112, 0.02], [-0.58, 0.092, 0.014], [-0.61, 0.074, 0.009]], [0.004, 0.006, 0.005, 0.003, 0.0008]);
    for (let i = 0; i < 9; i++) {
      const a = 1.2 + i * 0.47;
      lock(i % 3 ? 'hair' : 'streak', [[a + 0.4, 0.197, 0.022], [a + 0.15, 0.19, 0.036], [a, 0.17, 0.038], [a - 0.08, 0.144, 0.032], [a - 0.1, 0.116, 0.02]], [0.008, 0.021, 0.024, 0.017, 0.0015], 0.6);
    }
    closeBack(lock, -0.09);
  },
});

// ---------- KK ----------

export const KK = makeHead({
  colors: {
    skin: '#dda780', hair: '#0f1013', iris: '#2a1a10',
    paints: { streak: '#212328', brow: '#1f1815', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#5a231f',
      ear: '#c98a69', lid: '#d29b75', nose: '#dba17a', upperLip: '#bd7767', lowerLip: '#cd8577',
    },
  },
  // Full cheeks and a soft, round jaw.
  skull: [
    { y: -0.214, x: 0.036, f: 0.038, cz: -0.06 }, { y: -0.204, x: 0.076, f: 0.074, b: 0.062, cz: -0.054, p: 2.2 },
    { y: -0.169, x: 0.118, f: 0.112, b: 0.106, cz: -0.04, p: 2.25 }, { y: -0.11, x: 0.15, f: 0.142, b: 0.15, cz: -0.02, p: 2.3 },
    { y: -0.04, x: 0.164, f: 0.162, b: 0.172, cz: -0.006, p: 2.25 }, { y: 0.03, x: 0.164, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.156, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.128, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.074, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.17,
  smile: { up: 0.012, wider: 1.08 },
  eye: { x: 0.066, size: [0.034, 0.03, 0.021], iris: [0.0235, 0.026], open: 0.46 },
  brow: { points: [[0.027, 0.066], [0.05, 0.071], [0.078, 0.074], [0.103, 0.07], [0.121, 0.059]], radii: [0.0068, 0.0092, 0.0088, 0.0066, 0.0024] },
  nose: { tip: [0.027, 0.0195, 0.0235], lift: 0.005, wing: [0.0235, -0.0595, 0.0155, 0.017] },
  hairline: [
    [0, 0.136], [0.45, 0.13], [0.75, 0.106], [0.98, 0.058], [1.12, 0.012], [1.24, -0.02], [1.36, -0.02],
    [1.46, 0.032], [1.84, 0.032], [2.0, -0.015], [2.25, -0.08], [2.65, -0.105], [3.2, -0.11],
  ],
  locks: lock => {
    // Thick and wavy, lifted off a part on his left (-x), with a full fringe that curls over to his right.
    const big = [0.018, 0.037, 0.04, 0.031, 0.004];
    lock('hair', [[-0.4, 0.188, 0.022], [0.1, 0.182, 0.044], [0.55, 0.158, 0.048], [0.9, 0.114, 0.038], [1.08, 0.06, 0.018]], big);
    lock('hair', [[-0.3, 0.194, 0.026], [0.65, 0.19, 0.05], [1.02, 0.158, 0.05], [1.24, 0.1, 0.038], [1.34, 0.03, 0.018]], big);
    lock('hair', [[0.5, 0.195, 0.028], [1.15, 0.187, 0.046], [1.42, 0.15, 0.046], [1.62, 0.094, 0.035], [1.7, 0.016, 0.016]], big);
    for (const [a, b] of [[-0.7, 0.05], [-1.0, 0.03], [-1.35, 0.016]]) {
      lock('hair', [[a * 0.7, 0.193, 0.024], [a * 0.95, 0.18, 0.044], [a - 0.16, 0.144, 0.046], [a - 0.32, 0.096, 0.036], [a - 0.38, b, 0.016]], big);
    }
    // Each strand of the fringe: where it ends, how low, and how far it stands off. The tips curl back to the middle.
    const fringe = [[0.0, 0.112, 0.05], [0.2, 0.094, 0.054], [0.4, 0.08, 0.056], [0.6, 0.07, 0.056], [0.8, 0.056, 0.054], [0.98, 0.036, 0.05], [1.14, 0.012, 0.046]];
    for (const [i, [end, low, off]] of fringe.entries()) {
      const from = end * 0.55 - 0.55;
      lock(i % 2 ? 'streak' : 'hair', [
        [from, 0.192, 0.026], [lerp(from, end, 0.4), 0.183, off], [lerp(from, end, 0.8), 0.154, off + 0.003], [end + 0.06, lerp(0.15, low, 0.6), off * 0.72], [end - 0.05, low, 0.016],
      ], [0.01, 0.025, 0.029, 0.021, 0.0015], 0.62);
    }
    // The other side of the part, with two loose strands down to the brow.
    for (const [i, [end, low]] of [[-0.6, 0.1], [-0.82, 0.07], [-1.02, 0.044], [-1.2, 0.016]].entries()) {
      lock(i % 2 ? 'hair' : 'streak', [[end * 0.62, 0.191, 0.026], [end * 0.8, 0.18, 0.046], [end * 0.98, 0.15, 0.047], [end - 0.06, lerp(0.15, low, 0.6), 0.034], [end + 0.03, low, 0.015]], [0.01, 0.024, 0.027, 0.02, 0.0015], 0.62);
    }
    lock('hair', [[-0.42, 0.166, 0.03], [-0.47, 0.142, 0.032], [-0.5, 0.118, 0.026], [-0.49, 0.094, 0.018], [-0.45, 0.076, 0.011]], [0.005, 0.009, 0.008, 0.005, 0.001]);
    // Waves over the crown.
    for (let i = 0; i < 12; i++) {
      const a = 1.1 + i * 0.36, out = 0.046 + 0.008 * Math.sin(i * 1.9);
      lock(i % 3 ? 'hair' : 'streak', [[a - 0.5, 0.197, 0.026], [a - 0.18, 0.191, out], [a + 0.04, 0.168, out + 0.004], [a + 0.1, 0.13, out - 0.006], [a - 0.02, 0.09, 0.022]], [0.01, 0.026, 0.03, 0.022, 0.002], 0.62);
    }
    closeBack(lock, -0.11);
  },
});

// ---------- SKTN ----------

export const SKTN = makeHead({
  colors: {
    skin: '#be8e6b', hair: '#0d0e11', iris: '#24170f',
    paints: { streak: '#1f2126', brow: '#1a1513', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#54201b',
      ear: '#ab7458', lid: '#b48260', nose: '#bd8966', upperLip: '#9d5d50', lowerLip: '#b06d60', moustache: '#7b553d',
    },
  },
  // Slim, with a long jaw.
  skull: [
    { y: -0.22, x: 0.034, f: 0.036, cz: -0.066 }, { y: -0.21, x: 0.066, f: 0.068, b: 0.06, cz: -0.06, p: 2.3 },
    { y: -0.174, x: 0.099, f: 0.107, b: 0.102, cz: -0.044, p: 2.4 }, { y: -0.114, x: 0.129, f: 0.139, b: 0.147, cz: -0.022, p: 2.4 },
    { y: -0.044, x: 0.149, f: 0.161, b: 0.171, cz: -0.006, p: 2.3 }, { y: 0.03, x: 0.155, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.15, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.124, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.073, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.162,
  smile: { up: 0.009, wider: 0.98 },
  eye: { x: 0.064, size: [0.0335, 0.03, 0.021], iris: [0.023, 0.0255], open: 0.47 },
  brow: { points: [[0.025, 0.062], [0.05, 0.067], [0.078, 0.069], [0.101, 0.065], [0.117, 0.055]], radii: [0.0078, 0.0106, 0.0098, 0.0072, 0.0026] },
  nose: { tip: [0.0245, 0.019, 0.023], lift: 0.006, wing: [0.0205, -0.0595, 0.0145, 0.0165] },
  moustache: { points: [[0.002, -0.0955], [0.014, -0.0935], [0.027, -0.096], [0.038, -0.101], [0.045, -0.106]], radii: [0.0016, 0.003, 0.003, 0.002, 0.0006] },
  hairline: [
    [0, 0.122], [0.45, 0.116], [0.75, 0.09], [0.95, 0.045], [1.08, 0], [1.2, -0.04], [1.34, -0.04],
    [1.46, 0.024], [1.84, 0.024], [2.0, -0.02], [2.25, -0.08], [2.65, -0.105], [3.2, -0.11],
  ],
  locks: lock => {
    // Very thick and fluffy: rounded tufts that stand well off the head all round, in rows from the hairline up.
    const tuft = (a: number, low: number, high: number, off: number, wide: number, lean: number, paint: Paint) => lock(paint, [
      [a - lean, high, off * 0.62], [a - lean * 0.55, lerp(high, low, 0.22), off], [a - lean * 0.1, lerp(high, low, 0.5), off + 0.004], [a + lean * 0.3, lerp(high, low, 0.78), off * 0.82], [a + lean * 0.25, low, off * 0.34],
    ], [wide * 0.5, wide, wide * 1.12, wide * 0.86, wide * 0.14], 0.72);
    const vary = (i: number, seed: number) => Math.sin(i * 2.399 + seed);
    const paint = (i: number): Paint => (i % 4 === 1 ? 'streak' : 'hair');
    // The front, lifted off the forehead: its edge arches high in the middle and comes down to the temples.
    for (let i = 0; i < 11; i++) {
      const a = -1.15 + i * 0.23;
      tuft(a, 0.106 - 0.05 * Math.abs(a) ** 1.6 + 0.007 * vary(i, 0.6), 0.186, 0.05 + 0.005 * vary(i, 2), 0.026, 0.24 + 0.08 * vary(i, 4), paint(i));
    }
    // The sides, over the tops of the ears.
    for (const s of [-1, 1]) for (const [i, [a, low]] of [[1.24, 0.004], [1.42, 0.02], [1.62, 0.024], [1.84, 0.01]].entries()) tuft(s * a, low, 0.17, 0.046, 0.028, s * 0.14, paint(i + (s > 0 ? 1 : 2)));
    // The top and the crown.
    for (let i = 0; i < 13; i++) tuft(i * 0.483 + 0.1, 0.122 + 0.014 * vary(i, 1), 0.196, 0.064 + 0.007 * vary(i, 3), 0.03, 0.34, paint(i + 2));
    for (let i = 0; i < 7; i++) tuft(i * 0.9 + 0.3, 0.17, 0.197, 0.066, 0.03, 0.6, paint(i));
    // The back, in two rows that come in towards the neck.
    for (let i = 0; i < 9; i++) tuft(2.0 + i * 0.285, -0.05 + 0.012 * vary(i, 2), 0.1, 0.036 + 0.003 * vary(i, 3), 0.032, 0.12, paint(i + 3));
    for (let i = 0; i < 9; i++) tuft(1.98 + i * 0.29, 0.03 + 0.012 * vary(i, 5), 0.18, 0.05 + 0.004 * vary(i, 1), 0.034, 0.14, paint(i + 1));
    closeBack(lock, -0.112);
  },
});

// ---------- ZJA ----------

export const ZJA = makeHead({
  colors: {
    skin: '#bf906c', hair: '#0f1013', iris: '#22150e',
    paints: { streak: '#212328', brow: '#1f1816', lash: '#120d0c', eye: '#fbf5ea', pupil: '#0d0908', mouth: '#5a231f',
      ear: '#af765a', lid: '#b68663', nose: '#bf8a69', upperLip: '#a06153', lowerLip: '#ba746a',
    },
  },
  // Broad cheekbones, then straight down to a narrow chin.
  skull: [
    { y: -0.217, x: 0.032, f: 0.036, cz: -0.064 }, { y: -0.207, x: 0.066, f: 0.068, b: 0.06, cz: -0.058, p: 2.25 },
    { y: -0.172, x: 0.104, f: 0.108, b: 0.103, cz: -0.042, p: 2.35 }, { y: -0.112, x: 0.14, f: 0.14, b: 0.148, cz: -0.022, p: 2.4 },
    { y: -0.042, x: 0.159, f: 0.161, b: 0.171, cz: -0.006, p: 2.35 }, { y: 0.03, x: 0.161, f: 0.168, b: 0.18, p: 2.2 },
    { y: 0.1, x: 0.154, f: 0.162, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.127, f: 0.132, b: 0.14, cz: 0.004 },
    { y: 0.19, x: 0.074, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
  ],
  ear: 0.166,
  smile: { up: 0.006, wider: 0.98 },
  eye: { x: 0.067, size: [0.0345, 0.029, 0.021], iris: [0.0235, 0.0255], open: 0.45 },
  brow: { points: [[0.026, 0.06], [0.05, 0.066], [0.078, 0.069], [0.102, 0.066], [0.119, 0.056]], radii: [0.0062, 0.0088, 0.0084, 0.0062, 0.0022] },
  nose: { tip: [0.0265, 0.02, 0.0245], lift: 0.007, wing: [0.0225, -0.0595, 0.0155, 0.017] },
  hairline: [
    [0, 0.14], [0.4, 0.132], [0.72, 0.104], [0.95, 0.056], [1.08, 0.014], [1.2, -0.02], [1.36, -0.02],
    [1.46, 0.01], [1.84, 0.01], [2.0, -0.035], [2.25, -0.09], [2.65, -0.118], [3.2, -0.122],
  ],
  locks: lock => {
    // Long and full, parted a little to his right (+x). The big side sweeps to his left, over the end of
    // the eyebrow; the other falls to his right and flicks out over the ear.
    const part = 0.14, big = [0.018, 0.037, 0.042, 0.035, 0.005];
    for (const s of [-1, 1]) {
      lock('hair', [[part + s * 0.1, 0.192, 0.022], [part + s * 0.55, 0.184, 0.042], [s * 0.98, 0.148, 0.048], [s * 1.2, 0.086, 0.042], [s * 1.27, 0.014, 0.022]], big);
      lock('hair', [[part + s * 0.3, 0.195, 0.024], [s * 1.02, 0.188, 0.046], [s * 1.36, 0.148, 0.05], [s * 1.54, 0.084, 0.044], [s * 1.6, 0.006, 0.026]], big);
      lock('hair', [[s * 0.9, 0.195, 0.026], [s * 1.45, 0.186, 0.046], [s * 1.72, 0.144, 0.048], [s * 1.86, 0.08, 0.04], [s * 1.92, 0, 0.022]], big);
    }
    // The sweep to his left: smooth strands, the innermost ending over the eyebrow.
    const sweep = [[-0.32, 0.064], [-0.48, 0.05], [-0.64, 0.044], [-0.82, 0.04], [-0.98, 0.034], [-1.14, 0.016], [-1.3, 0.002], [-1.48, -0.004]];
    for (const [i, [end, low]] of sweep.entries()) {
      const k = i / 7;
      lock(i % 3 === 1 ? 'streak' : 'hair', [
        [part - 0.03, 0.176 + k * 0.02, 0.02 + k * 0.008], [lerp(part, end, 0.42), 0.17 + k * 0.022, 0.042 + k * 0.01], [lerp(part, end, 0.82), 0.14 + k * 0.026, 0.05 + k * 0.004], [end - 0.05, lerp(0.14, low, 0.58), 0.044], [end + 0.02, low, 0.02],
      ], [0.009, 0.023, 0.028, 0.023, 0.002], 0.6);
    }
    // The other side, its tips flicking out.
    const fall = [[0.66, 0.07], [0.8, 0.05], [0.94, 0.03], [1.08, 0.014], [1.24, 0.002], [1.42, -0.004]];
    for (const [i, [end, low]] of fall.entries()) {
      const k = i / 5;
      lock(i % 3 === 1 ? 'streak' : 'hair', [
        [part + 0.03, 0.176 + k * 0.02, 0.02 + k * 0.008], [lerp(part, end, 0.45), 0.17 + k * 0.022, 0.042 + k * 0.01], [lerp(part, end, 0.88), 0.136 + k * 0.028, 0.05], [end + 0.05, lerp(0.14, low, 0.6), 0.04], [end + 0.16, low, 0.034 + k * 0.012],
      ], [0.009, 0.022, 0.027, 0.021, 0.002], 0.6);
    }
    // Loose hairs over the forehead.
    lock('hair', [[0.1, 0.17, 0.03], [0.03, 0.15, 0.034], [-0.04, 0.126, 0.028], [-0.08, 0.1, 0.019], [-0.09, 0.08, 0.011]], [0.003, 0.006, 0.0055, 0.0035, 0.0008]);
    // The back, full and layered.
    for (let i = 0; i < 9; i++) {
      const a = 1.95 + i * 0.3;
      lock(i % 3 === 1 ? 'streak' : 'hair', [[a - 0.2, 0.196, 0.026], [a - 0.08, 0.182, 0.05], [a, 0.13, 0.052], [a + 0.05, 0.066, 0.042], [a + 0.04, 0, 0.018]], [0.018, 0.034, 0.04, 0.031, 0.003], 0.6);
    }
    for (let i = 0; i < 9; i++) {
      const a = 2.02 + i * 0.28;
      lock(i % 3 === 2 ? 'streak' : 'hair', [[a, 0.08, 0.026], [a, 0.036, 0.034], [a + 0.02, -0.02, 0.032], [a + 0.04, -0.07, 0.02], [a + 0.04, -0.12 + 0.01 * Math.sin(i * 2.4), 0.007]], [0.018, 0.029, 0.032, 0.024, 0.002], 0.6);
    }
  },
});
