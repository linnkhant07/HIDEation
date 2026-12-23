import type { MapFloor, MapWall } from '../contracts.js';
import { PLAN_D, PLAN_W, ROOM_H, WALL, at, floorY, planCells } from './build.js';
import type { Parts, RoomKind, RoomPlan } from './build.js';
import { coverPlan } from './floors.js';
import { cutFinish } from './windows.js';

// ---------- Walls and ceilings: which finish goes where ----------
//
// Each name is a material in packages/client/src/walls.ts or ceilings.ts, where its look is set. To use your own image,
// put a file named after the material in packages/client/src/wall-textures or ceiling-textures.
// A room takes the first of these that names it: its own line, its floor's line for its kind, then the line for every floor.

type Finish = Partial<Record<RoomKind | 'corridor', string>>;

const WALLS: Finish = {
  corridor: 'band-sand', office: 'paper-sage', meeting: 'felt-panels', open: 'wood-slats', store: 'block-grey', locker: 'two-tone-teal', washroom: 'metro-tile',
  technical: 'metal-panels', lounge: 'brick-white', garden: 'living-wall', jail: 'jail-brick', stairs: 'stairwell',
};
const WALLS_BY_FLOOR: readonly Finish[] = [
  {},
  { corridor: 'band-blue', office: 'paper-lines', open: 'colour-blocks', locker: 'two-tone-orange', washroom: 'metro-tile-blue', lounge: 'brick-red', meeting: 'felt-panels-blue' },
  { corridor: 'wainscot', office: 'panelling', meeting: 'panelling-green', lounge: 'paper-damask', washroom: 'marble-tile' },
  { corridor: 'band-hazard', office: 'paper-grid', locker: 'two-tone-orange', lounge: 'brick-grey' },
  { corridor: 'mural', office: 'paper-leaf', meeting: 'felt-panels-warm', open: 'wood-slats-light', lounge: 'brick-red', washroom: 'metro-tile-green' },
];
const WALLS_BY_ROOM: Readonly<Record<string, string>> = {
  // Floor 1
  deputy: 'panelling-green', conference: 'wood-slats', hr: 'paper-leaf', finance: 'paper-lines', accounts: 'paper-grid', receptionOffice: 'paper-damask', training: 'felt-panels-warm',
  locker1B: 'two-tone-orange', archive: 'brick-grey',
  // Floor 2
  manager: 'panelling', quiet: 'paper-leaf', privateOffice: 'paper-damask', sales: 'colour-blocks-warm', cubicleHall: 'colour-blocks-green', records: 'brick-grey', locker2B: 'two-tone-teal',
  project: 'brick-white', breakKitchen: 'metro-tile-green',
  lawLibrary: 'panelling', director: 'panelling-green', boardroom: 'wood-slats', pantry: 'brick-white', support: 'paper-sage', guest: 'paper-leaf',
  // Floor 4
  breakRoom: 'brick-red', development: 'colour-blocks', workstations: 'paper-lines', hardware: 'block-grey', airPlant: 'block-grey', workshop: 'brick-grey',
  // Floor 5
  music: 'felt-panels-blue', photo: 'block-grey', workshop5: 'brick-white', kitchen: 'metro-tile', cafeteria: 'brick-white', games: 'colour-blocks', props: 'block-grey',
};

const CEILINGS: Finish = {
  corridor: 'ceiling-tile', office: 'ceiling-tile', meeting: 'ceiling-acoustic', open: 'ceiling-coffer', store: 'ceiling-deck', locker: 'ceiling-metal', washroom: 'ceiling-metal',
  technical: 'ceiling-deck', lounge: 'ceiling-slats', garden: 'ceiling-slats', jail: 'ceiling-deck',
};
const CEILINGS_BY_FLOOR: readonly Finish[] = [
  {},
  { corridor: 'ceiling-acoustic-blue', open: 'ceiling-acoustic' },
  { corridor: 'ceiling-coffer', office: 'ceiling-coffer', meeting: 'ceiling-slats' },
  { corridor: 'ceiling-deck', office: 'ceiling-metal' },
  { corridor: 'ceiling-slats', open: 'ceiling-acoustic' },
];
const CEILINGS_BY_ROOM: Readonly<Record<string, string>> = { kitchen: 'ceiling-tile', photo: 'ceiling-deck', breakRoom: 'ceiling-slats', development: 'ceiling-acoustic', workstations: 'ceiling-acoustic', boardroom: 'ceiling-coffer', director: 'ceiling-coffer', pantry: 'ceiling-tile', deputy: 'ceiling-coffer', manager: 'ceiling-coffer', conference: 'ceiling-slats', cubicleHall: 'ceiling-acoustic-blue', sales: 'ceiling-slats' };

const pick = (own: Readonly<Record<string, string>>, byFloor: readonly Finish[], all: Finish, floor: number, room?: RoomPlan) => {
  const kind = room?.kind ?? 'corridor';
  return (room && own[room.id]) ?? byFloor[floor - 1][kind] ?? all[kind];
};
// Nothing for an elevator shaft, which has its own walls.
export const wallFinish = (floor: number, room?: RoomPlan) => pick(WALLS_BY_ROOM, WALLS_BY_FLOOR, WALLS, floor, room);

export const coverCeiling = (floor: number, rooms: readonly RoomPlan[]): MapFloor[] =>
  coverPlan(`f${floor}-ceiling-cover`, floorY(floor) + ROOM_H - 0.014, rooms, room => pick(CEILINGS_BY_ROOM, CEILINGS_BY_FLOOR, CEILINGS, floor, room));

// The inner faces of the building's outer walls, room by room, with a skirting board.
export function coverOuterWalls(floor: number, rooms: readonly RoomPlan[], trim: string, out: Parts) {
  const cells = planCells(rooms);
  const [nx, nz] = [PLAN_W * 2, PLAN_D * 2];
  const y0 = floorY(floor);
  for (const [side, facing, count, cell] of [
    ['n', { x: 0, z: 1 }, nx, (t: number) => cells[t]], ['s', { x: 0, z: -1 }, nx, (t: number) => cells[(nz - 1) * nx + t]],
    ['w', { x: 1, z: 0 }, nz, (t: number) => cells[t * nx]], ['e', { x: -1, z: 0 }, nz, (t: number) => cells[t * nx + nx - 1]],
  ] as const) {
    for (let start = 0; start < count;) {
      let end = start + 1;
      while (end < count && cell(end) === cell(start)) end++;
      const room = rooms[cell(start)];
      const material = wallFinish(floor, room);
      const [mid, width] = [(start + end) / 4, (end - start) / 2];
      const line = side === 'n' || side === 'w' ? 0 : side === 's' ? PLAN_D : PLAN_W;
      if (material) {
        const off = line + (facing.x + facing.z) * 0.004;
        const center = facing.x ? at(off, y0 + ROOM_H / 2, mid) : at(mid, y0 + ROOM_H / 2, off);
        const id = `f${floor}-outer-${side}-${start}`;
        const pieces = cutFinish({ id, material, center, facing, width, height: ROOM_H, up: 0 } satisfies MapWall, side, rooms, floor);
        out.walls.push(...pieces);
        // Skirting along every piece of the finish that comes down to the floor, short of the walls at the room's ends.
        if (room?.kind !== 'stairs') pieces.filter(piece => piece.up === 0).forEach((piece, i) => {
          const along = (p: { x: number; z: number }) => facing.x ? p.z : p.x;
          const [u0, u1] = [along(piece.center) - piece.width / 2, along(piece.center) + piece.width / 2];
          const [ends0, ends1] = [along(center) - width / 2, along(center) + width / 2];
          const [a, b] = [u0 + (Math.abs(u0 - ends0) < 1e-6 ? WALL / 2 : 0), u1 - (Math.abs(u1 - ends1) < 1e-6 ? WALL / 2 : 0)];
          const middle = facing.x ? { ...center, y: y0 + 0.06, z: (a + b) / 2 } : { ...center, y: y0 + 0.06, x: (a + b) / 2 };
          const size = facing.x ? { x: 0.03, y: 0.12, z: b - a } : { x: b - a, y: 0.12, z: 0.03 };
          out.decor.push({ id: `${id}-skirting${i ? `-${i}` : ''}`, center: middle, size, color: trim });
        });
      }
      start = end;
    }
  }
}
