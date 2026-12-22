import type { Box, Vec3 } from './contracts.js';
import type { ItemModel } from './items.js';

// Chance that a locker holds an item when contents are rolled. The server can override it (HOP_LOCKER_ITEM_CHANCE).
export const LOCKER_ITEM_CHANCE = 0.4;
// How long a door takes to open or close. The server ignores new requests on a locker until its door has finished moving.
export const LOCKER_ANIMATION_MS = 400;
// How far a door swings open, in radians (about 100 degrees).
export const LOCKER_OPEN_ANGLE = (100 * Math.PI) / 180;
export const LOCKER_DOOR_THICKNESS = 0.03;

export type LockerSpec = Readonly<{
  id: string;
  // Name shown in prompts, such as "Locker 01".
  label: string;
  // Short text painted on the door.
  tag: string;
  // Center of the empty space inside the locker, on the plane of its front face.
  front: Vec3;
  // The z direction the front faces. The door swings out toward this side.
  facing: 1 | -1;
  // Size of the empty space inside: width (x), height (y) and depth (into the cabinet).
  opening: Readonly<{ width: number; height: number; depth: number }>;
  // Door panel. Its center sits on the front face plane; the panel is drawn just in front of it.
  door: Readonly<{ center: Vec3; width: number; height: number; color: string }>;
  // Where an item sits: the middle of the surface it rests on.
  rest: Vec3;
  // Large standing lockers are big enough for a player to hide in (see hidingSpot). Small lockers in banks never are.
  hideable?: boolean;
}>;

export type LockerAimPart = 'door' | 'opening' | 'item';
export type LockerAction = 'open' | 'close' | 'pickup';
// toggle opens or closes the door (E or left click); pickup takes the item; hide and exit move a player into and out of
// a large locker (H).
export type LockerRequest = Readonly<{ kind: 'toggle' | 'pickup' | 'hide' | 'exit'; lockerId: string }>;
// Sent privately to a player after a successful pickup.
export type LockerPickup = Readonly<{ lockerId: string; itemId: string }>;

export function readLockerRequest(value: unknown): LockerRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('lockerId' in value)) return;
  const { kind, lockerId } = value;
  if ((kind !== 'toggle' && kind !== 'pickup' && kind !== 'hide' && kind !== 'exit') ||
      typeof lockerId !== 'string' || lockerId.length > 64) return;
  return { kind, lockerId };
}

// The point the server and client use for reach and line-of-sight checks: just in front of the opening.
export const lockerReach = (locker: LockerSpec): Vec3 =>
  ({ x: locker.front.x, y: locker.front.y, z: locker.front.z + locker.facing * 0.05 });

// The hinge line runs along the door's left edge (as seen by a player facing the locker), on the door's outer face.
export const lockerHinge = (locker: LockerSpec): Vec3 => ({
  x: locker.door.center.x - locker.facing * locker.door.width / 2,
  y: locker.door.center.y,
  z: locker.door.center.z + locker.facing * LOCKER_DOOR_THICKNESS,
});

// Center of an item resting in the locker.
export const itemCenter = (locker: LockerSpec, model: ItemModel): Vec3 =>
  ({ ...locker.rest, y: locker.rest.y + model.size.y / 2 });

// True when the item fits inside the locker without touching its walls.
export function itemFits(locker: LockerSpec, model: ItemModel, margin = 0.01): boolean {
  const top = locker.front.y + locker.opening.height / 2;
  const back = locker.front.z - locker.facing * locker.opening.depth;
  const center = itemCenter(locker, model);
  const half = { x: model.size.x / 2 + margin, z: model.size.z / 2 + margin };
  return center.y + model.size.y / 2 + margin <= top &&
    Math.abs(center.x - locker.front.x) + half.x <= locker.opening.width / 2 &&
    Math.min(Math.abs(center.z - locker.front.z), Math.abs(center.z - back)) >= half.z &&
    (center.z - locker.front.z) * (center.z - back) < 0;
}

// What E does for a target. One press always maps to exactly one action.
export function lockerAction(open: boolean, hasItem: boolean, part: LockerAimPart): LockerAction {
  if (!open) return 'open';
  if (hasItem && part !== 'door') return 'pickup';
  return 'close';
}

export function lockerPrompt(locker: LockerSpec, open: boolean, itemName: string | undefined, part: LockerAimPart) {
  const action = lockerAction(open, !!itemName, part);
  if (action === 'open') return { action, title: 'Open Locker', hint: locker.label };
  if (action === 'pickup') return { action, title: 'Pick Up', hint: itemName };
  return { action, title: 'Close Locker', hint: itemName ? locker.label : `${locker.label} · Empty` };
}

// ---------- Hiding in large lockers ----------

// Prompts for the hide key (H), in the same action-only style as the others.
export const HIDE_PROMPT = 'Hide in Locker';
export const EXIT_PROMPT = 'Exit Locker';
// Where a hider stands: this far from the locker's back board to the middle of their body, so the backpack clears it.
const HIDE_BACK = 0.4;

// Whether a player may hide in this locker now: a large locker, open, with no item and nobody inside.
export const canHideIn = (locker: LockerSpec, slot: Readonly<{ open: boolean; item: string; occupant: string }>) =>
  !!locker.hideable && slot.open && !slot.item && !slot.occupant;

// Where a hider is placed: standing on the locker's floor, centred, facing out through the door.
export function hidingSpot(locker: LockerSpec): { feet: Vec3; yaw: number } {
  const floor = locker.front.y - locker.opening.height / 2;
  return {
    feet: at(locker.front.x, floor + 0.02, locker.front.z - locker.facing * (locker.opening.depth - HIDE_BACK)),
    // Yaw 0 looks toward -z; a locker facing +z is looked out of at yaw pi.
    yaw: locker.facing === 1 ? Math.PI : 0,
  };
}

// Places to step out to, best first: straight out in front, then to the side away from the open door, then further
// out. The server takes the first one with room for the player.
export function exitSpots(locker: LockerSpec): Vec3[] {
  const floor = locker.front.y - locker.opening.height / 2;
  // The open door swings round toward the hinge side (-facing on x); step away from it.
  const away = locker.facing;
  return [[0, 0.8], [away * 0.45, 0.8], [0, 1.2], [away * 0.8, 1.0], [-away * 0.5, 1.3], [0, 1.6]].map(([dx, out]) =>
    at(locker.front.x + dx, floor + 0.02, locker.front.z + locker.facing * out));
}

const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const block = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Box =>
  ({ id, center: at(x, y, z), size: at(w, h, d), color });

// The paint colors of every locker door: black, white, gray, brown, cyan and red. White and cyan are a little blue, as the
// warm indoor light yellows them.
export const LOCKER_COLORS = ['#1d1e20', '#e6f0ff', '#858b92', '#6b4226', '#10ccff', '#c22f2c'] as const;

const BOARD = 0.04;
// Space between neighbouring doors in a bank of lockers. Smaller than BOARD, so each closed door overlaps the shelves
// and dividers round its opening and every gap between doors has a board behind it: nothing shows through. A
// swinging door's free edge moves at most 1.5 mm toward its neighbour, well inside this.
const DOOR_GAP = 0.012;

export type LockerGridOptions = {
  id: string;
  // Center of the bank's front face along x, the floor it stands on, and the z of its front face.
  x: number;
  bottom: number;
  frontZ: number;
  facing: 1 | -1;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  depth: number;
  frame: string;
  doorColor: (col: number, row: number) => string;
  // Locker number from its index (counted top to bottom, then left to right as seen from the front).
  label?: (number: number) => { id: string; label: string; tag: string };
};

// A bank of small lockers sharing shelves and dividers, such as the locker room wall.
export function lockerGrid(o: LockerGridOptions): { lockers: LockerSpec[]; solids: Box[] } {
  const width = o.cols * o.cellWidth;
  const height = o.rows * o.cellHeight;
  const inner = o.depth - BOARD;
  const midZ = o.frontZ - o.facing * inner / 2;
  const solids: Box[] = [
    block(`${o.id}-back`, o.x, o.bottom + height / 2, o.frontZ - o.facing * (o.depth - BOARD / 2), width, height, BOARD, o.frame),
  ];
  for (let k = 0; k <= o.rows; k++) {
    const y = o.bottom + k * o.cellHeight + (k === 0 ? BOARD / 2 : k === o.rows ? -BOARD / 2 : 0);
    solids.push(block(`${o.id}-shelf-${k}`, o.x, y, midZ, width, BOARD, inner, o.frame));
  }
  for (let k = 0; k <= o.cols; k++) {
    const x = o.x - width / 2 + k * o.cellWidth + (k === 0 ? BOARD / 2 : k === o.cols ? -BOARD / 2 : 0);
    solids.push(block(`${o.id}-divider-${k}`, x, o.bottom + height / 2, midZ, BOARD, height, inner, o.frame));
  }
  const name = o.label ?? (n => ({ id: `${o.id}-${n}`, label: `Locker ${String(n).padStart(2, '0')}`, tag: String(n).padStart(2, '0') }));
  const lockers = Array.from({ length: o.cols * o.rows }, (_, n) => {
    const col = Math.floor(n / o.rows);
    const row = n % o.rows;
    const x = o.x - o.facing * (width / 2 - o.cellWidth / 2 - col * o.cellWidth);
    const cellBottom = o.bottom + (o.rows - 1 - row) * o.cellHeight;
    const floor = cellBottom + (row === o.rows - 1 ? BOARD : BOARD / 2);
    const ceiling = cellBottom + o.cellHeight - (row === 0 ? BOARD : BOARD / 2);
    const { id, label, tag } = name(n + 1);
    const locker: LockerSpec = {
      id, label, tag, facing: o.facing,
      front: at(x, (floor + ceiling) / 2, o.frontZ),
      opening: { width: o.cellWidth - BOARD, height: ceiling - floor, depth: inner },
      door: {
        center: at(x, cellBottom + o.cellHeight / 2, o.frontZ),
        width: o.cellWidth - DOOR_GAP, height: o.cellHeight - DOOR_GAP, color: o.doorColor(col, row),
      },
      rest: at(x, floor, o.frontZ - o.facing * inner * 0.5),
    };
    return locker;
  });
  return { lockers, solids };
}

export type LockerCabinetOptions = {
  id: string;
  label: string;
  tag: string;
  x: number;
  bottom: number;
  frontZ: number;
  facing: 1 | -1;
  width: number;
  height: number;
  depth: number;
  frame: string;
  doorColor: string;
  // Height of the inside shelf that items rest on, measured from the floor. Leave out to rest items on the bottom.
  shelf?: number;
};

// A single standing locker: back, sides, top, bottom and an optional shelf.
export function lockerCabinet(o: LockerCabinetOptions): { locker: LockerSpec; solids: Box[] } {
  const inner = o.depth - BOARD;
  const midZ = o.frontZ - o.facing * inner / 2;
  const midY = o.bottom + o.height / 2;
  const innerWidth = o.width - 2 * BOARD;
  const solids: Box[] = [
    block(`${o.id}-back`, o.x, midY, o.frontZ - o.facing * (o.depth - BOARD / 2), o.width, o.height, BOARD, o.frame),
    block(`${o.id}-left`, o.x - o.width / 2 + BOARD / 2, midY, midZ, BOARD, o.height, inner, o.frame),
    block(`${o.id}-right`, o.x + o.width / 2 - BOARD / 2, midY, midZ, BOARD, o.height, inner, o.frame),
    block(`${o.id}-bottom`, o.x, o.bottom + BOARD / 2, midZ, innerWidth, BOARD, inner, o.frame),
    block(`${o.id}-top`, o.x, o.bottom + o.height - BOARD / 2, midZ, innerWidth, BOARD, inner, o.frame),
  ];
  const restY = o.bottom + (o.shelf ?? BOARD);
  if (o.shelf !== undefined) {
    solids.push(block(`${o.id}-shelf`, o.x, restY - BOARD / 2, midZ, innerWidth, BOARD, inner, o.frame));
  }
  const floor = o.bottom + BOARD;
  const ceiling = o.bottom + o.height - BOARD;
  const locker: LockerSpec = {
    id: o.id, label: o.label, tag: o.tag, facing: o.facing,
    front: at(o.x, (floor + ceiling) / 2, o.frontZ),
    opening: { width: innerWidth, height: ceiling - floor, depth: inner },
    door: { center: at(o.x, midY, o.frontZ), width: o.width - 0.04, height: o.height - 0.04, color: o.doorColor },
    rest: at(o.x, restY, o.frontZ - o.facing * inner * 0.5),
    // A standing locker with room below its shelf (or no shelf) for a 1.72 m player can be hidden in.
    hideable: o.shelf === undefined || o.shelf >= 1.8,
  };
  return { locker, solids };
}
