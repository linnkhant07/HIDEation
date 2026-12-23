import type { MapPlan, PlanDrawing, PlanMark, Vec3 } from '../contracts.js';
import type { CameraAnchor } from '../depth.js';
import type { LockerSpec } from '../lockers.js';
import { PLAN_D, PLAN_W, WALL, at, floorY } from './build.js';
import type { Opening } from './build.js';

// ---------- The floor plan beside the elevators ----------
//
// Every floor has its plan on the elevator lobby's east wall, the wall beside the elevators. It is made from the floor's
// own rooms, ways in, tall lockers, cameras and exits, so it changes whenever they do. Posters, small lockers and
// furniture are left off.

// Where the board hangs: its middle on the wall's face in plan metres, its height above the floor, and its size.
export const PLAN_BOARD = { x: 34 - WALL / 2, z: 6.5, up: 1.6, width: 2.6, height: 1.86 } as const;

const plan = (point: Vec3, floor: number) => ({ x: point.x + PLAN_W / 2, z: point.z + PLAN_D / 2, y: point.y - floorY(floor) });
const onFloor = (y: number) => y > -0.5 && y < 3.9;

// What a floor's plan shows. The rooftop has one too, for the menu, but no board.
export function drawnPlan(floor: number, level: string, title: string, rooms: PlanDrawing['rooms'], openings: readonly Opening[],
  things: { lockers: readonly LockerSpec[]; cameras: readonly CameraAnchor[]; exits: readonly { position: Vec3 }[] }): PlanDrawing {
  const marks: PlanMark[] = [];
  const mark = (kind: PlanMark['kind'], point: Vec3) => {
    const p = plan(point, floor);
    if (onFloor(p.y)) marks.push({ kind, x: p.x, z: p.z });
  };
  for (const locker of things.lockers) if (locker.hideable) mark('locker', locker.front);
  for (const camera of things.cameras) mark('camera', camera.position);
  for (const exit of things.exits) mark('exit', exit.position);
  return {
    level,
    title,
    size: { x: PLAN_W, z: PLAN_D },
    rooms: rooms.map(({ name, kind, rect, open }) => ({ name, kind, rect, ...(open ? { open } : {}) })),
    ways: openings.map(({ axis, line, center, width, door }) => ({ axis, line, center, width, door })),
    marks,
  };
}

// A floor's plan as the board on its wall, which also says where it hangs.
export function floorPlan(...of: Parameters<typeof drawnPlan>): MapPlan {
  const [floor] = of;
  const drawing = drawnPlan(...of);
  return {
    ...drawing,
    id: `f${floor}-floor-plan`,
    position: at(PLAN_BOARD.x, floorY(floor) + PLAN_BOARD.up, PLAN_BOARD.z),
    facing: { x: -1, z: 0 },
    width: PLAN_BOARD.width,
    height: PLAN_BOARD.height,
    marks: [...drawing.marks, { kind: 'here', x: PLAN_BOARD.x - 0.5, z: PLAN_BOARD.z }],
  };
}
