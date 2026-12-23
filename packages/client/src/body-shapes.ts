import * as THREE from 'three';

// Rounded shapes for modelling characters in code. Everything is in metres, y up; characters face -z.

export const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// A smooth curve through evenly spaced values, `t` from 0 to 1. Slightly tight, so outlines don't bulge past them.
export function along(values: readonly number[], t: number) {
  const last = values.length - 1;
  const s = Math.min(last - 1e-6, Math.max(0, t * last));
  const i = Math.floor(s);
  const u = s - i;
  const v = (k: number) => values[Math.min(last, Math.max(0, k))];
  const [from, to] = [(v(i + 1) - v(i - 1)) * 0.42, (v(i + 2) - v(i)) * 0.42];
  return (2 * u ** 3 - 3 * u ** 2 + 1) * v(i) + (u ** 3 - 2 * u ** 2 + u) * from + (3 * u ** 2 - 2 * u ** 3) * v(i + 1) + (u ** 3 - u ** 2) * to;
}

export function shape(positions: number[], triangles: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

// One horizontal outline: half width `x`, reach forward `f` and back `b` (as far as `f` unless given), middle (`cx`, `cz`),
// and squareness `p` (2 is an ellipse, more is boxier).
export type Ring = { y: number; x: number; f: number; b?: number; cx?: number; cz?: number; p?: number };
const columns = (rings: readonly Ring[]) => ({
  y: rings.map(r => r.y), x: rings.map(r => r.x), f: rings.map(r => r.f), b: rings.map(r => r.b ?? r.f),
  cx: rings.map(r => r.cx ?? 0), cz: rings.map(r => r.cz ?? 0), p: rings.map(r => r.p ?? 2),
});
const power = (value: number, exponent: number) => Math.sign(value) * Math.abs(value) ** exponent;

// A closed skin over outlines listed from bottom to top. `around` points per outline, `between` steps from each to the next.
export function loft(rings: readonly Ring[], around: number, between: number) {
  const c = columns(rings);
  const rows = (rings.length - 1) * between + 1;
  const positions: number[] = [];
  const triangles: number[] = [];
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const e = 2 / along(c.p, t);
    for (let k = 0; k < around; k++) {
      const angle = k / around * Math.PI * 2;
      const z = Math.sin(angle);
      positions.push(
        along(c.cx, t) + power(Math.cos(angle), e) * Math.max(along(c.x, t), 0.0005),
        along(c.y, t),
        along(c.cz, t) + power(z, e) * Math.max(along(z < 0 ? c.f : c.b, t), 0.0005),
      );
    }
  }
  for (let row = 0; row < rows - 1; row++) for (let k = 0; k < around; k++) {
    const [a, b] = [row * around + k, row * around + (k + 1) % around];
    triangles.push(a, a + around, b, b, a + around, b + around);
  }
  for (const [row, up] of [[0, false], [rows - 1, true]] as const) {
    const t = row / (rows - 1);
    const middle = positions.length / 3;
    positions.push(along(c.cx, t), along(c.y, t), along(c.cz, t));
    for (let k = 0; k < around; k++) {
      const [a, b] = [row * around + k, row * around + (k + 1) % around];
      if (up) triangles.push(a, middle, b);
      else triangles.push(a, b, middle);
    }
  }
  return shape(positions, triangles);
}

// The point on a loft at height `y`, `angle` round from the front (positive toward +x).
export function onLoft(rings: readonly Ring[], angle: number, y: number) {
  const c = columns(rings);
  let [low, high] = [0, 1];
  for (let k = 0; k < 24; k++) {
    const middle = (low + high) / 2;
    if (along(c.y, middle) < y) low = middle;
    else high = middle;
  }
  const e = 2 / along(c.p, low);
  const z = -Math.cos(angle);
  return at(along(c.cx, low) + power(Math.sin(angle), e) * along(c.x, low), y,
    along(c.cz, low) + power(z, e) * along(z < 0 ? c.f : c.b, low));
}

type Tube = { around?: number; steps?: number; flat?: number; up?: THREE.Vector3 };
// A tube along `points`, as thick as `radii` say, with rounded ends. `flat` scales its thickness along `up`.
export function tube(points: THREE.Vector3[], radii: readonly number[], { around = 6, steps = 8, flat = 1, up = at(0, 0, 1) }: Tube = {}) {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const triangles: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const direction = curve.getTangent(t);
    const side = direction.clone().cross(up).normalize();
    const out = side.clone().cross(direction).normalize();
    for (let k = 0; k < around; k++) {
      const angle = k / around * Math.PI * 2;
      const r = along(radii, t);
      const { x, y, z } = curve.getPoint(t).addScaledVector(side, Math.cos(angle) * r).addScaledVector(out, Math.sin(angle) * r * flat);
      positions.push(x, y, z);
    }
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < around; k++) {
    const [a, b] = [i * around + k, i * around + (k + 1) % around];
    triangles.push(a, a + around, b, b, a + around, b + around);
  }
  for (const end of [0, 1]) {
    const tip = curve.getPoint(end).addScaledVector(curve.getTangent(end), (end ? 0.75 : -0.75) * along(radii, end));
    const middle = positions.length / 3;
    positions.push(tip.x, tip.y, tip.z);
    for (let k = 0; k < around; k++) {
      const [a, b] = [end * steps * around + k, end * steps * around + (k + 1) % around];
      if (end) triangles.push(a, middle, b);
      else triangles.push(a, b, middle);
    }
  }
  return shape(positions, triangles);
}

export function ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, around = 12, rows = 8) {
  const geometry = new THREE.SphereGeometry(1, around, rows).scale(rx, ry, rz).translate(x, y, z);
  geometry.deleteAttribute('uv');
  return geometry;
}

// A grid of points `place(u, v)` (each 0 to 1), its front on the side where u runs right and v runs up.
export function sheet(place: (u: number, v: number) => THREE.Vector3, across: number, rows: number, flip = false) {
  const positions: number[] = [];
  const triangles: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= across; i++) {
    const { x, y, z } = place(i / across, j / rows);
    positions.push(x, y, z);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) {
    const a = j * (across + 1) + i;
    const [b, c, d] = [a + 1, a + across + 1, a + across + 2];
    if (flip) triangles.push(a, c, b, b, c, d);
    else triangles.push(a, b, c, b, d, c);
  }
  return shape(positions, triangles);
}

// Finds where a straight line into `geometry` first meets it, for laying details on a surface.
export function surfaceOf(geometry: THREE.BufferGeometry) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const hit = (from: THREE.Vector3, direction: THREE.Vector3) => {
    ray.set(from, direction);
    const found = ray.intersectObject(mesh)[0];
    if (!found) throw new Error(`Nothing to lay a detail on at ${from.toArray().map(v => v.toFixed(3)).join(', ')}.`);
    return found.point;
  };
  return {
    front: (x: number, y: number) => hit(at(x, y, -2), at(0, 0, 1)).z,
    back: (x: number, y: number) => hit(at(x, y, 2), at(0, 0, -1)).z,
    side: (side: number, y: number, z: number) => hit(at(side * 2, y, z), at(-side, 0, 0)).x,
    top: (x: number, z: number) => hit(at(x, 2, z), at(0, -1, 0)).y,
  };
}
