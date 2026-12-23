import { expect, it } from 'vitest';
import { LOCKERS, OFFICE_MAP } from '@hop/shared';
import type { LockerSpec } from '@hop/shared';
import { createAimWorld } from '../packages/client/src/aim.js';

// The game's own locker views and aim code on the Office Building map, without a renderer.
function world() {
  const scene = createAimWorld(OFFICE_MAP);
  // Aims from a standing eye in front of the locker toward a point on its front plane.
  const aim = (locker: LockerSpec, dx = 0, dy = 0) => scene.aim(
    { x: locker.front.x + 0.3, y: locker.front.y + 0.4, z: locker.front.z + locker.facing * 1.8 },
    { x: locker.door.center.x + dx, y: locker.door.center.y + dy, z: locker.front.z });
  return { sync: scene.sync, aim };
}

const closed = () => new Map(LOCKERS.map(locker => [locker.id, { open: false, item: '' }]));

it('targets exactly the locker under the aim, up to the edges of each closely stacked door', () => {
  const { sync, aim } = world();
  sync(closed());
  for (const locker of LOCKERS) {
    const edgeX = locker.door.width / 2 - 0.02;
    const edgeY = locker.door.height / 2 - 0.02;
    for (const [dx, dy] of [[0, 0], [edgeX, 0], [-edgeX, 0], [0, edgeY], [0, -edgeY]]) {
      expect(aim(locker, dx, dy), `${locker.id} at ${dx},${dy}`).toEqual({ kind: 'locker', lockerId: locker.id, part: 'door' });
    }
  }
});

it('picks the item inside an open locker, the empty opening, or the swung door, and never a neighbour', () => {
  const { sync, aim } = world();
  const states = closed();
  const [top, below] = [LOCKERS[0], LOCKERS[1]];
  const office = LOCKERS.find(locker => locker.label === 'Room 101 Locker')!;
  states.set(top.id, { open: true, item: 'small-package' });
  states.set(below.id, { open: true, item: '' });
  states.set(office.id, { open: true, item: 'cardboard-box' });
  sync(states);

  // Aim at the item itself: it sits low in the middle of the locker.
  expect(aim(top, 0, -0.1)).toEqual({ kind: 'locker', lockerId: top.id, part: 'item' });
  // The office locker has no shelf (a player can hide in it), so its item rests on the floor. Seen from the standing
  // eye, the box's middle crosses the front plane about 0.63 m below the door's center and 5 cm to the side.
  expect(aim(office, 0.05, -0.63)).toEqual({ kind: 'locker', lockerId: office.id, part: 'item' });
  // Inside an empty open locker the opening is the target, and the closed neighbour beside it stays its own target.
  expect(aim(below, -0.2, 0)).toEqual({ kind: 'locker', lockerId: below.id, part: 'opening' });
  expect(aim(LOCKERS[2])).toEqual({ kind: 'locker', lockerId: LOCKERS[2].id, part: 'door' });

  // Close everything again: the item hides behind the door and only the door can be targeted.
  sync(closed().set(top.id, { open: false, item: 'small-package' }));
  expect(aim(top, 0, -0.1)).toEqual({ kind: 'locker', lockerId: top.id, part: 'door' });
});
