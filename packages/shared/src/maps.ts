import { MAX_PLAYERS } from './contracts.js';
import { OFFICE_MAP } from './office-map.js';
import type { Box, MapDefinition, Vec3 } from './contracts.js';

const position = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Box =>
  ({ id, center: position(x, y, z), size: position(w, h, d), color });

export const ORIGINAL_PRACTICE_MAP: MapDefinition = {
  id: 'practice-yard',
  name: 'Practice Yard',
  solids: [
    box('floor', 0, -0.3, 0, 32, 0.6, 28, '#445249'),
    box('north-wall', 0, 1.25, -13.7, 32, 2.5, 0.6, '#66786a'),
    box('south-wall', 0, 1.25, 13.7, 32, 2.5, 0.6, '#66786a'),
    box('west-wall', -15.7, 1.25, 0, 0.6, 2.5, 26.8, '#66786a'),
    box('east-wall', 15.7, 1.25, 0, 0.6, 2.5, 26.8, '#66786a'),
    box('training-wall', -5, 1.25, -1, 4.6, 2.5, 0.7, '#bb704c'),
    box('west-crate', -10, 0.8, 3, 3.2, 1.6, 2.8, '#84714e'),
    box('west-stack', -10.3, 1.97, 3.2, 2, 0.75, 1.65, '#a08759'),
    box('corner-crate', -10.5, 1.1, -8, 4.6, 2.2, 2.1, '#607c72'),
    box('center-crate', 0, 1, -4, 2.6, 2, 3.2, '#938260'),
    box('east-divider', 10.75, 0.65, 4.1, 0.75, 1.3, 4.8, '#a37f53'),
    box('canopy-block', 8.3, 1.4, -10.2, 7.8, 2.8, 2.2, '#47766e'),
    ...Array.from({ length: 8 }, (_, i) => {
      const height = (i + 1) * 0.18;
      return box(`step-${i + 1}`, 6, height / 2, 4.4 - i * 0.72, 3.8, height, 0.72, '#8f9c82');
    }),
    box('upper-deck', 6, 0.72, -3.78, 5.3, 1.44, 6.28, '#718e7d'),
  ],
  spawns: [
    position(-5, 0.06, 7), position(-2.7, 0.06, 7), position(-0.4, 0.06, 7),
    position(1.9, 0.06, 7), position(4.2, 0.06, 7), position(6, 0.06, 7),
  ],
  interactions: [
    { id: 'yard-beacon', label: 'Training beacon', position: position(-5, 0.85, 3.6), kind: 'toggle' },
  ],
};

export function validateMap(map: MapDefinition): string[] {
  const errors: string[] = [];
  const finite = (v: Vec3) => [v.x, v.y, v.z].every(Number.isFinite);
  const ids = [...map.solids, ...map.interactions].map(({ id }) => id);
  if (!map.id || !map.name) errors.push('Map needs a stable ID and a name.');
  if (map.spawns.length < MAX_PLAYERS || map.spawns.some(spawn => !finite(spawn))) {
    errors.push(`Provide at least ${MAX_PLAYERS} finite spawn points.`);
  }
  if (new Set(ids).size !== ids.length || ids.some(id => !id)) errors.push('Object IDs must be unique and nonempty.');
  for (const { id, center, size, color } of map.solids) {
    if (!finite(center) || !finite(size) || Math.min(size.x, size.y, size.z) <= 0 ||
        !/^#[0-9a-f]{6}$/i.test(color)) errors.push(`Invalid box: ${id}`);
    for (const spawn of map.spawns) {
      if (Math.abs(spawn.x - center.x) < size.x / 2 + 0.31 &&
          Math.abs(spawn.z - center.z) < size.z / 2 + 0.31 &&
          spawn.y < center.y + size.y / 2 && spawn.y + 1.72 > center.y - size.y / 2) {
        errors.push(`Spawn intersects box: ${id}`);
        break;
      }
    }
  }
  if (map.interactions.some(point => !finite(point.position) || !point.label)) {
    errors.push('Interaction points need a finite position and label.');
  }
  return errors;
}

export { OFFICE_MAP as PRACTICE_MAP };
