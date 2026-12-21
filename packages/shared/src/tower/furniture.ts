import { workstation } from '../desks.js';
import { doorway } from '../doors.js';
import { lockerCabinet, lockerGrid } from '../lockers.js';
import { PLAN_D, PLAN_W, ROOM_H, at, box, floorY, hangSign } from './build.js';
import type { Parts } from './build.js';

// ---------- Furniture for one floor, in plan coordinates ----------
//
// Everything that stands on the floor is solid. Things on walls and small things on tables are only drawn.
// `facing` is the z direction the front points: 1 is south, -1 is north. Desks and lockers only come in those two.

export type Facing = 1 | -1;
type Along = 'x' | 'z';
const LOCKER_COLORS = ['#b5483c', '#2f6f9f', '#3d8a57', '#c79a2b', '#b9692c', '#73508f'];

// A cubicle's width, middle of one partition to the next, and its depth from the wall to its door.
export const CUBICLE_W = 1.4;
export const CUBICLE_D = 2.1;

export function furnish(floor: number, out: Parts) {
  const y0 = floorY(floor);
  const counts = new Map<string, number>();
  const name = (kind: string) => {
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    return `f${floor}-${kind}-${n}`;
  };
  // A box standing `bottom` above the floor.
  const solid = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: 'glass' | 'glow') =>
    out.solids.push(box(id, x, y0 + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  const drawn = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: 'glass' | 'glow') =>
    out.decor.push(box(id, x, y0 + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  const turned = (along: Along, length: number, across: number): [number, number] => along === 'x' ? [length, across] : [across, length];

  const kit = {
    solid: (kind: string, x: number, z: number, w: number, d: number, top: number, color: string, bottom = 0) =>
      solid(name(kind), x, z, w, d, bottom, top, color),
    drawn: (kind: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: 'glass' | 'glow') =>
      drawn(name(kind), x, z, w, d, bottom, top, color, look),

    // A desk to hide under, with its chair on the `facing` side, a screen and a keyboard.
    desk(room: string, x: number, z: number, facing: Facing, o: { width?: number; color?: string; screens?: number } = {}) {
      const id = name('desk');
      const n = counts.get(`desk in ${room}`) ?? 0;
      counts.set(`desk in ${room}`, n + 1);
      const { desk, solids, drawn: parts } = workstation({
        id, label: `${room} Desk ${n + 1}`, x: x - PLAN_W / 2, z: z - PLAN_D / 2, floor: y0, width: o.width ?? 1.7, depth: 1, facing, color: o.color,
      });
      out.desks.push(desk);
      out.solids.push(...solids);
      out.decor.push(...parts);
      const screens = o.screens ?? 1;
      for (let i = 0; i < screens; i++) {
        const sx = x + (i - (screens - 1) / 2) * 0.62;
        drawn(`${id}-screen-${i}`, sx, z - facing * 0.22, 0.56, 0.04, 0.95, 1.29, '#20262c');
        drawn(`${id}-picture-${i}`, sx, z - facing * 0.195, 0.5, 0.012, 0.98, 1.26, '#7fb4c9', 'glow');
        drawn(`${id}-stand-${i}`, sx, z - facing * 0.22, 0.08, 0.1, 0.8, 0.95, '#20262c');
      }
      drawn(`${id}-keys`, x, z + facing * 0.18, 0.44, 0.15, 0.8, 0.82, '#3b4148');
      drawn(`${id}-paper`, x + 0.6, z + facing * 0.12, 0.22, 0.3, 0.8, 0.81, '#f2efe6');
      drawn(`${id}-mouse`, x + 0.32, z + facing * 0.18, 0.07, 0.11, 0.8, 0.83, '#20262c');
      // Something different at the left of each desk, so no two neighbours match.
      const nth = counts.get('desk')!;
      const [lx, lz] = [x - 0.6, z];
      const put = (part: string, dx: number, dz: number, w: number, d: number, from: number, until: number, color: string, look?: 'glow') =>
        drawn(`${id}-${part}`, lx + dx, lz + dz, w, d, 0.8 + from, 0.8 + until, color, look);
      const bright = ['#b5483c', '#2f6f9f', '#3d8a57', '#c79a2b'][nth % 4];
      if (nth % 5 === 0) { put('lamp-foot', 0, 0, 0.16, 0.16, 0, 0.02, '#2c3237'); put('lamp-arm', 0, 0, 0.025, 0.025, 0.02, 0.38, '#2c3237'); put('lamp-head', 0.06, 0, 0.22, 0.12, 0.36, 0.43, '#f3d98a', 'glow'); }
      else if (nth % 5 === 1) for (let i = 0; i < 4; i++) put(`folder-${i}`, (i % 2) * 0.02, 0, 0.24, 0.31, i * 0.035, i * 0.035 + 0.035, ['#2f6f9f', '#e8e2d2', '#b5483c', '#5d666e'][i]);
      else if (nth % 5 === 2) { put('phone', 0, 0, 0.2, 0.2, 0, 0.05, '#2c3237'); put('receiver', -0.07, 0, 0.05, 0.2, 0.05, 0.085, '#14181b'); }
      else if (nth % 5 === 3) { put('pot', 0, 0, 0.12, 0.12, 0, 0.1, '#e7e2d6'); put('sprout', 0, 0, 0.17, 0.17, 0.1, 0.27, '#4f864b'); }
      else { put('frame', 0, 0, 0.16, 0.03, 0, 0.2, '#6b4a32'); put('photo', 0, facing * 0.017, 0.12, 0.006, 0.03, 0.17, '#a9c8d6'); }
      put('mug', 0.24, facing * 0.22, 0.08, 0.08, 0, 0.1, bright);
    },

    // A tall locker to hide in. `back` is the z of the wall behind it. These never go in locker rooms. The door shows
    // only its number on this floor; the ID behind it, such as 1L07, is the one the game uses.
    locker(x: number, back: number, facing: Facing, color?: string) {
      const id = name('locker');
      const n = counts.get('locker')!;
      const tag = String(n).padStart(2, '0');
      const paint = color ?? LOCKER_COLORS[n % LOCKER_COLORS.length];
      const { locker, solids } = lockerCabinet({
        id, label: `Locker ${tag}`, tag, x: x - PLAN_W / 2, bottom: y0, frontZ: back + facing * 0.8 - PLAN_D / 2, facing,
        width: 0.8, height: 2, depth: 0.8, frame: paint, doorColor: paint,
      });
      out.lockers.push({ ...locker, id: `${floor}L${tag}` });
      out.solids.push(...solids);
    },
    // A bank of small lockers for items. Nobody fits inside. `room` is the locker room's letter: its lockers have the IDs
    // 1A01, 1A02 and so on, counted on from bank to bank, and their doors show just 01, 02...
    // A bank of small lockers, 0.6 m wide and five high (2.3 m), numbered on from the last bank in the same room.
    smallLockers(room: string, x: number, back: number, facing: Facing, cols: number, rows = 5) {
      const id = name('bank');
      const bank = counts.get('bank')!;
      const before = counts.get(`lockers in ${room}`) ?? 0;
      counts.set(`lockers in ${room}`, before + cols * rows);
      const { lockers, solids } = lockerGrid({
        id, x: x - PLAN_W / 2, bottom: y0, frontZ: back + facing * 0.5 - PLAN_D / 2, facing, cols, rows, cellWidth: 0.6, cellHeight: 0.46, depth: 0.5,
        frame: '#c9c4b6', doorColor: (col, row) => LOCKER_COLORS[(col + row * 2 + bank) % LOCKER_COLORS.length],
        label: n => { const tag = String(before + n).padStart(2, '0'); return { id: `${floor}${room}${tag}`, label: `Locker ${tag}`, tag }; },
      });
      out.lockers.push(...lockers);
      out.solids.push(...solids);
    },

    table(x: number, z: number, w: number, d: number, color = '#8a6a48', height = 0.75) {
      const id = name('table');
      solid(`${id}-top`, x, z, w, d, height - 0.06, height, color);
      // Two solid ends, so it can be crouched behind but not crawled into.
      const [ew, ed] = w >= d ? [0.1, d * 0.7] : [w * 0.7, 0.1];
      for (const s of [-1, 1]) solid(`${id}-end${s}`, w >= d ? x + s * w * 0.36 : x, w >= d ? z : z + s * d * 0.36, ew, ed, 0, height - 0.06, '#4a4f55');
      solid(`${id}-core`, x, z, w >= d ? w * 0.72 : 0.08, w >= d ? 0.08 : d * 0.72, 0.1, height - 0.06, '#4a4f55');
    },
    // A chair whose back is on the side it faces away from.
    chair(x: number, z: number, back: 'n' | 's' | 'e' | 'w', color = '#39424c') {
      const id = name('chair');
      solid(`${id}-seat`, x, z, 0.46, 0.46, 0, 0.46, color);
      const [dx, dz] = { n: [0, -0.2], s: [0, 0.2], e: [0.2, 0], w: [-0.2, 0] }[back];
      solid(`${id}-back`, x + dx, z + dz, dx ? 0.06 : 0.46, dx ? 0.46 : 0.06, 0.46, 0.92, color);
    },
    // A table with chairs along its long sides.
    meeting(x: number, z: number, w: number, d: number, seats: number, color?: string) {
      kit.table(x, z, w, d, color);
      const long = w >= d;
      const id = name('setting');
      drawn(`${id}-jug`, x, z, 0.13, 0.13, 0.75, 0.98, '#9ccbdc');
      for (const i of [-1, 1]) drawn(`${id}-cup${i}`, x + (long ? i * 0.2 : 0), z + (long ? 0 : i * 0.2), 0.07, 0.07, 0.75, 0.84, '#eef2f2');
      for (let i = 0; i < seats; i++) {
        const off = ((i + 0.5) / seats - 0.5) * (long ? w : d);
        const gap = (long ? d : w) / 2 + 0.34;
        // A notepad at every second seat, on alternate sides.
        const edge = (i % 2 ? 1 : -1) * ((long ? d : w) / 2 - 0.2);
        drawn(`${id}-pad-${i}`, x + (long ? off : edge), z + (long ? edge : off), long ? 0.21 : 0.29, long ? 0.29 : 0.21, 0.75, 0.762, i % 3 ? '#f4f1e6' : '#e6d58a');
        if (long) { kit.chair(x + off, z - gap, 'n'); kit.chair(x + off, z + gap, 's'); } else { kit.chair(x - gap, z + off, 'w'); kit.chair(x + gap, z + off, 'e'); }
      }
    },
    // A sofa; `back` is the side its backrest is on.
    sofa(x: number, z: number, length: number, back: 'n' | 's' | 'e' | 'w', color = '#4f6d7a') {
      const id = name('sofa');
      const along: Along = back === 'n' || back === 's' ? 'x' : 'z';
      const [w, d] = turned(along, length, 0.85);
      solid(`${id}-seat`, x, z, w, d, 0, 0.42, color);
      const off = 0.34 * (back === 'n' || back === 'w' ? -1 : 1);
      const [bw, bd] = turned(along, length, 0.17);
      solid(`${id}-back`, along === 'x' ? x : x + off, along === 'x' ? z + off : z, bw, bd, 0.42, 0.95, color);
      // A cushion at each end.
      for (const end of [-1, 1]) {
        const [cw, cd] = turned(along, 0.38, 0.13);
        const [slide, lean] = [end * (length / 2 - 0.32), off * 0.56];
        drawn(`${id}-cushion${end}`, along === 'x' ? x + slide : x + lean, along === 'x' ? z + lean : z + slide, cw, cd, 0.42, 0.76, end > 0 ? '#d9b36a' : '#c9d3cf');
      }
    },
    // Shelves: a tall unit you can't see through, with boxes drawn on both faces.
    shelves(x: number, z: number, length: number, along: Along, height = 2.1, color = '#7a7f86') {
      const id = name('shelves');
      const [w, d] = turned(along, length, 0.5);
      solid(id, x, z, w, d, 0, height, color);
      const tints = ['#c49a6c', '#a9784a', '#d8cfc0', '#6f8796', '#b5653f'];
      for (let level = 0; level < Math.floor(height / 0.5); level++) for (let i = 0; i < Math.floor(length / 0.6); i++) {
        if ((i * 7 + level * 3) % 5 === 0) continue;
        const off = (i + 0.5) * length / Math.floor(length / 0.6) - length / 2;
        const tall = 0.26 + ((i + level) % 3) * 0.05;
        const [bw, bd] = turned(along, 0.44, 0.54);
        drawn(`${id}-${level}-${i}`, along === 'x' ? x + off : x, along === 'x' ? z : z + off, bw, bd, level * 0.5 + 0.08, level * 0.5 + 0.08 + tall, tints[(i + level * 2) % 5]);
      }
    },
    cabinet(x: number, z: number, w: number, d: number, height = 1.3, color = '#8b949c') {
      const id = name('cabinet');
      solid(id, x, z, w, d, 0, height, color);
      const drawers = Math.round(height / 0.33);
      for (let i = 1; i < drawers; i++) drawn(`${id}-line-${i}`, x, z, w + 0.012, d + 0.012, i * height / drawers - 0.008, i * height / drawers + 0.008, '#5d666e');
      // A row of binders on top, at one end.
      const along: Along = w >= d ? 'x' : 'z';
      const from = -Math.max(w, d) / 2 + 0.14;
      for (let i = 0; i < 4; i++) {
        const [bw, bd] = turned(along, 0.07, 0.26);
        const off = from + i * 0.08;
        drawn(`${id}-binder-${i}`, along === 'x' ? x + off : x, along === 'x' ? z : z + off, bw, bd, height, height + 0.3, ['#2f6f9f', '#b5483c', '#e1dccd', '#3d8a57'][(i + counts.get('cabinet')!) % 4]);
      }
    },
    plant(x: number, z: number, height = 1.5) {
      const id = name('plant');
      solid(`${id}-pot`, x, z, 0.42, 0.42, 0, 0.45, '#d9d4c8');
      solid(`${id}-leaves`, x, z, 0.36, 0.36, 0.45, height, '#4b8048');
      drawn(`${id}-wide`, x, z, 0.62, 0.3, 0.62, height - 0.2, '#5c9654');
      drawn(`${id}-deep`, x, z, 0.3, 0.62, 0.75, height - 0.1, '#3f6f41');
    },
    // A long planter to duck behind.
    planter(x: number, z: number, length: number, along: Along, height = 1.25) {
      const id = name('planter');
      const [w, d] = turned(along, length, 0.5);
      solid(id, x, z, w, d, 0, 0.6, '#b9b2a3');
      solid(`${id}-hedge`, x, z, w - 0.1, d - 0.1, 0.6, height, '#4f864b');
    },
    // A cloth office screen that breaks the view but not the room.
    screen(x: number, z: number, length: number, along: Along, height = 1.5, color = '#7590a0') {
      const [w, d] = turned(along, length, 0.08);
      solid(name('screen'), x, z, w, d, 0, height, color);
    },
    crate(x: number, z: number, size = 0.8, height = 0.8, color = '#b08a5a') {
      const id = name('crate');
      solid(id, x, z, size, size, 0, height, color);
      drawn(`${id}-tape`, x, z, size + 0.012, 0.09, 0, height + 0.006, '#d6c29a');
    },
    copier(x: number, z: number) {
      const id = name('copier');
      solid(id, x, z, 0.7, 0.65, 0, 1.05, '#d5d8d9');
      drawn(`${id}-lid`, x, z, 0.64, 0.55, 1.05, 1.12, '#4a5157');
      drawn(`${id}-tray`, x, z, 0.72, 0.67, 0.3, 0.33, '#6a7177');
      drawn(`${id}-panel`, x + 0.2, z, 0.16, 0.2, 1.12, 1.14, '#7fb4c9', 'glow');
      drawn(`${id}-sheets`, x - 0.12, z, 0.21, 0.3, 1.12, 1.15, '#f7f6f0');
    },
    cooler(x: number, z: number) {
      const id = name('cooler');
      solid(id, x, z, 0.36, 0.36, 0, 1, '#e3e6e6');
      drawn(`${id}-bottle`, x, z, 0.28, 0.28, 1, 1.35, '#8fc3dc');
    },
    // Things on a wall, drawn only. `side` is the wall's side of the room, and (x, z) the point on its face.
    board(x: number, z: number, side: 'n' | 's' | 'e' | 'w', width = 2.2, color = '#f4f5f2', look?: 'glow') {
      const id = name('board');
      const alongX = side === 'n' || side === 's';
      const into = side === 'n' || side === 'w' ? 1 : -1;
      const put = (key: string, w: number, bottom: number, top: number, depth: number, tint: string, shine?: 'glow') => drawn(`${id}-${key}`,
        alongX ? x : x + into * depth / 2, alongX ? z + into * depth / 2 : z, alongX ? w : depth, alongX ? depth : w, bottom, top, tint, shine);
      put('frame', width, 1.05, 2.15, 0.03, '#4b5157');
      put('face', width - 0.1, 1.1, 2.1, 0.045, color, look);
    },
    // Small fittings on a wall.
    fitting(kind: string, x: number, z: number, side: 'n' | 's' | 'e' | 'w', pieces: readonly (readonly [along: number, width: number, bottom: number, top: number, out: number, color: string, look?: 'glow'])[]) {
      const id = name(kind);
      const into = side === 'n' || side === 'w' ? 1 : -1;
      pieces.forEach(([along, width, bottom, top, deep, color, look], i) => side === 'n' || side === 's'
        ? drawn(`${id}-${i}`, x + along, z + into * deep / 2, width, deep, bottom, top, color, look) : drawn(`${id}-${i}`, x + into * deep / 2, z + along, deep, width, bottom, top, color, look));
    },
    // A fire extinguisher held by two straps on a plate that is flat against the wall. (x, z) must be on a solid wall's face:
    // tests/tower-map.test.ts checks every one.
    extinguisher: (x: number, z: number, side: 'n' | 's' | 'e' | 'w') => kit.fitting('extinguisher', x, z, side, [
      [0, 0.24, 0.5, 1.14, 0.02, '#8d959b'], [0, 0.19, 0.66, 0.69, 0.18, '#3a4046'], [0, 0.19, 0.9, 0.93, 0.18, '#3a4046'], [0, 0.2, 0.52, 0.55, 0.15, '#3a4046'],
      [0, 0.17, 0.55, 1.02, 0.17, '#c0281f'], [0, 0.07, 1.02, 1.12, 0.1, '#22262a'], [0.08, 0.04, 0.72, 1.06, 0.14, '#22262a'], [0, 0.2, 1.4, 1.6, 0.012, '#c0281f'], [0, 0.07, 1.44, 1.56, 0.016, '#ffffff'],
    ]),
    clock: (x: number, z: number, side: 'n' | 's' | 'e' | 'w') => kit.fitting('clock', x, z, side, [
      [0, 0.38, 2.3, 2.68, 0.04, '#22262a'], [0, 0.32, 2.33, 2.65, 0.045, '#f7f6f0'], [0, 0.018, 2.48, 2.62, 0.05, '#22262a'], [0.045, 0.1, 2.482, 2.498, 0.05, '#22262a'],
    ]),
    // Sticky notes on a board hung at the same place.
    notes: (x: number, z: number, side: 'n' | 's' | 'e' | 'w') => kit.fitting('notes', x, z, side,
      [[-0.7, 1.85], [-0.5, 1.83], [-0.7, 1.62], [-0.1, 1.86], [-0.1, 1.64], [0.12, 1.6], [0.5, 1.84], [0.5, 1.4], [0.7, 1.62]].map(([along, y], i) =>
        [along, 0.14, y - 0.07, y + 0.07, 0.052, ['#f3d54e', '#f08a6b', '#8fd08a', '#86c3e8'][i * 7 % 4]] as const)),
    // Three recycling bins in a row. `along` is the way the row runs.
    bins(x: number, z: number, along: Along) {
      const id = name('bins');
      ['#3d6f9f', '#4f864b', '#5d666e'].forEach((color, i) => {
        const [bx, bz] = along === 'x' ? [x + (i - 1) * 0.42, z] : [x, z + (i - 1) * 0.42];
        solid(`${id}-${i}`, bx, bz, 0.38, 0.38, 0, 0.72, color);
        drawn(`${id}-slot${i}`, bx, bz, 0.2, 0.2, 0.72, 0.73, '#1c2126');
      });
    },
    // A sign hanging from the ceiling on two rods, read from both sides. `along` is the way the board runs.
    hanging(x: number, z: number, text: string, along: Along, width = 1.5) {
      const id = name('hanging');
      const [w, d] = turned(along, width, 0.05);
      drawn(id, x, z, w, d, 2.62, 2.96, '#24313c');
      for (const s of [-1, 1]) drawn(`${id}-rod${s}`, along === 'x' ? x + s * width * 0.4 : x, along === 'x' ? z : z + s * width * 0.4, 0.02, 0.02, 2.96, ROOM_H, '#8b949c');
      for (const s of [-1, 1]) {
        const facing = along === 'x' ? { x: 0, z: s } : { x: s, z: 0 };
        out.signs.push({ id: `${id}-face${s}`, text, position: at(x + facing.x * 0.032, y0 + 2.79, z + facing.z * 0.032), facing, width, height: 0.34, color: '#24313c' });
      }
    },
    // Painted lines on the floor.
    stripe: (x: number, z: number, w: number, d: number, color = '#e0b52e') => drawn(name('stripe'), x, z, w, d, 0, 0.018, color),
    // An exit: a pair of push-bar doors with a lit sign above. `x`, `z` is the middle of the outside wall there.
    exit(x: number, z: number, side: 'n' | 's' | 'e' | 'w') {
      kit.fitting('exit', x, z, side, [
        [0, 2.7, 0, 2.5, 0.05, '#e9ece8'], [-0.62, 1.2, 0.02, 2.4, 0.09, '#238a4c'], [0.62, 1.2, 0.02, 2.4, 0.09, '#238a4c'],
        [-0.62, 0.5, 1.4, 2.1, 0.1, '#bfe0ea', 'glow'], [0.62, 0.5, 1.4, 2.1, 0.1, '#bfe0ea', 'glow'],
        [-0.62, 0.95, 0.98, 1.06, 0.16, '#d5d8d9'], [0.62, 0.95, 0.98, 1.06, 0.16, '#d5d8d9'],
      ]);
      const facing = { n: { x: 0, z: 1 }, s: { x: 0, z: -1 }, w: { x: 1, z: 0 }, e: { x: -1, z: 0 } }[side];
      hangSign(out, { id: name('exit-sign'), text: 'EXIT', x, y: y0 + 2.75, z, facing, width: 1, height: 0.36, color: '#1c8a45' }, 0.055);
    },
    rug: (x: number, z: number, w: number, d: number, color: string) => drawn(name('rug'), x, z, w, d, 0, 0.026, color),

    // ---------- Washrooms ----------
    // A row of toilet cubicles against a wall, just big enough to step in and shut the door: the player is then clear of
    // its swing. tests/tower-map.test.ts checks every spot. `back` is the z of that wall's face; the doors are on the `facing` side.
    cubicles(label: string, x0: number, back: number, facing: Facing, n: number) {
      const [width, DEPTH, HIGH, T] = [CUBICLE_W, CUBICLE_D, 2.1, 0.1];
      const front = back + facing * DEPTH;
      const color = '#d8e0de';
      for (let i = 0; i <= n; i++) solid(name('partition'), x0 + i * width, back + facing * (DEPTH - T / 2) / 2, T, DEPTH - T / 2, 0, HIGH, color);
      for (let i = 0; i < n; i++) {
        const mid = x0 + (i + 0.5) * width;
        const DOOR = 0.8;
        for (const s of [-1, 1]) {
          const w = (width - DOOR) / 2;
          solid(name('partition'), mid + s * (DOOR / 2 + w / 2), front, w, T, 0, HIGH, color);
        }
        // A rail over the door, which also closes the gap above it.
        solid(name('partition'), mid, front, width, T, HIGH, HIGH + 0.08, color);
        out.doors.push(doorway({
          id: name('cubicle'), label: `${label} cubicle ${i + 1}`, axis: 'x', wallAt: front - PLAN_D / 2, wallThickness: T, center: mid - PLAN_W / 2,
          floor: y0, width: DOOR, inward: -facing as Facing, color: '#8fb3b5',
        }));
        const id = name('toilet');
        solid(`${id}-bowl`, mid, back + facing * 0.42, 0.4, 0.5, 0, 0.42, '#f7f8f7');
        solid(`${id}-tank`, mid, back + facing * 0.1, 0.44, 0.2, 0, 0.85, '#f7f8f7');
        drawn(`${id}-seat`, mid, back + facing * 0.42, 0.42, 0.5, 0.42, 0.45, '#e2e5e4');
        drawn(`${id}-paper`, mid + width / 2 - 0.1, back + facing * 0.7, 0.1, 0.14, 0.7, 0.84, '#ffffff');
      }
    },
    // A counter with basins, taps, soap and mirrors. `back` is the z of the wall behind it.
    sinks(x: number, back: number, facing: Facing, n: number) {
      const id = name('sinks');
      const width = n * 0.85;
      solid(id, x, back + facing * 0.26, width, 0.52, 0.55, 0.88, '#e9ecea');
      solid(`${id}-base`, x, back + facing * 0.14, width - 0.1, 0.28, 0, 0.55, '#8fa3a4');
      drawn(`${id}-mirror`, x, back + facing * 0.015, width - 0.1, 0.03, 1.15, 2.05, '#cfe6ee', 'glow');
      for (let i = 0; i < n; i++) {
        const sx = x + (i - (n - 1) / 2) * 0.85;
        drawn(`${id}-basin-${i}`, sx, back + facing * 0.3, 0.46, 0.32, 0.87, 0.89, '#9fb2b6');
        drawn(`${id}-tap-${i}`, sx, back + facing * 0.1, 0.05, 0.16, 0.88, 1.06, '#7d868b');
        drawn(`${id}-soap-${i}`, sx + 0.33, back + facing * 0.05, 0.1, 0.1, 1.0, 1.12, '#f3f3ef');
      }
    },
    urinals(x: number, back: number, facing: Facing, n: number) {
      for (let i = 0; i < n; i++) {
        const id = name('urinal');
        const ux = x + (i - (n - 1) / 2) * 0.8;
        solid(id, ux, back + facing * 0.17, 0.38, 0.34, 0.35, 1.1, '#f7f8f7');
        if (i) solid(`${id}-screen`, ux - 0.4, back + facing * 0.25, 0.05, 0.5, 0.3, 1.4, '#b9c9c9');
      }
    },
    // A hand dryer on a wall and a bin under it.
    dryer(x: number, z: number, side: 'n' | 's' | 'e' | 'w') {
      const id = name('dryer');
      const [dx, dz] = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }[side];
      drawn(id, x + dx * 0.1, z + dz * 0.1, 0.24, 0.24, 1.15, 1.45, '#eceff0');
      solid(`${id}-bin`, x + dx * 0.17, z + dz * 0.17, 0.3, 0.3, 0, 0.6, '#6d767b');
    },
  };
  return kit;
}
export type Kit = ReturnType<typeof furnish>;
