import * as THREE from 'three';
import { at, ball, sheet, tube } from './body-shapes';
import { piece } from './pieces';
import type { Glasses, Paint } from './pieces';

// The glasses a character can wear, set on the face. His right is +x, his left -x.

type Point = readonly number[];
// Where the glasses' front is at a height and distance from the middle: curved back a little round the face.
const lensAt = (x: number, y: number, z = -0.194) => at(x, y, z + x * x * 1.6 - y * 0.12);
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
// Another lens: rounder, and wider at the top than at the bottom. TZ wears it in dark brown.
const PANTO: readonly Point[] = [
  [74, 176], [88, 134], [130, 112], [238, 105], [345, 111], [392, 132], [410, 172], [404, 238], [378, 304],
  [330, 354], [250, 378], [172, 358], [118, 310], [86, 244],
];
const lensEdge = (s: number, points: number, lens: readonly Point[] = LENS) => new THREE.CatmullRomCurve3(drawn(lens, s).map(({ x, y }) => at(x, y, 0)), true, 'centripetal')
  .getPoints(points).slice(0, -1).map(({ x, y }) => new THREE.Vector2(x, y));

// Thick square glasses with two silver dots at each outer edge. AKMK wears them in black.
const square = (tint: Paint, lens: readonly Point[] = LENS): Glasses => ({
  dark: tint === 'darkLens',
  frame: piece(put => {
    // Extruded shapes have no index, so nothing merged with them may have one.
    const loose = (geometry: THREE.BufferGeometry) => geometry.toNonIndexed();
    const solid = (shape: THREE.Shape) => put('frame', bend(new THREE.ExtrudeGeometry(shape, {
      depth: 0.0045, bevelEnabled: true, bevelThickness: 0.0013, bevelSize: 0.0011, bevelOffset: -0.0011, bevelSegments: 3,
    }), 0.003));
    for (const s of [-1, 1]) {
      // The rim is equally thick all round: its outside is the lens's edge moved straight out by one distance.
      const inside = lensEdge(s, 120, lens);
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
    for (const s of [-1, 1]) put(tint, bend(new THREE.ShapeGeometry(new THREE.Shape(lensEdge(s, 60, lens)))));
  }),
});

// A wire along `points`, the same thickness all the way.
const wire = (points: THREE.Vector3[], thick: number, steps: number) => tube(points, [thick, thick], { around: 10, steps });

// Thin metal glasses: straight along the top, fullest low on the outside, cut away beside the nose, with two bars.
const aviator = (): Glasses => {
  const front = (x: number, y: number) => lensAt(x, y, -0.196);
  const edge = new THREE.CatmullRomCurve3([
    [0.0175, 0.012], [0.024, 0.0275], [0.042, 0.0345], [0.068, 0.0355], [0.096, 0.0335], [0.114, 0.0235], [0.1185, 0.004],
    [0.115, -0.019], [0.101, -0.0385], [0.077, -0.0465], [0.051, -0.043], [0.032, -0.029], [0.021, -0.008],
  ].map(([x, y]) => at(x, y, 0)), true, 'centripetal');
  const rim = (s: number, turn: number) => {
    const { x, y } = edge.getPoint(((0.42 - turn) % 1 + 1) % 1);
    return front(s * x, y);
  };
  return {
    frame: piece(put => {
      for (const s of [-1, 1]) {
        put('frame', wire(Array.from({ length: 49 }, (_, i) => rim(s, i / 48)), 0.0023, 96));
        put('frame', wire([front(s * 0.1165, 0.0165), at(s * 0.13, 0.0175, -0.169), at(s * 0.1375, 0.0175, -0.158), at(s * 0.1405, 0.0175, -0.136)], 0.003, 16));
        put('frame', wire([at(s * 0.14, 0.0175, -0.142), at(s * 0.155, 0.018, -0.086), at(s * 0.168, 0.018, -0.026), at(s * 0.171, 0.01, 0.008)], 0.0033, 14));
        put('frame', wire([front(s * 0.0185, -0.004), at(s * 0.0155, -0.011, -0.193), at(s * 0.0165, -0.017, -0.186)], 0.0013, 6));
        put('lens', ball(s * 0.0165, -0.019, -0.184, 0.003, 0.0065, 0.004, 8, 6));
      }
      put('frame', wire([-0.058, -0.03, 0, 0.03, 0.058].map(x => front(x, 0.0345 + 0.0025 * (1 - (x / 0.058) ** 2))), 0.0021, 16));
      put('frame', wire([-0.0175, -0.009, 0, 0.009, 0.0175].map(x => front(x, 0.0115 + 0.005 * (1 - (x / 0.0175) ** 2))), 0.0023, 12));
    }),
    lenses: piece(put => {
      for (const s of [-1, 1]) put('lens', sheet((u, v) => front(s * 0.068, -0.005).lerp(rim(s, u), v), 28, 3, true));
    }),
  };
};

const round = (): Glasses => {
  const front = (x: number, y: number) => lensAt(x, y, -0.196);
  const circle = (s: number, size: number, turn: number) => {
    const angle = turn * Math.PI * 2;
    return front(s * 0.067 + Math.cos(angle) * size, 0.008 + Math.sin(angle) * size * 1.02);
  };
  return {
    frame: piece(put => {
      for (const s of [-1, 1]) {
        put('frame', wire(Array.from({ length: 33 }, (_, i) => circle(s, 0.045, i / 32)), 0.0036, 64));
        const arm = [[0.112, 0.014, -0.176], [0.125, 0.018, -0.165], [0.139, 0.02, -0.136], [0.157, 0.02, -0.079], [0.171, 0.018, -0.024], [0.175, 0.008, 0.01]];
        put('frame', wire(arm.map(([x, y, z]) => at(s * x, y, z)), 0.0036, 20));
      }
      put('frame', wire([[-0.0235, 0.014], [-0.01, 0.021], [0.01, 0.021], [0.0235, 0.014]].map(([x, y]) => front(x, y)), 0.0034, 12));
    }),
    lenses: piece(put => {
      for (const s of [-1, 1]) put('lens', sheet((u, v) => front(s * 0.067, 0.008).lerp(circle(s, 0.0445, -u), v), 40, 2, true));
    }),
  };
};

export const GLASSES = {
  Square: () => square('lens'),
  Aviator: aviator,
  Round: round,
  Classic: () => square('lens', PANTO),
  Sunglasses: () => square('darkLens'),
} as const;
