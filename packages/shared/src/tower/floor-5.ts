import type { CameraAnchor } from '../depth.js';
import { at, floorY } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES } from './names.js';

// ---------- Floor 5: the stepped promenade. A garden and creative floor, crossed by one wide walkway ----------

const room = (id: keyof typeof NAMES, kind: RoomKind, rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors ? doors.split(' ') : [], windows });

export const FLOOR_5_ROOMS: readonly RoomPlan[] = [
  room('music', 'lounge', [0, 0, 9, 9], 'workshop5 props'),
  room('workshop5', 'technical', [9, 0, 16, 9], 'e locker5A'),
  room('props', 'store', [0, 9, 8, 18], 'locker5A'),
  room('locker5A', 'locker', [8, 9, 16, 18], 'e s'),
  room('photo', 'technical', [19, 0, 27, 13], 'w e design'),
  room('design', 'open', [19, 13, 27, 20], 'e s w', true),
  room('female5', 'washroom', [43, 0, 50, 5], 'w staffLounge'),
  room('male5', 'washroom', [43, 5, 50, 10], 'w staffLounge'),
  room('staffLounge', 'lounge', [50, 0, 60, 10], 's games'),
  room('games', 'lounge', [52, 10, 60, 16], 'w'),
  room('garden', 'garden', [31, 14, 46, 26], 'n s e w', true),
  room('kitchen', 'technical', [0, 23, 8, 30], 'breakoutA cafeteria'),
  room('breakoutA', 'meeting', [8, 23, 19, 30], 'n e cafeteria', true),
  room('cafeteria', 'open', [0, 30, 19, 40], 'e', true),
  room('breakoutB', 'meeting', [22, 26, 28, 31], 'n w e largeMeeting', true),
  room('largeMeeting', 'meeting', [22, 31, 33, 40], 'n w smallOffices'),
  room('smallOffices', 'office', [33, 30, 40, 40], 'n storage5'),
  room('storage5', 'store', [40, 30, 49, 40], 'n locker5B'),
  room('collab', 'open', [49, 21, 60, 31], 'w locker5B', true),
  room('locker5B', 'locker', [49, 31, 60, 40], ''),
];

const camera = (id: string, label: string, from: [number, number], to: [number, number], fov: number): CameraAnchor =>
  ({ id: `tower-cam-5-${id}`, label: `Floor 5 ${label}`, position: at(from[0], floorY(5) + 3, from[1]), lookAt: at(to[0], floorY(5) + 0.5, to[1]), fov });
export const FLOOR_5_CAMERAS: readonly CameraAnchor[] = [
  camera('lobby', 'Elevator Lobby', [33.5, 3.6], [30, 13], 75),
  camera('promenade', 'Promenade', [19.4, 29.6], [24, 21], 70),
  camera('east-stairs', 'East Stairs', [48.6, 29.6], [47.5, 14], 70),
  camera('cafeteria', 'Cafeteria', [0.5, 39.5], [15, 32], 75),
  camera('garden', 'Indoor Garden', [31.5, 14.5], [44, 25], 75),
];

export function furnishFloor5(out: Parts) {
  const f = furnish(5, out);
  const { desk, locker, smallLockers } = f;
  const [WOOD, LIGHT, GRASS] = ['#6b4a32', '#c9a77c', '#5d8a4a'];
  // A cafeteria table with a chair on its north and south sides.
  const dining = (x: number, z: number) => {
    f.table(x, z, 1.4, 0.8, LIGHT);
    for (const dx of [-0.35, 0.35]) { f.chair(x + dx, z - 0.65, 'n', '#a8483a'); f.chair(x + dx, z + 0.65, 's', '#a8483a'); }
  };

  // Music room: a piano, a drum kit, an amplifier and a sofa.
  f.rug(4.5, 2.6, 3, 2, '#3e4a5a');
  f.solid('piano', 2.4, 4.4, 1.6, 1.4, 1, '#1b1b1d');
  f.drawn('piano-keys', 2.4, 3.75, 1.4, 0.16, 0.74, 0.78, '#f2efe6');
  f.solid('piano-stool', 2.4, 5.5, 0.8, 0.35, 0.5, '#2c2f33');
  f.solid('drums', 6.2, 1.5, 1.6, 1.2, 0.8, '#7a2e2e');
  f.drawn('cymbal', 6.8, 1.2, 0.4, 0.4, 0.8, 0.84, '#c79a2b');
  f.solid('amp', 8.3, 0.5, 0.8, 0.5, 0.8, '#2c2f33');
  f.sofa(5.9, 7.2, 2.2, 's', '#6b5a7a');
  locker(8.3, 8.85, -1);
  f.plant(0.6, 8.4);
  f.plant(8.4, 2.6);

  // Workshop: craft desks, a big workbench in the middle and a locker.
  desk(NAMES.workshop5, 10.9, 1.1, 1);
  desk(NAMES.workshop5, 14.1, 1.1, 1);
  desk(NAMES.workshop5, 10.4, 7.9, -1);
  f.solid('workbench', 12.5, 4.5, 2, 1, 0.9, '#7a6a55');
  f.drawn('paint-pots', 12, 4.5, 0.5, 0.3, 0.9, 1.05, '#d98f4e');
  locker(15.4, 8.85, -1);

  // Props store: shelving, crates, a costume column and three lockers.
  f.shelves(1.2, 14.2, 5.6, 'z', 2.3);
  f.shelves(5.6, 14, 5, 'z', 2.3);
  locker(0.6, 9.15, 1);
  locker(2.2, 9.15, 1);
  locker(7.2, 9.15, 1);
  f.crate(3.4, 15.8, 0.8, 0.9);
  f.crate(3.4, 17.2, 0.7, 0.6);
  f.solid('prop-column', 7.2, 16.9, 0.6, 0.6, 1.8, '#c9b48a');

  // Locker room 5A: 120 small lockers on its north and south walls and an island, with a bench.
  smallLockers('A', 9.8, 9.15, 1, 5);
  smallLockers('A', 14.5, 9.15, 1, 3);
  smallLockers('A', 9.2, 17.85, -1, 3);
  smallLockers('A', 14.5, 17.85, -1, 3);
  for (const facing of [-1, 1] as const) smallLockers('A', 11.7, 13.5, facing, 5);
  f.solid('bench', 11.7, 11.2, 2, 0.4, 0.45, '#a9784a');

  // Photo studio: a paper backdrop with lights, a stool for the sitter, a camera on its tripod and an editing desk.
  f.solid('backdrop', 23, 0.4, 3.2, 0.1, 2.6, '#e9e4da');
  f.rug(23, 1.5, 3.2, 2, '#e9e4da');
  for (const x of [20.8, 25.2]) {
    f.solid('light-stand', x, 2.6, 0.3, 0.3, 1.9, '#2c2f33');
    f.drawn('softbox', x, 2.6, 0.7, 0.7, 1.9, 2.4, '#f3f3ee', 'glow');
  }
  f.solid('stool', 23, 2.2, 0.45, 0.45, 0.6, '#b23a2e');
  f.solid('tripod', 23, 6.2, 0.4, 0.4, 1.4, '#2c2f33');
  f.drawn('camera-body', 23, 6.2, 0.3, 0.2, 1.4, 1.6, '#1b1b1d');
  desk(NAMES.photo, 25.8, 11.9, -1, { screens: 2 });
  locker(20, 12.85, -1);
  f.crate(19.8, 9.6, 0.7, 0.7);
  f.cabinet(19.6, 2.5, 0.5, 1.6, 1.2);

  // Design studio: desks in its four corners and one in the middle, between the ways through.
  desk(NAMES.design, 20.3, 14.1, 1, { screens: 2 });
  desk(NAMES.design, 25.7, 14.1, 1, { screens: 2 });
  desk(NAMES.design, 23, 16.5, 1, { width: 1.2 });
  desk(NAMES.design, 20.3, 18.9, -1, { screens: 2 });
  desk(NAMES.design, 25.7, 18.9, -1, { screens: 2 });

  // Washrooms, with green tiles.
  f.cubicles(NAMES.female5, 44.6, 0.15, 1, 3);
  f.sinks(46.5, 4.85, -1, 3);
  f.dryer(49.3, 4.85, 's');
  f.cubicles(NAMES.male5, 44.6, 9.85, -1, 3);
  f.sinks(46.5, 5.15, 1, 3);
  f.dryer(49.3, 5.15, 'n');

  // Staff lounge: sofas round a rug, a water cooler and a vending machine.
  f.rug(55, 3.6, 4, 4, '#a8483a');
  f.sofa(55, 2.2, 2.6, 'n', '#4f6d7a');
  f.table(55, 3.6, 1.2, 0.6, WOOD, 0.42);
  f.sofa(55, 5, 2.6, 's', '#4f6d7a');
  f.solid('armchair', 57.6, 3.6, 0.8, 0.8, 0.45, '#d98f4e');
  f.cooler(51, 5);
  f.solid('vending', 58, 9.4, 0.8, 0.7, 1.8, '#b23a2e');
  f.drawn('vending-glass', 58, 9.04, 0.6, 0.02, 0.6, 1.6, '#b9d6e8', 'glow');
  locker(59.4, 9.85, -1);
  locker(50.6, 0.15, 1);
  f.plant(59.5, 0.5);

  // Games room: a pool table, arcade machines and beanbags.
  f.solid('pool-table', 56.5, 13.4, 2.2, 1.2, 0.85, '#2e6b3f');
  f.drawn('pool-rail', 56.5, 13.4, 2.3, 1.3, 0.85, 0.9, WOOD);
  for (const x of [53.5, 54.4]) {
    f.solid('arcade', x, 15.4, 0.7, 0.7, 1.8, '#3b2e6b');
    f.drawn('arcade-screen', x, 15.04, 0.5, 0.02, 1.2, 1.6, '#5aa8e0', 'glow');
  }
  f.solid('beanbag', 58.6, 12.4, 0.8, 0.8, 0.5, '#d98f4e');
  f.solid('beanbag', 58.6, 14.6, 0.8, 0.8, 0.5, '#3d8a57');
  locker(59.4, 15.85, -1);

  // Indoor garden: a hedge, two trees, a bench and grass in each corner, round a fountain where the paths cross.
  for (const [x, side] of [[34, -1], [43, 1]] as const) for (const [z, out] of [[16.3, -1], [23.7, 1]] as const) {
    f.rug(x, z, 5.4, 3.6, GRASS);
    f.planter(x, z, 3.6, 'x', 1.25);
    f.plant(x + side * 2, z - out * 1.5, 2.4);
    f.solid('bench', x, z + out * 1.7, 1.8, 0.45, 0.45, WOOD);
  }
  f.solid('fountain', 38.5, 20, 1.2, 1.2, 0.6, '#b9b2a3');
  f.drawn('fountain-water', 38.5, 20, 1, 1, 0.6, 0.62, '#5aa8e0', 'glow');
  f.drawn('fountain-spout', 38.5, 20, 0.16, 0.16, 0.62, 1.1, '#b9b2a3');

  // Kitchen: counters along the north wall, an island, a fridge and a locker.
  f.solid('counter', 3.4, 23.5, 5.6, 0.7, 0.9, '#d8cfc0');
  f.drawn('counter-top', 3.4, 23.5, 5.64, 0.74, 0.9, 0.94, '#4f5358');
  f.drawn('stove', 2, 23.5, 0.6, 0.55, 0.94, 0.96, '#22262a');
  f.drawn('hood', 2, 23.4, 0.7, 0.5, 1.9, 2.3, '#8f9ba0');
  f.drawn('sink', 4.6, 23.5, 0.55, 0.42, 0.935, 0.95, '#8f9ba0');
  f.solid('kitchen-island', 3.5, 26.8, 2.4, 1, 0.9, '#d8cfc0');
  f.solid('fridge', 0.55, 29.4, 0.75, 0.75, 1.9, '#dfe3e4');
  locker(6.4, 29.85, -1);

  // Breakout room A: a table for six and a sofa by the cafeteria.
  f.meeting(13.5, 26.6, 3, 1.2, 3, WOOD);
  f.sofa(17.5, 29.4, 2, 's', '#3d8a57');
  locker(9, 29.85, -1);
  f.plant(18.5, 23.6);

  // Cafeteria: a serving counter between the two ways in from the north, and eight tables.
  f.solid('serving-counter', 8.75, 30.6, 5, 0.7, 1, '#b7a68d');
  f.drawn('serving-top', 8.75, 30.6, 5.04, 0.74, 1, 1.04, '#4f5358');
  for (let i = 0; i < 6; i++) f.drawn('food-tray', 6.9 + i * 0.75, 30.6, 0.45, 0.32, 1.04, 1.08, ['#d98f4e', '#3d8a57', '#c79a2b'][i % 3]);
  for (const x of [3, 7, 11, 15]) for (const z of [34, 37.4]) dining(x, z);

  // Breakout room B: a small round table in the middle, clear of its four doors.
  f.table(25, 28.5, 1, 1, LIGHT);
  locker(23, 26.15, 1);

  // Large meeting room.
  f.meeting(27.5, 35.5, 5, 1.6, 5, WOOD);
  f.board(27.5, 31.15, 'n', 2);
  locker(32.4, 39.85, -1);
  f.cabinet(23, 39.4, 1.6, 0.5, 0.8, WOOD);
  f.plant(22.6, 31.6);

  // Small offices: two pairs of desks.
  for (const x of [34.6, 38.4]) { desk(NAMES.smallOffices, x, 33.4, 1); desk(NAMES.smallOffices, x, 38.9, -1); }
  locker(33.6, 30.15, 1);

  // Storage: shelving rows either side of the way through, and two lockers.
  f.shelves(42.2, 32.6, 3.2, 'x', 2.3);
  f.shelves(46.6, 32.6, 2.6, 'x', 2.3);
  f.shelves(43, 37.6, 4, 'x', 2.3);
  f.shelves(44.5, 39.6, 5, 'x', 2.3);
  locker(40.6, 30.15, 1);
  locker(48.4, 30.15, 1);
  f.crate(40.6, 39.2, 0.7, 0.8);

  // Collaboration space: a row of desks along the north wall, a pair in the middle, one more and a sofa.
  for (const x of [51, 52.9, 54.8, 56.7, 58.6]) desk(NAMES.collab, x, 22.1, 1);
  desk(NAMES.collab, 55, 25.6, -1);
  desk(NAMES.collab, 55, 26.7, 1);
  desk(NAMES.collab, 58.2, 29.9, -1);
  f.sofa(51.5, 30.4, 2, 's', '#d98f4e');

  // Locker room 5B: 135 small lockers either side of the way in from the collaboration space and along the south wall.
  smallLockers('B', 50.8, 31.15, 1, 5);
  smallLockers('B', 58.1, 31.15, 1, 5);
  smallLockers('B', 54.5, 39.85, -1, 17);
  for (const x of [51.5, 57.5]) f.solid('bench', x, 35.5, 2, 0.4, 0.45, '#a9784a');

  // The promenade: planters and benches along the walkway, extinguishers and clocks on solid walls.
  f.planter(29, 23, 2, 'z');
  f.planter(42, 27.2, 2, 'x');
  f.solid('bench', 30.5, 11.5, 2, 0.45, 0.45, WOOD);
  // Round the corner from the elevators: the lobby's east wall has the floor plan.
  f.extinguisher(39.2, 10.15, 'n');
  f.extinguisher(16.15, 6.6, 'w');
  f.extinguisher(42.85, 5, 'e');
  f.extinguisher(21.85, 33.3, 'e');
  f.extinguisher(16.15, 15.6, 'w');
  f.extinguisher(51.85, 11.2, 'e');
  f.clock(27.15, 4, 'w');
  f.clock(42.85, 9.2, 'e');
}
