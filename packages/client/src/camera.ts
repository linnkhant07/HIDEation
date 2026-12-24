import { deskCavity } from '@hop/shared';
import type { DeskSpec, Vec3 } from '@hop/shared';

// These place the camera at the player's eyes (first person) or behind them (third person).
const EYE_HEIGHT = 1.5;
const EYE_FORWARD = 0.12;
const LOOK_DISTANCE = 5;
// The closest first person under a desk comes to the floor, desktop and panels: more than the near plane's corners reach.
const DESK_EYE_ROOM = 0.1;

export type CameraPose = { eye: Vec3; target: Vec3 };

// The forward direction a player faces at this yaw (yaw 0 faces -z).
const forward = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

// Eye level, slightly in front of the head center so the camera never sits inside the head.
export function firstPersonPose(feet: Vec3, yaw: number, pitch: number, crouch = 1): CameraPose {
  const f = forward(yaw);
  const eye = { x: feet.x + f.x * EYE_FORWARD, y: feet.y + EYE_HEIGHT * crouch, z: feet.z + f.z * EYE_FORWARD };
  return lookFrom(eye, yaw, pitch);
}

function lookFrom(eye: Vec3, yaw: number, pitch: number): CameraPose {
  const f = forward(yaw);
  const flat = Math.cos(pitch);
  return {
    eye,
    target: {
      x: eye.x + f.x * flat * LOOK_DISTANCE,
      y: eye.y - Math.sin(pitch) * LOOK_DISTANCE,
      z: eye.z + f.z * flat * LOOK_DISTANCE,
    },
  };
}

// Lying under a desk, looking out the way the hider looks, from `face`: the drawn head's eyes (eyesOf in avatar.ts), kept
// inside the space under the desk while the body is still lying down.
export function deskPose(desk: DeskSpec, yaw: number, pitch: number, face: Vec3): CameraPose {
  const { center, size } = deskCavity(desk);
  const inside = (axis: 'x' | 'y' | 'z') => {
    const room = size[axis] / 2 - DESK_EYE_ROOM;
    return Math.min(center[axis] + room, Math.max(center[axis] - room, face[axis]));
  };
  return lookFrom({ x: inside('x'), y: inside('y'), z: inside('z') }, yaw, pitch);
}

// Third person: behind and a little above the head, looking where the player looks. `clear` says whether the camera can
// sit at a point without a wall between it and the head; the camera comes in closer until it can.
const THIRD_DISTANCES = [3.2, 2.7, 2.2, 1.7, 1.3, 0.9, 0.6];
const THIRD_HEIGHT = 1.65;
const THIRD_LIFT = 0.35;
export function thirdPersonPose(feet: Vec3, yaw: number, pitch: number, crouch = 1, clear: (from: Vec3, to: Vec3) => boolean = () => true): CameraPose {
  const f = forward(yaw);
  const flat = Math.cos(pitch);
  const pivot = { x: feet.x, y: feet.y + THIRD_HEIGHT * crouch, z: feet.z };
  const back = (distance: number) => ({
    x: pivot.x - f.x * flat * distance,
    y: pivot.y + THIRD_LIFT + Math.sin(pitch) * distance,
    z: pivot.z - f.z * flat * distance,
  });
  // Stop a little short of the first wall, so the near plane does not cut into it.
  const distance = THIRD_DISTANCES.find(distance => clear(pivot, back(distance + 0.3))) ?? 0.3;
  const eye = back(distance);
  return {
    eye,
    target: { x: pivot.x + f.x * flat * LOOK_DISTANCE, y: pivot.y + THIRD_LIFT - Math.sin(pitch) * LOOK_DISTANCE, z: pivot.z + f.z * flat * LOOK_DISTANCE },
  };
}
