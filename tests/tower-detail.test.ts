import { describe, expect, it } from 'vitest';
import { TOWER_MAP, storagePose, storageRight } from '@hop/shared';
import { STOREY_H } from '../packages/shared/src/tower/build.js';
import type { Box } from '@hop/shared';

// Two faces in the same plane, facing the same way and in different colours, flicker as the view moves: the depth
// test cannot tell which is in front. Every detail on a piece of furniture stands a few millimetres proud instead.
type Piece = Pick<Box, 'id' | 'center' | 'size' | 'color'>;
const FURNITURE = /^(f\d+-(?:workbench|toolchest|rack|vending|arcade|comms|gardenbox|armchair|bins|shelves|desk|plant|planter|filing|sideboard|kitchen|fridge|cupboard|bookcase|copier|cooler|sofa|crate|board)-\d+)/;
const AXES = ['x', 'y', 'z'] as const;

function sharedFaces(pieces: readonly Piece[], around: readonly Piece[]) {
  const found: string[] = [];
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const [a, b] = [pieces[i], pieces[j]];
    if (a.color === b.color) continue;
    for (const axis of AXES) for (const side of [-1, 1]) {
      const plane = a.center[axis] + side * a.size[axis] / 2;
      if (Math.abs(plane - (b.center[axis] + side * b.size[axis] / 2)) > 0.0005) continue;
      // A bottom on a floor is never seen.
      if (axis === 'y' && side < 0 && Math.abs(plane - Math.round(plane / STOREY_H) * STOREY_H) < 0.01) continue;
      const others = AXES.filter(other => other !== axis);
      const span = others.map(other => [
        Math.max(a.center[other] - a.size[other] / 2, b.center[other] - b.size[other] / 2),
        Math.min(a.center[other] + a.size[other] / 2, b.center[other] + b.size[other] / 2),
      ]);
      if (span.some(([low, high]) => high - low <= 0.001)) continue;
      // Nor is a face that rests against, or is buried in, another part or the wall behind: a cushion's bottom on the
      // seat, the soil's bottom inside the pot, a whiteboard's back.
      const hidden = [...pieces, ...around].some(c => c !== a && c !== b
        && others.every((other, k) => c.center[other] - c.size[other] / 2 <= span[k][0] + 0.0005
          && c.center[other] + c.size[other] / 2 >= span[k][1] - 0.0005)
        && (side < 0
          ? c.center[axis] - c.size[axis] / 2 < plane - 0.0005 && c.center[axis] + c.size[axis] / 2 >= plane - 0.0005
          : c.center[axis] + c.size[axis] / 2 > plane + 0.0005 && c.center[axis] - c.size[axis] / 2 <= plane + 0.0005));
      if (!hidden) found.push(`${a.id} and ${b.id} (${side < 0 ? '-' : '+'}${axis})`);
    }
  }
  return found;
}

describe('furniture detail in the Office Building', () => {
  it('has no two faces of one piece of furniture in the same plane, shut drawers and doors included', () => {
    const groups = new Map<string, Piece[]>();
    for (const box of [...TOWER_MAP.solids, ...TOWER_MAP.decor ?? []]) {
      const key = FURNITURE.exec(box.id)?.[1];
      if (key) groups.set(key, [...groups.get(key) ?? [], box]);
    }
    for (const spec of TOWER_MAP.storage ?? []) {
      const key = FURNITURE.exec(spec.desk ?? spec.id)?.[1];
      if (!key) continue;
      const pose = storagePose(spec, 0);
      const right = storageRight(spec);
      const f = spec.facing;
      const size = {
        x: Math.abs(right.x) * pose.size.x + Math.abs(f.x) * pose.size.z,
        y: pose.size.y,
        z: Math.abs(right.z) * pose.size.x + Math.abs(f.z) * pose.size.z,
      };
      groups.get(key)?.push({ id: spec.id, center: pose.center, size, color: spec.panel.color + '-panel' });
    }
    expect(groups.size).toBeGreaterThan(100);
    const building = [...TOWER_MAP.solids, ...TOWER_MAP.decor ?? []].filter(box => !FURNITURE.test(box.id));
    const found = [...groups.values()].flatMap(pieces => {
      const low = AXES.map(axis => Math.min(...pieces.map(p => p.center[axis] - p.size[axis] / 2)) - 0.01);
      const high = AXES.map(axis => Math.max(...pieces.map(p => p.center[axis] + p.size[axis] / 2)) + 0.01);
      const around = building.filter(box => AXES.every((axis, k) =>
        box.center[axis] - box.size[axis] / 2 < high[k] && box.center[axis] + box.size[axis] / 2 > low[k]));
      return sharedFaces(pieces, around);
    });
    expect(found.slice(0, 20)).toEqual([]);
  });
});
