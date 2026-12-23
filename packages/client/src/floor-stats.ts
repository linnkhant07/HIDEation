// Draws Office Building rooms from fixed views, for `pnpm floor-stats`, which counts draw calls and triangles in each view
// and saves a picture of it. `?floor=N` picks the floor; `?open=1` opens every other drawer and cabinet door, with an
// envelope or box in some, as players would leave them.
import { TOWER_MAP, floorY } from '@hop/shared';
import type { CameraAnchor } from '@hop/shared';
import { createYard } from './yard';

const params = new URLSearchParams(location.search);
const floor = Number(params.get('floor') ?? 1);
// Plan coordinates (0–60 by 0–40) at standing eye height on the floor.
const view = (id: string, from: [number, number], to: [number, number], fov = 70): CameraAnchor => ({
  id, label: id, fov,
  position: { x: from[0] - 30, y: floorY(floor) + 1.65, z: from[1] - 20 },
  lookAt: { x: to[0] - 30, y: floorY(floor) + 0.8, z: to[1] - 20 },
});
// One list per floor; floors without one yet fall back to floor 1's.
const VIEWS: Record<number, CameraAnchor[]> = {
  1: [
    view('admin-office', [16.2, 6.4], [4, 2]),
    view('staff-room', [6.4, 9], [0.6, 13.5]),
    view('deputy-office', [52, 6.5], [57.5, 1.5]),
    view('hr-office', [3.4, 26.4], [7, 29.6]),
    view('finance-office', [7.4, 34], [1.5, 37.5]),
    view('accounts', [50, 27.6], [56, 23]),
    view('reception', [30, 31], [30, 37]),
    view('goods-store', [47.5, 16.6], [45, 11.5]),
  ],
};
export const FLOOR_VIEWS = VIEWS[floor] ?? VIEWS[1];

const map = { ...TOWER_MAP, depth: { ...TOWER_MAP.depth!, cameras: [...TOWER_MAP.depth!.cameras, ...FLOOR_VIEWS] } };
const yard = createYard(document.getElementById('host')!, map);
if (params.get('open')) {
  // Loosely typed, so this page also builds on a checkout from before drawers, to measure it.
  const sync = (yard as { syncStorage?: (open: Map<string, { open: boolean; item: string }>, instant: boolean) => void }).syncStorage;
  const specs = (map as { storage?: readonly { id: string }[] }).storage ?? [];
  sync?.(new Map(specs.map((spec, i) =>
    [spec.id, { open: i % 2 === 0, item: i % 4 ? '' : spec.id.includes('desk') ? 'envelope' : 'small-package' }])), true);
}

let index = 0;
let last = performance.now();
const stats = window as unknown as { hopView: (i: number) => void; hopViews: string[] };
stats.hopViews = FLOOR_VIEWS.map(entry => entry.id);
stats.hopView = (i: number) => { index = i; };
const frame = (now: number) => {
  yard.render([], '', 0, 0, new Set(), (now - last) / 1000, FLOOR_VIEWS[index]);
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
document.body.dataset.ready = '';
