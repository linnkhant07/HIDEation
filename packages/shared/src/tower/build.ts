import type { Box, MapSign, Vec3 } from '../contracts.js';
import { DOOR_HEIGHT, doorway, doorwayBarrier } from '../doors.js';
import type { DoorSpec } from '../doors.js';
import type { DeskSpec } from '../desks.js';
import type { LockerSpec } from '../lockers.js';

// ---------- Office Tower: sizes, and walls built from a floor plan ----------
//
// Floor plans use plan coordinates in metres: x runs 0 to 60 from west to east, z runs 0 to 40 from north to south.
// The building's middle is the world's origin. A plan lists rooms as rectangles on a 0.5 m grid. Whatever no room
// covers is corridor. Walls go up wherever two different spaces meet, so rooms and corridors can't leave gaps.

export const PLAN_W = 60;
export const PLAN_D = 40;
export const FLOOR_COUNT = 5;
export const STOREY_H = 4;
export const SLAB = 0.6;
// Floor to ceiling. Every wall is this tall.
export const ROOM_H = STOREY_H - SLAB;
export const WALL = 0.3;
const GRID = 0.5;
// Openings without a door are this tall.
const OPENING_H = 2.7;
// Walls with windows: solid up to the sill, glass up to the head, solid above.
const SILL = 1;
const HEAD = 2.4;

export const floorY = (floor: number) => (floor - 1) * STOREY_H;
export const at = (x: number, y: number, z: number): Vec3 => ({ x: x - PLAN_W / 2, y, z: z - PLAN_D / 2 });
export const box = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string, look?: Box['look']): Box =>
  ({ id, center: at(x, y, z), size: { x: w, y: h, z: d }, color, ...(look ? { look } : {}) });

export type Side = 'n' | 's' | 'e' | 'w';
export type RoomKind = 'office' | 'open' | 'meeting' | 'store' | 'locker' | 'washroom' | 'technical' | 'lounge' | 'garden' | 'jail' | 'stairs' | 'lift';
export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
export type RoomPlan = Readonly<{
  id: string;
  name: string;
  kind: RoomKind;
  rect: Rect;
  // Where its doors are: a side that meets a corridor, or the ID of a neighbouring room. Each sits in the middle of the
  // stretch the two share. Open-plan rooms get wide openings instead of doors.
  doors: readonly string[];
  // Windows in its walls.
  windows?: boolean;
}>;
export type Opening = Readonly<{
  room: string; to: string; axis: 'x' | 'z'; line: number; center: number; width: number; door: boolean; inward: 1 | -1;
}>;

// Everything one floor adds to the map.
export type Parts = { solids: Box[]; decor: Box[]; signs: MapSign[]; doors: DoorSpec[]; desks: DeskSpec[]; lockers: LockerSpec[]; barriers: Box[] };
export const parts = (): Parts => ({ solids: [], decor: [], signs: [], doors: [], desks: [], lockers: [], barriers: [] });

const NX = PLAN_W / GRID;
const NZ = PLAN_D / GRID;

// Which space each grid cell belongs to: a room's index, or -1 for corridor.
export function planCells(rooms: readonly RoomPlan[]): Int16Array {
  const cells = new Int16Array(NX * NZ).fill(-1);
  rooms.forEach(({ id, rect: [x0, z0, x1, z1] }, index) => {
    for (let z = z0 / GRID; z < z1 / GRID; z++) for (let x = x0 / GRID; x < x1 / GRID; x++) {
      const cell = z * NX + x;
      if (cells[cell] !== -1) throw new Error(`Rooms overlap: ${id} and ${rooms[cells[cell]].id}`);
      cells[cell] = index;
    }
  });
  return cells;
}
export const corridorAt = (cells: Int16Array, x: number, z: number) =>
  x >= 0 && z >= 0 && x < PLAN_W && z < PLAN_D && cells[Math.floor(z / GRID) * NX + Math.floor(x / GRID)] === -1;

function findOpenings(rooms: readonly RoomPlan[], cells: Int16Array): Opening[] {
  const wide = (kind: RoomKind) => kind === 'open' || kind === 'garden';
  return rooms.flatMap(room => room.doors.map((to): Opening => {
    const [x0, z0, x1, z1] = room.rect;
    const fail = (why: string): never => { throw new Error(`${room.id} to ${to}: ${why}`); };
    let axis: 'x' | 'z'; let line: number; let from: number; let until: number; let inward: 1 | -1;
    const other = rooms.find(entry => entry.id === to);
    if (other) {
      const [a0, b0, a1, b1] = other.rect;
      if (z1 === b0 || z0 === b1) [axis, line, from, until, inward] = ['x', z1 === b0 ? z1 : z0, Math.max(x0, a0), Math.min(x1, a1), z1 === b0 ? -1 : 1];
      else if (x1 === a0 || x0 === a1) [axis, line, from, until, inward] = ['z', x1 === a0 ? x1 : x0, Math.max(z0, b0), Math.min(z1, b1), x1 === a0 ? -1 : 1];
      else return fail('the rooms do not touch');
    } else {
      const side = to as Side;
      axis = side === 'n' || side === 's' ? 'x' : 'z';
      line = { n: z0, s: z1, w: x0, e: x1 }[side] ?? fail('no such room or side');
      inward = side === 'n' || side === 'w' ? 1 : -1;
      const outside = line - inward * GRID / 2;
      // The longest stretch of that side with corridor behind it.
      [from, until] = [0, 0];
      let start: number | undefined;
      const [a, b] = axis === 'x' ? [x0, x1] : [z0, z1];
      for (let t = a; t <= b; t += GRID) {
        const open = t < b && (axis === 'x' ? corridorAt(cells, t + GRID / 2, outside) : corridorAt(cells, outside, t + GRID / 2));
        if (open) start ??= t;
        else if (start !== undefined) { if (t - start > until - from) [from, until] = [start, t]; start = undefined; }
      }
    }
    const space = until - from;
    if (space < 1.5) fail('not enough shared wall for a door');
    const open = wide(room.kind) || (other !== undefined && wide(other.kind)) || room.kind === 'stairs';
    const width = room.kind === 'jail' || room.kind === 'stairs' ? 2 : open ? Math.min(3, space - 0.5) : 1;
    return { room: room.id, to, axis, line, center: (from + until) / 2, width, door: !open, inward };
  }));
}

export type WallStyle = { wall: string; trim: string; door: string };

// Walls, doors and door signs for one floor.
export function buildWalls(floor: number, rooms: readonly RoomPlan[], style: WallStyle, out: Parts): Opening[] {
  const y0 = floorY(floor);
  const cells = planCells(rooms);
  const openings = findOpenings(rooms, cells);
  const cell = (x: number, z: number) => cells[z * NX + x];
  const lift = rooms.findIndex(room => room.kind === 'lift');
  const jail = rooms.findIndex(room => room.kind === 'jail');
  // What stands between two cells: nothing, a plain wall, one with windows, or the jail's.
  const between = (a: number, b: number) => a === b || (a === lift && b === -1) || (a === -1 && b === lift) ? 0
    : jail >= 0 && (a === jail || b === jail) ? 3 : (a >= 0 && rooms[a].windows && b === -1) || (b >= 0 && rooms[b].windows && a === -1) ? 2 : 1;
  const across = (x: number, z: number) => z > 0 && z < NZ && x >= 0 && x < NX ? between(cell(x, z - 1), cell(x, z)) : 0;
  const down = (x: number, z: number) => x > 0 && x < NX && z >= 0 && z < NZ ? between(cell(x - 1, z), cell(x, z)) : 0;

  let count = 0;
  const raise = (axis: 'x' | 'z', line: number, from: number, until: number, style2: number) => {
    const slab = (bottom: number, top: number, color: string, look?: Box['look'], from2 = from, until2 = until) => {
      const id = `f${floor}-wall-${++count}`;
      const [mid, length, y, h] = [(from2 + until2) / 2, until2 - from2, y0 + (bottom + top) / 2, top - bottom];
      const thick = look ? 0.06 : WALL;
      out.solids.push(axis === 'x' ? box(id, mid, y, line, length, h, thick, color, look) : box(id, line, y, mid, thick, h, length, color, look));
    };
    if (until - from < 0.001) return;
    const color = style2 === 3 ? '#8e3b36' : style.wall;
    // A skirting board along both faces, stopping just short of doorways.
    if (until - from > 0.1) {
      const [mid, length, thick] = [(from + until) / 2, until - from - 0.04, WALL + 0.03];
      const tint = style2 === 3 ? '#5c211d' : style.trim;
      out.decor.push(axis === 'x' ? box(`f${floor}-skirting-${count}`, mid, y0 + 0.06, line, length, 0.12, thick, tint) : box(`f${floor}-skirting-${count}`, line, y0 + 0.06, mid, thick, 0.12, length, tint));
    }
    if (style2 === 1) return slab(0, ROOM_H, color);
    slab(0, SILL, color);
    // Solid posts at both ends, so a door beside the glass has a frame to shut against.
    const POST = Math.min(0.12, (until - from) / 2);
    slab(SILL, HEAD, color, undefined, from, from + POST);
    slab(SILL, HEAD, color, undefined, until - POST, until);
    if (until - from > 2 * POST + 0.01) slab(SILL, HEAD, '#a9cfd8', 'glass', from + POST, until - POST);
    slab(HEAD, ROOM_H, color);
  };
  const above = (hole: Opening) => {
    const bottom = hole.door ? DOOR_HEIGHT : OPENING_H;
    const id = `f${floor}-over-${++count}`;
    const [y, h] = [y0 + (bottom + ROOM_H) / 2, ROOM_H - bottom];
    const color = hole.room === 'jail' ? '#8e3b36' : style.wall;
    out.solids.push(hole.axis === 'x' ? box(id, hole.center, y, hole.line, hole.width, h, WALL, color) : box(id, hole.line, y, hole.center, WALL, h, hole.width, color));
  };
  // Raises a stretch of wall, leaving out its doorways.
  const run = (axis: 'x' | 'z', line: number, from: number, until: number, style2: number) => {
    let start = from;
    for (const hole of openings.filter(entry => entry.axis === axis && entry.line === line && entry.center > from && entry.center < until)
      .sort((a, b) => a.center - b.center)) {
      raise(axis, line, start, hole.center - hole.width / 2, style2);
      start = hole.center + hole.width / 2;
    }
    raise(axis, line, start, until, style2);
  };
  // Walls along x cover every corner they reach, and walls along z stop at their faces, so none overlap.
  for (let z = 1; z < NZ; z++) for (let x = 0; x < NX;) {
    const kind = across(x, z);
    let end = x + 1;
    while (end < NX && across(end, z) === kind) end++;
    if (kind) {
      const first = x > 0 && !across(x - 1, z) ? WALL / 2 : 0;
      const last = end < NX && !across(end, z) ? WALL / 2 : 0;
      run('x', z * GRID, x * GRID - first, end * GRID + last, kind);
    }
    x = end;
  }
  const corner = (x: number, z: number) => across(x - 1, z) || across(x, z);
  for (let x = 1; x < NX; x++) for (let z = 0; z < NZ;) {
    const kind = down(x, z);
    let end = z + 1;
    while (end < NZ && down(x, end) === kind && !corner(x, end)) end++;
    if (kind) run('z', x * GRID, z * GRID + (corner(x, z) ? WALL / 2 : 0), end * GRID - (corner(x, end) ? WALL / 2 : 0), kind);
    z = end;
  }
  openings.forEach(above);

  for (const hole of openings) {
    const room = rooms.find(entry => entry.id === hole.room)!;
    const id = `f${floor}-${hole.room}-${hole.to}`;
    if (hole.door) {
      const spec = doorway({
        id: `${id}-door`, label: room.name, axis: hole.axis, floor: y0, width: hole.width, wallThickness: WALL,
        wallAt: hole.line - (hole.axis === 'x' ? PLAN_D : PLAN_W) / 2, center: hole.center - (hole.axis === 'x' ? PLAN_W : PLAN_D) / 2,
        inward: hole.inward, style: hole.width > 1.5 ? 'double' : 'single',
        color: room.kind === 'jail' ? '#b9483f' : room.kind === 'washroom' ? '#3f7f86' : style.door,
      });
      out.doors.push(spec);
      if (room.kind === 'jail') out.barriers.push(doorwayBarrier(spec, WALL));
    }
    if (hole.door) {
      // A frame round the door, and a light switch just inside the room.
      const trim = (part: string, along: number, length: number, bottom: number, top: number, across = 0, thick = WALL + 0.04, color = room.kind === 'jail' ? '#5c211d' : style.trim) => {
        const [y, h] = [y0 + (bottom + top) / 2, top - bottom];
        out.decor.push(hole.axis === 'x' ? box(`${id}-${part}`, along, y, hole.line + across, length, h, thick, color) : box(`${id}-${part}`, hole.line + across, y, along, thick, h, length, color));
      };
      for (const side of [-1, 1]) trim(`frame${side}`, hole.center + side * (hole.width / 2 + 0.035), 0.06, 0, DOOR_HEIGHT + 0.065);
      trim('frame-top', hole.center, hole.width, DOOR_HEIGHT + 0.005, DOOR_HEIGHT + 0.065);
      if (room.kind !== 'jail') trim('switch', hole.center - hole.width / 2 - 0.2, 0.09, 1.15, 1.28, hole.inward * (WALL / 2 + 0.008), 0.016, '#f1f0ea');
    }
    // A name beside every way in from a corridor.
    if (hole.to.length > 1 || room.kind === 'stairs') continue;
    const beside = hole.center + hole.width / 2 + 0.62;
    const face = hole.line - hole.inward * (WALL / 2 + 0.012);
    const washroom = room.kind === 'washroom';
    const [x, z] = hole.axis === 'x' ? [beside, face] : [face, beside];
    out.signs.push({
      id: `${id}-sign`, text: room.name, position: at(x, y0 + 1.72, z), width: 1, height: washroom ? 0.4 : 0.25,
      facing: hole.axis === 'x' ? { x: 0, z: -hole.inward } : { x: -hole.inward, z: 0 },
      color: room.kind === 'jail' ? '#a52c25' : washroom ? (/female/i.test(room.name) ? '#a03768' : '#25609b') : '#24313c',
    });
  }
  return openings;
}

// Splits a slab around a rectangular hole given in plan coordinates.
export function cutHole(slab: Box, [hx0, hz0, hx1, hz1]: Rect): Box[] {
  const { center: c, size } = slab;
  const hole = { x0: hx0 - PLAN_W / 2, x1: hx1 - PLAN_W / 2, z0: hz0 - PLAN_D / 2, z1: hz1 - PLAN_D / 2 };
  const [x0, x1, z0, z1] = [c.x - size.x / 2, c.x + size.x / 2, c.z - size.z / 2, c.z + size.z / 2];
  if (hole.x1 <= x0 || hole.x0 >= x1 || hole.z1 <= z0 || hole.z0 >= z1) return [slab];
  const piece = (suffix: string, ax: number, bx: number, az: number, bz: number): Box[] => bx - ax > 0.001 && bz - az > 0.001
    ? [{ ...slab, id: `${slab.id}${suffix}`, center: { x: (ax + bx) / 2, y: c.y, z: (az + bz) / 2 }, size: { x: bx - ax, y: size.y, z: bz - az } }] : [];
  const [mx0, mx1] = [Math.max(x0, hole.x0), Math.min(x1, hole.x1)];
  return [
    ...piece('w', x0, mx0, z0, z1), ...piece('e', mx1, x1, z0, z1),
    ...piece('n', mx0, mx1, z0, Math.max(z0, hole.z0)), ...piece('s', mx0, mx1, Math.min(z1, hole.z1), z1),
  ];
}
