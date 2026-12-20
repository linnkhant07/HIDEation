import type { Box, Vec3 } from './contracts.js';
import type { MatchAnchor, Team } from './hunt.js';
import type { CctvMonitor } from './cctv.js';

export type PuzzleKind = 'word' | 'mines';
export type CaptureMode = 'tag' | 'name-tag' | 'water';
export const CAPTURE_MODES: readonly CaptureMode[] = ['tag', 'name-tag', 'water'];
export const CAPTURE_RANGE: Readonly<Record<CaptureMode, number>> = { tag: 1.65, 'name-tag': 2.6, water: 8 };

export const POWER_NAMES = {
  'second-life': 'Second life',
  proximity: 'Proximity warning',
  stun: 'Stun',
  hint: 'Item hint',
  radio: 'Radio',
  snapshot: 'Position scan',
} as const;
export type Power = keyof typeof POWER_NAMES;
export const TEAM_POWERS: Readonly<Record<Team, readonly Power[]>> = {
  hider: ['second-life', 'proximity', 'stun', 'hint', 'radio'],
  seeker: ['snapshot'],
};

export type Station = MatchAnchor & Readonly<{ game: PuzzleKind }>;
// A physical CCTV camera: where it hangs, the point it faces, the place it watches (`label`) and its field of view.
// The feed is drawn from exactly this position and direction.
// A fixed security camera. `lookAt` is its resting aim. Viewers can turn it up to `pan` degrees left or right
// and `tilt` degrees up or down from there (defaults: CCTV_PAN and CCTV_TILT).
export type CameraAnchor = MatchAnchor & Readonly<{ lookAt: Vec3; label: string; fov?: number; pan?: number; tilt?: number }>;
// `monitors` are the only places CCTV can be opened from.
export type MapDepth = Readonly<{
  stations: readonly Station[];
  cameras: readonly CameraAnchor[];
  monitors?: readonly CctvMonitor[];
}>;

export type PuzzleMove = { guess: string } | { cell: number; flag?: boolean };
export type PuzzleRequest =
  | { kind: 'start'; stationId: string; power?: Power }
  | { kind: 'move'; sessionId: string; seq: number; move: PuzzleMove }
  | { kind: 'cancel'; sessionId: string };

export type Mark = 'correct' | 'present' | 'absent';
export type PuzzleBoard =
  | { game: 'word'; guesses: { word: string; marks: Mark[] }[]; answer?: string }
  | { game: 'mines'; size: number; mines: number; cells: ('hidden' | 'flag' | 'mine' | number)[] };
export type PuzzleView = {
  id: string;
  stationId: string;
  expiresAt: number;
  status: 'playing' | 'won' | 'lost' | 'cancelled' | 'expired';
  board: PuzzleBoard;
  reward?: Power;
  ack: number;
};

export type DepthProfile = {
  tools: { power: Power; remaining: number; readyTick: number }[];
  radioPeers: { id: string; jailed: boolean }[];
  codes: { id: string; code: string }[];
};

export type DepthRequest =
  | { kind: 'use'; power: Power; targetId?: string }
  | { kind: 'capture'; targetId: string; code?: string }
  | { kind: 'blackout' | 'sync' };

export type DepthNotice = {
  text: string;
  durationMs?: number;
  tone?: 'alert' | 'reward';
  pin?: { id: string; position: Vec3 };
};
export type CaptureEvent = { mode: CaptureMode; seekerId: string; hiderId: string; tick: number };

export function waterAim(yaw: number, from: Vec3, to: Vec3): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  return length < 0.1 || (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / length >= 0.98;
}

// The rod and plate that hold a camera up to the ceiling at height `ceiling`, only drawn. The rod meets the camera's arm,
// as drawn by packages/client/src/cctv-models.ts, 0.36 behind the lens and 0.07 above it, so it is never in the camera's
// own view.
export function cameraMount({ id, position, lookAt }: CameraAnchor, ceiling: number): Box[] {
  const [dx, dy, dz] = [lookAt.x - position.x, lookAt.y - position.y, lookAt.z - position.z];
  const [flat, length] = [Math.hypot(dx, dz), Math.hypot(dx, dy, dz)];
  const [cos, sin] = [flat / length, -dy / length];
  const back = (0.07 * sin - 0.36 * cos) / flat;
  const [x, z, low] = [position.x + dx * back, position.z + dz * back, position.y + 0.36 * sin + 0.07 * cos];
  return [
    { id: `${id}-rod`, center: { x, y: (low + ceiling) / 2, z }, size: { x: 0.04, y: ceiling - low, z: 0.04 }, color: '#e4e2dc' },
    { id: `${id}-plate`, center: { x, y: ceiling - 0.015, z }, size: { x: 0.14, y: 0.03, z: 0.14 }, color: '#c9c7c0' },
  ];
}
