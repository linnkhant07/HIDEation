// The Office Tower from above its south-east corner, as the main menu shows it. Drawn by this page only for
// `pnpm menu-picture`, which saves it to public/menu-tower.jpg; the menu shows that picture, since the tower takes seconds
// to build.
import { TOWER_MAP } from '@hop/shared';
import type { CameraAnchor, HuntMap } from '@hop/shared';
import { createYard } from './yard';

// Plan coordinates (0–60 by 0–40), as the floor plans give them.
const p = (x: number, y: number, z: number) => ({ x: x - 30, y, z: z - 20 });
export const MENU_VIEW: CameraAnchor = { id: 'menu', label: 'Menu', position: p(95, 38, 98), lookAt: p(30, 6, 24), fov: 45 };

const map: HuntMap = { ...TOWER_MAP, depth: { ...TOWER_MAP.depth!, cameras: [...TOWER_MAP.depth!.cameras, MENU_VIEW] } };
// Every storey is drawn: from this high above the roof, the roof's things would otherwise count as another floor.
const yard = createYard(document.getElementById('host')!, map, { everything: true });
let last = performance.now();
let frames = 0;
const frame = (now: number) => {
  yard.render([], '', 0, 0, new Set(), (now - last) / 1000, MENU_VIEW);
  last = now;
  // A few frames settle the windows' views and the city's pictures.
  if (++frames === 20) document.body.dataset.ready = '';
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
