import type { Box, Vec3 } from './contracts.js';
import type { HuntMap } from './hunt.js';

const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const solid = (id: string, x: number, y: number, z: number, w: number, h: number, d: number): Box =>
  ({ id, center: at(x, y, z), size: at(w, h, d), color: '#929b8a' });

export const HUNT_FIXTURE: HuntMap = {
  id: 'hunt-fixture',
  name: 'Hunt Fixture',
  solids: [
    solid('ground', 0, -0.25, 0, 24, 0.5, 20),
    solid('north', 0, 1, -9.8, 24, 2, 0.4),
    solid('south', 0, 1, 9.8, 24, 2, 0.4),
    solid('west', -11.8, 1, 0, 0.4, 2, 19.2),
    solid('east', 11.8, 1, 0, 0.4, 2, 19.2),
    solid('cover', -6, 1, -4, 2, 2, 3),
  ],
  spawns: [-3, -2, -1, 0, 1, 2].map(x => at(x, 0.05, 0)),
  interactions: [],
  seekerSpawns: [-3, -4, -5, -6].map(x => at(x, 0.05, 4)),
  jailSpawn: at(5, 0.05, 3),
  rescue: at(5, 1, 1.8),
  release: at(5, 0.05, 0),
  locker: at(3, 1, 0),
  itemSpawns: [-3, -2, -1, 0, 1, 2].map((x, index) => ({ id: `pass-${index + 1}`, position: at(x, 1, -1) })),
  exits: [
    { id: 'east', position: at(8, 1, 0) },
    { id: 'west', position: at(-8, 1, 0) },
    { id: 'south', position: at(0, 1, 7) },
  ],
};
