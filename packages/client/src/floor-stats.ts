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
// One list per level; 6 is the rooftop.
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
  2: [
    view('open-north', [19, 8], [5, 2]),
    view('filing', [5.2, 10.6], [3, 17]),
    view('print-hub', [24.5, 12], [26, 2]),
    view('breakout', [47.5, 9], [49.2, 0.5]),
    view('manager', [53, 5.8], [58.5, 2.6]),
    view('cubicle-hall', [15.8, 22.9], [10, 29]),
    view('break-kitchen', [6.6, 33], [0.5, 36.5]),
    view('sales', [9.2, 38.8], [19, 34]),
    view('records', [50.4, 34.6], [59.5, 34.4]),
    view('streets', [25.5, 28.5], [28, 14]),
  ],
  3: [
    view('director', [11.4, 8.8], [5, 2]),
    view('law-library', [26.3, 8.9], [21.5, 2]),
    view('exec-lounge', [9, 11.4], [16.4, 13]),
    view('conference', [49.5, 2.4], [45, 6.4]),
    view('partner-1', [44, 14.2], [50, 8.5]),
    view('boardroom', [22.6, 31], [33, 26]),
    view('pantry', [31, 33.6], [35.4, 39.5]),
    view('guest', [53.5, 28.6], [55, 22]),
    view('waiting', [20.8, 35.8], [16, 39.5]),
    view('gallery', [18.5, 13.8], [31, 12.2]),
  ],
  4: [
    view('equipment', [8.3, 6], [2, 3]),
    view('help-desk', [23, 9], [25.6, 2]),
    view('development', [44.4, 4.6], [54, 1.5]),
    view('test-lab', [46.2, 12.4], [48, 7]),
    view('break-room', [52.4, 14.2], [59, 7]),
    view('ops-control', [21.8, 16.5], [30, 17]),
    view('server-hall', [20.6, 29.6], [17.6, 26.4]),
    view('workshop', [8, 30.6], [4, 25]),
    view('air-plant', [11.3, 37.2], [4, 34.8]),
    view('network-lab', [37.6, 27.4], [35.2, 30.5]),
  ],
  5: [
    view('music', [8.2, 6], [3, 2.6]),
    view('craft-workshop', [9.8, 6.2], [14, 3]),
    view('photo', [26.2, 8.6], [21, 1]),
    view('staff-lounge', [55.6, 5.4], [58, 9.1]),
    view('games', [52.8, 12], [58, 14.8]),
    view('garden', [32.2, 20], [42, 18.5]),
    view('kitchen', [7.2, 28.4], [1.6, 24]),
    view('cafeteria', [1.2, 32], [12, 34]),
    view('large-meeting', [23.4, 33], [29, 38]),
    view('store-5', [41, 35.2], [47, 33.4]),
  ],
  6: [
    view('lift-lobby', [26.8, 6.4], [32, 4]),
    view('canopy', [30, 14], [26, 7.6]),
    view('plant-yard', [10.6, 13.6], [13.6, 10.6]),
    view('vents', [17.3, 20], [14.6, 15.8]),
    view('water-tanks', [51, 11.4], [48, 6.3]),
    view('pump-shelter', [54.4, 13.6], [52, 9.8]),
    view('comms', [44.6, 20.9], [48.5, 18]),
    view('shed', [10.8, 30.2], [6, 36.4]),
    view('crane', [13.2, 34.6], [17.5, 38.6]),
    view('garden', [30, 28.6], [30.2, 33.4]),
    view('garden-box', [25, 31.6], [23.2, 28.4]),
    view('solar', [42.4, 30], [50, 32.6]),
    view('plaza', [42.6, 23], [28, 16]),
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
