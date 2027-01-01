import type { ElevatorSpec } from './elevators.js';
import type { MapDepth } from './depth.js';
import type { LockerSpec } from './lockers.js';
import type { DoorSpec } from './doors.js';
import type { DeskSpec } from './desks.js';
import type { StorageSpec } from './storage.js';

export const ROOM_TYPE = 'practice';
export const MAX_PLAYERS = 6;
export const SIM_HZ = 30;
export const FIXED_DT = 1 / SIM_HZ;
// Room codes are five letters and digits that can't be mistaken for each other when read out (no 0/O, 1/I/L).
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;
export const ROOM_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
export const INTERACT_DISTANCE = 2.4;

export type Vec3 = Readonly<{ x: number; y: number; z: number }>;
// `look` changes only how a box is drawn: glass can be seen through (but still blocks walking, tagging and using things),
// and glow is drawn at full brightness, for lamps and windows. `shade: false` keeps a box on a sunlit roof from casting a
// shadow, for small details.
export type Box = Readonly<{ id: string; center: Vec3; size: Vec3; color: string; look?: 'glass' | 'glow'; shade?: false }>;
// A sign on a wall. `position` is its middle and `facing` the direction it is read from.
// `ink` is the colour of its words and `font` their font family, white and system-ui when left out. A `plain` sign is
// only its words, painted straight on the wall: no background, border or board, and they fill its height.
export type MapSign = Readonly<{
  id: string; text: string; position: Vec3; facing: Readonly<{ x: number; z: number }>; width: number; height: number; color: string;
  ink?: string; font?: string; plain?: boolean;
}>;
// A poster or painting on a wall. `width` and `height` are the most space it may take: the frame takes the shape of its
// image. `art` names the placeholder drawn when no image file has the picture's ID.
export type MapPicture = Readonly<{
  id: string; position: Vec3; facing: Readonly<{ x: number; z: number }>; width: number; height: number; art: string;
}>;
// A floor plan board on a wall, only drawn, like a picture. The client draws it from what is listed here, so it always
// matches the floor. Everything on it is in plan metres: x east and z south from the floor's north-west corner, out to
// `size`. `ways` are the gaps in the walls (`line` is the wall's z for an `x` wall, its x for a `z` wall, and `center`
// the gap's middle along it), with `door` set where a door hangs. `marks` are what to find on the floor.
export type PlanMark = Readonly<{ kind: 'locker' | 'camera' | 'exit' | 'here'; x: number; z: number }>;
export type MapPlan = PlanDrawing & Readonly<{ id: string; position: Vec3; facing: Readonly<{ x: number; z: number }>; width: number; height: number }>;
// What a plan shows, wherever it is drawn: on a board, or on the menu's map screen. `level` is the floor's short name, as
// on the elevator buttons. An `open` room is an area with no walls of its own.
export type PlanDrawing = Readonly<{
  level: string;
  title: string;
  size: Readonly<{ x: number; z: number }>;
  rooms: readonly Readonly<{ name: string; kind: string; rect: readonly [number, number, number, number]; open?: boolean }>[];
  ways: readonly Readonly<{ axis: 'x' | 'z'; line: number; center: number; width: number; door: boolean }>[];
  marks: readonly PlanMark[];
}>;
// A rectangle of floor covering, only drawn. `material` names its look.
export type MapFloor = Readonly<{ id: string; material: string; center: Vec3; width: number; depth: number }>;
// A rectangle of wall finish, only drawn. `facing` is the side it is seen from, and `up` how far its bottom edge is above
// the floor, so a pattern meant for the whole wall lines up around doors and windows.
export type MapWall = Readonly<{
  id: string; material: string; center: Vec3; facing: Readonly<{ x: number; z: number }>; width: number; height: number; up: number;
}>;
// A flat or sloped surface seen from below, only drawn, such as the smooth underside of a staircase. `from` and `to` are the
// middles of its two ends, and `width` is measured across.
// A flat strip from `from` to `to` (the middle of each end), `width` across, only drawn. Without `color` it is the plastered
// underside of a flight of stairs, facing down. With one it faces up in that colour, as a tilted panel such as a solar
// panel; whatever holds it up and stops players is ordinary solids.
// A flat strip from `from` to `to`, `width` across, drawn on both sides only when it has a `color`. With `upright` it stands
// straight up instead, `from` to `to` being its bottom edge and `width` its height: a sloping band on a wall.
export type MapSlope = Readonly<{ id: string; from: Vec3; to: Vec3; width: number; color?: string; upright?: boolean }>;
export type InteractionPoint = Readonly<{ id: string; label: string; position: Vec3; kind: 'toggle' }>;
export type MapDefinition = Readonly<{
  id: string;
  name: string;
  solids: readonly Box[];
  // Boxes that are only drawn: nothing collides with them or is blocked by them.
  decor?: readonly Box[];
  signs?: readonly MapSign[];
  pictures?: readonly MapPicture[];
  plans?: readonly MapPlan[];
  floors?: readonly MapFloor[];
  ceilings?: readonly MapFloor[];
  walls?: readonly MapWall[];
  slopes?: readonly MapSlope[];
  spawns: readonly Vec3[];
  interactions: readonly InteractionPoint[];
  depth?: MapDepth;
  lockers?: readonly LockerSpec[];
  doors?: readonly DoorSpec[];
  // Walls only confined (jailed) players collide with, such as the jail's doorways. Invisible, never block sight.
  barriers?: readonly Box[];
  // Working elevators. Their shafts are ordinary solids; the cars and sliding doors move. See elevators.ts.
  elevators?: readonly ElevatorSpec[];
  // Desks a player can hide under, each with its chair. Their parts are ordinary solids. See desks.ts.
  desks?: readonly DeskSpec[];
  // Drawers and cabinet doors that open and may hold an item. The furniture round them is ordinary solids; the moving
  // parts are only drawn. See storage.ts and docs/DRAWERS.md.
  storage?: readonly StorageSpec[];
  // From this height up the map is outdoors (a rooftop): the client draws a sky, a distant skyline and sun shadows there.
  // Only how it looks; nothing in play depends on it.
  sky?: Readonly<{ from: number }>;
}>;

export type MovementMode = 'idle' | 'walk' | 'run' | 'sneak';

export type Movement = Readonly<{
  x: number;
  z: number;
  yaw: number;
  sprint: boolean;
  sneak: boolean;
}>;
// Looking never steers: `yaw` is the body, `headYaw` how far the view is turned from it (positive left) and `pitch` how
// far down it looks (negative is up), in radians. Both are 0 when missing. See look.ts for their limits.
export type InputFrame = Movement & { seq: number; pitch?: number; headYaw?: number };
export const IDLE: Movement = { x: 0, z: 0, yaw: 0, sprint: false, sneak: false };

export type PlayerState = Readonly<{
  id: string;
  name: string;
  slot: number;
  // How they look, packed: read it with unpackLook (looks.ts). Set by the server on joining, and never changed after.
  look: string;
  position: Vec3;
  yaw: number;
  // How far down the player looks, and how far their view is turned from `yaw`, in radians.
  pitch: number;
  headYaw: number;
  verticalSpeed: number;
  grounded: boolean;
  speed: number;
  movement: MovementMode;
  sneak: boolean;
  ack: number;
}>;

export type InteractionRequest = { id: string };
export type InteractionState = Readonly<{ active: boolean; uses: number; by: string }>;
export type MatchState = Readonly<{ phase: 'practice'; mapId: string }>;

export type Inventory = Readonly<{ items: readonly { itemId: string; quantity: number }[] }>;
export type Capture = Readonly<{ seekerId: string; hiderId: string; tick: number }>;
export type Reward = Readonly<{ playerId: string; kind: string; amount: number }>;

export function readInput(value: unknown): InputFrame | undefined {
  if (!value || typeof value !== 'object') return;
  const { x, z, yaw, sprint, sneak, seq, pitch = 0, headYaw = 0 } = value as Partial<InputFrame>;
  if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 1 ||
      typeof z !== 'number' || !Number.isFinite(z) || Math.abs(z) > 1 ||
      typeof yaw !== 'number' || !Number.isFinite(yaw) || Math.abs(yaw) > Math.PI ||
      typeof pitch !== 'number' || !Number.isFinite(pitch) || Math.abs(pitch) > Math.PI / 2 ||
      typeof headYaw !== 'number' || !Number.isFinite(headYaw) || Math.abs(headYaw) > Math.PI ||
      typeof sprint !== 'boolean' || typeof sneak !== 'boolean' ||
      typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1 || seq > 0xFFFFFFFF) return;
  return { x, z, yaw, sprint, sneak, seq, pitch, headYaw };
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
