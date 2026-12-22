import { monitorDesk } from '../cctv.js';
import type { CctvMonitor } from '../cctv.js';
import type { CameraAnchor } from '../depth.js';
import { at, floorY } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES } from './names.js';

// ---------- Floor 1: the ring hall. A wide hall circles the jail, with side corridors running out to the exits ----------

const room = (id: keyof typeof NAMES, kind: RoomKind, rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors.split(' '), windows });

export const FLOOR_1_ROOMS: readonly RoomPlan[] = [
  room('admin', 'office', [0, 0, 17, 7], 'e staff meetingA', true),
  room('staff', 'lounge', [0, 7, 7, 18], 'meetingA locker1A'),
  room('meetingA', 'meeting', [7, 7, 17, 12], 'e locker1A', true),
  room('locker1A', 'locker', [7, 12, 17, 18], 'e s'),
  room('female1', 'washroom', [20, 0, 27, 5], 'w e'),
  room('male1', 'washroom', [20, 5, 27, 10], 'w e'),
  room('conference', 'meeting', [43, 0, 51, 7], 'w s deputy', true),
  room('deputy', 'office', [51, 0, 60, 7], 's'),
  room('goods', 'store', [43, 10, 52, 17], 'n w s loading'),
  room('loading', 'store', [52, 10, 60, 16], 'n'),
  room('jail', 'jail', [24, 16, 36, 26], 'n s e w'),
  room('hr', 'office', [0, 23, 8, 30], 's interview'),
  room('interview', 'meeting', [8, 22, 14, 30], 'n s', true),
  room('security', 'technical', [14, 22, 20, 30], 'n e s', true),
  room('finance', 'office', [0, 33, 8, 40], 'n training'),
  room('training', 'meeting', [8, 33, 15, 40], 'n parcel'),
  room('parcel', 'store', [15, 33, 23, 40], 'n reception'),
  room('reception', 'open', [23, 30, 37, 40], 'n e'),
  room('mail', 'technical', [40, 21, 46, 30], 'w n e', true),
  room('receptionOffice', 'office', [37, 33, 46, 40], 'n e', true),
  room('accounts', 'office', [49, 21, 60, 28], 'w locker1B', true),
  room('locker1B', 'locker', [49, 28, 60, 34], 'w archive'),
  room('archive', 'store', [49, 34, 60, 40], 'w'),
];

const monitor = (id: string, label: string, x: number, z: number, facing: CctvMonitor['facing']): CctvMonitor =>
  ({ id, label, position: at(x, floorY(1) + 1.15, z), facing });
export const FLOOR_1_MONITORS: readonly CctvMonitor[] = [
  monitor('tower-jail-monitor', 'Jail security monitor', 24.6, 18, { x: 1, z: 0 }),
  monitor('tower-security-monitor', 'Security office monitor', 14.6, 24.6, { x: 1, z: 0 }),
];
const camera = (id: string, label: string, from: [number, number], to: [number, number], fov: number): CameraAnchor =>
  ({ id, label, position: at(from[0], floorY(1) + 3, from[1]), lookAt: at(to[0], floorY(1) + 0.5, to[1]), fov });
export const FLOOR_1_CAMERAS: readonly CameraAnchor[] = [
  camera('tower-cam-entrance', 'Floor 1 Entrance', [30, 39.5], [30, 27], 75),
  camera('tower-cam-lobby', 'Floor 1 Elevator Lobby', [33.5, 3.5], [29, 13], 75),
  camera('tower-cam-hall-south', 'Floor 1 Hall South', [20.4, 29.6], [37, 27.5], 65),
  camera('tower-cam-hall-north', 'Floor 1 Hall North', [39.6, 12.4], [21, 14.5], 65),
  camera('tower-cam-jail', 'Floor 1 Jail', [24.5, 16.5], [32, 23], 80),
  camera('tower-cam-west-exit', 'Floor 1 West Exit', [0.4, 32.6], [14, 31], 65),
  camera('tower-cam-east-exit', 'Floor 1 East Exit', [59.6, 9.6], [46, 8.2], 65),
  camera('tower-cam-admin', 'Floor 1 Admin Office', [16.5, 0.5], [5, 4.5], 75),
  camera('tower-cam-conference', 'Floor 1 Conference Room', [43.5, 6.5], [49, 1.5], 80),
  camera('tower-cam-goods', 'Floor 1 Goods Store', [51.5, 16.5], [45, 12], 80),
  camera('tower-cam-accounts', 'Floor 1 Accounts', [59.5, 27.5], [52, 23], 75),
];

export function furnishFloor1(out: Parts) {
  const f = furnish(1, out, { detail: true });
  const { desk, locker, smallLockers } = f;

  // Admin office: two islands of desks with a cloth screen between them.
  for (const x of [2.6, 4.7, 10.4]) { desk(NAMES.admin, x, 2.1, -1); desk(NAMES.admin, x, 3.2, 1); }
  f.screen(7.4, 2.7, 3.2, 'z');
  locker(15.6, 0, 1);
  f.cabinet(0.3, 5.8, 0.5, 1.8, 1.3, undefined, { room: NAMES.admin, front: 'e' });
  f.cabinet(13.4, 0.3, 1.6, 0.5, 1.1, undefined, { room: NAMES.admin, front: 's' });
  f.plant(16.4, 6.4);
  f.plant(7.4, 6.5);
  f.copier(14.6, 6.4);
  f.board(6, 6.85, 's', 2.4);

  // Staff room: a kitchen along the west wall, a table, and a sofa corner.
  f.kitchen(0.35, 11.6, 0.7, 4.6, 0.9, '#b7a68d', { room: NAMES.staff, front: 'e' });
  f.drawn('counter-top', 0.36, 11.6, 0.74, 4.64, 0.9, 0.94, '#4f5358');
  f.drawn('kettle', 0.35, 10.2, 0.22, 0.22, 0.94, 1.2, '#b5483c');
  f.drawn('microwave', 0.35, 12.6, 0.4, 0.55, 0.94, 1.26, '#2c3237');
  f.fridge(0.4, 14.4, 0.75, 0.75, 1.9, { room: NAMES.staff, front: 'e' });
  f.meeting(3.7, 11.2, 1.7, 0.9, 2, '#c2a06c');
  locker(6.3, 7.15, 1);
  f.sofa(3.4, 17.4, 2.4, 's', '#7a5a4a');
  f.sofa(0.5, 16.3, 1.6, 'w', '#7a5a4a');
  f.table(3.2, 15.9, 1.1, 0.6, '#8a6a48', 0.42);
  f.plant(6.5, 17.4);
  f.cooler(6.5, 12.7, 'w');

  // Meeting room A.
  f.meeting(9.9, 8.6, 2.6, 1, 3);
  f.board(9.9, 11.85, 's', 2.4, '#8fb9c9', 'glow');
  f.sideboard(14.6, 11.55, 2, 0.45, 0.8, '#8a6a48', { room: NAMES.meetingA, front: 'n' });
  f.plant(16.4, 7.6);

  // Locker room 1A: 120 small lockers along the north and south walls, clear of all four doors, with benches between. No
  // tall lockers.
  for (const [x, cols] of [[9.2, 6], [14.9, 6]] as const) smallLockers('A', x, 12.15, 1, cols);
  for (const [x, cols] of [[9.45, 7], [15.2, 5]] as const) smallLockers('A', x, 17.85, -1, cols);
  for (const x of [9.8, 14.9]) f.solid('bench', x, 15, 2, 0.4, 0.45, '#a9784a');

  // Washrooms, each with a way in from the west corridor and from the elevator lobby.
  f.cubicles(NAMES.female1, 21.2, 0, 1, 4);
  f.sinks(23.4, 4.85, -1, 4);
  f.dryer(21.2, 4.85, 's');
  f.cubicles(NAMES.male1, 21.4, 5.15, 1, 3);
  f.sinks(22.4, 9.85, -1, 2);
  f.urinals(24.6, 9.85, -1, 3);
  f.dryer(26.2, 9.85, 's');
  f.cupboard(26.3, 5.5, 0.9, 0.6, 1.9, '#c3cecd', { room: NAMES.male1, front: 's' });

  // Conference room: one long table behind glass.
  f.meeting(47, 2.5, 4, 1.3, 4, '#6b4a32');
  f.board(47, 0, 'n', 1.8, '#8fb9c9', 'glow');
  f.sideboard(44.6, 6.5, 1.8, 0.45, 0.8, '#6b4a32', { room: NAMES.conference, front: 'n' });
  f.plant(50.5, 6.4);
  f.plant(43.5, 0.4);

  // Deputy office: an L-shaped executive desk, a second desk, and a sofa.
  desk(NAMES.deputy, 57, 2.6, -1, { width: 2, color: '#6b4a32', screens: 2 });
  f.solid('return', 58.3, 2, 0.5, 2, 0.76, '#6b4a32');
  desk(NAMES.deputy, 53.4, 1.1, 1);
  locker(59.4, 6.85, -1);
  f.sofa(53.4, 6.4, 1.8, 's');
  f.shelves(55.3, 0.27, 1.5, 'x', 2.1, '#6b4a32', { room: NAMES.deputy, front: 's' });
  f.rug(57, 4.6, 3.2, 2, '#7d4b44');
  f.plant(51.5, 6.4);

  // Goods store: four rows of shelving round a central crossing.
  for (const x of [45.2, 49.8]) for (const z of [11.5, 15.4]) f.shelves(x, z, 2.4, 'x');
  f.crate(50.6, 16.4);
  f.crate(44, 16.4, 0.7, 1.1);
  locker(43.6, 10.15, 1);
  locker(51.4, 10.15, 1);

  // Loading bay: pallets to weave between, and a roller door.
  f.drawn('roller', 59.97, 13.4, 0.05, 3.6, 0, 2.9, '#8f979e');
  for (let i = 1; i < 9; i++) f.drawn('roller-line', 59.94, 13.4, 0.02, 3.6, i * 0.32, i * 0.32 + 0.02, '#646c73');
  f.crate(54.3, 14.9, 1.1, 1.3);
  f.crate(55.5, 15.1, 0.9, 0.8);
  f.crate(57.9, 14.6, 1.2, 1.5);
  f.crate(58.6, 11.2, 1, 1);
  f.crate(54, 11.1, 0.8, 0.9);
  locker(52.65, 15.85, -1);
  locker(56.7, 15.85, -1);

  // Jail: benches on both long walls, well clear of the four doors.
  for (const z of [18, 24]) f.solid('bench', 35.5, z, 0.5, 2.4, 0.45, '#7d6b57');
  f.solid('bench', 24.5, 24.2, 0.5, 2.2, 0.45, '#7d6b57');
  f.rug(30, 21, 5, 3.6, '#564644');

  // HR office.
  desk(NAMES.hr, 2.4, 24.6, 1);
  desk(NAMES.hr, 5, 24.6, 1);
  desk(NAMES.hr, 1.8, 28.4, -1);
  locker(7.3, 23.15, 1);
  f.cabinet(6.6, 29.6, 1.6, 0.5, 1.3, undefined, { room: NAMES.hr, front: 'n' });
  f.plant(0.4, 26.6);

  // Interview room.
  desk(NAMES.interview, 12.6, 23.9, 1);
  f.meeting(11, 26.9, 1.4, 0.9, 1, '#c2a06c');
  f.cabinet(8.5, 23.4, 0.5, 1.6, 1.3, undefined, { room: NAMES.interview, front: 'e' });
  locker(9.2, 29.85, -1);
  f.plant(13.4, 29.5);

  // Security office: the second CCTV monitor and a wall of screens.
  desk(NAMES.security, 18.6, 23.6, 1, { screens: 2 });
  desk(NAMES.security, 15.3, 28.6, -1, { screens: 2 });
  locker(19.4, 29.85, -1);
  for (const [i, z] of [23, 26.2].entries()) f.drawn(`wall-screen-${i}`, 14.17, z, 0.03, 1, 1.5, 2.1, '#7fb4c9', 'glow');

  // Finance office.
  for (const x of [1.9, 4.1]) { desk(NAMES.finance, x, 36.2, -1); desk(NAMES.finance, x, 37.3, 1); }
  locker(6.2, 33.15, 1);
  f.cabinet(7.4, 39.6, 0.9, 0.5, 1.3, undefined, { room: NAMES.finance, front: 'n' });
  f.cabinet(0.3, 34.4, 0.5, 1.6, 1.3, undefined, { room: NAMES.finance, front: 'e' });
  f.plant(7.4, 33.7);

  // Training room: desks facing a board at the south end.
  desk(NAMES.training, 10, 37.4, 1);
  desk(NAMES.training, 13, 37.4, 1);
  f.board(9.4, 33.15, 'n', 2.3);
  locker(13.3, 33.15, 1);
  f.table(9.4, 34.9, 1.4, 0.6, '#c2a06c');
  f.chair(8.5, 39.4, 'w');
  f.plant(14.4, 33.7);

  // Parcel room.
  f.shelves(17, 34.1, 2, 'x');
  f.shelves(21.2, 34.1, 2, 'x');
  f.shelves(18.6, 37.2, 2.4, 'z');
  desk(NAMES.parcel, 20.6, 38.4, -1);
  locker(22.4, 39.85, -1);
  f.crate(16.2, 39.2, 0.8, 0.8);
  f.crate(17, 39.3, 0.6, 0.5);

  // Reception: a long counter facing the entrance, with waiting areas either side.
  f.solid('counter', 30, 36, 4.8, 0.35, 1.12, '#6b4a32');
  f.drawn('counter-top', 30, 36, 5, 0.5, 1.12, 1.17, '#e7e2d6');
  desk(NAMES.reception, 28.9, 35.2, -1);
  desk(NAMES.reception, 31.1, 35.2, -1);
  f.sofa(26.2, 39.5, 2.4, 's');
  f.sofa(25.6, 30.7, 2.2, 'n');
  f.table(26.2, 38, 1.1, 0.6, '#8a6a48', 0.42);
  f.sofa(36.4, 36.2, 2.2, 'e');
  f.table(34.8, 36.2, 0.6, 1.1, '#8a6a48', 0.42);
  f.planter(34.6, 39.5, 2.2, 'x');
  f.planter(24.6, 33.4, 1.8, 'x');
  desk(NAMES.reception, 34.8, 31.4, 1);
  f.rug(30, 38, 3.4, 2.4, '#5b6f86');

  // Mail and print.
  desk(NAMES.mail, 41.4, 28.8, -1);
  locker(44.5, 21.15, 1);
  f.copier(45.4, 22);
  f.copier(45.4, 28.9);
  f.shelves(44, 29.55, 1.8, 'x', 1.8);
  f.table(43, 25.6, 1.6, 0.8, '#c2a06c', 0.9);
  f.crate(40.8, 21.8, 0.7, 0.7);

  // Reception office.
  for (const x of [39, 41.3, 43.6]) desk(NAMES.receptionOffice, x, 38.6, -1);
  locker(37.8, 33.15, 1);
  f.cabinet(44.9, 33.5, 1.6, 0.5, 1.3, undefined, { room: NAMES.receptionOffice, front: 's' });
  f.plant(45.4, 39.4);

  // Accounts.
  for (const x of [52.4, 54.5, 57.6]) { desk(NAMES.accounts, x, 23.9, -1); desk(NAMES.accounts, x, 25, 1); }
  f.screen(56.05, 24.45, 2.6, 'z');
  locker(59.3, 21.15, 1);
  f.cabinet(50.6, 21.45, 1.6, 0.5, 1.3, undefined, { room: NAMES.accounts, front: 's' });
  f.cabinet(59.7, 27, 0.5, 1.4, 1.3, undefined, { room: NAMES.accounts, front: 'w' });
  f.copier(51, 27.4);

  // Locker room 1B: 140 small lockers along the north and south walls, with benches between them. No tall lockers.
  for (const x of [51.7, 57.3]) smallLockers('B', x, 28.15, 1, 7);
  for (const x of [51.7, 57.3]) smallLockers('B', x, 33.85, -1, 7);
  for (const x of [52.4, 57.3]) f.solid('bench', x, 31, 2, 0.4, 0.45, '#a9784a');

  // Archive: long rows of shelves with aisles between them.
  for (const x of [51.6, 53.3]) f.shelves(x, 37.4, 3.4, 'z');
  for (const x of [55.6, 57.4]) f.shelves(x, 37, 3.6, 'z');
  locker(50.4, 34.15, 1);
  locker(58.9, 34.15, 1);
  // Far enough south that its drawers open clear of the tall locker by the door.
  f.cabinet(59.7, 37.2, 0.5, 2.4, 1.3, undefined, { room: NAMES.archive, front: 'w' });
  f.crate(50, 39.5, 0.7, 0.9);

  // The ring hall and the side corridors.
  for (const [x, z] of [[22, 13.4], [38.2, 14.4], [38.2, 28.2]] as const) f.planter(x, z, 1.8, 'x');
  f.sofa(20.65, 18.6, 1.8, 'w');
  f.cooler(13.9, 21.6, 'n');
  f.sideboard(46.8, 39.7, 1, 0.45, 1, '#8a6a48', { room: 'Corridor', front: 'n' });
  f.plant(48.6, 39.5);
  f.plant(0.5, 30.5, 1.3);
  f.planter(50.4, 17.45, 1.6, 'x', 1);

  // The three exits.
  f.exit(0, 31.5, 'w');
  f.exit(60, 8.5, 'e');
  // The south exit is the main entrance's glass doors (see windows.ts).

  // Small fittings: extinguishers by the stairs, the exits and the stores, and clocks where people wait or work.
  // Round the corner from the elevators: the lobby's east wall has the floor plan.
  f.extinguisher(39.2, 10.15, 'n');
  f.extinguisher(8.15, 24.4, 'w');
  f.extinguisher(51.85, 14.6, 'e');
  f.extinguisher(2.6, 32.85, 's');
  f.extinguisher(52.15, 14.6, 'w');
  f.extinguisher(27.6, 30.15, 'n');
  f.clock(24.8, 30.15, 'n');
  f.clock(6, 6.85, 's');
  f.clock(6.85, 12.4, 'e');
  f.clock(10, 33.15, 'n');
  f.clock(50.85, 5.4, 'e');

  // Reception counter: a bell, leaflets, a visitors' book and a screen.
  f.drawn('bell', 30, 36.05, 0.1, 0.1, 1.17, 1.23, '#d8b24a');
  f.drawn('visitors-book', 31.2, 36, 0.42, 0.3, 1.17, 1.2, '#7d2f2a');
  for (let i = 0; i < 4; i++) f.drawn('leaflets', 28.2 + i * 0.16, 36, 0.12, 0.1, 1.17, 1.38, ['#2f6f9f', '#d98f4e', '#3d8a57', '#f2efe6'][i]);
  f.drawn('counter-panel', 30, 36.185, 4.2, 0.02, 0.25, 0.95, '#8a6240');
  for (const [x, z] of [[26.2, 38], [34.8, 36.2], [3.2, 15.9]] as const) for (const i of [0, 1]) f.drawn('magazine', x + i * 0.07, z + i * 0.05, 0.22, 0.28, 0.42 + i * 0.012, 0.43 + i * 0.012, i ? '#d98f4e' : '#3f7f86');

  // Staff kitchen: a cupboard on the wall between two windows, a sink, and mugs.
  f.cupboard(0.18, 10.67, 0.36, 1.4, 0.65, '#cdbb9c', { room: NAMES.staff, front: 'e', bottom: 1.55, rows: 1 });
  f.drawn('sink', 0.36, 11.2, 0.42, 0.55, 0.935, 0.95, '#8f9ba0');
  f.drawn('tap', 0.14, 11.2, 0.05, 0.05, 0.94, 1.2, '#7d868b');
  for (let i = 0; i < 4; i++) f.drawn('mug', 0.3, 13.1 + i * 0.16, 0.08, 0.08, 0.94, 1.04, ['#b5483c', '#f2efe6', '#2f6f9f', '#c79a2b'][i]);

  // Stores: painted lanes on the floor, as in a real loading bay.
  f.stripe(54, 12.5, 3.4, 0.1); f.stripe(54, 13.5, 3.4, 0.1);
  for (let i = 0; i < 6; i++) f.stripe(59.2, 11.9 + i * 0.6, 1.2, 0.14);
  // A warning line inside each jail door.
  f.stripe(30, 17.3, 2.4, 0.12, '#c9a227'); f.stripe(30, 24.7, 2.4, 0.12, '#c9a227');
  f.stripe(25.3, 21, 0.12, 2.4, '#c9a227'); f.stripe(34.7, 21, 0.12, 2.4, '#c9a227');

  for (const entry of FLOOR_1_MONITORS) out.solids.push(monitorDesk(entry));
}
