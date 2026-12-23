import { expect, it } from 'vitest';
import { LOCKER_ANIMATION_MS, LOCKER_COLORS, LOCKER_DOOR_THICKNESS, OFFICE_MAP, TOWER_MAP } from '@hop/shared';
import { LOCKER_STILL_LAYER, createLockerViews } from '../packages/client/src/locker-view.js';
import { createLockerModel } from '../packages/client/src/locker-models.js';
import { createAimWorld } from '../packages/client/src/aim.js';

// Shut lockers are drawn together, one shared mesh for each floor's doors of one size, but each still opens, is aimed at and lit up
// on its own.
type Shared = { name: string; userData: { copies: string[] }; count: number; instanceMatrix: { array: ArrayLike<number> } };

it('draws shut lockers from a shared mesh and a moving or open one on its own, without changing what is aimed at', () => {
  // Stands in for the scene and keeps the lockers' group.
  let root!: { children: object[] };
  const scene = { add: (group: { children: object[] }) => { root = group; } } as unknown as Parameters<typeof createLockerViews>[0];
  const lockers = TOWER_MAP.lockers!;
  const views = createLockerViews(scene, lockers);
  const meshes = root.children.filter(node => (node as { isInstancedMesh?: boolean }).isInstancedMesh) as unknown as Shared[];
  const shared = meshes.filter(mesh => mesh.name === 'locker-doors');
  expect(shared.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(lockers.length);
  const storey = (id: string) => Math.floor((lockers.find(l => l.id === id)!.front.y + 0.5) / 4);
  // At most a mesh of small doors and one of tall ones on each floor, and one of handles and plates to go with each.
  expect(shared.length).toBeLessThanOrEqual(new Set(lockers.map(l => storey(l.id))).size * 2);
  for (const mesh of shared) expect(new Set(mesh.userData.copies.map(storey)).size).toBe(1);
  expect(meshes.filter(mesh => mesh.name === 'locker-fittings').map(mesh => mesh.userData.copies)).toEqual(shared.map(mesh => mesh.userData.copies));
  const [first, second] = [lockers[0], lockers[1]];
  const door = (id: string) => views.doors.find(panel => panel.userData.locker.lockerId === id)!;
  const drawnAlone = (id: string) => door(id).layers.isEnabled(0);
  // How big the locker's copy is in each shared mesh: 0 in both while the locker is drawn on its own.
  const scale = (id: string) => {
    const sizes = meshes.filter(mesh => mesh.userData.copies.includes(id)).map(mesh => {
      const at = mesh.userData.copies.indexOf(id) * 16;
      return [0, 1, 2, 4, 5, 6, 8, 9, 10].reduce((sum, i) => sum + Math.abs(mesh.instanceMatrix.array[at + i]), 0);
    });
    expect(sizes).toHaveLength(2);
    expect(sizes[0]).toBe(sizes[1]);
    return sizes[0];
  };
  expect(drawnAlone(first.id)).toBe(false);
  expect(door(first.id).layers.isEnabled(LOCKER_STILL_LAYER)).toBe(true);
  expect(scale(first.id)).toBeGreaterThan(0);

  views.sync(new Map([[first.id, { open: true, item: '' }], [second.id, { open: false, item: '' }]]), 0);
  views.update(10);
  expect(drawnAlone(first.id)).toBe(true);
  expect(scale(first.id)).toBe(0);
  expect(drawnAlone(second.id)).toBe(false);

  views.sync(new Map([[first.id, { open: false, item: '' }]]), 100);
  views.update(100 + LOCKER_ANIMATION_MS / 2);
  expect(drawnAlone(first.id)).toBe(true);
  views.update(100 + LOCKER_ANIMATION_MS + 1);
  expect(drawnAlone(first.id)).toBe(false);
  expect(scale(first.id)).toBeGreaterThan(0);

  views.highlight({ lockerId: second.id, part: 'door' });
  expect(drawnAlone(second.id)).toBe(true);
  views.highlight();
  views.update(1e9);
  expect(drawnAlone(second.id)).toBe(false);
});

it('aims at a shut locker on the shared mesh, and at 3-digit lockers in a crowded room, one at a time', () => {
  const world = createAimWorld(TOWER_MAP);
  world.sync(new Map());
  for (const id of ['1A01', '1A100', '1B140', '2A120', '3B130']) {
    const locker = TOWER_MAP.lockers!.find(l => l.id === id)!;
    const eye = { x: locker.front.x, y: locker.front.y, z: locker.front.z + locker.facing * 1.2 };
    expect(world.aim(eye, locker.front), id).toEqual({ kind: 'locker', lockerId: id, part: 'door' });
  }
});

it('paints every locker on both maps in one of the six locker colors, using all six', () => {
  for (const map of [TOWER_MAP, OFFICE_MAP]) {
    expect(new Set(map.lockers!.map(l => l.door.color)), map.id).toEqual(new Set(LOCKER_COLORS));
  }
});

it('keeps the number, handle and lock on the door, whatever its size', () => {
  const sizes = new Map([...TOWER_MAP.lockers!, ...OFFICE_MAP.lockers!].map(({ door }) => [`${door.width} ${door.height}`, door]));
  for (const [size, { width, height }] of sizes) {
    const { paint, fittings, number } = createLockerModel(width, height);
    for (const part of [paint, fittings]) {
      part.computeBoundingBox();
      const { min, max } = part.boundingBox!;
      expect(Math.max(-min.x, max.x), size).toBeLessThanOrEqual(width / 2 + 0.002);
      expect(Math.max(-min.y, max.y), size).toBeLessThanOrEqual(height / 2 + 0.002);
      expect(max.z, size).toBeLessThan(LOCKER_DOOR_THICKNESS / 2 + 0.05);
    }
    expect(Math.abs(number.x) + number.width / 2, size).toBeLessThan(width / 2);
    expect(Math.abs(number.y) + number.width / 4, size).toBeLessThan(height / 2);
  }
});
