import type { CctvMonitor } from '../cctv.js';
import { monitorDesk } from '../cctv.js';
import type { CameraAnchor } from '../depth.js';
import { at, floorY } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES } from './names.js';

// ---------- Floor 4: the technical grid. Blocks on a grid of streets around a huge server hall with its own service loop ----------

const room = (id: keyof typeof NAMES, kind: RoomKind, rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors ? doors.split(' ') : [], windows });

export const FLOOR_4_ROOMS: readonly RoomPlan[] = [
  room('equipment', 'store', [0, 0, 9, 9], 'e spares'),
  room('spares', 'store', [0, 9, 8, 18], 'e'),
  room('male4', 'washroom', [12, 0, 19, 5], 'w e'),
  room('female4', 'washroom', [12, 5, 19, 10], 'w e'),
  room('helpDesk', 'technical', [22, 0, 27, 10], 'w e s', true),
  room('development', 'office', [43, 0, 60, 6], 'w testLab breakRoom'),
  room('testLab', 'technical', [43, 6, 51, 13], 'w s breakRoom', true),
  room('breakRoom', 'lounge', [51, 6, 60, 16], 'w'),
  room('locker4A', 'locker', [12, 10, 18, 18], 'w e s'),
  room('opsControl', 'technical', [21, 13, 33, 20], 'n s e w', true),
  room('cctvRoom', 'technical', [36, 13, 45, 24], 'n w e networkLab'),
  room('serverHall', 'technical', [15, 24, 30, 36], 'n s e w'),
  room('workshop', 'technical', [0, 23, 12, 32], 'e airPlant'),
  room('airPlant', 'technical', [0, 32, 12, 40], 'e'),
  room('networkLab', 'technical', [33, 24, 46, 32], 'w e itSupport', true),
  room('itSupport', 'office', [33, 32, 46, 40], 'w e'),
  room('hardware', 'store', [49, 21, 60, 28], 'w locker4B'),
  room('locker4B', 'locker', [49, 28, 60, 33], 'w workstations'),
  room('workstations', 'open', [49, 33, 60, 40], 'w'),
];

const camera = (id: string, label: string, from: [number, number], to: [number, number], fov: number): CameraAnchor =>
  ({ id: `tower-cam-4-${id}`, label: `Floor 4 ${label}`, position: at(from[0], floorY(4) + 3, from[1]), lookAt: at(to[0], floorY(4) + 0.5, to[1]), fov });
export const FLOOR_4_CAMERAS: readonly CameraAnchor[] = [
  camera('lobby', 'Elevator Lobby', [33.5, 3.6], [30, 13], 75),
  camera('east-service', 'East Service Corridor', [46.4, 39.5], [48, 24], 70),
  camera('west-service', 'West Service Corridor', [12.4, 39.5], [14, 24], 70),
  camera('server-hall', 'Server Hall', [15.4, 35.6], [26, 25], 75),
  camera('ops', 'Operations Control', [21.5, 13.5], [32, 19], 75),
  camera('development', 'Development Office', [59.5, 0.5], [47, 5], 75),
];

// The security room's monitor, on its east wall, showing every camera.
export const FLOOR_4_MONITORS: readonly CctvMonitor[] = [
  { id: 'tower-cctv-room-monitor', label: 'Security monitoring monitor', position: at(44.4, floorY(4) + 1.15, 21.8), facing: { x: -1, z: 0 } },
];

export function furnishFloor4(out: Parts) {
  const f = furnish(4, out, { detail: true });
  const { desk, locker, smallLockers } = f;
  const [STEEL, DARK] = ['#7d868e', '#3a4046'];


  // Equipment storage: three aisles of shelving, crates and tall lockers.
  for (const x of [1.2, 3.2, 5.2]) f.shelves(x, 3.5, 5.8, 'z', 2.3);
  locker(7, 0.15, 1);
  locker(7.9, 0.15, 1);
  locker(0.6, 8.85, -1);
  f.crate(7.5, 7.5, 0.8, 0.9);
  f.crate(6.6, 7.7, 0.7, 0.6);

  // Spares store: more shelving, two lockers and a crate.
  for (const x of [1, 2.8, 5]) f.shelves(x, 14.05, 4.9, 'z', 2.1);
  locker(0.6, 9.15, 1);
  locker(6.6, 17.85, -1);
  f.crate(7.5, 17.4, 0.7, 0.9);

  // Washrooms.
  f.cubicles(NAMES.male4, 13.6, 0.15, 1, 3);
  f.sinks(15.5, 4.85, -1, 3);
  f.dryer(18.3, 4.85, 's');
  f.cubicles(NAMES.female4, 13.6, 9.85, -1, 3);
  f.sinks(15.5, 5.15, 1, 3);
  f.dryer(18.3, 5.15, 'n');

  // IT help desk: two desks under the window and one facing the doors.
  desk(NAMES.helpDesk, 23.1, 1.1, 1, { screens: 2 });
  desk(NAMES.helpDesk, 25.9, 1.1, 1, { screens: 2 });
  desk(NAMES.helpDesk, 24.6, 4.3, 1);
  f.cabinet(26.6, 3.4, 0.5, 1, 1.2, STEEL, { room: NAMES.helpDesk, front: 'w' });
  f.plant(22.6, 9.4);

  // Development office: a long row under the windows and a short row facing it.
  for (const x of [45, 46.9, 48.8, 50.7, 52.6, 54.5, 56.4]) desk(NAMES.development, x, 1.1, 1, { screens: 2 });
  for (const x of [49.5, 51.4]) desk(NAMES.development, x, 4.9, -1, { screens: 2 });
  locker(59.4, 0.15, 1);
  f.plant(43.6, 5.4);

  // Test lab: benches with screens and a test rig in the middle.
  desk(NAMES.testLab, 44.8, 7.1, 1, { screens: 3 });
  desk(NAMES.testLab, 49.2, 7.1, 1, { screens: 3 });
  desk(NAMES.testLab, 44.9, 11.9, -1, { screens: 2 });
  locker(50.3, 12.85, -1);
  f.solid('test-rig', 47.2, 9.6, 1.4, 0.8, 1, DARK);
  f.drawn('test-rig-lights', 47.2, 9.6, 1.2, 0.6, 1, 1.03, '#5fd38a', 'glow');
  // The rig: a scope, a bench supply and a board under test on top, dials and sockets on its two long sides.
  f.drawn('rig-scope', 46.85, 9.6, 0.4, 0.3, 1.03, 1.33, '#c9ced1');
  f.drawn('rig-scope-screen', 46.85, 9.756, 0.28, 0.012, 1.1, 1.28, '#5aa8e0', 'glow');
  f.drawn('rig-supply', 47.55, 9.55, 0.3, 0.26, 1.03, 1.2, '#5d666e');
  f.drawn('rig-supply-screen', 47.55, 9.686, 0.16, 0.012, 1.1, 1.16, '#e0a43a', 'glow');
  f.drawn('rig-board', 47.2, 9.6, 0.22, 0.3, 1.03, 1.045, '#2f7a4a');
  for (const [dx, dz] of [[-0.05, -0.08], [0.05, 0.02], [-0.03, 0.09]]) f.drawn('rig-chip', 47.2 + dx, 9.6 + dz, 0.05, 0.05, 1.045, 1.06, '#14181b');
  for (const s of [-1, 1]) {
    f.drawn('rig-panel', 47.2, 9.6 + s * 0.406, 1.2, 0.012, 0.55, 0.92, '#5d666e');
    for (let i = 0; i < 6; i++) f.drawn('rig-dial', 46.75 + i * 0.18, 9.6 + s * 0.42, 0.07, 0.03, 0.75, 0.82, i % 2 ? '#c79a2b' : '#e7e2d6');
    for (let i = 0; i < 8; i++) f.drawn('rig-socket', 46.71 + i * 0.14, 9.6 + s * 0.415, 0.04, 0.02, 0.62, 0.66, i % 3 ? '#14181b' : '#b5483c');
  }

  // Staff break room: a kitchenette, sofas round a table, a dining table and the floor's casual posters.
  f.kitchen(58.3, 6.5, 3, 0.7, 0.9, '#b7a68d', { room: NAMES.breakRoom, front: 's' });
  f.cupboard(58.5, 6.33, 1.4, 0.36, 0.65, '#cdbb9c', { room: NAMES.breakRoom, front: 's', bottom: 1.55, rows: 1 });
  f.drawn('tap', 59.1, 6.26, 0.05, 0.05, 0.94, 1.2, '#7d868b');
  f.drawn('coffee-spout', 57.2, 6.73, 0.14, 0.06, 1.14, 1.2, '#8f9ba0');
  f.drawn('coffee-light', 57.2, 6.706, 0.2, 0.012, 1.26, 1.31, '#7fb4c9', 'glow');
  f.drawn('counter-top', 58.3, 6.5, 3.04, 0.74, 0.9, 0.94, '#4f5358');
  f.drawn('coffee', 57.2, 6.5, 0.34, 0.4, 0.94, 1.36, '#2c3237');
  f.drawn('kettle', 58, 6.5, 0.22, 0.22, 0.94, 1.2, '#b23a2e');
  f.drawn('sink', 59.1, 6.5, 0.55, 0.42, 0.935, 0.95, '#8f9ba0');
  f.fridge(59.45, 8, 0.75, 0.75, 1.9, { room: NAMES.breakRoom, front: 'w' });
  f.rug(56, 11, 3.6, 4, '#7d4b44');
  f.sofa(56, 9.4, 2.4, 'n', '#4f6d7a');
  f.table(56, 11, 1.2, 0.6, '#6b4a32', 0.42);
  f.sofa(56, 12.6, 2.4, 's', '#4f6d7a');
  f.table(53.3, 11, 1.2, 1.2, '#8a6a48');
  f.chair(52.4, 11, 'w');
  f.chair(54.2, 11, 'e');
  locker(52.4, 6.15, 1);
  locker(58.6, 15.85, -1);

  // Locker room 4A: 105 small lockers, along the north wall, either side of the south door and on an island.
  smallLockers('A', 15, 10.15, 1, 9);
  smallLockers('A', 12.9, 17.85, -1, 2);
  smallLockers('A', 17.1, 17.85, -1, 2);
  for (const facing of [-1, 1] as const) smallLockers('A', 15, 14, facing, 4);

  // Operations control room: four banks of two desks, either side of the way through.
  for (const x of [23.15, 24.9, 29.1, 30.85]) {
    desk(NAMES.opsControl, x, 14.1, 1, { width: 1.6, screens: 3 });
    desk(NAMES.opsControl, x, 18.9, -1, { width: 1.6, screens: 3 });
  }

  // Security monitoring: the camera monitor on the east wall, and desks.
  for (const x of [37.2, 41.8, 43.8]) desk(NAMES.cctvRoom, x, 14.1, 1, { screens: 2 });
  desk(NAMES.cctvRoom, 37.4, 22.9, -1, { screens: 2 });
  locker(43, 23.85, -1);
  // Its desk stands on this floor.
  for (const entry of FLOOR_4_MONITORS) {
    const desk = monitorDesk(entry);
    const [bottom, top] = [floorY(4), desk.center.y + desk.size.y / 2];
    out.solids.push({ ...desk, center: { ...desk.center, y: (bottom + top) / 2 }, size: { ...desk.size, y: top - bottom } });
  }

  // Server hall: four blocks of racks round a cross of aisles, with cooling units by the east door.
  for (const x of [18.6, 26.2]) for (const z of [25.95, 27.95, 32.05, 34.05]) f.racks(NAMES.serverHall, x, z, 6, z < 30 === (z === 25.95 || z === 32.05) ? 's' : 'n', z === 25.95 || z === 32.05 ? [0, 4] : [2]);
  for (const z of [25.5, 34.5]) {
    f.solid('cooling-unit', 29.5, z, 0.7, 1.6, 2.1, '#c9ced1');
    for (let i = 0; i < 6; i++) f.drawn('cooling-grille', 29.145, z, 0.014, 1.3, 0.35 + i * 0.13, 0.42 + i * 0.13, '#5d666e');
    f.drawn('cooling-panel', 29.14, z - 0.35, 0.02, 0.36, 1.45, 1.7, '#22262a');
    f.drawn('cooling-reading', 29.135, z - 0.35, 0.03, 0.24, 1.52, 1.63, '#5aa8e0', 'glow');
    f.drawn('cooling-seam', 29.145, z, 0.014, 0.02, 0.1, 2, '#8f9ba0');
    f.drawn('cooling-top', 29.5, z, 0.6, 1.3, 2.1, 2.14, '#5d666e');
  }

  // Maintenance workshop: two desks, a workbench, a tool cart, shelving and lockers.
  desk(NAMES.workshop, 2.2, 24.1, 1);
  desk(NAMES.workshop, 9.5, 24.1, 1);
  f.workbench(6, 27.2, 2.6, 1, 0.9, '#7a6a55', { room: NAMES.workshop, front: 's' });
  f.drawn('toolbox', 6.75, 27.2, 0.5, 0.25, 0.94, 1.12, '#b23a2e');
  f.drawn('toolbox-lid', 6.75, 27.2, 0.52, 0.27, 1.1, 1.14, '#8e2c22');
  f.drawn('toolbox-handle', 6.75, 27.2, 0.2, 0.03, 1.14, 1.19, '#22262a');
  f.toolChest('Tool Cart', 3.5, 29.2, 0.8, 0.5, 0.9, '#b23a2e', { room: NAMES.workshop, front: 'n' });
  f.shelves(2.5, 31.6, 3, 'x', 2);
  locker(9.2, 31.85, -1);
  locker(10.2, 31.85, -1);
  f.crate(0.7, 29.5, 0.8, 0.8);
  f.crate(11.3, 24.6, 0.8, 0.9);

  // Air handling plant: two air handlers with ducts to the ceiling, a pump, a water tank and a locker.
  f.solid('air-handler', 3, 36.6, 3.6, 2.2, 2.3, '#9aa3a8');
  f.solid('air-duct', 3, 36.6, 1.2, 1, 3.4, '#b8bfc4', 2.3);
  f.solid('air-handler', 7.7, 34.4, 2.2, 1.6, 2, '#9aa3a8');
  f.solid('air-duct', 7.7, 34.4, 0.8, 0.7, 3.4, '#b8bfc4', 2);
  f.solid('pump', 1.2, 33.2, 0.9, 0.7, 0.9, '#3f6f93');
  f.solid('water-tank', 9.4, 38.9, 1.6, 1.2, 1.8, '#6f8796');
  // Louvres, access panels with latches, gauges and fan boxes on the air handlers; bands round the ducts.
  for (const [x, z, w, d, h] of [[3, 36.6, 3.6, 2.2, 2.3], [7.7, 34.4, 2.2, 1.6, 2]] as const) for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) f.drawn('handler-louvre', x - w * 0.22, z + s * (d / 2 + 0.006), w * 0.4, 0.012, 0.5 + i * 0.17, 0.56 + i * 0.17, '#5d666e');
    f.drawn('handler-hatch', x + w * 0.24, z + s * (d / 2 + 0.008), w * 0.36, 0.016, 0.3, h - 0.3, '#b8bfc4');
    f.drawn('handler-latch', x + w * 0.1, z + s * (d / 2 + 0.02), 0.04, 0.04, 1, 1.2, '#3a4046');
    f.drawn('handler-gauge', x + w * 0.3, z + s * (d / 2 + 0.02), 0.14, 0.04, 1.4, 1.54, '#f7f6f0');
    f.drawn('handler-label', x + w * 0.3, z + s * (d / 2 + 0.01), 0.3, 0.02, 1.1, 1.2, '#e0b52e');
    f.drawn('handler-foot', x, z + s * (d / 2 - 0.05), w + 0.02, 0.12, 0, 0.1, '#3a4046');
  }
  for (const [x, z, w, d, from] of [[3, 36.6, 1.2, 1, 2.3], [7.7, 34.4, 0.8, 0.7, 2]] as const) for (const y of [from + 0.02, from + 0.55, from + 0.95]) f.drawn('air-band', x, z, w + 0.05, d + 0.05, y, y + 0.05, '#8f979e');
  // The pump's motor, flange and pipe to the wall; bands, a level glass, a valve and a pipe on the tank.
  f.drawn('pump-motor', 1.2, 33.2, 0.5, 0.42, 0.9, 1.2, '#2c3135');
  for (let i = 0; i < 4; i++) f.drawn('pump-fin', 1.05 + i * 0.1, 33.2, 0.03, 0.46, 0.92, 1.22, '#4a5157');
  f.drawn('pump-flange', 1.2, 33.56, 0.4, 0.04, 0.25, 0.65, '#c79a2b');
  f.drawn('pump-foot', 1.2, 33.2, 1, 0.8, 0, 0.08, '#3a4046');
  for (const y of [0.3, 0.9, 1.5]) f.drawn('tank-band', 9.4, 38.9, 1.62, 1.22, y, y + 0.06, '#4f6472');
  f.drawn('tank-level', 9.9, 38.285, 0.08, 0.03, 0.4, 1.45, '#cfe6ee', 'glow');
  f.drawn('tank-level-mark', 9.9, 38.275, 0.12, 0.05, 1.02, 1.05, '#b5483c');
  f.drawn('tank-valve', 9, 38.25, 0.2, 0.1, 0.42, 0.62, '#b5483c');
  f.drawn('tank-label', 9.35, 38.29, 0.4, 0.02, 1.1, 1.3, '#f2efe6');
  f.drawn('tank-hatch', 9.4, 38.9, 0.6, 0.6, 1.8, 1.86, '#4f6472');
  locker(9.8, 32.15, 1);

  // Network lab: desks along the north wall and two rows of racks along the south.
  for (const x of [34.9, 36.8, 43, 44.9]) desk(NAMES.networkLab, x, 25.1, 1, { screens: 2 });
  f.racks(NAMES.networkLab, 36.1, 31, 5, 'n', [1]);
  f.racks(NAMES.networkLab, 42.9, 31, 5, 'n', [3]);
  locker(45.4, 31.85, -1);

  // IT support office.
  for (const x of [35, 36.9, 42.1, 44]) desk(NAMES.itSupport, x, 33.1, 1, { screens: 2 });
  for (const x of [38, 41]) desk(NAMES.itSupport, x, 38.9, -1, { screens: 2 });
  locker(34.2, 39.85, -1);
  f.cabinet(45.55, 39.2, 0.5, 1.2, 1.2, STEEL, { room: NAMES.itSupport, front: 'w' });

  // Hardware store: shelving aisles either side of the way to the locker room, with crates.
  for (const x of [52, 56, 58]) f.shelves(x, 23.8, 4, 'z', 2.3);
  locker(50, 27.85, -1);
  locker(58.6, 27.85, -1);
  f.crate(51.6, 27.3, 0.7, 0.8);
  f.crate(57.2, 27.3, 0.7, 0.8);

  // Locker room 4B: 120 small lockers in four banks, clear of both doorways.
  smallLockers('B', 51.4, 28.15, 1, 7);
  smallLockers('B', 57.6, 28.15, 1, 7);
  smallLockers('B', 50.8, 32.85, -1, 5);
  smallLockers('B', 58.1, 32.85, -1, 5);

  // Staff workstations: open-plan desks along the south windows and the north wall.
  for (const x of [50.6, 52.5, 54.4, 56.3, 58.2]) desk(NAMES.workstations, x, 38.9, -1);
  for (const x of [51, 57.8]) desk(NAMES.workstations, x, 34.1, 1);

  // The streets: planters by the stairs, extinguishers and clocks on solid walls.
  f.planter(33.55, 8, 2, 'z');
  f.planter(40.4, 6, 2, 'z');
  f.extinguisher(11.85, 5.2, 'e');
  f.extinguisher(35.85, 15.5, 'e');
  f.extinguisher(48.85, 32.7, 'e');
  f.extinguisher(12.15, 32.8, 'w');
  f.extinguisher(30.15, 26.5, 'w');
  f.clock(19.15, 5, 'w');
  f.clock(48.85, 22.3, 'e');
  f.clock(14.85, 33.5, 'e');
}
