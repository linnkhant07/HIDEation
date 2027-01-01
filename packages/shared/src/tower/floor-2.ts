import type { CameraAnchor } from '../depth.js';
import { at, floorY } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES } from './names.js';

// ---------- Floor 2: the open field. Big open work halls, with the meeting rooms and washrooms as islands to circle ----------

const room = (id: keyof typeof NAMES, kind: RoomKind, rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors.split(' '), windows });

export const FLOOR_2_ROOMS: readonly RoomPlan[] = [
  room('openNorth', 'open', [0, 0, 20, 9], 'e s', true),
  room('filing', 'store', [0, 9, 7, 18], 'e quiet'),
  room('printHub', 'technical', [23, 0, 27, 13], 'w e s'),
  room('quiet', 'office', [7, 12, 13, 18], 'n s locker2A'),
  room('locker2A', 'locker', [13, 12, 20, 18], 'n e s'),
  room('meeting2A', 'meeting', [27, 16, 34, 21], 'n w e meeting2B', true),
  room('meeting2B', 'meeting', [27, 21, 34, 26], 'w e s', true),
  room('breakout', 'lounge', [43, 0, 52, 10], 'w s manager'),
  room('manager', 'office', [52, 0, 60, 8], 'locker2B'),
  room('locker2B', 'locker', [52, 8, 60, 16], 'w'),
  room('team', 'office', [37, 13, 46, 19], 'n w e project', true),
  room('project', 'office', [37, 19, 46, 25], 'w e s', true),
  room('privateOffice', 'office', [0, 23, 8, 31], 'cubicleHall breakKitchen'),
  room('cubicleHall', 'open', [8, 22, 24, 32], 'n e sales'),
  room('breakKitchen', 'lounge', [0, 31, 8, 40], 'sales'),
  room('sales', 'open', [8, 32, 24, 40], 'e', true),
  room('female2', 'washroom', [28, 30, 37, 35], 'w e'),
  room('male2', 'washroom', [28, 35, 37, 40], 'w e'),
  room('openSouth', 'open', [40, 28, 49, 40], 'n w records', true),
  room('records', 'store', [49, 28, 60, 40], 'n payroll'),
  room('payroll', 'office', [52, 21, 60, 28], 'w'),
];

const camera = (id: string, label: string, from: [number, number], to: [number, number], fov: number): CameraAnchor =>
  ({ id: `tower-cam-2-${id}`, label: `Floor 2 ${label}`, position: at(from[0], floorY(2) + 3, from[1]), lookAt: at(to[0], floorY(2) + 0.5, to[1]), fov });
export const FLOOR_2_CAMERAS: readonly CameraAnchor[] = [
  camera('lobby', 'Elevator Lobby', [33.5, 3.5], [29, 13], 75),
  camera('south-street', 'South Street', [24.5, 39.5], [26, 25], 65),
  camera('east-stairs', 'East Stairs', [51.5, 27.5], [47.5, 18], 75),
  camera('west-stairs', 'West Stairs', [8.5, 18.5], [22, 20.5], 65),
  camera('open-north', 'Open Plan North', [0.5, 0.5], [13, 5.5], 75),
  camera('cubicle-hall', 'Cubicle Hall', [8.5, 31.5], [19, 25], 75),
];

export function furnishFloor2(out: Parts) {
  const f = furnish(2, out, { detail: true });
  const { desk, locker, smallLockers } = f;

  // Open plan north: two islands of six desks, with a planter wall between them and a soft corner by the corridor.
  for (const x of [3, 5.1, 7.2, 11.6, 13.7, 15.8]) { desk(NAMES.openNorth, x, 2.2, -1); desk(NAMES.openNorth, x, 3.3, 1); }
  f.planter(9.4, 2.75, 2.4, 'z');
  f.planter(4.6, 6.7, 2.4, 'x');
  f.meeting(8.8, 6.6, 1.6, 0.9, 2, '#c2a06c');
  f.cabinet(0.3, 6.6, 0.5, 1.8, 1.3, undefined, { room: NAMES.openNorth, front: 'e' });
  f.copier(17, 8.45);
  f.cooler(10.8, 8.6);
  f.plant(19.4, 0.6);
  f.bins(1.6, 8.6, 'x');
  f.hanging(5.1, 2.75, 'TEAM BLUE', 'x');
  f.hanging(13.7, 2.75, 'TEAM GREEN', 'x');

  // Filing room: shelves with aisles, and a long row of cabinets.
  for (const x of [1.6, 3.5]) f.shelves(x, 14.2, 4, 'z');
  locker(0.8, 9.15, 1);
  locker(2.4, 9.15, 1);
  f.cabinet(6.6, 12.4, 0.5, 1.2, 1.3, undefined, { room: NAMES.filing, front: 'w' });
  f.cabinet(3, 17.6, 2.4, 0.5, 1.3, undefined, { room: NAMES.filing, front: 'n' });
  f.crate(6.3, 17.3, 0.8, 0.9);

  // Print and copy hub.
  locker(24.2, 0, 1);
  f.copier(26.45, 1.4);
  f.copier(26.45, 2.5);
  desk(NAMES.printHub, 26, 5.4, -1);
  f.shelves(23.43, 10, 2, 'z', 1.8);
  f.crate(26.4, 10, 0.8, 0.9);
  f.crate(26.5, 11, 0.6, 0.6);
  f.bins(23.4, 3.2, 'z');

  // Quiet office.
  desk(NAMES.quiet, 11.7, 13.1, 1);
  desk(NAMES.quiet, 8.4, 17, -1);
  locker(12.3, 17.85, -1);
  f.plant(7.5, 12.6);

  // Locker room 2A: 120 small lockers, in four banks along the walls and two short islands between the doors. No tall
  // lockers.
  for (const x of [14.4, 18.45]) { smallLockers('A', x, 12.15, 1, 4); smallLockers('A', x, 17.85, -1, 4); }
  for (const x of [15.1, 17.9]) for (const facing of [-1, 1] as const) smallLockers('A', x, 15, facing, 2);

  // The island of meeting rooms.
  f.meeting(30.5, 18.5, 3, 1.1, 3);
  f.board(32.6, 20.85, 's', 1.6, '#8fb9c9', 'glow');
  f.sideboard(33, 16.45, 1.4, 0.45, 0.8, '#8a6a48', { room: NAMES.meeting2A, front: 's' });
  f.plant(27.5, 20.5);
  f.meeting(30.5, 23.5, 2.4, 1.1, 2, '#6b4a32');
  f.board(28.5, 21.15, 'n', 1.8);
  locker(33.4, 21.15, 1);
  f.sideboard(28.6, 25.55, 1.6, 0.45, 0.8, '#8a6a48', { room: NAMES.meeting2B, front: 'n' });

  // Breakout lounge: sofas round a rug, a snack bar and a high table.
  f.sofa(46.4, 3, 2.4, 'n', '#7a5a8a');
  f.sofa(46.4, 6, 2.4, 's', '#4f7a6a');
  f.table(46.4, 4.5, 1.1, 0.6, '#8a6a48', 0.42);
  f.rug(46.4, 4.5, 3.4, 3.6, '#b98a4f');
  f.kitchen(49.4, 0.35, 2.8, 0.7, 0.9, '#b7a68d', { room: NAMES.breakout, front: 's' });
  f.cupboard(49, 0.18, 0.8, 0.36, 0.65, '#cdbb9c', { room: NAMES.breakout, front: 's', bottom: 1.55, rows: 1 });
  f.drawn('counter-top', 49.4, 0.36, 2.84, 0.74, 0.9, 0.94, '#4f5358');
  f.drawn('kettle', 48.4, 0.35, 0.22, 0.22, 0.94, 1.2, '#b5483c');
  for (let i = 0; i < 4; i++) f.drawn('jar', 49.9 + i * 0.2, 0.25, 0.13, 0.13, 0.94, 1.16, ['#c79a2b', '#b5653f', '#3d8a57', '#e1dccd'][i]);
  f.meeting(50, 7, 1.4, 0.9, 2, '#c2a06c');
  locker(43.8, 0, 1);
  f.planter(43.5, 8.2, 1.8, 'z');
  f.solid('pouf', 45, 8.6, 0.7, 0.7, 0.42, '#c79a2b');
  f.solid('pouf', 46, 9, 0.7, 0.7, 0.42, '#b5483c');
  for (const [x, z, c] of [[45, 8.6, '#e0b85a'], [46, 9, '#cc6a5c']] as const) { f.drawn('pouf-top', x, z, 0.6, 0.6, 0.42, 0.46, c); f.drawn('pouf-button', x, z, 0.07, 0.07, 0.46, 0.475, '#6b4a32'); f.drawn('pouf-band', x, z, 0.712, 0.712, 0.08, 0.11, '#6b4a32'); }
  f.plant(51.4, 9.4);

  // Manager office.
  desk(NAMES.manager, 57.2, 2.6, -1, { width: 2, color: '#6b4a32', screens: 2 });
  desk(NAMES.manager, 54.2, 1.1, 1, { color: '#6b4a32' });
  locker(59.4, 7.85, -1);
  f.sofa(53.6, 7.4, 1.8, 's');
  f.rug(57.2, 4.7, 3.2, 2, '#5b6f86');
  f.shelves(59.7, 4.8, 1.5, 'z', 2.1, '#6b4a32', { room: NAMES.manager, front: 'w' });
  f.plant(59.5, 0.5);

  // Locker room 2B: 120 small lockers along the north and south walls and on a short island, with a bench. No tall lockers.
  for (const x of [53.7, 58.3]) smallLockers('B', x, 8.15, 1, 4);
  smallLockers('B', 56, 15.85, -1, 12);
  for (const facing of [-1, 1] as const) smallLockers('B', 56, 12.1, facing, 2);
  f.solid('bench', 58.6, 12.1, 1.6, 0.4, 0.45, '#a9784a');

  // Team room and project room.
  for (const x of [39.4, 43.8]) { desk(NAMES.team, x, 15.4, -1); desk(NAMES.team, x, 16.5, 1); }
  locker(37.8, 18.85, -1);
  f.cabinet(44.4, 13.45, 1.6, 0.5, 1, undefined, { room: NAMES.team, front: 's' });
  f.board(44, 18.85, 's', 2.2);
  f.plant(45.5, 18.5);
  f.notes(44, 18.85, 's');
  desk(NAMES.project, 39.4, 20.7, 1);
  desk(NAMES.project, 43.9, 20.7, 1);
  desk(NAMES.project, 43.9, 24, -1);
  locker(38.1, 24.85, -1);
  f.board(39.2, 19.15, 'n', 1.8);
  f.notes(39.2, 19.15, 'n');

  // Private office.
  desk(NAMES.privateOffice, 2.8, 25, 1, { width: 2, color: '#6b4a32', screens: 2 });
  desk(NAMES.privateOffice, 1.6, 28.8, -1);
  locker(7.2, 23.15, 1);
  f.cabinet(6.2, 30.6, 1.4, 0.5, 1.3, undefined, { room: NAMES.privateOffice, front: 'n' });
  f.rug(3.2, 26.9, 3, 1.4, '#7d4b44');
  f.plant(0.5, 23.6);

  // Cubicle hall: sixteen desks in four blocks with cloth screens, and crossing aisles between them.
  for (const [x0, tint] of [[10.2, '#7590a0'], [19.7, '#8aa07a']] as const) for (const z of [23.9, 29]) {
    for (const x of [x0, x0 + 2.1]) { desk(NAMES.cubicleHall, x, z, -1); desk(NAMES.cubicleHall, x, z + 1.1, 1); }
    f.screen(x0 + 1.05, z + 0.55, 2.2, 'z', 1.5, tint);
    f.pinned(x0 + 1.05, z + 0.55);
  }
  f.planter(16, 27, 2.2, 'x');
  f.cabinet(13.75, 31.6, 1, 0.5, 1.3, undefined, { room: NAMES.cubicleHall, front: 'n' });
  f.copier(23.4, 22.6);
  f.hanging(11.2, 24.45, 'A', 'x', 0.5);
  f.hanging(20.7, 24.45, 'B', 'x', 0.5);
  f.hanging(11.2, 29.55, 'C', 'x', 0.5);
  f.hanging(20.7, 29.55, 'D', 'x', 0.5);

  // Break kitchen.
  f.kitchen(0.35, 35, 0.7, 4.6, 0.9, '#b7a68d', { room: NAMES.breakKitchen, front: 'e', title: 'Counter' });
  f.cupboard(0.18, 34, 0.36, 0.8, 0.65, '#cdbb9c', { room: NAMES.breakKitchen, front: 'e', bottom: 1.55, rows: 1 });
  f.drawn('counter-top', 0.36, 35, 0.74, 4.64, 0.9, 0.94, '#4f5358');
  f.drawn('kettle', 0.35, 33.4, 0.22, 0.22, 0.94, 1.2, '#2f6f9f');
  f.drawn('microwave', 0.35, 34.2, 0.4, 0.55, 0.94, 1.26, '#2c3237');
  f.drawn('sink', 0.36, 35.6, 0.42, 0.55, 0.935, 0.95, '#8f9ba0');
  f.drawn('tap', 0.14, 35.6, 0.05, 0.05, 0.94, 1.2, '#7d868b');
  for (let i = 0; i < 4; i++) f.drawn('mug', 0.3, 36.3 + i * 0.16, 0.08, 0.08, 0.94, 1.04, ['#c79a2b', '#f2efe6', '#b5483c', '#3d8a57'][i]);
  f.fridge(0.4, 38, 0.75, 0.75, 1.9, { room: NAMES.breakKitchen, front: 'e' });
  f.meeting(3.9, 35.4, 1.7, 0.9, 2, '#c2a06c');
  locker(7.2, 31.15, 1);
  f.sofa(4.6, 39.5, 2.4, 's', '#7a5a4a');
  f.cooler(7.6, 38.3);
  f.bins(1.6, 31.4, 'x');
  f.plant(7.5, 39.4);

  // Sales floor.
  for (const x of [11, 13.1, 18.9, 21]) { desk(NAMES.sales, x, 34.6, -1); desk(NAMES.sales, x, 35.7, 1); }
  for (const x of [14.9, 17.1]) desk(NAMES.sales, x, 38.8, -1);
  f.screen(12.05, 35.15, 2.2, 'z', 1.5, '#b5805a');
  f.screen(19.95, 35.15, 2.2, 'z', 1.5, '#b5805a');
  f.pinned(12.05, 35.15);
  f.pinned(19.95, 35.15);
  locker(9, 32.15, 1);
  f.cabinet(10.2, 39.6, 1.6, 0.5, 1.3, undefined, { room: NAMES.sales, front: 'n' });
  f.cabinet(22.4, 39.6, 1.6, 0.5, 1.3, undefined, { room: NAMES.sales, front: 'n' });
  f.board(20.6, 32.15, 'n', 2.6, '#8fb9c9', 'glow');
  f.plant(23.4, 32.6);
  f.hanging(12.05, 35.15, 'SALES WEST', 'x');
  f.hanging(19.95, 35.15, 'SALES EAST', 'x');

  // The island of washrooms, each with a way in from either side.
  f.cubicles(NAMES.female2, 29.7, 30.15, 1, 4);
  f.sinks(32.5, 34.85, -1, 4);
  f.dryer(30.2, 34.85, 's');
  f.cubicles(NAMES.male2, 29.7, 35.15, 1, 3);
  f.sinks(30.9, 40, -1, 2);
  f.urinals(33.6, 40, -1, 3);
  f.dryer(35.4, 40, 's');
  f.cupboard(35.3, 35.5, 0.9, 0.6, 1.9, '#c3cecd', { room: NAMES.male2, front: 's' });

  // Open plan south: desks either side of the way in, and a bigger block at the far end.
  for (const x of [41.4, 47.6]) { desk(NAMES.openSouth, x, 30, -1); desk(NAMES.openSouth, x, 31.1, 1); }
  for (const x of [42, 44.1, 46.2]) { desk(NAMES.openSouth, x, 36.9, -1); desk(NAMES.openSouth, x, 38, 1); }
  f.planter(44.5, 32, 1.8, 'x');
  f.cabinet(48.6, 37.6, 0.5, 1.8, 1.3, undefined, { room: NAMES.openSouth, front: 'w' });
  f.copier(40.6, 39.5);
  f.hanging(44.1, 37.45, 'SUPPORT', 'x');

  // Records archive: eight rows of shelves, with a lane between them from the open hall.
  for (const x of [51.9, 53.7, 55.5, 57.3]) { f.shelves(x, 31.9, 2.4, 'z'); f.shelves(x, 37.4, 3.8, 'z'); }
  locker(52, 28.15, 1);
  locker(53.2, 28.15, 1);
  locker(58.6, 28.15, 1);
  f.cabinet(59.7, 34, 0.5, 2.4, 1.3, undefined, { room: NAMES.records, front: 'w' });
  f.crate(59.3, 39.3, 0.9, 1);
  f.crate(49.8, 39.4, 0.7, 0.8);

  // HR and payroll.
  for (const x of [54.8, 57.5]) { desk(NAMES.payroll, x, 23.9, -1); desk(NAMES.payroll, x, 25, 1); }
  locker(59.4, 21.15, 1);
  f.cabinet(53.2, 21.45, 1.6, 0.5, 1.3, undefined, { room: NAMES.payroll, front: 's' });
  f.plant(59.5, 27.4);

  // The streets between the halls: low greenery and seats, well clear of every door.
  f.planter(30.5, 13.4, 2.4, 'x');
  f.planter(20.2, 20, 2.2, 'x', 1);
  f.sofa(27.42, 35, 1.8, 'e', '#7a5a8a');
  f.sofa(37.58, 35, 1.8, 'w', '#4f7a6a');
  f.plant(20.5, 0.5);
  f.plant(42.5, 0.5);
  f.cooler(22.6, 2.4);
  f.bins(40.4, 3.4, 'z');
  f.bins(46.5, 14, 'z');
  f.plant(24.6, 31);

  // Round the corner from the elevators: the lobby's east wall has the floor plan.
  f.extinguisher(39.2, 10.15, 'n');
  f.extinguisher(24.15, 30, 'w');
  f.extinguisher(51.85, 11.2, 'e');
  f.extinguisher(27.85, 30.8, 'e');
  f.extinguisher(40.15, 8.2, 'w');
  f.clock(5, 8.85, 's');
  f.clock(20, 31.85, 's');
  f.clock(7.85, 33.6, 'e');
  f.clock(58.4, 27.85, 's');
  f.clock(43.15, 2.6, 'w');
}
