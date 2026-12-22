import { describe, expect, it } from 'vitest';
import { beforeTheBuildings, cityParts } from '../packages/client/src/outdoors';

// The Office Tower's plan, which its rooftop's city is built round.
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

describe('the city round the Office Tower', () => {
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

  it('stays within its budget of triangles', () => {
    const triangles = [plain, ...Object.values(facades)].reduce((sum, shape) => sum + shape.position.length / 9, 0);
    // A tank is a 12-sided open cylinder and cone (48 triangles); an antenna, a box (12); a tree, an open six-sided
    // trunk and two crowns (52); a bench, four boxes (48); a car, four (48).
    const instanced = tanks.length * 48 + antennas.length * 12 + trees.length * 52 + benches.length * 48 + cars.length * 48;
    expect(triangles + instanced).toBeLessThan(60_000);
  });
});
