import type { Box, MapWall } from '../contracts.js';
import { FLOOR_COUNT, PLAN_D, PLAN_W, ROOM_H, SLAB, box, floorY, hangSign } from './build.js';
import type { Parts, RoomKind, RoomPlan, Side } from './build.js';

// ---------- Office Building: the outside windows, set into the outer walls ----------
//
// The outer walls are 0.6 m thick, and their inner faces are the edges of the plan. Each window is an opening REVEAL deep
// in the inner half of the wall, lined with plaster, with a stone sill and a framed pane of glass at the back. The outer
// half of the wall stays whole, so the tower looks the same from outside. The main entrance is a glass front instead,
// floor to ceiling, with a pair of glass doors in the middle (see ENTRANCE).

const OUTER = 0.6;
export const REVEAL = 0.3;
// The opening: WIDTH across, from SILL to HEAD above the floor.
const WIDTH = 2.1;
const SILL = 1.1;
const HEAD = 2.6;
// One window for every SPACING metres of a room's outer wall, spread evenly along it.
const SPACING = 3;
const NO_WINDOWS: readonly RoomKind[] = ['washroom', 'lift', 'stairs', 'locker', 'store', 'jail'];
const SIDES: readonly Side[] = ['n', 's', 'w', 'e'];

const GLASS = '#b9d6e8';
const FRAME = '#3a3f45';
const LINING = '#e2ddd2';
const STONE = '#cfc6b4';
const WALL_COLOR = '#8a8f98';

// The main entrance: the reception's whole south wall is glass, from the floor to the ceiling and from one side wall to
// the other but for a pier at each end, with the doors in the middle, where the south exit is.
const ENTRANCE = { room: 'reception', side: 's' as Side, pier: 0.4 };
const DARK = '#2f3439';
const STEEL = '#c9ccce';

// `along` is the window's middle, in plan coordinates along its wall: x on the north and south walls, z on the west and
// east. `sill` and `head` are heights above the floor.
export type OuterWindow = Readonly<{ id: string; side: Side; along: number; width: number; sill: number; head: number; entrance?: boolean }>;

// Every outside window on one floor.
export function outerWindows(rooms: readonly RoomPlan[]): OuterWindow[] {
  return rooms.flatMap(({ id, kind, rect: [x0, z0, x1, z1] }) => {
    if (NO_WINDOWS.includes(kind)) return [];
    const spans: [Side, boolean, number, number][] = [['n', z0 === 0, x0, x1], ['s', z1 === PLAN_D, x0, x1], ['w', x0 === 0, z0, z1], ['e', x1 === PLAN_W, z0, z1]];
    return spans.flatMap(([side, on, from, until]): OuterWindow[] => {
      if (!on) return [];
      if (id === ENTRANCE.room && side === ENTRANCE.side) {
        return [{ id: `window-${id}-${side}0`, side, along: (from + until) / 2, width: until - from - 2 * ENTRANCE.pier, sill: 0, head: ROOM_H, entrance: true }];
      }
      const n = Math.floor((until - from) / SPACING);
      return Array.from({ length: n }, (_, i) => ({ id: `window-${id}-${side}${i}`, side, along: from + (until - from) * (i + 0.5) / n, width: WIDTH, sill: SILL, head: HEAD }));
    });
  });
}

// Where a wall's inner face is, which way into the building is, and how far it runs.
const WALLS: Record<Side, { line: number; inward: 1 | -1; alongX: boolean; length: number }> = {
  n: { line: 0, inward: 1, alongX: true, length: PLAN_W },
  s: { line: PLAN_D, inward: -1, alongX: true, length: PLAN_W },
  w: { line: 0, inward: 1, alongX: false, length: PLAN_D },
  e: { line: PLAN_W, inward: -1, alongX: false, length: PLAN_D },
};

// A box on one wall: `u` along the wall, `y` up and `d` into the wall (out of the building) from its inner face.
function onWall(side: Side, id: string, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, color: string, look?: Box['look']): Box {
  const { line, inward, alongX } = WALLS[side];
  const [u, d, w, t] = [(u0 + u1) / 2, line - inward * (d0 + d1) / 2, u1 - u0, d1 - d0];
  return alongX ? box(id, u, (y0 + y1) / 2, d, w, y1 - y0, t, color, look) : box(id, d, (y0 + y1) / 2, u, t, y1 - y0, w, color, look);
}

// A wall from `from` to `until` along it and `low` to `high` up, cut round `windows` (heights above `y0`): the pieces
// left, as [u0, u1, bottom, top]. It is cut in level bands, from one window's sill or head to the next, so each band is
// as few pieces as can be: whole below and above windows of the same height.
function cut(from: number, until: number, low: number, high: number, y0: number, windows: readonly OuterWindow[]): [number, number, number, number][] {
  const levels = [...new Set([low, high, ...windows.flatMap(({ sill, head }) => [y0 + sill, y0 + head])])].filter(y => y >= low && y <= high).sort((a, b) => a - b);
  const out: [number, number, number, number][] = [];
  for (let i = 0; i + 1 < levels.length; i++) {
    const [bottom, top] = [levels[i], levels[i + 1]];
    const through = windows.filter(({ sill, head }) => y0 + sill <= bottom && y0 + head >= top).sort((a, b) => a.along - b.along);
    let start = from;
    for (const { along, width } of through) {
      out.push([start, along - width / 2, bottom, top]);
      start = along + width / 2;
    }
    out.push([start, until, bottom, top]);
  }
  return out.filter(([u0, u1, b, t]) => u1 - u0 > 1e-6 && t - b > 1e-6);
}

// The outer walls, as solids. The outer half is one tall block per side, the inner half one band per storey, cut round
// that storey's windows. A storey's band runs from the bottom of its floor slab to the bottom of the next, so each piece
// is drawn with the storey it belongs to.
export function outerWalls(plans: readonly (readonly RoomPlan[])[]): Box[] {
  const [bottom, top] = [-SLAB, floorY(FLOOR_COUNT) + ROOM_H + SLAB];
  const out: Box[] = [];
  for (const side of SIDES) {
    const { length, alongX } = WALLS[side];
    // The north and south walls run past the corners, over the ends of the west and east walls.
    const [from, until] = alongX ? [-OUTER, length + OUTER] : [0, length];
    const name = { n: 'north', s: 'south', w: 'west', e: 'east' }[side];
    out.push(onWall(side, `outer-${name}`, from, until, bottom, top, REVEAL, OUTER, WALL_COLOR));
    plans.forEach((rooms, index) => {
      const floor = index + 1;
      const y0 = floorY(floor);
      const [low, high] = [floor === 1 ? bottom : y0 - SLAB, floor === FLOOR_COUNT ? top : y0 + ROOM_H];
      cut(from, until, low, high, y0, outerWindows(rooms).filter(window => window.side === side)).forEach(([u0, u1, b, t], i) =>
        out.push(onWall(side, `outer-${name}-${floor}-${i}`, u0, u1, b, t, 0, REVEAL, WALL_COLOR)));
    });
  }
  return out;
}

// A wall finish on an outer wall, cut round the windows in it.
export function cutFinish(wall: MapWall, side: Side, rooms: readonly RoomPlan[], floor: number): MapWall[] {
  const { alongX } = WALLS[side];
  const mid = alongX ? wall.center.x + PLAN_W / 2 : wall.center.z + PLAN_D / 2;
  const [from, until] = [mid - wall.width / 2, mid + wall.width / 2];
  const windows = outerWindows(rooms).filter(window => window.side === side && window.along > from && window.along < until);
  if (!windows.length) return [wall];
  const y0 = floorY(floor);
  return cut(from, until, 0, ROOM_H, 0, windows).map(([u0, u1, bottom, top], i) => {
    const u = (u0 + u1) / 2 - (alongX ? PLAN_W : PLAN_D) / 2;
    const center = alongX ? { ...wall.center, x: u, y: y0 + (bottom + top) / 2 } : { ...wall.center, z: u, y: y0 + (bottom + top) / 2 };
    return { ...wall, id: `${wall.id}-${i}`, center, width: u1 - u0, height: top - bottom, up: bottom };
  });
}

// The glass, its frame, the sill and the plaster lining of every outside window on one floor. All of it is only drawn.
// The pane keeps the id `f<floor>-window-<room>-<side><n>` and the 'glow' look: the client finds the panes by them, to
// show the view out over the city on them.
export function dressWindows(floor: number, rooms: readonly RoomPlan[], out: Parts) {
  const y0 = floorY(floor);
  const [sill, head] = [y0 + SILL, y0 + HEAD];
  for (const window of outerWindows(rooms)) {
    const { id, side, along, width } = window;
    const [l, r] = [along - width / 2, along + width / 2];
    const add = (part: string, u0: number, u1: number, b: number, t: number, d0: number, d1: number, color: string, look?: Box['look']) =>
      out.decor.push(onWall(side, `f${floor}-${id}${part}`, u0, u1, b, t, d0, d1, color, look));
    if (window.entrance) { dressEntrance(floor, window, add, out); continue; }
    add('', l, r, sill, head, REVEAL - 0.05, REVEAL - 0.01, GLASS, 'glow');
    // The frame round the glass, and a post down its middle.
    const [bar, deep] = [0.06, [REVEAL - 0.07, REVEAL - 0.01]] as const;
    add('-frame-head', l, r, head - bar, head, ...deep, FRAME);
    add('-frame-foot', l, r, sill, sill + bar, ...deep, FRAME);
    add('-frame-left', l, l + bar, sill + bar, head - bar, ...deep, FRAME);
    add('-frame-right', r - bar, r, sill + bar, head - bar, ...deep, FRAME);
    add('-frame-post', along - 0.025, along + 0.025, sill + bar, head - bar, REVEAL - 0.06, REVEAL - 0.01, FRAME);
    // The lining stands a few millimetres proud of the wall, over the cut edges of the wall finish.
    const lining = 0.012;
    add('-lining-left', l, l + lining, sill, head, -0.006, REVEAL - 0.075, LINING);
    add('-lining-right', r - lining, r, sill, head, -0.006, REVEAL - 0.075, LINING);
    add('-lining-head', l + lining, r - lining, head - lining, head, -0.006, REVEAL - 0.075, LINING);
    // A stone sill, a little wider than the opening, running into the wall at each end and 4 cm out over it.
    add('-sill', l - 0.03, r + 0.03, sill - 0.02, sill + 0.035, -0.04, REVEAL - 0.075, STONE);
  }
}

type Add = (part: string, u0: number, u1: number, b: number, t: number, d0: number, d1: number, color: string, look?: Box['look']) => void;

// The entrance's glass front: one pane behind dark posts and bars, and a pair of glass doors in the middle with long
// steel pull handles and the EXIT sign over them. The doors are only drawn: the exit is a place to reach, and the street
// outside is only a view.
function dressEntrance(floor: number, { id, side, along, width }: OuterWindow, add: Add, out: Parts) {
  const y0 = floorY(floor);
  const [l, r] = [along - width / 2, along + width / 2];
  const [bottom, top] = [y0, y0 + ROOM_H];
  add('', l, r, bottom, top, REVEAL - 0.05, REVEAL - 0.01, GLASS, 'glow');
  const frame = [REVEAL - 0.11, REVEAL - 0.01] as const;
  // The doors: two leaves, 1.1 m each, 2.5 m tall, under a solid head with the EXIT sign; a narrow light either side.
  const [leaf, high, light] = [1.1, 2.5, 0.55];
  const [doorL, doorR] = [along - leaf, along + leaf];
  const transom = [y0 + high, y0 + high + 0.1] as const;
  // Round the edge, a bar across under the transom glass, and posts: beside the lights, and halfway along each side.
  add('-frame-left', l, l + 0.1, bottom, top, ...frame, DARK);
  add('-frame-right', r - 0.1, r, bottom, top, ...frame, DARK);
  add('-frame-head', l + 0.1, r - 0.1, top - 0.1, top, ...frame, DARK);
  add('-frame-foot', l + 0.1, r - 0.1, bottom, bottom + 0.06, ...frame, DARK);
  add('-transom', l + 0.1, r - 0.1, ...transom, ...frame, DARK);
  const posts = [(l + doorL - light) / 2, doorL - light, doorR + light, (r + doorR + light) / 2];
  posts.forEach((u, i) => {
    const half = i === 1 || i === 2 ? 0.05 : 0.04;
    add(`-post${i}`, u - half, u + half, bottom + 0.06, top - 0.1, ...frame, DARK);
  });
  for (const u of [doorL, doorR]) add(`-door-post${u < along ? 'L' : 'R'}`, u - 0.04, u + 0.04, bottom + 0.06, transom[0], ...frame, DARK);
  // The head over the doors carries the EXIT sign.
  add('-door-head', doorL - light + 0.05, doorR + light - 0.05, transom[1], transom[1] + 0.34, ...frame, DARK);
  const { line, inward } = WALLS[side];
  const face = line - inward * frame[0];
  const facing = WALLS[side].alongX ? { x: 0, z: inward } : { x: inward, z: 0 };
  const [sx, sz] = WALLS[side].alongX ? [along, face] : [face, along];
  hangSign(out, { id: `f${floor}-${id}-exit-sign`, text: 'EXIT', x: sx, y: transom[1] + 0.17, z: sz, facing, width: 1, height: 0.28, color: '#1c8a45' }, 0.03);
  // Each leaf: a frame round its glass, 3 cm nearer the room than the front, and a steel bar handle on the room side of
  // its stile by the middle, where the leaves meet.
  const doorDepth = [REVEAL - 0.15, REVEAL - 0.06] as const;
  for (const [name, u0, u1] of [['left', doorL + 0.04, along - 0.006], ['right', along + 0.006, doorR - 0.04]] as const) {
    add(`-door-${name}-outer`, u0, u0 + 0.09, bottom + 0.02, transom[0], ...doorDepth, DARK);
    add(`-door-${name}-inner`, u1 - 0.09, u1, bottom + 0.02, transom[0], ...doorDepth, DARK);
    add(`-door-${name}-top`, u0 + 0.09, u1 - 0.09, transom[0] - 0.09, transom[0], ...doorDepth, DARK);
    add(`-door-${name}-bottom`, u0 + 0.09, u1 - 0.09, bottom + 0.02, bottom + 0.14, ...doorDepth, DARK);
    const grip = name === 'left' ? u1 - 0.045 : u0 + 0.045;
    const [g0, g1] = [doorDepth[0] - 0.095, doorDepth[0] - 0.06];
    add(`-door-${name}-handle`, grip - 0.0175, grip + 0.0175, y0 + 0.45, y0 + 2.05, g0, g1, STEEL);
    for (const y of [0.55, 1.95]) add(`-door-${name}-standoff${y}`, grip - 0.012, grip + 0.012, y0 + y - 0.012, y0 + y + 0.012, g1, doorDepth[0], STEEL);
  }
  // Dark linings on the sides and the top of the opening, and a dark threshold across its floor.
  const lining = 0.012;
  add('-lining-left', l, l + lining, bottom, top, -0.006, frame[0], DARK);
  add('-lining-right', r - lining, r, bottom, top, -0.006, frame[0], DARK);
  add('-lining-head', l + lining, r - lining, top - lining, top, -0.006, frame[0], DARK);
  add('-threshold', l + lining, r - lining, bottom, bottom + 0.012, -0.02, frame[0], DARK);
}

// For tests: the space each window's opening takes in the wall.
export const windowOpening = (floor: number, { side, along, width, sill, head }: OuterWindow) =>
  onWall(side, 'opening', along - width / 2, along + width / 2, floorY(floor) + sill, floorY(floor) + head, 0, REVEAL, '');
