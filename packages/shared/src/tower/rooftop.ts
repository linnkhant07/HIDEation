import type { Box, MapFloor, MapWall, PlanDrawing, Vec3 } from '../contracts.js';
import { cameraMount } from '../depth.js';
import type { CameraAnchor } from '../depth.js';
import { DESK_HEIGHT, DESK_TOP, workstation } from '../desks.js';
import { PLAN_D, PLAN_W, ROOM_H, WALL, at, box, buildWalls, hangSign } from './build.js';
import type { Opening, Parts, Rect, RoomPlan, Side } from './build.js';
import { CORE, HOUSE_TOP, ROOF_LEVEL, ROOF_Y, stairEntry, stairSigns } from './core.js';
import { coverPlan } from './floors.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES, ROOF_NAME } from './names.js';
import { PANEL_THICKNESS, underDrawer } from '../storage.js';

// ---------- The rooftop (R): an open deck above floor 5 ----------
//
// Plan coordinates as on the floors below (x 0 to 60 west to east, z 0 to 40 north to south). The deck is the roof slab,
// at ROOF_Y. A parapet runs all round its edge; the three staircases come up into stair houses and the elevators open
// into a glazed lobby. Everything else stands on the deck: plant, water tanks, a shed, a garden and solar panels round
// an open plaza. Players cannot jump and step up at most 0.25 m, so a 1.1 m parapet holds them, and nothing they could
// stand on is built near the edge.

const R = ROOF_Y;
// Parapet: concrete 1.1 m tall, 0.6 m thick, outside the plan's edge like the outer walls below it. Over the garden on
// the south side it is lower concrete with glass on top, for the view.
export const PARAPET = 1.1;
const THICK = 0.6;
export const GLASS_SPAN: readonly [number, number] = [18, 42];
const GLASS_FOOT = 0.5;
const GLASS_TOP = 1.2;
const CONCRETE = '#8a8f98';
const OVERHANG = 0.04;
// The hazard stripe on the deck: its width, and how far in from the edge it starts.
const HAZARD = 0.16;
const HAZARD_IN = 0.3;

// The roof's houses: the stair houses, where the stairs come up, the lift lobby and the maintenance shed. Their walls are
// built like a floor's (see buildWalls); whatever no house covers is open deck.
const room = (id: keyof typeof NAMES, kind: RoomPlan['kind'], rect: Rect, doors: string, windows = false): RoomPlan =>
  ({ id, name: NAMES[id], kind, rect, doors: doors.split(' '), windows });
export const ROOF_ROOMS: readonly RoomPlan[] = [
  ...CORE.filter(entry => entry.kind === 'stairs'),
  room('roofLobby', 'open', [26, 0, 34, 7], 's w', true),
  room('roofShed', 'store', [3, 29, 12, 37], 'n e'),
];
const LOBBY = ROOF_ROOMS.find(entry => entry.id === 'roofLobby')!;
// What the roof's plan shows: its houses, the elevators at the back of the lobby, and the areas out on the deck.
const area = (name: string, kind: string, rect: Rect) => ({ name, kind, rect, open: true });
export const ROOF_PLAN_ROOMS: PlanDrawing['rooms'] = [
  area('Plant Yard', 'technical', [3, 3, 21, 13]), area('Water Tanks', 'technical', [44, 2, 57, 9]), area('Pump Shelter', 'store', [50, 9.3, 56, 12]),
  area('Vents', 'technical', [12.5, 15, 20.7, 19.4]), area('Open Plaza', 'open', [22, 14.5, 43, 24]), area('Crane', 'store', [14, 37.2, 19, 40]),
  area('Roof Garden', 'garden', [20, 27, 40, 37]), area('Solar Panels', 'office', [43.5, 24.5, 57.5, 36]),
  ...ROOF_ROOMS.map(entry => entry === LOBBY ? { ...entry, rect: [26, 3, 34, 7] as Rect } : entry), ...CORE.filter(entry => entry.kind === 'lift'),
];
// The part of the lobby beside the elevator shafts that is floor, not shaft or pier.
const LOBBY_FLOORS: readonly Rect[] = [[26, 3, 34, 7], [26, 0, 27.15, 3]];

const WALL_LOOK: Partial<Record<RoomPlan['kind'], string>> = { stairs: 'stairwell', open: 'metal-panels', store: 'block-grey' };
const finish = (entry?: RoomPlan) => entry ? WALL_LOOK[entry.kind] : 'block-grey';

// Each side of the deck: where its edge runs, which way is in, and the houses built against it.
type Edge = { side: Side; inward: { x: number; z: number }; length: number; houses: readonly RoomPlan[] };
const EDGES: readonly Edge[] = (['n', 's', 'w', 'e'] as const).map(side => {
  const touches = ({ rect: [x0, z0, x1, z1] }: RoomPlan) => ({ n: z0 === 0, s: z1 === PLAN_D, w: x0 === 0, e: x1 === PLAN_W })[side];
  const inward = { n: { x: 0, z: 1 }, s: { x: 0, z: -1 }, w: { x: 1, z: 0 }, e: { x: -1, z: 0 } }[side];
  return { side, inward, length: side === 'n' || side === 's' ? PLAN_W : PLAN_D, houses: ROOF_ROOMS.filter(touches) };
});
const along = (side: Side) => side === 'n' || side === 's';
const spanOf = (side: Side, { rect: [x0, z0, x1, z1] }: RoomPlan): [number, number] => along(side) ? [x0, x1] : [z0, z1];
// A box against the outside of an edge, from `from` to `to` along it and `bottom` to `top` above the deck.
function edgeBox(id: string, side: Side, from: number, to: number, bottom: number, top: number, color: string, thick = THICK, off = THICK / 2, look?: Box['look']) {
  const line = { n: -off, s: PLAN_D + off, w: -off, e: PLAN_W + off }[side];
  const [mid, length, y, h] = [(from + to) / 2, to - from, R + (bottom + top) / 2, top - bottom];
  return along(side) ? box(id, mid, y, line, length, h, thick, color, look) : box(id, line, y, mid, thick, h, length, color, look);
}
// The stretches of an edge with no house against it, which get the parapet. The north and south ones run on past the
// corners, over the ends of the west and east ones.
function openStretches({ side, length, houses }: Edge): [number, number][] {
  const ends: [number, number] = along(side) ? [-THICK, length + THICK] : [0, length];
  const taken = houses.map(house => spanOf(side, house)).sort((a, b) => a[0] - b[0]);
  const open: [number, number][] = [];
  let start = ends[0];
  for (const [a, b] of taken) { if (a > start) open.push([start, a]); start = Math.max(start, b); }
  if (start < ends[1]) open.push([start, ends[1]]);
  return open;
}

function buildEdges(out: Parts) {
  for (const edge of EDGES) {
    const { side } = edge;
    // Behind each house, its outer wall carries on up to its roof, with the house's own finish inside.
    for (const house of edge.houses) {
      const [from, to] = spanOf(side, house);
      out.solids.push(edgeBox(`r-edge-${side}-${house.id}`, side, from, to, 0, ROOM_H + 0.2, CONCRETE));
      const material = finish(house);
      if (!material) continue;
      const line = { n: 0, s: PLAN_D, w: 0, e: PLAN_W }[side] + (edge.inward.x + edge.inward.z) * 0.004;
      const mid = (from + to) / 2;
      out.walls.push({
        id: `r-edge-${side}-${house.id}-finish`, material, facing: edge.inward, width: to - from, height: ROOM_H, up: 0,
        center: along(side) ? at(mid, R + ROOM_H / 2, line) : at(line, R + ROOM_H / 2, mid),
      } satisfies MapWall);
    }
    // The parapet, with a metal coping, and over the garden concrete with a glass balustrade and a steel handrail.
    for (const [from, to] of openStretches(edge)) {
      const pieces: [number, number, boolean][] = [];
      const [g0, g1] = side === 's' ? GLASS_SPAN : [Infinity, Infinity];
      if (from < g0) pieces.push([from, Math.min(to, g0), false]);
      if (to > g0 && from < g1) pieces.push([Math.max(from, g0), Math.min(to, g1), true]);
      if (to > g1) pieces.push([Math.max(from, g1), to, false]);
      for (const [a, b, glass] of pieces) {
        const id = `r-parapet-${side}-${a}`;
        if (!glass) {
          out.solids.push(edgeBox(id, side, a, b, 0, PARAPET, CONCRETE));
          // The coping overhangs the parapet by OVERHANG on both faces. At a corner the north or south coping runs on over
          // the overhang to the outer corner, and the west or east one stops where it meets it, so the edge is one line.
          const [c0, c1] = along(side) ? [a <= -THICK ? a - OVERHANG : a, b >= edge.length + THICK ? b + OVERHANG : b]
            : [a <= 0 ? a + OVERHANG : a, b >= edge.length ? b - OVERHANG : b];
          out.decor.push(edgeBox(`${id}-coping`, side, c0, c1, PARAPET, PARAPET + 0.05, '#a9b0b6', THICK + 2 * OVERHANG));
          continue;
        }
        out.solids.push(edgeBox(id, side, a, b, 0, GLASS_FOOT, CONCRETE));
        out.solids.push(edgeBox(`${id}-glass`, side, a, b, GLASS_FOOT, GLASS_TOP, '#a9cfd8', 0.04, THICK / 2, 'glass'));
        out.decor.push(edgeBox(`${id}-rail`, side, a, b, GLASS_TOP, GLASS_TOP + 0.06, '#c3c9ce', 0.08));
        for (let t = a + 1.5; t < b - 0.5; t += 3) out.decor.push(edgeBox(`${id}-post-${t}`, side, t - 0.03, t + 0.03, GLASS_FOOT, GLASS_TOP, '#c3c9ce', 0.06));
      }
      // Yellow and black hazard marks on the deck along the parapet. At each corner they meet in an L: the north and south
      // ones run into the corner, and the west and east ones start where those end, so none overlap.
      const [lo, hi] = along(side) ? [HAZARD_IN, edge.length - HAZARD_IN] : [HAZARD_IN + HAZARD, edge.length - HAZARD_IN - HAZARD];
      const [start, stop] = [Math.max(lo, from), Math.min(hi, to)];
      for (let t = start; t < stop - 0.05; t += 0.6) {
        const id = `r-hazard-${side}-${t.toFixed(2)}`;
        const color = Math.round((t - start) / 0.6) % 2 ? '#24272b' : '#f2c230';
        out.decor.push(edgeBox(id, side, t, Math.min(t + 0.6, stop), 0, 0.022, color, HAZARD, -(HAZARD_IN + HAZARD / 2)));
      }
    }
  }
}

// A roof on each house, over its walls, stopping at the deck's edge and where it meets the next house.
function buildHouseRoofs(out: Parts) {
  for (const house of ROOF_ROOMS) {
    const [x0, z0, x1, z1] = house.rect;
    const meets = (x: number) => ROOF_ROOMS.some(other => other !== house && (other.rect[0] === x || other.rect[2] === x) && other.rect[1] < z1 && z0 < other.rect[3]);
    const grow = (edge: number, out2: number, limit: number) => edge === limit || meets(edge) ? edge : edge + out2;
    const [a, b] = [grow(x0, -WALL / 2, 0), grow(x1, WALL / 2, PLAN_W)];
    const [c, d] = [z0 === 0 ? 0 : z0 - WALL / 2, z1 === PLAN_D ? PLAN_D : z1 + WALL / 2];
    out.solids.push(box(`r-house-${house.id}-top`, (a + b) / 2, HOUSE_TOP + 0.1, (c + d) / 2, b - a, 0.2, d - c, '#6e747a'));
    out.decor.push(box(`r-house-${house.id}-cap`, (a + b) / 2, HOUSE_TOP + 0.225, (c + d) / 2, b - a - 0.4, 0.05, d - c - 0.4, '#5b6066'));
    // No light reaches a face that points down, so a stair house gets a pale ceiling, like the floors below, and a lamp over
    // the landing inside its door, clear of the wall between the flights.
    if (house.kind !== 'stairs') continue;
    out.decor.push(box(`r-house-${house.id}-ceiling`, (x0 + x1) / 2, HOUSE_TOP - 0.005, (z0 + z1) / 2, x1 - x0 - WALL, 0.01, z1 - z0 - WALL, '#9aa09f', 'glow'));
    const [e0, f0, e1, f1] = stairEntry(house.id);
    const across = e1 - e0 > f1 - f0;
    out.decor.push(box(`r-house-${house.id}-lamp`, (e0 + e1) / 2, HOUSE_TOP - 0.025, (f0 + f1) / 2, across ? 1.3 : 0.35, 0.03, across ? 0.35 : 1.3, '#fff8e2', 'glow'));
  }
}

// Rooftop cameras. They hang from the canopy, or from an arm off a stair house's wall.
const camera = (id: string, label: string, from: [number, number, number], to: [number, number]): CameraAnchor =>
  ({ id: `tower-cam-R-${id}`, label: `Rooftop ${label}`, position: at(from[0], R + from[2], from[1]), lookAt: at(to[0], R + 0.5, to[1]), fov: 75 });
export const ROOF_CAMERAS: readonly CameraAnchor[] = [
  camera('canopy', 'Plaza', [30, 11.4, 2.6], [30, 24]),
  camera('garden', 'Garden', [52.2, 21.6, 3], [40, 31]),
  camera('west', 'West Stairs', [7.6, 23.6, 3], [19, 28]),
];
function mountCameras(out: Parts) {
  const [plaza, ...onWalls] = ROOF_CAMERAS;
  out.decor.push(...cameraMount(plaza, R + 2.9));
  // Each wall camera's arm reaches south from the stair house's south wall to the camera's plate.
  const faces: Record<string, number> = { 'tower-cam-R-garden': 21 + WALL / 2, 'tower-cam-R-west': 23 + WALL / 2 };
  for (const cam of onWalls) {
    const top = cam.position.y + 0.3;
    const parts = cameraMount(cam, top);
    const plate = parts[1].center;
    const face = faces[cam.id] - PLAN_D / 2;
    out.decor.push(...parts, { id: `${cam.id}-arm`, center: { x: plate.x, y: top - 0.03, z: (face + plate.z + 0.07) / 2 }, size: { x: 0.06, y: 0.06, z: plate.z + 0.07 - face }, color: '#c9c7c0' });
  }
}

// Exit pass spots on the roof: in the pump shelter and in the shed.
export const ROOF_PASS_SPOTS: readonly Vec3[] = [at(55.2, R + 1, 10.8), at(5.6, R + 1, 33.6)];

export function buildRooftop(out: Parts): Opening[] {
  const openings = buildWalls(ROOF_LEVEL, ROOF_ROOMS, { wall: '#b7b2a6', trim: '#4d5358', door: '#5d6b74' }, finish, out);
  // The signs look for solid wall to hang on, so the walls at the deck's edge go up first.
  buildEdges(out);
  // The R signs outside each stair house and on the half landing below, but no FLOOR R inside.
  stairSigns(ROOF_LEVEL, ROOF_ROOMS, out, 'R', false);
  buildHouseRoofs(out);
  mountCameras(out);

  const f = furnish(ROOF_LEVEL, out, { detail: true });
  // Boxes standing on the deck, `bottom` to `top` above it.
  const solid = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: Box['look']) =>
    out.solids.push(box(`r-${id}`, x, R + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  const drawn = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: Box['look']) =>
    out.decor.push(box(`r-${id}`, x, R + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  // Small details, which cast no shadow, and furniture with drawers and doors.
  const fine: (...args: Parameters<typeof drawn>) => void = (id, x, z, w, d, bottom, top, color, look) => { drawn(id, x, z, w, d, bottom, top, color, look); out.decor[out.decor.length - 1] = { ...out.decor[out.decor.length - 1], shade: false }; };
  const sign = (id: string, text: string, x: number, y: number, z: number, facing: { x: number; z: number }, width: number, height: number, color: string, ink?: string) =>
    hangSign(out, { id: `r-sign-${id}`, text, x, y: R + y, z, facing, width, height, color, ...(ink ? { ink } : {}) });
  const [TIMBER, STEEL, PLANT, DARK] = ['#8b5e34', '#8f98a1', '#8f98a1', '#3a3f44'];

  // ----- Signs at the ways in -----
  // Over the lobby's way out, facing anyone stepping off an elevator.
  sign('lobby', ROOF_NAME.toUpperCase(), 30, 2.95, LOBBY.rect[3] - WALL / 2, { x: 0, z: -1 }, 2.4, 0.46, '#1b2330');
  // A wall light over every door of the stair houses and the shed.
  for (const [id, x, z, w, d] of [['main', 37, 10 + WALL / 2 + 0.05, 0.5, 0.1], ['west', 8 + WALL / 2 + 0.05, 20.5, 0.1, 0.5], ['east', 52 - WALL / 2 - 0.05, 18.5, 0.1, 0.5],
    ['shed-n', 7.5, 29 - WALL / 2 - 0.05, 0.5, 0.1], ['shed-e', 12 + WALL / 2 + 0.05, 33, 0.1, 0.5]] as const) drawn(`door-light-${id}`, x, z, w, d, 2.95, 3.07, '#fff3cf', 'glow');

  // ----- The lift lobby: lamps, and the canopy in front of it -----
  for (const x of [28, 32]) drawn(`lobby-lamp-${x}`, x, 5, 1.3, 0.35, ROOM_H - 0.03, ROOM_H, '#fff8e2', 'glow');
  for (const [x, z] of [[22.2, 7.4], [22.2, 11.8], [33.6, 7.4], [33.6, 11.8]]) solid(`canopy-post-${x}-${z}`, x, z, 0.2, 0.2, 0, 2.9, STEEL);
  solid('canopy', 28, 9.6, 12.2, 5, 2.9, 3.05, '#b9c3cb');
  for (const z of [8.4, 10.8]) drawn(`canopy-light-${z}`, 28, z, 10, 0.12, 2.87, 2.9, '#fff3cf', 'glow');
  // A bench at each end, side-on, clear of the walk out of the lobby and of the way past it.
  for (const [x, side] of [[23.2, -1], [33.1, 1]] as const) {
    solid(`canopy-bench-${x}`, x, 9.6, 0.45, 2, 0, 0.45, TIMBER);
    solid(`canopy-bench-${x}-back`, x + side * 0.2, 9.6, 0.06, 2, 0.45, 0.9, TIMBER);
  }

  // In the lobby: a doormat, a notice board, a clock and an extinguisher on its solid east wall.
  f.rug(30, 6.1, 2.4, 1, '#3a4046');
  f.border(30, 6.1, 2.4, 1, '#5d666e');
  f.board(33.85, 5.2, 'e', 1.8, '#c9a77c');
  f.notes(33.85, 5.2, 'e');
  f.clock(33.85, 3.7, 'e');
  f.extinguisher(33.85, 6.4, 'e');
  // Benches: gaps between their boards, and iron feet. Posts: a foot plate and a collar.
  for (const x of [23.2, 33.1]) {
    for (const dx of [-0.075, 0.075]) fine(`canopy-bench-${x}-gap${dx}`, x + dx, 9.6, 0.015, 1.98, 0.45, 0.453, '#5a3a22');
    for (const dz of [-0.8, 0.8]) fine(`canopy-bench-${x}-foot${dz}`, x, 9.6 + dz, 0.47, 0.08, 0, 0.44, DARK);
  }
  for (const [x, z] of [[22.2, 7.4], [22.2, 11.8], [33.6, 7.4], [33.6, 11.8]]) {
    fine(`canopy-foot-${x}-${z}`, x, z, 0.34, 0.34, 0, 0.04, DARK);
    fine(`canopy-collar-${x}-${z}`, x, z, 0.24, 0.24, 2.7, 2.78, DARK);
  }
  for (const z of [7.6, 11.6]) fine(`canopy-beam-${z}`, 28, z, 11.8, 0.12, 2.8, 2.9, '#9aa6af');

  // ----- The open plaza: skylights, painted lines and lamp posts -----
  for (const x of [24, 30.5, 37]) {
    solid(`skylight-${x}-curb`, x, 18.4, 4, 1.6, 0, 0.45, '#9aa0a6');
    solid(`skylight-${x}`, x, 18.4, 3.8, 1.4, 0.45, 0.7, '#7fa9c4');
    for (let i = 1; i < 4; i++) drawn(`skylight-${x}-bar-${i}`, x - 1.9 + i * 0.95, 18.4, 0.05, 1.42, 0.7, 0.72, '#5d666e');
    fine(`skylight-${x}-flash`, x, 18.4, 4.02, 1.62, 0.36, 0.42, '#7e868e');
    for (const dx of [-1.4, 0, 1.4]) for (const s of [-1, 1]) fine(`skylight-${x}-clip${dx}${s}`, x + dx, 18.4 + s * 0.71, 0.12, 0.04, 0.45, 0.6, DARK);
    fine(`skylight-${x}-shine`, x - 0.95, 18.2, 0.5, 0.05, 0.7, 0.704, '#cfe6ee', 'glow');
  }
  for (let x = 18; x < 46; x += 1.7) drawn(`plaza-line-x-${x.toFixed(1)}`, x + 0.5, 20.2, 1, 0.1, 0, 0.022, '#f2c230');
  for (let z = 12.5; z < 26; z += 1.7) if (z + 1 < 17.6 || z > 19.2) drawn(`plaza-line-z-${z.toFixed(1)}`, 30.5, z + 0.5, 0.1, 1, 0, 0.022, '#f2c230');
  for (const [x, z] of [[19, 15], [45, 15], [19, 24], [45, 24], [12, 26], [48, 22.5]]) {
    solid(`lamp-post-${x}-${z}`, x, z, 0.14, 0.14, 0, 3.6, DARK);
    drawn(`lamp-post-${x}-${z}-base`, x, z, 0.3, 0.3, 0, 0.25, DARK);
    drawn(`lamp-post-${x}-${z}-head`, x, z, 0.4, 0.4, 3.6, 3.78, '#fff1b8', 'glow');
    drawn(`lamp-post-${x}-${z}-hood`, x, z, 0.5, 0.5, 3.78, 3.84, DARK);
    fine(`lamp-post-${x}-${z}-hatch`, x, z + 0.073, 0.09, 0.008, 0.45, 0.75, '#5d666e');
    fine(`lamp-post-${x}-${z}-ring`, x, z, 0.19, 0.19, 2.6, 2.66, '#5d666e');
    for (const [dx, dz] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) fine(`lamp-post-${x}-${z}-bolt${dx}${dz}`, x + dx, z + dz, 0.04, 0.04, 0.25, 0.28, '#8f98a1');
  }

  // ----- Plant yard (north-west): four AC condensers inside louvred screens, with ways in north, east and south -----
  for (const [x0, z0, x1, z1] of [[3, 2.8, 14, 3.2], [16.5, 2.8, 21, 3.2], [3, 12.8, 7, 13.2], [9.5, 12.8, 21, 13.2], [20.8, 3.2, 21.2, 6], [20.8, 8.5, 21.2, 12.8], [2.8, 2.8, 3.2, 13.2]]) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    solid(`screen-${x0}-${z0}`, x, z, w, d, 0, 2.2, '#7a828b');
    // Louvres on both faces.
    for (let h = 0.3; h < 2.2; h += 0.35) drawn(`screen-${x0}-${z0}-louvre-${h.toFixed(2)}`, x, z, w + (w > d ? -0.02 : 0.03), d + (w > d ? 0.03 : -0.02), h, h + 0.06, '#5d646c');
  }
  for (const [x0, z0] of [[5, 5], [12, 5], [5, 9.3], [12, 9.3]]) {
    const [x, z] = [x0 + 2, z0 + 1.25];
    solid(`ac-${x0}-${z0}`, x, z, 4, 2.5, 0, 2, PLANT);
    for (const dx of [-1, 1]) {
      drawn(`ac-${x0}-${z0}-fan-${dx}`, x + dx, z, 1.5, 1.5, 2, 2.03, '#2c3135');
      drawn(`ac-${x0}-${z0}-hub-${dx}`, x + dx, z, 0.3, 0.3, 2.03, 2.06, '#6d767b');
    }
    drawn(`ac-${x0}-${z0}-grille`, x, z, 4.02, 2.52, 0.2, 1.6, '#737c84');
    // Fan blades and guards, grille slats, a service panel with a switch, corner posts, feet, and pipes down to the deck.
    for (const dx of [-1, 1]) {
      for (const [w, d] of [[1.3, 0.14], [0.14, 1.3]]) fine(`ac-${x0}-${z0}-blade${dx}-${w}`, x + dx, z, w, d, 2.03, 2.045, '#59626a');
      for (const r of [0.5, 1]) for (const s of [-1, 1]) {
        fine(`ac-${x0}-${z0}-guard-x${dx}-${r}-${s}`, x + dx, z + s * r * 0.72, 1.5 * r, 0.025, 2.03, 2.07, '#a9b1b8');
        fine(`ac-${x0}-${z0}-guard-z${dx}-${r}-${s}`, x + dx + s * r * 0.72, z, 0.025, 1.5 * r, 2.03, 2.07, '#a9b1b8');
      }
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) fine(`ac-${x0}-${z0}-slat${s}-${i}`, x - 0.35, z + s * 1.266, 2.9, 0.012, 0.3 + i * 0.14, 0.34 + i * 0.14, '#4a5157');
      fine(`ac-${x0}-${z0}-panel${s}`, x + 1.55, z + s * 1.27, 0.6, 0.02, 0.35, 1.45, '#a9b1b8');
      fine(`ac-${x0}-${z0}-latch${s}`, x + 1.35, z + s * 1.285, 0.04, 0.03, 0.85, 1, DARK);
      fine(`ac-${x0}-${z0}-warning${s}`, x + 1.6, z + s * 1.283, 0.2, 0.01, 1.2, 1.36, '#f2c230');
      fine(`ac-${x0}-${z0}-foot${s}`, x, z + s * 1.18, 4.06, 0.2, 0, 0.12, DARK);
      for (const c of [-1, 1]) fine(`ac-${x0}-${z0}-corner${s}${c}`, x + c * 1.97, z + s * 1.22, 0.1, 0.1, 0, 2.01, '#7a838b');
    }
    for (const [i, c] of ['#b5733c', '#e4e2dc'].entries()) {
      fine(`ac-${x0}-${z0}-pipe${i}`, x - 2.05, z - 0.2 + i * 0.18, 0.08, 0.08, 0.04, 0.9, c);
      fine(`ac-${x0}-${z0}-run${i}`, x - 2.05, z + 0.5 + i * 0.02, 0.07 + i * 0.05, 1.4, 0, 0.05 + i * 0.012, c);
    }
  }
  // A duct from the last condenser out over the east way in, above everyone's head.
  drawn('duct-riser', 15.7, 9.8, 0.5, 0.5, 2, 2.25, '#a3abb0');
  drawn('duct', 18.15, 9.8, 5.3, 0.5, 2.25, 2.6, '#a3abb0');
  drawn('duct-bracket', 20.7, 9.8, 0.2, 0.6, 2.2, 2.6, '#6f777c');
  sign('plant-keep-out', 'AUTHORISED PERSONNEL ONLY', 15, 1.6, 13.2, { x: 0, z: 1 }, 1.4, 0.36, '#b23a2e');

  // ----- Vents and an exhaust stack, between the plant yard and the west stair house -----
  for (const [x, z] of [[13.5, 16], [16, 16], [13.5, 18.6]]) {
    solid(`vent-${x}-${z}`, x, z, 0.6, 0.6, 0, 0.9, '#a9b1b8');
    solid(`vent-${x}-${z}-cap`, x, z, 1.2, 1.2, 0.9, 1.2, '#7e868e');
    fine(`vent-${x}-${z}-flash`, x, z, 0.8, 0.8, 0, 0.07, '#7e868e');
    for (let i = 0; i < 4; i++) fine(`vent-${x}-${z}-slat${i}`, x, z, 0.62, 0.62, 0.35 + i * 0.12, 0.4 + i * 0.12, '#5d646c');
    fine(`vent-${x}-${z}-edge`, x, z, 1.22, 1.22, 0.93, 0.98, '#5d646c');
    fine(`vent-${x}-${z}-top`, x, z, 0.8, 0.8, 1.2, 1.26, '#a9b1b8');
  }
  solid('stack-base', 19.5, 16.4, 2, 2.4, 0, 1.2, '#7e868e');
  solid('stack', 19.5, 16.4, 0.8, 0.8, 1.2, 2.5, '#5d646c');
  drawn('stack-rim', 19.5, 16.4, 0.95, 0.95, 2.5, 2.6, '#3a3f44');
  for (const y of [1.35, 1.85]) fine(`stack-band-${y}`, 19.5, 16.4, 0.84, 0.84, y, y + 0.06, '#8f98a1');
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) fine(`stack-grille${s}-${i}`, 19.5 + s * 1.006, 16.4, 0.012, 1.8, 0.25 + i * 0.16, 0.32 + i * 0.16, '#4a5157');
    fine(`stack-hatch${s}`, 19.5, 16.4 + s * 1.21, 0.9, 0.02, 0.25, 1, '#a9b1b8');
    fine(`stack-hatch-latch${s}`, 19.9, 16.4 + s * 1.225, 0.05, 0.03, 0.55, 0.75, DARK);
  }
  fine('stack-hot', 19.5, 17.625, 0.3, 0.01, 0.72, 0.88, '#f2c230');

  // ----- Water tanks on plinths, a pipe bridge between them and a pump shelter (north-east) -----
  for (const x of [47.5, 53.5]) {
    solid(`tank-${x}-plinth`, x, 6.3, 3.6, 3.6, 0, 0.4, '#a7a59e');
    solid(`tank-${x}`, x, 6.3, 3.4, 2.4, 0.4, 4, '#d7dde2');
    solid(`tank-${x}-cross`, x, 6.3, 2.4, 3.4, 0.4, 4, '#d7dde2');
    drawn(`tank-${x}-lid`, x, 6.3, 2.6, 2.6, 4, 4.12, '#9aa3ab');
    for (const h of [1.3, 2.6]) {
      drawn(`tank-${x}-band-${h}`, x, 6.3, 3.42, 2.42, h, h + 0.08, '#9aa3ab');
      drawn(`tank-${x}-band-${h}-cross`, x, 6.3, 2.42, 3.42, h, h + 0.08, '#9aa3ab');
    }
  }
  // Tanks: a ladder and a level glass up the south face, a valve and drain at the foot, a hatch and rail on the lid.
  for (const x of [47.5, 53.5]) {
    const face = 8;
    for (const s of [-1, 1]) fine(`tank-${x}-ladder${s}`, x + 0.8 + s * 0.2, face + 0.03, 0.04, 0.06, 0.4, 4.1, '#6f777c');
    for (let i = 0; i < 11; i++) fine(`tank-${x}-rung${i}`, x + 0.8, face + 0.03, 0.36, 0.03, 0.6 + i * 0.32, 0.63 + i * 0.32, '#6f777c');
    fine(`tank-${x}-level`, x - 0.85, face + 0.02, 0.1, 0.04, 0.7, 3.6, '#5f7f99');
    fine(`tank-${x}-water`, x - 0.85, face + 0.03, 0.06, 0.05, 0.72, x === 47.5 ? 2.9 : 2.2, '#5aa8e0', 'glow');
    fine(`tank-${x}-drain`, x + 0.2, face + 0.12, 0.16, 0.24, 0.5, 0.66, '#5f7f99');
    fine(`tank-${x}-valve`, x + 0.2, face + 0.15, 0.3, 0.06, 0.72, 0.8, '#b23a2e');
    fine(`tank-${x}-valve-stem`, x + 0.2, face + 0.15, 0.05, 0.05, 0.66, 0.74, '#8f98a1');
    fine(`tank-${x}-hatch`, x, 6.3, 0.8, 0.8, 4.12, 4.22, '#6f777c');
    for (const [dx, dz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) fine(`tank-${x}-bolt${dx}${dz}`, x + dx * 0.96, 6.3 + dz * 0.96, 0.2, 0.2, 0.4, 0.46, '#8f98a1');
  }
  for (const x of [49.35, 51.65]) fine(`pipe-flange-${x}`, x, 6.3, 0.08, 0.42, 2.34, 2.76, '#8f98a1');
  fine('pipe-valve', 50.5, 6.3, 0.3, 0.38, 2.36, 2.74, '#b23a2e');
  drawn('pipe-bridge', 50.5, 6.3, 2.6, 0.3, 2.4, 2.7, '#5f7f99');
  sign('no-smoking', 'NO SMOKING', 47.5, 1.5, 8, { x: 0, z: 1 }, 0.9, 0.3, '#b23a2e');
  solid('pump-shelter-n', 53, 9.45, 6, 0.3, 0, 2.3, '#9c9384');
  solid('pump-shelter-w', 50.15, 10.8, 0.3, 2.4, 0, 2.3, '#9c9384');
  solid('pump-shelter-e', 55.85, 10.8, 0.3, 2.4, 0, 2.3, '#9c9384');
  solid('pump-shelter-roof', 53, 10.65, 6.2, 2.9, 2.3, 2.45, '#6e747a');
  solid('pump', 52.2, 10.3, 1.2, 0.8, 0, 0.9, '#3f6f93');
  drawn('pump-motor', 52.2, 10.3, 0.6, 0.5, 0.9, 1.25, '#2c3135');
  drawn('pump-pipe', 52.2, 9.8, 0.15, 0.4, 0.9, 1.9, '#5f7f99');
  for (let i = 0; i < 5; i++) fine(`pump-fin-${i}`, 52 + i * 0.1, 10.3, 0.03, 0.54, 0.92, 1.28, '#59626a');
  fine('pump-flange', 52.82, 10.3, 0.04, 0.5, 0.2, 0.7, '#c79a2b');
  fine('pump-outlet', 52.95, 10.3, 0.24, 0.2, 0.35, 0.55, '#5f7f99');
  fine('pump-outlet-down', 53.17, 10.3, 0.2, 0.2, 0, 0.55, '#5f7f99');
  fine('pump-foot', 52.2, 10.3, 1.3, 0.9, 0, 0.08, DARK);
  fine('pump-gauge', 52.45, 10.71, 0.18, 0.03, 0.55, 0.73, '#f7f6f0');
  fine('pump-needle', 52.45, 10.73, 0.02, 0.01, 0.63, 0.71, '#b23a2e');
  fine('pump-hazard', 52, 10.706, 0.4, 0.012, 0.25, 0.4, '#f2c230');
  fine('pump-lamp', 53, 10.6, 1.2, 0.2, 2.27, 2.3, '#fff3cf', 'glow');
  f.cupboard(54.1, 9.85, 0.9, 0.5, 1.3, '#c9a227', { room: 'Pump Shelter', front: 's', rows: 1, title: 'Equipment Locker' });
  sign('pump-keep-out', 'AUTHORISED PERSONNEL ONLY', 50, 1.5, 10.8, { x: -1, z: 0 }, 1.4, 0.36, '#b23a2e');

  // ----- Comms cabinets west of the east stair house, and an aerial mast on its roof -----
  // Three metres out from the stair house's door, so nobody coming out runs into them.
  // Four doors along the west side, over a solid back.
  solid('comms', 48.25, 18.5, 1.5, 3, 0, 2, '#5f6b77');
  f.commsCabinet(47.25, 18.5, 0.5, 3, 2, '#5f6b77', { room: 'Comms', front: 'w' });
  fine('comms-roof', 48, 18.5, 2.08, 3.08, 2, 2.05, '#4a545e');
  fine('comms-foot', 48.25, 18.5, 1.54, 3.02, 0, 0.09, '#3a434c');
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) fine(`comms-slat${s}-${i}`, 48.3, 18.5 + s * 1.506, 1, 0.012, 1.1 + i * 0.12, 1.15 + i * 0.12, '#3a434c');
    fine(`comms-plate${s}`, 48.3, 18.5 + s * 1.506, 0.4, 0.012, 0.7, 0.9, '#f2c230');
  }
  fine('comms-aerial', 48.6, 17.4, 0.05, 0.05, 2.05, 3, '#c3c9ce');
  fine('comms-aerial-foot', 48.6, 17.4, 0.2, 0.2, 2.05, 2.1, DARK);
  fine('comms-dome', 48.5, 19.3, 0.5, 0.5, 2.05, 2.3, '#e4e2dc');
  fine('comms-dome-top', 48.5, 19.3, 0.34, 0.34, 2.3, 2.4, '#e4e2dc');
  for (const [i, z] of [17.6, 18.2, 18.9].entries()) fine(`comms-conduit-${i}`, 49.03, z, 0.06, 0.06, 0, 1.7 - i * 0.3, '#8f98a1');
  drawn('mast', 59, 17, 0.14, 0.14, ROOM_H + 0.25, ROOM_H + 4, '#c3c9ce');
  drawn('mast-dish', 58.88, 17, 0.1, 0.7, ROOM_H + 2.6, ROOM_H + 3.3, '#e4e2dc');
  drawn('mast-foot', 59, 17, 0.5, 0.5, ROOM_H + 0.2, ROOM_H + 0.25, '#5b6066');

  // ----- The maintenance shed (south-west): two tall lockers, a workbench to hide under and tool shelves -----
  f.locker(4.1, 37 - WALL / 2, -1);
  f.locker(5.1, 37 - WALL / 2, -1);
  bench('Workbench', 9.4, 36.1, -1, 1.8, 0.9, '#7a6a55', '#2f343b');
  // Its drawer slides out over the open side, as on the office desks.
  out.storage.push(underDrawer({
    id: 'r-workbench-drawer', label: 'Workbench · Drawer', desk: 'r-workbench', x: 9.4 - 0.9 + 0.3 - PLAN_W / 2, z: 36.1 - PLAN_D / 2 - (0.45 - PANEL_THICKNESS),
    top: R + DESK_HEIGHT - DESK_TOP, facing: -1, color: '#7a6a55', handle: '#5d666e',
  }));
  f.shelves(3.45, 31.2, 2.8, 'z', 2);
  f.toolChest('Tool Cabinet', 3.4, 33.35, 0.5, 0.8, 1.1, '#b23a2e', { room: 'Shed', front: 'e' });
  // On the bench: a vice, a saw, tins and a lamp. Over it, a board of tools.
  fine('bench-vice', 8.8, 36.2, 0.24, 0.2, 0.8, 0.92, '#3f6f93');
  fine('bench-vice-jaw', 8.8, 36.08, 0.18, 0.05, 0.83, 0.98, '#8f98a1');
  fine('bench-saw', 9.45, 36, 0.5, 0.1, 0.8, 0.806, '#c3c9ce');
  fine('bench-saw-handle', 9.75, 36, 0.13, 0.13, 0.8, 0.83, '#a9784a');
  for (const [i, c] of ['#2f6f9f', '#c79a2b', '#3d8a57'].entries()) { fine(`bench-tin-${i}`, 9.9 + i * 0.14, 36.35, 0.11, 0.11, 0.8, 0.93, c); fine(`bench-tin-lid-${i}`, 9.9 + i * 0.14, 36.35, 0.12, 0.12, 0.93, 0.945, '#8f98a1'); }
  fine('pegboard', 9.4, 36.835, 1.8, 0.03, 1.2, 2.1, '#a98a5e');
  for (const [i, [w, h, c]] of ([[0.05, 0.4, '#5d666e'], [0.18, 0.3, '#c3c9ce'], [0.04, 0.46, '#b23a2e'], [0.1, 0.36, '#c79a2b'], [0.24, 0.2, '#5d666e'], [0.05, 0.42, '#2f6f9f']] as const).entries()) fine(`peg-tool-${i}`, 8.7 + i * 0.28, 36.81, w, 0.03, 1.98 - h, 1.98, c);
  f.extinguisher(11.85, 31.2, 'e');
  f.clock(11.85, 35, 'e');
  drawn('shed-lamp', 7.5, 33, 1.3, 0.35, ROOM_H - 0.03, ROOM_H, '#fff8e2', 'glow');

  // ----- Window-cleaning crane, parked against the south parapet -----
  solid('crane', 16.5, 38.6, 5, 2.8, 0, 1.6, '#c9a227');
  solid('crane-cab', 15.2, 38.6, 2.2, 2.4, 1.6, 2.6, '#a8871f');
  drawn('crane-window', 15.2, 37.39, 1.6, 0.02, 1.9, 2.4, '#b9d6e8', 'glow');
  // Above everyone's head, hat and all.
  drawn('crane-boom', 18.15, 38.6, 3.9, 0.3, 2.4, 2.7, '#3a3f44');
  for (const x of [14.6, 18.4]) drawn(`crane-wheel-${x}`, x, 37.18, 0.6, 0.04, 0.05, 0.6, '#24272b');
  drawn('crane-stripes', 16.5, 37.19, 5, 0.02, 0.2, 0.4, '#24272b');

  // Tracks, hazard corners, a control box, a cable drum, headlights, a hook and a rail round the deck behind the cab.
  for (const s of [-1, 1]) {
    fine(`crane-skirt${s}`, 16.5, 38.6 + s * 1.41, 4.6, 0.02, 0.7, 0.76, '#8e741c');
    for (const x of [15.4, 16.5, 17.6]) fine(`crane-seam${s}-${x}`, x, 38.6 + s * 1.408, 0.02, 0.016, 0.76, 1.55, '#8e741c');
  }
  for (const x of [14.6, 18.4]) { fine(`crane-hub-${x}`, x, 37.155, 0.2, 0.02, 0.22, 0.42, '#c3c9ce'); fine(`crane-arch-${x}`, x, 37.185, 0.76, 0.03, 0.62, 0.68, DARK); }
  fine('crane-hatch', 16.6, 37.192, 0.7, 0.016, 0.8, 1.4, '#d8b440');
  fine('crane-hatch-handle', 16.85, 37.18, 0.04, 0.03, 1, 1.2, DARK);
  fine('crane-warning', 17.7, 37.192, 0.5, 0.016, 0.95, 1.25, '#24272b');
  fine('crane-warning-in', 17.7, 37.182, 0.42, 0.01, 1.02, 1.18, '#f2c230');
  fine('crane-cab-roof', 15.2, 38.6, 2.3, 2.5, 2.6, 2.68, DARK);
  fine('crane-beacon', 14.6, 38.2, 0.16, 0.16, 2.68, 2.84, '#e07a2b', 'glow');
  fine('crane-drum', 17.6, 38.6, 0.7, 0.9, 1.6, 2.1, '#3a3f44');
  for (let i = 0; i < 5; i++) fine(`crane-cable-${i}`, 17.6, 38.28 + i * 0.16, 0.74, 0.1, 1.64, 2.14, '#8f98a1');
  fine('crane-boom-tip', 20.02, 38.6, 0.16, 0.4, 2.34, 2.76, '#c9a227');
  for (const x of [14.3, 15.2, 16.1]) fine(`crane-pillar-${x}`, x, 37.385, 0.06, 0.03, 1.8, 2.5, '#24272b');

  // ----- Roof garden (south): hedges with gaps on every side, trees, and a pergola with picnic tables -----
  for (const [x0, z0, x1, z1] of [[20, 27, 27, 28], [33, 27, 40, 28], [20, 36, 26, 37], [34, 36, 40, 37], [20, 28, 21, 31], [20, 33, 21, 36], [39, 28, 40, 31], [39, 33, 40, 36]]) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    solid(`hedge-${x0}-${z0}-planter`, x, z, w, d, 0, 0.5, '#9c9384');
    solid(`hedge-${x0}-${z0}`, x, z, w - 0.1, d - 0.1, 0.5, 1.8, '#4f8a3c');
    drawn(`hedge-${x0}-${z0}-top`, x, z, w - 0.3, d - 0.3, 1.8, 1.9, '#5c9654');
    fine(`hedge-${x0}-${z0}-rim`, x, z, w + 0.04, d + 0.04, 0.44, 0.505, '#b9b2a3');
    // Leaves standing out of the hedge, and flowers along its foot, on both long sides.
    const long = w > d;
    for (let i = 0; i < Math.round(Math.max(w, d) / 0.5); i++) for (const s of [-1, 1]) {
      const u = -Math.max(w, d) / 2 + 0.3 + i * 0.5;
      const v = s * (Math.min(w, d) / 2 - 0.03);
      const y = 0.75 + ((i * 5 + (s > 0 ? 2 : 0)) % 7) * 0.14;
      fine(`hedge-${x0}-${z0}-leaf${s}-${i}`, x + (long ? u : v), z + (long ? v : u), long ? 0.26 : 0.06, long ? 0.06 : 0.26, y, y + 0.16, i % 2 ? '#5c9654' : '#3f7a2f');
      if (i % 2) fine(`hedge-${x0}-${z0}-flower${s}-${i}`, x + (long ? u : v), z + (long ? v : u), 0.08, 0.08, 0.5, 0.62, ['#e0b52e', '#d65a8a', '#f2efe6'][i % 3]);
    }
  }
  for (const [x, z] of [[23, 30], [37, 30], [23, 34], [37, 34]]) {
    solid(`tree-${x}-${z}-pit`, x, z, 1, 1, 0, 0.3, '#9c9384');
    solid(`tree-${x}-${z}`, x, z, 0.3, 0.3, 0.3, 2.2, '#6b4a32');
    drawn(`tree-${x}-${z}-crown`, x, z, 2, 2, 2.1, 3.4, '#3f7a2f');
    drawn(`tree-${x}-${z}-crown-top`, x, z, 1.3, 1.3, 3.4, 3.9, '#4f8a3c');
    fine(`tree-${x}-${z}-soil`, x, z, 0.84, 0.84, 0.3, 0.33, '#5a4030');
    fine(`tree-${x}-${z}-rim`, x, z, 1.04, 1.04, 0.22, 0.28, '#b9b2a3');
    for (const [dx, dz, y] of [[-1, 0.3, 2.6], [1, -0.3, 2.9], [0.3, 1, 2.4], [-0.3, -1, 2.8]]) fine(`tree-${x}-${z}-bough${dx}${dz}`, x + dx, z + dz, 0.7, 0.7, y, y + 0.5, '#4f8a3c');
    for (const [dx, dz] of [[0.13, 0], [-0.13, 0.05]]) fine(`tree-${x}-${z}-bark${dx}`, x + dx, z + dz, 0.08, 0.32, 0.3, 1.2, '#553a26');
  }
  // A low chest for garden tools against the north hedge, with a trowel, gloves and a watering can on it.
  f.gardenBox(24.7, 28.35, 1.3, 0.6, 0.7, { room: 'Garden', front: 's' });
  for (const [x, z] of [[26.1, 30.1], [33.9, 30.1], [26.1, 34.9], [33.9, 34.9]]) solid(`pergola-post-${x}-${z}`, x, z, 0.18, 0.18, 0, 2.8, TIMBER);
  for (const z of [30.1, 34.9]) drawn(`pergola-beam-${z}`, 30, z, 8, 0.18, 2.6, 2.8, TIMBER);
  for (const x of [26.6, 27.8, 29, 30.2, 31.4, 32.6, 33.6]) drawn(`pergola-slat-${x}`, x, 32.5, 0.08, 4.98, 2.8, 2.9, '#a77b4f');
  for (const z of [31.3, 32.5, 33.7]) drawn(`string-lights-${z}`, 30, z, 7.1, 0.04, 2.76, 2.8, '#ffe9a8', 'glow');
  solid('pergola-bench', 30, 30.6, 6.8, 0.45, 0, 0.45, TIMBER);
  picnic('Picnic table 1', 28.2, 32.7);
  picnic('Picnic table 2', 31.8, 32.7);
  // Lunch left on the picnic tables: plates, cups, a basket and a chequered cloth.
  for (const [i, x] of [28.2, 31.8].entries()) {
    const T = DESK_HEIGHT;
    fine(`picnic-${i}-cloth`, x, 32.7, 0.8, 0.86, T, T + 0.006, i ? '#2f6f9f' : '#b5483c');
    for (const dx of [-0.2, 0.2]) fine(`picnic-${i}-check${dx}`, x + dx, 32.7, 0.1, 0.862, T, T + 0.009, '#f2efe6');
    for (const [dx, s] of [[-0.62, -1], [0.62, 1], [-0.15, 1], [0.2, -1]]) {
      fine(`picnic-${i}-plate${dx}`, x + dx, 32.7 + s * 0.27, 0.2, 0.2, T, T + 0.018, '#f7f6f0');
      fine(`picnic-${i}-food${dx}`, x + dx, 32.7 + s * 0.27, 0.1, 0.08, T + 0.018, T + 0.05, dx > 0 ? '#c98f4e' : '#3d8a57');
      fine(`picnic-${i}-cup${dx}`, x + dx + 0.17, 32.7 + s * 0.2, 0.06, 0.06, T, T + 0.1, ['#c79a2b', '#2f6f9f'][i]);
    }
    fine(`picnic-${i}-basket`, x - 0.55, 32.95, 0.3, 0.2, T, T + 0.16, '#a9784a');
    fine(`picnic-${i}-basket-rim`, x - 0.55, 32.95, 0.32, 0.22, T + 0.13, T + 0.17, '#8a5f38');
  }
  // Park benches with backrests in the garden's east corners, facing in.
  park('ne', 35.6, 28.55, 1);
  park('se', 35.6, 35.5, -1);
  f.plant(21.8, 29);
  f.plant(38.2, 35);

  // ----- Solar panels (south-east): four tilted rows, low at the front (south) and high at the back -----
  // Each row is one sloped panel (a coloured slope), with the frame lines between its modules. Under it, out of sight, a
  // stepped steel frame is what stands on the deck and stops players, each step just below the panel above it.
  const [LOW, HIGH, DEEP, LENGTH] = [0.4, 1.7, 1.6, 13];
  for (const z0 of [25, 28, 31, 34]) {
    const panel = (id: string, x: number, width: number, lift: number, color: string) =>
      out.slopes.push({ id: `r-solar-${z0}-${id}`, from: at(x, R + LOW + lift, z0 + DEEP), to: at(x, R + HIGH + lift, z0), width, color });
    panel('panel', 50.5, LENGTH, 0, '#2c4a78');
    for (let x = 44 + LENGTH / 10; x < 57 - 0.1; x += LENGTH / 10) panel(`joint-${x.toFixed(1)}`, x, 0.04, 0.006, '#9db7d9');
    // The frame stops short of the ends, which stand on a leg at each corner, so the rack shows only in the panel's shade.
    for (let i = 0; i < 4; i++) {
      const top = HIGH - (HIGH - LOW) * (i + 1) / 4 - 0.03;
      solid(`solar-${z0}-${i}`, 50.5, z0 + 0.2 + i * 0.4, LENGTH - 0.8, 0.4, 0, top, '#2a2e33');
    }
    for (const x of [44.06, 56.94]) {
      solid(`solar-${z0}-leg-back-${x}`, x, z0 + 0.06, 0.08, 0.08, 0, HIGH - 0.02, '#9aa3ab');
      solid(`solar-${z0}-leg-front-${x}`, x, z0 + DEEP - 0.06, 0.08, 0.08, 0, LOW - 0.02, '#9aa3ab');
      drawn(`solar-${z0}-rail-${x}`, x, z0 + DEEP / 2, 0.06, DEEP - 0.1, 0, 0.06, '#9aa3ab');
    }
    // Junction boxes and cable conduit along the back, bright clamps on the top edge.
    fine(`solar-${z0}-conduit`, 50.5, z0 - 0.03, LENGTH - 1, 0.05, 0.3, 0.35, '#8f98a1');
    for (let i = 0; i < 5; i++) {
      const x = 45.3 + i * 2.6;
      fine(`solar-${z0}-box-${i}`, x, z0 - 0.035, 0.3, 0.07, 0.9, 1.15, '#c3c9ce');
      fine(`solar-${z0}-box-light-${i}`, x + 0.08, z0 - 0.073, 0.03, 0.006, 1.06, 1.09, '#5fd38a', 'glow');
      fine(`solar-${z0}-drop-${i}`, x, z0 - 0.02, 0.03, 0.03, 0.35, 0.9, '#8f98a1');
    }
    // The back of the panel, down to the deck.
    drawn(`solar-${z0}-back`, 50.5, z0 + 0.02, LENGTH - 0.8, 0.04, 0, HIGH - 0.02, '#2a2e33');
  }

  // ----- Caution signs on the parapet, and planters by the canopy -----
  for (const [id, x, z, facing] of [
    ['n-w', 10, 0, { x: 0, z: 1 }], ['n-e', 50, 0, { x: 0, z: 1 }], ['s-w', 8, PLAN_D, { x: 0, z: -1 }], ['s-e', 50, PLAN_D, { x: 0, z: -1 }],
    ['w-n', 0, 10, { x: 1, z: 0 }], ['w-s', 0, 30, { x: 1, z: 0 }], ['e-n', PLAN_W, 8, { x: -1, z: 0 }], ['e-s', PLAN_W, 32, { x: -1, z: 0 }],
  ] as const) sign(`caution-${id}`, 'CAUTION ROOF EDGE', x, 0.75, z, facing, 0.95, 0.3, '#f2c230', '#1b1b1d');
  f.planter(22.4, 13.2, 2, 'x');
  f.planter(41.6, 12.6, 2, 'x');

  // Kit furniture's own small details cast no shadow up here either.
  out.decor.forEach((entry, i) => { if (/^f6-.*-(rim|soil|leaf-\d|tuft-\d|label|tape|upright.*|rail-\d)$/.test(entry.id) || /^f6-(toolchest|cupboard|gardenbox|comms|board|notes|clock|extinguisher|border)/.test(entry.id)) out.decor[i] = { ...entry, shade: false }; });
  out.solids.forEach((entry, i) => { if (/^f6-(toolchest|cupboard|gardenbox)/.test(entry.id)) out.solids[i] = { ...entry, shade: false }; });
  return openings;

  // A picnic table, hidden under like an office desk: a slatted top on four legs, and a bench along each side, the two
  // joined by a rail at each end under the seats. The ends stay open, so a hider under it can be seen from there.
  function picnic(label: string, x: number, z: number) {
    const id = `r-${label.toLowerCase().replace(/\s+/g, '-')}`;
    const [W, D, LEG] = [1.8, 0.9, 0.05];
    const [SEAT_TOP, SEAT, GAP] = [0.45, 0.28, 0.12];
    const seatZ = D / 2 + GAP + SEAT / 2;
    const part = (name: string, dx: number, dz: number, w: number, d: number, y0: number, y1: number, color = TIMBER) =>
      ({ id: `${id}-${name}`, center: at(x + dx, R + (y0 + y1) / 2, z + dz), size: { x: w, y: y1 - y0, z: d }, color });
    const table = [part('top', 0, 0, W, D, DESK_HEIGHT - DESK_TOP, DESK_HEIGHT)];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      table.push(part(`leg-${sx}-${sz}`, sx * (W / 2 - LEG / 2), sz * (D / 2 - 0.06), LEG, LEG, 0, DESK_HEIGHT - DESK_TOP));
    }
    out.desks.push({ id, label, center: at(x, R, z), width: W, depth: D, height: DESK_HEIGHT, facing: 1, parts: table.map(box => box.id) });
    out.solids.push(...table);
    for (const sz of [-1, 1]) out.solids.push(part(`seat-${sz}`, 0, sz * seatZ, W, SEAT, SEAT_TOP - 0.04, SEAT_TOP));
    for (const sx of [-1, 1]) {
      out.solids.push(part(`rail-${sx}`, sx * (W / 2 - LEG / 2), 0, LEG, 2 * (seatZ + SEAT / 2), SEAT_TOP - 0.1, SEAT_TOP - 0.04, '#6e4a2c'));
      for (const sz of [-1, 1]) out.solids.push(part(`seat-leg-${sx}-${sz}`, sx * (W / 2 - LEG / 2), sz * seatZ, LEG, LEG, 0, SEAT_TOP - 0.1, '#6e4a2c'));
    }
    // The gaps between the boards, on the top and the seats.
    for (const dz of [-D / 4, 0, D / 4]) out.decor.push(part(`top-gap-${dz}`, 0, dz, W - 0.02, 0.015, DESK_HEIGHT, DESK_HEIGHT + 0.003, '#5a3a22'));
    for (const sz of [-1, 1]) out.decor.push(part(`seat-gap-${sz}`, 0, sz * seatZ, W - 0.02, 0.015, SEAT_TOP, SEAT_TOP + 0.003, '#5a3a22'));
  }

  // A park bench along x, its back on the side away from `facing` (the z direction a sitter looks).
  function park(name: string, x: number, z: number, facing: 1 | -1) {
    const [W, D] = [1.6, 0.5];
    const back = z - facing * (D / 2 - 0.03);
    solid(`garden-bench-${name}-seat`, x, z, W, D, 0.41, 0.45, TIMBER);
    solid(`garden-bench-${name}-back`, x, back, W, 0.05, 0.55, 0.9, TIMBER);
    for (const dx of [-1, 1]) {
      solid(`garden-bench-${name}-leg-${dx}`, x + dx * (W / 2 - 0.05), z, 0.06, D, 0, 0.41, '#3a3f44');
      solid(`garden-bench-${name}-post-${dx}`, x + dx * (W / 2 - 0.05), back, 0.06, 0.05, 0.45, 0.55, '#3a3f44');
    }
    drawn(`garden-bench-${name}-gap`, x, z, W - 0.02, 0.015, 0.45, 0.453, '#5a3a22');
  }

  // A table or bench that can be hidden under, like an office desk, with its stool.
  function bench(label: string, x: number, z: number, facing: 1 | -1, width: number, depth: number, color: string, stool: string) {
    const id = `r-${label.toLowerCase().replace(/\s+/g, '-')}`;
    const { desk, solids, drawn: parts } = workstation({ id, label, x: x - PLAN_W / 2, z: z - PLAN_D / 2, floor: R, width, depth, facing, color, chairColor: stool });
    out.desks.push(desk);
    out.solids.push(...solids);
    out.decor.push(...parts);
  }
}

// Floor coverings on the roof: concrete pavers on the open deck, and patches under the yards, garden and pergola.
export function roofFloors(): MapFloor[] {
  const y = R + 0.01;
  const patch = (id: string, material: string, [x0, z0, x1, z1]: Rect, lift = 0.004): MapFloor =>
    ({ id: `r-cover-${id}`, material, center: at((x0 + x1) / 2, y + lift, (z0 + z1) / 2), width: x1 - x0, depth: z1 - z0 });
  return [
    ...coverPlan('r-cover', y, ROOF_ROOMS, entry => entry ? (entry.kind === 'store' ? 'concrete-tile' : undefined) : 'roof-paver'),
    ...LOBBY_FLOORS.map((rect, i) => patch(`lobby-${i}`, 'corridor-tile', rect, 0)),
    patch('plant', 'concrete-tile', [3.2, 3.2, 20.8, 12.8]),
    patch('tanks', 'concrete-tile', [44, 2, 57, 12]),
    patch('garden', 'garden-stone', [20, 27, 40, 37]),
    patch('pergola', 'deck-timber', [26, 30, 34, 35], 0.008),
    patch('solar', 'concrete-tile', [43.5, 24.5, 57.5, 36]),
  ];
}
// Ceilings inside the lobby and the shed. The stair houses show the underside of their roofs.
export const roofCeilings = (): MapFloor[] => [
  ...LOBBY_FLOORS.map(([x0, z0, x1, z1], i): MapFloor => ({ id: `r-ceiling-lobby-${i}`, material: 'ceiling-metal', center: at((x0 + x1) / 2, R + ROOM_H - 0.014, (z0 + z1) / 2), width: x1 - x0, depth: z1 - z0 })),
  { id: 'r-ceiling-shed', material: 'ceiling-deck', center: at(7.5, R + ROOM_H - 0.014, 33), width: 9, depth: 8 },
];
