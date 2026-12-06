import type { Box, MapDefinition, Vec3 } from './contracts.js';

const position = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Box =>
  ({ id, center: position(x, y, z), size: position(w, h, d), color });

export const OFFICE_MAP: MapDefinition = {
  id: 'office-tower',
  name: 'Office Tower',
  solids: [
    box('floor-1', 0, -0.3, 0, 40, 0.6, 30, '#555b63'),
    box('f1-north-wall', 0, 1.25, -14.7, 40, 2.5, 0.6, '#8a8f98'),
    box('f1-south-wall', 0, 1.25, 14.7, 40, 2.5, 0.6, '#8a8f98'),
    box('f1-west-wall', -19.7, 1.25, 0, 0.6, 2.5, 29.4, '#8a8f98'),
    box('f1-east-wall', 19.7, 1.25, 0, 0.6, 2.5, 29.4, '#8a8f98'),
    box('r101-wall-north', -12, 1.25, -4, 8, 2.5, 0.4, '#b9a98a'),
    box('r101-wall-west', -16, 1.25, -1, 0.4, 2.5, 6, '#b9a98a'),
    box('r101-wall-east', -8, 1.25, -1, 0.4, 2.5, 6, '#b9a98a'),
    box('r101-wall-south-left', -14.5, 1.25, 2, 3, 2.5, 0.4, '#b9a98a'),
    box('r101-desk', -12, 0.4, -2.5, 2, 0.8, 1, '#8b5a2b'),
    box('r101-locker-red', -15.3, 1, -3.3, 0.8, 2, 0.8, '#c0392b'),
  ],
  spawns: [
    position(-5, 0.06, 7), position(-2.7, 0.06, 7), position(-0.4, 0.06, 7),
    position(1.9, 0.06, 7), position(4.2, 0.06, 7), position(6, 0.06, 7),
  ],
  interactions: [],
};