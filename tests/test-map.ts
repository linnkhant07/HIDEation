import { MAX_PLAYERS } from '@hop/shared';
import type { Box, InteractionPoint, MapDefinition } from '@hop/shared';

const color = '#ffffff';
const ground: Box = { id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color };

export const WALL: Box = {
  id: 'wall', center: { x: 0, y: 1, z: -1 }, size: { x: 3, y: 2, z: 0.5 }, color,
};
export const SWITCH: InteractionPoint = {
  id: 'switch', label: 'Test switch', position: { x: 0, y: 1, z: 2 }, kind: 'toggle',
};
export const TEST_MAP: MapDefinition = {
  id: 'test-world',
  name: 'Test world',
  solids: [ground, WALL],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0.05, z: 6 })),
  interactions: [SWITCH],
};
