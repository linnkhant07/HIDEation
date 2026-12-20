import type { MapPicture } from '../contracts.js';
import { at, floorY } from './build.js';
import type { Side } from './build.js';

// ---------- Posters and paintings: where they hang ----------
//
// One line per picture. To use your own image, put a file named after the picture's ID in packages/client/src/pictures,
// such as f1-reception-west.jpg. Nothing here needs changing. To add or remove a picture, add or remove its line.
//
// wall: which wall of the space it hangs on. x, z: the middle of the picture on that wall's face, in plan metres.
// width, height: the most space it may take. The frame shrinks to the image's own shape, so nothing is stretched.
// art: the placeholder shown until you supply an image. See packages/client/src/picture-art.ts for the list.

type Hung = { id: string; wall: Side; x: number; z: number; width: number; height: number; art: string };

const FLOOR_1: readonly Hung[] = [
  // Reception and the elevator lobby: company pieces and large paintings.
  { id: 'reception-west', wall: 'w', x: 23.15, z: 31.6, width: 2, height: 1.2, art: 'mountains' },
  { id: 'reception-east', wall: 'e', x: 36.85, z: 36.2, width: 1.5, height: 1, art: 'company' },
  { id: 'elevator-lobby', wall: 'e', x: 33.85, z: 8.7, width: 1, height: 1.3, art: 'skyline' },
  // Corridors.
  { id: 'west-corridor-notices', wall: 'n', x: 1.8, z: 30.15, width: 1.2, height: 0.9, art: 'notices' },
  { id: 'west-corridor-a', wall: 's', x: 8, z: 32.85, width: 1.4, height: 0.9, art: 'shapes' },
  { id: 'west-corridor-b', wall: 's', x: 15.6, z: 32.85, width: 0.8, height: 1.1, art: 'leaves' },
  { id: 'hall-west', wall: 'w', x: 17.15, z: 12.9, width: 1.4, height: 0.9, art: 'sea' },
  { id: 'hall-east', wall: 'e', x: 42.85, z: 16.1, width: 0.8, height: 1.1, art: 'visitors' },
  { id: 'washroom-corridor', wall: 'e', x: 19.85, z: 5.3, width: 0.7, height: 1, art: 'hands' },
  // Offices and meeting rooms.
  { id: 'admin', wall: 's', x: 9.4, z: 6.85, width: 1.6, height: 1, art: 'skyline-wide' },
  { id: 'meeting-a', wall: 'n', x: 15, z: 7.15, width: 1.2, height: 0.8, art: 'teamwork' },
  { id: 'conference', wall: 'e', x: 50.85, z: 1.6, width: 1.5, height: 1, art: 'shapes-warm' },
  { id: 'deputy', wall: 's', x: 57.3, z: 6.85, width: 1.6, height: 1, art: 'sea' },
  { id: 'hr', wall: 'e', x: 7.85, z: 24.9, width: 0.8, height: 1.1, art: 'welcome' },
  { id: 'finance', wall: 'n', x: 1.7, z: 33.15, width: 1.2, height: 0.8, art: 'growth' },
  { id: 'training', wall: 'w', x: 8.15, z: 38.4, width: 0.8, height: 1.1, art: 'ideas' },
  { id: 'reception-office', wall: 'w', x: 37.15, z: 36, width: 1.2, height: 0.8, art: 'mountains' },
  { id: 'accounts', wall: 's', x: 57.2, z: 27.85, width: 1.4, height: 0.9, art: 'shapes' },
  // Staff areas: casual posters and notices.
  { id: 'staff-coffee', wall: 'e', x: 6.85, z: 11.3, width: 0.8, height: 1.1, art: 'coffee' },
  { id: 'staff-notices', wall: 'e', x: 6.85, z: 13.5, width: 1, height: 0.75, art: 'notices' },
  { id: 'loading-safety', wall: 'w', x: 52.15, z: 11.3, width: 0.8, height: 1.1, art: 'safety' },
  { id: 'locker-room-b', wall: 's', x: 51.6, z: 33.85, width: 0.9, height: 1.2, art: 'stairs' },
];

const FACING = { n: { x: 0, z: 1 }, s: { x: 0, z: -1 }, w: { x: 1, z: 0 }, e: { x: -1, z: 0 } } as const;
// The middle of every picture is at about eye height.
const HEIGHT = 1.65;
export const TOWER_PICTURES: readonly MapPicture[] = [FLOOR_1].flatMap((list, index) => list.map(({ id, wall, x, z, ...rest }) =>
  ({ id: `f${index + 1}-${id}`, position: at(x, floorY(index + 1) + HEIGHT, z), facing: FACING[wall], ...rest })));
