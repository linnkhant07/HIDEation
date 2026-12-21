import { expect, it } from 'vitest';
import { LOCKER_ANIMATION_MS, TOWER_MAP } from '@hop/shared';
import { LOCKER_STILL_LAYER, createLockerViews } from '../packages/client/src/locker-view.js';
import { createAimWorld } from '../packages/client/src/aim.js';

// Shut lockers are drawn together, one shared mesh for each floor's doors, but each still opens, is aimed at and lit up
// on its own.
type Shared = { count: number; instanceMatrix: { array: ArrayLike<number> } };

it('draws shut lockers from a shared mesh and a moving or open one on its own, without changing what is aimed at', () => {
  // Stands in for the scene and keeps the lockers' group.
  let root!: { children: object[] };
  const scene = { add: (group: { children: object[] }) => { root = group; } } as unknown as Parameters<typeof createLockerViews>[0];
  const lockers = TOWER_MAP.lockers!;
  const views = createLockerViews(scene, lockers);
  // Without numbers there is one shared mesh for each floor's doors, in the order the floors first appear.
  const shared = root.children.filter(node => (node as { isInstancedMesh?: boolean }).isInstancedMesh) as unknown as Shared[];
  expect(shared.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(lockers.length);
  const storey = (id: string) => Math.floor((lockers.find(l => l.id === id)!.front.y + 0.5) / 4);
  const storeys = [...new Set(lockers.map(l => storey(l.id)))];
  const [first, second] = [lockers[0], lockers[1]];
  const door = (id: string) => views.doors.find(panel => panel.userData.locker.lockerId === id)!;
  const drawnAlone = (id: string) => door(id).layers.isEnabled(0);
  // How big the locker's copy in the shared mesh is: 0 while the locker is drawn on its own.
  const scale = (id: string) => {
    const index = lockers.filter(l => storey(l.id) === storey(id)).findIndex(l => l.id === id);
    const cells = shared[storeys.indexOf(storey(id))].instanceMatrix.array;
    return [0, 1, 2, 4, 5, 6, 8, 9, 10].reduce((sum, i) => sum + Math.abs(cells[index * 16 + i]), 0);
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
