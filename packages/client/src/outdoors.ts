import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAN_D, PLAN_W, TOWER_PLANS, floorY, towerOuterWindows } from '@hop/shared';
import { CITY_STOREY, FACADE_SIZE, FACADE_STYLES, SHOP_HEIGHT, facadeTextures, type FacadeStyle } from './city-facades';
import { seeded } from './images';

// ---------- Outdoors: what a rooftop sees ----------
//
// A map with `sky` is outdoors from that height up. There the view gets a sky, a city all round with streets between
// its buildings, a light haze in place of the indoor fog, and sun shadows from the rooftop's own objects. Indoors the
// city is not drawn: the windows show a picture of it instead (see createOutdoors).
//
// The street lies DROP metres below the building's ground floor, a step down from its doors, so the ground floor looks
// out across the street. The buildings nearest the tower stay below its roof, so the roof looks out over them to the
// taller ones further off.
const DROP = 0.3;
// The square round the tower: the four blocks it stands between, out to the first roads.
const PLAZA = 84;

const SKY_RADIUS = 420;
const HORIZON = new THREE.Color('#dce7ec');
const ZENITH = new THREE.Color('#5f95cf');
const BELOW = new THREE.Color('#aeb8b6');
export const OUTDOOR_FOG = new THREE.FogExp2(0xcfdde6, 0.0042);
// How far the camera sees outdoors, past the furthest towers.
export const OUTDOOR_FAR = 560;

// A box with one color on its sides and another on its top, placed with its base at `y`. A `band` has only its four
// sides: it wraps round the building, so a top or bottom would run through every room inside it.
function block(x: number, y: number, z: number, w: number, h: number, d: number, side: THREE.Color, top: THREE.Color, band = false) {
  let geometry = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y + h / 2, z);
  if (band) {
    const all = geometry;
    const keep = (name: string) => {
      const from = all.getAttribute(name);
      const kept: number[] = [];
      for (let i = 0; i < from.count; i++) if (Math.abs(all.getAttribute('normal').getY(i)) < 0.5) for (let k = 0; k < from.itemSize; k++) kept.push(from.array[i * from.itemSize + k]);
      return new THREE.Float32BufferAttribute(kept, from.itemSize);
    };
    geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, keep(name));
    all.dispose();
  }
  const normal = geometry.getAttribute('normal');
  const colors: number[] = [];
  for (let i = 0; i < normal.count; i++) {
    const color = normal.getY(i) > 0.5 ? top : side;
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

type V = [number, number, number];

// Flat-shaded geometry built up a face at a time: walls, roofs and boxes with no bottoms, which are never seen. A
// textured shape also gets coordinates in its texture, in metres scaled by the size of the texture.
class Shape {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];

  // A rectangle from its corners, counter-clockwise from the front.
  quad(corners: [V, V, V, V], facing: V, color: THREE.Color, uvs?: [number, number][]) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i]);
      this.normal.push(...facing);
      this.color.push(color.r, color.g, color.b);
      const [u, v] = uvs?.[i] ?? [0, 0];
      this.uv.push(u, v);
    }
  }

  // An upright wall from (ax, az) to (bx, bz), which faces the side from which a runs left to right. Its texture starts
  // `u0` metres along and `v0` metres up.
  wall(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, color: THREE.Color, u0 = 0, v0 = 0, size = { width: 1, height: 1 }) {
    const length = Math.hypot(bx - ax, bz - az);
    const facing: V = [-(bz - az) / length, 0, (bx - ax) / length];
    const [ua, ub] = [u0 / size.width, (u0 + length) / size.width];
    const [va, vb] = [v0 / size.height, (v0 + y1 - y0) / size.height];
    this.quad([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], facing, color, [[ua, va], [ub, va], [ub, vb], [ua, vb]]);
    return length;
  }

  // Four walls round a rectangle, with the texture running on round its corners.
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: THREE.Color, u0 = 0, v0 = 0, size?: { width: number; height: number }) {
    let u = u0;
    u += this.wall(x0, z1, x1, z1, y0, y1, color, u, v0, size);
    u += this.wall(x1, z1, x1, z0, y0, y1, color, u, v0, size);
    u += this.wall(x1, z0, x0, z0, y0, y1, color, u, v0, size);
    this.wall(x0, z0, x0, z1, y0, y1, color, u, v0, size);
  }

  top(x0: number, z0: number, x1: number, z1: number, y: number, color: THREE.Color) {
    this.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], color);
  }

  // A box from its center at the base, `w` across x and `d` across z.
  box(x: number, y: number, z: number, w: number, h: number, d: number, side: THREE.Color, top = side) {
    const [x0, x1, z0, z1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    this.walls(x0, z0, x1, z1, y, y + h, side);
    this.top(x0, z0, x1, z1, y + h, top);
  }

  geometry(textured: boolean) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    if (textured) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const color = (hex: string) => new THREE.Color(hex);
// Each style's own range of wall colors, which tint its texture.
const TINTS: Record<FacadeStyle, THREE.Color[]> = {
  glass: ['#9fb4c4', '#a9bdb9', '#b9c3cc', '#8ea3b4', '#c3c9cf', '#a6b0a5'].map(color),
  grid: ['#d9d4c8', '#c9c3b6', '#b7b2a6', '#d6cbb8', '#a8b0b8', '#c4b8a3'].map(color),
  ribbon: ['#d8d8d2', '#c2c8cc', '#d4cfc2', '#b9c0c4', '#cfc6b5'].map(color),
  flats: ['#f0e6d4', '#e6d9c2', '#d9e0dc', '#f2dccb', '#e4e4dc', '#d8cdb6'].map(color),
  brick: ['#e8b9a0', '#d9a58e', '#c99a86', '#e6c4a8', '#cf9f80'].map(color),
};
const WHITE = color('#ffffff');
// Detailed up to this far from the tower: nearer buildings get shop fronts, ledges, parapets, balconies and clutter on
// their roofs; past it, only their textures and their tallest parts.
const NEAR = 150;
// No building stands nearer the tower's walls than this, which leaves room for its paving and a street.
const GAP = 26;

// The shapes of the city round a building whose plan is `width` by `depth`, centred on the origin: one for each facade
// style and one for everything plain, and where the water tanks and antennas stand.
export function cityParts(width: number, depth: number) {
  const random = seeded(4242);
  const detail = seeded(1618);
  const plain = new Shape();
  const facades = Object.fromEntries([...FACADE_STYLES, 'shop'].map(style => [style, new Shape()])) as Record<FacadeStyle | 'shop', Shape>;
  const tanks: THREE.Matrix4[] = [];
  const antennas: THREE.Matrix4[] = [];
  const trees: Piece[] = [];
  const benches: Piece[] = [];
  const cars: Piece[] = [];
  const footprints: [number, number, number, number][] = [];
  let shops = 0;
  // The square round the tower: the four blocks it stands between, out to the first roads, paved as one.
  const [PLAZA_W, PLAZA_D] = [PLAZA, PLAZA];
  const clear = (x: number, z: number, size: number) => Math.abs(x) < width / 2 + GAP + size && Math.abs(z) < depth / 2 + GAP + size;
  const pick = <T,>(list: readonly T[]) => list[Math.floor(detail() * list.length)];
  // Streets: a ring road round the block, then a grid out to the haze, with a raised pavement on every block.
  const road = color('#4b5054');
  const pavement = color('#8d918c');
  const kerb = color('#a3a69f');
  const street = -DROP;
  for (let k = -8; k <= 8; k++) {
    const at = k * 48;
    // The roads one way sit a touch higher than the other, so the two do not flicker where they cross.
    plain.box(at, street, 0, 12, 0.04, 900, road);
    plain.box(0, street, at, 900, 0.05, 12, road);
  }
  plain.box(0, street, 0, PLAZA_W, 0.15, PLAZA_D, kerb, pavement);
  grounds(plain, width, depth, street);
  for (let gx = -8; gx < 8; gx++) for (let gz = -8; gz < 8; gz++) {
    const [cx, cz] = [gx * 48 + 24, gz * 48 + 24];
    if (Math.hypot(cx, cz) > 400 || (Math.abs(cx) < PLAZA_W / 2 && Math.abs(cz) < PLAZA_D / 2)) continue;
    plain.box(cx, street, cz, 36, 0.15, 36, kerb, pavement);
  }
  // Towers on the blocks between the streets: low near the building, taller and denser further out.
  for (let gx = -8; gx < 8; gx++) for (let gz = -8; gz < 8; gz++) {
    const [cx, cz] = [gx * 48 + 24, gz * 48 + 24];
    const far = Math.hypot(cx, cz);
    if (far > 380) continue;
    for (let i = 0; i < 4; i++) {
      const [x, z] = [cx + (i % 2 ? 9 : -9) + (random() - 0.5) * 4, cz + (i < 2 ? 9 : -9) + (random() - 0.5) * 4];
      const size = 10 + random() * 6;
      if (clear(x, z, size / 2)) continue;
      if (far < 120 && random() < 0.35) continue;
      // Most stop well below the roof; a few further out rise past it.
      const tall = far < 110 ? 6 + random() * 12 : far < 200 ? 10 + random() * 26 : 20 + random() * (random() < 0.15 ? 90 : 50);
      const length = size * (0.8 + random() * 0.4);
      building(x, z, size, length, tall, far < NEAR);
    }
  }
  furnish();

  function building(x: number, z: number, w: number, d: number, tall: number, near: boolean) {
    const r = detail();
    const style: FacadeStyle = tall > 40 ? (r < 0.5 ? 'glass' : r < 0.8 ? 'grid' : 'ribbon')
      : tall > 18 ? (r < 0.3 ? 'grid' : r < 0.5 ? 'ribbon' : r < 0.75 ? 'flats' : 'glass')
      : r < 0.45 ? 'brick' : r < 0.8 ? 'flats' : 'grid';
    const tint = pick(TINTS[style]);
    const roof = tint.clone().multiplyScalar(0.55);
    const size = FACADE_SIZE[style];
    const u0 = Math.floor(detail() * 4) * size.width / 4;
    const [x0, x1, z0, z1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    // With room for the awnings and balconies that stand out from the walls.
    footprints.push([x0 - 1.2, z0 - 1.2, x1 + 1.2, z1 + 1.2]);
    // Shop fronts along the street, under an awning ledge, on most of the nearer buildings that are not glass.
    let base = street;
    if (near && style !== 'glass' && detail() < 0.7) {
      // Neighbours can touch, so each awning sits a centimetre or so off the last one's height, not flickering with it.
      const awning = street + SHOP_HEIGHT + (shops++ % 9) * 0.012;
      facades.shop.walls(x0, z0, x1, z1, street, awning, WHITE, Math.floor(detail() * 2) * 6, 0, FACADE_SIZE.shop);
      plain.box(x, awning - 0.3, z, w + 0.5, 0.3, d + 0.5, tint.clone().multiplyScalar(0.7));
      base = awning;
    }
    // Taller buildings often step in for their top storeys.
    const stepped = tall > 26 && detail() < 0.55;
    const lower = stepped ? street + tall * (0.55 + detail() * 0.2) : street + tall;
    facades[style].walls(x0, z0, x1, z1, base, lower, tint, u0, 0, size);
    // The top roof: its corners and height.
    let crown = [x0, z0, x1, z1, lower];
    if (stepped) {
      const inset = Math.min(1.5 + detail() * 2.5, w / 2 - 3, d / 2 - 3);
      const upper = [x0 + inset, z0 + inset, x1 - inset, z1 - inset] as const;
      if (near) ledge(x0, z0, x1, z1, lower, tint, roof);
      else plain.top(x0, z0, x1, z1, lower, roof);
      facades[style].walls(...upper, lower, street + tall, tint, u0, lower - base, size);
      crown = [...upper, street + tall];
    }
    const [rx0, rz0, rx1, rz1, ry] = crown;
    const [rw, rd] = [rx1 - rx0, rz1 - rz0];
    const [mx, mz] = [(rx0 + rx1) / 2, (rz0 + rz1) / 2];
    if (!near) {
      plain.top(rx0, rz0, rx1, rz1, ry, roof);
      // From far off, only what breaks the skyline: a plant room on some, a mast on the tallest.
      if (detail() < 0.35) plain.box(mx, ry, mz, rw * 0.5, 2 + detail() * 5, rd * 0.5, tint.clone().multiplyScalar(0.85), roof);
      if (tall > 60 && detail() < 0.5) antenna(mx + (detail() - 0.5) * rw * 0.3, ry, mz + (detail() - 0.5) * rd * 0.3, 8 + detail() * 14);
      return;
    }
    // Nearer, a slab at the top with a ledge, a parapet round it and what stands on a roof.
    ledge(rx0, rz0, rx1, rz1, ry, tint, roof);
    const rim = tint.clone().multiplyScalar(0.82);
    const [t, h] = [0.25, 0.8];
    plain.box(mx, ry, rz0 + t / 2, rw, h, t, rim);
    plain.box(mx, ry, rz1 - t / 2, rw, h, t, rim);
    plain.box(rx0 + t / 2, ry, mz, t, h, rd - 2 * t, rim);
    plain.box(rx1 - t / 2, ry, mz, t, h, rd - 2 * t, rim);
    if (style === 'flats') balconies(x0, z0, x1, z1, base, lower, tint);
    // Roof clutter, kept clear of the parapet: plant boxes, a stair hut, a water tank, antennas.
    const spot = (margin: number) => [rx0 + margin + detail() * (rw - 2 * margin), rz0 + margin + detail() * (rd - 2 * margin)];
    const metal = color('#8e9499');
    for (let n = Math.floor(detail() * 3); n > 0; n--) {
      const [bx, bz] = spot(2.5);
      plain.box(bx, ry, bz, 1.2 + detail() * 2.2, 0.8 + detail() * 1.4, 1.2 + detail() * 2.2, metal, color('#a5abb0'));
    }
    if (detail() < 0.6) {
      const [hx, hz] = spot(2.6);
      plain.box(hx, ry, hz, 2.6, 2.6, 3, tint.clone().multiplyScalar(0.9), roof);
    }
    if (style !== 'glass' && detail() < 0.45) {
      const [tx, tz] = spot(2.4);
      const [radius, height, legs] = [1.1 + detail() * 0.8, 2.4 + detail() * 1.6, 1.8 + detail() * 1.2];
      // The stand: four legs and a deck under the tank.
      for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) plain.box(tx + lx * radius * 0.65, ry, tz + lz * radius * 0.65, 0.16, legs, 0.16, color('#4a4f54'));
      plain.box(tx, ry + legs, tz, radius * 2.1, 0.12, radius * 2.1, color('#4a4f54'));
      tanks.push(new THREE.Matrix4().compose(new THREE.Vector3(tx, ry + legs + 0.12, tz), new THREE.Quaternion(), new THREE.Vector3(radius, height, radius)));
    }
    if (tall > 22 && detail() < 0.5) {
      const [ax, az] = spot(1.5);
      antenna(ax, ry, az, 4 + detail() * 8);
      if (detail() < 0.5) antenna(ax + 1.2, ry, az + 0.6, 2 + detail() * 4);
    }
  }

  // A roof slab that stands proud of the walls, `y` its top: it is the roof itself, so nothing else lies at that height.
  function ledge(x0: number, z0: number, x1: number, z1: number, y: number, tint: THREE.Color, roof: THREE.Color) {
    const o = 0.3;
    plain.walls(x0 - o, z0 - o, x1 + o, z1 + o, y - 0.45, y, tint.clone().multiplyScalar(0.92));
    plain.top(x0 - o, z0 - o, x1 + o, z1 + o, y, roof);
  }

  // A balcony slab on each storey of the two longer faces, below the railings the texture draws.
  function balconies(x0: number, z0: number, x1: number, z1: number, base: number, until: number, tint: THREE.Color) {
    const slab = tint.clone().multiplyScalar(0.9);
    const alongX = x1 - x0 >= z1 - z0;
    const [mid, span] = alongX ? [(x0 + x1) / 2, x1 - x0 - 0.8] : [(z0 + z1) / 2, z1 - z0 - 0.8];
    for (let y = base + CITY_STOREY; y < until - 1; y += CITY_STOREY) {
      if (alongX) for (const zz of [z0 - 0.55, z1 + 0.55]) plain.box(mid, y - 0.15, zz, span, 0.15, 1.1, slab);
      else for (const xx of [x0 - 0.55, x1 + 0.55]) plain.box(xx, y - 0.15, mid, 1.1, 0.15, span, slab);
    }
  }

  function antenna(x: number, y: number, z: number, height: number) {
    antennas.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(0.14, height, 0.14)));
  }

  // Street furniture near the tower: trees and benches along the pavements, more of them on the open squares round
  // the tower, and cars parked along the kerbs. Nothing stands in a building, its awnings or the tower.
  function furnish() {
    const placed = (x: number, z: number, angle: number, scale = 1) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, street + 0.15, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle), new THREE.Vector3(scale, scale, scale));
    const free = (x: number, z: number, margin: number) =>
      !(Math.abs(x) < width / 2 + TOWER_CLEAR + margin && Math.abs(z) < depth / 2 + TOWER_CLEAR + margin)
      && footprints.every(([x0, z0, x1, z1]) => x < x0 - margin || x > x1 + margin || z < z0 - margin || z > z1 + margin)
      && !unplanted(x, z, margin);
    // Nothing stands this near the tower's walls: the view out of its windows is drawn from the middle of the tower, and
    // from there anything close by would stand in front of the paving just outside, smeared across it.
    const TOWER_CLEAR = 9;
    // The paving round the tower, which covers the roads where they would run under it.
    const onPlaza = (x: number, z: number, margin: number) => Math.abs(x) < PLAZA_W / 2 + margin && Math.abs(z) < PLAZA_D / 2 + margin;
    const shade = () => new THREE.Color().setScalar(0.82 + detail() * 0.18);
    const tree = (x: number, z: number) => {
      if (!free(x, z, 1.6)) return false;
      trees.push({ matrix: placed(x, z, detail() * Math.PI * 2, 0.8 + detail() * 0.45), color: shade() });
      return true;
    };
    const bench = (x: number, z: number, angle: number) => {
      if (free(x, z, 1.2)) benches.push({ matrix: placed(x, z, angle), color: shade() });
    };
    for (let gx = -8; gx < 8; gx++) for (let gz = -8; gz < 8; gz++) {
      const [cx, cz] = [gx * 48 + 24, gz * 48 + 24];
      if (Math.hypot(cx, cz) > NEAR + 10) continue;
      // A row of trees round the edge of each block, 1.3 m in from the kerb, with a bench facing the road between some.
      for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const facing = Math.atan2(nx, nz);
        for (let t = -15; t <= 15; t += 7.5) {
          const [x, z] = [cx + nx * 16.7 + nz * t, cz + nz * 16.7 + nx * t];
          tree(x, z);
          if (t < 15 && detail() < 0.3) bench(x + nz * 3.75 - nx * 0.4, z + nx * 3.75 - nz * 0.4, facing);
        }
      }
      // A block with no buildings on it is a square: trees in a loose grid, with benches beside some of them.
      if (footprints.some(([x0, z0, x1, z1]) => x1 > cx - 18 && x0 < cx + 18 && z1 > cz - 18 && z0 < cz + 18)) continue;
      for (let i = -10; i <= 10; i += 10) for (let j = -10; j <= 10; j += 10) {
        const [x, z] = [cx + i + (detail() - 0.5) * 3, cz + j + (detail() - 0.5) * 3];
        if (detail() < 0.75 && tree(x, z) && detail() < 0.5) bench(x + 2.2, z, -Math.PI / 2);
      }
    }
    // Cars along both kerbs of each road, clear of the crossings, the tower and anything else on the road.
    const paints = ['#c9ccd0', '#2b2f36', '#8f1d1d', '#1f3f73', '#e8e6e0', '#5b6168', '#2f5a3a', '#b8862f', '#6d1f4f'].map(color);
    for (let k = -3; k <= 3; k++) {
      const line = k * 48;
      for (const side of [-4.3, 4.3]) for (let along = -NEAR; along <= NEAR; along += 6.2) {
        const crossing = ((along % 48) + 48) % 48;
        if (crossing < 12 || crossing > 36 || detail() > 0.42) continue;
        for (const [x, z, angle] of [[line + side, along, 0], [along, line + side, Math.PI / 2]] as const) {
          if (Math.hypot(x, z) > NEAR || !free(x, z, 1.5) || onPlaza(x, z, 3)) continue;
          cars.push({ matrix: placed(x, z, angle + (detail() < 0.5 ? Math.PI : 0)).setPosition(x, street + 0.05, z), color: pick(paints) });
        }
      }
    }
  }

  return { plain, facades, tanks, antennas, trees, benches, cars, footprints };
}

type Piece = { matrix: THREE.Matrix4; color: THREE.Color };

// A small model from colored parts, for drawing as instances: each part's own color, which an instance's tints. A part
// that is itself a model keeps its colors, tinted by the one given.
function model(parts: [THREE.BufferGeometry, string][]) {
  const geometry = mergeGeometries(parts.map(([part, hex]) => {
    const flat = part.index ? part.toNonIndexed() : part;
    const { r, g, b } = new THREE.Color(hex);
    const own = flat.getAttribute('color');
    const count = flat.getAttribute('position').count;
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) =>
      own ? [own.getX(i) * r, own.getY(i) * g, own.getZ(i) * b] : [r, g, b]).flat(), 3));
    flat.deleteAttribute('uv');
    return flat;
  }));
  for (const [part] of parts) part.dispose();
  return geometry;
}

// A tree, 4–5 m tall; a bench, its seat along x; a car, 4.3 m long along z.
const TREE = () => model([
  [new THREE.CylinderGeometry(0.12, 0.17, 2.4, 6, 1, true).translate(0, 1.2, 0), '#6b4f3a'],
  [new THREE.IcosahedronGeometry(1.6, 0).scale(1, 1.15, 1).translate(0, 3.3, 0), '#5f8a45'],
  [new THREE.IcosahedronGeometry(1.0, 0).translate(0.7, 2.7, 0.4), '#6f9a50'],
]);
const BENCH = () => model([
  [new THREE.BoxGeometry(1.8, 0.07, 0.5).translate(0, 0.45, 0), '#8a6a48'],
  [new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 0.72, -0.24), '#8a6a48'],
  [new THREE.BoxGeometry(0.07, 0.45, 0.5).translate(-0.75, 0.22, 0), '#3b3f44'],
  [new THREE.BoxGeometry(0.07, 0.45, 0.5).translate(0.75, 0.22, 0), '#3b3f44'],
]);
const CAR = () => model([
  [new THREE.BoxGeometry(1.8, 0.7, 4.3).translate(0, 0.65, 0), '#ffffff'],
  [new THREE.BoxGeometry(1.6, 0.55, 2.2).translate(0, 1.27, -0.2), '#3a4552'],
  // The wheels, a pair to an axle.
  [new THREE.BoxGeometry(1.85, 0.6, 0.6).translate(0, 0.3, 1.35), '#1d1f22'],
  [new THREE.BoxGeometry(1.85, 0.6, 0.6).translate(0, 0.3, -1.35), '#1d1f22'],
]);

// Whether a point lies between the tower and the first row of buildings round it, which is where the windows' view
// meets the pavement (see windowMaterial).
export function beforeTheBuildings(width: number, depth: number, x: number, z: number) {
  return Math.abs(x) < width / 2 + GAP && Math.abs(z) < depth / 2 + GAP;
}

// How the roof is lit, for the street furniture that is lit once, when it is built (see `street`).
export type Daylight = { sun: THREE.Color; sunIntensity: number; sunFrom: THREE.Vector3; sky: THREE.Color; ground: THREE.Color; fillIntensity: number };

// Lights a geometry's vertex colors as a Lambert material would be lit by `light`: a hemisphere light from straight up
// and a directional sun, each irradiance over π.
function bake(geometry: THREE.BufferGeometry, light: Daylight) {
  const [normal, colors] = [geometry.getAttribute('normal'), geometry.getAttribute('color')];
  const towards = light.sunFrom.clone().normalize();
  const [n, sky, lit] = [new THREE.Vector3(), new THREE.Color(), new THREE.Color()];
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i).normalize();
    sky.copy(light.ground).lerp(light.sky, 0.5 * n.y + 0.5).multiplyScalar(light.fillIntensity);
    lit.copy(light.sun).multiplyScalar(light.sunIntensity * Math.max(0, n.dot(towards))).add(sky).multiplyScalar(1 / Math.PI);
    colors.setXYZ(i, colors.getX(i) * lit.r, colors.getY(i) * lit.g, colors.getZ(i) * lit.b);
  }
}

// The street furniture before the buildings, as one mesh that is drawn indoors as well, seen through the windows. The
// windows' view lays everything there onto the pavement, which is right for the pavement but would stretch a tree,
// a bench or a car along it, so these are left out of that view and drawn for real. Their light is baked in, so a
// blackout indoors does not darken them, and they take the outdoor haze only out on the roof.
function street(pieces: [THREE.BufferGeometry, Piece[], glow?: boolean][], light: Daylight) {
  const parts: THREE.BufferGeometry[] = [];
  for (const [model, placed, glow] of pieces) for (const { matrix, color } of placed) {
    const part = model.clone().applyMatrix4(matrix);
    const colors = part.getAttribute('color');
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colors.getX(i) * color.r, colors.getY(i) * color.g, colors.getZ(i) * color.b);
    // Lamps give their own light.
    if (!glow) bake(part, light);
    parts.push(part);
  }
  const mesh = new THREE.Mesh(parts.length ? mergeGeometries(parts) : new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  for (const part of parts) part.dispose();
  return mesh;
}

// Round the tower, out to the first roads: lawns, paths to the three exits, a fountain to the west of the main
// entrance, a bus stop on the east side and, outside the main entrance, a forecourt (see `surroundings`). The roads
// next to it are marked, with traffic lights at their crossings. All of it is in the tower's own coordinates: x east,
// z south, the main entrance in the middle of the south side.
const NAME = [4.1, 26.5] as const;
const FOUNTAIN = [-16, 31] as const;
const SHELTER = { x0: 38.9, x1: 41.7, z0: 22, z1: 28 };
// The drop-off on the road by the end of the main path, east of the zebra crossing there.
const BAY = [11, 20] as const;
// Where trees are kept away from: the drop-off and the bollards beside it, the fountain, and the bus shelter.
export const unplanted = (x: number, z: number, margin = 0) =>
  (Math.abs(x) < 22 + margin && z > PLAZA / 2 - 4 - margin && z < PLAZA / 2 + margin)
  || Math.hypot(x - FOUNTAIN[0], z - FOUNTAIN[1]) < 7 + margin
  || (x > SHELTER.x0 - 1 - margin && z > SHELTER.z0 - 1 - margin && z < SHELTER.z1 + 1 + margin);
// The roads marked, and their crossings, out to this far from the tower's middle.
const MARKED = 90;
export const RING = 48;
const ROAD_W = 12;

// Lawn, the paths across it and the road markings, drawn flat into `plain`. `street` is the height of the road.
function grounds(plain: Shape, width: number, depth: number, street: number) {
  const pave = street + 0.15;
  const [inner, outer] = [[width / 2 + 0.62 + 2.5, depth / 2 + 0.62 + 2.5], PLAZA / 2 - 3];
  // The lawn, in mown stripes 3 m wide, with the paths and paving left out of it.
  type Hole = [number, number, number, number];
  const holes: Hole[] = [
    [-inner[0], -inner[1], inner[0], inner[1]],
    [-9, 0, 9, depth / 2 + 8],
    [-2.5, 0, 2.5, outer],
    [FOUNTAIN[0] + 6, FOUNTAIN[1] - 1, -2.5, FOUNTAIN[1] + 1],
    [-outer, 10, -inner[0], 13],
    [inner[0], -13, outer, -10],
    [SHELTER.x0 - 1.2, SHELTER.z0 - 0.5, outer, SHELTER.z1 + 0.5],
  ];
  const greens = [color('#6e9a4e'), color('#79a656')];
  const edge = color('#5f7f45');
  const levels = [...new Set([...Array.from({ length: 27 }, (_, i) => -outer + i * 3), ...holes.flatMap(([, z0, , z1]) => [z0, z1])])]
    .filter(z => z >= -outer && z <= outer).sort((a, b) => a - b);
  for (let i = 0; i + 1 < levels.length; i++) {
    const [z0, z1] = [levels[i], levels[i + 1]];
    if (z1 - z0 < 1e-6) continue;
    const stripe = greens[Math.floor((z0 + outer + 1e-6) / 3) % 2];
    let x = -outer;
    for (const [hx0, , hx1] of holes.filter(([, hz0, , hz1]) => hz0 < z1 - 1e-6 && hz1 > z0 + 1e-6).sort((a, b) => a[0] - b[0])) {
      if (hx0 > x) plain.box((x + hx0) / 2, pave, (z0 + z1) / 2, hx0 - x, 0.02, z1 - z0, edge, stripe);
      x = Math.max(x, hx1);
    }
    if (outer > x) plain.box((x + outer) / 2, pave, (z0 + z1) / 2, outer - x, 0.02, z1 - z0, edge, stripe);
  }
  // Road markings on the roads round the tower: dashed middles, edge lines, zebra crossings and stop lines at each
  // crossing, and drains along the kerbs. Each road's markings lie just above it; the roads one way are a touch higher.
  const white = color('#e9e9e2');
  const dark = color('#2a2d30');
  for (const [alongX, top] of [[true, street + 0.05], [false, street + 0.04]] as const) for (const line of [-RING, 0, RING]) {
    const y = top + 0.006;
    // A flat strip, `a0` to `a1` along the road and `c0` to `c1` across it from its middle.
    const strip = (a0: number, a1: number, c0: number, c1: number, paint: THREE.Color) => alongX
      ? plain.top(a0, line + c0, a1, line + c1, y, paint) : plain.top(line + c0, a0, line + c1, a1, y, paint);
    // Under the square round the tower, the middle road is covered.
    const open = (a: number) => line !== 0 || Math.abs(a) > PLAZA / 2;
    for (const crossing of [-RING, 0, RING]) {
      if (line === 0 && crossing === 0) continue;
      for (const arm of [-1, 1]) {
        if (!open(crossing + arm * (ROAD_W / 2 + 4))) continue;
        const at = (d: number) => crossing + arm * d;
        // Zebra stripes across the road just outside the crossing, and a stop line before them on the side coming in.
        for (let c = -5.25; c <= 5.26; c += 1) strip(Math.min(at(6.5), at(9)), Math.max(at(6.5), at(9)), c - 0.25, c + 0.25, white);
        const side = arm > 0 ? [0.2, 5.6] : [-5.6, -0.2];
        strip(Math.min(at(9.4), at(9.8)), Math.max(at(9.4), at(9.8)), side[0], side[1], white);
        // Between this crossing and the next: the middle line in dashes, the edge lines, and drains.
        const reach = crossing + arm * RING / 2;
        const [from, to] = [Math.min(at(10), reach), Math.max(at(10), reach)];
        if (Math.abs(crossing) + 10 > MARKED || !open((from + to) / 2)) continue;
        for (let a = from; a + 3 <= to; a += 6) strip(a, a + 3, -0.075, 0.075, white);
        for (const c of [-5.5, 5.5]) strip(from, to, c - 0.075, c + 0.075, white);
        for (let a = from + 2; a < to; a += 12) for (const c of [-5.8, 5.8]) strip(a, a + 0.8, c - 0.2, c + 0.2, dark);
      }
    }
  }
}

const HERE: Piece = { matrix: new THREE.Matrix4(), color: new THREE.Color(1, 1, 1) };

// The faces of every sign round the tower, painted on one sheet so that they are one mesh: each a rectangle on it.
type Face = 'thirty' | 'taxi' | 'bus' | 'noParking' | 'tower' | 'station' | 'market' | 'bridge' | 'name';
const FACES: Record<Face, [number, number, number, number]> = {
  thirty: [0, 0, 256, 256], taxi: [256, 0, 512, 256], bus: [512, 0, 768, 256], noParking: [768, 0, 1024, 256],
  tower: [0, 256, 512, 384], station: [512, 256, 1024, 384], market: [0, 384, 512, 512], bridge: [512, 384, 1024, 512],
  name: [0, 512, 512, 728],
};
function signSheet() {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1024, 1024];
  const pen = canvas.getContext('2d')!;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const text = (words: string, x: number, y: number, size: number, ink: string, weight = 700) => {
    pen.fillStyle = ink;
    pen.font = `${weight} ${size}px sans-serif`;
    pen.fillText(words, x, y);
  };
  const round = (x: number, ring: string, fill: string) => {
    pen.fillStyle = ring;
    pen.beginPath(); pen.arc(x + 128, 128, 120, 0, Math.PI * 2); pen.fill();
    pen.fillStyle = fill;
    pen.beginPath(); pen.arc(x + 128, 128, 92, 0, Math.PI * 2); pen.fill();
  };
  // 30: a red ring round a white disc.
  round(0, '#c8231d', '#f4f4f0');
  text('30', 128, 136, 120, '#16181a', 800);
  // A taxi rank and a bus stop, as square blue panels.
  for (const [x, top, below] of [[256, 'TAXI', 'RANK'], [512, 'BUS', 'STOP']] as const) {
    pen.fillStyle = '#1f4f9c';
    pen.fillRect(x + 6, 6, 244, 244);
    pen.strokeStyle = '#f4f4f0';
    pen.lineWidth = 8;
    pen.strokeRect(x + 18, 18, 220, 220);
    text(top, x + 128, 100, 78, top === 'TAXI' ? '#f2c230' : '#f4f4f0', 800);
    text(below, x + 128, 176, 54, '#f4f4f0');
  }
  // No parking: a blue disc in a red ring, crossed out.
  round(768, '#c8231d', '#1f4f9c');
  pen.strokeStyle = '#c8231d';
  pen.lineWidth = 26;
  pen.beginPath(); pen.moveTo(768 + 62, 62); pen.lineTo(768 + 194, 194); pen.stroke();
  // Street names, white on dark green.
  for (const [face, words] of [['tower', 'TOWER STREET'], ['station', 'STATION ROAD'], ['market', 'MARKET STREET'], ['bridge', 'BRIDGE STREET']] as const) {
    const [x0, y0, x1, y1] = FACES[face];
    pen.fillStyle = '#1d4a35';
    pen.fillRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8);
    pen.strokeStyle = '#f4f4f0';
    pen.lineWidth = 5;
    pen.strokeRect(x0 + 14, y0 + 14, x1 - x0 - 28, y1 - y0 - 28);
    text(words, (x0 + x1) / 2, (y0 + y1) / 2 + 3, 58, '#f4f4f0');
  }
  // The building's name, cut in stone.
  pen.fillStyle = '#bdb6a8';
  pen.fillRect(0, 512, 512, 216);
  text('OFFICE', 256, 512 + 76, 78, '#33363a', 600);
  text('TOWER', 256, 512 + 158, 78, '#33363a', 600);
  const sheet = new THREE.CanvasTexture(canvas);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 4;
  return sheet;
}
// One sign face, `w` by `h`, centred at (x, y, z) and facing `angle` round from +z.
function face(name: Face, w: number, h: number, x: number, y: number, z: number, angle: number) {
  const [x0, y0, x1, y1] = FACES[name];
  const plane = new THREE.PlaneGeometry(w, h);
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / 1024, 1 - (y1 - uv.getY(i) * (y1 - y0)) / 1024);
  return plane.rotateY(angle).translate(x, y, z);
}

// What stands round the tower, `depth` being the tower's depth: what is before the buildings is drawn for real, and `far`,
// the rest, is part of the city. `lit` takes the daylight like the rest
// of the street furniture; `glowing` (lamps, traffic lights, the canopy's underside) keeps its own color; `signs` are
// the faces on the sign sheet.
export function surroundings(width: number, depth: number) {
  const front = depth / 2 + 0.62;
  const street = -DROP;
  const pave = street + 0.15;
  const lawn = pave + 0.02;
  const kerb = PLAZA / 2;
  const road = street + 0.05;
  const lit: [THREE.BufferGeometry, string][] = [];
  const glowing: [THREE.BufferGeometry, string][] = [];
  const signs: THREE.BufferGeometry[] = [];
  const at = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
  const post = (r: number, h: number, x: number, y: number, z: number, sides = 8) => new THREE.CylinderGeometry(r, r, h, sides).translate(x, y + h / 2, z);
  const STEEL = '#3b3f44';

  // ---------- The forecourt outside the main entrance ----------
  // The step, the full width of the doors and the lights beside them, and the mat on it.
  lit.push([at(8, -pave, 1.4, 0, pave, front + 0.7), '#b9b3a6'], [at(2.6, 0.012, 1.1, 0, 0, front + 0.6), '#2b2f33']);
  // A paved apron before the step, the path to the road, darker, with a pale border, and the name on a stone block.
  lit.push([at(18, 0.006, depth / 2 + 8 - front - 1.4, 0, pave, (front + 1.4 + depth / 2 + 8) / 2), '#a7a49c']);
  lit.push([at(4.4, 0.012, kerb - front - 1.4, 0, pave, (front + 1.4 + kerb) / 2), '#6e6a64']);
  for (const x of [-2.35, 2.35]) lit.push([at(0.3, 0.014, kerb - front - 1.4, x, pave, (front + 1.4 + kerb) / 2), '#c4bfb3']);
  lit.push([at(2.6, 1.1, 0.45, NAME[0], pave, NAME[1]), '#bdb6a8'], [at(2.8, 0.08, 0.6, NAME[0], pave, NAME[1]), '#8f8a80']);
  signs.push(face('name', 2.3, 0.97, NAME[0], pave + 0.55, NAME[1] - 0.226, Math.PI), face('name', 2.3, 0.97, NAME[0], pave + 0.55, NAME[1] + 0.226, 0));
  // Planters, two either side of the canopy, each with a shrub.
  for (const x of [-7.6, -6.2, 6.2, 7.6]) {
    lit.push([at(1.1, 0.8, 1.1, x, pave, front + 1.1), '#30353a']);
    lit.push([new THREE.IcosahedronGeometry(0.62, 0).scale(1, 0.85, 1).translate(x, pave + 1.25, front + 1.1), x < -7 || x > 7 ? '#4f7a3c' : '#5c8a45']);
  }
  // The canopy, a dark grey slab over the step just above the glass, with square downlights in its underside. Daylight
  // would leave its underside nearly black, so it keeps its own color, as if lit by its lights and the street.
  glowing.push([at(11, 0.26, 3.4, 0, 3.42, front + 1.7), '#555a60']);
  for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [front + 1, front + 2.6]) glowing.push([at(0.32, 0.01, 0.32, x, 3.41, z), '#fff3d4']);
  // Bollards along the kerb, but at the path and the drop-off.
  for (let x = -20.25; x <= 20.3; x += 1.5) {
    if (Math.abs(x) < 3.5 || Math.abs(Math.abs(x) - (ROAD_W / 2 + 0.7)) < 0.8 || (x > BAY[0] - 0.5 && x < BAY[1] + 0.5)) continue;
    lit.push([post(0.1, 0.9, x, pave, kerb - 0.5), STEEL], [post(0.105, 0.06, x, pave + 0.71, kerb - 0.5), '#d8dadb']);
  }
  // The drop-off: a bay marked in yellow on the road, a taxi in it and its sign, a bench and a bike rack.
  const bay = (BAY[0] + BAY[1]) / 2;
  for (const [w, d, x, z] of [[9, 0.15, bay, kerb + 0.3], [9, 0.15, bay, kerb + 2.6], [0.15, 2.45, BAY[0], kerb + 1.45], [0.15, 2.45, BAY[1], kerb + 1.45]] as const) {
    lit.push([at(w, 0.008, d, x, road, z), '#e0b52e']);
  }
  const taxi = CAR().rotateY(Math.PI / 2).translate(bay + 0.4, road, kerb + 1.45);
  const paint = taxi.getAttribute('color');
  for (let i = 0; i < paint.count; i++) if (paint.getX(i) === 1 && paint.getY(i) === 1) paint.setXYZ(i, 0.88, 0.69, 0.13);
  lit.push([taxi, '#ffffff'], [at(0.8, 0.2, 0.35, bay + 0.2, road + 1.55, kerb + 1.45), '#f3efe0']);
  lit.push([post(0.05, 2.6, BAY[1] + 0.8, pave, kerb - 0.4), STEEL], [at(0.62, 0.62, 0.04, BAY[1] + 0.8, pave + 2.05, kerb - 0.4), '#6b7076']);
  signs.push(face('taxi', 0.58, 0.58, BAY[1] + 0.8, pave + 2.36, kerb - 0.375, 0), face('noParking', 0.58, 0.58, BAY[1] + 0.8, pave + 2.36, kerb - 0.425, Math.PI));
  lit.push([BENCH().translate(-9.5, pave, kerb - 1.6), '#ffffff']);
  for (let i = 0; i < 4; i++) {
    const x = -15.8 + i * 0.9;
    for (const dz of [-0.3, 0.3]) lit.push([at(0.05, 0.8, 0.05, x, pave, kerb - 1.6 + dz), STEEL]);
    lit.push([at(0.05, 0.05, 0.65, x, pave + 0.8, kerb - 1.6), STEEL]);
  }

  // ---------- The fountain, west of the main path ----------
  const [fx, fz] = FOUNTAIN;
  const stone = '#c9c2b4';
  const water = '#6ba4c4';
  const foam = '#9cc9dc';
  lit.push([post(6.5, 0.025, fx, lawn - 0.005, fz, 32), '#b3ada2']);
  lit.push([new THREE.CylinderGeometry(4.2, 4.3, 0.55, 32, 1, true).translate(fx, lawn + 0.27, fz), stone]);
  lit.push([new THREE.RingGeometry(3.9, 4.2, 32).rotateX(-Math.PI / 2).translate(fx, lawn + 0.55, fz), '#ddd6c8']);
  lit.push([new THREE.CircleGeometry(3.9, 32).rotateX(-Math.PI / 2).translate(fx, lawn + 0.5, fz), water]);
  lit.push([post(0.45, 1.1, fx, lawn + 0.5, fz, 12), stone]);
  lit.push([new THREE.CylinderGeometry(1.7, 0.5, 0.35, 20, 1, true).translate(fx, lawn + 1.42, fz), stone]);
  lit.push([new THREE.CircleGeometry(1.62, 20).rotateX(-Math.PI / 2).translate(fx, lawn + 1.56, fz), water]);
  lit.push([post(0.22, 0.75, fx, lawn + 1.6, fz, 10), stone]);
  lit.push([new THREE.CylinderGeometry(0.85, 0.25, 0.25, 16, 1, true).translate(fx, lawn + 2.45, fz), stone]);
  lit.push([new THREE.CircleGeometry(0.8, 16).rotateX(-Math.PI / 2).translate(fx, lawn + 2.55, fz), water]);
  // The water: a jet from the top, and thin sheets falling almost straight from each bowl's rim. Sunlight would shade
  // their sides grey like the stone, so they keep their own pale blue.
  glowing.push([new THREE.ConeGeometry(0.12, 0.8, 8).translate(fx, lawn + 2.95, fz), '#cfe8f2']);
  glowing.push([new THREE.CylinderGeometry(0.84, 0.9, 0.9, 16, 1, true).translate(fx, lawn + 2.05, fz), foam]);
  glowing.push([new THREE.CylinderGeometry(1.66, 1.74, 1.02, 24, 1, true).translate(fx, lawn + 1.04, fz), foam]);
  // Benches round it, facing it.
  for (const angle of [0.6, Math.PI - 0.6, Math.PI + 0.9]) {
    const [bx, bz] = [fx + Math.sin(angle) * 5.6, fz + Math.cos(angle) * 5.6];
    lit.push([BENCH().rotateY(angle + Math.PI).translate(bx, lawn, bz), '#ffffff']);
  }

  // ---------- The bus stop, on the east side ----------
  const { x0, x1, z0, z1 } = SHELTER;
  lit.push([at(x1 - x0 + 0.3, 0.08, z1 - z0 + 0.3, (x0 + x1) / 2, pave + 2.5, (z0 + z1) / 2), '#3f454b']);
  lit.push([at(0.05, 2.1, z1 - z0, x0, pave + 0.35, (z0 + z1) / 2), '#a8c8d6']);
  for (const z of [z0, z1]) lit.push([at(x1 - x0, 2.1, 0.05, (x0 + x1) / 2, pave + 0.35, z), '#a8c8d6']);
  for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) lit.push([at(0.08, 2.5, 0.08, x, pave, z), STEEL]);
  lit.push([BENCH().rotateY(Math.PI / 2).translate(x0 + 0.5, pave, (z0 + z1) / 2), '#ffffff']);
  lit.push([post(0.05, 2.8, x1 - 0.2, pave, z0 - 1.2), STEEL], [at(0.04, 0.6, 0.6, x1 - 0.2, pave + 2.2, z0 - 1.2), '#6b7076']);
  signs.push(face('bus', 0.58, 0.58, x1 - 0.175, pave + 2.5, z0 - 1.2, Math.PI / 2), face('bus', 0.58, 0.58, x1 - 0.225, pave + 2.5, z0 - 1.2, -Math.PI / 2));

  // ---------- Streets: traffic lights, street names, streetlamps, speed signs and manholes ----------
  // At every crossing round the tower, a light on each corner, one head facing along each road: those along x show
  // red and those along z green, so the crossings agree.
  const crossings = [[-RING, -RING], [0, -RING], [RING, -RING], [-RING, 0], [RING, 0], [-RING, RING], [0, RING], [RING, RING]];
  const corner = ROAD_W / 2 + 0.7;
  for (const [cx, cz] of crossings) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [x, z] = [cx + sx * corner, cz + sz * corner];
    lit.push([post(0.08, 3.4, x, pave, z), STEEL]);
    for (const [along, angle] of [[true, sx > 0 ? -Math.PI / 2 : Math.PI / 2], [false, sz > 0 ? Math.PI : 0]] as const) {
      const [hx, hz] = [x, z];
      const head = at(0.3, 0.86, 0.26, 0, 0, 0).rotateY(angle).translate(hx, pave + 2.45, hz);
      lit.push([head, '#24272a']);
      const lamps = along ? ['#ff3b2f', '#4a3d1c', '#1b3022'] : ['#4a1c19', '#4a3d1c', '#3df06a'];
      lamps.forEach((lamp, i) => glowing.push([at(0.17, 0.17, 0.02, 0, -0.085, 0.14).rotateY(angle).translate(hx, pave + 3.13 - i * 0.27, hz), lamp]));
    }
    // A street name for each road on the corners of the square round the tower.
    if (Math.abs(cx) === RING && Math.abs(cz) === RING && Math.abs(x) < kerb && Math.abs(z) < kerb) {
      const ns: Face = cz > 0 ? 'tower' : 'bridge';
      const ew: Face = cx > 0 ? 'station' : 'market';
      lit.push([at(1.5, 0.38, 0.04, x, pave + 3.45, z), '#1d4a35'], [at(0.04, 0.38, 1.5, x, pave + 3.9, z), '#1d4a35']);
      signs.push(face(ns, 1.42, 0.34, x, pave + 3.64, z + 0.025, 0), face(ns, 1.42, 0.34, x, pave + 3.64, z - 0.025, Math.PI));
      signs.push(face(ew, 1.42, 0.34, x + 0.025, pave + 4.09, z, Math.PI / 2), face(ew, 1.42, 0.34, x - 0.025, pave + 4.09, z, -Math.PI / 2));
      lit.push([post(0.06, 0.9, x, pave + 3.4, z), STEEL]);
    }
  }
  // Streetlamps along the edge of the square, between the trees, leaning out over the road.
  for (const side of ['n', 's', 'e', 'w'] as const) for (let t = -35.25; t <= 35.3; t += 7.5) {
    const [x, z] = side === 'n' || side === 's' ? [t, (side === 's' ? 1 : -1) * (kerb - 0.7)] : [(side === 'e' ? 1 : -1) * (kerb - 0.7), t];
    if (unplanted(x, z, 0.5) || (Math.abs(t) < 8)) continue;
    const [ox, oz] = side === 'n' || side === 's' ? [0, Math.sign(z)] : [Math.sign(x), 0];
    lit.push([post(0.07, 6.2, x, pave, z), STEEL], [at(0.06 + Math.abs(ox) * 1.3, 0.06, 0.06 + Math.abs(oz) * 1.3, x + ox * 0.65, pave + 6.1, z + oz * 0.65), STEEL]);
    lit.push([at(0.5, 0.14, 0.5, x + ox * 1.3, pave + 6.0, z + oz * 1.3), '#2f3338']);
    glowing.push([at(0.4, 0.01, 0.4, x + ox * 1.3, pave + 5.99, z + oz * 1.3), '#fff1c8']);
  }
  // Speed limits by the square, facing the traffic coming along it.
  for (const [x, z, angle] of [[kerb - 0.5, -32, 0], [-(kerb - 0.5), 32, Math.PI], [32, -(kerb - 0.5), -Math.PI / 2], [-32, kerb - 0.5, Math.PI / 2]] as const) {
    lit.push([post(0.05, 2.6, x, pave, z), STEEL], [new THREE.CylinderGeometry(0.33, 0.33, 0.04, 20).rotateX(Math.PI / 2).rotateY(angle).translate(x, pave + 2.3, z), '#6b7076']);
    signs.push(face('thirty', 0.62, 0.62, x + Math.sin(angle) * 0.025, pave + 2.3, z + Math.cos(angle) * 0.025, angle));
  }
  // Manhole covers in the lanes.
  for (const line of [-RING, RING]) for (const a of [-30, -15, 18, 33]) for (const [x, z] of [[a, line + 3], [line - 3, a]]) {
    lit.push([new THREE.CylinderGeometry(0.35, 0.35, 0.012, 12).translate(x, road + 0.012, z), '#33363a']);
  }
  // The far side of the crossings lies past where the windows' view is laid out properly. What stands there goes into that
  // view with the road under it; drawn for real, it would slide along the road as the player walks.
  const near = ([part]: [THREE.BufferGeometry, string]) => {
    part.computeBoundingBox();
    const { x, z } = part.boundingBox!.getCenter(new THREE.Vector3());
    return beforeTheBuildings(width, depth, x, z);
  };
  const far = { lit: model(lit.filter(part => !near(part))), glowing: model(glowing.filter(part => !near(part))) };
  return { lit: model(lit.filter(near)), glowing: model(glowing.filter(near)), signs: mergeGeometries(signs), far };
}

// The city as meshes: a mesh for each facade style and one for everything plain, plus water tanks, antennas and the
// street furniture further off drawn as instances, and apart from those the street furniture nearer the tower. `sharp`
// is the anisotropic filtering for the facades.
function city(width: number, depth: number, sharp: number, light: Daylight) {
  const parts = cityParts(width, depth);
  const { plain, facades, tanks, antennas } = parts;
  const near = (piece: Piece) => beforeTheBuildings(width, depth, piece.matrix.elements[12], piece.matrix.elements[14]);
  const [trees, benches, cars] = [parts.trees, parts.benches, parts.cars].map(list => list.filter(piece => !near(piece)));
  const models = [TREE(), BENCH(), CAR()];
  const around = surroundings(width, depth);
  const nearby = street([[models[0], parts.trees.filter(near)], [models[1], parts.benches.filter(near)], [models[2], parts.cars.filter(near)],
    [around.lit, [HERE]], [around.glowing, [HERE], true]], light);
  const signs = new THREE.Mesh(around.signs, new THREE.MeshBasicMaterial({ map: signSheet(), color: '#d7d3ca', fog: false }));
  signs.renderOrder = DRAW_STREET;
  nearby.add(signs);
  const meshes: THREE.Object3D[] = [new THREE.Mesh(plain.geometry(false), new THREE.MeshLambertMaterial({ vertexColors: true }))];
  const textures = facadeTextures(sharp);
  for (const style of [...FACADE_STYLES, 'shop'] as const) {
    const shape = facades[style];
    if (!shape.position.length) continue;
    meshes.push(new THREE.Mesh(shape.geometry(true), new THREE.MeshLambertMaterial({ vertexColors: true, map: textures[style] })));
  }
  const tank = mergeGeometries([
    new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0),
    new THREE.ConeGeometry(1.06, 0.28, 12, 1, true).translate(0, 1.14, 0),
  ]);
  const stick = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  for (const [geometry, matrices, material] of [
    [tank, tanks, new THREE.MeshLambertMaterial({ color: '#8b7a66' })],
    [stick, antennas, new THREE.MeshLambertMaterial({ color: '#5c6166' })],
  ] as const) {
    const instances = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => instances.setMatrixAt(i, matrix));
    instances.computeBoundingSphere();
    meshes.push(instances);
  }
  for (const [geometry, pieces] of [[models[0], trees], [models[1], benches], [models[2], cars]] as const) {
    const instances = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }), pieces.length);
    pieces.forEach(({ matrix, color }, i) => {
      instances.setMatrixAt(i, matrix);
      instances.setColorAt(i, color);
    });
    instances.computeBoundingSphere();
    meshes.push(instances);
  }
  const beyond = street([[around.far.lit, [HERE]], [around.far.glowing, [HERE], true]], light);
  beyond.material.fog = true;
  meshes.push(beyond);
  return { meshes, nearby };
}

// The tower's own outside, from the street up to its roof, on the faces of its outer walls: a warm stone skin over a darker
// base, a line at every floor, narrow columns at the corners, a cornice under the parapet, and every outside window where
// `towerOuterWindows` puts it, the reception's glass front and doors among them. It is kept apart from the city so that
// the views out of the windows can be drawn without it. It is drawn only from outside: on the roof and for the menu's
// picture.
type Wall = 'n' | 's' | 'w' | 'e';
// The outer walls are 0.6 m thick, and their inner faces are the plan's edges.
const OUTER = 0.6;
const COLUMN = 0.3;
const ACROSS: Record<Wall, boolean> = { n: true, s: true, w: false, e: false };
const LENGTH = (side: Wall) => ACROSS[side] ? PLAN_W : PLAN_D;

// A box standing out from one of the outer faces: `u0` to `u1` along it (plan x on the north and south, plan z on the
// west and east), `y0` to `y1` up and `d0` to `d1` out from it. Each end named in `corners` runs on to the outer corner of
// the walls; on the north and south faces further, as far as the box stands out, so that it closes the corner and the
// west or east one meets it there without overlapping.
function onFace(side: Wall, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, color: THREE.Color,
  { top = color, band = false, corners = '' as '' | 'start' | 'end' | 'both' } = {}) {
  const past = OUTER + (ACROSS[side] ? d1 : 0);
  if (corners === 'start' || corners === 'both') u0 -= past;
  if (corners === 'end' || corners === 'both') u1 += past;
  const out = side === 'n' || side === 'w' ? -1 : 1;
  const d = out * ((ACROSS[side] ? PLAN_D : PLAN_W) / 2 + OUTER + (d0 + d1) / 2);
  const [u, w, t] = [(u0 + u1) / 2 - LENGTH(side) / 2, u1 - u0, d1 - d0];
  return ACROSS[side] ? block(u, y0, d, w, y1 - y0, t, color, top, band) : block(d, y0, u, t, y1 - y0, w, color, top, band);
}

// Glass that catches the sky: pale at its top, darker below.
function glassy(geometry: THREE.BufferGeometry, y0: number, y1: number) {
  const [low, high] = [new THREE.Color('#3f5a6c'), new THREE.Color('#a9c3d3')];
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    c.copy(low).lerp(high, THREE.MathUtils.clamp((position.getY(i) - y0) / (y1 - y0), 0, 1));
    color.setXYZ(i, c.r, c.g, c.b);
  }
  return geometry;
}

// Each window: a frame, the glass, a post down the middle and a stone sill. The entrance instead: posts across its glass
// front, a bar under the glass above the doors, and the doors in their own frame with a meeting post.
function facadeWindows(parts: THREE.BufferGeometry[]) {
  const frame = new THREE.Color('#2f3439');
  const stone = new THREE.Color('#d8cfbd');
  TOWER_PLANS.forEach((rooms, index) => {
    const y = floorY(index + 1);
    for (const { side, along, width, sill, head, entrance } of towerOuterWindows(rooms)) {
      const [u0, u1, y0, y1] = [along - width / 2, along + width / 2, y + sill, y + head];
      parts.push(onFace(side, u0 - 0.08, u1 + 0.08, y0 - 0.08, y1 + 0.08, 0, 0.05, frame));
      parts.push(glassy(onFace(side, u0, u1, y0, y1, 0.05, 0.06, frame), y0, y1));
      if (entrance) {
        const panes = Math.round(width / 2.2);
        for (let i = 1; i < panes; i++) parts.push(onFace(side, u0 + i * width / panes - 0.06, u0 + i * width / panes + 0.06, y0, y1, 0.06, 0.1, frame));
        parts.push(onFace(side, u0, u1, y0 + 2.5, y0 + 2.6, 0.06, 0.1, frame));
        parts.push(onFace(side, along - 1.25, along + 1.25, y0, y0 + 2.5, 0.06, 0.12, frame));
        parts.push(glassy(onFace(side, along - 1.15, along + 1.15, y0, y0 + 2.4, 0.12, 0.13, frame), y0, y0 + 2.4));
        parts.push(onFace(side, along - 0.03, along + 0.03, y0, y0 + 2.4, 0.13, 0.15, frame));
        continue;
      }
      parts.push(onFace(side, along - 0.04, along + 0.04, y0, y1, 0.06, 0.09, frame));
      parts.push(onFace(side, u0 - 0.15, u1 + 0.15, y0 - 0.14, y0 - 0.02, 0, 0.14, stone));
    }
  });
}

// The walls themselves. The base stops either side of the glass entrance, which comes down to the floor. Windows come
// within 0.45 m of the plan's corners, so the columns reach only COLUMN past them.
function facadeWalls(parts: THREE.BufferGeometry[], top: number) {
  const skin = new THREE.Color('#b3a894');
  const base = new THREE.Color('#6f6a62');
  const line = new THREE.Color('#c9bfab');
  const column = new THREE.Color('#a69a84');
  const entrance = towerOuterWindows(TOWER_PLANS[0]).find(window => window.entrance);
  const BASE = 0.9;
  for (const side of ['n', 's', 'w', 'e'] as const) {
    const length = LENGTH(side);
    parts.push(onFace(side, 0, length, BASE, top, 0, 0.02, skin, { band: true, corners: 'both' }));
    if (entrance?.side === side) {
      const [from, until] = [entrance.along - entrance.width / 2 - 0.08, entrance.along + entrance.width / 2 + 0.08];
      parts.push(onFace(side, 0, from, -DROP, BASE, 0, 0.1, base, { corners: 'start' }), onFace(side, until, length, -DROP, BASE, 0, 0.1, base, { corners: 'end' }));
    } else parts.push(onFace(side, 0, length, -DROP, BASE, 0, 0.1, base, { corners: 'both' }));
    for (let floor = 2; floor <= TOWER_PLANS.length; floor++) parts.push(onFace(side, 0, length, floorY(floor) - 0.35, floorY(floor) - 0.1, 0, 0.08, line, { corners: 'both' }));
    parts.push(onFace(side, 0, length, top - 0.55, top - 0.05, 0, 0.3, line, { corners: 'both' }));
    const reach = OUTER + (ACROSS[side] ? 0.12 : 0);
    parts.push(onFace(side, -reach, COLUMN, BASE, top - 0.55, 0, 0.12, column), onFace(side, length - COLUMN, length + reach, BASE, top - 0.55, 0, 0.12, column));
  }
}

export function towerFacade(top: number) {
  const plinth = new THREE.Color('#8a8f98');
  // Under the ground floor, from the street up to it.
  const parts = [block(0, -DROP, 0, PLAN_W + 2 * OUTER - 0.02, DROP, PLAN_D + 2 * OUTER - 0.02, plinth, plinth)];
  facadeWalls(parts, top);
  facadeWindows(parts);
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function sky() {
  const geometry = new THREE.SphereGeometry(SKY_RADIUS, 32, 16);
  const at = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const up = at.getY(i) / SKY_RADIUS;
    const color = up >= 0 ? HORIZON.clone().lerp(ZENITH, Math.pow(up, 0.6)) : HORIZON.clone().lerp(BELOW, Math.min(1, -up * 6));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

// The view out of the windows below the roof, where the city itself is not drawn: the city all round, drawn into the
// six faces of a cube from the middle of the building at the eye height of the floor the camera is on. A pane shows
// whatever of it lies straight on along the line of sight through it, so the view turns as the player looks round. It
// does not shift as they walk past, but the nearest buildings are across a street. The cube is drawn again only when
// the camera moves to another floor, and smoothed with VIEW_SAMPLES samples a pixel.
const VIEW_PIXELS = 1024;
const VIEW_SAMPLES = 4;

// The glass of the outside windows. A pane shows the cube's view along the line of sight through it, corrected for
// where the cube was drawn from (a box-projected cube map): the line of sight is followed out to where it meets the
// pavement or the first row of buildings across the street, and the cube is read in the direction of that point from
// its own centre. Without that, a player at the glass looking down would see what lies below the middle of the tower.
function windowMaterial(views: THREE.Texture, centre: THREE.Vector3, width: number, depth: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      views: { value: views },
      centre: { value: centre },
      ground: { value: -DROP + 0.15 },
      reach: { value: new THREE.Vector2(width / 2 + GAP, depth / 2 + GAP) },
      tint: { value: new THREE.Color('#e9f1f5') },
    },

    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform samplerCube views;
      uniform vec3 centre;
      uniform float ground;
      uniform vec2 reach;
      uniform vec3 tint;
      varying vec3 vWorld;
      void main() {
        vec3 look = normalize(vWorld - cameraPosition);
        // How far along the line of sight it meets the first row of buildings, then the pavement if that is nearer.
        float far = 1e6;
        if (abs(look.x) > 1e-4) far = min(far, (sign(look.x) * reach.x - vWorld.x) / look.x);
        if (abs(look.z) > 1e-4) far = min(far, (sign(look.z) * reach.y - vWorld.z) / look.z);
        if (look.y < -1e-4) far = min(far, (ground - vWorld.y) / look.y);
        vec3 seen = vWorld + look * max(far, 0.0) - centre;
        gl_FragColor = vec4(textureCube(views, seen).rgb * tint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// A window here is a pane just inside a solid wall, so nothing outside could show through it. Once everything else is
// drawn, the panes are drawn twice more, unseen. MARK sets the stencil wherever a pane is the nearest thing on screen;
// OPEN then sets the depth as far as it goes in just those pixels, which opens them. (OPEN cannot test the depth
// itself: the depth it writes is the one it would be tested with.) The street furniture before the buildings, drawn
// after that, shows in them and nowhere else, since everywhere else the walls and what is in the room are nearer. The
// renderer needs a stencil buffer for this.
const MARK = new THREE.ShaderMaterial({
  // The same transform as the glass, and a nudge towards the camera, so it passes wherever the glass is nearest.
  vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
  colorWrite: false,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -4,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
});
const OPEN = new THREE.ShaderMaterial({
  vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragDepth = 1.0; gl_FragColor = vec4(0.0); }',
  colorWrite: false,
  depthFunc: THREE.AlwaysDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.EqualStencilFunc,
  stencilZPass: THREE.ZeroStencilOp,
});
// The order in which the openings and the street furniture are drawn, after everything else that is solid.
export const DRAW_MARK = 10;
export const DRAW_OPEN = 11;
const DRAW_STREET = 12;

export function createOutdoors(scene: THREE.Scene, width: number, depth: number, top: number, light: Daylight, sharp = 1) {
  const dome = sky();
  const { meshes: town, nearby } = city(width, depth, sharp, light);
  const facade = towerFacade(top);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2).translate(0, -DROP - 0.02, 0),
    new THREE.MeshLambertMaterial({ color: '#6c7669' }));
  const group = new THREE.Group();
  group.add(dome, ...town, facade, ground);
  group.visible = false;
  // The street furniture before the buildings shows from indoors too, through the windows: it is not in the group.
  nearby.matrixAutoUpdate = false;
  nearby.renderOrder = DRAW_STREET;
  scene.add(group, nearby);
  const views = new THREE.WebGLCubeRenderTarget(VIEW_PIXELS, {
    colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  // The cube's six cameras, one a face. A cube target cannot be multisampled, so each face is drawn smoothed into a
  // flat picture first, then copied onto the cube by a quad that fills it.
  const eye = new THREE.CubeCamera(0.5, OUTDOOR_FAR, views);
  const centre = new THREE.Vector3();
  const copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false }));
  const copying = new THREE.Scene().add(copy);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    // Shows the outdoors or hides it, and keeps the sky round the camera.
    update(open: boolean, at: THREE.Vector3) {
      group.visible = open;
      if (open) dome.position.copy(at);
      for (const part of [nearby, ...nearby.children] as THREE.Mesh[]) {
        const haze = part.material as THREE.MeshBasicMaterial;
        if (haze.fog !== open) {
          haze.fog = open;
          haze.needsUpdate = true;
        }
      }
    },
    // The material for the outside window panes: the view, seen straight through (a refraction that does not bend).
    window: windowMaterial(views.texture, centre, width, depth),
    // The materials that open the panes, for a copy of each pane drawn at DRAW_MARK and another at DRAW_OPEN.
    mark: MARK,
    open: OPEN,
    // Draws the view from `height`, with only the outdoors and the lights showing, as they are lit on the roof, then
    // puts everything back.
    paintViews(renderer: THREE.WebGLRenderer, height: number) {
      eye.position.set(0, height, 0);
      centre.copy(eye.position);
      const hidden = scene.children.filter(child => child !== group && child.visible && !(child as THREE.Light).isLight);
      for (const child of hidden) child.visible = false;
      const [fog, background, wasShown] = [scene.fog, scene.background, group.visible];
      scene.fog = OUTDOOR_FOG;
      scene.background = null;
      group.visible = true;
      facade.visible = false;
      dome.position.copy(eye.position);
      if (eye.coordinateSystem !== renderer.coordinateSystem) {
        eye.coordinateSystem = renderer.coordinateSystem;
        eye.updateCoordinateSystem();
      }
      eye.updateMatrixWorld(true);
      const face = new THREE.WebGLRenderTarget(VIEW_PIXELS, VIEW_PIXELS, { colorSpace: THREE.SRGBColorSpace, samples: VIEW_SAMPLES });
      (copy.material as THREE.MeshBasicMaterial).map = face.texture;
      const target = renderer.getRenderTarget();
      eye.children.forEach((camera, side) => {
        renderer.setRenderTarget(face);
        renderer.render(scene, camera as THREE.PerspectiveCamera);
        // The cube's mipmaps, which keep far-off windows from shimmering, are made once its last face is in.
        views.texture.generateMipmaps = side === 5;
        renderer.setRenderTarget(views, side);
        renderer.render(copying, flat);
      });
      renderer.setRenderTarget(target);
      face.dispose();
      facade.visible = true;
      group.visible = wasShown;
      scene.fog = fog;
      scene.background = background;
      for (const child of hidden) child.visible = true;
    },
  };
}
