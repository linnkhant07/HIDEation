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
const BY_ROOM: Readonly<Record<string, string>> = {
  deputy: 'parquet', conference: 'parquet',
  openNorth: 'carpet-tile', cubicleHall: 'carpet-tile', sales: 'carpet-tile', openSouth: 'carpet-tile',
  director: 'parquet', partner1: 'parquet', partner2: 'parquet', conferenceSuite: 'parquet', boardroom: 'parquet', meeting3A: 'parquet', meeting3B: 'parquet',
  lawLibrary: 'carpet-fine', execLounge: 'parquet', guest: 'carpet-fine',
  workstations: 'carpet-tile',
  cafeteria: 'vinyl-plank', design: 'vinyl-plank', photo: 'vinyl-plank', collab: 'carpet-tile', kitchen: 'small-ceramic', workshop5: 'concrete-tile',
};
// Each floor's corridors: the third floor's gallery is polished stone.
const CORRIDORS = ['corridor-tile', 'corridor-tile', 'polished-stone', 'corridor-tile', 'corridor-tile'];

export const coverFloor = (floor: number, rooms: readonly RoomPlan[]): MapFloor[] =>
  coverPlan(`f${floor}-cover`, floorY(floor) + 0.01, rooms, room => room ? BY_ROOM[room.id] ?? BY_KIND[room.kind] : CORRIDORS[floor - 1]);

// Covers a whole storey at height `y` with the material each room asks for. Called without a room for the corridors.
export function coverPlan(prefix: string, y: number, rooms: readonly RoomPlan[], materialOf: (room?: RoomPlan) => string | undefined): MapFloor[] {
  const cover = (id: string, material: string, x0: number, z0: number, x1: number, z1: number): MapFloor =>
    ({ id: `${prefix}-${id}`, material, center: at((x0 + x1) / 2, y, (z0 + z1) / 2), width: x1 - x0, depth: z1 - z0 });
  const covers = rooms.flatMap(room => {
    const material = materialOf(room);
    return material ? [cover(room.id, material, ...room.rect)] : [];
  });
  const corridor = materialOf();
  if (!corridor) return covers;
  // The corridors are whatever no room covers, split into as few rectangles as come easily.
  const cells = planCells(rooms);
  const [nx, nz] = [PLAN_W * 2, PLAN_D * 2];
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    if (cells[z * nx + x] !== -1) continue;
    let [x1, z1] = [x, z + 1];
    while (x1 < nx && cells[z * nx + x1] === -1) x1++;
    while (z1 < nz && cells.subarray(z1 * nx + x, z1 * nx + x1).every(cell => cell === -1)) z1++;
    for (let row = z; row < z1; row++) cells.fill(-2, row * nx + x, row * nx + x1);
    covers.push(cover(`hall-${x / 2}-${z / 2}`, corridor, x / 2, z / 2, x1 / 2, z1 / 2));
  }
  return covers;
}
