import type { MapFloor } from '../contracts.js';
import { PLAN_D, PLAN_W, at, floorY, planCells } from './build.js';
import type { RoomKind, RoomPlan } from './build.js';

// ---------- Floor coverings: which material goes where ----------
//
// Each name is a material in packages/client/src/floors.ts, where its look and tile size are set. To use your own
// texture, put an image named after the material in packages/client/src/floor-textures, such as corridor-tile.jpg.

const BY_KIND: Partial<Record<RoomKind, string>> = {
  office: 'carpet-tile', meeting: 'carpet-fine', open: 'polished-stone', store: 'concrete-tile', locker: 'rubber-tile', washroom: 'small-ceramic',
  technical: 'access-floor', lounge: 'vinyl-plank', garden: 'garden-stone', jail: 'slate-tile',
};
// Rooms that differ from the others of their kind, by room ID.
const BY_ROOM: Readonly<Record<string, string>> = { deputy: 'parquet', conference: 'parquet' };
const CORRIDOR = 'corridor-tile';

export function coverFloor(floor: number, rooms: readonly RoomPlan[]): MapFloor[] {
  const y = floorY(floor) + 0.01;
  const cover = (id: string, material: string, x0: number, z0: number, x1: number, z1: number): MapFloor =>
    ({ id: `f${floor}-cover-${id}`, material, center: at((x0 + x1) / 2, y, (z0 + z1) / 2), width: x1 - x0, depth: z1 - z0 });
  const covers = rooms.flatMap(({ id, kind, rect }) => {
    const material = BY_ROOM[id] ?? BY_KIND[kind];
    return material ? [cover(id, material, ...rect)] : [];
  });
  // The corridors are whatever no room covers, split into as few rectangles as come easily.
  const cells = planCells(rooms);
  const [nx, nz] = [PLAN_W * 2, PLAN_D * 2];
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    if (cells[z * nx + x] !== -1) continue;
    let [x1, z1] = [x, z + 1];
    while (x1 < nx && cells[z * nx + x1] === -1) x1++;
    while (z1 < nz && cells.subarray(z1 * nx + x, z1 * nx + x1).every(cell => cell === -1)) z1++;
    for (let row = z; row < z1; row++) cells.fill(-2, row * nx + x, row * nx + x1);
    covers.push(cover(`hall-${x / 2}-${z / 2}`, CORRIDOR, x / 2, z / 2, x1 / 2, z1 / 2));
  }
  return covers;
}
