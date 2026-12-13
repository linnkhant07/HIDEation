import { expect, it } from 'vitest';
import { LOCKERS, OFFICE_MAP } from '@hop/shared';
import {
  CAMERA_MODES, CAMERA_SWITCH_SECONDS, DEFAULT_CAMERA_MODE, PITCH_LIMITS, blendPose, cameraMode, clampPitch,
  firstPersonPose, stepBlend, thirdPersonPose,
} from '../packages/client/src/camera.js';
import { createAimWorld } from '../packages/client/src/locker-aim.js';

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

it('keeps the third-person camera behind and above the shoulder, as before', () => {
  const yaw = 0.7;
  const pitch = 0.34;
  const pose = thirdPersonPose(feet, yaw, pitch);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  expect(pose.eye.x).toBeCloseTo(feet.x + sin * 4.7 + cos * 0.72);
  expect(pose.eye.y).toBeCloseTo(feet.y + 1.13 + Math.tan(pitch) * 4.7);
  expect(pose.eye.z).toBeCloseTo(feet.z + cos * 4.7 - sin * 0.72);
  expect(pose.target).toEqual({ x: feet.x + cos * 0.58, y: feet.y + 1.13, z: feet.z - sin * 0.58 });
});

it('moves smoothly between perspectives over the switch time', () => {
  const first = firstPersonPose(feet, 0, 0.2);
  const third = thirdPersonPose(feet, 0, 0.2);
  expect(blendPose(first, third, 0)).toEqual(first);
  expect(blendPose(first, third, 1)).toEqual({ eye: third.eye, target: third.target });
  let blend = 0;
  const path: number[] = [];
  for (let frame = 0; frame < 60 && blend < 1; frame++) {
    blend = stepBlend(blend, 'third', 1 / 60);
    path.push(blendPose(first, third, blend).eye.z);
  }
  expect(path.length).toBe(Math.ceil(CAMERA_SWITCH_SECONDS * 60));
  // The camera backs away a little every frame: no jumps and no reversals.
  const steps = path.slice(1).map((z, i) => z - path[i]);
  expect(steps.every(step => step >= 0 && step < 0.6)).toBe(true);
  expect(stepBlend(1, 'first', 1)).toBe(0);
});

it('starts in the configured mode, toggles both ways, and limits pitch per mode', () => {
  expect(CAMERA_MODES).toEqual(['first', 'third']);
  expect(cameraMode.get()).toBe(DEFAULT_CAMERA_MODE);
  const seen: string[] = [];
  const off = cameraMode.subscribe(() => seen.push(cameraMode.get()));
  cameraMode.toggle();
  cameraMode.toggle();
  cameraMode.set('sideways' as never);
  off();
  expect(seen).toEqual([DEFAULT_CAMERA_MODE === 'first' ? 'third' : 'first', DEFAULT_CAMERA_MODE]);
  expect(clampPitch('third', -1)).toBe(PITCH_LIMITS.third.min);
  expect(clampPitch('first', -1)).toBe(-1);
});

it('targets the locker in the middle of the view from both perspectives', () => {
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
    expect(world.aim(view.eye, view.target), `first person ${locker.id}`).toEqual({ kind: 'locker', lockerId: locker.id, part: 'door' });
  }
  // Third person aims through the screen center, past the right shoulder, from further back.
  const locker = column[2];
  const stand = { x: locker.front.x, y: 4, z: locker.front.z - 1.9 };
  const view = thirdPersonPose(stand, Math.PI, 0.34);
  const hit = world.aim(view.eye, view.target);
  expect(hit?.kind === 'locker' && hit.part).toBe('door');
  const aimed = LOCKERS.find(entry => hit?.kind === 'locker' && entry.id === hit.lockerId)!;
  expect(Math.abs(aimed.front.x - locker.front.x)).toBeLessThanOrEqual(0.8);
});
