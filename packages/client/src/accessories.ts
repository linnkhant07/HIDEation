import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { at, ball, loft, onLoft, shape, sheet, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import type { Accessory, PlayerLook } from '@hop/shared';
import { CLOTH_WHITE } from './pieces';
import type { Paint, Palette, Piece } from './pieces';

// What can be worn besides clothes and glasses: hats, masks, things round the neck, gloves and things on the wrists. The
// names and their usual colors are in looks.ts (shared). Everything is laid on the shapes under it, so it fits any face.
// Metres; the wearer's right is +x and the front is -z. Nothing here may reach the name tag, whose top is 1.13 m up, or
// stick out of the space under a desk (tests/accessories.test.ts).

type G = THREE.BufferGeometry;
type V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;

// A part's color: always the same, or made from the one the player chose.
type Tint = string | ((chosen: string) => string);
type Part = [G, Tint];
const own: Tint = chosen => chosen;
const shade = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;
const dark = (tint: Tint, by = 0.7): Tint => (typeof tint === 'string' ? shade(tint, by) : chosen => shade(tint(chosen), by));
// `then` where the chosen color is `is` and would hide the detail.
const when = (is: string, then: string, otherwise: string): Tint => chosen => (chosen === is ? then : otherwise);

const P = Math.PI, GOLD = '#e0a93a', TILT = 0.12;
const ringPath = (n: number, f: (a: number) => V) => Array.from({ length: n + 1 }, (_, i) => f(i / n * P * 2));
const torus = (r: number, t: number, z = r) => new THREE.TorusGeometry(1, t / r, 10, 40).rotateX(P / 2).scale(r, r, z);
// ---------- Hats ----------
const HATS: Record<string, readonly Ring[]> = {
  Cap: [{ y: 0.08, x: 0.198, f: 0.2, b: 0.21 }, { y: 0.09, x: 0.202, f: 0.204, b: 0.214 }, { y: 0.135, x: 0.196, f: 0.2, b: 0.208 }, { y: 0.185, x: 0.166, f: 0.172, b: 0.176 }, { y: 0.222, x: 0.112, f: 0.115, b: 0.118 }, { y: 0.238, x: 0.055, f: 0.055 }, { y: 0.241, x: 0.008, f: 0.008 }],
  Beanie: [{ y: 0.075, x: 0.198, f: 0.2, b: 0.21 }, { y: 0.09, x: 0.203, f: 0.205, b: 0.215 }, { y: 0.14, x: 0.202, f: 0.204, b: 0.214 }, { y: 0.195, x: 0.172, f: 0.173, b: 0.185 }, { y: 0.23, x: 0.118, f: 0.118, b: 0.13 }, { y: 0.245, x: 0.06, f: 0.06, b: 0.07 }, { y: 0.249, x: 0.008, f: 0.008 }],
  Bucket: [{ y: 0.08, x: 0.204, f: 0.206, b: 0.216 }, { y: 0.1, x: 0.204, f: 0.206, b: 0.216 }, { y: 0.17, x: 0.184, f: 0.186, b: 0.194 }, { y: 0.228, x: 0.166, f: 0.168, b: 0.174 }, { y: 0.24, x: 0.152, f: 0.154, b: 0.16 }, { y: 0.243, x: 0.08, f: 0.08 }, { y: 0.244, x: 0.008, f: 0.008 }],
  Beret: [{ y: 0.095, x: 0.194, f: 0.196, b: 0.206 }, { y: 0.115, x: 0.198, f: 0.2, b: 0.21 }, { y: 0.14, x: 0.232, f: 0.215, b: 0.232, cx: 0.018 }, { y: 0.178, x: 0.235, f: 0.215, b: 0.235, cx: 0.026 }, { y: 0.212, x: 0.18, f: 0.17, b: 0.18, cx: 0.024 }, { y: 0.23, x: 0.09, f: 0.09, cx: 0.018 }, { y: 0.233, x: 0.008, f: 0.008, cx: 0.018 }],
  'Top hat': [{ y: 0.085, x: 0.2, f: 0.202, b: 0.212 }, { y: 0.1, x: 0.2, f: 0.202, b: 0.212 }, { y: 0.17, x: 0.186, f: 0.188, b: 0.196 }, { y: 0.23, x: 0.186, f: 0.188, b: 0.194 }, { y: 0.288, x: 0.198, f: 0.2, b: 0.206 }, { y: 0.298, x: 0.188, f: 0.19, b: 0.196 }, { y: 0.299, x: 0.1, f: 0.1 }, { y: 0.3, x: 0.008, f: 0.008 }],
  Deerstalker: [{ y: 0.08, x: 0.198, f: 0.2, b: 0.21 }, { y: 0.09, x: 0.202, f: 0.204, b: 0.214 }, { y: 0.135, x: 0.196, f: 0.2, b: 0.208 }, { y: 0.185, x: 0.166, f: 0.172, b: 0.176 }, { y: 0.218, x: 0.112, f: 0.115, b: 0.118 }, { y: 0.23, x: 0.055, f: 0.055 }, { y: 0.232, x: 0.008, f: 0.008 }],
  Crown: [{ y: 0.088, x: 0.196, f: 0.192, b: 0.206 }, { y: 0.17, x: 0.196, f: 0.196, b: 0.206 }, { y: 0.27, x: 0.216, f: 0.216, b: 0.226 }],
  Grasshopper: [{ y: -0.15, x: 0.205, f: 0.17, b: 0.205 }, { y: -0.08, x: 0.238, f: 0.21, b: 0.238 }, { y: 0.02, x: 0.25, f: 0.228, b: 0.25 }, { y: 0.12, x: 0.245, f: 0.23, b: 0.25 }, { y: 0.2, x: 0.205, f: 0.2, b: 0.215 }, { y: 0.25, x: 0.135, f: 0.135, b: 0.145 }, { y: 0.272, x: 0.06, f: 0.06 }, { y: 0.275, x: 0.008, f: 0.008 }],
  Giraffe: [{ y: -0.25, x: 0.17, f: 0.155, b: 0.175 }, { y: -0.18, x: 0.192, f: 0.188, b: 0.202 }, { y: -0.05, x: 0.215, f: 0.209, b: 0.224 }, { y: 0.05, x: 0.212, f: 0.207, b: 0.222 }, { y: 0.13, x: 0.19, f: 0.188, b: 0.2 }, { y: 0.19, x: 0.152, f: 0.15, b: 0.158 }, { y: 0.235, x: 0.112, f: 0.11, b: 0.115 }, { y: 0.265, x: 0.085, f: 0.084 }, { y: 0.285, x: 0.04, f: 0.04 }, { y: 0.288, x: 0.008, f: 0.008 }],
  Headband: [{ y: 0.06, x: 0.196, f: 0.192, b: 0.206 }, { y: 0.17, x: 0.18, f: 0.178, b: 0.19 }],
};
// Plush hoods over the whole head, with the face looking out. What stands up on one is a part of its own that bends at
// `pivot`, so it stays upright when the head tips.
export const HOODS: Record<string, { pivot: number }> = { Grasshopper: { pivot: 0.25 }, Giraffe: { pivot: 0.23 } };
const curve = (y: number, middle: number, high: number, wide: number) => { const k = (y - middle) / high; return k >= 1 ? 0 : wide * Math.sqrt(1 - Math.min(1, k * k)); };
function hood(kind: string, opening: (y: number) => number, edge: readonly number[], color: Tint): Part[] {
  const r = HATS[kind], low = r[0].y, high = r[r.length - 1].y, on = (a: number, y: number) => onLoft(r, a, y), [bottom, top] = [edge[0], edge[edge.length - 1]];
  const rows = [...new Set([...(bottom > low ? [low, (low + bottom) / 2] : []), ...edge, ...Array.from({ length: 16 }, (_, i) => top + (high - top) * Math.sin((i + 1) / 16 * P / 2))])];
  const cloth = sheet((u, v) => { const y = rows[Math.round(v * (rows.length - 1))], a = opening(y); return on(a + (P * 2 - 2 * a) * u, y); }, 72, rows.length - 1, true);
  const round = [...edge.map(y => [opening(y), y]), ...edge.slice(0, -1).reverse().map(y => [-opening(y), y])];
  const path = round.map(([a, y]) => on(a, y)), rim = new THREE.CatmullRomCurve3(path);
  const lining = sheet((u, v) => { const p = rim.getPointAt(u), k = 1 - 0.2 * v; return at(p.x * k, p.y, p.z * k); }, 90, 3);
  const hem = tube(Array.from({ length: 31 }, (_, i) => { const a = opening(low); return on(a + (P * 2 - 2 * a) * i / 30, low); }), [0.013, 0.013], { around: 8, steps: 70 });
  return [[cloth, color], [lining, dark(color, 0.6)], [tube(path, [0.0125, 0.0125], { around: 8, steps: 110 }), dark(color, 0.92)], [hem, dark(color, 0.92)]];
}
// Little shiny squares: every facet is one of four silvers.
function sequins(g: G): Part[] {
  const { array } = g.attributes.position, index = g.index!.array, silver = ['#ffffff', '#cfd5dc', '#a4acb7', '#7c8490'], made = silver.map(() => [] as number[]);
  for (let i = 0; i < index.length; i += 6) { const to = made[Math.floor(((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 4)]; for (let k = i; k < Math.min(i + 6, index.length); k++) to.push(...Array.from(array.slice(index[k] * 3, index[k] * 3 + 3))); }
  return made.map((p, i) => [shape(p, p.slice(0, p.length / 3).map((_, k) => k)), silver[i]]);
}
const blob = (x: number, y: number, z: number, rx: number, ry: number, rz: number, tx = 0, tz = 0) => ball(0, 0, 0, rx, ry, rz, 28, 18).rotateX(tx).rotateZ(tz).translate(x, y, z);
function hooded(kind: string, color: Tint): Part[] {
  const steps = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);
  if (kind === 'Grasshopper') {
    const opening = (y: number) => (y < -0.01 ? 0.86 : curve(y, -0.01, 0.122, 0.86));
    const parts = hood(kind, opening, [...steps(-0.15, -0.02, 6), ...steps(0, P / 2, 14).map(t => -0.01 + 0.122 * Math.sin(t))], color);
    const strap = tube([[0.17, -0.135, -0.115], [0.136, -0.19, -0.095], [0.066, -0.226, -0.075], [0, -0.236, -0.072], [-0.066, -0.226, -0.075], [-0.136, -0.19, -0.095], [-0.17, -0.135, -0.115]].map(([x, y, z]) => at(x, y, z)), [0.017, 0.017], { around: 10, steps: 50, flat: 0.55 });
    parts.push([strap, dark(color, 0.9)], [blob(0, 0.166, -0.185, 0.158, 0.062, 0.082, -0.35), color], [blob(0, 0.228, -0.1, 0.12, 0.052, 0.1, -0.5), dark(color, 0.95)]);
    for (const s of [-1, 1]) parts.push(...sequins(ball(0, 0, 0, 0.083, 0.088, 0.083, 44, 30).translate(s * 0.203, 0.2, -0.062)));
    return parts;
  }
  const parts = hood(kind, y => curve(y, -0.045, 0.158, 0.78), steps(-P / 2, P / 2, 30).map(t => -0.045 + 0.158 * Math.sin(t)), color);
  const spot = (a: number, y: number, size: number) => sheet((u, v) => { const t = u * P * 2, k = size * v * (1 + 0.14 * Math.sin(t * 3 + a * 5)); const p = onLoft(HATS.Giraffe, a + Math.cos(t) * k / 0.21, y + Math.sin(t) * k * 1.15); return p.multiply(at(1.014, 1, 1.014)); }, 22, 4);
  parts.push([mergeGeometries([[1.45, 0.02, 0.05], [-1.3, 0.1, 0.045], [1.9, -0.13, 0.045], [-1.75, -0.08, 0.055], [2.6, 0.06, 0.055], [-2.55, 0.1, 0.045], [3.1, -0.1, 0.055], [-2.4, -0.15, 0.04], [0.75, 0.155, 0.03], [-0.45, 0.16, 0.028]].map(([a, y, r]) => spot(a, y, r))), dark(color, 0.42)]);
  return parts;
}
// What stands up on a hood, measured from the middle of the head like the rest.
function standing(kind: string, color: Tint): Part[] {
  if (kind === 'Grasshopper') return [-1, 1].flatMap(s => sequins(tube([[0.05, 0.239, -0.03], [0.058, 0.331, -0.042], [0.076, 0.431, -0.045], [0.106, 0.531, -0.03], [0.15, 0.619, 0.005], [0.2, 0.681, 0.05], [0.236, 0.709, 0.085]].map(([x, y, z]) => at(s * x, y, z)), [0.026, 0.0245, 0.0225, 0.0205, 0.0175, 0.0125, 0.0045], { around: 14, steps: 72 })));
  // `up` is how much longer than fits through a door.
  const up = 0.27;
  const neck: Ring[] = [{ y: 0.185, x: 0.07, f: 0.07 }, { y: 0.2, x: 0.134, f: 0.131, b: 0.138 }, { y: 0.24, x: 0.1095, f: 0.1075, b: 0.1125 }, { y: 0.29, x: 0.081, f: 0.08, b: 0.084 }, { y: 0.35 + up * 0.5, x: 0.069, f: 0.068, b: 0.072 }, { y: 0.44 + up, x: 0.06, f: 0.06, b: 0.064 }, { y: 0.475 + up, x: 0.03, f: 0.03 }];
  const face: Part[] = [[blob(0, 0.482, -0.024, 0.08, 0.063, 0.088), color], [blob(0, 0.452, -0.122, 0.053, 0.043, 0.088, -0.42), color], [blob(0, 0.428, -0.186, 0.04, 0.03, 0.036, -0.3), dark(color, 0.5)]];
  for (const s of [-1, 1]) face.push(
    [blob(s * 0.04, 0.506, -0.092, 0.0245, 0.0275, 0.019), '#ffffff'], [blob(s * 0.038, 0.503, -0.1075, 0.0115, 0.014, 0.0065), '#15130f'],
    [tube([0, 1, 2, 3, 4].map(i => { const t = -0.75 + i * 0.375; return at(s * 0.0415 + Math.sin(t) * 0.028, 0.506 + Math.cos(t) * 0.0305, -0.1 + Math.abs(t) * 0.006); }), [0.0036, 0.0052, 0.0036], { steps: 12 }), '#15130f'],
    [blob(s * 0.13, 0.506, 0.0, 0.074, 0.032, 0.017, 0, s * 0.2), color], [blob(s * 0.135, 0.5065, -0.007, 0.052, 0.02, 0.0142, 0, s * 0.2), dark(color, 0.62)],
    [tube([at(s * 0.032, 0.52, -0.008), at(s * 0.038, 0.55, -0.006), at(s * 0.042, 0.577, -0.005)], [0.0145, 0.0125, 0.0125], { around: 12 }), color], [ball(s * 0.043, 0.581, -0.005, 0.021, 0.019, 0.021, 18, 12), dark(color, 0.78)],
    [blob(s * 0.015, 0.4365, -0.2195, 0.006, 0.006, 0.004), '#3a1c0c']);
  const long = up + 0.15, marks = Array.from({ length: up ? 11 : 6 }, (_, i) => [i * 2.4 + 0.5, 0.275 + long * (i + 0.5) / (up ? 11 : 6), i % 2 ? 0.02 : 0.025]);
  const parts: Part[] = [[loft(neck, 32, 4), color], [mergeGeometries(marks.map(([a, y, r]) => sheet((u, v) => { const t = u * P * 2, k = r * v; return onLoft(neck, a + Math.cos(t) * k / 0.072, y + Math.sin(t) * k * 1.25).multiply(at(1.025, 1, 1.025)); }, 20, 3))), dark(color, 0.42)]];
  for (const [g] of face) g.translate(0, up, 0);
  return [...parts, ...face];
}
export function hatTop(kind: string): Worn | undefined {
  if (!HOODS[kind]) return;
  const parts = standing(kind, own);
  for (const [g] of parts) g.translate(0, -HOODS[kind].pivot, 0);
  return whole(parts);
}
// Hair pressed inside a hat, whatever the style.
export function hairUnder(hair: Piece, hat: PlayerLook['hat']): Piece {
  const rings = HATS[hat];
  if (!rings) return hair;
  const hooded = !!HOODS[hat], tilt = hooded ? 0 : TILT;
  const geometry = hair.geometry.clone().rotateX(-tilt);
  const place = geometry.attributes.position;
  const band = hat === 'Headband';
  const low = rings[0].y;
  const top = rings[rings.length - 1].y;
  for (let i = 0; i < place.count; i++) {
    let [x, y, z] = [place.getX(i), place.getY(i), place.getZ(i)];
    if (hooded) y = Math.max(y, low + 0.05);
    if (band ? Math.abs(y - 0.115) > 0.03 : y < low - 0.03) continue;
    if (!band) y = Math.min(y, top - 0.012);
    const edge = onLoft(rings, Math.atan2(x, -z), Math.max(y, low + 0.001));
    const far = Math.hypot(x, z);
    const most = Math.hypot(edge.x, edge.z) - (hooded ? 0.022 : 0.009);
    const press = hooded ? 1 : band ? smoothstep(0.03 - Math.abs(y - 0.115), 0, 0.012) : smoothstep(y, low - 0.03, low - 0.004);
    if (far > most) {
      const scale = lerp(1, most / far, press);
      x *= scale;
      z *= scale;
    }
    place.setXYZ(i, x, y, z);
  }
  geometry.rotateX(tilt).computeVertexNormals();
  return { ...hair, geometry };
}

function hat(kind: string, color: Tint): Part[] {
  if (HOODS[kind]) return hooded(kind, color);
  if (kind === 'Party hat') {
    const low = 0.19, high = 0.345, wide = (y: number) => 0.108 * (high - y) / (high - low) + 0.002, pt = (a: number, y: number, o = 0) => at(Math.sin(a) * (wide(y) + o), y, -Math.cos(a) * (wide(y) + o));
    const cone = sheet((u, v) => pt(u * P * 2, low + (high - low) * v), 40, 6, true), stripes = [0, 1, 2].map(i => sheet((u, v) => pt(i * P * 2 / 3 + u * 4.4 + v * 0.75, low + (high - 0.012 - low) * Math.min(1, u * 0.94 + v * 0.06), 0.0018), 60, 2, true));
    const lean = (g: G) => g.translate(0, -low, 0).rotateX(0.1).rotateZ(-0.12).translate(0.012, low, 0);
    const fringe = tube(Array.from({ length: 49 }, (_, i) => pt(i / 48 * P * 2, low + 0.003 + 0.004 * (i % 2), 0.002)), [0.0055, 0.0055], { steps: 120 });
    const pom = mergeGeometries(Array.from({ length: 26 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 26, r = Math.sqrt(1 - y * y), a = i * 2.4; return ball(Math.cos(a) * r * 0.012, high - 0.002 + y * 0.012, Math.sin(a) * r * 0.012, 0.0072, 0.0072, 0.0072, 7, 5); }));
    // The elastic runs down in front of the ears and under the chin.
    const string = tube([[0.112, 0.17, -0.02], [0.176, 0.09, -0.05], [0.18, 0.0, -0.06], [0.166, -0.09, -0.06], [0.124, -0.172, -0.055], [0.06, -0.213, -0.055]].flatMap(([x, y, z], i, all) => [at(x, y, z)]).concat([at(0, -0.222, -0.055)], [[0.06, -0.213], [0.124, -0.172], [0.166, -0.09], [0.18, 0], [0.176, 0.09], [0.112, 0.17]].map(([x, y], i) => at(-x, y, [-0.055, -0.055, -0.06, -0.06, -0.05, -0.02][i]))), [0.0022, 0.0022], { steps: 60 });
    string.scale(1.075, 1.03, 1.1);
    return [[lean(cone), color], ...stripes.map(g => [lean(g), when('#f0b92e', '#2458c4', '#f5d04a')] as Part), [lean(fringe), '#fff8e7'], [lean(pom), '#fff8e7'], [string, '#fff8e7']];
  }
  const r = HATS[kind], crown = kind === 'Headband' || kind === 'Crown' ? undefined : loft(r, 40, 4), parts: Part[] = crown ? [[crown, color]] : [];
  const out = (a: number, y: number, o: number) => { const s = onLoft(r, a, y); return s.add(at(Math.sin(a) * o, 0, -Math.cos(a) * o)); };
  const band = (lo: number, hi: number, o: number, rib = 0) => sheet((u, v) => { const a = u * P * 2; return out(a, lo + (hi - lo) * v, o + rib * Math.cos(a * 44) - 0.006 * (2 * v - 1) ** 6); }, 176, 6, true);
  if (kind === 'Cap') {
    const bill = (lift: number) => sheet((u, v) => { const k = u * 2 - 1, a = k * 0.98, b = out(a, 0.092, -0.004), l = 0.128 * Math.sqrt(1 - k * k * 0.999); return at(b.x * (1 + 0.04 * v), b.y + lift - (0.03 * v * v + 0.012 * k * k * v) * Math.sqrt(1 - k * k * 0.999), b.z - l * v); }, 28, 8, true);
    parts.push([bill(0.004), color], [bill(-0.003), dark(color)]);
    for (let i = 0; i < 6; i++) parts.push([tube([0.095, 0.135, 0.175, 0.21, 0.234].map(y => out(i * P / 3 + P / 6, y, 0.0005)), [0.0022, 0.0022], { steps: 14 }), dark(color)]);
    parts.push([ball(0, 0.241, 0, 0.013, 0.007, 0.013), dark(color)], [band(0.082, 0.096, 0.002), dark(color, 0.85)]);
    const badge = out(0, 0.15, 0.002); parts.push([new THREE.CylinderGeometry(0.026, 0.026, 0.006, 24).rotateX(P / 2 + 0.2).translate(badge.x, badge.y, badge.z), when('#ffffff', '#2458c4', '#fff8e7')]);
  } else if (kind === 'Beanie') { parts.length = 0; parts.push([sheet((u, v) => { const a = u * P * 2, y = 0.09 + (0.2485 - 0.09) * Math.sin(v * P / 2); return out(a, y, 0.0022 * Math.cos(a * 30) * (1 - v)); }, 180, 16, true), color], [band(0.07, 0.132, 0.011, 0.002), dark(color, 0.82)]);
  } else if (kind === 'Bucket') { const brim = (lift: number) => sheet((u, v) => { const a = u * P * 2, b = out(a, 0.1, -0.004 + 0.068 * v); b.y += lift - 0.05 * v ** 1.3; return b; }, 56, 6);
    parts.push([brim(0.003), color], [brim(-0.003), dark(color)], [band(0.1, 0.122, 0.002), dark(color, 0.55)]);
    for (const v of [0.35, 0.65, 0.97]) parts.push([tube(ringPath(40, a => { const b = out(a, 0.1, -0.004 + 0.068 * v); b.y += 0.005 - 0.05 * v ** 1.3; return b; }), [0.0018, 0.0018], { steps: 80 }), dark(color, 0.8)]);
  } else if (kind === 'Beret') parts.push([band(0.092, 0.118, 0.004), dark(color, 0.6)], [tube([at(0.018, 0.228, 0), at(0.02, 0.24, 0.002), at(0.028, 0.247, 0.004)], [0.005, 0.004], { steps: 4 }), dark(color, 0.8)]);
  else if (kind === 'Top hat') { const pt = (a: number, v: number) => { const b = out(a, 0.1, -0.004 + 0.07 * v); b.y += 0.034 * v * v * Math.sin(a) ** 2 - 0.012 * v * Math.cos(a) ** 2; return b; };
    parts.push([sheet((u, v) => pt(u * P * 2, v), 56, 6), color], [tube(ringPath(40, a => pt(a, 1)), [0.0045, 0.0045], { steps: 80 }), dark(color, 0.8)], [band(0.102, 0.142, 0.002), when('#c9262e', '#24262b', '#c9262e')]);
  } else if (kind === 'Crown') {
    const N = 10, tip = (a: number) => Math.abs(((a / (P * 2) * N + 0.5) % 1) * 2 - 1), high = (a: number) => 0.155 + 0.083 * (1 - tip(a)) ** 1.1;
    parts.push([sheet((u, v) => { const a = u * P * 2; return out(a, 0.094 + (high(a) - 0.094) * v, 0.001); }, 200, 8, true), color]);
    for (const y of [0.097, 0.137]) parts.push([tube(ringPath(40, a => out(a, y, 0.002)), [0.0052, 0.0052], { steps: 90 }), dark(color, 0.85)]);
    const gems: [G[], G[]] = [[], []], tops: G[] = [];
    for (let i = 0; i < N; i++) { const a = i / N * P * 2, g = out(a, 0.117, 0.003), t = out(a, 0.241, 0.001); gems[i % 2].push(ball(g.x, g.y, g.z, 0.0115, 0.0115, 0.0115, 12, 8)); tops.push(ball(t.x, t.y, t.z, 0.0095, 0.0095, 0.0095, 10, 8)); }
    parts.push([mergeGeometries(gems[0]), '#d3222c'], [mergeGeometries(gems[1]), '#2458c4'], [mergeGeometries(tops), color]);
  } else if (kind === 'Deerstalker') {
    const bill = (s: number, lift: number) => sheet((u, v) => { const k = u * 2 - 1, b = out((s < 0 ? P : 0) + k * 0.95, 0.092, -0.004), l = 0.1 * Math.sqrt(1 - k * k * 0.999); return at(b.x * (1 + 0.03 * v), b.y + lift - (0.036 * v * v + 0.012 * k * k * v) * Math.sqrt(1 - k * k * 0.999), b.z - s * l * v); }, 28, 8, true);
    for (const s of [1, -1]) parts.push([bill(s, 0.004), color], [bill(s, -0.003), dark(color)]);
    // Tweed: a light and a dark check. The flaps are folded up and tied in a bow on top.
    const check: G[] = [], light: G[] = [];
    for (const y of [0.118, 0.152, 0.186]) { check.push(tube(ringPath(36, a => out(a, y, 0)), [0.0024, 0.0024], { steps: 72 })); light.push(tube(ringPath(36, a => out(a, y + 0.011, 0)), [0.0015, 0.0015], { steps: 72 })); }
    for (let i = 0; i < 14; i++) for (const [list, d, t] of [[check, 0, 0.0024], [light, 0.08, 0.0015]] as const) list.push(tube([0.095, 0.13, 0.165, 0.2, 0.222].map(y => out(i * P / 7 + d, y, 0)), [t, t], { steps: 12 }));
    parts.push([mergeGeometries(check), dark(color, 0.5)], [mergeGeometries(light), '#e6d2a8']);
    for (const s of [-1, 1]) {
      parts.push([sheet((u, v) => { const y = 0.088 + 0.125 * v, w = 0.56 * (1 - 0.72 * v ** 2.2); return out(s * P / 2 + (u * 2 - 1) * w, y, 0.0075); }, 14, 10, true), dark(color, 0.8)]);
      parts.push([tube([out(s * P / 2, 0.208, 0.01), at(s * 0.055, 0.236, 0), at(s * 0.012, 0.238, 0)], [0.0042, 0.0042], { steps: 8 }), dark(color, 0.45)], [ball(s * 0.029, 0.243, -0.004, 0.027, 0.012, 0.016), dark(color, 0.45)]);
    }
    parts.push([ball(0, 0.244, -0.006, 0.011, 0.011, 0.013), dark(color, 0.35)]);
  } else parts.push([band(0.092, 0.138, 0.002), color], [band(0.106, 0.112, 0.0036), '#c9262e'], [band(0.118, 0.124, 0.0036), '#2458c4']);
  for (const [g] of parts) g.rotateX(TILT);
  return parts;
}
// ---------- Masks ----------
const ray = new THREE.Raycaster();
const hitter = (g: G) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); return (from: V, to: V) => { ray.set(from, to.clone().sub(from).normalize()); return ray.intersectObject(m)[0]?.point; }; };
// Ribbed cloth over a fine grid of points, `grid[row][column]` from the top down, as its raised and its sunk ribs. Points
// down a column are left out where the cloth is as good as straight there and the light falls on it the same, so it looks
// like the whole grid for a fraction of the triangles. Both sides of a column leave out the same ones: there are no gaps.
function ribs(grid: readonly V[][], open: (row: number, column: number) => boolean, isRaised: (column: number) => boolean): [raised: G, sunk: G] {
  const FLAT = 0.0015, LIT = 0.5, last = grid.length - 1, across = grid[0].length;
  const cells = Array.from({ length: across - 1 }, (_, i) => Array.from({ length: last }, (_, k) => !open(k, i)));
  const full = [true, false].map(side => {
    const triangles: number[] = [];
    cells.forEach((cell, i) => cell.forEach((cloth, k) => { const a = k * across + i; if (cloth && isRaised(i) === side) triangles.push(a, a + 1, a + across, a + 1, a + across + 1, a + across); }));
    return shape(grid.flatMap(row => row.flatMap(q => [q.x, q.y, q.z])), triangles).attributes.normal;
  });
  const light = full.map(normals => grid.map((row, k) => row.map((_, i) => new THREE.Vector3().fromBufferAttribute(normals, k * across + i))));
  // The rows kept in each column: where the cloth begins and ends beside it, and those between that matter.
  const edge = (i: number, k: number) => !!cells[i] && !!cells[i][k - 1] !== !!cells[i][k];
  const kept = grid[0].map((_, i) => {
    const rows = grid.map((_, k) => k).filter(k => k === 0 || k === last || edge(i - 1, k) || edge(i, k));
    const between = (from: number, to: number): number[] => {
      let [worst, at] = [1, 0];
      for (let k = from + 1; k < to; k++) {
        const t = (k - from) / (to - from), off = (row: V[][]) => row[from][i].clone().lerp(row[to][i], t).distanceTo(row[k][i]);
        const much = Math.max(off(grid as V[][]) / FLAT, ...light.map(row => off(row) / LIT));
        if (much > worst) [worst, at] = [much, k];
      }
      return at ? [...between(from, at), at, ...between(at, to)] : [];
    };
    return rows.flatMap((k, n) => (n ? [...between(rows[n - 1], k), k] : [k]));
  });
  return [true, false].map((side, n) => {
    const positions: number[] = [], normals: number[] = [], triangles: number[] = [], made = new Map<number, number>();
    const point = (k: number, i: number) => {
      const id = k * across + i;
      if (!made.has(id)) { made.set(id, made.size); positions.push(...grid[k][i].toArray()); normals.push(...light[n][k][i].toArray()); }
      return made.get(id)!;
    };
    cells.forEach((cell, i) => {
      if (isRaised(i) !== side) return;
      for (let from = 0; from < last; from++) {
        if (!cell[from]) continue;
        let to = from; while (cell[to]) to++;
        const [left, right] = [kept[i], kept[i + 1]].map(rows => rows.filter(k => k >= from && k <= to));
        for (let a = 0, b = 0; a + 1 < left.length || b + 1 < right.length;) {
          const top = [point(left[a], i), point(right[b], i + 1)];
          if ((left[a + 1] ?? Infinity) <= (right[b + 1] ?? Infinity)) triangles.push(...top, point(left[++a], i));
          else triangles.push(...top, point(right[++b], i + 1));
        }
        from = to;
      }
    });
    const cloth = shape(positions, triangles);
    cloth.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return cloth;
  }) as [G, G];
}
function mask(kind: string, color: Tint, skull: G): Part[] {
  const hit = hitter(skull);
  const round = (a: number, y: number, o: number) => { const yy = Math.max(y, -0.172), axis = at(0, yy, -0.03), p = hit(at(Math.sin(a) * 2, yy, -0.03 - Math.cos(a) * 2), axis)!; p.add(at(Math.sin(a) * o, 0, -Math.cos(a) * o)); p.y = y; return p; };
  const nose = (a: number, y: number) => 0.034 * Math.exp(-((a / 0.2) ** 2) - ((y + 0.05) / 0.045) ** 2);
  // On a narrow head, what would be past its side is laid on its edge.
  const front = (x: number, y: number, o: number) => {
    let p: V | undefined;
    for (let part = 1; !p && part > 0.4; part -= 0.04) p = hit(at(x * part, y, -2), at(x * part, y, 0));
    p!.z -= o;
    return p!;
  };
  const top = (a: number) => -0.054 + 0.028 * Math.exp(-((a / 0.2) ** 2)) + 0.006 * Math.min(1, a * a);
  if (kind === 'Thief') {
    // A knitted ski mask over the whole head, folded over the collar, with narrow holes for the eyes and a small one for the mouth.
    const holes = [[-0.064, 0.008, 0.051, 0.035, 0.16], [0.064, 0.008, 0.051, 0.035, -0.16], [0, -0.117, 0.036, 0.024, 0]];
    const within = (x: number, y: number) => holes.some(([cx, cy, w, h, tip]) => { const [dx, dy] = [x - cx, y - cy], c = Math.cos(tip), q = Math.sin(tip); return ((dx * c + dy * q) / w) ** 2 + ((dy * c - dx * q) / h) ** 2 < 1; });
    const bump = (a: number, y: number) => 0.032 * Math.exp(-((a / 0.15) ** 2) - ((y + 0.052) / 0.028) ** 2)
      + 0.0095 * Math.exp(-(((Math.abs(a) - 0.4) / 0.36) ** 4) - ((y - 0.01) / 0.066) ** 4) + 0.004 * Math.exp(-((a / 0.3) ** 2) - ((y + 0.117) / 0.03) ** 2);
    const raw = (a: number, y: number) => { const p = hit(at(Math.sin(a) * 2, y, -0.02 - Math.cos(a) * 2), at(0, y, y > 0.17 ? 0.005 : -0.02)); return p ? Math.hypot(p.x, p.z + 0.02) : 0.01; };
    // Smooth over the ears.
    const far = (a: number, y: number) => { const t = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), [e0, e1] = [1.1, 2.05]; const near = smoothstep(y, -0.15, -0.075) * (1 - smoothstep(y, 0.055, 0.13)); if (!near || t < e0 || t > e1) return raw(a, y);
      const s = Math.sign(Math.sin(a)), k = (t - e0) / (e1 - e0), base = lerp(raw(s * e0, y), raw(s * e1, y), k); return lerp(raw(a, y), base + Math.sin(k * P) ** 2 * (0.002 + 0.021 * Math.exp(-(((y + 0.008) / 0.06) ** 2))), near); };
    const pt = (a: number, y: number, o = 0.0125): V => {
      if (y > -0.185) { const r = far(a, y) + (o + bump(Math.atan2(Math.sin(a), Math.cos(a)), y)) * Math.min(1, (0.21 - y) / 0.03); const p = at(Math.sin(a) * r, y + (y > 0.12 ? (y - 0.12) / 0.08 * o : 0), -0.02 - Math.cos(a) * r), clear = Math.hypot(p.x, p.z); if (y < -0.1 && Math.cos(a) < 0 && clear < 0.086) { p.x *= 0.086 / clear; p.z *= 0.086 / clear; } return p; }
      return pt(a, -0.1849, o).lerp(at(Math.sin(a) * 0.086, y, -Math.cos(a) * 0.086), smoothstep((-0.185 - y) / 0.065, 0, 1)).setY(y);
    };
    const step = P * 2 / 88 / 4, angles = Array.from({ length: 353 }, (_, i) => i * step - P), heights = Array.from({ length: 84 }, (_, i) => 0.1985 - i * 0.438 / 83);
    const knit = (i: number) => 0.0125 + (i % 4 < 2 ? 0.0021 : -0.0009), cols = angles.length;
    const grid = heights.map(y => angles.map((a, i) => pt(a, y, y > 0.17 ? lerp(knit(i), 0.0125, (y - 0.17) / 0.03) : knit(i))));
    const open = (row: number, col: number) => { const m = grid[row][col].clone().add(grid[row + 1][col + 1]).multiplyScalar(0.5); return m.z < -0.05 && within(m.x, m.y); };
    const [raised, sunk] = ribs(grid, open, i => i % 4 < 2);
    const rims = holes.map(([cx, cy, w, h, tip]) => tube(ringPath(44, t => { const [u, v] = [Math.cos(t) * w, Math.sin(t) * h], px = cx + u * Math.cos(tip) - v * Math.sin(tip), py = cy + u * Math.sin(tip) + v * Math.cos(tip); let a = Math.asin(px / 0.2); for (let n = 0; n < 8; n++) a += (px - pt(a, py).x) / 0.17; return pt(a, py, 0.0125); }), [0.0046, 0.0046], { around: 6, steps: 48 }));
    // The neck, folded over the collar. Its inner side, against the neck, is left out.
    const ROLLED = P * 0.62;
    const roll = (part: number) => sheet((u, v) => { const a = u * P * 2, t = (v * 2 - 1) * ROLLED, r = 0.102 + 0.016 * Math.cos(t) + (Math.floor(u * 352) % 4 < 2 ? 0.0016 : -0.0008); const behind = (1 - Math.cos(a)) / 2; return at(Math.sin(a) * r * 1.04, -0.23 + 0.027 * behind + (0.019 + 0.008 * behind) * Math.sin(t) * part, -Math.cos(a) * r + 0.008 * behind); }, 352, 6);
    return [[raised, color], [sunk, dark(color, 0.62)], [mergeGeometries(rims), dark(color, 0.8)], [roll(1), dark(color, 0.92)], [ball(0, 0.2085, 0, 0.026, 0.005, 0.026), dark(color, 0.85)]];
  }
  if (kind === 'Face mask') {
    const low = (a: number) => -0.178 + 0.052 * (a / 1.1) ** 2, pt = (a: number, v: number, o = 0.011) => { const y = low(a) + (top(a) - low(a)) * v; return round(a, y, o + nose(a, y)); };
    const line = (v: number) => tube(Array.from({ length: 15 }, (_, i) => pt((i / 7 - 1) * 1.08, v, 0.0125)), [0.0022, 0.0022], { steps: 40 });
    const parts: Part[] = [[sheet((u, v) => pt((u * 2 - 1) * 1.1, v), 44, 14, true), color], ...[0.02, 0.36, 0.64, 0.98].map(v => [line(v), dark(color, 0.8)] as Part)];
    for (const s of [-1, 1]) for (const [v, y] of [[0.95, 0.03], [0.08, -0.04]]) parts.push([tube([pt(s * 1.09, v), round(s * 1.35, (y + pt(s * 1.09, v).y) / 2, 0.01), round(s * 1.5, y, 0.014)], [0.0026, 0.0026], { steps: 8 }), color]);
    return parts;
  }
  if (kind === 'Bandana') {
    const low = (a: number) => Math.min(-0.075, -0.262 + 0.125 * Math.abs(a) ** 1.15), pt = (a: number, v: number, o = 0.012) => { const y = low(a) + (top(a) - low(a)) * v; return round(a, y, o + nose(a, y) + Math.max(0, -0.17 - y) * 0.12 + 0.0025 * Math.sin(a * 11) * (1 - v)); };
    const parts: Part[] = [[sheet((u, v) => pt((u * 2 - 1) * 1.75, v), 70, 16, true), color], [tube(Array.from({ length: 13 }, (_, i) => round(1.7 + i / 12 * (P * 2 - 3.4), -0.062, 0.009)), [0.009, 0.009], { steps: 40, flat: 0.5, up: at(0, 1, 0) }), color]];
    const dots: G[] = []; for (let i = -6; i <= 6; i++) for (let j = 0; j < 5; j++) { const a = i * 0.2 + (j % 2) * 0.1, y = -0.072 - j * 0.032; if (y > low(a) + 0.014) { const p = round(a, y, 0.0125 + nose(a, y) + Math.max(0, -0.17 - y) * 0.12); dots.push(ball(p.x, p.y, p.z, 0.0048, 0.0048, 0.0048, 8, 6)); } }
    parts.push([mergeGeometries(dots), when('#ffffff', '#24262b', '#fff8e7')]); return parts;
  }
  if (kind === 'Hero') {
    const line = [[0, 0.045], [0.035, 0.078], [0.085, 0.098], [0.13, 0.102], [0.15, 0.118], [0.15, 0.06], [0.142, 0.0], [0.125, -0.042], [0.085, -0.062], [0.045, -0.052], [0.02, -0.028], [0, -0.016]], c = [0.066, 0.01], parts: Part[] = [];
    const edge = (t: number) => { const [dx, dy] = [Math.cos(t), Math.sin(t)]; let best = 9; for (let i = 0; i < line.length; i++) { const [p, q] = [line[i], line[(i + 1) % line.length]], ex = q[0] - p[0], ey = q[1] - p[1], d = dx * ey - dy * ex; if (Math.abs(d) < 1e-9) continue; const px = p[0] - c[0], py = p[1] - c[1], k = (px * ey - py * ex) / d, m = (px * dy - py * dx) / d; if (k > 0 && m >= -1e-6 && m <= 1 + 1e-6) best = Math.min(best, k); } return best; };
    for (const s of [-1, 1]) { const pt = (t: number, v: number, o = 0.014) => { const hole = 1 / Math.hypot(Math.cos(t) / 0.045, Math.sin(t) / 0.054), k = hole + (Math.max(edge(t), hole + 0.003) - hole) * v; return front(s * (c[0] + Math.cos(t) * k), c[1] + Math.sin(t) * k, o); };
      parts.push([sheet((u, v) => pt(u * P * 2, v), 72, 6, s < 0), color], [tube(ringPath(36, a => pt(a, 0, 0.014)), [0.0026, 0.0026], { steps: 60 }), dark(color, 0.6)]); }
    parts.push([tube(Array.from({ length: 15 }, (_, i) => round(1.0 + i / 14 * (P * 2 - 2.0), 0.03, 0.008)), [0.008, 0.008], { steps: 40, flat: 0.4, up: at(0, 1, 0) }), color]); return parts;
  }
  if (kind === 'Clown nose') { const p = front(0.0, -0.075, 0); return [[ball(0, -0.047, p.z - 0.024, 0.0315, 0.03, 0.03, 24, 16), color]]; }
  return [-1, 1].map(s => [tube([[0.002, -0.084], [0.024, -0.086], [0.05, -0.096], [0.07, -0.092], [0.08, -0.076]].map(([x, y]) => front(s * x, y, 0.008)), [0.009, 0.0135, 0.0105, 0.006, 0.001], { around: 10, steps: 18, flat: 0.8 }), color] as Part);
}
// ---------- Neck, measured from the hips ----------
function neckwear(kind: string, color: Tint, torso: G): Part[] {
  const hit = hitter(torso), on = (x: number, y: number, o: number) => { const p = hit(at(x, y - 0.79, -2), at(x, y - 0.79, 0))!; p.z -= o; return p; };
  const loop = (wide: number, low: number, o: number, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const k = i / n * 2 - 1; return on(k * wide, low + (1.2 - low) * Math.abs(k) ** 1.5, o); });
  if (kind === 'Chain') return [[mergeGeometries(new THREE.CatmullRomCurve3(loop(0.044, 1.118, 0.007)).getSpacedPoints(22).map((p, i) => ball(p.x, p.y, p.z, i % 2 ? 0.0052 : 0.0075, i % 2 ? 0.0052 : 0.0075, 0.005, 10, 6))), color]];
  if (kind === 'Pendant') { const p = on(0, 1.112, 0.012); return [[tube(loop(0.043, 1.128, 0.005), [0.0028, 0.0028], { steps: 40 }), '#3a2a20'], [new THREE.TorusGeometry(0.0145, 0.0035, 8, 24).translate(p.x, p.y, p.z), GOLD], [ball(p.x, p.y, p.z, 0.0135, 0.0135, 0.008, 18, 12), color]]; }
  if (kind === 'Medal') { const p = on(0, 1.0, 0.008), disc = (r: number, t: number, z: number) => new THREE.CylinderGeometry(r, r, t, 32).rotateX(P / 2).translate(p.x, p.y, p.z - z); const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * P / 5), Math.cos(i * P / 5)).multiplyScalar(i % 2 ? 0.0085 : 0.02)));
    const strip = (o: number, w: number) => [-1, 1].map(s => sheet((u, v) => { const k = 1 - v, x = s * (0.064 * k ** 0.9), y = 1.03 + 0.17 * k; return on(x + (u - 0.5) * w, y, o); }, 4, 16, true));
    return [...strip(0.01, 0.022).map(g => [g, color] as Part), ...strip(0.0115, 0.007).map(g => [g, '#fff8e7'] as Part), [disc(0.034, 0.009, 0.004), GOLD], [disc(0.0275, 0.004, 0.009), dark(GOLD, 0.75)], [new THREE.ShapeGeometry(star).rotateY(P).translate(p.x, p.y, p.z - 0.0125), '#ffe9a8']]; }
  if (kind === 'Whistle') { const p = on(0, 0.985, 0.022); return [[tube([-0.062, -0.045, -0.024, -0.006, 0, 0.006, 0.024, 0.045, 0.062].map(x => on(x, 1.012 + 0.19 * (Math.abs(x) / 0.062) ** 0.85, 0.009)), [0.0036, 0.0036], { steps: 50 }), '#24262b'],
    [new THREE.CylinderGeometry(0.021, 0.021, 0.024, 28).rotateX(P / 2).translate(p.x, p.y, p.z), color], [new THREE.BoxGeometry(0.042, 0.015, 0.02).translate(p.x - 0.028, p.y + 0.0135, p.z), color], [new THREE.BoxGeometry(0.009, 0.004, 0.018).translate(p.x - 0.01, p.y + 0.021, p.z), '#24262b'], [new THREE.CylinderGeometry(0.008, 0.008, 0.025, 16).rotateX(P / 2).translate(p.x + 0.003, p.y - 0.002, p.z - 0.001), '#24262b'], [new THREE.TorusGeometry(0.007, 0.002, 6, 16).translate(p.x + 0.012, p.y + 0.024, p.z), '#b9bcc2']]; }
  if (kind === 'ID card') {
    const y = 0.94, z = Math.min(on(-0.034, y, 0).z, on(0.034, y, 0).z, on(0, y + 0.045, 0).z, on(0, y - 0.045, 0).z) - 0.007;
    const card = (w: number, h: number, t: number, dx: number, dy: number, o: number) => new THREE.BoxGeometry(w, h, t).translate(dx, y - 0.79 + dy, z - o);
    const strip = (o: number, w: number) => [-1, 1].map(s => sheet((u, v) => { const k = 1 - v, x = s * (0.004 + 0.06 * k ** 0.85); return on(x + (u - 0.5) * w, 1.012 + 0.188 * k, o); }, 4, 16, true));
    return [...strip(0.009, 0.013).map(g => [g, color] as Part), [card(0.012, 0.03, 0.006, 0, 0.06, 0.002), '#b9bcc2'], [card(0.074, 0.098, 0.005, 0, 0, 0), '#ffffff'], [card(0.074, 0.024, 0.002, 0, 0.037, 0.003), color], [card(0.02, 0.005, 0.003, 0, 0.0425, 0.0035), '#24262b'],
      [card(0.032, 0.036, 0.002, 0.017, 0.002, 0.003), '#bcd6e6'], [ball(0.017, y - 0.79 + 0.006, z - 0.004, 0.0075, 0.0085, 0.002), '#c98a5e'], [ball(0.017, y - 0.79 - 0.011, z - 0.004, 0.0125, 0.0075, 0.002), '#5a3a22'],
      ...[0.012, 0.002, -0.008].map((dy, i) => [card(i === 2 ? 0.016 : 0.025, 0.0038, 0.002, i === 2 ? -0.0145 : -0.019, dy, 0.003), '#6b7280'] as Part), [mergeGeometries(Array.from({ length: 13 }, (_, i) => card(i % 3 ? 0.0018 : 0.0032, 0.012, 0.002, -0.026 + i * 0.0043, -0.034, 0.003))), '#24262b']];
  }
  const shirt = (c: Tint): Part[] => [[sheet((u, v) => { const a = u * P * 2; return at(Math.sin(a) * (0.078 - 0.005 * v), 1.2 - 0.79 + 0.046 * v + 0.004 * Math.cos(a + P), -Math.cos(a) * (0.078 - 0.005 * v)); }, 40, 3, true), dark(c, 0.93)],
    ...[-1, 1].flatMap(s => { const c4 = [[0.004, 1.207], [0.066, 1.225], [0.078, 1.165], [0.036, 1.142]], pt = (u: number, v: number, o = 0.015) => { const L = (i: number) => (c4[0][i] * (1 - u) + c4[1][i] * u) * (1 - v) + (c4[3][i] * (1 - u) + c4[2][i] * u) * v; const y = L(1), p = on(s * L(0), Math.min(y, 1.2), o); p.y = y - 0.79; if (y > 1.2) p.z = Math.min(p.z, -Math.sqrt(Math.max(0, 0.082 ** 2 - L(0) ** 2)) - 0.004); return p; };
      return [[sheet((u, v) => pt(u, v), 10, 10, s < 0), c], [tube([[0, 0], [0, 0.5], [0, 1], [0.5, 1], [1, 1], [1, 0.5]].map(([u, v]) => pt(u, v, 0.0155)), [0.0022, 0.0022], { steps: 30 }), dark(c, 0.85)]] as Part[]; })];
  if (kind === 'Bow tie') {
    const y = 1.188 - 0.79, z = on(0, 1.188, 0.021).z;
    const wing = (s: number) => sheet((u, v) => { const a = v * P * 2, k = u, h = 0.0085 + 0.0205 * Math.sin(Math.min(1, k * 1.15) * P / 2) ** 1.4, d = 0.007 + 0.006 * Math.sin(k * P); return at(s * (0.004 + 0.062 * k + 0.004 * Math.cos(a) ** 2 * k), y + Math.sin(a) * h, z + Math.cos(a) * d * (1 - 0.7 * k ** 8) + 0.012 * k * k + 0.0018 * Math.sin(a * 5) * (1 - k)); }, 16, 28, s > 0);
    const end = (s: number) => { const g = new THREE.CircleGeometry(1, 28).scale(0.0055, 0.0285, 1).rotateY(P / 2); g.deleteAttribute('uv'); return g.translate(s * 0.067, y, z + 0.012); };
    const strap = tube(ringPath(32, a => at(Math.sin(a) * 0.079, 1.207 - 0.79 - 0.005 * Math.cos(a), -Math.cos(a) * 0.079)), [0.0065, 0.0065], { around: 8, steps: 64, up: at(0, 1, 0) });
    return [[strap, dark(color, 0.85)], ...[-1, 1].flatMap(s => [[wing(s), color], [end(s), dark(color, 0.7)]] as Part[]), [loft([{ y: y - 0.0125, x: 0.0085, f: 0.0085, p: 3 }, { y: y - 0.009, x: 0.0115, f: 0.012, p: 3 }, { y: y + 0.009, x: 0.0115, f: 0.012, p: 3 }, { y: y + 0.0125, x: 0.0085, f: 0.0085, p: 3 }], 18, 2).translate(0, 0, z - 0.003), when('#24262b', '#41454d', '#fff8e7')]];
  }
  if (kind === 'Necktie') {
    const wide = (y: number) => 0.0125 + 0.0185 * THREE.MathUtils.clamp((1.17 - y) / 0.27, 0, 1), low = 0.868;
    const pt = (u: number, v: number, o: number) => { const k = u * 2 - 1, y = 1.172 - v * (1.172 - low - 0.03 * Math.abs(k)), p = on(k * wide(y), y, o + 0.005 * (1 - k * k)); return p; };
    const strap = tube(ringPath(32, a => at(Math.sin(a) * 0.079, 1.207 - 0.79 - 0.005 * Math.cos(a), -Math.cos(a) * 0.079)), [0.0065, 0.0065], { around: 8, steps: 64, up: at(0, 1, 0) });
    const parts: Part[] = [[strap, dark(color, 0.85)], [sheet((u, v) => pt(u, 1 - v, 0.0095), 8, 36, true), color]];
    for (let i = 0; i < 5; i++) parts.push([sheet((u, w) => pt(u, 0.2 + i * 0.145 + 0.03 * (1 - w) + 0.045 * u, 0.0112), 8, 2, true), i % 2 ? dark(color, 0.55) : '#fff8e7']);
    const k = on(0, 1.186, 0.017); parts.push([loft([{ y: k.y - 0.02, x: 0.0105, f: 0.009, p: 3 }, { y: k.y - 0.012, x: 0.0145, f: 0.012, p: 3 }, { y: k.y + 0.013, x: 0.021, f: 0.014, p: 3 }, { y: k.y + 0.02, x: 0.017, f: 0.01, p: 3 }], 18, 2).translate(0, 0, k.z), dark(color, 0.88)]); return parts;
  }
  if (kind === 'Collar') {
    const r = 0.079, y = 1.231 - 0.79, pt = (a: number, h: number, o = 0) => at(Math.sin(a) * (r + o), y + h - 0.003 * Math.cos(a), -Math.cos(a) * (r + o));
    const band = sheet((u, v) => pt(u * P * 2, -0.0135 + 0.027 * v, -0.003 * (2 * v - 1) ** 4), 48, 6, true);
    return [[band, color], [mergeGeometries(Array.from({ length: 11 }, (_, i) => { const p = pt((i - 5) * 0.34 + (i < 5 ? -0.05 : i > 5 ? 0.05 : 9), 0, 0.001); return ball(p.x, p.y, p.z, 0.0058, 0.0058, 0.0058, 10, 8); })), '#c9ced8'],
      [new THREE.TorusGeometry(0.0125, 0.0028, 8, 24).translate(0, y - 0.012, -r - 0.006), '#c9ced8'], [ball(0, y - 0.037, -r - 0.014, 0.0165, 0.0165, 0.0165, 20, 14), GOLD], [new THREE.BoxGeometry(0.018, 0.0028, 0.003).translate(0, y - 0.0445, -r - 0.0285), '#24262b']];
  }
  const wrap = (y: number, r: number, lean: number, t: number) => tube(ringPath(28, a => at(Math.sin(a) * r * 1.06, y - 0.79 + lean * Math.sin(a) + 0.012 * Math.cos(a + P), -Math.cos(a) * r + 0.004)), [t, t * 1.1, t, t * 1.12, t], { around: 12, steps: 64, flat: 0.95, up: at(0, 1, 0) });
  const parts: Part[] = [[wrap(1.198, 0.093, 0.006, 0.0275), color], [wrap(1.232, 0.085, -0.008, 0.024), dark(color, 0.88)]];
  const tail = (u: number, v: number, o = 0) => { const y = 1.19 - v * 0.2, p = on(0.045 + (u - 0.5) * 0.062 + 0.01 * v, Math.min(y, 1.17), 0.02 + 0.006 * Math.sin(u * P) + o + 0.03 * (1 - v) ** 4); p.y = y - 0.79; return p; };
  parts.push([sheet((u, v) => tail(u, 1 - v), 8, 16, true), color]);
  for (const v of [0.6, 0.78]) parts.push([sheet((u, w) => tail(u, v + 0.07 * (1 - w), 0.0015), 8, 2, true), '#fff8e7']);
  for (let i = 0; i < 7; i++) { const p = tail(0.06 + i * 0.147, 1); parts.push([tube([p, at(p.x, p.y - 0.014, p.z), at(p.x + 0.001, p.y - 0.028, p.z + 0.002)], [0.0036, 0.0036, 0.003], { steps: 4 }), color]); }
  return parts;
}
// ---------- Hands ----------
function glove(kind: string, color: Tint, hand: G, s: number): Part[] {
  const puff = (by: number) => { const g = hand.clone(), p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const o = by * smoothstep(-p.getY(i), 0.002, 0.02); p.setXYZ(i, p.getX(i) + n.getX(i) * o, p.getY(i) + n.getY(i) * o, p.getZ(i) + n.getZ(i) * o); } return g; };
  const cuff = (lo: number, hi: number, x: number, z: number) => loft([{ y: lo, x: x * 0.9, f: z * 0.94 }, { y: lo + 0.004, x, f: z }, { y: hi - 0.004, x: x * 1.02, f: z * 1.02 }, { y: hi, x: x * 0.9, f: z * 0.94 }], 22, 2);
  if (kind === 'Full') return [[puff(0.0042), color], [cuff(-0.034, -0.006, 0.037, 0.043), dark(color, 1.6)]];
  if (kind === 'Cartoon') return [[puff(0.0095), color], [torus(0.036, 0.0105, 0.042).translate(0, -0.018, 0), color], ...[-0.02, 0.001, 0.022].map(z => [tube([at(s * 0.0345, -0.045, z), at(s * 0.0375, -0.066, z * 1.05), at(s * 0.034, -0.086, z * 1.08)], [0.0022, 0.0034, 0.0022], { steps: 6 }), '#24262b'] as Part)];
  if (kind === 'Fingerless') {
    const g = mergeGeometries([loft([{ y: -0.086, x: 0.014, f: 0.031, p: 2.3 }, { y: -0.076, x: 0.0235, f: 0.0425, p: 2.5 }, { y: -0.045, x: 0.0255, f: 0.0455, p: 2.5 }, { y: -0.015, x: 0.026, f: 0.038, p: 2.3 }, { y: 0.005, x: 0.024, f: 0.03 }], 18, 2), ...[0, 1, 2, 3].map(i => { const z = -0.0285 + i * 0.019; return tube([at(0, -0.066, z), at(0, -0.08, z), at(-s * 0.002, -0.09, z)], [0.0128, 0.0128], { around: 10, steps: 4 }); }), tube([at(-s * 0.004, -0.022, -0.026), at(-s * 0.008, -0.038, -0.041), at(-s * 0.0105, -0.052, -0.0485)], [0.016, 0.0155], { around: 10, steps: 4 })]).scale(1.17, 1.17, 1.17);
    return [[g, color], [cuff(-0.036, -0.006, 0.038, 0.044), dark(color, 1.6)], [new THREE.BoxGeometry(0.006, 0.02, 0.032).translate(s * 0.037, -0.021, 0), '#b9bcc2']];
  }
  if (kind === 'Mittens') return [[loft([{ y: -0.152, x: 0.012, f: 0.022, p: 2.2 }, { y: -0.143, x: 0.026, f: 0.042, p: 2.2 }, { y: -0.11, x: 0.034, f: 0.054, p: 2.3 }, { y: -0.065, x: 0.035, f: 0.053, p: 2.3 }, { y: -0.025, x: 0.034, f: 0.044 }, { y: -0.01, x: 0.03, f: 0.036 }], 22, 3), color], [tube([at(-s * 0.004, -0.03, -0.028), at(-s * 0.011, -0.06, -0.056), at(-s * 0.013, -0.09, -0.064)], [0.02, 0.021, 0.016], { around: 12, steps: 8 }), color], [cuff(-0.036, -0.002, 0.041, 0.048), '#fff8e7'], [tube(ringPath(24, a => at(Math.sin(a) * 0.0355, -0.075, -Math.cos(a) * 0.0545)), [0.0036, 0.0036], { steps: 48 }), '#fff8e7'], [tube(ringPath(24, a => at(Math.sin(a) * 0.036, -0.092, -Math.cos(a) * 0.0555)), [0.0036, 0.0036], { steps: 48 }), '#fff8e7']];
  return [[loft([{ y: -0.146, x: 0.02, f: 0.03 }, { y: -0.136, x: 0.04, f: 0.052, p: 2.2 }, { y: -0.1, x: 0.053, f: 0.066, p: 2.3 }, { y: -0.06, x: 0.05, f: 0.062, p: 2.3 }, { y: -0.03, x: 0.042, f: 0.05 }, { y: -0.012, x: 0.036, f: 0.042 }], 26, 3), color], [tube([at(-s * 0.012, -0.04, -0.04), at(-s * 0.022, -0.072, -0.066), at(-s * 0.026, -0.106, -0.068)], [0.021, 0.025, 0.019], { around: 14, steps: 10 }), dark(color, 0.88)], [cuff(-0.04, 0.0, 0.047, 0.053), '#fff8e7'], [cuff(-0.026, -0.014, 0.0485, 0.0545), dark(color, 0.8)]];
}
// ---------- Wrists: over the end of the sleeve ----------
function wristwear(kind: string, color: Tint, s: number): Part[] {
  const y = -0.197, band = (lo: number, hi: number, r: number) => loft([{ y: lo, x: r * 0.96, f: r * 0.96 }, { y: lo + 0.003, x: r, f: r }, { y: hi - 0.003, x: r, f: r }, { y: hi, x: r * 0.96, f: r * 0.96 }], 28, 2);
  if (kind === 'Watch' || kind === 'Digital') {
    if (s > 0) return []; const x = s * 0.0535, disc = (r: number, t: number, o: number) => new THREE.CylinderGeometry(r, r, t, 32).rotateZ(P / 2).translate(x + s * o, y, 0);
    if (kind === 'Watch') return [[band(y - 0.0115, y + 0.0115, 0.0485), color], [disc(0.0265, 0.013, 0), GOLD], [disc(0.022, 0.003, 0.0065), '#fffaf0'], [mergeGeometries([[0, 0.013, 0.002], [0.0125, 0.007, 0.002]].map(([dz, dy]) => tube([at(x + s * 0.0088, y, 0), at(x + s * 0.0088, y + dy, dz)], [0.0014, 0.0011], { steps: 2 }))), '#24262b'], [mergeGeometries(Array.from({ length: 12 }, (_, i) => ball(x + s * 0.0082, y + Math.cos(i * P / 6) * 0.0182, Math.sin(i * P / 6) * 0.0182, 0.0008, 0.0016, 0.0016, 6, 4))), '#24262b']];
    const seg = (z: number, dy: number, up: boolean) => new THREE.BoxGeometry(0.001, up ? 0.0075 : 0.002, up ? 0.002 : 0.006).translate(x + s * 0.0098, y + dy, z);
    return [[band(y - 0.0125, y + 0.0125, 0.0485), color], [new THREE.BoxGeometry(0.015, 0.044, 0.046).translate(x, y, 0), dark(color, 0.8)], [new THREE.BoxGeometry(0.003, 0.03, 0.036).translate(x + s * 0.0078, y, 0), '#b9d3a8'], [mergeGeometries([-0.0115, -0.002, 0.0085].flatMap((z, i) => [seg(z + 0.003, 0.004, true), seg(z + 0.003, -0.004, true), ...(i ? [seg(z, 0.008, false), seg(z, 0, false), seg(z, -0.008, false)] : [])])), '#1c2a1c']];
  }
  if (kind === 'Wristband') return [[band(y - 0.026, y + 0.026, 0.0515), color], [band(y - 0.005, y + 0.005, 0.0528), when('#c9262e', '#ffffff', '#c9262e')]];
  if (s > 0 && kind === 'Beads') return [];
  if (kind === 'Bangles') return s > 0 ? [] : [[mergeGeometries([[-0.013, 0.05], [0.0, 0.051], [0.013, 0.05]].map(([d, r]) => torus(r, 0.0036).translate(0, y + d, 0))), color]];
  const beads = (from: number) => mergeGeometries(Array.from({ length: 9 }, (_, i) => { const a = (i * 2 + from) / 18 * P * 2; return ball(Math.sin(a) * 0.052, y, Math.cos(a) * 0.052, 0.0092, 0.0092, 0.0092, 12, 8); }));
  return [[beads(0), color], [beads(1), '#fff8e7']];
}

// ---------- Putting them on ----------

export type Worn = { piece: Piece; tints: Tint[] };
// Each part is painted in its own numbered paint.
function whole(parts: Part[]): Worn {
  const shapes = parts.map(([geometry]) => {
    geometry.deleteAttribute('uv');
    return geometry;
  });
  return {
    piece: { geometry: mergeGeometries(shapes), paints: shapes.map((shape, i) => ({ paint: String(i) as Paint, count: shape.attributes.position.count })) },
    tints: parts.map(([, tint]) => tint),
  };
}
export const paintsOf = ({ tints }: Worn, chosen: string) => Object.fromEntries(tints.map((tint, i) => {
  const color = typeof tint === 'string' ? tint : tint(chosen);
  return [i, color === '#ffffff' ? CLOTH_WHITE : new THREE.Color(color)];
})) as unknown as Palette;

// The accessory `name` of a kind, laid on `under`: the head, the torso or the hand it is worn on. `s` is -1 or 1 for the
// side. Undefined where there is nothing, such as a watch on the right wrist.
export function accessory(kind: Accessory, name: string, under: G, s: number): Worn | undefined {
  const parts = kind === 'hat' ? hat(name, own) : kind === 'mask' ? mask(name, own, under) : kind === 'neckwear' ? neckwear(name, own, under)
    : kind === 'gloves' ? glove(name, own, under, s) : wristwear(name, own, s);
  return parts.length ? whole(parts) : undefined;
}
const SHINY = ['Clown nose', 'Boxing', 'Chain', 'Pendant', 'Medal', 'Whistle', 'Collar', 'Watch', 'Digital', 'Bangles', 'Beads', 'Crown'];
export const isShiny = (name: string) => SHINY.includes(name);
