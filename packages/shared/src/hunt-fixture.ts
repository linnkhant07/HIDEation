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
    solid('jail-back', 5, 1, 4.15, 2.45, 2, 0.18),
    solid('jail-side-a', 3.8, 1, 3.2, 0.18, 2, 1.9),
    solid('jail-side-b', 6.2, 1, 3.2, 0.18, 2, 1.9),
    solid('cover', -6, 1, -4, 2, 2, 3),
    solid('cell-monitor-desk', 5.6, 0.375, 3.85, 1, 0.75, 0.4),
  ],
  spawns: [-3, -2, -1, 0, 1, 2].map(x => at(x, 0.05, 0)),
  interactions: [],
  depth: {
    stations: [
      { id: 'word-desk', game: 'word', position: at(-2, 1, 1) },
      { id: 'mine-desk', game: 'mines', position: at(2, 1, 1) },
    ],
    cameras: [
      { id: 'yard-camera', label: 'Yard', position: at(1, 5, 8), lookAt: at(0, 0, 0) },
      { id: 'jail-camera', label: 'Jail', position: at(8, 5, 6), lookAt: at(5, 0, 3) },
    ],
    monitors: [{ id: 'cell-monitor', label: 'Cell monitor', position: at(5.6, 1.15, 3.75), facing: { x: 0, z: -1 } }],
  },
  // The cell's open front: jailed players stay inside.
  barriers: [solid('cell-front', 5, 1, 2.2, 2.4, 2, 0.1)],
  seekerSpawns: [-3, -4, -5, -6, -2].map(x => at(x, 0.05, 4)),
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
