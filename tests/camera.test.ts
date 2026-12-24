import { expect, it } from 'vitest';
import { LOCKERS, OFFICE_MAP } from '@hop/shared';
import { firstPersonPose, thirdPersonPose } from '../packages/client/src/camera.js';
import { createAimWorld } from '../packages/client/src/aim.js';

const feet = { x: 2, y: 4, z: 1 };

it('puts the first-person eye at head height and looks where the player faces', () => {
  const level = firstPersonPose(feet, 0, 0);
  expect(level.eye.y).toBeCloseTo(5.5);
  expect(level.target.y).toBeCloseTo(level.eye.y);
  expect(level.target.z).toBeLessThan(level.eye.z);
  expect(level.target.x).toBeCloseTo(level.eye.x);
  expect(firstPersonPose(feet, 0, 0, 0.77).eye.y).toBeLessThan(level.eye.y);
  const down = firstPersonPose(feet, Math.PI / 2, 0.5);
  expect(down.target.x).toBeLessThan(down.eye.x);
  expect(down.target.y).toBeLessThan(down.eye.y);
});

it('targets the locker in the middle of the view', () => {
  const world = createAimWorld(OFFICE_MAP);
  world.sync(new Map(LOCKERS.map(locker => [locker.id, { open: false, item: '' }])));
  // Standing 1.4 m from the locker room wall, facing it (south), aiming at each row of one column.
  const column = LOCKERS.filter(locker => locker.id.startsWith('locker-') && Math.abs(locker.front.x - 0.4) < 0.01);
  expect(column).toHaveLength(5);
  for (const locker of column) {
    const stand = { x: locker.front.x, y: 4, z: locker.front.z - 1.4 };
    const first = firstPersonPose(stand, Math.PI, 0);
    const pitch = Math.atan2(first.eye.y - locker.door.center.y, 1.4 - 0.12);
    const view = firstPersonPose(stand, Math.PI, pitch);
    expect(world.aim(view.eye, view.target), locker.id).toEqual({ kind: 'locker', lockerId: locker.id, part: 'door' });
  }
});

it('puts the third-person camera behind and above the head, and brings it in front of a wall behind', () => {
  // Facing -z, so behind is +z.
  const open = thirdPersonPose(feet, 0, 0);
  expect(open.eye.z - feet.z).toBeCloseTo(3.2);
  expect(open.eye.y).toBeGreaterThan(feet.y + 1.65);
  expect(open.target.z).toBeLessThan(feet.z);
  // A wall 1.5 m behind the player.
  const walled = thirdPersonPose(feet, 0, 0, 1, (_from, to) => to.z < feet.z + 1.5);
  expect(walled.eye.z - feet.z).toBeLessThan(1.5);
  expect(walled.eye.z).toBeGreaterThan(feet.z);
});
