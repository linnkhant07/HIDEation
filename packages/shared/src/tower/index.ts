import type { PlanDrawing } from '../contracts.js';
import type { HuntMap } from '../hunt.js';
import { FLOOR_COUNT, at, buildWalls, floorY, parts } from './build.js';
import type { RoomPlan } from './build.js';
import { CORE, ROOF_LEVEL, ROOF_Y, TOWER_ELEVATORS, buildShell, dressFloor, dressLifts, fitStairSkirting, floorSigns, mountCamera, stairFloors } from './core.js';
import { FLOOR_1_CAMERAS, FLOOR_1_MONITORS, FLOOR_1_ROOMS, furnishFloor1 } from './floor-1.js';
import { FLOOR_2_CAMERAS, FLOOR_2_ROOMS, furnishFloor2 } from './floor-2.js';
import { FLOOR_3_CAMERAS, FLOOR_3_ROOMS, furnishFloor3 } from './floor-3.js';
import { FLOOR_4_CAMERAS, FLOOR_4_MONITORS, FLOOR_4_ROOMS, furnishFloor4 } from './floor-4.js';
import { FLOOR_5_CAMERAS, FLOOR_5_ROOMS, furnishFloor5 } from './floor-5.js';
import { coverCeiling, coverOuterWalls, wallFinish } from './finishes.js';
import { coverFloor } from './floors.js';
import { drawnPlan, floorPlan } from './floor-plan.js';
import { FLOOR_NAMES, ROOF_NAME } from './names.js';
import { TOWER_PICTURES } from './pictures.js';
import { ROOF_CAMERAS, ROOF_PASS_SPOTS, ROOF_PLAN_ROOMS, buildRooftop, roofCeilings, roofFloors } from './rooftop.js';

// ---------- Office Building: the main map ----------
//
// Five floors and a rooftop above them. Each floor has its own file with its plan and furniture; rooftop.ts has the roof.

type Floor = { rooms: readonly RoomPlan[]; furnish?: (out: ReturnType<typeof parts>) => void; wall: string; trim: string; door: string };
const EMPTY: Floor = { rooms: [], wall: '#b9bcbc', trim: '#6d7378', door: '#7b5b3a' };
const FLOORS: readonly Floor[] = [
  { rooms: FLOOR_1_ROOMS, furnish: furnishFloor1, wall: '#c9bfa9', trim: '#6b4a32', door: '#7b5b3a' },
  { rooms: FLOOR_2_ROOMS, furnish: furnishFloor2, wall: '#c3cad0', trim: '#3f5163', door: '#5d7a90' },
  { rooms: FLOOR_3_ROOMS, furnish: furnishFloor3, wall: '#c8bfb2', trim: '#4a3628', door: '#5a3c2a' },
  { rooms: FLOOR_4_ROOMS, furnish: furnishFloor4, wall: '#bfc4c6', trim: '#3a4046', door: '#56606a' },
  { rooms: FLOOR_5_ROOMS, furnish: furnishFloor5, wall: '#d6cbb8', trim: '#7a5a3a', door: '#8a6a48' },
];

// Each floor's rooms with its stairs and elevators: the whole plan.
export const TOWER_PLANS: readonly (readonly RoomPlan[])[] = FLOORS.map(floor => [...floor.rooms, ...CORE]);

const built = parts();
buildShell(built, TOWER_PLANS);
const openings = FLOORS.map((floor, index) => {
  const number = index + 1;
  const ways = buildWalls(number, TOWER_PLANS[index], floor, room => wallFinish(number, room), built);
  coverOuterWalls(number, TOWER_PLANS[index], floor.trim, built);
  dressFloor(number, TOWER_PLANS[index], built, floor.trim);
  floorSigns(number, FLOOR_NAMES[index], TOWER_PLANS[index], built);
  floor.furnish?.(built);
  return ways;
});
FLOOR_1_CAMERAS.forEach(camera => mountCamera(1, camera, built));
FLOOR_2_CAMERAS.forEach(camera => mountCamera(2, camera, built));
FLOOR_3_CAMERAS.forEach(camera => mountCamera(3, camera, built));
FLOOR_4_CAMERAS.forEach(camera => mountCamera(4, camera, built));
FLOOR_5_CAMERAS.forEach(camera => mountCamera(5, camera, built));
const roofOpenings = buildRooftop(built);
for (let level = 1; level <= ROOF_LEVEL; level++) dressLifts(level, built);
for (let level = 1; level <= ROOF_LEVEL; level++) fitStairSkirting(level, built);

const ground = (x: number, z: number) => at(x, 0.06, z);
const EXITS = [
  { id: 'east', position: at(58.9, 1, 8.5) }, { id: 'west', position: at(1.1, 1, 31.5) }, { id: 'south', position: at(30, 1, 38.9) },
];
const CAMERAS = [...FLOOR_1_CAMERAS, ...FLOOR_2_CAMERAS, ...FLOOR_3_CAMERAS, ...FLOOR_4_CAMERAS, ...FLOOR_5_CAMERAS];
// Each floor's plan, on the wall beside its elevators (none on the rooftop).
const PLANS = FLOORS.map((_, index) => floorPlan(index + 1, String(index + 1), `Floor ${index + 1}  ·  ${FLOOR_NAMES[index]}`, TOWER_PLANS[index], openings[index],
  { lockers: built.lockers, cameras: CAMERAS, exits: EXITS }));
// Every level's plan from the ground up, for the menu's map screen.
export const TOWER_FLOOR_PLANS: readonly PlanDrawing[] = [...PLANS,
  drawnPlan(ROOF_LEVEL, 'R', ROOF_NAME, ROOF_PLAN_ROOMS, roofOpenings, { lockers: built.lockers, cameras: ROOF_CAMERAS, exits: [] })];
const spot = (x: number, z: number, floor = 1) => at(x, floorY(floor) + 1, z);

export const TOWER_MAP: HuntMap = {
  id: 'office-tower',
  name: 'Office Building',
  solids: built.solids,
  decor: built.decor,
  signs: built.signs,
  pictures: TOWER_PICTURES,
  plans: PLANS,
  floors: [...TOWER_PLANS.flatMap((rooms, index) => [...coverFloor(index + 1, rooms), ...stairFloors(index + 1)]), ...roofFloors(), ...stairFloors(ROOF_LEVEL)],
  ceilings: [...TOWER_PLANS.flatMap((rooms, index) => coverCeiling(index + 1, rooms)), ...roofCeilings()],
  // From the rooftop up, the view is outdoors: sky, a city skyline and sun shadows.
  sky: { from: ROOF_Y },
  walls: built.walls,
  slopes: built.slopes,
  doors: built.doors,
  desks: built.desks,
  storage: built.storage,
  lockers: built.lockers,
  // Jailed hiders cannot pass the jail's doorways, open or shut.
  barriers: built.barriers,
  elevators: TOWER_ELEVATORS,
  interactions: [],
  // Both teams start in the jail, clear of each other and of its doors.
  spawns: [ground(26.6, 19), ground(33.2, 19), ground(26.6, 23.4), ground(33.2, 23.4), ground(28.3, 24.4), ground(31.7, 24.4)],
  seekerSpawns: [ground(29.2, 20.4), ground(30.8, 20.4), ground(28, 20.4), ground(32, 20.4), ground(30, 19)],
  jailSpawn: ground(30, 22),
  // Beside the jail's south door, clear of its swing.
  rescue: spot(32.4, 26.9),
  release: ground(27, 28.4),
  locker: spot(12.5, 15),
  itemSpawns: [
    { id: 'tower-pass-1', position: spot(59.2, 39) }, { id: 'tower-pass-2', position: spot(14.4, 38.9) },
    { id: 'tower-pass-3', position: spot(5.6, 13.4) }, { id: 'tower-pass-4', position: spot(52, 4) },
    { id: 'tower-pass-5', position: spot(56.4, 13) }, { id: 'tower-pass-6', position: spot(12.6, 1) },
    { id: 'tower-pass-7', position: spot(1, 1, 2) }, { id: 'tower-pass-8', position: spot(58.5, 36.8, 2) },
    { id: 'tower-pass-9', position: spot(5.4, 13.6, 2) }, { id: 'tower-pass-10', position: spot(48.4, 3.4, 2) },
    { id: 'tower-pass-11', position: spot(1.3, 2.8, 3) }, { id: 'tower-pass-12', position: spot(59.3, 11, 3) },
    { id: 'tower-pass-13', position: spot(26.4, 3, 3) }, { id: 'tower-pass-14', position: spot(0.8, 39.2, 3) },
    { id: 'tower-pass-15', position: spot(18.6, 26.95, 4) }, { id: 'tower-pass-16', position: spot(11.2, 39.3, 4) },
    { id: 'tower-pass-17', position: spot(59.1, 22, 4) }, { id: 'tower-pass-18', position: spot(59.3, 5.4, 4) },
    { id: 'tower-pass-19', position: spot(0.6, 17.4, 5) }, { id: 'tower-pass-20', position: spot(45.3, 14.8, 5) },
    { id: 'tower-pass-21', position: spot(59.3, 10.7, 5) }, { id: 'tower-pass-22', position: spot(48.4, 39.3, 5) },
    ...ROOF_PASS_SPOTS.map((position, index) => ({ id: `tower-pass-R${index + 1}`, position })),
  ],
  exits: EXITS,
  depth: {
    stations: [
      { id: 'tower-word', game: 'word', position: spot(23.4, 10.55) },
      { id: 'tower-mines', game: 'mines', position: spot(42.5, 11) },
    ],
    cameras: [...CAMERAS, ...ROOF_CAMERAS],
    monitors: [...FLOOR_1_MONITORS, ...FLOOR_4_MONITORS],
  },
};
export { FLOOR_COUNT as TOWER_FLOORS, ROOM_H as TOWER_CEILING_H, PLAN_D, PLAN_W, floorY, planCells } from './build.js';
export type { RoomPlan } from './build.js';
export { ROOM_NAMES, FLOOR_NAMES, ROOF_NAME } from './names.js';
export { outerWindows as towerOuterWindows } from './windows.js';
export type { OuterWindow as TowerOuterWindow } from './windows.js';
export { ROOF_LEVEL as TOWER_ROOF_LEVEL, ROOF_Y as TOWER_ROOF_Y, HOUSE_TOP as TOWER_HOUSE_TOP } from './core.js';
export { GLASS_SPAN as TOWER_GLASS_SPAN, PARAPET as TOWER_PARAPET, ROOF_ROOMS as TOWER_ROOF_ROOMS } from './rooftop.js';
