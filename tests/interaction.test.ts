import { expect, it, vi } from 'vitest';
import { DOOR_OPEN_ANGLE, OFFICE_MAP, facesTarget } from '@hop/shared';
import { USE_COOLDOWN_MS, createUseInput, withinUse } from '../packages/client/src/interaction.js';
import type { UseAction } from '../packages/client/src/interaction.js';
import { firstPersonPose, thirdPersonPose } from '../packages/client/src/camera.js';
import { createAimWorld } from '../packages/client/src/aim.js';

const chest = { x: 0, y: 1, z: 0 };
const sees = () => true;

it('uses only what is in reach, in front of the player and in sight, by the same rule as the server', () => {
  // Facing north (yaw 0 looks toward -z).
  expect(withinUse(chest, 0, { x: 0, y: 1, z: -1.6 }, sees)).toBe(true);
  // Behind, beside, or too far: never.
  expect(withinUse(chest, 0, { x: 0, y: 1, z: 1.2 }, sees)).toBe(false);
  expect(withinUse(chest, 0, { x: 1.5, y: 1, z: 0 }, sees)).toBe(false);
  expect(withinUse(chest, 0, { x: 0, y: 1, z: -2.5 }, sees)).toBe(false);
  // Hidden behind a wall: never.
  expect(withinUse(chest, 0, { x: 0, y: 1, z: -1.6 }, () => false)).toBe(false);
  // Turning round makes the one behind usable instead.
  expect(withinUse(chest, Math.PI, { x: 0, y: 1, z: 1.2 }, sees)).toBe(true);
  expect(withinUse(chest, Math.PI, { x: 0, y: 1, z: -1.6 }, sees)).toBe(false);
  // Right above or below the chest (a floor button while looking down) counts whichever way the player turns.
  expect(withinUse(chest, 0, { x: 0.2, y: 0.2, z: 0.3 }, sees)).toBe(true);
  // The server's facing rule allows a little turn while the request travels, but not a sideways target.
  expect(facesTarget(chest, 0, { x: 1, y: 1, z: -1.5 })).toBe(true);
  expect(facesTarget(chest, 0, { x: 1.5, y: 1, z: -0.2 })).toBe(false);
});

it('targets only the object under the center dot, never one beside it, and never through a closed door', () => {
  const door = OFFICE_MAP.doors!.find(entry => entry.label === 'Jail (south)')!;
  const world = createAimWorld(OFFICE_MAP);
  world.sync(new Map(), new Map([[door.id, 0]]));
  const stand = { x: door.center.x, y: 0, z: door.center.z - 2 };
  const eye = firstPersonPose(stand, Math.PI, 0).eye;
  // A post just inside the jail, between the player and the door, and another 1.2 m to its side.
  const post = (key: string, dx: number): UseAction =>
    ({ key, title: key, action: 'use', position: { x: stand.x + dx, y: 1, z: stand.z + 1 }, run: () => {} });
  world.useSpots([post('ahead', 0), post('beside', 1.2)]);
  world.sync(new Map(), new Map([[door.id, 0]]));
  expect(world.aim(eye, { x: stand.x, y: 1, z: stand.z + 1 })).toEqual({ kind: 'use', key: 'ahead' });
  // Looking straight past the first post at the door: the door, not the post beside the line of sight.
  world.useSpots([post('beside', 1.2)]);
  expect(world.aim(eye, { x: stand.x, y: 1, z: door.center.z })).toEqual({ kind: 'door', doorId: door.id });
  // A post on the far side of the closed door cannot be targeted; once the door opens it can.
  const outside: UseAction = { key: 'outside', title: 'outside', action: 'use', position: { x: door.center.x, y: 1, z: door.center.z + 1 } };
  world.useSpots([outside]);
  expect(world.aim(eye, outside.position)).toEqual({ kind: 'door', doorId: door.id });
  world.sync(new Map(), new Map([[door.id, DOOR_OPEN_ANGLE]]));
  expect(world.aim(eye, outside.position)).toEqual({ kind: 'use', key: 'outside' });
  // Removed actions lose their aim box at once.
  world.useSpots([]);
  expect(world.aim(eye, outside.position)).toBeUndefined();
});

it('runs one action per input, so E and left click together count once', () => {
  let time = 1000;
  const run = vi.fn();
  let current: { key: string; title: string; action: string; run?: () => void } | undefined = { key: 'a', title: 'a', action: 'open', run };
  const use = createUseInput(() => current, () => time);
  expect(use()).toBe(true);
  time += USE_COOLDOWN_MS / 2;
  expect(use()).toBe(false);
  time += USE_COOLDOWN_MS;
  expect(use()).toBe(true);
  expect(run).toHaveBeenCalledTimes(2);
  // Information-only prompts and an empty target do nothing.
  current = { key: 'exit', title: 'East Exit', action: 'escape' };
  time += 1000;
  expect(use()).toBe(false);
  current = undefined;
  expect(use()).toBe(false);
});

it('aims at a closed door in first and third person, and through it once open', () => {
  const door = OFFICE_MAP.doors!.find(entry => entry.label === 'Jail (south)')!;
  const world = createAimWorld(OFFICE_MAP);
  world.sync(new Map(), new Map([[door.id, 0]]));
  // Standing in the jail 2 m from its south door, facing it (yaw pi looks toward +z).
  const stand = { x: door.center.x, y: 0, z: door.center.z - 2 };
  const first = firstPersonPose(stand, Math.PI, 0.2);
  expect(world.aim(first.eye, first.target)).toEqual({ kind: 'door', doorId: door.id });
  // Third person aims past the right shoulder, so the player stands a little to their left (+x when facing south).
  const third = thirdPersonPose({ ...stand, x: stand.x + 0.55 }, Math.PI, 0.3);
  expect(world.aim(third.eye, third.target)).toEqual({ kind: 'door', doorId: door.id });
  // Open, the doorway is empty: the same first-person look reaches the room behind it instead.
  world.sync(new Map(), new Map([[door.id, DOOR_OPEN_ANGLE]]));
  expect(world.aim(first.eye, first.target)).toBeUndefined();
});

it('aims at a door through its seals while shut, and never at the seals of a door that is open', () => {
  const door = OFFICE_MAP.doors!.find(entry => entry.id === 'jail-s-door')!;
  const world = createAimWorld(OFFICE_MAP);
  world.sync(new Map(), new Map([[door.id, 0]]));
  // From the hallway side (south, +z), aim at a point on the free-edge seal, beside the panel.
  const seal = door.seals.find(entry => entry.id.endsWith('-seal-b'))!;
  const onSeal = { x: seal.center.x + seal.size.x / 2 - 0.008, y: 1.2, z: seal.center.z };
  const eye = { x: onSeal.x - 0.3, y: 1.5, z: door.center.z + 1.6 };
  expect(world.aim(eye, onSeal)).toEqual({ kind: 'door', doorId: door.id });
  // Open the door either way: the seals are gone, so the same line now reaches the wall or the room beyond, not the door.
  for (const angle of [DOOR_OPEN_ANGLE, -DOOR_OPEN_ANGLE]) {
    world.sync(new Map(), new Map([[door.id, angle]]));
    expect(world.aim(eye, onSeal), `at ${angle}`).not.toEqual({ kind: 'door', doorId: door.id });
  }
});
