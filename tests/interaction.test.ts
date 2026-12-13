import { expect, it, vi } from 'vitest';
import { DOOR_OPEN_ANGLE, OFFICE_MAP } from '@hop/shared';
import type { Vec3 } from '@hop/shared';
import { USE_COOLDOWN_MS, chooseInteraction, chooseNearby, createUseInput } from '../packages/client/src/interaction.js';
import type { NearbyAction } from '../packages/client/src/interaction.js';
import { firstPersonPose, thirdPersonPose } from '../packages/client/src/camera.js';
import { createAimWorld } from '../packages/client/src/locker-aim.js';

const chest = { x: 0, y: 1, z: 0 };
const action = (key: string, position: Vec3, extra: Partial<NearbyAction> = {}): NearbyAction =>
  ({ key, title: key, action: 'use', position, run: () => {}, ...extra });

it('offers the camera-targeted object before anything nearby', () => {
  const aimed = { key: 'door', title: 'door', action: 'open-door' };
  const near = action('rescue', { x: 0, y: 1, z: -1 });
  expect(chooseInteraction(aimed, near)).toBe(aimed);
  expect(chooseInteraction(undefined, near)).toBe(near);
});

it('picks the nearby action in reach that the player faces, skipping hidden ones', () => {
  // Facing north (yaw 0 looks toward -z).
  const ahead = action('ahead', { x: 0, y: 1, z: -1.6 });
  const behind = action('behind', { x: 0, y: 1, z: 1.2 });
  const far = action('far', { x: 0, y: 1, z: -2.5 });
  expect(chooseNearby([behind, ahead, far], chest, 0)?.key).toBe('ahead');
  expect(chooseNearby([far], chest, 0)).toBeUndefined();
  expect(chooseNearby([ahead, behind], chest, 0, entry => entry.key !== 'ahead')?.key).toBe('behind');
  // A custom range overrides the default reach.
  expect(chooseNearby([action('door', { x: 0, y: 1, z: -1.8 }, { range: 1.6 })], chest, 0)).toBeUndefined();
});

it('runs one action per input, so E and right click together count once', () => {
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
