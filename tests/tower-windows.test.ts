import { describe, expect, it } from 'vitest';
import type { Box, Vec3 } from '../packages/shared/src/contracts.js';
import { TOWER_MAP, TOWER_PLANS } from '../packages/shared/src/tower/index.js';
import { PLAN_D, PLAN_W, ROOM_H, floorY } from '../packages/shared/src/tower/build.js';
import { REVEAL, outerWindows, windowOpening } from '../packages/shared/src/tower/windows.js';

const holds = ({ center, size }: Box, p: Vec3, margin = 0) =>
  Math.abs(p.x - center.x) <= size.x / 2 + margin && Math.abs(p.y - center.y) <= size.y / 2 + margin && Math.abs(p.z - center.z) <= size.z / 2 + margin;
const overlap = (a: Box, b: Box, margin: number) =>
  (['x', 'y', 'z'] as const).every(k => Math.abs(a.center[k] - b.center[k]) < (a.size[k] + b.size[k]) / 2 - margin);
const solid = (p: Vec3) => TOWER_MAP.solids.some(box => holds(box, p));

// A point on an outer wall: `u` along it in plan coordinates, `y` up, `d` into the wall from its inner face.
const onWall = (side: string, u: number, y: number, d: number): Vec3 => ({
  n: { x: u - PLAN_W / 2, y, z: -PLAN_D / 2 - d }, s: { x: u - PLAN_W / 2, y, z: PLAN_D / 2 + d },
  w: { x: -PLAN_W / 2 - d, y, z: u - PLAN_D / 2 }, e: { x: PLAN_W / 2 + d, y, z: u - PLAN_D / 2 },
}[side]!);

describe('the outside windows of the Office Building', () => {
  const windows = TOWER_PLANS.flatMap((rooms, index) => outerWindows(rooms).map(window => ({ ...window, floor: index + 1 })));
  const openings = windows.map(window => ({ ...window, box: windowOpening(window.floor, window) }));

  it('sets every pane at the back of an opening in the wall, with the wall whole behind it', () => {
    expect(windows.length).toBeGreaterThan(150);
    const panes = TOWER_MAP.decor!.filter(box => box.look === 'glow' && /^f\d+-window-.+-[nsew]\d+$/.test(box.id));
    expect(panes.map(pane => pane.id).sort()).toEqual(windows.map(({ id, floor }) => `f${floor}-${id}`).sort());
    for (const { box, id, floor } of openings) {
      const blocking = TOWER_MAP.solids.filter(other => overlap(box, other, 0.001)).map(other => other.id);
      expect(blocking, `f${floor}-${id}`).toEqual([]);
      const pane = panes.find(other => other.id === `f${floor}-${id}`)!;
      expect(overlap(box, pane, 0.001), `f${floor}-${id} pane in its opening`).toBe(true);
    }
    for (const { side, along, floor } of windows) {
      for (const d of [REVEAL + 0.05, 0.55]) expect(solid(onWall(side, along, floorY(floor) + 1.8, d))).toBe(true);
    }
  });

  it('keeps the walls solid everywhere but the openings, and the outside of the tower whole', () => {
    const gaps: string[] = [];
    for (const side of ['n', 's', 'w', 'e']) {
      const length = side === 'n' || side === 's' ? PLAN_W : PLAN_D;
      for (let u = 0.13; u < length; u += 0.5) for (let y = -0.3; y < floorY(5) + ROOM_H + 0.5; y += 0.25) {
        const open = openings.some(({ side: s, box }) => s === side && holds(box, onWall(side, u, y, 0.15)));
        if (solid(onWall(side, u, y, 0.15)) === open) gaps.push(`${side} ${u} ${y} inner`);
        if (!solid(onWall(side, u, y, 0.45))) gaps.push(`${side} ${u} ${y} outer`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it('leaves nothing else in an opening, and nothing hung or painted over one', () => {
    const own = (id: string, window: string) => id === window || id.startsWith(`${window}-`);
    // Only what is near an outer wall can be in an opening.
    const near = ({ x, z }: Vec3) => Math.abs(x) > PLAN_W / 2 - 1.5 || Math.abs(z) > PLAN_D / 2 - 1.5;
    const decor = TOWER_MAP.decor!.filter(box => near(box.center));
    const walls = TOWER_MAP.walls!.filter(wall => near(wall.center));
    for (const { box, id, floor, side } of openings) {
      const window = `f${floor}-${id}`;
      const space = { ...box, size: { x: box.size.x - 0.002, y: box.size.y - 0.002, z: box.size.z - 0.002 } };
      // Reaching a little into the room, for anything hung over the opening.
      const deep = side === 'n' || side === 's' ? 'z' : 'x';
      const front = { ...space, size: { ...space.size, [deep]: space.size[deep] + 0.04 } };
      // Furniture may stand in front of a window, but nothing may hang flat on the wall over one.
      expect(decor.filter(other => !own(other.id, window) && other.size[deep] < 0.2 && overlap(front, other, 0)).map(other => other.id), window).toEqual([]);
      for (const wall of walls) {
        const flat = { id: wall.id, color: '', center: wall.center, size: wall.facing.x ? { x: 0.01, y: wall.height, z: wall.width } : { x: wall.width, y: wall.height, z: 0.01 } };
        expect(overlap(front, flat, 0.001), `${window} / ${wall.id}`).toBe(false);
      }
      for (const sign of TOWER_MAP.signs!) if (!own(sign.id, window)) expect(holds(front, sign.position), `${window} / ${sign.id}`).toBe(false);
      for (const picture of TOWER_MAP.pictures!) expect(holds(front, picture.position, 0.1), `${window} / ${picture.id}`).toBe(false);
    }
  });
});
