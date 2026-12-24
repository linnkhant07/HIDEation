import type { Flat } from '../doors.js';
import { DESK_HEIGHT, DESK_TOP, workstation } from '../desks.js';
import { PANEL_THICKNESS, storageUnit, underDrawer } from '../storage.js';
import type { PanelStyle, StorageCell, StorageKind } from '../storage.js';
import { doorway } from '../doors.js';
import { LOCKER_COLORS, lockerCabinet, lockerGrid } from '../lockers.js';
import { PLAN_D, PLAN_W, ROOM_H, at, box, floorY, hangSign } from './build.js';
import type { Parts, Side } from './build.js';

// ---------- Furniture for one floor, in plan coordinates ----------
//
// Everything that stands on the floor is solid. Things on walls and small things on tables are only drawn.
// `facing` is the z direction the front points: 1 is south, -1 is north. Desks and lockers only come in those two.

export type Facing = 1 | -1;
type Along = 'x' | 'z';

// A cubicle's width, middle of one partition to the next, and its depth from the wall to its door.
export const CUBICLE_W = 1.4;
export const CUBICLE_D = 2.1;

// Which way a front faces, for each side of a room it faces toward.
const FACING: Record<Side, Flat> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } };
const HANDLE = '#5d666e';

// `detail` turns on the finer furniture: drawers and cabinet doors that open, and small details. Floors get it one at a
// time (docs/DRAWERS.md); without it a floor looks as it did.
export function furnish(floor: number, out: Parts, { detail = false } = {}) {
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
  // Numbers pieces of one kind within a room, for their names: "Admin Office Filing Cabinet 2".
  const titled = (room: string, title: string) => {
    const n = (counts.get(`${title} in ${room}`) ?? 0) + 1;
    counts.set(`${title} in ${room}`, n);
    return `${room} ${title} ${n}`;
  };
  // A piece with drawers or doors (see storageUnit). (x, z) is the middle of its footprint, w and d its size along x and
  // z, and `front` the way it faces. Up on a wall (`drawnOnly`), its boards are only drawn.
  const unit = (kind: string, label: string, x: number, z: number, w: number, d: number, height: number, front: Side,
    o: { cols: number; rows: readonly number[]; cell: (col: number, row: number) => StorageCell; hinge?: (col: number, row: number) => 1 | -1;
      frame: string; handle?: string; plinth?: number; noun?: string; bottom?: number; drawnOnly?: boolean; name?: (n: number, kind: StorageKind) => string; style?: PanelStyle }) => {
    const id = name(kind);
    const across = front === 'n' || front === 's';
    const built = storageUnit({
      id, label, x: x - PLAN_W / 2, bottom: y0 + (o.bottom ?? 0), z: z - PLAN_D / 2, facing: FACING[front],
      length: across ? w : d, depth: across ? d : w, height, cols: o.cols, rows: o.rows, cell: o.cell, hinge: o.hinge,
      plinth: o.plinth, frame: o.frame, handle: o.handle ?? HANDLE, noun: o.noun, name: o.name, style: o.style,
    });
    (o.drawnOnly ? out.decor : out.solids).push(...built.boxes);
    out.storage.push(...built.storage);
    return { id, ...built };
  };

  // Draws flat pieces on one face of a piece of furniture: `u` along the face (to the right of someone looking at it),
  // `out` how far the piece stands proud. `depth` is the furniture's size through that face.
  const onFace = (id: string, x: number, z: number, front: Side, depth: number) =>
    (key: string, u: number, width: number, bottom: number, top: number, out: number, color: string, look?: 'glass' | 'glow') => {
      const f = FACING[front];
      const right = { x: f.z, z: -f.x };
      const w = depth / 2 + out / 2;
      drawn(`${id}-${key}`, x + right.x * u + f.x * w, z + right.z * u + f.z * w, right.x ? width : out, right.x ? out : width, bottom, top, color, look);
    };
  const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
  const lengthOf = (front: Side, w: number, d: number) => front === 'n' || front === 's' ? w : d;
  const depthOf = (front: Side, w: number, d: number) => front === 'n' || front === 's' ? d : w;

  // A row of binders on top of a cabinet, at one end.
  const binders = (id: string, x: number, z: number, w: number, d: number, height: number) => {
    const along: Along = w >= d ? 'x' : 'z';
    const from = -Math.max(w, d) / 2 + 0.14;
    const nth = counts.get('cabinet') ?? counts.get('filing') ?? 0;
    for (let i = 0; i < 4; i++) {
      const [bw, bd] = turned(along, 0.07, 0.26);
      const off = from + i * 0.08;
      drawn(`${id}-binder-${i}`, along === 'x' ? x + off : x, along === 'x' ? z : z + off, bw, bd, height, height + 0.3, ['#2f6f9f', '#b5483c', '#e1dccd', '#3d8a57'][(i + nth) % 4]);
    }
  };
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
      if (!detail) return;
      const width = o.width ?? 1.7;
      const wood = o.color ?? '#8b5a2b';
      // A shallow drawer under the desktop at the west end (a hider's feet) of the open side, flush with its edge.
      out.storage.push(underDrawer({
        id: `${id}-drawer`, label: `${desk.label} · Drawer`, desk: id, x: x - PLAN_W / 2 - width / 2 + 0.3,
        z: z - PLAN_D / 2 + facing * (0.5 - PANEL_THICKNESS), top: y0 + DESK_HEIGHT - DESK_TOP, facing, color: wood, handle: HANDLE,
      }));
      // Keys on the keyboard, the back of each screen and its power light, a note stuck on the first.
      for (let r = 0; r < 3; r++) drawn(`${id}-keyrow-${r}`, x, z + facing * (0.13 + r * 0.045), 0.4, 0.03, 0.82, 0.827, HANDLE);
      for (let i = 0; i < screens; i++) {
        const sx = x + (i - (screens - 1) / 2) * 0.62;
        drawn(`${id}-screen-back-${i}`, sx, z - facing * 0.255, 0.3, 0.03, 1.02, 1.22, '#2c3237');
        drawn(`${id}-power-${i}`, sx + 0.25, z - facing * 0.199, 0.02, 0.006, 0.955, 0.965, '#8fd08a', 'glow');
      }
      const first = x - (screens - 1) / 2 * 0.62;
      // Stuck on the screen's face, 4 mm proud of it and inside its edges: faces that share a plane flicker.
      drawn(`${id}-note`, first - 0.205, z - facing * 0.187, 0.06, 0.004, 1.19, 1.25, '#f3d54e');
      // The screen's cable runs down the back of the modesty panel and along the floor to the wall side.
      drawn(`${id}-cable`, x + 0.05, z - facing * 0.5075, 0.015, 0.015, 0, 0.8, '#20262c');
      drawn(`${id}-cable-floor`, x + 0.05, z - facing * 0.6, 0.015, 0.2, 0, 0.015, '#20262c');
      // A pot of pens.
      drawn(`${id}-pens`, x + 0.5, z - facing * 0.1, 0.07, 0.07, 0.8, 0.9, HANDLE);
      [[-0.015, '#2f6f9f'], [0.01, '#b5483c'], [0.02, '#20262c']].forEach(([dx, c], i) =>
        drawn(`${id}-pen-${i}`, x + 0.5 + (dx as number), z - facing * 0.1, 0.008, 0.008, 0.9, 0.97, c as string));
      // The chair's five-spoke base on the floor, round its stem, and an armrest each side of the seat.
      const seatZ = z + facing * (0.5 + 0.08 + 0.24);
      const chair = '#2f343b';
      drawn(`${id}-chair-base-x`, x, seatZ, 0.6, 0.04, 0, 0.04, chair);
      drawn(`${id}-chair-base-z`, x, seatZ, 0.04, 0.6, 0, 0.04, chair);
      for (const s of [-1, 1]) {
        drawn(`${id}-chair-arm-post${s}`, x + s * 0.22, seatZ + facing * 0.04, 0.035, 0.035, 0.48, 0.66, chair);
        drawn(`${id}-chair-arm${s}`, x + s * 0.22, seatZ + facing * 0.02, 0.05, 0.28, 0.66, 0.69, chair);
      }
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
        if (!detail) continue;
        // An arm at each end, on the seat.
        const [aw, ad] = turned(along, 0.14, 0.85);
        const tip = end * (length / 2 - 0.07);
        drawn(`${id}-arm${end}`, along === 'x' ? x + tip : x, along === 'x' ? z : z + tip, aw, ad, 0.42, 0.64, color);
      }
    },
    // Shelves: a tall unit you can't see through, with boxes drawn on both faces.
    // With `office`, it is a bookcase instead: open shelves of books over a cupboard with two doors, against a wall on
    // the side opposite `office.front`.
    shelves(x: number, z: number, length: number, along: Along, height = 2.1, color = '#7a7f86', office?: { room: string; front: Side; back?: boolean }) {
      if (detail && office) {
        const [w, d] = turned(along, length, 0.5);
        const { id, cells } = unit('bookcase', titled(office.room, 'Bookcase'), x, z, w, d, height, office.front, {
          cols: Math.max(2, Math.round(length / 0.65)), rows: [0.8, 0.45, 0.45, 0.4], cell: (_, row) => row ? 'open' : 'door', frame: color, plinth: 0.04, noun: 'Cupboard',
        });
        const tints = ['#2f6f9f', '#b5483c', '#e1dccd', '#3d8a57', '#c79a2b', HANDLE];
        const right = { x: FACING[office.front].z, z: -FACING[office.front].x };
        for (const cell of cells.filter(entry => entry.kind === 'open')) {
          // Books standing in a row from the left of each open shelf, leaving a gap at the end of some.
          let u = -cell.width / 2 + 0.01;
          const fill = cell.width * (0.6 + ((cell.row + cell.col) % 3) * 0.15);
          for (let i = 0; u < -cell.width / 2 + fill; i++) {
            const thick = 0.03 + ((i * 7 + cell.row) % 3) * 0.012;
            const tall = Math.min(cell.height - 0.03, 0.22 + ((i * 5 + cell.col) % 4) * 0.03);
            const cx = cell.floor.x + right.x * (u + thick / 2) + PLAN_W / 2;
            const cz = cell.floor.z + right.z * (u + thick / 2) + PLAN_D / 2;
            const bottom = cell.floor.y - y0;
            drawn(`${id}-book-${cell.row}-${cell.col}-${i}`, cx, cz, right.x ? thick : 0.22, right.x ? 0.22 : thick, bottom, bottom + tall, tints[(i * 3 + cell.row) % tints.length]);
            u += thick + 0.004;
          }
        }
        // Standing free in a room, it shows shelves of books on its back as well.
        if (office.back) {
          const back = onFace(id, x, z, OPPOSITE[office.front], 0.5);
          for (let row = 0; row < 4; row++) {
            const bottom = 0.06 + row * (height - 0.1) / 4;
            back(`back-shelf-${row}`, 0, length - 0.02, bottom, bottom + 0.03, 0.035, '#8a6240');
            for (let i = 0, u = -length / 2 + 0.04; u < length / 2 - 0.12; i++) {
              const thick = 0.05 + ((i * 7 + row) % 4) * 0.022;
              if ((i + row * 3) % 9) back(`back-book-${row}-${i}`, u + thick / 2, thick, bottom + 0.03, bottom + 0.27 + ((i * 5 + row) % 4) * 0.03, 0.02 + (i % 3) * 0.004, tints[(i * 5 + row) % tints.length]);
              u += thick + 0.004;
            }
          }
        }
        return;
      }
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
        if (!detail) continue;
        // A label on each face of the box, and the tape round its middle.
        const [lw, ld] = turned(along, 0.14, 0.548);
        drawn(`${id}-${level}-${i}-label`, along === 'x' ? x + off : x, along === 'x' ? z : z + off, lw, ld, level * 0.5 + tall - 0.04, level * 0.5 + tall + 0.04, '#f2efe6');
        const [tw, td] = turned(along, 0.446, 0.546);
        const mid = level * 0.5 + 0.08 + tall / 2;
        drawn(`${id}-${level}-${i}-tape`, along === 'x' ? x + off : x, along === 'x' ? z : z + off, tw, td, mid - 0.02, mid + 0.02, '#d6c29a');
      }
      if (!detail) return;
      // Uprights at the ends and the middle, and a rail under each shelf, on both faces. Each stands 5 mm proud of
      // what it meets (the uprights past the shelf's ends and top, the uprights in front of the rails, the rails
      // inside the ends and under the top), as faces that share a plane flicker.
      for (const u of [-length / 2 + 0.025, 0, length / 2 - 0.025]) {
        const [pw, pd] = turned(along, 0.06, 0.53);
        drawn(`${id}-upright${u}`, along === 'x' ? x + u : x, along === 'x' ? z : z + u, pw, pd, 0, height + 0.005, HANDLE);
      }
      for (let level = 0; level <= Math.floor(height / 0.5); level++) {
        const bottom = Math.min(level * 0.5 + 0.03, height - 0.06);
        const [bw, bd] = turned(along, length - 0.01, 0.52);
        drawn(`${id}-rail-${level}`, x, z, bw, bd, bottom, bottom + 0.05, '#c79a2b');
      }
    },
    // A filing cabinet. With detail, every drawer opens: give its room and the side it faces.
    cabinet(x: number, z: number, w: number, d: number, height = 1.3, color = '#8b949c', where?: { room: string; front: Side }) {
      if (detail && where) {
        const length = where.front === 'n' || where.front === 's' ? w : d;
        const cols = Math.max(1, Math.round(length / 0.8));
        const rows = Array.from({ length: Math.round(height / 0.33) }, () => 1);
        const { id } = unit('filing', titled(where.room, 'Filing Cabinet'), x, z, w, d, height, where.front,
          { cols, rows, cell: () => 'drawer', frame: color, plinth: 0.04 });
        binders(id, x, z, w, d, height);
        return;
      }
      const id = name('cabinet');
      solid(id, x, z, w, d, 0, height, color);
      const drawers = Math.round(height / 0.33);
      for (let i = 1; i < drawers; i++) drawn(`${id}-line-${i}`, x, z, w + 0.012, d + 0.012, i * height / drawers - 0.008, i * height / drawers + 0.008, '#5d666e');
      binders(id, x, z, w, d, height);
    },
    // A low cupboard with doors along a meeting-room wall: a jug and cups on top.
    sideboard(x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side; drinks?: boolean; doors?: number; hinge?: 1 | -1 }) {
      const length = where.front === 'n' || where.front === 's' ? w : d;
      const { id } = unit('sideboard', titled(where.room, 'Sideboard'), x, z, w, d, height, where.front,
        { cols: where.doors ?? Math.max(2, Math.round(length / 0.65)), rows: [1], cell: () => 'door', frame: color, plinth: 0.06, noun: 'Cupboard',
          ...(where.hinge ? { hinge: () => where.hinge! } : {}) });
      const along: Along = w >= d ? 'x' : 'z';
      const at = (off: number): [number, number] => along === 'x' ? [x + off, z] : [x, z + off];
      if (where.drinks) {
        // A tray of decanters and glasses in place of the water jug.
        const [tw, td] = turned(along, 0.7, 0.3);
        drawn(`${id}-tray`, ...at(-length * 0.12), tw, td, height, height + 0.02, '#b9a06a');
        [['#c79a2b', 0.24, -0.26], ['#7d2f2a', 0.28, -0.12], ['#9ccbdc', 0.2, 0]].forEach(([tint, tall, off], i) => {
          drawn(`${id}-bottle-${i}`, ...at(-length * 0.12 + (off as number)), 0.09, 0.09, height + 0.02, height + 0.02 + (tall as number), tint as string);
          drawn(`${id}-stopper-${i}`, ...at(-length * 0.12 + (off as number)), 0.04, 0.04, height + 0.02 + (tall as number), height + 0.07 + (tall as number), '#e7e2d6');
        });
        for (const i of [0, 1]) drawn(`${id}-glass-${i}`, ...at(-length * 0.12 + 0.14 + i * 0.11), 0.06, 0.06, height + 0.02, height + 0.11, '#dfeef2');
        return;
      }
      drawn(`${id}-jug`, ...at(-length * 0.3), 0.13, 0.13, height, height + 0.23, '#9ccbdc');
      for (const off of [-0.17, -0.07]) drawn(`${id}-cup${off}`, ...at(-length * 0.3 + off + 0.42), 0.07, 0.07, height, height + 0.09, '#eef2f2');
    },
    // Kitchen base units under a worktop: a row of drawers over cupboards. The worktop itself is drawn by the floor.
    kitchen(x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side; title?: string }) {
      const length = where.front === 'n' || where.front === 's' ? w : d;
      unit('kitchen', titled(where.room, where.title ?? 'Kitchen'), x, z, w, d, height, where.front, {
        cols: Math.round(length / 0.6), rows: [0.62, 0.18], cell: (_, row) => row ? 'drawer' : 'door', frame: color,
        handle: '#6d7378', plinth: 0.1, noun: 'Cupboard', name: (n, kind) => kind === 'drawer' ? `Drawer ${n}` : `Cupboard ${n}`,
      });
    },
    // A fridge with a freezer on top; both doors open on the `hinge` side (-1 left, 1 right, seen from in front).
    fridge(x: number, z: number, w: number, d: number, height: number, where: { room: string; front: Side; hinge?: 1 | -1 }) {
      unit('fridge', `${where.room} Fridge`, x, z, w, d, height, where.front, {
        cols: 1, rows: [1.24, 0.6], cell: () => 'door', hinge: () => where.hinge ?? -1, frame: '#dfe3e4', handle: '#6d7378', plinth: 0.03,
        noun: 'Fridge', name: n => n === 1 ? 'Door' : 'Freezer',
      });
    },
    // A cupboard with a pair of doors, upper and lower unless `rows` says. Up on a wall (`bottom` above the floor) it is
    // only drawn.
    cupboard(x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side; bottom?: number; rows?: number; title?: string }) {
      const length = where.front === 'n' || where.front === 's' ? w : d;
      const bottom = where.bottom ?? 0;
      unit('cupboard', titled(where.room, where.title ?? 'Cupboard'), x, z, w, d, height, where.front, {
        cols: length >= 0.6 ? 2 : 1, rows: Array.from({ length: where.rows ?? 2 }, () => 1), cell: () => 'door', frame: color,
        handle: '#6d7378', noun: 'Cupboard', bottom, drawnOnly: bottom > 0, plinth: bottom > 0 ? 0 : 0.05,
      });
    },
    // A workbench with drawers over cupboards on its `front`, and pegs and rails on the side behind.
    workbench(x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side }) {
      const length = lengthOf(where.front, w, d);
      const { id } = unit('workbench', titled(where.room, 'Workbench'), x, z, w, d, height, where.front, {
        cols: Math.max(2, Math.round(length / 0.65)), rows: [0.58, 0.2], cell: (_, row) => row ? 'drawer' : 'door', frame: color, plinth: 0.08,
        noun: 'Cupboard', name: (n, kind) => kind === 'drawer' ? `Drawer ${n}` : `Cupboard ${n}`,
      });
      drawn(`${id}-worktop`, x, z, w + 0.04, d + 0.04, height, height + 0.04, '#a98a5e');
      const back = onFace(id, x, z, OPPOSITE[where.front], depthOf(where.front, w, d));
      for (const y of [0.3, 0.62]) back(`rail-${y}`, 0, length - 0.1, y, y + 0.05, 0.02, '#5d4c38');
      // A vice, a row of screwdrivers in a block, a glue pot and a ruler.
      const along: Along = w >= d ? 'x' : 'z';
      const put = (key: string, u: number, v: number, pw: number, pd: number, from: number, to: number, tint: string) => {
        const [bw, bd] = turned(along, pw, pd);
        drawn(`${id}-${key}`, along === 'x' ? x + u : x + v, along === 'x' ? z + v : z + u, bw, bd, height + 0.04 + from, height + 0.04 + to, tint);
      };
      put('vice', -length * 0.38, 0.25, 0.26, 0.2, 0, 0.12, '#3f6f93');
      put('vice-jaw', -length * 0.38, 0.38, 0.2, 0.05, 0.03, 0.17, '#5d666e');
      put('block', length * 0.02, -0.3, 0.3, 0.09, 0, 0.08, '#6b4a32');
      for (let i = 0; i < 4; i++) put(`driver-${i}`, length * 0.02 - 0.105 + i * 0.07, -0.3, 0.025, 0.025, 0.08, 0.2, ['#b5483c', '#c79a2b', '#2f6f9f', '#3d8a57'][i]);
      put('ruler', length * 0.1, 0.2, 0.5, 0.04, 0, 0.006, '#e0b52e');
      put('glue', length * 0.4, -0.25, 0.09, 0.09, 0, 0.14, '#f2efe6');
      put('glue-cap', length * 0.4, -0.25, 0.04, 0.04, 0.14, 0.19, '#b5483c');
    },
    // Outdoor cabinets with louvred doors.
    commsCabinet(x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side }) {
      const { id, cells } = unit('comms', `${where.room} Cabinet`, x, z, w, d, height, where.front, {
        cols: Math.round(lengthOf(where.front, w, d) / 0.75), rows: [1], cell: () => 'door', frame: color, plinth: 0.1, style: 'louvres', noun: 'Cabinet',
      });
      // Equipment on rails in the upper part, seen when a door is open.
      const f = FACING[where.front];
      for (const cell of cells) for (let k = 0; k < 3; k++) {
        if (!k) drawn(`${id}-rail-${cell.col}`, cell.floor.x + PLAN_W / 2 - f.x * 0.2, cell.floor.z + PLAN_D / 2 - f.z * 0.2, f.x ? 0.03 : 0.3, f.x ? 0.3 : 0.03, 0.12, 1.9, '#8f98a1');
        const [cx, cz] = [cell.floor.x + PLAN_W / 2 - f.x * 0.06, cell.floor.z + PLAN_D / 2 - f.z * 0.06];
        drawn(`${id}-unit-${cell.col}-${k}`, cx, cz, f.x ? 0.26 : 0.56, f.x ? 0.56 : 0.26, 0.75 + k * 0.38, 0.98 + k * 0.38, '#2c3137');
        onFace(id, cx, cz, where.front, 0.26)(`light-${cell.col}-${k}`, 0.12, 0.2, 0.84 + k * 0.38, 0.88 + k * 0.38, 0.01, k % 2 ? '#e0a43a' : '#5fd38a', 'glow');
      }
    },
    // A low timber chest with two doors, for garden tools.
    gardenBox(x: number, z: number, w: number, d: number, height: number, where: { room: string; front: Side }) {
      const { id } = unit('gardenbox', `${where.room} Storage Box`, x, z, w, d, height, where.front, {
        cols: 2, rows: [1], cell: () => 'door', frame: '#8b5e34', handle: '#3a3f44', plinth: 0.05, noun: 'Storage Box',
      });
      drawn(`${id}-lid`, x, z, w + 0.06, d + 0.06, height, height + 0.05, '#a77b4f');
      for (const s of [-1, 1]) drawn(`${id}-strap${s}`, x + s * w * 0.3, z, 0.05, d + 0.07, height - 0.02, height + 0.056, '#3a3f44');
      drawn(`${id}-can`, x + w * 0.12, z, 0.2, 0.16, height + 0.05, height + 0.25, '#3f7a6a');
      drawn(`${id}-spout`, x + w * 0.12 + 0.16, z, 0.14, 0.04, height + 0.17, height + 0.21, '#3f7a6a');
      drawn(`${id}-gloves`, x - w * 0.12, z + 0.05, 0.16, 0.2, height + 0.05, height + 0.075, '#c79a2b');
      drawn(`${id}-trowel`, x - w * 0.12, z - 0.14, 0.26, 0.05, height + 0.05, height + 0.065, '#8f98a1');
    },
    // A steel chest of drawers for tools. On `wheels` it is a cart.
    toolChest(kind: 'Tool Cart' | 'Tool Cabinet', x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side }) {
      const { id } = unit('toolchest', titled(where.room, kind), x, z, w, d, height, where.front, {
        cols: 1, rows: [1.5, 1.1, 1, 0.9], cell: () => 'drawer', frame: color, handle: '#d5d8d9', plinth: 0.1,
      });
      drawn(`${id}-mat`, x, z, w - 0.06, d - 0.06, height, height + 0.012, '#22262a');
      const along: Along = w >= d ? 'x' : 'z';
      const put = (key: string, u: number, v: number, pw: number, pd: number, tall: number, tint: string) => {
        const [bw, bd] = turned(along, pw, pd);
        drawn(`${id}-${key}`, along === 'x' ? x + u : x + v, along === 'x' ? z + v : z + u, bw, bd, height + 0.012, height + 0.012 + tall, tint);
      };
      put('spanner', -0.16, 0.08, 0.26, 0.035, 0.015, '#c3c9ce');
      put('spanner-2', -0.16, 0, 0.2, 0.03, 0.015, '#c3c9ce');
      put('hammer', 0.12, 0.04, 0.03, 0.26, 0.025, '#a9784a');
      put('hammer-head', 0.12, -0.1, 0.12, 0.04, 0.05, '#5d666e');
      put('tin', 0.26, 0.1, 0.09, 0.09, 0.1, '#2f6f9f');
      if (kind === 'Tool Cart') for (const sx of [-1, 1]) for (const sz of [-1, 1]) drawn(`${id}-wheel${sx}${sz}`, x + sx * (w / 2 - 0.08), z + sz * (d / 2 - 0.045), 0.1, 0.1, 0, 0.09, '#14181b');
    },
    // A machine with a small door low on its front: a vending machine's flap, or an arcade machine's coin door.
    machine(kind: string, title: string, x: number, z: number, w: number, d: number, height: number, color: string, where: { room: string; front: Side; low: number; noun: string }) {
      const { id } = unit(kind, titled(where.room, title), x, z, w, d, where.low, where.front, {
        cols: 1, rows: [1], cell: () => 'door', frame: color, handle: '#d5d8d9', plinth: 0.08, noun: where.noun, name: () => where.noun,
      });
      solid(`${id}-body`, x, z, w, d, where.low, height, color);
      return { id, face: onFace(id, x, z, where.front, depthOf(where.front, w, d)) };
    },
    // Server racks in a row along x, each 0.6 m wide. The ones in `open` (counted from the west) have a door that opens on
    // the `front` side, with the servers inside.
    racks(room: string, x: number, z: number, n: number, front: 'n' | 's', open: readonly number[]) {
      for (let i = 0; i < n; i++) {
        const rx = x + (i - (n - 1) / 2) * 0.6;
        const color = i % 2 ? '#23282d' : '#272d33';
        const opens = open.includes(i);
        let id: string;
        if (opens) {
          id = unit('rack', titled(room, 'Server Rack'), rx, z + (front === 's' ? 0.01 : -0.01), 0.58, 0.92, 2, front, {
            cols: 1, rows: [1], cell: () => 'door', frame: color, handle: '#8f9ba0', plinth: 0.05, noun: 'Rack', style: 'window',
          }).id;
          for (let k = 0; k < 5; k++) {
            drawn(`${id}-server-${k}`, rx, z + (front === 's' ? -0.12 : 0.12), 0.5, 0.6, 0.62 + k * 0.25, 0.8 + k * 0.25, '#4a5157');
            onFace(id, rx, z + (front === 's' ? -0.12 : 0.12), front, 0.6)(`server-light-${k}`, 0.1, 0.2, 0.69 + k * 0.25, 0.72 + k * 0.25, 0.01, k % 2 ? '#5aa8e0' : '#5fd38a', 'glow');
          }
        } else {
          id = name('rack');
          solid(id, rx, z, 0.58, 0.9, 0, 2, color);
        }
        for (const side of ['n', 's'] as const) {
          if (opens && side === front) continue;
          const put = onFace(id, rx, z, side, 0.9);
          put(`${side}-door`, 0, 0.5, 0.1, 1.94, 0.012, '#30373e');
          put(`${side}-lights`, 0, 0.4, 1.62, 1.66, 0.022, '#5fd38a', 'glow');
          put(`${side}-lights-2`, -0.05, 0.3, 1.02, 1.05, 0.022, '#5aa8e0', 'glow');
          for (const y of [0.35, 0.7, 1.3]) put(`${side}-slot-${y}`, 0, 0.42, y, y + 0.05, 0.018, '#14181b');
          put(`${side}-handle`, 0.21, 0.02, 0.9, 1.2, 0.035, '#8f9ba0');
        }
        // Cables out of the top.
        drawn(`${id}-cables`, rx, z, 0.12, 0.5, 2, 2.05, i % 3 ? '#2f6f9f' : '#c79a2b');
      }
    },
    // An armchair: one solid seat, with its back, arms and cushion drawn on it. `back` is the side of its backrest.
    armchair(x: number, z: number, back: Side, color: string, cushion = '#c9b48a') {
      const id = name('armchair');
      solid(id, x, z, 0.8, 0.8, 0, 0.45, color);
      const b = FACING[back];
      const along: Along = b.x ? 'z' : 'x';
      const [bw, bd] = turned(along, 0.8, 0.17);
      drawn(`${id}-back`, x + b.x * 0.315, z + b.z * 0.315, bw, bd, 0.45, 0.94, color);
      for (const s of [-1, 1]) {
        const [aw, ad] = turned(along, 0.13, 0.63);
        drawn(`${id}-arm${s}`, along === 'x' ? x + s * 0.335 : x - b.x * 0.085, along === 'x' ? z - b.z * 0.085 : z + s * 0.335, aw, ad, 0.45, 0.65, color);
      }
      const [cw, cd] = turned(along, 0.5, 0.56);
      drawn(`${id}-cushion`, x - b.x * 0.09, z - b.z * 0.09, cw, cd, 0.45, 0.51, cushion);
    },
    // A border woven round the edge of a rug.
    border(x: number, z: number, w: number, d: number, color = '#c9a86a') {
      const id = name('border');
      for (const s of [-1, 1]) {
        drawn(`${id}-x${s}`, x, z + s * (d / 2 - 0.16), w - 0.24, 0.08, 0, 0.031, color);
        drawn(`${id}-z${s}`, x + s * (w / 2 - 0.16), z, 0.08, d - 0.4, 0, 0.031, color);
      }
    },
    // Papers pinned to a cloth screen that runs along z, on both sides.
    pinned(x: number, z: number, height = 1.5) {
      const id = name('pinned');
      for (const s of [-1, 1]) [[-0.7, '#f2efe6', 0.21, 0.29], [-0.35, '#f3d54e', 0.13, 0.13], [0.1, '#a9c8d6', 0.3, 0.21], [0.6, '#f2efe6', 0.21, 0.29], [0.85, '#f08a6b', 0.13, 0.13]].forEach(([u, tint, w, h], i) =>
        drawn(`${id}-${s}-${i}`, x + s * 0.043, z + s * (u as number), 0.006, w as number, height - 0.12 - (h as number) - (i % 2) * 0.06, height - 0.12 - (i % 2) * 0.06, tint as string));
      drawn(`${id}-cap`, x, z, 0.1, 2.22, height, height + 0.03, '#5d666e');
    },
    plant(x: number, z: number, height = 1.5) {
      const id = name('plant');
      solid(`${id}-pot`, x, z, 0.42, 0.42, 0, 0.45, '#d9d4c8');
      solid(`${id}-leaves`, x, z, 0.36, 0.36, 0.45, height, '#4b8048');
      drawn(`${id}-wide`, x, z, 0.62, 0.3, 0.62, height - 0.2, '#5c9654');
      drawn(`${id}-deep`, x, z, 0.3, 0.62, 0.75, height - 0.1, '#3f6f41');
      if (!detail) return;
      // A rim on the pot, soil, and leaves sticking out at different heights.
      drawn(`${id}-rim`, x, z, 0.44, 0.44, 0.415, 0.455, '#e7e2d6');
      drawn(`${id}-soil`, x, z, 0.38, 0.38, 0.45, 0.47, '#6b4a32');
      const leaves = [[0.38, 0.05, 0.16, 0.1, 0.5, '#5c9654'], [-0.36, -0.08, 0.14, 0.1, 0.35, '#4b8048'], [0.06, 0.37, 0.1, 0.16, 0.6, '#3f6f41'],
        [-0.08, -0.36, 0.1, 0.14, 0.28, '#5c9654'], [0.22, -0.2, 0.18, 0.18, 0.08, '#3f6f41'], [-0.2, 0.2, 0.16, 0.16, 0.02, '#5c9654'], [0, 0, 0.2, 0.2, 0, '#4b8048']] as const;
      leaves.forEach(([dx, dz, w, d, below, color], i) => drawn(`${id}-leaf-${i}`, x + dx, z + dz, w, d, height - below, height - below + 0.06, color));
    },
    // A long planter to duck behind.
    planter(x: number, z: number, length: number, along: Along, height = 1.25) {
      const id = name('planter');
      const [w, d] = turned(along, length, 0.5);
      solid(id, x, z, w, d, 0, 0.6, '#b9b2a3');
      solid(`${id}-hedge`, x, z, w - 0.1, d - 0.1, 0.6, height, '#4f864b');
      if (!detail) return;
      // A rim round the top of the trough, and tufts on the hedge.
      drawn(`${id}-rim`, x, z, w + 0.02, d + 0.02, 0.565, 0.605, '#d9d4c8');
      const tufts = Math.max(2, Math.round(length / 0.5));
      for (let i = 0; i < tufts; i++) {
        const off = ((i + 0.5) / tufts - 0.5) * (length - 0.3);
        const [tw, td] = turned(along, 0.22, 0.24);
        drawn(`${id}-tuft-${i}`, along === 'x' ? x + off : x + (i % 2 ? 0.06 : -0.06), along === 'x' ? z + (i % 2 ? 0.06 : -0.06) : z + off, tw, td, height, height + 0.08 + (i % 3) * 0.03, i % 2 ? '#5c9654' : '#3f6f41');
      }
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
      if (!detail) return;
      // A shipping label on top and slats round the sides.
      drawn(`${id}-label`, x + size * 0.22, z + size * 0.22, 0.16, 0.12, height, height + 0.008, '#f2efe6');
      for (const y of [height * 0.33, height * 0.66]) drawn(`${id}-slat${y.toFixed(2)}`, x, z, size + 0.01, size + 0.01, y - 0.015, y + 0.015, '#a9784a');
    },
    copier(x: number, z: number) {
      const id = name('copier');
      solid(id, x, z, 0.7, 0.65, 0, 1.05, '#d5d8d9');
      drawn(`${id}-lid`, x, z, 0.64, 0.55, 1.05, 1.12, '#4a5157');
      drawn(`${id}-tray`, x, z, 0.72, 0.67, 0.3, 0.33, '#6a7177');
      drawn(`${id}-panel`, x + 0.2, z, 0.16, 0.2, 1.12, 1.14, '#7fb4c9', 'glow');
      drawn(`${id}-sheets`, x - 0.12, z, 0.21, 0.3, 1.12, 1.15, '#f7f6f0');
      if (!detail) return;
      // Lines round the two paper drawers, buttons by the screen, and a tray of copies on the west side.
      for (const y of [0.55, 0.78]) drawn(`${id}-drawer-line${y}`, x, z, 0.712, 0.662, y - 0.005, y + 0.005, '#6a7177');
      [['#3d8a57', 0.1], ['#b5483c', 0.15], ['#20262c', 0.2], ['#20262c', 0.25]].forEach(([c, dx], i) =>
        drawn(`${id}-button-${i}`, x + (dx as number), z + 0.14, 0.03, 0.03, 1.12, 1.135, c as string));
      drawn(`${id}-out-tray`, x - 0.42, z, 0.14, 0.3, 0.75, 0.77, '#6a7177');
      drawn(`${id}-copies`, x - 0.42, z, 0.12, 0.26, 0.77, 0.79, '#f7f6f0');
    },
    // A water cooler; with detail, its taps and drip tray face `front`.
    cooler(x: number, z: number, front: Side = 's') {
      const id = name('cooler');
      solid(id, x, z, 0.36, 0.36, 0, 1, '#e3e6e6');
      drawn(`${id}-bottle`, x, z, 0.28, 0.28, 1, 1.35, '#8fc3dc');
      if (!detail) return;
      const f = FACING[front];
      const right = { x: f.z, z: -f.x };
      const on = (u: number, out: number, w: number, d: number, bottom: number, top: number, color: string, key: string) => drawn(`${id}-${key}`,
        x + right.x * u + f.x * out, z + right.z * u + f.z * out, Math.abs(right.x) * w + Math.abs(f.x) * d, Math.abs(right.z) * w + Math.abs(f.z) * d, bottom, top, color);
      on(-0.06, 0.19, 0.05, 0.04, 0.82, 0.88, '#2f6f9f', 'tap-cold');
      on(0.06, 0.19, 0.05, 0.04, 0.82, 0.88, '#b5483c', 'tap-hot');
      on(0, 0.2, 0.24, 0.05, 0.6, 0.62, HANDLE, 'drip-tray');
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
      if (!detail) return;
      // A tray along the bottom of the frame, with a marker in it.
      put('tray', width * 0.6, 1.02, 1.05, 0.07, '#4b5157');
      put('marker', 0.12, 1.05, 1.068, 0.06, '#2f6f9f');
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
        if (!detail) return;
        drawn(`${id}-rim${i}`, bx, bz, 0.4, 0.4, 0.66, 0.7, '#2c3237');
        drawn(`${id}-label${i}`, bx, bz, 0.16, 0.392, 0.38, 0.52, '#f2efe6');
        drawn(`${id}-label-b${i}`, bx, bz, 0.392, 0.16, 0.38, 0.52, '#f2efe6');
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
