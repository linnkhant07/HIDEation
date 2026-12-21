import type { CameraAnchor } from '../depth.js';
import { at, floorY } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES } from './names.js';

// ---------- Floor 3: the grand gallery. The executive floor, with a glass boardroom and a quiet private wing either side ----------

const room = (id: keyof typeof NAMES, kind: RoomKind, rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors ? doors.split(' ') : [], windows });

export const FLOOR_3_ROOMS: readonly RoomPlan[] = [
  room('director', 'office', [0, 0, 14, 10], 'assistant documents execLounge'),
  room('assistant', 'office', [14, 0, 20, 10], 's lawLibrary'),
  room('lawLibrary', 'store', [20, 0, 27, 10], 'e s'),
  room('documents', 'store', [0, 10, 8, 18], 'execLounge'),
  room('execLounge', 'lounge', [8, 10, 17, 18], 'e s', true),
  room('conferenceSuite', 'meeting', [43, 0, 60, 7], 'w partner1 partner2', true),
  room('partner1', 'office', [43, 7, 51, 15], 'w s partner2'),
  room('partner2', 'office', [51, 7, 60, 16], ''),
  room('meeting3A', 'meeting', [20, 15, 28, 20], 'n e s', true),
  room('meeting3B', 'meeting', [32, 15, 41, 23], 'n w e s boardroom', true),
  room('boardroom', 'meeting', [21, 23, 38, 32], 'n s e w', true),
  room('locker3A', 'locker', [13, 23, 18, 32], 'w e'),
  room('financeDirector', 'office', [0, 23, 10, 31], 'e opsDirector'),
  room('opsDirector', 'office', [0, 31, 10, 40], 'e'),
  room('female3', 'washroom', [41, 23, 48, 27.5], 'w e'),
  room('male3', 'washroom', [41, 27.5, 48, 32], 'w e'),
  room('waiting', 'open', [13, 35, 22, 40], 'n w', true),
  room('support', 'office', [22, 35, 30, 40], 'n waiting'),
  room('pantry', 'lounge', [30, 32, 38, 40], 'w e support private3'),
  room('private3', 'office', [38, 35, 47, 40], 'n e'),
  room('guest', 'lounge', [51, 21, 60, 31], 'w locker3B'),
  room('locker3B', 'locker', [51, 31, 60, 40], 'w'),
];

const camera = (id: string, label: string, from: [number, number], to: [number, number], fov: number): CameraAnchor =>
  ({ id: `tower-cam-3-${id}`, label: `Floor 3 ${label}`, position: at(from[0], floorY(3) + 3, from[1]), lookAt: at(to[0], floorY(3) + 0.5, to[1]), fov });
export const FLOOR_3_CAMERAS: readonly CameraAnchor[] = [
  camera('lobby', 'Elevator Lobby', [33.5, 3.5], [29, 13], 75),
  camera('gallery', 'Gallery', [17.5, 14.5], [40, 12], 65),
  camera('east-wing', 'East Wing', [47.5, 39.5], [49.5, 24], 70),
  camera('west-wing', 'West Wing', [12.5, 39.5], [11.5, 25], 70),
  camera('boardroom', 'Boardroom', [21.5, 23.5], [34, 30], 75),
  camera('conference', 'Conference Suite', [59.5, 0.5], [47, 5], 75),
];

export function furnishFloor3(out: Parts) {
  const f = furnish(3, out);
  const { desk, locker, smallLockers } = f;
  const [WOOD, DARK] = ['#6b4a32', '#4a3628'];

  // Director suite: a large desk with its back to the windows, a sitting corner, a small meeting table and books.
  desk(NAMES.director, 6, 3.2, -1, { width: 2.2, color: DARK, screens: 2 });
  f.rug(6, 3.4, 4, 2.6, '#6b2e2e');
  f.sofa(11.5, 0.6, 2.4, 'n', '#5a3c2a');
  f.table(11.5, 1.9, 1.2, 0.6, DARK, 0.42);
  f.solid('armchair', 9.6, 2, 0.8, 0.8, 0.45, '#7a5a4a');
  f.meeting(7.6, 7.4, 2, 1, 2, WOOD);
  f.shelves(13.6, 2.2, 2.4, 'z', 2.1, WOOD);
  f.cabinet(13.6, 8, 0.5, 1.6, 1, DARK);
  locker(1, 9.85, -1);
  f.plant(12.9, 9.4);
  f.plant(0.6, 0.6);
  f.drawn('globe', 9.6, 7.9, 0.36, 0.36, 0.45, 0.85, '#3d6f8a');
  f.solid('globe-stand', 9.6, 7.9, 0.3, 0.3, 0.45, DARK);

  // Assistant office: three desks outside the director's door.
  desk(NAMES.assistant, 16.2, 2.2, 1);
  desk(NAMES.assistant, 18.4, 2.2, 1, { screens: 2 });
  desk(NAMES.assistant, 16, 7.6, -1);
  locker(14.6, 9.85, -1);
  f.cabinet(19.6, 8, 0.5, 1.2, 1.1);
  f.plant(19.5, 0.5);

  // Law library: tall bookcases in rows, and two reading desks.
  for (const x of [21.5, 23.3, 25.1]) f.shelves(x, 2.3, 3.4, 'z', 2.3, WOOD);
  desk(NAMES.lawLibrary, 22.1, 7.4, -1, { color: DARK });
  desk(NAMES.lawLibrary, 25, 7.4, -1, { color: DARK });
  locker(26.4, 0.15, 1);
  locker(20.6, 9.85, -1);

  // Document storage: shelving aisles reached only through the lounge or the director suite.
  for (const x of [1.4, 3.4, 5.4]) f.shelves(x, 14.5, 4, 'z');
  locker(0.6, 10.15, 1);
  locker(6.8, 17.85, -1);
  f.cabinet(7.6, 11.4, 0.5, 1.4);
  f.crate(7.4, 12.95, 0.6, 0.7);
  f.crate(0.6, 17.4, 0.7, 0.9);

  // Executive lounge: two sofas over a rug, a drinks cabinet and plants.
  f.rug(12.5, 14, 3.6, 3.8, '#7d4b44');
  f.sofa(12.5, 12.4, 2.4, 'n', '#5a3c2a');
  f.sofa(12.5, 15.6, 2.4, 's', '#5a3c2a');
  f.table(12.5, 14, 1.2, 0.6, DARK, 0.42);
  f.cabinet(16.6, 11.4, 0.5, 1.6, 1, DARK);
  f.drawn('decanter', 16.6, 11, 0.12, 0.12, 1, 1.26, '#c79a2b');
  locker(9, 17.85, -1);
  f.plant(16.4, 17.4);
  f.plant(8.6, 10.6);

  // Conference suite: one long table under the windows' light.
  f.meeting(51.5, 3.4, 6, 1.4, 5, DARK);
  f.cabinet(45, 6.6, 1.6, 0.5, 0.8, WOOD);
  f.plant(43.6, 0.6);
  f.plant(59.4, 6.4);
  f.plant(59.4, 0.6);

  // The partners' offices.
  desk(NAMES.partner1, 47, 10.4, -1, { width: 2, color: DARK, screens: 2 });
  desk(NAMES.partner1, 45, 13.4, 1, { color: WOOD });
  locker(50.4, 14.85, -1);
  f.shelves(50.6, 8.6, 1.6, 'z', 2.1, WOOD);
  f.plant(43.6, 7.6);
  desk(NAMES.partner2, 56.5, 10.6, -1, { width: 2, color: DARK, screens: 2 });
  desk(NAMES.partner2, 58.2, 14, 1, { color: WOOD });
  locker(59.4, 7.15, 1);
  f.rug(56.5, 11.4, 3.4, 2.4, '#5b6f86');
  f.sofa(53, 8.6, 1.8, 'n', '#7a5a4a');

  // Meeting rooms 3A and 3B, behind glass.
  f.meeting(22.4, 17.5, 1.1, 2.4, 2, WOOD);
  f.cabinet(20.45, 17.5, 0.5, 1.4, 0.8, WOOD);
  f.plant(27.4, 15.6);
  f.meeting(36.5, 19, 3.2, 1.2, 3, WOOD);
  locker(33, 15.15, 1);
  f.board(33.2, 22.85, 's', 1.4, '#8fb9c9', 'glow');

  // The glass boardroom: one long table for fourteen.
  f.meeting(29.5, 27.5, 9, 1.8, 7, DARK);
  f.rug(29.5, 27.5, 10.6, 3.6, '#3e4a5a');
  f.cabinet(30, 31.6, 2, 0.5, 0.8, WOOD);
  f.board(37, 23.15, 'n', 1.4, '#8fb9c9', 'glow');
  for (const [x, z] of [[21.6, 23.6], [37.4, 31.4], [21.6, 31.4], [37.4, 25.4]]) f.plant(x, z);

  // Locker room 3A: 110 small lockers on its north and south walls and on an island, with a bench by the way through.
  smallLockers('A', 15.5, 23.15, 1, 7);
  smallLockers('A', 15.5, 31.85, -1, 7);
  for (const facing of [-1, 1] as const) smallLockers('A', 15.5, 25.9, facing, 4);
  f.solid('bench', 15.5, 29.6, 2.2, 0.4, 0.45, '#a9784a');

  // The west wing: two directors' offices, joined by a door.
  desk(NAMES.financeDirector, 5, 25, 1, { width: 2, color: DARK, screens: 2 });
  desk(NAMES.financeDirector, 2.2, 29, -1, { color: WOOD });
  locker(9.4, 23.15, 1);
  f.cabinet(3, 23.45, 1.6, 0.5, 1, DARK);
  f.rug(5, 26, 3.4, 2.2, '#6b2e2e');
  f.plant(9.5, 30.4);
  desk(NAMES.opsDirector, 5, 37.4, -1, { width: 2, color: DARK, screens: 2 });
  desk(NAMES.opsDirector, 2.2, 33.6, 1, { color: WOOD });
  locker(9.4, 39.85, -1);
  f.cabinet(0.4, 36.4, 0.5, 1.6, 1, DARK);
  f.plant(0.6, 31.6);

  // Washrooms, with marble walls.
  f.cubicles(NAMES.female3, 42.6, 23.15, 1, 3);
  f.sinks(44.5, 27.35, -1, 3);
  f.dryer(47.3, 27.35, 's');
  f.cubicles(NAMES.male3, 42.6, 31.85, -1, 3);
  f.sinks(44.5, 27.65, 1, 3);
  f.dryer(47.3, 27.65, 'n');

  // Waiting lounge, open to the gallery and to office support.
  f.sofa(17.5, 39.4, 3, 's', '#4f6d7a');
  f.solid('armchair', 15, 37.6, 0.8, 0.8, 0.45, '#7a5a4a');
  f.solid('armchair', 20, 37.6, 0.8, 0.8, 0.45, '#7a5a4a');
  f.table(17.5, 37.8, 1.4, 0.6, WOOD, 0.42);
  f.drawn('magazines', 17.2, 37.8, 0.3, 0.22, 0.42, 0.46, '#b5483c');
  f.rug(17.5, 38.2, 4.4, 2.6, '#7d4b44');
  f.plant(13.5, 39.5);
  f.plant(21.5, 39.5);

  // Office support.
  for (const x of [23.6, 28.1]) { desk(NAMES.support, x, 37.3, -1); desk(NAMES.support, x, 38.4, 1); }
  locker(26, 39.85, -1);
  f.copier(23, 35.6);
  f.plant(29.5, 35.5);

  // Pantry.
  f.solid('counter', 34, 39.5, 4, 0.7, 0.9, '#b7a68d');
  f.drawn('counter-top', 34, 39.49, 4.04, 0.74, 0.9, 0.94, '#4f5358');
  f.drawn('coffee', 32.6, 39.5, 0.34, 0.4, 0.94, 1.36, '#2c3237');
  f.drawn('kettle', 33.4, 39.5, 0.22, 0.22, 0.94, 1.2, '#c79a2b');
  f.drawn('sink', 35, 39.5, 0.55, 0.42, 0.935, 0.95, '#8f9ba0');
  for (let i = 0; i < 4; i++) f.drawn('cup', 35.35 + i * 0.16, 39.5, 0.08, 0.08, 0.94, 1.04, ['#f2efe6', '#3d8a57', '#f2efe6', '#2f6f9f'][i]);
  f.solid('fridge', 36.6, 39.42, 0.75, 0.75, 1.9, '#dfe3e4');
  f.meeting(34, 35.6, 1.6, 0.9, 2, WOOD);
  locker(34, 32.15, 1);
  f.cooler(31.2, 39.4);

  // Private office.
  desk(NAMES.private3, 40.2, 38.4, 1);
  desk(NAMES.private3, 40.2, 36.6, -1);
  desk(NAMES.private3, 44.6, 38.4, 1, { color: DARK, screens: 2 });
  locker(46.4, 35.15, 1);
  f.plant(46.5, 39.5);

  // Guest suite: a sitting room with a writing desk.
  f.sofa(56.5, 21.6, 2.4, 'n', '#6b5a7a');
  f.table(56.5, 23, 1.2, 0.6, DARK, 0.42);
  f.rug(56.5, 23, 3.6, 2.4, '#5b6f86');
  desk(NAMES.guest, 57.8, 29.4, -1, { color: WOOD });
  locker(59.4, 25.8, -1);
  f.cabinet(51.4, 22.5, 0.5, 1.6, 1, DARK);
  f.plant(59.5, 21.6);
  f.plant(51.6, 30.4);

  // Locker room 3B: 130 small lockers, kept clear of the guest suite's door, with an island and a bench.
  smallLockers('B', 52.6, 31.15, 1, 4);
  smallLockers('B', 58.3, 31.15, 1, 4);
  smallLockers('B', 55.5, 39.85, -1, 12);
  for (const facing of [-1, 1] as const) smallLockers('B', 55.5, 35.4, facing, 3);
  f.solid('bench', 52.6, 37.6, 1.6, 0.4, 0.45, '#a9784a');

  // The gallery: a long runner, sculptures on plinths and benches, well clear of every door.
  f.rug(30, 12.5, 22, 1.6, '#6b2e2e');
  for (const x of [21.5, 29.5, 39.5]) {
    f.solid('plinth', x, 12.5, 0.6, 0.6, 1, '#e9e4da');
    f.drawn('sculpture', x, 12.5, 0.3, 0.3, 1, 1.6, x === 29.5 ? '#8a6a3a' : '#5d666e');
  }
  for (const x of [25.5, 33.5]) f.solid('bench', x, 14.6, 1.8, 0.45, 0.45, DARK);
  f.plant(17.6, 10.6);
  f.plant(42.5, 0.5);
  f.plant(31.4, 9.4);
  f.planter(30, 20.5, 2.6, 'z');
  f.sofa(49.5, 15.6, 2, 'n', '#5a3c2a');
  f.plant(16.6, 22.6);
  f.plant(49.6, 20.5);

  // Round the corner from the elevators: the lobby's east wall has the floor plan.
  f.extinguisher(39.2, 10.15, 'n');
  f.extinguisher(25.8, 10.15, 'n');
  f.extinguisher(44.6, 15.15, 'n');
  f.extinguisher(12.85, 24.6, 'e');
  f.extinguisher(50.85, 33.2, 'e');
  f.clock(27.15, 8, 'w');
  f.clock(30, 22.85, 's');
  f.clock(10.15, 33, 'w');
  f.clock(50.85, 26, 'e');
}
