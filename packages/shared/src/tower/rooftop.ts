import type { Box, MapFloor, MapWall, Vec3 } from '../contracts.js';
import { cameraMount } from '../depth.js';
import type { CameraAnchor } from '../depth.js';
import { workstation } from '../desks.js';
import { PLAN_D, PLAN_W, ROOM_H, WALL, at, box, buildWalls, hangSign } from './build.js';
import type { Parts, Rect, RoomPlan, Side } from './build.js';
import { CORE, HOUSE_TOP, ROOF_LEVEL, ROOF_Y, stairSigns } from './core.js';
import { coverPlan } from './floors.js';
import { furnish } from './furniture.js';
import { ROOM_NAMES as NAMES, ROOF_NAME } from './names.js';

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
          out.decor.push(edgeBox(`${id}-coping`, side, a, b, PARAPET, PARAPET + 0.05, '#a9b0b6', THICK + 0.08));
          continue;
        }
        out.solids.push(edgeBox(id, side, a, b, 0, GLASS_FOOT, CONCRETE));
        out.solids.push(edgeBox(`${id}-glass`, side, a, b, GLASS_FOOT, GLASS_TOP, '#a9cfd8', 0.04, THICK / 2, 'glass'));
        out.decor.push(edgeBox(`${id}-rail`, side, a, b, GLASS_TOP, GLASS_TOP + 0.06, '#c3c9ce', 0.08));
        for (let t = a + 1.5; t < b - 0.5; t += 3) out.decor.push(edgeBox(`${id}-post-${t}`, side, t - 0.03, t + 0.03, GLASS_FOOT, GLASS_TOP, '#c3c9ce', 0.06));
      }
      // Yellow and black hazard marks on the deck along the parapet.
      for (let t = Math.max(0, from); t < Math.min(edge.length, to) - 0.3; t += 0.6) {
        const id = `r-hazard-${side}-${t.toFixed(1)}`;
        const color = Math.round(t / 0.6) % 2 ? '#24272b' : '#f2c230';
        out.decor.push(edgeBox(id, side, t, Math.min(t + 0.6, Math.min(edge.length, to)), 0, 0.022, color, 0.16, -0.38));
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
    // No light reaches a face that points down, so a stair house gets a pale ceiling and a lamp, like the floors below.
    if (house.kind !== 'stairs') continue;
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    out.decor.push(box(`r-house-${house.id}-ceiling`, mx, HOUSE_TOP - 0.005, mz, x1 - x0 - WALL, 0.01, z1 - z0 - WALL, '#9aa09f', 'glow'));
    out.decor.push(box(`r-house-${house.id}-lamp`, mx, HOUSE_TOP - 0.025, mz, 1.3, 0.03, 0.35, '#fff8e2', 'glow'));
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

export function buildRooftop(out: Parts) {
  buildWalls(ROOF_LEVEL, ROOF_ROOMS, { wall: '#b7b2a6', trim: '#4d5358', door: '#5d6b74' }, finish, out);
  // The signs look for solid wall to hang on, so the walls at the deck's edge go up first.
  buildEdges(out);
  stairSigns(ROOF_LEVEL, ROOF_ROOMS, out, 'R');
  buildHouseRoofs(out);
  mountCameras(out);

  const f = furnish(ROOF_LEVEL, out);
  // Boxes standing on the deck, `bottom` to `top` above it.
  const solid = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: Box['look']) =>
    out.solids.push(box(`r-${id}`, x, R + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  const drawn = (id: string, x: number, z: number, w: number, d: number, bottom: number, top: number, color: string, look?: Box['look']) =>
    out.decor.push(box(`r-${id}`, x, R + (bottom + top) / 2, z, w, top - bottom, d, color, look));
  const sign = (id: string, text: string, x: number, y: number, z: number, facing: { x: number; z: number }, width: number, height: number, color: string, ink?: string) =>
    hangSign(out, { id: `r-sign-${id}`, text, x, y: R + y, z, facing, width, height, color, ...(ink ? { ink } : {}) });
  const [TIMBER, STEEL, PLANT, DARK] = ['#8b5e34', '#8f98a1', '#8f98a1', '#3a3f44'];

  // ----- Signs at the ways in -----
  // Over the lobby's way out, facing anyone stepping off an elevator.
  sign('lobby', `R  ${ROOF_NAME.toUpperCase()}`, 30, 2.95, LOBBY.rect[3] - WALL / 2, { x: 0, z: -1 }, 2.4, 0.46, '#1b2330');
  sign('west-floor', 'Floor R', 8 + WALL / 2, 2, 18.55, { x: 1, z: 0 }, 0.75, 0.6, '#1b2330');
  sign('east-floor', 'Floor R', 52 - WALL / 2, 2, 20.42, { x: -1, z: 0 }, 0.75, 0.6, '#1b2330');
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

  // ----- The open plaza: skylights, painted lines and lamp posts -----
  for (const x of [24, 30.5, 37]) {
    solid(`skylight-${x}-curb`, x, 18.4, 4, 1.6, 0, 0.45, '#9aa0a6');
    solid(`skylight-${x}`, x, 18.4, 3.8, 1.4, 0.45, 0.7, '#7fa9c4');
    for (let i = 1; i < 4; i++) drawn(`skylight-${x}-bar-${i}`, x - 1.9 + i * 0.95, 18.4, 0.05, 1.42, 0.7, 0.72, '#5d666e');
  }
  for (let x = 18; x < 46; x += 1.7) drawn(`plaza-line-x-${x.toFixed(1)}`, x + 0.5, 20.2, 1, 0.1, 0, 0.022, '#f2c230');
  for (let z = 12.5; z < 26; z += 1.7) if (z + 1 < 17.6 || z > 19.2) drawn(`plaza-line-z-${z.toFixed(1)}`, 30.5, z + 0.5, 0.1, 1, 0, 0.022, '#f2c230');
  for (const [x, z] of [[19, 15], [45, 15], [19, 24], [45, 24], [12, 26], [48, 22.5]]) {
    solid(`lamp-post-${x}-${z}`, x, z, 0.14, 0.14, 0, 3.6, DARK);
    drawn(`lamp-post-${x}-${z}-base`, x, z, 0.3, 0.3, 0, 0.25, DARK);
    drawn(`lamp-post-${x}-${z}-head`, x, z, 0.4, 0.4, 3.6, 3.78, '#fff1b8', 'glow');
    drawn(`lamp-post-${x}-${z}-hood`, x, z, 0.5, 0.5, 3.78, 3.84, DARK);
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
  }
  solid('stack-base', 19.5, 16.4, 2, 2.4, 0, 1.2, '#7e868e');
  solid('stack', 19.5, 16.4, 0.8, 0.8, 1.2, 2.5, '#5d646c');
  drawn('stack-rim', 19.5, 16.4, 0.95, 0.95, 2.5, 2.6, '#3a3f44');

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
  drawn('pipe-bridge', 50.5, 6.3, 2.6, 0.3, 2.4, 2.7, '#5f7f99');
  sign('no-smoking', 'NO SMOKING', 47.5, 1.5, 8, { x: 0, z: 1 }, 0.9, 0.3, '#b23a2e');
  solid('pump-shelter-n', 53, 9.45, 6, 0.3, 0, 2.3, '#9c9384');
  solid('pump-shelter-w', 50.15, 10.8, 0.3, 2.4, 0, 2.3, '#9c9384');
  solid('pump-shelter-e', 55.85, 10.8, 0.3, 2.4, 0, 2.3, '#9c9384');
  solid('pump-shelter-roof', 53, 10.65, 6.2, 2.9, 2.3, 2.45, '#6e747a');
  solid('pump', 52.2, 10.3, 1.2, 0.8, 0, 0.9, '#3f6f93');
  drawn('pump-motor', 52.2, 10.3, 0.6, 0.5, 0.9, 1.25, '#2c3135');
  drawn('pump-pipe', 52.2, 9.8, 0.15, 0.4, 0.9, 1.9, '#5f7f99');
  sign('pump-keep-out', 'AUTHORISED PERSONNEL ONLY', 50, 1.5, 10.8, { x: -1, z: 0 }, 1.4, 0.36, '#b23a2e');

  // ----- Comms cabinets west of the east stair house, and an aerial mast on its roof -----
  // Three metres out from the stair house's door, so nobody coming out runs into them.
  solid('comms', 48, 18.5, 2, 3, 0, 2, '#5f6b77');
  for (const z of [17.6, 18.5, 19.4]) drawn(`comms-vent-${z}`, 46.99, z, 0.02, 0.6, 1.2, 1.7, '#3a434c');
  drawn('mast', 59, 17, 0.14, 0.14, ROOM_H + 0.25, ROOM_H + 4, '#c3c9ce');
  drawn('mast-dish', 58.88, 17, 0.1, 0.7, ROOM_H + 2.6, ROOM_H + 3.3, '#e4e2dc');
  drawn('mast-foot', 59, 17, 0.5, 0.5, ROOM_H + 0.2, ROOM_H + 0.25, '#5b6066');

  // ----- The maintenance shed (south-west): two tall lockers, a workbench to hide under and tool shelves -----
  f.locker(4.1, 37 - WALL / 2, -1);
  f.locker(5.1, 37 - WALL / 2, -1);
  bench('Workbench', 9.4, 36.1, -1, 1.8, 0.9, '#7a6a55', '#2f343b');
  f.shelves(3.45, 31.2, 2.8, 'z', 2);
  drawn('shed-lamp', 7.5, 33, 1.3, 0.35, ROOM_H - 0.03, ROOM_H, '#fff8e2', 'glow');

  // ----- Window-cleaning crane, parked against the south parapet -----
  solid('crane', 16.5, 38.6, 5, 2.8, 0, 1.6, '#c9a227');
  solid('crane-cab', 15.2, 38.6, 2.2, 2.4, 1.6, 2.6, '#a8871f');
  drawn('crane-window', 15.2, 37.39, 1.6, 0.02, 1.9, 2.4, '#b9d6e8', 'glow');
  drawn('crane-boom', 18.3, 38.6, 3.6, 0.3, 1.6, 1.9, '#3a3f44');
  for (const x of [14.6, 18.4]) drawn(`crane-wheel-${x}`, x, 37.18, 0.6, 0.04, 0.05, 0.6, '#24272b');
  drawn('crane-stripes', 16.5, 37.19, 5, 0.02, 0.2, 0.4, '#24272b');

  // ----- Roof garden (south): hedges with gaps on every side, trees, and a pergola with picnic tables -----
  for (const [x0, z0, x1, z1] of [[20, 27, 27, 28], [33, 27, 40, 28], [20, 36, 26, 37], [34, 36, 40, 37], [20, 28, 21, 31], [20, 33, 21, 36], [39, 28, 40, 31], [39, 33, 40, 36]]) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    solid(`hedge-${x0}-${z0}-planter`, x, z, w, d, 0, 0.5, '#9c9384');
    solid(`hedge-${x0}-${z0}`, x, z, w - 0.1, d - 0.1, 0.5, 1.8, '#4f8a3c');
    drawn(`hedge-${x0}-${z0}-top`, x, z, w - 0.3, d - 0.3, 1.8, 1.9, '#5c9654');
  }
  for (const [x, z] of [[23, 30], [37, 30], [23, 34], [37, 34]]) {
    solid(`tree-${x}-${z}-pit`, x, z, 1, 1, 0, 0.3, '#9c9384');
    solid(`tree-${x}-${z}`, x, z, 0.3, 0.3, 0.3, 2.2, '#6b4a32');
    drawn(`tree-${x}-${z}-crown`, x, z, 2, 2, 2.1, 3.4, '#3f7a2f');
    drawn(`tree-${x}-${z}-crown-top`, x, z, 1.3, 1.3, 3.4, 3.9, '#4f8a3c');
  }
  for (const [x, z] of [[26.1, 30.1], [33.9, 30.1], [26.1, 34.9], [33.9, 34.9]]) solid(`pergola-post-${x}-${z}`, x, z, 0.18, 0.18, 0, 2.8, TIMBER);
  for (const z of [30.1, 34.9]) drawn(`pergola-beam-${z}`, 30, z, 8, 0.18, 2.6, 2.8, TIMBER);
  for (const x of [26.6, 27.8, 29, 30.2, 31.4, 32.6, 33.6]) drawn(`pergola-slat-${x}`, x, 32.5, 0.08, 4.98, 2.8, 2.9, '#a77b4f');
  for (const z of [31.3, 32.5, 33.7]) drawn(`string-lights-${z}`, 30, z, 7.1, 0.04, 2.76, 2.8, '#ffe9a8', 'glow');
  solid('pergola-bench', 30, 30.6, 6.8, 0.45, 0, 0.45, TIMBER);
  bench('Picnic table 1', 28.2, 32.7, 1, 1.8, 0.9, TIMBER, TIMBER);
  bench('Picnic table 2', 31.8, 32.7, 1, 1.8, 0.9, TIMBER, TIMBER);
  f.plant(21.8, 29);
  f.plant(38.2, 35);

  // ----- Solar panels (south-east): four tilted rows, low at the front (south) and high at the back -----
  for (const z0 of [25, 28, 31, 34]) {
    const heights = [1.7, 1.27, 0.83, 0.4];
    heights.forEach((top, i) => {
      solid(`solar-${z0}-${i}`, 50.5, z0 + 0.2 + i * 0.4, 13, 0.4, 0, top, '#3a4450');
      drawn(`solar-${z0}-${i}-cells`, 50.5, z0 + 0.2 + i * 0.4, 12.9, 0.4, top, top + 0.02, '#2c4a78', 'glow');
    });
    for (let x = 44.5; x < 57; x += 1.3) drawn(`solar-${z0}-joint-${x.toFixed(1)}`, x, z0 + 0.8, 0.03, 1.6, 0.39, 1.73, '#8fb0de');
  }

  // ----- Caution signs on the parapet, and planters by the canopy -----
  for (const [id, x, z, facing] of [
    ['n-w', 10, 0, { x: 0, z: 1 }], ['n-e', 50, 0, { x: 0, z: 1 }], ['s-w', 8, PLAN_D, { x: 0, z: -1 }], ['s-e', 50, PLAN_D, { x: 0, z: -1 }],
    ['w-n', 0, 10, { x: 1, z: 0 }], ['w-s', 0, 30, { x: 1, z: 0 }], ['e-n', PLAN_W, 8, { x: -1, z: 0 }], ['e-s', PLAN_W, 32, { x: -1, z: 0 }],
  ] as const) sign(`caution-${id}`, 'CAUTION ROOF EDGE', x, 0.75, z, facing, 0.95, 0.3, '#f2c230', '#1b1b1d');
  f.planter(22.4, 13.2, 2, 'x');
  f.planter(41.6, 12.6, 2, 'x');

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
