import type { Box, MapSlope, MapWall } from '../contracts.js';
import { cameraMount } from '../depth.js';
import type { CameraAnchor } from '../depth.js';
import { elevatorShaft } from '../elevators.js';
import type { ElevatorSpec } from '../elevators.js';
import { FLOOR_COUNT, PLAN_D, PLAN_W, ROOM_H, SLAB, STOREY_H, WALL, at, box, corridorAt, cutHole, floorY, hangSign, planCells } from './build.js';
import type { Parts, Rect, RoomKind, RoomPlan } from './build.js';

// ---------- What every floor shares: the shell, slabs, stairs and elevators ----------

const TOP = floorY(FLOOR_COUNT) + ROOM_H;
const FLOORS = Array.from({ length: FLOOR_COUNT }, (_, i) => i + 1);
// The rooftop is a level above the top floor, reached by the same stairs and elevators. Its houses (stair houses and the
// lift lobby) stand ROOM_H tall on the roof, and the stairs, shafts and piers run up into them.
export const ROOF_LEVEL = FLOOR_COUNT + 1;
export const ROOF_Y = floorY(ROOF_LEVEL);
export const HOUSE_TOP = ROOF_Y + ROOM_H;
const CONCRETE = '#74787d';
const STEP = '#8d959d';

// The face of the elevators' landing wall, toward the lobby.
const LIFT_FACE = 3;
export const CORE: readonly RoomPlan[] = [
  { id: 'main-stairs', name: 'Main Stairs', kind: 'stairs', rect: [34, 0, 40, 10], doors: ['s'] },
  { id: 'west-stairs', name: 'West Stairs', kind: 'stairs', rect: [0, 18, 8, 23], doors: ['e'] },
  { id: 'east-stairs', name: 'East Stairs', kind: 'stairs', rect: [52, 16, 60, 21], doors: ['w'] },
  { id: 'elevators', name: 'Elevators', kind: 'lift', rect: [27, 0, 34, 3], doors: [] },
];

const elevator = (id: string, label: string, x: number): ElevatorSpec => ({
  id, label, x: x - PLAN_W / 2, z: 1.5 - PLAN_D / 2, width: 2.2, depth: 2.2, facing: 1,
  floors: [...FLOORS.map(floor => ({ label: String(floor), y: floorY(floor) })), { label: 'R', y: ROOF_Y }],
});
export const TOWER_ELEVATORS: readonly ElevatorSpec[] = [
  elevator('tower-elevator-left', 'Left Elevator', 29.2), elevator('tower-elevator-right', 'Right Elevator', 31.8),
];
const SHAFTS: Rect = [27 + WALL / 2, 0, 34 - WALL / 2, 3];

// Two flights per floor with a landing halfway, side by side round a solid wall. `entry` is the side you walk in from:
// the flight up starts on the right as you walk in, and the flight down on the left.
type Stairs = { id: string; rect: Rect; entry: 's' | 'e' | 'w'; landing: number; tread: number };
// The floor signs of every staircase, on every floor. Change their words, font, colours, size or place here and every
// staircase follows. `text` is given the floor's number. `up` is the height of the sign's middle above the floor it
// stands on; `along` is where its middle goes along its stretch of wall, from 0 at one end to 1 at the other.
export type StairSignStyle = Readonly<{
  text: (floor: string) => string;
  width: number; height: number; up: number; along: number;
  color: string; ink: string; font: string; board: number;
  // Only the words, painted on the wall: no background, border or board.
  plain?: boolean;
}>;
export const STAIR_SIGNS = {
  // "FLOOR 3", inside the stairwell on the wall beside the way out, in the middle of the solid wall it hangs on.
  floor: { text: (floor: string) => `FLOOR ${floor}`, width: 1, height: 0.42, up: 1.9, along: 0.5, color: '#1b2330', ink: '#ffffff', font: 'system-ui', board: 0.02 },
  // A large "3" outside, in the corridor, on the front wall of the stairwell to the left of its doorway.
  corridor: { text: (floor: string) => floor, width: 0.7, height: 0.9, up: 1.75, along: 0.5, color: '#1b2330', ink: '#ffffff', font: 'system-ui', board: 0.03 },
  // A large plain grey "3" painted on the far wall of the half landing below floor 3, in front of anyone climbing to it.
  landing: { text: (floor: string) => floor, width: 1.2, height: 1.6, up: 1.7, along: 0.5, color: 'transparent', ink: '#5b6066', font: 'system-ui', board: 0, plain: true },
} satisfies Record<string, StairSignStyle>;

const STAIRS: readonly Stairs[] = [
  { id: 'main', rect: [34, 0, 40, 10], entry: 's', landing: 2.5, tread: 0.5 },
  { id: 'west', rect: [0, 18, 8, 23], entry: 'e', landing: 2, tread: 0.4 },
  { id: 'east', rect: [52, 16, 60, 21], entry: 'w', landing: 2, tread: 0.4 },
];
const STEPS = STOREY_H / 2 / 0.2;
// The wall at the top of each staircase, in its stair house on the roof: as thick as a wall, and finished like the
// stairwell's own walls.
const TOP_WALL = WALL;
const TOP_WALL_COLOR = '#b7b2a6';

// The stretch inside each stair house's doorway, before the flights: where its ceiling lamp hangs, clear of the spine.
export function stairEntry(roomId: string): Rect {
  const s = STAIRS.find(entry => `${entry.id}-stairs` === roomId);
  if (!s) throw new Error(`No staircase ${roomId}`);
  const { v0, v1 } = inside(s);
  return stairRect(s, WALL / 2, s.landing, v0, v1);
}

// Both faces of the wall at the top of each staircase, covered with the stairwell finish.
function topWallFinishes(s: Stairs): MapWall[] {
  const { v1 } = inside(s);
  const { width } = stairSize(s);
  const a = s.landing;
  const [x0, z0, x1, z1] = stairRect(s, a - TOP_WALL, a, width / 2 - SPINE / 2, v1);
  const y = ROOF_Y + ROOM_H / 2;
  if (s.entry === 's') return [[z0, -1], [z1, 1]].map(([z, side]) => ({
    id: `stairs-${s.id}-top-wall-${side}`, material: 'stairwell', center: at((x0 + x1) / 2, y, z + side * 0.004), facing: { x: 0, z: side }, width: x1 - x0, height: ROOM_H, up: 0,
  }));
  return [[x0, -1], [x1, 1]].map(([x, side]) => ({
    id: `stairs-${s.id}-top-wall-${side}`, material: 'stairwell', center: at(x + side * 0.004, y, (z0 + z1) / 2), facing: { x: side, z: 0 }, width: z1 - z0, height: ROOM_H, up: 0,
  }));
}
// The solid wall between the two flights.
const SPINE = 0.2;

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
  const [a, b] = [s.landing, s.landing + STEPS * s.tread];
  const solids: Box[] = [];
  const add = (id: string, u0: number, u1: number, w0: number, w1: number, bottom: number, top: number, color = STEP) => {
    const [x0, z0, x1, z1] = stairRect(s, u0, u1, w0, w1);
    solids.push(box(`stairs-${s.id}-${id}`, (x0 + x1) / 2, (bottom + top) / 2, (z0 + z1) / 2, x1 - x0, top - bottom, z1 - z0, color));
  };
  for (const floor of FLOORS) {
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
  add('spine', a, b, width / 2 - SPINE / 2, width / 2 + SPINE / 2, 0, HOUSE_TOP, '#a9afb5');
  // The rooftop has no flight up, so a wall in its stair house, up to the ceiling, closes off the drop.
  add('top-wall', a - TOP_WALL, a, width / 2 - SPINE / 2, v1, ROOF_Y, HOUSE_TOP, TOP_WALL_COLOR);
  return solids;
}

// The smooth underside of every flight and landing that can be seen from the floor below: one slope under each flight,
// meeting a flat piece under the landing. It runs just below the lowest corner of every step, so it hides them all and
// never sits above anything a player could bump into. The first floor's flights are solid to the ground.
function stairUndersides(s: Stairs): MapSlope[] {
  const { v0, v1, end } = inside(s);
  const half = stairSize(s).width / 2;
  const [a, b] = [s.landing, s.landing + STEPS * s.tread];
  const UNDER = 0.42;
  return FLOORS.slice(1).flatMap(floor => {
    const y = floorY(floor);
    const slope = (part: string, u0: number, y0: number, u1: number, y1: number, w0: number, w1: number): MapSlope => {
      const end2 = (u: number, height: number) => { const [x0, z0, x1, z1] = stairRect(s, u, u, w0, w1); return at((x0 + x1) / 2, height - UNDER, (z0 + z1) / 2); };
      return { id: `stairs-${s.id}-${floor}-under-${part}`, from: end2(u0, y0), to: end2(u1, y1), width: w1 - w0 };
    };
    return [slope('up', a, y, b, y + 2, half + SPINE / 2, v1), slope('half', b, y + 2, end, y + 2, v0, v1), slope('on', b, y + 2, a, y + 4, v0, half - SPINE / 2)];
  });
}

export function buildShell(out: Parts) {
  const ground = box('ground', PLAN_W / 2, -SLAB / 2, PLAN_D / 2, PLAN_W, SLAB, PLAN_D, CONCRETE);
  const holes = STAIRS.map(stairHole);
  const slab = (id: string, top: number, cuts: readonly Rect[]) => cuts.reduce<Box[]>((pieces, hole) => pieces.flatMap(piece => cutHole(piece, hole)),
    [box(id, PLAN_W / 2, top - SLAB / 2, PLAN_D / 2, PLAN_W, SLAB, PLAN_D, CONCRETE)]);
  out.solids.push(...cutHole(ground, SHAFTS));
  for (const floor of FLOORS.slice(1)) out.solids.push(...slab(`slab-${floor}-`, floorY(floor), [SHAFTS, ...holes]));
  // The roof is the rooftop's deck: open above the stairs, like every floor below it.
  out.solids.push(...slab('roof-', TOP + SLAB, [SHAFTS, ...holes]));
  // The outer walls, whose inner faces are the edges of the plan.
  const [bottom, top, out6] = [-SLAB, TOP + SLAB, 0.6];
  const [y, h] = [(bottom + top) / 2, top - bottom];
  out.solids.push(
    box('outer-north', PLAN_W / 2, y, -out6 / 2, PLAN_W + 2 * out6, h, out6, '#8a8f98'),
    box('outer-south', PLAN_W / 2, y, PLAN_D + out6 / 2, PLAN_W + 2 * out6, h, out6, '#8a8f98'),
    box('outer-west', -out6 / 2, y, PLAN_D / 2, out6, h, PLAN_D, '#8a8f98'),
    box('outer-east', PLAN_W + out6 / 2, y, PLAN_D / 2, out6, h, PLAN_D, '#8a8f98'),
  );
  for (const stairs of STAIRS) {
    out.solids.push(...buildStairs(stairs));
    out.walls.push(...topWallFinishes(stairs));
    out.slopes.push(...stairUndersides(stairs));
  }
  // The shafts rise into the rooftop's lift lobby, so the cars stop at the roof as at any floor.
  for (const spec of TOWER_ELEVATORS) out.solids.push(...elevatorShaft(spec, -SLAB, HOUSE_TOP));
  // Solid piers beside the shafts fill the rest of the elevator bank.
  for (const [id, x0, x1] of [['west', SHAFTS[0], 27.8], ['east', 33.2, SHAFTS[2]]] as const) {
    out.solids.push(box(`elevator-pier-${id}`, (x0 + x1) / 2, (HOUSE_TOP - SLAB) / 2, 1.5, x1 - x0, HOUSE_TOP + SLAB, 3, '#7c838c'));
  }
}

const NO_WINDOWS: readonly RoomKind[] = ['washroom', 'lift', 'stairs', 'locker', 'store', 'jail'];

// Ceilings, lamps and outside windows for one floor. All of it is only drawn.
export function dressFloor(floor: number, rooms: readonly RoomPlan[], out: Parts, trim: string, ceiling = '#9aa09f') {
  const y0 = floorY(floor);
  const add = (id: string, ...args: [number, number, number, number, number, number, string, Box['look']?]) => out.decor.push(box(`f${floor}-${id}`, ...args));
  const cover = box(`f${floor}-ceiling-`, PLAN_W / 2, y0 + ROOM_H - 0.005, PLAN_D / 2, PLAN_W, 0.01, PLAN_D, ceiling, 'glow');
  const cuts = [SHAFTS, ...STAIRS.map(stairHole)];
  out.decor.push(...cuts.reduce<Box[]>((pieces, hole) => pieces.flatMap(piece => cutHole(piece, hole)), [cover]));
  const cells = planCells(rooms);
  const lamp = (id: string, x: number, z: number) => add(`lamp-${id}`, x, y0 + ROOM_H - 0.025, z, 1.3, 0.03, 0.35, '#fff8e2', 'glow');
  for (const { id, kind, rect: [x0, z0, x1, z1] } of rooms) {
    if (kind === 'lift' || kind === 'stairs') continue;
    const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / 4)), Math.max(1, Math.round((z1 - z0) / 3.5))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lamp(`${id}-${i}-${j}`, x0 + (x1 - x0) * (i + 0.5) / nx, z0 + (z1 - z0) * (j + 0.5) / nz);
    // Shapes on the ceiling, by kind of room. All of it hangs well above a jumping player.
    const [w, d, mx, mz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
    const high = y0 + ROOM_H;
    const ducts = kind === 'store' || kind === 'technical' || kind === 'jail';
    // A frame `inset` from the walls, `wide` across and `drop` deep.
    const frame = (part: string, inset: number, wide: number, drop: number, color: string, look?: Box['look']) => {
      for (const s of [-1, 1]) {
        add(`${part}-${id}-x${s}`, mx, high - drop / 2, mz + s * (d / 2 - inset), w - 2 * inset + wide, drop, wide, color, look);
        add(`${part}-${id}-z${s}`, mx + s * (w / 2 - inset), high - drop / 2, mz, wide, drop, d - 2 * inset - wide, color, look);
      }
    };
    if (kind === 'office' || kind === 'meeting' || kind === 'lounge') frame('cornice', WALL / 2 + 0.04, 0.08, 0.1, trim);
    if (kind === 'meeting') frame('cove', 0.62, 0.1, 0.07, '#fff3cf', 'glow');
    if (kind === 'open' || kind === 'garden' || kind === 'lounge') {
      // No light reaches a face that points down, so each has a plate of its own color below.
      const [color, under] = kind === 'lounge' || floor === 1 ? ['#6b4a32', '#4d3524'] : [trim, '#4a5a68'];
      for (let i = 1; i < nx; i++) {
        add(`beam-${id}-${i}`, x0 + w * i / nx, high - 0.1, mz, 0.24, 0.2, d - WALL, color);
        add(`beam-${id}-${i}-under`, x0 + w * i / nx, high - 0.203, mz, 0.24, 0.006, d - WALL, under, 'glow');
      }
    }
    if (ducts) {
      // A metal duct between the rows of lamps, with joints, and two pipes beside it.
      const along = w >= d;
      const [rows, deep, length] = along ? [nz, d, w - WALL] : [nx, w, d - WALL];
      const off = (along ? z0 : x0) + deep * (rows > 1 ? 1 / rows : 0.2);
      const pipe = (part: string, shift: number, wide: number, drop: number, tall: number, color: string, at2 = along ? mx : mz, long = length, look?: Box['look']) =>
        add(`${part}-${id}`, along ? at2 : off + shift, high - drop - tall / 2, along ? off + shift : at2, along ? long : wide, tall, along ? wide : long, color, look);
      pipe('duct', 0, 0.45, 0.06, 0.28, '#a3abb0');
      pipe('duct-under', 0, 0.45, 0.34, 0.006, '#6f777c', undefined, undefined, 'glow');
      const joints = Math.floor(length / 1.6);
      for (let i = 1; i <= joints; i++) pipe(`duct-joint${i}`, 0, 0.5, 0.04, 0.32, '#858e94', (along ? mx : mz) - length / 2 + i * length / (joints + 1), 0.06);
      pipe('pipe-red', 0.4, 0.06, 0.1, 0.06, '#b23a2e');
      pipe('pipe-blue', 0.52, 0.05, 0.1, 0.05, '#3f6f93');
    }
    // An air vent, where there is no duct, and a smoke detector.
    const [vx, vz] = [x0 + 1, z0 + 1];
    if (!ducts) {
      add(`vent-${id}`, vx, y0 + ROOM_H - 0.02, vz, 0.6, 0.02, 0.6, '#7d8484', 'glow');
      for (let i = 0; i < 4; i++) add(`vent-${id}-${i}`, vx, y0 + ROOM_H - 0.034, vz - 0.21 + i * 0.14, 0.52, 0.012, 0.05, '#aeb4b3', 'glow');
    }
    add(`smoke-${id}`, ducts ? x0 + 0.6 : mx + 0.95, high - 0.035, ducts ? z0 + 0.5 : mz, 0.14, 0.05, 0.14, '#f3f3ee', 'glow');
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

// Hangs a floor's camera from the ceiling.
export function mountCamera(floor: number, camera: CameraAnchor, out: Parts) {
  out.decor.push(...cameraMount(camera, floorY(floor) + ROOM_H));
}

// Every staircase's floor signs on one floor (see STAIR_SIGNS). Each goes in the middle of the stretch of solid wall it
// hangs on, which is found on each floor, since doorways and the rooms beside the stairs differ from floor to floor.
// Without `withFloorSign` the FLOOR sign inside the stairwell is left out: the rooftop has none.
export function stairSigns(floor: number, rooms: readonly RoomPlan[], out: Parts, label = String(floor), withFloorSign = true) {
  const cells = planCells(rooms);
  const filled = (x: number, y: number, z: number) => {
    const point = at(x, y, z);
    return out.solids.some(({ center, size }) => (['x', 'y', 'z'] as const).every(axis => Math.abs(point[axis] - center[axis]) < size[axis] / 2));
  };
  const hang = (s: Stairs, kind: keyof typeof STAIR_SIGNS, base: number,
    // Where a point `t` along the wall is, in plan metres, with `off` metres out from its face.
    place: (t: number, off: number) => [number, number], facing: { x: number; z: number }, from: number, to: number, mustFaceCorridor = false) => {
    const style: StairSignStyle = STAIR_SIGNS[kind];
    const y = base + style.up;
    // Solid wall behind and open air in front, at the sign's top and bottom, and the corridor in front where asked.
    const wall = (t: number) => [-0.49, 0, 0.49].every(h => {
      const [bx, bz] = place(t, -0.005);
      const [fx, fz] = place(t, 0.005);
      return filled(bx, y + h * style.height, bz) && !filled(fx, y + h * style.height, fz) && (!mustFaceCorridor || corridorAt(cells, ...place(t, 0.3)));
    });
    // The first stretch of such wall from `from` towards `to`, in steps of 5 cm.
    const step = Math.sign(to - from) * 0.05;
    let start = from;
    while ((to - start) * step > 0 && !wall(start)) start += step;
    let end = start;
    while ((to - end - step) * step >= 0 && wall(end + step)) end += step;
    const [lo, hi] = [Math.min(start, end), Math.max(start, end)];
    if (hi - lo < style.width) throw new Error(`No wall for the floor ${floor} ${kind} sign on the ${s.id} stairs`);
    const [x, z] = place(lo + style.width / 2 + (hi - lo - style.width) * style.along, 0);
    hangSign(out, { id: `f${floor}-stairs-${s.id}-${kind}`, text: style.text(label), x, y, z, facing, width: style.width, height: style.height, color: style.color, ink: style.ink, font: style.font, ...(style.plain ? { plain: true } : {}) }, style.board);
  };
  for (const s of STAIRS) {
    const { v0, v1, end } = inside(s);
    const { width } = stairSize(s);
    // Stair coordinates: u runs in from the doorway, v across from the staircase's left side as you walk in.
    const plan = (u: number, v: number): [number, number] => { const [x, z] = stairRect(s, u, u, v, v); return [x, z]; };
    const inward = { s: { x: 0, z: -1 }, e: { x: -1, z: 0 }, w: { x: 1, z: 0 } }[s.entry as 's' | 'e' | 'w'];
    const outward = { x: -inward.x, z: -inward.z };
    const middle = width / 2;
    // Inside, beside the way out: the stretch nearest the middle of the wall, then centred on it.
    const inner = (t: number, off: number) => plan(WALL / 2 + off, t);
    const solidAt = (t: number) => [-0.49, 0.49].every(h => {
      const y = floorY(floor) + STAIR_SIGNS.floor.up + h * STAIR_SIGNS.floor.height;
      const [bx, bz] = inner(t, -0.005);
      const [fx, fz] = inner(t, 0.005);
      return filled(bx, y, bz) && !filled(fx, y, fz);
    });
    // The solid wall nearest the middle of the wall, and how far it reaches either way.
    const near = Array.from({ length: Math.ceil(width * 20) }, (_, i) => middle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.05)
      .find(t => t > v0 && t < v1 && solidAt(t));
    if (near === undefined) throw new Error(`No wall for the floor ${floor} sign on the ${s.id} stairs`);
    let [lo, hi] = [near, near];
    while (lo - 0.05 > v0 && solidAt(lo - 0.05)) lo -= 0.05;
    while (hi + 0.05 < v1 && solidAt(hi + 0.05)) hi += 0.05;
    if (withFloorSign) hang(s, 'floor', floorY(floor), inner, inward, lo, hi);
    // Outside, in the corridor: the front wall to the left of the doorway, from the stairwell's outer corner inwards.
    hang(s, 'corridor', floorY(floor), (t, off) => plan(-WALL / 2 - off, t), outward, -WALL / 2 + 0.03, middle, true);
    // The half landing on the way up to this floor, on the stairwell's far wall.
    if (floor > 1) hang(s, 'landing', floorY(floor - 1) + STOREY_H / 2, (t, off) => plan(end - off, t), outward, v0, v1);
  }
}

// The floor's number, in the elevator lobby and beside each side staircase.
export function floorSigns(floor: number, name: string, rooms: readonly RoomPlan[], out: Parts, label = String(floor)) {
  stairSigns(floor, rooms, out, label);
  const y = floorY(floor) + 2;
  const sign = (id: string, text: string, x: number, z: number, facing: { x: number; z: number }, width: number, height = 0.6, up = y) =>
    hangSign(out, { id: `f${floor}-floor-${id}`, text, x, y: up, z, facing, width, height, color: '#1b2330' });
  // Over the middle of the two elevators, above their displays: the wall beside them has the floor plan.
  sign('lobby', `${label}  ${name}`, 30.5, LIFT_FACE, { x: 0, z: 1 }, 2, 0.42, floorY(floor) + 2.88);
  for (const [id, x0] of [['west', 8 + WALL / 2], ['east', 52 - WALL / 2]] as const) {
    sign(id, `Floor ${label}`, x0, id === 'west' ? 18.55 : 20.42, { x: id === 'west' ? 1 : -1, z: 0 }, 0.75);
  }
}
