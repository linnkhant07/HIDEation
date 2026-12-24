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
  const f = furnish(5, out, { detail: true });
  const { desk, locker, smallLockers } = f;
  const [WOOD, LIGHT, GRASS] = ['#6b4a32', '#c9a77c', '#5d8a4a'];
  // A cafeteria table with a chair on its north and south sides.
  const dining = (x: number, z: number) => {
    f.table(x, z, 1.4, 0.8, LIGHT);
    f.drawn('napkins', x, z, 0.12, 0.08, 0.75, 0.85, '#8f9ba0');
    f.drawn('napkin', x, z, 0.1, 0.05, 0.85, 0.89, '#f7f6f0');
    f.drawn('salt', x - 0.13, z, 0.04, 0.04, 0.75, 0.83, '#f2efe6');
    f.drawn('pepper', x + 0.13, z, 0.04, 0.04, 0.75, 0.83, '#3a4046');
    for (const dx of [-0.35, 0.35]) { f.chair(x + dx, z - 0.65, 'n', '#a8483a'); f.chair(x + dx, z + 0.65, 's', '#a8483a'); }
  };

  // Music room: a piano, a drum kit, an amplifier and a sofa.
  f.rug(4.5, 2.6, 3, 2, '#3e4a5a');
  f.solid('piano', 2.4, 4.4, 1.6, 1.4, 1, '#1b1b1d');
  f.drawn('piano-shelf', 2.4, 5.16, 1.5, 0.14, 0.68, 0.74, '#1b1b1d');
  f.drawn('piano-keys', 2.4, 5.17, 1.36, 0.13, 0.74, 0.765, '#f2efe6');
  for (let i = 0; i < 13; i++) if (i % 7 !== 2 && i % 7 !== 6) f.drawn('piano-sharp', 1.8 + i * 0.1, 5.14, 0.035, 0.07, 0.765, 0.785, '#1b1b1d');
  f.drawn('piano-lid', 2.4, 4.4, 1.64, 1.44, 1, 1.035, '#2c2c30');
  f.drawn('piano-stand', 2.4, 4.85, 0.7, 0.03, 1.035, 1.3, '#2c2c30');
  for (const s of [-1, 1]) f.drawn('piano-music', 2.4 + s * 0.12, 4.872, 0.21, 0.012, 1.05, 1.32, '#f7f6f0');
  for (const dx of [-0.12, 0, 0.12]) f.drawn('piano-pedal', 2.4 + dx, 5.13, 0.05, 0.08, 0.05, 0.08, '#c79a2b');
  f.drawn('stool-pad', 2.4, 5.5, 0.76, 0.32, 0.5, 0.55, '#7a2e2e');
  f.solid('piano-stool', 2.4, 5.5, 0.8, 0.35, 0.5, '#2c2f33');
  f.solid('drums', 6.2, 1.5, 1.6, 1.2, 0.8, '#7a2e2e');
  // The kit: a bass drum's face, toms and a snare with pale skins, and cymbals on stands.
  for (const [dx, dz, w, h] of [[-0.35, -0.25, 0.44, 0.2], [0.2, -0.25, 0.44, 0.2], [0.5, 0.3, 0.42, 0.14], [-0.5, 0.3, 0.46, 0.1]]) {
    f.drawn('drum', 6.2 + dx, 1.5 + dz, w, w, 0.8, 0.8 + h, '#a8483a');
    f.drawn('drum-rim', 6.2 + dx, 1.5 + dz, w + 0.03, w + 0.03, 0.77 + h, 0.79 + h, '#c3c9ce');
    f.drawn('drum-skin', 6.2 + dx, 1.5 + dz, w - 0.03, w - 0.03, 0.8 + h, 0.81 + h, '#f2efe6');
  }
  f.drawn('bass-drum', 6.2, 2.11, 0.74, 0.02, 0.03, 0.77, '#c3c9ce');
  f.drawn('bass-skin', 6.2, 2.115, 0.62, 0.03, 0.09, 0.71, '#f2efe6');
  for (const s of [-1, 1]) { f.drawn('cymbal-stand', 6.2 + s * 0.7, 1.05, 0.03, 0.03, 0.8, 1.3, '#8f9ba0'); f.drawn('cymbal', 6.2 + s * 0.7, 1.05, 0.44, 0.44, 1.3, 1.32, '#c79a2b'); }
  f.drawn('amp-grille', 8.3, 0.757, 0.7, 0.014, 0.08, 0.58, '#5d666e');
  f.drawn('amp-strip', 8.3, 0.757, 0.7, 0.014, 0.63, 0.75, '#c9b48a');
  for (let i = 0; i < 5; i++) f.drawn('amp-knob', 8.06 + i * 0.12, 0.775, 0.05, 0.05, 0.665, 0.715, '#14181b');
  f.solid('amp', 8.3, 0.5, 0.8, 0.5, 0.8, '#2c2f33');
  f.sofa(5.9, 7.2, 2.2, 's', '#6b5a7a');
  locker(8.3, 8.85, -1);
  f.plant(0.6, 8.4);
  f.plant(8.4, 2.6);

  // Workshop: craft desks, a big workbench in the middle and a locker.
  desk(NAMES.workshop5, 10.9, 1.1, 1);
  desk(NAMES.workshop5, 14.1, 1.1, 1);
  desk(NAMES.workshop5, 10.4, 7.9, -1);
  f.workbench(12.5, 4.5, 2, 1, 0.9, '#7a6a55', { room: NAMES.workshop5, front: 's' });
  for (let i = 0; i < 5; i++) { f.drawn('paint-pot', 12.5 + i * 0.13, 4.45, 0.1, 0.1, 0.94, 1.06, '#e7e2d6'); f.drawn('paint', 12.5 + i * 0.13, 4.45, 0.08, 0.08, 1.06, 1.066, ['#d98f4e', '#2f6f9f', '#3d8a57', '#b5483c', '#c79a2b'][i]); }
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
  f.drawn('column-foot', 7.2, 16.9, 0.7, 0.7, 0, 0.16, '#b39c70');
  f.drawn('column-cap', 7.2, 16.9, 0.72, 0.72, 1.68, 1.84, '#b39c70');
  for (const u of [-0.2, 0, 0.2]) { f.drawn('column-flute', 7.2 + u, 16.9, 0.06, 0.616, 0.16, 1.68, '#a48e63'); f.drawn('column-flute', 7.2, 16.9 + u, 0.616, 0.06, 0.16, 1.68, '#a48e63'); }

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
    f.drawn('softbox-rim', x, 2.6, 0.74, 0.74, 2.38, 2.44, '#22262a');
    f.drawn('softbox-foot', x, 2.6, 0.7, 0.08, 0, 0.05, '#22262a');
    f.drawn('softbox-foot', x, 2.6, 0.08, 0.7, 0, 0.055, '#22262a');
    f.drawn('softbox-clamp', x, 2.6, 0.36, 0.36, 1.2, 1.28, '#5d666e');
  }
  f.solid('stool', 23, 2.2, 0.45, 0.45, 0.6, '#b23a2e');
  f.solid('tripod', 23, 6.2, 0.4, 0.4, 1.4, '#2c2f33');
  f.drawn('camera-body', 23, 6.2, 0.3, 0.2, 1.4, 1.6, '#1b1b1d');
  f.drawn('camera-lens', 23, 6.03, 0.14, 0.16, 1.43, 1.57, '#3a4046');
  f.drawn('camera-glass', 23, 5.948, 0.1, 0.006, 1.45, 1.55, '#5aa8e0', 'glow');
  f.drawn('camera-screen', 23, 6.303, 0.2, 0.008, 1.44, 1.56, '#7fb4c9', 'glow');
  f.drawn('camera-flash', 23, 6.2, 0.1, 0.1, 1.6, 1.66, '#3a4046');
  for (const [w, d] of [[0.8, 0.05], [0.05, 0.8]]) f.drawn('tripod-foot', 23, 6.2, w, d, 0, w > d ? 0.05 : 0.055, '#14181b');
  f.drawn('backdrop-roll', 23, 0.42, 3.4, 0.2, 2.56, 2.76, '#d5cfc2');
  for (const x of [22, 24]) f.drawn('studio-mark', x, 2.2, 0.3, 0.04, 0.026, 0.031, '#b5483c');
  f.drawn('stool-pad', 23, 2.2, 0.42, 0.42, 0.6, 0.65, '#7d2a22');
  desk(NAMES.photo, 25.8, 11.9, -1, { screens: 2 });
  locker(20, 12.85, -1);
  f.crate(19.8, 9.6, 0.7, 0.7);
  f.cabinet(19.6, 2.5, 0.5, 1.6, 1.2, undefined, { room: NAMES.photo, front: 'e' });

  // Design studio: desks in its four corners and one in the middle, between the ways through.
  desk(NAMES.design, 20.3, 14.1, 1, { screens: 2 });
  desk(NAMES.design, 25.7, 14.1, 1, { screens: 2 });
  desk(NAMES.design, 23, 16.5, 1);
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
  f.armchair(57.6, 3.6, 'e', '#d98f4e', '#f0c08a');
  f.border(55, 3.6, 4, 4, '#e0b85a');
  f.cooler(51, 5);
  const vending = f.machine('vending', 'Vending Machine', 58, 9.4, 0.8, 0.7, 1.8, '#b23a2e', { room: NAMES.staffLounge, front: 'n', low: 0.5, noun: 'Flap' });
  vending.face('glass', 0.08, 0.56, 0.62, 1.66, 0.012, '#b9d6e8', 'glow');
  for (let row = 0; row < 4; row++) {
    vending.face(`shelf-${row}`, 0.08, 0.58, 0.66 + row * 0.25, 0.68 + row * 0.25, 0.03, '#5d666e');
    for (let i = 0; i < 5; i++) vending.face(`snack-${row}-${i}`, -0.14 + i * 0.11, 0.075, 0.68 + row * 0.25, 0.8 + row * 0.25 + (i % 2) * 0.03, 0.024, ['#c79a2b', '#3d8a57', '#b5483c', '#2f6f9f', '#d98f4e'][(i + row * 2) % 5]);
  }
  vending.face('keypad', -0.3, 0.12, 1.1, 1.35, 0.02, '#22262a');
  vending.face('price', -0.3, 0.09, 1.28, 1.33, 0.026, '#5fd38a', 'glow');
  vending.face('coin-slot', -0.3, 0.05, 0.9, 1, 0.025, '#d5d8d9');
  locker(59.4, 9.85, -1);
  locker(50.6, 0.15, 1);
  f.plant(59.5, 0.5);

  // Games room: a pool table, arcade machines and beanbags.
  f.solid('pool-table', 56.5, 13.4, 2.2, 1.2, 0.85, '#2e6b3f');
  // Wooden rails round the cloth, six pockets, the balls set up and a cue lying across.
  for (const s of [-1, 1]) { f.drawn('pool-rail', 56.5, 13.4 + s * 0.59, 2.3, 0.12, 0.8, 0.9, WOOD); f.drawn('pool-rail', 56.5 + s * 1.09, 13.4, 0.12, 1.06, 0.8, 0.9, WOOD); }
  for (const dx of [-1.02, 0, 1.02]) for (const s of [-1, 1]) f.drawn('pool-pocket', 56.5 + dx, 13.4 + s * 0.52, 0.11, 0.11, 0.85, 0.905, '#14181b');
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) f.drawn('pool-ball', 56.95 + row * 0.062, 13.4 + (i - row / 2) * 0.066, 0.05, 0.05, 0.85, 0.9, ['#c79a2b', '#2f6f9f', '#b5483c', '#3b2e6b', '#d98f4e', '#3d8a57', '#14181b'][(row * 3 + i) % 7]);
  f.drawn('cue-ball', 55.9, 13.4, 0.05, 0.05, 0.85, 0.9, '#f7f6f0');
  f.drawn('cue', 56.2, 13.72, 1.4, 0.025, 0.85, 0.875, '#c9a77c');
  for (const s of [-1, 1]) f.drawn('pool-leg', 56.5 + s * 0.95, 13.4, 0.22, 1.24, 0, 0.7, WOOD);
  for (const x of [53.5, 54.4]) {
    const arcade = f.machine('arcade', 'Arcade Machine', x, 15.4, 0.7, 0.7, 1.8, '#3b2e6b', { room: NAMES.games, front: 'n', low: 0.55, noun: 'Coin Door' });
    arcade.face('screen', 0, 0.5, 1.14, 1.5, 0.02, '#14181b');
    arcade.face('picture', 0, 0.44, 1.17, 1.47, 0.026, x === 53.5 ? '#5aa8e0' : '#5fd38a', 'glow');
    [[-0.12, 1.25], [0, 1.25], [0.12, 1.25], [-0.06, 1.35], [0.06, 1.35]].forEach(([u, y], i) => arcade.face(`sprite-${i}`, u, 0.05, y, y + 0.05, 0.03, i % 2 ? '#c79a2b' : '#b5483c', 'glow'));
    arcade.face('title', 0, 0.6, 1.58, 1.74, 0.02, x === 53.5 ? '#e0b52e' : '#d65a8a', 'glow');
    arcade.face('desk', 0, 0.66, 0.86, 0.94, 0.2, '#22262a');
    f.drawn('joystick', x - 0.17, 14.94, 0.03, 0.03, 0.94, 1.04, '#8f9ba0');
    f.drawn('joystick-ball', x - 0.17, 14.94, 0.06, 0.06, 1.04, 1.1, '#b5483c');
    for (let i = 0; i < 4; i++) f.drawn('arcade-button', x + 0.03 + (i % 2) * 0.09, 14.9 + Math.floor(i / 2) * 0.08, 0.05, 0.05, 0.94, 0.955, ['#c79a2b', '#3d8a57', '#2f6f9f', '#b5483c'][i]);
    arcade.face('stripe', 0, 0.68, 0.66, 0.72, 0.012, '#d65a8a');
  }
  f.solid('beanbag', 58.6, 12.4, 0.8, 0.8, 0.5, '#d98f4e');
  f.solid('beanbag', 58.6, 14.6, 0.8, 0.8, 0.5, '#3d8a57');
  for (const [z, c] of [[12.4, '#e6a76c'], [14.6, '#5aa56f']] as const) { f.drawn('beanbag-top', 58.6, z, 0.62, 0.62, 0.5, 0.58, c); f.drawn('beanbag-seam', 58.6, z, 0.03, 0.812, 0.02, 0.51, c); f.drawn('beanbag-seam', 58.6, z, 0.812, 0.03, 0.02, 0.51, c); f.drawn('beanbag-knot', 58.6, z, 0.1, 0.1, 0.58, 0.62, '#6b4a32'); }
  locker(59.4, 15.85, -1);

  // Indoor garden: a hedge, two trees, a bench and grass in each corner, round a fountain where the paths cross.
  for (const [x, side] of [[34, -1], [43, 1]] as const) for (const [z, out] of [[16.3, -1], [23.7, 1]] as const) {
    f.rug(x, z, 5.4, 3.6, GRASS);
    f.planter(x, z, 3.6, 'x', 1.25);
    f.plant(x + side * 2, z - out * 1.5, 2.4);
    f.solid('bench', x, z + out * 1.7, 1.8, 0.45, 0.45, WOOD);
    for (const dz of [-0.075, 0.075]) f.drawn('bench-gap', x, z + out * 1.7 + dz, 1.78, 0.015, 0.45, 0.453, '#3f2a1b');
    // Tufts of grass and flowers in the bed, along both sides of the hedge.
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const [fx, fz] = [x - 2 + i * 0.5, z + s * (0.62 + (i % 3) * 0.16)];
      f.drawn('tuft', fx, fz, 0.14, 0.1, 0.02, 0.12 + (i % 3) * 0.03, i % 2 ? '#4b8048' : '#6fa05a');
      if (i % 2 === (s > 0 ? 1 : 0)) f.drawn('flower', fx + 0.02, fz, 0.06, 0.06, 0.1, 0.19, ['#e0b52e', '#d65a8a', '#f2efe6', '#8a5fb5'][(i + s + 1) % 4]);
    }
  }
  f.solid('fountain', 38.5, 20, 1.2, 1.2, 0.6, '#b9b2a3');
  f.drawn('fountain-water', 38.5, 20, 1, 1, 0.6, 0.62, '#5aa8e0', 'glow');
  f.drawn('fountain-spout', 38.5, 20, 0.16, 0.16, 0.62, 1.1, '#b9b2a3');
  f.drawn('fountain-rim', 38.5, 20, 1.26, 1.26, 0.52, 0.58, '#d9d4c8');
  f.drawn('fountain-foot', 38.5, 20, 1.3, 1.3, 0, 0.1, '#a7a093');
  f.drawn('fountain-bowl', 38.5, 20, 0.56, 0.56, 0.95, 1.04, '#d9d4c8');
  f.drawn('fountain-bowl-water', 38.5, 20, 0.48, 0.48, 1.04, 1.05, '#5aa8e0', 'glow');
  for (const [dx, dz] of [[0.265, 0], [-0.265, 0], [0, 0.265], [0, -0.265]]) f.drawn('fountain-fall', 38.5 + dx, 20 + dz, dx ? 0.03 : 0.1, dx ? 0.1 : 0.03, 0.62, 1, '#bfe0ea', 'glow');
  f.drawn('fountain-tip', 38.5, 20, 0.05, 0.05, 1.1, 1.3, '#bfe0ea', 'glow');

  // Kitchen: counters along the north wall, an island, a fridge and a locker.
  f.kitchen(3.4, 23.5, 5.6, 0.7, 0.9, '#d8cfc0', { room: NAMES.kitchen, front: 's', title: 'Counter' });
  f.cupboard(4.5, 23.33, 1.4, 0.36, 0.65, '#e4dccf', { room: NAMES.kitchen, front: 's', bottom: 1.55, rows: 1 });
  for (const dx of [-0.15, 0.15]) for (const dz of [-0.13, 0.13]) f.drawn('hob', 2 + dx, 23.5 + dz, 0.17, 0.17, 0.96, 0.966, '#5d666e');
  f.drawn('pan', 1.85, 23.63, 0.22, 0.22, 0.966, 1.08, '#b5483c');
  f.drawn('pan-lid', 1.85, 23.63, 0.23, 0.23, 1.08, 1.1, '#8f9ba0');
  f.drawn('hood-flue', 2, 23.3, 0.3, 0.3, 2.3, 3.4, '#8f9ba0');
  f.drawn('hood-filter', 2, 23.4, 0.6, 0.4, 1.88, 1.9, '#5d666e');
  f.drawn('tap', 4.6, 23.26, 0.05, 0.05, 0.94, 1.2, '#7d868b');
  f.drawn('chopping-board', 5.6, 23.55, 0.4, 0.26, 0.94, 0.965, '#c9a77c');
  for (let i = 0; i < 3; i++) f.drawn('jar', 2.7 + i * 0.16, 23.28, 0.11, 0.11, 0.94, 1.12, ['#c79a2b', '#b5653f', '#3d8a57'][i]);
  f.drawn('counter-top', 3.4, 23.5, 5.64, 0.74, 0.9, 0.94, '#4f5358');
  f.drawn('stove', 2, 23.5, 0.6, 0.55, 0.94, 0.96, '#22262a');
  f.drawn('hood', 2, 23.4, 0.7, 0.5, 1.9, 2.3, '#8f9ba0');
  f.drawn('sink', 4.6, 23.5, 0.55, 0.42, 0.935, 0.95, '#8f9ba0');
  f.kitchen(3.5, 26.8, 2.4, 1, 0.9, '#d8cfc0', { room: NAMES.kitchen, front: 'n', title: 'Island' });
  f.drawn('island-top', 3.5, 26.8, 2.46, 1.06, 0.9, 0.94, '#8a6240');
  f.drawn('tray', 3, 26.8, 0.5, 0.36, 0.94, 0.955, '#8f9ba0');
  for (let i = 0; i < 6; i++) f.drawn('bun', 2.85 + (i % 3) * 0.15, 26.72 + Math.floor(i / 3) * 0.16, 0.1, 0.1, 0.955, 1.01, '#c98f4e');
  f.drawn('bowl', 4.1, 26.75, 0.3, 0.3, 0.94, 1.04, '#e7e2d6');
  for (const [dx, dz, c] of [[-0.05, 0, '#b5483c'], [0.05, 0.05, '#c79a2b'], [0.04, -0.06, '#3d8a57']] as const) f.drawn('fruit', 4.1 + dx, 26.75 + dz, 0.09, 0.09, 1.04, 1.1, c);
  f.fridge(0.55, 29.4, 0.75, 0.75, 1.9, { room: NAMES.kitchen, front: 'e', hinge: 1 });
  locker(6.4, 29.85, -1);

  // Breakout room A: a table for six and a sofa by the cafeteria.
  f.meeting(13.5, 26.6, 3, 1.2, 3, WOOD);
  f.sofa(17.5, 29.4, 2, 's', '#3d8a57');
  locker(9, 29.85, -1);
  f.plant(18.5, 23.6);

  // Cafeteria: a serving counter between the two ways in from the north, and eight tables.
  f.kitchen(8.75, 30.6, 5, 0.7, 1, '#b7a68d', { room: NAMES.cafeteria, front: 's', title: 'Serving Counter' });
  // A glass guard over the food, a till and a stack of trays.
  for (const x of [6.4, 10.95]) f.drawn('guard-post', x, 30.82, 0.04, 0.04, 1.04, 1.5, '#8f9ba0');
  f.drawn('guard', 8.675, 30.82, 4.55, 0.02, 1.2, 1.5, '#cfe6ee', 'glass');
  f.drawn('guard-rail', 8.675, 30.82, 4.6, 0.05, 1.5, 1.53, '#8f9ba0');
  for (let i = 0; i < 4; i++) f.drawn('trays', 6.5, 30.55, 0.36, 0.28, 1.04 + i * 0.025, 1.06 + i * 0.025, i % 2 ? '#a8483a' : '#8e3b30');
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
  f.sideboard(23, 39.4, 1.6, 0.5, 0.8, WOOD, { room: NAMES.largeMeeting, front: 'n', hinge: -1 });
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
