// The pictures of the maps on the menu's map screen: the Office Tower from above its south-east corner, and the Test Map's second
// floor. Drawn by this page only for `pnpm menu-picture`, which saves them to public/.
import { OFFICE_HUNT_MAP, TOWER_MAP } from '@hop/shared';
import type { CameraAnchor, HuntMap } from '@hop/shared';
import { createYard } from './yard';

// Plan coordinates (0–60 by 0–40), as the floor plans give them.
const p = (x: number, y: number, z: number) => ({ x: x - 30, y, z: z - 20 });
const test = new URLSearchParams(location.search).has('test');
const base = test ? OFFICE_HUNT_MAP : TOWER_MAP;
const view: CameraAnchor = {
  id: 'menu', label: 'Menu',
  ...(test ? { position: { x: 13, y: 7, z: -4.3 }, lookAt: { x: -3, y: 2.6, z: 5 }, fov: 48 } : { position: p(95, 38, 98), lookAt: p(30, 6, 24), fov: 45 }),
};

const map: HuntMap = { ...base, depth: { ...base.depth!, cameras: [...base.depth!.cameras, view] } };
// Every storey is drawn: from this high above the roof, the roof's things would otherwise count as another floor.
const yard = createYard(document.getElementById('host')!, map, { everything: true });
let last = performance.now();
let frames = 0;
const frame = (now: number) => {
  yard.render([], '', 0, 0, new Set(), (now - last) / 1000, view);
  last = now;
  // A few frames settle the windows' views and the city's pictures.
  if (++frames === 20) document.body.dataset.ready = '';
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
