import type { Box, Vec3 } from './contracts.js';
import { useText } from './doors.js';
import type { Flat } from './doors.js';
import type { CameraAnchor } from './depth.js';

// Field of view (degrees, vertical) for a camera that does not set its own.
export const CCTV_FOV = 70;
export const CCTV_PROMPT = useText('Access CCTV');

// A wall-mounted screen that opens the CCTV interface. `position` is the middle of the screen;
// `facing` is the direction the screen faces (toward the player using it).
export type CctvMonitor = Readonly<{ id: string; label: string; position: Vec3; facing: Flat }>;

export type CctvRequest =
  | { kind: 'open'; monitorId: string }
  | { kind: 'select'; cameraId: string }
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
