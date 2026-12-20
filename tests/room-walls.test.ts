import { expect, it } from 'vitest';
import { CEILING_H, DOOR_HEIGHT, OFFICE_MAP, ROOM_SHELLS } from '@hop/shared';
import type { Box, Vec3 } from '@hop/shared';

const solids = OFFICE_MAP.solids;
const holds = ({ center, size }: Box, p: Vec3) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - center[axis]) <= size[axis] / 2 + 1e-6);
const at = (p: Vec3) => solids.find(solid => holds(solid, p));
// Rooms that are meant to be open above their walls. Add a room here only when that is part of its design.
const OPEN_ABOVE: string[] = [];
const WALL_T = 0.4;
const steps = (from: number, to: number, step: number) => {
  const count = Math.ceil((to - from) / step);
  return Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
};

it('knows every room in the tower, and only the planned ones are open above their walls', () => {
  expect(ROOM_SHELLS.map(room => room.id).sort()).toEqual(['jail', 'locker-room',
    ...[101, 102, 103, 104, 201, 202, 203, 204, 301, 302, 303, 304].map(n => `r${n}`)].sort());
  expect(ROOM_SHELLS.filter(room => room.height !== CEILING_H).map(room => room.id)).toEqual(OPEN_ABOVE);
});

it.each(ROOM_SHELLS.filter(room => !OPEN_ABOVE.includes(room.id)))(
  'encloses $id from floor to ceiling, with gaps only at its doors', ({ cx, cz, w, d, floor }) => {
    const gaps: Vec3[] = [];
    const doors = OFFICE_MAP.doors!;
    const check = (x: number, z: number) => {
      const doorway = doors.some(door => Math.abs(door.center.y - 1 - floor) < 0.01 &&
        Math.hypot(door.center.x - x, door.center.z - z) < door.width / 2 + 0.2);
      // From just above the floor (or the door) into the slab above, so a wall that stops short always shows.
      for (const y of steps(doorway ? DOOR_HEIGHT + 0.01 : 0.01, CEILING_H + 0.05, 0.1)) {
        if (!at({ x, y: floor + y, z })) gaps.push({ x, y, z });
      }
    };
    // Along the outer face, the middle and the inner face of every wall, corners included.
    for (const off of [-WALL_T / 2 + 0.01, 0, WALL_T / 2 - 0.01]) {
      const [hw, hd] = [w / 2 + off, d / 2 + off];
      for (const x of steps(cx - hw, cx + hw, 0.1)) { check(x, cz - hd); check(x, cz + hd); }
      for (const z of steps(cz - hd, cz + hd, 0.1)) { check(cx - hw, z); check(cx + hw, z); }
    }
    expect(gaps).toEqual([]);
    // A ceiling over the whole room.
    for (const x of steps(cx - w / 2, cx + w / 2, 0.5)) for (const z of steps(cz - d / 2, cz + d / 2, 0.5)) {
      expect(at({ x, y: floor + CEILING_H + 0.05, z }), `${x}, ${z}`).toBeDefined();
    }
  });

it('has no wall overlapping another, or running into a floor or ceiling', () => {
  const ids = ROOM_SHELLS.flatMap(room => ['n', 's', 'e', 'w'].map(side => `${room.id}-${side}-`));
  const walls = solids.filter(solid => ids.some(id => solid.id.startsWith(id)));
  const others = solids.filter(solid => walls.includes(solid) || /^(floor|f\d-slab|roof|outer|elevator|stair)/.test(solid.id));
  const overlaps = walls.flatMap(wall => others.filter(other => other !== wall &&
    (['x', 'y', 'z'] as const).every(axis =>
      Math.abs(wall.center[axis] - other.center[axis]) < (wall.size[axis] + other.size[axis]) / 2 - 1e-6))
    .map(other => `${wall.id} / ${other.id}`));
  expect(overlaps).toEqual([]);
});

it('covers floor 3 with a roof that meets the outer walls and the elevator shafts', () => {
  for (const x of steps(-19.5, 19.5, 0.5)) for (const z of steps(-14.5, 14.5, 0.5)) {
    expect(at({ x, y: 11.45, z }), `${x}, ${z}`).toBeDefined();
  }
});
