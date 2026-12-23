// The pictures of the maps on the menu's map screen: both from above their south-east
// corner. Drawn by this page only for `pnpm menu-picture`, which saves them to public/.
import { OFFICE_HUNT_MAP, TOWER_MAP } from '@hop/shared';
import type { CameraAnchor, HuntMap } from '@hop/shared';
import { createYard } from './yard';

// Plan coordinates (0–60 by 0–40), as the floor plans give them.
const p = (x: number, y: number, z: number) => ({ x: x - 30, y, z: z - 20 });
const test = new URLSearchParams(location.search).has('test');
const base = test ? OFFICE_HUNT_MAP : TOWER_MAP;
const view: CameraAnchor = {
  id: 'menu', label: 'Menu',
  ...(test ? { position: { x: 37.5, y: 22.5, z: 42.5 }, lookAt: { x: 0, y: 4, z: 0 }, fov: 45 } : { position: p(95, 38, 98), lookAt: p(30, 6, 24), fov: 45 }),
};

// The Test Map has no windows and nothing round it. It stands on a lawn with its roof off and its two near walls cut down to
// the top floor, so that the rooms show. The outer walls are a little thicker than the floors that end in them.
const lawn = { id: 'menu-lawn', center: { x: 0, y: -0.95, z: 0 }, size: { x: 400, y: 0.3, z: 400 }, color: '#8fb060' };
const opened = () => [lawn, ...base.solids.filter(({ id }) => !id.startsWith('roof')).map(box => {
  if (!box.id.startsWith('outer-')) return box;
  const { center, size } = box, high = ['outer-south', 'outer-east'].includes(box.id) ? 8.4 : size.y;
  return { ...box, center: { ...center, y: high / 2 }, size: { x: size.x + 0.06, y: high, z: size.z + 0.06 } };
})];
const map: HuntMap = { ...base, solids: test ? opened() : base.solids, depth: { ...base.depth!, cameras: [...base.depth!.cameras, view] } };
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
