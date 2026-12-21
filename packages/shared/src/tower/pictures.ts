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
  { id: 'locker-room-b', wall: 'e', x: 60, z: 31, width: 0.9, height: 1.2, art: 'stairs' },
];

const FLOOR_2: readonly Hung[] = [
  // The open halls: large abstract pieces, targets and team photos.
  { id: 'open-north', wall: 'n', x: 10, z: 0, width: 0.8, height: 1.1, art: 'waves' },
  { id: 'cubicle-hall-north', wall: 'n', x: 12.2, z: 22.15, width: 2, height: 1.2, art: 'shapes-blue' },
  { id: 'cubicle-hall-south', wall: 's', x: 12.2, z: 31.85, width: 1.5, height: 1, art: 'team' },
  { id: 'sales-targets', wall: 's', x: 14.4, z: 40, width: 0.8, height: 1.1, art: 'targets' },
  { id: 'open-south', wall: 's', x: 43, z: 40, width: 0.8, height: 1.1, art: 'ideas' },
  // Meeting rooms, offices and the print hub.
  { id: 'meeting-2a', wall: 's', x: 28.4, z: 20.85, width: 1.4, height: 0.95, art: 'kanban' },
  { id: 'meeting-2b', wall: 'n', x: 32.1, z: 21.15, width: 1.2, height: 0.85, art: 'teamwork' },
  { id: 'print-hub', wall: 'e', x: 26.85, z: 10.6, width: 0.8, height: 1.1, art: 'paper' },
  { id: 'manager', wall: 'n', x: 56, z: 0, width: 1.5, height: 1, art: 'mountains' },
  { id: 'team-room', wall: 's', x: 39.6, z: 18.85, width: 1.4, height: 0.95, art: 'team' },
  { id: 'payroll', wall: 's', x: 54, z: 27.85, width: 1.2, height: 0.8, art: 'growth' },
  // Staff areas.
  { id: 'breakout-north', wall: 'n', x: 46, z: 0, width: 0.8, height: 1.1, art: 'coffee' },
  { id: 'breakout-east', wall: 'e', x: 51.85, z: 7, width: 1.5, height: 1, art: 'shapes-warm' },
  { id: 'break-kitchen', wall: 'w', x: 0, z: 37, width: 0.7, height: 1, art: 'hands' },
  { id: 'locker-room-b', wall: 'e', x: 60, z: 11.6, width: 0.9, height: 1.2, art: 'stairs' },
];

const FACING = { n: { x: 0, z: 1 }, s: { x: 0, z: -1 }, w: { x: 1, z: 0 }, e: { x: -1, z: 0 } } as const;
// The middle of every picture is at about eye height.
const HEIGHT = 1.65;
const FLOOR_3: readonly Hung[] = [
  // The executive floor: large framed paintings, well spaced. No posters outside the pantry.
  { id: 'director-west', wall: 'w', x: 0, z: 3.35, width: 1, height: 1, art: 'mountains' },
  { id: 'director-north', wall: 'n', x: 3.5, z: 0, width: 1.2, height: 0.9, art: 'sea' },
  { id: 'assistant-north', wall: 'n', x: 17, z: 0, width: 0.8, height: 0.7, art: 'company' },
  { id: 'lounge-north', wall: 'n', x: 13.5, z: 10.15, width: 2, height: 1.2, art: 'skyline-wide' },
  { id: 'lounge-west', wall: 'w', x: 8.15, z: 16.2, width: 1, height: 1.3, art: 'leaves' },
  { id: 'conference-east', wall: 'e', x: 60, z: 3.5, width: 1.2, height: 1, art: 'growth' },
  { id: 'partner-1-east', wall: 'e', x: 50.85, z: 13.2, width: 1, height: 0.8, art: 'shapes-warm' },
  { id: 'partner-2-east', wall: 'e', x: 60, z: 10, width: 0.8, height: 1, art: 'waves' },
  { id: 'boardroom-north', wall: 'n', x: 33, z: 23.15, width: 0.8, height: 0.9, art: 'skyline' },
  { id: 'gallery-north', wall: 'n', x: 21.3, z: 10.15, width: 1.2, height: 0.9, art: 'shapes' },
  { id: 'gallery-east', wall: 'e', x: 42.85, z: 13.6, width: 1, height: 0.9, art: 'mountains' },
  { id: 'waiting-south', wall: 's', x: 16, z: 40, width: 0.8, height: 0.6, art: 'sea' },
  { id: 'finance-director-west', wall: 'w', x: 0, z: 27, width: 1.2, height: 0.9, art: 'shapes-blue' },
  { id: 'ops-director-south', wall: 's', x: 3.35, z: 40, width: 1, height: 1, art: 'skyline-wide' },
  { id: 'guest-east', wall: 'e', x: 60, z: 27.65, width: 1, height: 0.6, art: 'leaves' },
  { id: 'pantry-south', wall: 's', x: 34, z: 40, width: 0.8, height: 0.9, art: 'coffee' },
];

const FLOOR_4: readonly Hung[] = [
  // The technology floor: network diagrams, safety notices and equipment posters. Casual posters only in the break room.
  { id: 'development-east', wall: 'e', x: 60, z: 3, width: 0.7, height: 0.9, art: 'network' },
  { id: 'test-lab-east', wall: 'e', x: 50.85, z: 7.6, width: 0.8, height: 0.7, art: 'network' },
  { id: 'break-room-east', wall: 'e', x: 60, z: 12.67, width: 0.8, height: 1, art: 'coffee' },
  { id: 'break-room-south', wall: 's', x: 55.4, z: 15.85, width: 1.4, height: 0.9, art: 'team' },
  { id: 'cctv-west', wall: 'w', x: 36.15, z: 21, width: 1, height: 0.75, art: 'notices' },
  { id: 'server-hall-west', wall: 'w', x: 15.15, z: 26.5, width: 0.8, height: 1.1, art: 'voltage' },
  { id: 'workshop-west', wall: 'w', x: 0, z: 26, width: 0.7, height: 1, art: 'safety' },
  { id: 'network-lab-north', wall: 'n', x: 38.5, z: 24.15, width: 0.9, height: 0.7, art: 'network' },
  { id: 'it-support-south', wall: 's', x: 39.5, z: 40, width: 0.8, height: 0.7, art: 'kanban' },
  { id: 'workstations-east', wall: 'e', x: 60, z: 36.5, width: 1.2, height: 0.8, art: 'ideas' },
  { id: 'locker-room-4b-east', wall: 'e', x: 60, z: 30.5, width: 0.8, height: 1.1, art: 'aisles' },
  { id: 'locker-street', wall: 'e', x: 11.85, z: 16.5, width: 0.7, height: 1, art: 'aisles' },
];

const FLOOR_5: readonly Hung[] = [
  // The creative floor: the most colourful. Music, games and design posters, plant prints by the garden, menu boards in the cafeteria.
  { id: 'music-north', wall: 'n', x: 3, z: 0, width: 0.8, height: 0.9, art: 'music' },
  { id: 'music-west', wall: 'w', x: 0, z: 6, width: 0.8, height: 0.6, art: 'waves' },
  { id: 'workshop-north', wall: 'n', x: 12.5, z: 0, width: 0.9, height: 0.7, art: 'shapes' },
  { id: 'photo-east', wall: 'e', x: 26.85, z: 4.5, width: 1.2, height: 0.8, art: 'skyline-wide' },
  { id: 'lounge-north', wall: 'n', x: 56.67, z: 0, width: 0.9, height: 0.8, art: 'team' },
  { id: 'lounge-east', wall: 'e', x: 60, z: 3.33, width: 0.9, height: 1, art: 'coffee' },
  { id: 'games-east', wall: 'e', x: 60, z: 13, width: 0.7, height: 0.9, art: 'targets' },
  { id: 'breakout-a-south', wall: 's', x: 10.8, z: 29.85, width: 1, height: 0.7, art: 'ideas' },
  { id: 'cafeteria-south', wall: 's', x: 9.5, z: 40, width: 0.9, height: 1.1, art: 'menu' },
  { id: 'cafeteria-west', wall: 'w', x: 0, z: 33.33, width: 0.9, height: 1.1, art: 'menu' },
  { id: 'large-meeting-south', wall: 's', x: 25.67, z: 40, width: 0.9, height: 0.7, art: 'growth' },
  { id: 'small-offices-south', wall: 's', x: 36.5, z: 40, width: 1, height: 0.7, art: 'kanban' },
  { id: 'collab-east', wall: 'e', x: 60, z: 27.67, width: 0.9, height: 0.9, art: 'shapes-warm' },
  { id: 'collab-east-2', wall: 'e', x: 60, z: 24.33, width: 0.9, height: 0.7, art: 'ideas' },
  { id: 'promenade-garden-a', wall: 's', x: 42, z: 29.85, width: 0.7, height: 1, art: 'leaves' },
  { id: 'promenade-garden-b', wall: 's', x: 38.6, z: 29.85, width: 0.7, height: 1, art: 'leaves' },
];

export const TOWER_PICTURES: readonly MapPicture[] = [FLOOR_1, FLOOR_2, FLOOR_3, FLOOR_4, FLOOR_5].flatMap((list, index) => list.map(({ id, wall, x, z, ...rest }) =>
  ({ id: `f${index + 1}-${id}`, position: at(x, floorY(index + 1) + HEIGHT, z), facing: FACING[wall], ...rest })));
