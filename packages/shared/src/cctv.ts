import type { Box, Vec3 } from './contracts.js';
import { useText } from './doors.js';
import type { Flat } from './doors.js';
import type { CameraAnchor } from './depth.js';

// Field of view (degrees, vertical) for a camera that does not set its own.
export const CCTV_FOV = 70;
export const CCTV_PROMPT = useText('Access CCTV');
// How far a viewer can turn a camera from its resting aim, in degrees each way, unless the camera sets its own.
export const CCTV_PAN = 25;
export const CCTV_TILT = 15;
// How fast a held turn key turns a camera, in degrees per second.
export const CCTV_TURN_SPEED = 30;

// A camera's turn away from its resting aim, in radians. Positive yaw turns left (like the player's yaw),
// positive pitch tilts up.
export type CameraTurn = { yaw: number; pitch: number };
// Which way a viewer is holding the turn keys: x is -1 left, 1 right; y is -1 down, 1 up.
export type TurnInput = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
export const NO_TURN: TurnInput = { x: 0, y: 0 };

// A wall-mounted screen that opens the CCTV interface. `position` is the middle of the screen;
// `facing` is the direction the screen faces (toward the player using it).
export type CctvMonitor = Readonly<{ id: string; label: string; position: Vec3; facing: Flat }>;

export type CctvRequest =
  | { kind: 'open'; monitorId: string }
  | { kind: 'select'; cameraId: string }
  | { kind: 'turn'; x: -1 | 0 | 1; y: -1 | 0 | 1 }
  | { kind: 'close' };

// Why a player's CCTV interface closed: they chose to, a blackout cut it, or they lost access
// (moved, captured, rescued, stunned, a new round, or anything else that ends their right to watch).
export type CctvCloseReason = 'closed' | 'blackout' | 'lost-access' | 'denied';

// Sent privately to one player whenever their CCTV session opens, switches or closes.
export type CctvStatus =
  | { open: true; monitorId: string; cameraId: string }
  | { open: false; reason: CctvCloseReason };

export function readCctvRequest(value: unknown): CctvRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value)) return;
  const id = (key: string) => {
    const field = (value as Record<string, unknown>)[key];
    return typeof field === 'string' && field.length <= 64 ? field : undefined;
  };
  if (value.kind === 'close') return { kind: 'close' };
  if (value.kind === 'open') { const monitorId = id('monitorId'); return monitorId ? { kind: 'open', monitorId } : undefined; }
  if (value.kind === 'select') { const cameraId = id('cameraId'); return cameraId ? { kind: 'select', cameraId } : undefined; }
  if (value.kind === 'turn') {
    const axis = (key: string) => {
      const field = (value as Record<string, unknown>)[key];
      return field === -1 || field === 0 || field === 1 ? field : undefined;
    };
    const x = axis('x');
    const y = axis('y');
    return x === undefined || y === undefined ? undefined : { kind: 'turn', x, y };
  }
}

const RADIANS = Math.PI / 180;

// The most a camera may turn each way, in radians.
export function turnLimits(camera: CameraAnchor): CameraTurn {
  return { yaw: (camera.pan ?? CCTV_PAN) * RADIANS, pitch: (camera.tilt ?? CCTV_TILT) * RADIANS };
}

// Several viewers' held keys combined: added together, then capped, so opposite keys cancel out.
export function combineTurns(inputs: Iterable<TurnInput>): TurnInput {
  let x = 0;
  let y = 0;
  for (const input of inputs) { x += input.x; y += input.y; }
  return { x: Math.sign(x) as TurnInput['x'], y: Math.sign(y) as TurnInput['y'] };
}

// One step of turning a camera by held keys, kept within its limits.
export function turnCamera(camera: CameraAnchor, turn: CameraTurn, input: TurnInput, dt: number,
  speed = CCTV_TURN_SPEED): CameraTurn {
  const limits = turnLimits(camera);
  const step = speed * RADIANS * dt;
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
  return {
    yaw: clamp(turn.yaw - input.x * step, limits.yaw),
    pitch: clamp(turn.pitch + input.y * step, limits.pitch),
  };
}

// Where a camera points after a turn: a unit direction, turned from its resting aim.
export function cameraDirection(camera: CameraAnchor, turn: CameraTurn): Vec3 {
  const x = camera.lookAt.x - camera.position.x;
  const y = camera.lookAt.y - camera.position.y;
  const z = camera.lookAt.z - camera.position.z;
  // Yaw 0 faces -z and positive yaw turns left, the same as the player's yaw.
  const yaw = Math.atan2(-x, -z) + turn.yaw;
  const limit = Math.PI / 2 - 0.01;
  const pitch = Math.max(-limit, Math.min(limit, Math.atan2(y, Math.hypot(x, z)) + turn.pitch));
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

// "Camera 01" for the first camera in the map's list, and so on. The list order is the switching order.
export const cameraNumber = (index: number) => `Camera ${String(index + 1).padStart(2, '0')}`;

// The camera `step` places after `currentId` in the list, wrapping around at either end.
export function stepCamera(cameras: readonly CameraAnchor[], currentId: string, step: number): CameraAnchor | undefined {
  if (!cameras.length) return;
  const index = Math.max(0, cameras.findIndex(camera => camera.id === currentId));
  return cameras[((index + step) % cameras.length + cameras.length) % cameras.length];
}

// How many players watch each camera, worked out from each player's single current choice.
// Every camera appears in the result, unwatched ones with 0.
export function watcherCounts(cameraIds: readonly string[], watching: Iterable<string>) {
  const counts = new Map(cameraIds.map(id => [id, 0]));
  for (const cameraId of watching) if (counts.has(cameraId)) counts.set(cameraId, counts.get(cameraId)! + 1);
  return counts;
}

// The desk a monitor stands on: a solid box behind and below the screen.
export function monitorDesk(monitor: CctvMonitor, color = '#4b5058'): Box {
  const depth = 0.6;
  const width = 1.3;
  const top = monitor.position.y - 0.4;
  const back = { x: monitor.position.x - monitor.facing.x * 0.1, z: monitor.position.z - monitor.facing.z * 0.1 };
  const alongX = Math.abs(monitor.facing.z) > Math.abs(monitor.facing.x);
  return {
    id: `${monitor.id}-desk`,
    center: { x: back.x, y: top / 2, z: back.z },
    size: alongX ? { x: width, y: top, z: depth } : { x: depth, y: top, z: width },
    color,
  };
}
