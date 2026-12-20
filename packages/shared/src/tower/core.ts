import type { Box } from '../contracts.js';
import { elevatorShaft } from '../elevators.js';
import type { ElevatorSpec } from '../elevators.js';
import { FLOOR_COUNT, PLAN_D, PLAN_W, ROOM_H, SLAB, STOREY_H, WALL, at, box, corridorAt, cutHole, floorY, planCells } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';

// ---------- What every floor shares: the shell, slabs, stairs and elevators ----------

const TOP = floorY(FLOOR_COUNT) + ROOM_H;
const FLOORS = Array.from({ length: FLOOR_COUNT }, (_, i) => i + 1);
const CONCRETE = '#74787d';
const STEP = '#8d959d';

export const CORE: readonly RoomPlan[] = [
  { id: 'main-stairs', name: 'Main stairs', kind: 'stairs', rect: [34, 0, 40, 10], doors: ['s'] },
  { id: 'west-stairs', name: 'West stairs', kind: 'stairs', rect: [0, 18, 8, 23], doors: ['e'] },
  { id: 'east-stairs', name: 'East stairs', kind: 'stairs', rect: [52, 16, 60, 21], doors: ['w'] },
  { id: 'elevators', name: 'Elevators', kind: 'lift', rect: [27, 0, 34, 3], doors: [] },
];

const elevator = (id: string, label: string, x: number): ElevatorSpec => ({
  id, label, x: x - PLAN_W / 2, z: 1.5 - PLAN_D / 2, width: 2.2, depth: 2.2, facing: 1,
  floors: FLOORS.map(floor => ({ label: String(floor), y: floorY(floor) })),
});
export const TOWER_ELEVATORS: readonly ElevatorSpec[] = [
  elevator('tower-elevator-left', 'Left Elevator', 29.2), elevator('tower-elevator-right', 'Right Elevator', 31.8),
];
const SHAFTS: Rect = [27 + WALL / 2, 0, 34 - WALL / 2, 3];

// Two flights per floor with a landing halfway, side by side round a solid wall. `entry` is the side you walk in from:
// the flight up starts on the right as you walk in, and the flight down on the left.
type Stairs = { id: string; rect: Rect; entry: 's' | 'e' | 'w'; landing: number; tread: number };
const STAIRS: readonly Stairs[] = [
  { id: 'main', rect: [34, 0, 40, 10], entry: 's', landing: 2.5, tread: 0.5 },
  { id: 'west', rect: [0, 18, 8, 23], entry: 'e', landing: 2, tread: 0.4 },
  { id: 'east', rect: [52, 16, 60, 21], entry: 'w', landing: 2, tread: 0.4 },
];
const STEPS = STOREY_H / 2 / 0.2;

// Turns a stretch measured from the entry (u) and across it (v) into a plan rectangle inside the stairwell's walls.
function stairRect({ rect: [x0, z0, x1, z1], entry }: Stairs, u0: number, u1: number, v0: number, v1: number): Rect {
  if (entry === 's') return [x0 + v0, z1 - u1, x0 + v1, z1 - u0];
  return entry === 'e' ? [x1 - u1, z1 - v1, x1 - u0, z1 - v0] : [x0 + u0, z0 + v0, x0 + u1, z0 + v1];
}
const stairSize = ({ rect: [x0, z0, x1, z1], entry }: Stairs) => entry === 's' ? { length: z1 - z0, width: x1 - x0 } : { length: x1 - x0, width: z1 - z0 };
const inside = (s: Stairs) => ({ v0: WALL / 2, v1: stairSize(s).width - WALL / 2, end: stairSize(s).length });
const stairHole = (s: Stairs): Rect => { const { v0, v1, end } = inside(s); return stairRect(s, s.landing, end, v0, v1); };

function buildStairs(s: Stairs): Box[] {
  const { v0, v1, end } = inside(s);
  const { width } = stairSize(s);
  const SPINE = 0.2;
  const [a, b] = [s.landing, s.landing + STEPS * s.tread];
  const solids: Box[] = [];
  const add = (id: string, u0: number, u1: number, w0: number, w1: number, bottom: number, top: number, color = STEP) => {
    const [x0, z0, x1, z1] = stairRect(s, u0, u1, w0, w1);
    solids.push(box(`stairs-${s.id}-${id}`, (x0 + x1) / 2, (bottom + top) / 2, (z0 + z1) / 2, x1 - x0, top - bottom, z1 - z0, color));
  };
  for (const floor of FLOORS.slice(0, -1)) {
    const y = floorY(floor);
    // Under the first floor's stairs is solid, so nobody can crawl in beneath them.
    const under = (top: number, thick: number) => floor === 1 ? 0 : top - thick;
    for (let i = 1; i <= STEPS; i++) {
      const up = y + i * 0.2;
      add(`${floor}-up-${i}`, a + (i - 1) * s.tread, a + i * s.tread, width / 2 + SPINE / 2, v1, under(up, 0.4), up);
      const on = y + 2 + i * 0.2;
      add(`${floor}-on-${i}`, b - i * s.tread, b - (i - 1) * s.tread, v0, width / 2 - SPINE / 2, under(on, 0.4), on);
    }
    add(`${floor}-half`, b, end, v0, v1, under(y + 2, 0.3), y + 2);
  }
  add('spine', a, b, width / 2 - SPINE / 2, width / 2 + SPINE / 2, 0, TOP, '#a9afb5');
  // The top floor has no flight up, so a wall keeps you out of the drop.
  add('rail', a - 0.12, a, width / 2 - SPINE / 2, v1, floorY(FLOOR_COUNT), floorY(FLOOR_COUNT) + 1.1, '#c9a227');
  return solids;
}

export function buildShell(out: Parts) {
  const ground = box('ground', PLAN_W / 2, -SLAB / 2, PLAN_D / 2, PLAN_W, SLAB, PLAN_D, CONCRETE);
  const holes = STAIRS.map(stairHole);
  const slab = (id: string, top: number, cuts: readonly Rect[]) => cuts.reduce<Box[]>((pieces, hole) => pieces.flatMap(piece => cutHole(piece, hole)),
    [box(id, PLAN_W / 2, top - SLAB / 2, PLAN_D / 2, PLAN_W, SLAB, PLAN_D, CONCRETE)]);
  out.solids.push(...cutHole(ground, SHAFTS));
  for (const floor of FLOORS.slice(1)) out.solids.push(...slab(`slab-${floor}-`, floorY(floor), [SHAFTS, ...holes]));
  out.solids.push(...slab('roof-', TOP + SLAB, [SHAFTS]));
  // The outer walls, whose inner faces are the edges of the plan.
  const [bottom, top, out6] = [-SLAB, TOP + SLAB, 0.6];
  const [y, h] = [(bottom + top) / 2, top - bottom];
  out.solids.push(
    box('outer-north', PLAN_W / 2, y, -out6 / 2, PLAN_W + 2 * out6, h, out6, '#8a8f98'),
    box('outer-south', PLAN_W / 2, y, PLAN_D + out6 / 2, PLAN_W + 2 * out6, h, out6, '#8a8f98'),
    box('outer-west', -out6 / 2, y, PLAN_D / 2, out6, h, PLAN_D, '#8a8f98'),
    box('outer-east', PLAN_W + out6 / 2, y, PLAN_D / 2, out6, h, PLAN_D, '#8a8f98'),
  );
  for (const stairs of STAIRS) out.solids.push(...buildStairs(stairs));
  for (const spec of TOWER_ELEVATORS) out.solids.push(...elevatorShaft(spec, -SLAB, TOP));
  // Solid piers beside the shafts fill the rest of the elevator bank.
  for (const [id, x0, x1] of [['west', SHAFTS[0], 27.8], ['east', 33.2, SHAFTS[2]]] as const) {
    out.solids.push(box(`elevator-pier-${id}`, (x0 + x1) / 2, (TOP - SLAB) / 2, 1.5, x1 - x0, TOP + SLAB, 3, '#7c838c'));
  }
}

const NO_WINDOWS: readonly RoomKind[] = ['washroom', 'lift', 'stairs', 'locker', 'store', 'jail'];

// Ceilings, lamps and outside windows for one floor. All of it is only drawn.
export function dressFloor(floor: number, rooms: readonly RoomPlan[], out: Parts, ceiling = '#9aa09f') {
  const y0 = floorY(floor);
  const add = (id: string, ...args: [number, number, number, number, number, number, string, Box['look']?]) => out.decor.push(box(`f${floor}-${id}`, ...args));
  const cover = box(`f${floor}-ceiling-`, PLAN_W / 2, y0 + ROOM_H - 0.005, PLAN_D / 2, PLAN_W, 0.01, PLAN_D, ceiling, 'glow');
  const cuts = floor === FLOOR_COUNT ? [SHAFTS] : [SHAFTS, ...STAIRS.map(stairHole)];
  out.decor.push(...cuts.reduce<Box[]>((pieces, hole) => pieces.flatMap(piece => cutHole(piece, hole)), [cover]));
  const cells = planCells(rooms);
  const lamp = (id: string, x: number, z: number) => add(`lamp-${id}`, x, y0 + ROOM_H - 0.025, z, 1.3, 0.03, 0.35, '#fff8e2', 'glow');
  for (const { id, kind, rect: [x0, z0, x1, z1] } of rooms) {
    if (kind === 'lift' || kind === 'stairs') continue;
    const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / 4)), Math.max(1, Math.round((z1 - z0) / 3.5))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lamp(`${id}-${i}-${j}`, x0 + (x1 - x0) * (i + 0.5) / nx, z0 + (z1 - z0) * (j + 0.5) / nz);
    // An air vent and a smoke detector.
    const [vx, vz] = [x0 + 1, z0 + 1];
    add(`vent-${id}`, vx, y0 + ROOM_H - 0.02, vz, 0.6, 0.02, 0.6, '#7d8484', 'glow');
    for (let i = 0; i < 4; i++) add(`vent-${id}-${i}`, vx, y0 + ROOM_H - 0.034, vz - 0.21 + i * 0.14, 0.52, 0.012, 0.05, '#aeb4b3', 'glow');
    add(`smoke-${id}`, (x0 + x1) / 2 + 0.95, y0 + ROOM_H - 0.035, (z0 + z1) / 2, 0.14, 0.05, 0.14, '#f3f3ee', 'glow');
    if (NO_WINDOWS.includes(kind)) continue;
    const pane = (side: string, alongX: boolean, line: number, from: number, until: number) => {
      const n = Math.floor((until - from) / 3);
      for (let i = 0; i < n; i++) {
        const mid = from + (until - from) * (i + 0.5) / n;
        const size: [number, number, number] = alongX ? [2.1, 1.5, 0.04] : [0.04, 1.5, 2.1];
        const [x, z] = alongX ? [mid, line] : [line, mid];
        add(`window-${id}-${side}${i}`, x, y0 + 1.85, z, ...size, '#b9d6e8', 'glow');
      }
    };
    if (z0 === 0) pane('n', true, 0.02, x0, x1);
    if (z1 === PLAN_D) pane('s', true, PLAN_D - 0.02, x0, x1);
    if (x0 === 0) pane('w', false, 0.02, z0, z1);
    if (x1 === PLAN_W) pane('e', false, PLAN_W - 0.02, z0, z1);
  }
  for (let x = 2.5; x < PLAN_W; x += 5) for (let z = 2; z < PLAN_D; z += 4) {
    if ([-1, 0, 1].every(dx => [-0.5, 0.5].every(dz => corridorAt(cells, x + dx, z + dz)))) lamp(`hall-${x}-${z}`, x, z);
  }
}

// The floor's number, in the elevator lobby and beside each side staircase.
export function floorSigns(floor: number, name: string, out: Parts) {
  const y = floorY(floor) + 2;
  const sign = (id: string, text: string, x: number, z: number, facing: { x: number; z: number }, width: number) =>
    out.signs.push({ id: `f${floor}-floor-${id}`, text, position: at(x, y, z), facing, width, height: 0.6, color: '#1b2330' });
  sign('lobby', `${floor}  ${name}`, 34 - WALL / 2 - 0.012, 6, { x: -1, z: 0 }, 2.6);
  for (const [id, x0] of [['west', 8 + WALL / 2 + 0.012], ['east', 52 - WALL / 2 - 0.012]] as const) {
    sign(id, `Floor ${floor}`, x0, id === 'west' ? 18.55 : 20.5, { x: id === 'west' ? 1 : -1, z: 0 }, 0.75);
  }
}
