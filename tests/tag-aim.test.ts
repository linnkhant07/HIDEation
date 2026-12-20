import { expect, it } from 'vitest';
import { workstation } from '@hop/shared';
import type { Box, MapDefinition, Vec3 } from '@hop/shared';
import { createAimWorld } from '../packages/client/src/aim.js';
import type { PlayerBody } from '../packages/client/src/aim.js';
import { firstPersonPose } from '../packages/client/src/camera.js';

const { desk, solids } = workstation({ id: 'desk', label: 'Desk', x: 10, floor: 0, z: 0, width: 2, depth: 1, facing: 1 });
const world = (extra: Box[] = []) => {
  const map: MapDefinition = { id: 'tag-aim', name: 'Tag aim', solids: [...solids, ...extra], spawns: [], interactions: [] };
  const aim = createAimWorld(map);
  aim.sync(new Map());
  return aim;
};
const seeker: Vec3 = { x: 0, y: 0, z: 1.3 };
const hider: PlayerBody = { id: 'hider', feet: { x: 0, y: 0, z: 0 }, height: 1 };

it('puts a hider under the center dot only when the seeker aims at them', () => {
  const aim = world();
  const seen = (yaw: number, bodies: PlayerBody[] = [hider], pitch = 0.34) => {
    const { eye, target } = firstPersonPose(seeker, yaw, pitch);
    return aim.players(eye, target, bodies);
  };
  expect(seen(0)).toEqual(['hider']);
  expect(seen(0, [hider], 0)).toEqual(['hider']);
  for (const off of [-0.8, 0.8, Math.PI / 2, -Math.PI / 2]) expect(seen(off), `${off} off`).toEqual([]);
  // Everyone under the dot, nearest first.
  const behind = { ...hider, id: 'behind', feet: { x: 0, y: 0, z: -0.5 } };
  expect(seen(0, [behind, hider], 0)[0]).toBe('hider');
});

it('aims over a sneaking hider, and not through a wall', () => {
  const { eye, target } = firstPersonPose(seeker, 0, 0);
  expect(world().players(eye, target, [hider])).toEqual(['hider']);
  expect(world().players(eye, target, [{ ...hider, height: 0.77 }])).toEqual([]);
  const wall: Box = { id: 'wall', center: { x: 0, y: 1, z: 0.6 }, size: { x: 2, y: 2, z: 0.1 }, color: '#888888' };
  expect(world([wall]).players(eye, target, [hider])).toEqual([]);
});

it('aims at a hider lying under a desk from the open side, not through the desk', () => {
  const body: PlayerBody = { id: 'under', feet: { x: 9.56, y: 0, z: 0 }, height: 1, desk };
  const look = (feet: Vec3, yaw: number, pitch: number) => {
    const { eye, target } = firstPersonPose(feet, yaw, pitch);
    return world().players(eye, target, [body]);
  };
  expect(look({ x: 9.4, y: 0, z: 1.2 }, 0, 0.95)).toEqual(['under']);
  expect(look({ x: 9.4, y: 0, z: -1.2 }, Math.PI, 0.95)).toEqual([]);
});
