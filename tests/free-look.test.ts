import { expect, it } from 'vitest';
import { FREE_LOOK_YAW, LOOK_PITCH, distance, limitLook, readInput } from '@hop/shared';
import { NECK_YAW, SNEAK_HEIGHT, avatarPoints, createAvatar, facingOf, poseLook, poseWalk, settleOwnBody } from '../packages/client/src/avatar.js';
import { firstPersonPose } from '../packages/client/src/camera.js';

const gaze = (yaw: number, pitch: number) =>
  ({ x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
const turned = (facing: { x: number; z: number }) => Math.atan2(-facing.x, -facing.z);

it('keeps a look within the limits and leaves the rest alone', () => {
  expect(limitLook({ headYaw: 0.5, pitch: -0.4 })).toEqual({ headYaw: 0.5, pitch: -0.4 });
  expect(limitLook({ headYaw: 3, pitch: 1.5 })).toEqual({ headYaw: FREE_LOOK_YAW, pitch: LOOK_PITCH });
  expect(limitLook({ headYaw: -3, pitch: -1.5 })).toEqual({ headYaw: -FREE_LOOK_YAW, pitch: -LOOK_PITCH });
  const input = { x: 0, z: 0, yaw: 0, sprint: false, sneak: false, seq: 1 };
  expect(readInput(input)).toMatchObject({ headYaw: 0, pitch: 0 });
  for (const headYaw of [NaN, Infinity, 4, '1', null]) expect(readInput({ ...input, headYaw }), String(headYaw)).toBeUndefined();
});

it('turns the head to the look, the shoulders only past the neck, and the legs never', () => {
  for (const body of [0, 2.5]) for (const headYaw of [-FREE_LOOK_YAW, -1.6, -0.6, 0, 0.6, 1.6, FREE_LOOK_YAW]) for (const pitch of [-LOOK_PITCH, 0, 0.5, LOOK_PITCH]) {
    const avatar = createAvatar('#ffffff');
    avatar.root.rotation.y = body;
    poseLook(avatar, { headYaw, pitch }, 1);
    const want = gaze(body + headYaw, pitch);
    const label = `${body} ${headYaw} ${pitch}`;
    expect(distance(facingOf(avatar.head), want), label).toBeLessThan(0.001);
    const shoulders = turned(facingOf(avatar.upper)) - body;
    const wrapped = Math.atan2(Math.sin(shoulders), Math.cos(shoulders));
    expect(wrapped, label).toBeCloseTo(Math.sign(headYaw) * Math.max(0, Math.abs(headYaw) - NECK_YAW), 5);
    for (const leg of avatar.legs) expect(distance(facingOf(leg.hip), gaze(body, 0)), label).toBeLessThan(0.001);
  }
  // Others see the head ease round rather than snap.
  const avatar = createAvatar('#ffffff');
  poseLook(avatar, { headYaw: 1, pitch: 0 }, 0.25);
  expect(turned(facingOf(avatar.head))).toBeCloseTo(0.25);
});

it('keeps the first-person camera clear of the player\'s own body, standing or sneaking, wherever they look', () => {
  for (const crouch of [1, SNEAK_HEIGHT]) for (const side of [-1, -0.5, 0, 0.5, 1]) for (const tilt of [-1, 0, 0.5, 1]) {
    const avatar = createAvatar('#ffffff');
    const look = { headYaw: side * FREE_LOOK_YAW, pitch: tilt * LOOK_PITCH };
    avatar.crouch = crouch === 1 ? 0 : 1;
    poseWalk(avatar);
    poseLook(avatar, look, 1);
    settleOwnBody(avatar);
    avatar.neck.visible = false;
    const { eye } = firstPersonPose({ x: 0, y: 0, z: 0 }, look.headYaw, look.pitch, crouch);
    expect(Math.min(...avatarPoints(avatar).map(point => distance(point, eye))), `${crouch} ${side} ${tilt}`).toBeGreaterThan(0.1);
  }
});
