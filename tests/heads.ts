import { DEFAULT_LOOK, LOOK_CHOICES, USUAL_FRAMES, USUAL_GLASSES } from '@hop/shared';
import type { PlayerLook } from '@hop/shared';

// Every ready-made character, and an own head for every choice of each part of it, by name.
const ready = LOOK_CHOICES.character.filter(character => character !== 'OWN').map(character => [character, { ...DEFAULT_LOOK, character, glasses: USUAL_GLASSES[character] ?? 'None', frameColor: USUAL_FRAMES[character] ?? DEFAULT_LOOK.frameColor }] as const);
const own = (['hair', 'face', 'cheeks', 'ears', 'eyes', 'lashes', 'brows', 'nose', 'mouth', 'moustache', 'glasses'] as const).flatMap(field =>
  LOOK_CHOICES[field].map(value => [`${field} ${value}`, { ...DEFAULT_LOOK, character: 'OWN', [field]: value }] as const));
export const EVERY_HEAD: readonly (readonly [string, PlayerLook])[] = [...ready, ...own];
