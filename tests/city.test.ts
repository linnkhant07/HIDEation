import { describe, expect, it } from 'vitest';
import { PLAN_D, PLAN_W, TOWER_PLANS, TOWER_ROOF_Y, floorY, towerOuterWindows } from '@hop/shared';
import { RING, beforeTheBuildings, cityParts, surroundings, towerFacade, unplanted } from '../packages/client/src/outdoors';

// The Office Building's plan, which its rooftop's city is built round.
const [WIDTH, DEPTH] = [60, 40];
const NEAR = 150;

type Rect = { x0: number; x1: number; z0: number; z1: number; y: number };

// The faces of a shape that look straight up, as rectangles in plan.
function upward(position: number[], normal: number[]) {
  const faces: Rect[] = [];
  for (let i = 0; i < position.length; i += 18) {
    if (normal[i + 1] < 0.99) continue;
    const xs = [0, 3, 6, 9, 12, 15].map(k => position[i + k]);
    const zs = [0, 3, 6, 9, 12, 15].map(k => position[i + k + 2]);
    faces.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y: position[i + 1] });
  }
  return faces;
}

describe('the city round the Office Building', () => {
  const { plain, facades, tanks, antennas, trees, benches, cars, footprints } = cityParts(WIDTH, DEPTH);

  it('never lays two roofs, slabs or streets at one height over each other, where they would flicker', () => {
    const byHeight = new Map<string, Rect[]>();
    for (const face of upward(plain.position, plain.normal)) {
      const key = face.y.toFixed(3);
      if (!byHeight.has(key)) byHeight.set(key, []);
      byHeight.get(key)!.push(face);
    }
    const overlaps: string[] = [];
    for (const faces of byHeight.values()) {
      for (let a = 0; a < faces.length; a++) for (let b = a + 1; b < faces.length; b++) {
        const [p, q] = [faces[a], faces[b]];
        if (Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 0.01 && Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) > 0.01) overlaps.push(`${p.y.toFixed(2)} at ${p.x0.toFixed(1)}, ${p.z0.toFixed(1)}`);
      }
    }
    expect(overlaps).toEqual([]);
  });

  it('textures only walls, and puts shop fronts, tanks and parapets only on the nearer buildings', () => {
    for (const shape of Object.values(facades)) expect(shape.normal.filter((_, i) => i % 3 === 1).every(y => Math.abs(y) < 1e-6)).toBe(true);
    const far = (x: number, z: number) => Math.hypot(x, z);
    // Detail goes by the centre of a city block, which is within NEAR; its buildings stand up to 13 m from that centre,
    // and their walls up to 8 m from theirs.
    for (let i = 0; i < facades.shop.position.length; i += 3) expect(far(facades.shop.position[i], facades.shop.position[i + 2])).toBeLessThan(NEAR + 21);
    for (const matrix of tanks) expect(far(matrix.elements[12], matrix.elements[14])).toBeLessThan(NEAR + 21);
    expect(tanks.length).toBeGreaterThan(10);
    expect(antennas.length).toBeGreaterThan(10);
    expect(facades.shop.position.length).toBeGreaterThan(0);
  });

  it('parks cars on the roads and plants trees and benches on the pavements, clear of every building', () => {
    // How far a point is from the middle of the nearest road; the roads, 12 m wide, run every 48 m both ways.
    const offRoad = (v: number) => Math.abs(v - Math.round(v / 48) * 48);
    const inBuilding = (x: number, z: number) => footprints.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const inTower = (x: number, z: number) => Math.abs(x) < WIDTH / 2 + 1 && Math.abs(z) < DEPTH / 2 + 1;
    const at = ({ matrix }: { matrix: { elements: number[] } }) => [matrix.elements[12], matrix.elements[14]];
    expect(trees.length).toBeGreaterThan(50);
    expect(benches.length).toBeGreaterThan(10);
    expect(cars.length).toBeGreaterThan(20);
    for (const piece of [...trees, ...benches, ...cars]) {
      const [x, z] = at(piece);
      expect(inBuilding(x, z) || inTower(x, z)).toBe(false);
    }
    for (const car of cars) {
      const [x, z] = at(car);
      expect(Math.min(offRoad(x), offRoad(z))).toBeLessThan(5);
      // Not on the paving round the tower, 15 m out from it on every side, which covers the roads there.
      expect(Math.abs(x) < WIDTH / 2 + 15 && Math.abs(z) < DEPTH / 2 + 15).toBe(false);
    }
    for (const piece of [...trees, ...benches]) {
      const [x, z] = at(piece);
      expect(Math.min(offRoad(x), offRoad(z))).toBeGreaterThan(6);
    }
  });

  it('keeps every building out of the space before the first row, where the windows\' view meets the pavement', () => {
    // Footprints carry 1.2 m for awnings and balconies; the walls themselves are what the view takes as the first row.
    for (const [x0, z0, x1, z1] of footprints) {
      const corners = [[x0 + 1.2, z0 + 1.2], [x1 - 1.2, z0 + 1.2], [x1 - 1.2, z1 - 1.2], [x0 + 1.2, z1 - 1.2]];
      const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
      expect([...corners, [cx, cz]].some(([x, z]) => beforeTheBuildings(WIDTH, DEPTH, x, z))).toBe(false);
    }
    // And some street furniture stands there, which is drawn for real.
    expect([...trees, ...cars].some(({ matrix }) => beforeTheBuildings(WIDTH, DEPTH, matrix.elements[12], matrix.elements[14]))).toBe(true);
  });

  it('keeps trees out of the fountain, the drop-off and the bus stop, and parked cars off the zebra crossings', () => {
    expect(trees.filter(({ matrix }) => unplanted(matrix.elements[12], matrix.elements[14], 1)).length).toBe(0);
    // The crossings near the tower are marked out to 9.8 m from their middles; a car is 4.3 m long.
    const onCrossing = (x: number, z: number) => [-RING, 0, RING].some(cx => [-RING, 0, RING].some(cz =>
      (Math.abs(x - cx) < 6 && Math.abs(z - cz) < 9.8 + 2.15) || (Math.abs(z - cz) < 6 && Math.abs(x - cx) < 9.8 + 2.15)));
    expect(cars.filter(({ matrix }) => onCrossing(matrix.elements[12], matrix.elements[14])).length).toBe(0);
  });

  it('lays lawn round the tower, with the paths to its three exits and to the fountain left open', () => {
    const lawn = upward(plain.position, plain.normal).filter(face => Math.abs(face.y - (-0.3 + 0.17)) < 1e-4);
    const grass = (x: number, z: number) => lawn.some(f => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
    expect(lawn.length).toBeGreaterThan(20);
    for (const [x, z] of [[20, 31.4], [-20, -31.4], [36, 5], [-36, -5]]) expect(grass(x, z), `${x}, ${z}`).toBe(true);
    // The main path, the forecourt, the west and east exits' paths, the link to the fountain, the kerbs and the tower.
    for (const [x, z] of [[0, 35], [6, 24], [-36, 11.5], [36, -11.5], [-6, 31], [20, 40.5], [0, 0], [31.5, 0]]) expect(grass(x, z), `${x}, ${z}`).toBe(false);
    // No two stripes overlap.
    for (const [i, a] of lawn.entries()) for (const b of lawn.slice(i + 1)) {
      expect(a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.z0 < b.z1 - 1e-6 && b.z0 < a.z1 - 1e-6).toBe(false);
    }
  });

  it('stands everything round the tower on the ground, clear of the tower itself', () => {
    const { lit, glowing, signs, far } = surroundings(WIDTH, DEPTH);
    for (const geometry of [lit, glowing, signs, far.lit, far.glowing]) {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      expect(box.min.y).toBeGreaterThan(-0.31);
      const position = geometry.getAttribute('position');
      const inside: string[] = [];
      for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        if (Math.abs(x) < WIDTH / 2 + 0.6 && Math.abs(z) < DEPTH / 2 + 0.6 && y > 0.01) inside.push(`${x}, ${y}, ${z}`);
      }
      expect(inside).toEqual([]);
    }
  });

  it('draws for real only what stands where the windows\' view is laid out properly, so nothing slides along the road', () => {
    const { lit, glowing, signs, far } = surroundings(WIDTH, DEPTH);
    // Each triangle's middle, give or take half a metre for the parts of a thing on the line.
    const middles = (geometry: typeof lit) => {
      const [flat, list] = [(geometry.index ? geometry.toNonIndexed() : geometry).getAttribute('position'), [] as [number, number][]];
      for (let i = 0; i < flat.count; i += 3) list.push([0, 2].map(axis => [0, 1, 2].reduce((sum, k) => sum + flat.getComponent(i + k, axis), 0) / 3) as [number, number]);
      return list;
    };
    for (const geometry of [lit, glowing, signs]) expect(middles(geometry).filter(([x, z]) => !beforeTheBuildings(WIDTH + 1, DEPTH + 1, x, z))).toEqual([]);
    for (const geometry of [far.lit, far.glowing]) expect(middles(geometry).filter(([x, z]) => beforeTheBuildings(WIDTH - 1, DEPTH - 1, x, z))).toEqual([]);
    // Both sides of the crossing outside the main entrance still have their lights.
    const lamps = (geometry: typeof lit, z: number) => middles(geometry).filter(([px, pz]) => Math.abs(px) < 8 && Math.abs(pz - z) < 0.5).length;
    expect(lamps(glowing, RING - 6.7)).toBeGreaterThan(0);
    expect(lamps(far.glowing, RING + 6.7)).toBe(lamps(glowing, RING - 6.7));
  });

  it('shows every outside window from outside, its glass the nearest thing in front of it', () => {
    const { geometry } = towerFacade(TOWER_ROOF_Y);
    const position = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');
    // What is seen at a point of one face, looking straight at it from outside: the outermost triangle facing out that
    // covers it, and its color.
    const seen = (side: string, u: number, y: number) => {
      const across = side === 'n' || side === 's';
      const out = side === 'n' || side === 'w' ? -1 : 1;
      const [px, pz] = across ? [u - PLAN_W / 2, 0] : [0, u - PLAN_D / 2];
      let best: { d: number; blue: boolean } | undefined;
      for (let i = 0; i < position.count; i += 3) {
        const p = [0, 1, 2].map(k => [position.getX(i + k), position.getY(i + k), position.getZ(i + k)]);
        const along = (q: number[]) => across ? q[0] : q[2];
        const depth = (q: number[]) => (across ? q[2] : q[0]) * out;
        if (Math.abs(depth(p[0]) - depth(p[1])) > 1e-6 || Math.abs(depth(p[0]) - depth(p[2])) > 1e-6) continue;
        // Facing out: its corners go round anticlockwise seen from outside.
        const [a, b, c] = p.map(q => [along(q) * (across ? out : -out), q[1]]);
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (cross <= 0) continue;
        const v = [(across ? px : pz) * (across ? out : -out), y];
        const inside = [[a, b], [b, c], [c, a]].every(([e0, e1]) => (e1[0] - e0[0]) * (v[1] - e0[1]) - (e1[1] - e0[1]) * (v[0] - e0[0]) >= -1e-9);
        if (!inside || (best && best.d >= depth(p[0]))) continue;
        best = { d: depth(p[0]), blue: color.getZ(i) > color.getX(i) + 0.05 };
      }
      return best;
    };
    let checked = 0;
    TOWER_PLANS.forEach((rooms, index) => {
      for (const { id, side, along, width, sill, head, entrance } of towerOuterWindows(rooms)) {
        const y = floorY(index + 1);
        // Each half of the window (either side of its post), near its edges and middle; the entrance's first pane and
        // its doors.
        const spots = entrance
          ? [[along - width / 2 + 1.1, y + 0.5], [along - width / 2 + 1.1, y + 2], [along + 0.6, y + 1.2], [along - 0.6, y + 0.3]]
          : [-0.95, -0.5, 0.5, 0.95].flatMap(f => [[along + f * width / 2, y + sill + 0.1], [along + f * width / 2, y + head - 0.1]]);
        for (const [u, at] of spots) {
          expect(seen(side, u, at)?.blue, `${id} on floor ${index + 1} at ${u.toFixed(2)}, ${at.toFixed(2)}`).toBe(true);
          checked++;
        }
      }
    });
    expect(checked).toBeGreaterThan(1000);
    // And the wall between windows is not glass.
    expect(seen('s', 1.5, 3.2)?.blue).toBe(false);
  });

  it('stays within its budget of triangles', () => {
    const triangles = [plain, ...Object.values(facades)].reduce((sum, shape) => sum + shape.position.length / 9, 0);
    // A tank is a 12-sided open cylinder and cone (48 triangles); an antenna, a box (12); a tree, an open six-sided
    // trunk and two crowns (52); a bench, four boxes (48); a car, four (48).
    const instanced = tanks.length * 48 + antennas.length * 12 + trees.length * 52 + benches.length * 48 + cars.length * 48;
    expect(triangles + instanced).toBeLessThan(60_000);
  });
});
