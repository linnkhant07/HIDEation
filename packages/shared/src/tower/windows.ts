import type { Box, MapWall } from '../contracts.js';
import { FLOOR_COUNT, PLAN_D, PLAN_W, ROOM_H, SLAB, box, floorY } from './build.js';
import type { Parts, RoomKind, RoomPlan, Side } from './build.js';

// ---------- Office Tower: the outside windows, set into the outer walls ----------
//
// The outer walls are 0.6 m thick, and their inner faces are the edges of the plan. Each window is an opening REVEAL deep
// in the inner half of the wall, lined with plaster, with a stone sill and a framed pane of glass at the back. The outer
// half of the wall stays whole, so the tower looks the same from outside.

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

export type OuterWindow = Readonly<{ id: string; side: Side; along: number }>;

// Every outside window on one floor. `along` is its middle, in plan coordinates along its wall: x on the north and south
// walls, z on the west and east.
export function outerWindows(rooms: readonly RoomPlan[]): OuterWindow[] {
  return rooms.flatMap(({ id, kind, rect: [x0, z0, x1, z1] }) => {
    if (NO_WINDOWS.includes(kind)) return [];
    const spans: [Side, boolean, number, number][] = [['n', z0 === 0, x0, x1], ['s', z1 === PLAN_D, x0, x1], ['w', x0 === 0, z0, z1], ['e', x1 === PLAN_W, z0, z1]];
    return spans.flatMap(([side, on, from, until]) => {
      if (!on) return [];
      const n = Math.floor((until - from) / SPACING);
      return Array.from({ length: n }, (_, i) => ({ id: `window-${id}-${side}${i}`, side, along: from + (until - from) * (i + 0.5) / n }));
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

// The stretches of [from, until] left between the windows at `centres`.
function between(from: number, until: number, centres: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  let start = from;
  for (const c of [...centres].sort((a, b) => a - b)) {
    out.push([start, c - WIDTH / 2]);
    start = c + WIDTH / 2;
  }
  out.push([start, until]);
  return out.filter(([a, b]) => b - a > 1e-6);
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
      const centres = outerWindows(rooms).filter(window => window.side === side).map(window => window.along);
      const piece = (part: string, u0: number, u1: number, y1: number, y2: number) =>
        out.push(onWall(side, `outer-${name}-${floor}-${part}`, u0, u1, y1, y2, 0, REVEAL, WALL_COLOR));
      if (!centres.length) { piece('band', from, until, low, high); return; }
      piece('below', from, until, low, y0 + SILL);
      piece('above', from, until, y0 + HEAD, high);
      between(from, until, centres).forEach(([u0, u1], i) => piece(`pier${i}`, u0, u1, y0 + SILL, y0 + HEAD));
    });
  }
  return out;
}

// A wall finish on an outer wall, cut round the windows in it.
export function cutFinish(wall: MapWall, side: Side, rooms: readonly RoomPlan[], floor: number): MapWall[] {
  const { alongX } = WALLS[side];
  const mid = alongX ? wall.center.x + PLAN_W / 2 : wall.center.z + PLAN_D / 2;
  const [from, until] = [mid - wall.width / 2, mid + wall.width / 2];
  const centres = outerWindows(rooms).filter(window => window.side === side && window.along > from && window.along < until).map(window => window.along);
  if (!centres.length) return [wall];
  const y0 = floorY(floor);
  const piece = (part: string, u0: number, u1: number, bottom: number, top: number): MapWall => {
    const u = (u0 + u1) / 2 - (alongX ? PLAN_W : PLAN_D) / 2;
    const center = alongX ? { ...wall.center, x: u, y: y0 + (bottom + top) / 2 } : { ...wall.center, z: u, y: y0 + (bottom + top) / 2 };
    return { ...wall, id: `${wall.id}-${part}`, center, width: u1 - u0, height: top - bottom, up: bottom };
  };
  return [
    piece('below', from, until, 0, SILL),
    piece('above', from, until, HEAD, ROOM_H),
    ...between(from, until, centres).map(([u0, u1], i) => piece(`pier${i}`, u0, u1, SILL, HEAD)),
  ];
}

// The glass, its frame, the sill and the plaster lining of every outside window on one floor. All of it is only drawn.
// The pane keeps the id `f<floor>-window-<room>-<side><n>` and the 'glow' look: the client finds the panes by them, to
// show the view out over the city on them.
export function dressWindows(floor: number, rooms: readonly RoomPlan[], out: Parts) {
  const y0 = floorY(floor);
  const [sill, head] = [y0 + SILL, y0 + HEAD];
  for (const { id, side, along } of outerWindows(rooms)) {
    const [l, r] = [along - WIDTH / 2, along + WIDTH / 2];
    const add = (part: string, u0: number, u1: number, b: number, t: number, d0: number, d1: number, color: string, look?: Box['look']) =>
      out.decor.push(onWall(side, `f${floor}-${id}${part}`, u0, u1, b, t, d0, d1, color, look));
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

// For tests: the space each window's opening takes in the wall.
export const windowOpening = (floor: number, { side, along }: OuterWindow) =>
  onWall(side, 'opening', along - WIDTH / 2, along + WIDTH / 2, floorY(floor) + SILL, floorY(floor) + HEAD, 0, REVEAL, '');
