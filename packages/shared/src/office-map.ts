import type { HuntMap } from './hunt.js';
import type { Box, MapDefinition, PlanDrawing, PlanMark, Vec3 } from './contracts.js';
import { LOCKER_COLORS, lockerCabinet, lockerGrid } from './lockers.js';
import type { LockerSpec } from './lockers.js';
import { DOOR_HEIGHT, doorway, doorwayBarrier } from './doors.js';
import type { DoorSpec } from './doors.js';
import { monitorDesk } from './cctv.js';
import { workstation } from './desks.js';
import { cameraMount } from './depth.js';
import type { CameraAnchor } from './depth.js';
import type { DeskSpec } from './desks.js';
import type { CctvMonitor } from './cctv.js';
import { elevatorShaft } from './elevators.js';
import type { ElevatorSpec } from './elevators.js';

const position = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Box =>
  ({ id, center: position(x, y, z), size: position(w, h, d), color });

// ---------- Heights: every floor, slab, wall and shaft takes its height from these ----------

const FLOORS = 3;
// From one floor to the next, and the thickness of the slab between them (its top is the floor you walk on).
const STOREY = 4;
const SLAB_T = 0.6;
// From a floor to the ceiling above it. Room walls are this tall, so rooms are enclosed unless they say otherwise.
export const CEILING_H = STOREY - SLAB_T;
const FLOOR_Y: Record<number, number> =
  Object.fromEntries(Array.from({ length: FLOORS }, (_, i) => [i + 1, i * STOREY]));
const BUILDING_H = FLOORS * STOREY;
const T = 0.4; // thickness of room walls
const SLAB = '#555b63';
// A doorway in a wall. Doorways with a label get a door that swings into the room, hinged on the `hinge` jamb.
type Door = { offset: number; width: number; label?: string; hinge?: 1 | -1 };
type Side = 'n' | 's' | 'e' | 'w';
// Single doors are 1.0 m wide: about 0.95 m clear when open, for a player 0.62 m wide.
const DOOR: Door = { offset: 0, width: 1 };
const SIDE_DOOR: Door = { offset: 1.1, width: 1.1 }; // lines up with an aisle between desk rows

// Every door in the tower. Filled in as rooms are built below.
// The first-floor jail, and the CCTV monitor on its west wall facing into the room.
const JAIL = { cx: -8.75, cz: 1, w: 9.5, d: 8 };
const JAIL_MONITOR: CctvMonitor = {
  id: 'jail-monitor', label: 'Jail security monitor', position: position(-12.85, 1.15, -0.5), facing: { x: 1, z: 0 },
};

const DOORS: DoorSpec[] = [];

// A straight wall with an optional doorway gap. A doorway with a door also gets a lintel above it.
function wallRun(id: string, axis: 'x' | 'z', fixed: number, center: number, length: number,
                 y0: number, color: string, door?: Door, inward: 1 | -1 = 1, height = CEILING_H): Box[] {
  const pieces: [number, number][] = door
    ? [[-length / 2, door.offset - door.width / 2], [door.offset + door.width / 2, length / 2]]
    : [[-length / 2, length / 2]];
  const walls = pieces.filter(([a, b]) => b - a > 0.05).map(([a, b], i) => {
    const mid = center + (a + b) / 2;
    const len = b - a;
    const y = y0 + height / 2;
    return axis === 'x'
      ? box(`${id}-${i}`, mid, y, fixed, len, height, T, color)
      : box(`${id}-${i}`, fixed, y, mid, T, height, len, color);
  });
  if (!door?.label) return walls;
  const at = center + door.offset;
  const lintelH = height - DOOR_HEIGHT;
  const y = y0 + DOOR_HEIGHT + lintelH / 2;
  walls.push(axis === 'x'
    ? box(`${id}-lintel`, at, y, fixed, door.width, lintelH, T, color)
    : box(`${id}-lintel`, fixed, y, at, T, lintelH, door.width, color));
  const spec = doorway({
    id: `${id}-door`, label: door.label, axis, wallAt: fixed, wallThickness: T, center: at, floor: y0,
    width: door.width, inward, hinge: door.hinge,
  });
  // The door's seals (spec.seals) cover the gaps round it while it is shut; they belong to the door, not the walls.
  DOORS.push(spec);
  return walls;
}

// Every room built with `room`, for the enclosure check in tests/room-walls.test.ts. `cx`, `cz`, `w` and `d` are the
// wall center lines, and `height` is how tall its walls are.
export type RoomShell = Readonly<{ id: string; cx: number; cz: number; w: number; d: number; floor: number; height: number }>;
export const ROOM_SHELLS: RoomShell[] = [];

// A rectangular room with doorways on any sides. Its walls reach the ceiling. Pass a lower `height` only for a space
// that is meant to be open above its walls. The north and south walls cover the corners and the other two fit between
// them, so corners are solid and no two walls overlap.
function room(id: string, cx: number, cz: number, w: number, d: number, y0: number, color: string,
              doors: Partial<Record<Side, Door>>, height = CEILING_H): Box[] {
  ROOM_SHELLS.push({ id, cx, cz, w, d, floor: y0, height });
  return [
    ...wallRun(`${id}-n`, 'x', cz - d / 2, cx, w + T, y0, color, doors.n, 1, height),
    ...wallRun(`${id}-s`, 'x', cz + d / 2, cx, w + T, y0, color, doors.s, -1, height),
    ...wallRun(`${id}-w`, 'z', cx - w / 2, cz, d - T, y0, color, doors.w, 1, height),
    ...wallRun(`${id}-e`, 'z', cx + w / 2, cz, d - T, y0, color, doors.e, -1, height),
  ];
}

// ---------- Rooms (number = floor * 100 + room number, room numbers start at 1 on each floor) ----------

type OfficeSpec = { number: number; cx: number; w: number };
const OFFICE_D = 8;
const OFFICE_CZ = -10;
const OFFICE_SPECS: OfficeSpec[] = [
  { number: 101, cx: -15, w: 8 },
  { number: 102, cx: -6, w: 8 },
  { number: 103, cx: 3, w: 8 },
  // 104 and 204 are 6 m wide, leaving the north-east corner (x 14.2 to 19.4) for the elevator bank.
  { number: 104, cx: 11, w: 6 },
  { number: 201, cx: -15, w: 8 },
  { number: 202, cx: -6, w: 8 },
  { number: 203, cx: 3, w: 8 },
  { number: 204, cx: 11, w: 6 },
];

// Floor 3: four big desk rooms in the middle. Both stair strips (|x| > 12.2) stay empty.
type DeskRoomSpec = { number: number; cx: number; cz: number; doors: Partial<Record<Side, Door>>; signSouth: boolean };
const DESK_W = 10.8;
const DESK_D = 11.6;
const DESK_SPECS: DeskRoomSpec[] = [
  { number: 301, cx: -6.6, cz: -7.9, doors: { s: DOOR, e: SIDE_DOOR }, signSouth: true },
  { number: 302, cx: 6.6, cz: -7.9, doors: { s: DOOR, w: SIDE_DOOR }, signSouth: true },
  { number: 303, cx: -6.6, cz: 6.1, doors: { n: DOOR, e: SIDE_DOOR }, signSouth: false },
  { number: 304, cx: 6.6, cz: 6.1, doors: { n: DOOR, w: SIDE_DOOR }, signSouth: false },
];

export type RoomInfo = { id: string; number: number; floor: number; sign: Vec3; facing: 1 | -1 };
function roomInfo(number: number, cx: number, cz: number, d: number, south: boolean): RoomInfo {
  const facing = south ? 1 : -1;
  const floor = Math.floor(number / 100);
  return {
    id: `r${number}`, number, floor, facing,
    sign: position(cx + 2.2, FLOOR_Y[floor] + 1.5, cz + facing * (d / 2 + T / 2 + 0.03)),
  };
}

// Every numbered room, with where its number sign hangs.
export const ROOMS: RoomInfo[] = [
  ...OFFICE_SPECS.map(s => roomInfo(s.number, s.cx, OFFICE_CZ, OFFICE_D, true)),
  ...DESK_SPECS.map(s => roomInfo(s.number, s.cx, s.cz, DESK_D, s.signSouth)),
];

// Every desk in the tower is a workstation a player can hide under, with its chair pulled up on the open side. Filled
// in as rooms are built below.
const DESKS: DeskSpec[] = [];
// Only drawn: the joints between each chair's seat and backrest.
const DESK_PARTS: Box[] = [];
function station(...args: Parameters<typeof workstation>): Box[] {
  const { desk, solids, drawn } = workstation(...args);
  DESKS.push(desk);
  DESK_PARTS.push(...drawn);
  return solids;
}

// Each office has one tall locker against its back wall, facing the door.
function officeLocker({ number, cx, w }: OfficeSpec, index: number) {
  const y0 = FLOOR_Y[Math.floor(number / 100)];
  const paint = LOCKER_COLORS[(5 + index) % LOCKER_COLORS.length];
  return lockerCabinet({
    id: `r${number}-locker`, label: `Room ${number} Locker`, tag: String(number),
    x: cx - (w / 2 - 1), bottom: y0, frontZ: OFFICE_CZ - 2.8, facing: 1,
    // No shelf: items rest on the floor, and a player can stand inside to hide.
    width: 0.8, height: 2, depth: 0.8, frame: paint, doorColor: paint,
  });
}
const OFFICE_LOCKERS = OFFICE_SPECS.map(officeLocker);

// A small office room: walls, south door, desk, locker, cabinet.
function officeRoom(spec: OfficeSpec): Box[] {
  const { number, cx, w } = spec;
  const id = `r${number}`;
  const y0 = FLOOR_Y[Math.floor(number / 100)];
  const inset = w / 2 - 1;
  return [
    ...room(id, cx, OFFICE_CZ, w, OFFICE_D, y0, '#b9a98a', { s: { ...DOOR, label: `Room ${number}` } }),
    // The desk faces the door with its chair behind it, toward the back wall, leaving the way in from the door clear.
    // Under it, a hider is screened from the door by the desk's front panel.
    ...station({ id: `${id}-desk`, label: `Room ${number} Desk`, x: cx, floor: y0, z: OFFICE_CZ - 1.5, width: 2, depth: 1, facing: -1 }),
    ...OFFICE_LOCKERS[OFFICE_SPECS.indexOf(spec)].solids,
    box(`${id}-cabinet`, cx + inset, y0 + 0.9, OFFICE_CZ - 3.3, 1, 1.8, 0.6, '#6d7b8a'),
  ];
}

// A big room with 12 workstations (4 columns x 3 rows), every chair on the south side of its desk. Desks are 1.7 m
// wide, room for a hider lying under one, with 0.9 m aisles between columns; the middle aisle lines up with the main
// door. The first row stays clear of a north door swinging in (it reaches 1 m into the room), each row's chairs leave
// at least 1.6 m to the next row, and the side door opens into the aisle between the second row's chairs and the third
// row (z from cz + 0.55 to cz + 1.65).
const DESK_ROWS = [-4.0, -0.7, 2.9];
function deskRoom({ number, cx, cz, doors }: DeskRoomSpec): Box[] {
  const id = `r${number}`;
  const y0 = FLOOR_Y[Math.floor(number / 100)];
  const desks: Box[] = [];
  DESK_ROWS.forEach((dz, row) => {
    for (let col = 0; col < 4; col++) {
      const n = row * 4 + col + 1;
      desks.push(...station({
        id: `${id}-desk-${n}`, label: `Room ${number} Desk ${n}`,
        x: cx + (col - 1.5) * 2.6, floor: y0, z: cz + dz, width: 1.7, depth: 1, facing: 1,
      }));
    }
  });
  const labelled = Object.fromEntries(Object.entries(doors).map(([side, door]) =>
    [side, { ...door, label: door === SIDE_DOOR ? `Room ${number} (side)` : `Room ${number}` }]));
  return [...room(id, cx, cz, DESK_W, DESK_D, y0, '#a9b98a', labelled), ...desks];
}

// Open-plan desks in a grid, each with its chair on the south side.
const deskGrid = (prefix: string, floor: number, y0: number, xs: number[], zs: number[]): Box[] =>
  xs.flatMap((x, i) => zs.flatMap((z, j) => station({
    id: `${prefix}-${i + 1}-${j + 1}`, label: `Floor ${floor} Desk ${j * xs.length + i + 1}`,
    x, floor: y0, z, width: 2, depth: 1, facing: 1,
  })));

// ---------- Stairs, floors, railings ----------
//
// West side (the east side is a mirror image):
//   Stair A  x = -17.4  floor 1 -> 2, starts at z = 9.6 and climbs NORTH, tops out at z = -2.4
//   Stair B  x = -14.4  floor 2 -> 3, starts at z = -2.4 (right beside A's top) and climbs SOUTH, tops out at z = 9.6
// Each stair is 3.0 wide, 20 steps of 0.2 rise and 0.6 depth.

const SW = 3;
function stairs(id: string, x: number, baseY: number, zStart: number, dir: 1 | -1, color: string): Box[] {
  return Array.from({ length: 20 }, (_, i) => {
    const h = (i + 1) * 0.2;
    return box(`${id}-step-${i + 1}`, x, baseY + h / 2, zStart + dir * (i + 0.5) * 0.6, SW, h, 0.6, color);
  });
}

// Floor 2 slab with a hole above each stair A.
function floorTwoSlab(): Box[] {
  const y = FLOOR_Y[2] - SLAB_T / 2;
  return [
    box('f2-slab-mid', 0, y, 0, 31.8, SLAB_T, 30, SLAB),
    ...[-1, 1].flatMap(s => {
      const n = s < 0 ? 'w' : 'e';
      return [
        box(`f2-slab-${n}-edge`, s * 19.45, y, 0, 1.1, SLAB_T, 30, SLAB),
        box(`f2-slab-${n}-north`, s * 17.4, y, -8.7, SW, SLAB_T, 12.6, SLAB),
        box(`f2-slab-${n}-south`, s * 17.4, y, 12.5, SW, SLAB_T, 5, SLAB),
      ];
    }),
  ];
}

// Floor 3 slab with a hole above each stair B (z from 1.2 to 9.6).
function floorThreeSlab(): Box[] {
  const y = FLOOR_Y[3] - SLAB_T / 2;
  return [
    box('f3-slab-mid', 0, y, 0, 25.8, SLAB_T, 30, SLAB),
    ...[-1, 1].flatMap(s => {
      const n = s < 0 ? 'w' : 'e';
      return [
        box(`f3-slab-${n}-outer`, s * 17.95, y, 0, 4.1, SLAB_T, 30, SLAB),
        box(`f3-slab-${n}-north`, s * 14.4, y, -6.9, SW, SLAB_T, 16.2, SLAB),
        box(`f3-slab-${n}-south`, s * 14.4, y, 12.3, SW, SLAB_T, 5.4, SLAB),
      ];
    }),
  ];
}

// The roof: floor 3's ceiling. It fits inside the outer walls.
const roof = () => box('roof', 0, BUILDING_H - SLAB_T / 2, 0, 38.8, SLAB_T, 28.8, SLAB);

// Railings around the stair A holes on floor 2 (the north end stays open so you can step off).
function railsFloorTwo(): Box[] {
  const rail = (id: string, x: number, z: number, w: number, d: number) =>
    box(id, x, 4.5, z, w, 1, d, '#c9a227');
  return [-1, 1].flatMap(s => {
    const n = s < 0 ? 'w' : 'e';
    return [
      rail(`f2-rail-${n}-edge`, s * 18.9, 3.8, 0.15, 12.4),
      rail(`f2-rail-${n}-south`, s * 17.4, 10, SW, 0.15),
    ];
  });
}

// Railings around the stair B holes on floor 3 (the south end stays open so you can step off).
function railsFloorThree(): Box[] {
  const rail = (id: string, x: number, z: number, w: number, d: number) =>
    box(id, x, 8.5, z, w, 1, d, '#c9a227');
  return [-1, 1].flatMap(s => {
    const n = s < 0 ? 'w' : 'e';
    return [
      rail(`f3-rail-${n}-outer`, s * 15.9, 5.4, 0.15, 8.4),
      rail(`f3-rail-${n}-inner`, s * 12.9, 5.4, 0.15, 8.4),
      rail(`f3-rail-${n}-north`, s * 14.4, 1.2, SW, 0.15),
    ];
  });
}

// ---------- Elevators ----------
//
// Two cars side by side in the north-east corner, doors facing south onto a small lobby on every floor.
// Each shaft runs from a shallow pit under floor 1 to floor 3's ceiling. The slabs and the roof have a hole over the
// shafts, so the only ways in are the landing doorways.

const ELEVATOR_FLOORS = [1, 2, 3].map(floor => ({ label: String(floor), y: FLOOR_Y[floor] }));
const elevator = (id: string, label: string, x: number): ElevatorSpec =>
  ({ id, label, x, z: -13.1, width: 2.2, depth: 2.2, facing: 1, floors: ELEVATOR_FLOORS });
export const ELEVATORS: readonly ElevatorSpec[] = [
  elevator('elevator-left', 'Left Elevator', 15.6),
  elevator('elevator-right', 'Right Elevator', 18.2),
];
const SHAFT_BOTTOM = -0.6;
const SHAFT_TOP = FLOOR_Y[FLOORS] + CEILING_H;
// Everything the shafts and their landing walls cover, which no floor slab may cross.
const SHAFT_HOLE = { x0: 14.2, x1: 19.4, z0: -14.4, z1: -11.6 };

// Splits a slab into the pieces around a rectangular hole (in x and z). A slab the hole misses is kept whole.
function cutHole(slab: Box, hole: typeof SHAFT_HOLE): Box[] {
  const { center: c, size } = slab;
  const [x0, x1, z0, z1] = [c.x - size.x / 2, c.x + size.x / 2, c.z - size.z / 2, c.z + size.z / 2];
  if (hole.x1 <= x0 || hole.x0 >= x1 || hole.z1 <= z0 || hole.z0 >= z1) return [slab];
  const piece = (suffix: string, ax: number, bx: number, az: number, bz: number): Box[] =>
    bx - ax > 0.01 && bz - az > 0.01
      ? [box(`${slab.id}-${suffix}`, (ax + bx) / 2, c.y, (az + bz) / 2, bx - ax, size.y, bz - az, slab.color)]
      : [];
  const [mx0, mx1] = [Math.max(x0, hole.x0), Math.min(x1, hole.x1)];
  return [
    ...piece('w', x0, mx0, z0, z1),
    ...piece('e', mx1, x1, z0, z1),
    ...piece('n', mx0, mx1, z0, Math.max(z0, hole.z0)),
    ...piece('s', mx0, mx1, Math.min(z1, hole.z1), z1),
  ];
}
const isSlab = (solid: Box) => solid.id === 'floor-1' || solid.id === 'roof' || solid.id.startsWith('f2-slab') || solid.id.startsWith('f3-slab');
const withShaftHoles = (solids: Box[]) => solids.flatMap(solid => isSlab(solid) ? cutHole(solid, SHAFT_HOLE) : [solid]);

// ---------- Lockers ----------

// The locker room wall: 18 columns x 5 rows of small lockers (1 = top-left, numbers go top to bottom, then left to right).
const LOCKER_WALL = lockerGrid({
  id: 'locker', x: 0, bottom: 4, frontZ: 12.5, facing: -1,
  cols: 18, rows: 5, cellWidth: 0.8, cellHeight: 0.4, depth: 0.8, frame: '#d8d0bd',
  doorColor: (col, row) => LOCKER_COLORS[(col + row * 2) % LOCKER_COLORS.length],
});

// Every interactive locker in the tower.
export const LOCKERS: readonly LockerSpec[] = [...LOCKER_WALL.lockers, ...OFFICE_LOCKERS.map(entry => entry.locker)];

// ---------- The map ----------

// In switching order: Camera 01 to Camera 04. Each hangs from the ceiling, just below it.
const CAMERAS: CameraAnchor[] = [
  { id: 'cam-lobby', label: 'Ground Floor Lobby', position: position(9, 3.1, 14.1), lookAt: position(-3, 0.5, 6.5), fov: 75 },
  { id: 'cam-corridor', label: 'Ground Floor Corridor', position: position(19.1, 3, -4.5), lookAt: position(-12, 0.8, -4.5), fov: 60 },
  { id: 'cam-floor2', label: 'Second Floor Hall', position: position(15, 7, -5.3), lookAt: position(-4, 4.3, 6), fov: 70 },
  { id: 'cam-floor3', label: 'Third Floor Aisle', position: position(0, 10.8, -14.1), lookAt: position(0, 8.3, 8), fov: 65 },
];

export const OFFICE_MAP: MapDefinition = {
  // The original tower, kept for testing features. The main map is in tower/.
  id: 'office-tower-test',
  name: 'Test Map',
  solids: withShaftHoles([
    // Ground floor and outer shell (as tall as all its floors)
    box('floor-1', 0, -SLAB_T / 2, 0, 40, SLAB_T, 30, SLAB),
    box('outer-north', 0, BUILDING_H / 2, -14.7, 40, BUILDING_H, 0.6, '#8a8f98'),
    box('outer-south', 0, BUILDING_H / 2, 14.7, 40, BUILDING_H, 0.6, '#8a8f98'),
    box('outer-west', -19.7, BUILDING_H / 2, 0, 0.6, BUILDING_H, 29.4, '#8a8f98'),
    box('outer-east', 19.7, BUILDING_H / 2, 0, 0.6, BUILDING_H, 29.4, '#8a8f98'),

    // Floors 2 and 3 slabs and the roof, then the switchback stairs on both sides
    ...floorTwoSlab(),
    ...floorThreeSlab(),
    roof(),
    ...stairs('stair-w', -17.4, 0, 9.6, -1, '#9aa5b1'),
    ...stairs('stair-e', 17.4, 0, 9.6, -1, '#9aa5b1'),
    ...stairs('stair2-w', -14.4, 4, -2.4, 1, '#b8c2cd'),
    ...stairs('stair2-e', 14.4, 4, -2.4, 1, '#b8c2cd'),
    ...railsFloorTwo(),
    ...railsFloorThree(),

    // Floor 1: rooms 101-104
    ...OFFICE_SPECS.slice(0, 4).flatMap(officeRoom),

    // Floor 1: jail with three approaches (north, south, east). 9.5 x 8 m: the west wall sits 2.2 m from the stairs and
    // the south wall 1 m further out than before, while the doors stay on the same lines (x = -8 and z = 0.5).
    ...room('jail', JAIL.cx, JAIL.cz, JAIL.w, JAIL.d, 0, '#6b6f76', {
      n: { ...DOOR, offset: -8 - JAIL.cx, label: 'Jail (north)' },
      s: { ...DOOR, offset: -8 - JAIL.cx, label: 'Jail (south)' },
      e: { ...DOOR, offset: 0.5 - JAIL.cz, label: 'Jail (east)' },
    }),
    box('jail-bench', -9.5, 0.25, 0.5, 0.6, 0.5, 3, '#7d6b57'),
    // Security corner on the west wall: the CCTV monitor's desk and an equipment rack beside it.
    monitorDesk(JAIL_MONITOR),
    box('jail-rack', -12.95, 0.9, -2.2, 0.6, 1.8, 0.6, '#30343a'),

    // Floor 1: open-plan desks
    ...deskGrid('f1-desk', 1, 0, [6, 9.5], [-1.5, 1.5]),

    // Floor 1: three exit doors (east, west, south)
    box('exit-a-door', 19.2, 1.2, -4.2, 0.2, 2.4, 2.6, '#2ecc71'),
    box('exit-b-door', -19.2, 1.2, -4.2, 0.2, 2.4, 2.6, '#2ecc71'),
    box('exit-c-door', 0, 1.2, 14.2, 2.6, 2.4, 0.2, '#2ecc71'),

    // Floor 2: rooms 201-204
    ...OFFICE_SPECS.slice(4).flatMap(officeRoom),

    // Floor 2: open-plan desks and the colored locker room
    ...deskGrid('f2-desk', 2, 4, [-6, -2, 2, 6], [-1.5, 2]),
    ...room('locker-room', 0, 10, 16, 7, 4, '#9aa5b1', {
      n: { ...DOOR, label: 'Locker Room (north)' }, e: { ...DOOR, label: 'Locker Room (east)' },
    }),
    ...LOCKER_WALL.solids,

    // Floor 3: four big rooms (301-304), 12 workstations each
    ...DESK_SPECS.flatMap(deskRoom),

    // The elevator bank: two shafts with landing walls and doorways on every floor
    ...ELEVATORS.flatMap(spec => elevatorShaft(spec, SHAFT_BOTTOM, SHAFT_TOP)),
  ]),
  spawns: [
    position(-5, 0.06, 7), position(-2.7, 0.06, 7), position(-0.4, 0.06, 7),
    position(1.9, 0.06, 7), position(4.2, 0.06, 7), position(6, 0.06, 7),
  ],
  depth: {
    stations: [
      { id: 'office-word', game: 'word', position: position(-2.7, 1, 8.4) },
      { id: 'office-mines', game: 'mines', position: position(1.9, 1, 8.4) },
    ],
    cameras: CAMERAS,
    monitors: [JAIL_MONITOR],
  },
  // After the solids, which fill DESK_PARTS.
  decor: [...DESK_PARTS, ...CAMERAS.flatMap(camera => cameraMount(camera, FLOOR_Y[Math.floor(camera.position.y / STOREY) + 1] + CEILING_H))],
  lockers: LOCKERS,
  doors: DOORS,
  elevators: ELEVATORS,
  desks: DESKS,
  // Jailed hiders cannot pass the jail's doorways, open or shut.
  barriers: DOORS.filter(door => door.id.startsWith('jail-')).map(door => doorwayBarrier(door, T)),
  interactions: [
    { id: 'lobby-beacon', label: 'Training beacon', position: position(-2.7, 0.85, 3.6), kind: 'toggle' },
  ],
};

export const OFFICE_HUNT_MAP: HuntMap = {
  ...OFFICE_MAP,
  seekerSpawns: [-14, -11, -9, -6, -12.5].map(x => position(x, 0.06, 9)),
  jailSpawn: position(-8, 0.06, 0.5),
  // Beside the jail's south door, clear of its swing: the door opens outward when pushed from inside the jail.
  rescue: position(-9.3, 1, 5.7),
  release: position(-8, 0.06, 6.5),
  locker: position(0, 5, 11.5),
  itemSpawns: [
    { id: 'office-pass-1', position: position(-2, 1, 5) },
    { id: 'office-pass-2', position: position(4, 1, 9) },
    { id: 'office-pass-3', position: position(13, 1, 7) },
    { id: 'office-pass-4', position: position(0, 1, -4) },
    { id: 'office-pass-5', position: position(3, 5, 5) },
    { id: 'office-pass-6', position: position(-3, 5, 10) },
  ],
  exits: [
    { id: 'east', position: position(18.1, 1, -4.2) },
    { id: 'west', position: position(-18.1, 1, -4.2) },
    { id: 'south', position: position(0, 1, 13.1) },
  ],
};

// ---------- Floor plans, for the menu's map screen ----------
//
// Made from the rooms, doors, stairs, lockers, cameras and exits above, in plan metres from the north-west corner.

const PLAN_SIZE = { x: 40, z: 30 };
const planRect = (x0: number, z0: number, x1: number, z1: number): [number, number, number, number] =>
  [x0 + PLAN_SIZE.x / 2, z0 + PLAN_SIZE.z / 2, x1 + PLAN_SIZE.x / 2, z1 + PLAN_SIZE.z / 2];
const SHELL_LOOK: Record<string, { name: string; kind: string }> = { jail: { name: 'Jail', kind: 'jail' }, 'locker-room': { name: 'Locker Room', kind: 'locker' } };
// The stairs on each floor, from `near` to `far` out from the middle: up from floor 1, both flights on floor 2, down from 3.
const PLAN_STAIRS = [[15.9, 18.9], [12.9, 18.9], [12.9, 15.9]];
// Desks out in the open.
const PLAN_DESKS = [planRect(4.8, -2.3, 10.7, 2.9), planRect(-7.2, -2.3, 7.2, 3.4)];

export const OFFICE_FLOOR_PLANS: readonly PlanDrawing[] = PLAN_STAIRS.map(([near, far], index) => {
  const y0 = FLOOR_Y[index + 1];
  const here = ({ y }: Vec3) => y > y0 - 0.5 && y < y0 + STOREY - 0.5;
  const mark = (kind: PlanMark['kind'], { x, z }: Vec3): PlanMark => ({ kind, x: x + PLAN_SIZE.x / 2, z: z + PLAN_SIZE.z / 2 });
  return {
    level: String(index + 1),
    title: `Floor ${index + 1}`,
    size: PLAN_SIZE,
    rooms: [
      ...PLAN_DESKS.slice(index, index + 1).map(rect => ({ name: 'Open Desks', kind: 'open', rect, open: true })),
      ...ROOM_SHELLS.filter(({ floor }) => floor === y0).map(({ id, cx, cz, w, d }) => ({
        ...(SHELL_LOOK[id] ?? { name: `Room ${id.slice(1)}`, kind: 'office' }), rect: planRect(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2),
      })),
      { name: 'West Stairs', kind: 'stairs', rect: planRect(-far, -2.4, -near, 9.6) },
      { name: 'East Stairs', kind: 'stairs', rect: planRect(near, -2.4, far, 9.6) },
      { name: 'Elevators', kind: 'lift', rect: planRect(SHAFT_HOLE.x0, SHAFT_HOLE.z0, SHAFT_HOLE.x1, SHAFT_HOLE.z1) },
    ],
    // A room's north and south doors are in walls along x, its east and west ones in walls along z (see `room`).
    ways: DOORS.filter(({ center }) => here(center)).map(({ id, center, width }) => {
      const { x, z } = mark('here', center);
      return /-[ns]-door$/.test(id) ? { axis: 'x', line: z, center: x, width, door: true } : { axis: 'z', line: x, center: z, width, door: true };
    }),
    marks: [
      ...LOCKERS.filter(({ hideable, front }) => hideable && here(front)).map(({ front }) => mark('locker', front)),
      ...CAMERAS.filter(({ position: at }) => here(at)).map(({ position: at }) => mark('camera', at)),
      ...OFFICE_HUNT_MAP.exits.filter(({ position: at }) => here(at)).map(({ position: at }) => mark('exit', at)),
    ],
  };
});
