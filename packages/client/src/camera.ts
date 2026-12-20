import { deskCavity } from '@hop/shared';
import type { DeskSpec, LockerSpec, Vec3 } from '@hop/shared';

export type CameraMode = 'first' | 'third';

// ---- Settings ----
// The perspectives players can switch between. Remove one to drop that perspective; the toggle hides itself.
export const CAMERA_MODES: readonly CameraMode[] = ['first', 'third'];
// The perspective a new game starts in.
export const DEFAULT_CAMERA_MODE: CameraMode = 'third';
// How long the switch between perspectives takes.
export const CAMERA_SWITCH_SECONDS = 0.35;
// How far each perspective can look down (positive) and up (negative), in radians.
export const PITCH_LIMITS: Readonly<Record<CameraMode, { min: number; max: number }>> = {
  first: { min: -1.2, max: 1.2 },
  third: { min: -0.45, max: 0.9 },
};

const EYE_HEIGHT = 1.5;
const EYE_FORWARD = 0.12;
const CHEST = 1.13;
const BACK = 4.7;
const SHOULDER = 0.72;
const AIM_OFFSET = 0.58;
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

// Behind and above the right shoulder. Looking down raises the camera; looking up tilts the view up instead.
// `pivot` is where the wall check starts: the camera is pulled in front of anything between the pivot and the eye.
export function thirdPersonPose(feet: Vec3, yaw: number, pitch: number): CameraPose & { pivot: Vec3 } {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const pivot = { x: feet.x, y: feet.y + CHEST, z: feet.z };
  const rise = Math.tan(Math.max(0, pitch)) * BACK;
  const lift = Math.tan(Math.max(0, -pitch)) * (BACK + AIM_OFFSET);
  return {
    pivot,
    eye: { x: pivot.x + sin * BACK + cos * SHOULDER, y: pivot.y + rise, z: pivot.z + cos * BACK - sin * SHOULDER },
    target: { x: pivot.x + cos * AIM_OFFSET, y: pivot.y + lift, z: pivot.z - sin * AIM_OFFSET },
  };
}

// Third person while hidden in a large locker: there is no room behind the player, so the camera sits high at the back
// of the locker, just under its roof, and looks over the hider's head the way they look. It never leaves the locker:
// with the door shut there is nothing to see.
export function lockerPose(locker: LockerSpec, yaw: number, pitch: number): CameraPose {
  const floor = locker.front.y - locker.opening.height / 2;
  const eye = {
    x: locker.front.x,
    y: floor + locker.opening.height - 0.08,
    z: locker.front.z - locker.facing * (locker.opening.depth - 0.1),
  };
  const flat = Math.cos(pitch);
  return {
    eye,
    target: {
      x: eye.x - Math.sin(yaw) * flat * LOOK_DISTANCE,
      y: eye.y - Math.sin(pitch) * LOOK_DISTANCE,
      z: eye.z - Math.cos(yaw) * flat * LOOK_DISTANCE,
    },
  };
}

// Lying under a desk, looking out the way the hider looks. First person sees from `face`, the
// drawn head's eyes (eyesOf in avatar.ts), kept inside the space under the desk while the body is still lying down.
// Third person sits in the corner of the cavity at the feet end, just under the desktop, and looks past the body.
// Neither leaves the desk.
export function deskPose(desk: DeskSpec, yaw: number, pitch: number, mode: CameraMode, face: Vec3): CameraPose {
  const { center, size } = deskCavity(desk);
  const open = center.z + desk.facing * (size.z / 2 - 0.12);
  const inside = (axis: 'x' | 'y' | 'z') => {
    const room = size[axis] / 2 - DESK_EYE_ROOM;
    return Math.min(center[axis] + room, Math.max(center[axis] - room, face[axis]));
  };
  const eye = mode === 'first'
    ? { x: inside('x'), y: inside('y'), z: inside('z') }
    : { x: center.x - size.x / 2 + 0.1, y: desk.center.y + size.y - 0.06, z: open };
  const flat = Math.cos(pitch);
  return {
    eye,
    target: {
      x: eye.x - Math.sin(yaw) * flat * LOOK_DISTANCE,
      y: eye.y - Math.sin(pitch) * LOOK_DISTANCE,
      z: eye.z - Math.cos(yaw) * flat * LOOK_DISTANCE,
    },
  };
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

// 0 is first person, 1 is third person. Values in between are the switch animation.
export function blendPose(first: CameraPose, third: CameraPose, blend: number): CameraPose {
  const t = Math.min(1, Math.max(0, blend));
  const eased = t * t * (3 - 2 * t);
  return { eye: mix(first.eye, third.eye, eased), target: mix(first.target, third.target, eased) };
}

export const modeBlend = (mode: CameraMode) => mode === 'third' ? 1 : 0;

// Moves the blend toward the selected mode at a steady rate.
export function stepBlend(blend: number, mode: CameraMode, dt: number) {
  const goal = modeBlend(mode);
  const step = dt / CAMERA_SWITCH_SECONDS;
  return goal > blend ? Math.min(goal, blend + step) : Math.max(goal, blend - step);
}

export const clampPitch = (mode: CameraMode, pitch: number) =>
  Math.min(PITCH_LIMITS[mode].max, Math.max(PITCH_LIMITS[mode].min, pitch));

// The selected perspective, shared by the game loop and the on-screen toggle. It lasts for the browser tab.
let current: CameraMode = CAMERA_MODES.includes(DEFAULT_CAMERA_MODE) ? DEFAULT_CAMERA_MODE : CAMERA_MODES[0];
const listeners = new Set<() => void>();
export const cameraMode = {
  get: () => current,
  set(mode: CameraMode) {
    if (mode === current || !CAMERA_MODES.includes(mode)) return;
    current = mode;
    for (const listener of listeners) listener();
  },
  toggle() {
    const index = CAMERA_MODES.indexOf(current);
    cameraMode.set(CAMERA_MODES[(index + 1) % CAMERA_MODES.length]);
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
