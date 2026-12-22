import * as THREE from 'three';
import { at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { piece } from './pieces';
import type { Head, Paint } from './pieces';

// Characters modelled on real people. Only the head differs from the default character.
// Both heads are made the same way from different measurements. His right is +x, his left -x.

const { lerp, smoothstep } = THREE.MathUtils;
type Point = readonly number[];
// Lays a lock of hair on the head. Each point is an angle round from the front (towards his right), a height, and how far
// it stands off the skull.
type Lock = (paint: Paint, points: readonly Point[], radii: readonly number[], flat?: number) => void;

type Design = {
  colors: Head['colors'];
  skull: readonly Ring[];
  // How far out the ears are.
  ear: number;
  eye: { x: number; size: [number, number, number]; iris: [number, number]; open: number };
  // The right eyebrow from the nose outwards.
  brow: { points: readonly Point[]; radii: readonly number[] };
  nose: { tip: [number, number, number]; lift: number; wing: [number, number, number, number] };
  mole: { x: number; y: number; size: number };
  // The hairline's height at each angle from the forehead, past the ear, to the nape.
  hairline: readonly Point[];
  locks: (lock: Lock) => void;
  glasses?: Head['glasses'];
};

function makeHead(design: Design): Head {
  const { skull } = design;
  const head = () => piece(put => {
    put('skin', loft(skull, 28, 3));
    for (const s of [-1, 1]) {
      put('skin', ball(s * design.ear, -0.012, 0.012, 0.021, 0.046, 0.031));
      put('ear', ball(s * (design.ear + 0.013), -0.009, 0.004, 0.0095, 0.028, 0.018, 10, 6));
    }
  });

  const face = () => piece(put => {
    const { front } = surfaceOf(loft(skull, 28, 3));
    const on = (x: number, y: number, lift: number) => at(x, y, front(x, y) - lift);
    const { eye, brow, nose, mole } = design;
    const [rx, ry, rz] = eye.size;
    for (const s of [-1, 1]) {
      // An almond eye: an eyeball between a heavy upper lid and a soft lower one, the outer corner a little higher. It is
      // made round its own middle, then turned and set into the head. `u` runs across it from -1 to 1.
      const set = new THREE.Matrix4().makeRotationY(s * -0.3).multiply(new THREE.Matrix4().makeRotationZ(s * 0.07)).setPosition(on(s * eye.x, 0.008, -0.011));
      const over = (u: number, y: number, size: number) =>
        at(u * rx * size, y * size, -rz * size * Math.sqrt(Math.max(0, 1 - u * u - (y / ry) ** 2)));
      const edge = (u: number) => ry * Math.sqrt(Math.max(0, 1 - u * u)) * 0.995;
      const upper = (u: number) => ry * (eye.open * (1 - u * u) - 0.02);
      const lower = (u: number) => -ry * 0.62 * (1 - u * u);
      const across = (a: number) => (a * 2 - 1) * 0.985;
      const lashes = [0.0026, 0.0046, 0.0044, 0.004, 0.0032, 0.0018];
      const parts: [Paint, THREE.BufferGeometry][] = [
        ['eye', ball(0, 0, 0, rx, ry, rz, 20, 12)],
        ['iris', ball(0, -0.001, -0.0105, ...eye.iris, 0.0135, 24, 14)],
        ['pupil', ball(0, -0.001, -0.0172, 0.0145, 0.0165, 0.009, 20, 12)],
        ['glint', ball(-0.0075, 0.006, -0.0254, 0.0048, 0.0052, 0.0025, 10, 6)],
        ['lid', sheet((a, b) => over(across(a), lerp(upper(across(a)), edge(across(a)), b), 1.27), 16, 5, true)],
        ['lid', sheet((a, b) => over(across(a), lerp(-edge(across(a)), lower(across(a)), b), 1.2), 16, 5, true)],
        ['lash', tube([-0.97, -0.6, -0.2, 0.2, 0.6, 0.97].map(u => over(u, upper(u), 1.29)), s > 0 ? [...lashes].reverse() : lashes, { steps: 14 })],
      ];
      for (const [paint, geometry] of parts) put(paint, geometry.applyMatrix4(set));
      put('brow', tube(brow.points.map(([x, y]) => on(s * x, y, 0.003)), brow.radii, { around: 8, steps: 12, flat: 0.75 }));
    }
    const bridge = front(0, -0.055);
    put('nose', ball(0, -0.056, bridge - nose.lift, ...nose.tip), ball(0, -0.028, bridge + 0.0045, 0.0135, 0.036, 0.0125));
    const [wingX, wingY, wingWidth, wingDepth] = nose.wing;
    for (const s of [-1, 1]) put('nose', ball(s * wingX, wingY, bridge + 0.001, wingWidth, 0.0125, wingDepth));
    // Full lips with a small, calm smile, dipping in the middle of the upper one.
    const lips = (above: number, width: number, lift: number) => [-1, -0.6, -0.22, 0, 0.22, 0.6, 1].map(t =>
      on(t * width, -0.119 + t * t * 0.009 + above * (1 - t * t) - (t === 0 && above > 0 ? 0.0018 : 0), lift));
    put('upperLip', tube(lips(0.0046, 0.044, 0.0005), [0.002, 0.0046, 0.0058, 0.0055, 0.0058, 0.0046, 0.002], { around: 8, steps: 16, flat: 0.95 }));
    put('lowerLip', tube(lips(-0.0064, 0.04, 0.001), [0.002, 0.0058, 0.0072, 0.0075, 0.0072, 0.0058, 0.002], { around: 8, steps: 16, flat: 0.95 }));
    put('mouth', tube(lips(-0.0008, 0.049, 0.005), [0.0014, 0.0022, 0.0024, 0.0024, 0.0024, 0.0022, 0.0014], { steps: 16 }));
    put('mole', ball(mole.x, mole.y, front(mole.x, mole.y), mole.size, mole.size, mole.size * 0.75, 8, 6));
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
  return { colors: design.colors, head, face, hair, glasses: design.glasses };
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

// Where the glasses' front is at a height and distance from the middle: curved back a little round the face.
const lensAt = (x: number, y: number) => at(x, y, -0.194 + x * x * 1.6 - y * 0.12);
const bend = (geometry: THREE.BufferGeometry, forward = 0) => {
  const place = geometry.attributes.position;
  for (let i = 0; i < place.count; i++) place.setZ(i, place.getZ(i) + lensAt(place.getX(i), place.getY(i)).z - forward);
  geometry.deleteAttribute('uv');
  return geometry;
};
// The edge of his left lens and its bridge, as drawn: 479 units are half the glasses' width, and y runs down.
const UNIT = 0.131 / 479;
const RIM_WIDTH = 23 * UNIT;
const drawn = (points: readonly Point[], s = 1) => points.map(([x, y]) => new THREE.Vector2(s * x * UNIT, (232 - y) * UNIT));
const LENS = [
  [72, 134], [92, 114], [135, 110], [240, 109], [350, 112], [405, 117], [420, 134], [418, 190], [408, 260],
  [388, 325], [358, 364], [310, 379], [240, 382], [170, 375], [130, 348], [104, 296], [84, 226], [71, 166],
];
const BRIDGE = [[-60, 144], [-30, 139], [0, 137], [30, 139], [60, 144], [60, 167], [30, 162], [0, 160], [-30, 162], [-60, 167]];
const lensEdge = (s: number, points: number) => new THREE.CatmullRomCurve3(drawn(LENS, s).map(({ x, y }) => at(x, y, 0)), true, 'centripetal')
  .getPoints(points).slice(0, -1).map(({ x, y }) => new THREE.Vector2(x, y));

// Thick black square glasses with two silver dots at each outer edge.
const glasses = () => ({
  frame: piece(put => {
    // Extruded shapes have no index, so nothing merged with them may have one.
    const loose = (geometry: THREE.BufferGeometry) => geometry.toNonIndexed();
    const solid = (shape: THREE.Shape) => put('frame', bend(new THREE.ExtrudeGeometry(shape, {
      depth: 0.0045, bevelEnabled: true, bevelThickness: 0.0013, bevelSize: 0.0011, bevelOffset: -0.0011, bevelSegments: 3,
    }), 0.003));
    for (const s of [-1, 1]) {
      // The rim is equally thick all round: its outside is the lens's edge moved straight out by one distance.
      const inside = lensEdge(s, 120);
      const turn = Math.sign(THREE.ShapeUtils.area(inside));
      const rim = new THREE.Shape(inside.map((point, i) => {
        const way = inside[(i + 1) % inside.length].clone().sub(inside.at(i - 1)!).normalize();
        return new THREE.Vector2(point.x + way.y * turn * RIM_WIDTH, point.y - way.x * turn * RIM_WIDTH);
      }));
      rim.holes.push(new THREE.Path(inside));
      solid(rim);
      // The arms, back over the ears.
      const arm = [[0.1205, 0.0245, -0.1685], [0.1295, 0.0245, -0.164], [0.139, 0.024, -0.136], [0.157, 0.022, -0.079], [0.169, 0.019, -0.024], [0.172, 0.008, 0.01]];
      put('frame', loose(tube(arm.map(([x, y, z]) => at(s * x, y, z)), [0.0062, 0.0066, 0.0064, 0.0058, 0.0052, 0.004],
        { around: 10, steps: 20, flat: 0.45, up: at(s, 0, 0) })));
      for (const { x, y } of drawn([[431, 140], [431, 158]], s)) put('metal', loose(ball(x, y, lensAt(x, y).z - 0.0043, 0.0012, 0.0012, 0.0006, 10, 6)));
    }
    solid(new THREE.Shape(drawn(BRIDGE)));
  }),
  lenses: piece(put => {
    for (const s of [-1, 1]) put('lens', bend(new THREE.ShapeGeometry(new THREE.Shape(lensEdge(s, 60)))));
  }),
});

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
  glasses,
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
