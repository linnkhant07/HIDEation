import { describe, expect, it } from 'vitest';
import { OFFICE_MAP, TOWER_MAP } from '@hop/shared';
import type { Box, MapDefinition, Vec3 } from '@hop/shared';

const GAP = 0.006;
const touch = (a: Box, b: Box) => (['x', 'y', 'z'] as const).every(axis => Math.abs(a.center[axis] - b.center[axis]) <= (a.size[axis] + b.size[axis]) / 2 + GAP);
const holds = ({ center, size }: Box, p: Vec3) => (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - center[axis]) <= size[axis] / 2 + 1e-6);

// Each map's building: walls, floors, ceilings, stairs and shafts. Everything else has to touch them, or touch something
// that does.
const MAPS: [string, MapDefinition, RegExp][] = [
  ['Office Tower', TOWER_MAP, /^(f\d-(wall|over)-|ground|slab|roof|outer|stairs|elevator)/],
  ['Office Tower Test Map', OFFICE_MAP, /^(floor-1|f\d-slab|roof|outer|wall|.*-wall|.*shaft|stair-)/i],
];

describe.each(MAPS)('%s', (_, map, building) => {
  it('lets nothing float: every object touches something that leads back to a wall, floor or ceiling', () => {
    const fixed = (box: Box) => box.look !== 'glass' && building.test(box.id);
    const everything = [...map.solids, ...map.decor ?? []];
    const reached = everything.filter(fixed);
    let loose = everything.filter(box => !fixed(box));
    for (let i = 0; i < reached.length && loose.length; i++) {
      const rest: Box[] = [];
      for (const box of loose) (touch(reached[i], box) ? reached : rest).push(box);
      loose = rest;
    }
    expect(reached.length).toBeGreaterThan(50);
    expect(loose.map(box => box.id)).toEqual([]);
  // It walks every object in the building, which takes a few seconds while other tests run.
  }, 30_000);

  it('puts every sign on a board, and hangs every camera from the ceiling', () => {
    // Signs are flat pictures: each lies on a board, which is one of the objects checked above. A plain one, only its
    // words, is painted on a solid wall, 2 cm off its face.
    for (const { id, position, facing, width, height, plain } of map.signs ?? []) for (const u of [-0.49, 0, 0.49]) for (const v of [-0.49, 0.49]) {
      const back = plain ? 0.03 : 0.01;
      const behind = { x: position.x - facing.x * back + facing.z * u * width, y: position.y + v * height, z: position.z - facing.z * back + facing.x * u * width };
      expect((plain ? map.solids : map.decor!).some(box => holds(box, behind)), id).toBe(true);
    }
    for (const { id } of map.depth!.cameras) expect(map.decor!.some(box => box.id === `${id}-rod`), id).toBe(true);
  });
});
