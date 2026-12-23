import { SUITS } from './players.js';

// What a player's character looks like. Players choose it in the menu; the server checks it when they join and never
// changes it after that. Only how somebody is drawn: nothing in play depends on it. See docs/CHARACTER.md.

const suitColor = (name: SuitName) => SUITS.find(suit => suit.name === name)!.color;
export type SuitName = (typeof SUITS)[number]['name'];

// What is picked from a list. DEFAULT_LOOK is what everyone starts with. `character` is a ready-made character, or
// OWN for a head the player put together: the choices from `hair` to `moustache` are for that head only. Glasses and the other
// accessories go on any character.
export const LOOK_CHOICES = {
  character: ['MALE', 'FEMALE', 'AKMK', 'KK', 'KMSM', 'LKTY', 'SKTN', 'TZ', 'ZJA', 'OWN'],
  hair: ['Swept', 'Buzz', 'Curly', 'Spiky', 'Fringe', 'Long', 'Waves', 'Ponytail', 'Bob', 'Bun', 'Mohawk', 'Bald'],
  face: ['Oval', 'Round', 'Square', 'Slim', 'Heart', 'Soft', 'Wide'],
  cheeks: ['Light', 'Rosy'],
  ears: ['Normal', 'Small', 'Big', 'Round', 'Long lobes', 'Stick-out', 'Elf', 'Goblin'],
  eyes: ['Round', 'Almond', 'Sleepy', 'Wide', 'Big'],
  lashes: ['Short', 'Long'],
  brows: ['Soft', 'Thick', 'Straight', 'Arched', 'Thin'],
  nose: ['Button', 'Small', 'Wide', 'Long'],
  mouth: ['Smile', 'Grin', 'Calm', 'Smirk', 'Lips', 'Laugh', 'Tongue out', 'Frown', 'Kiss', 'Fangs', 'Buck teeth', 'Nervous'],
  moustache: ['None', 'Classic', 'Pencil', 'Handlebar', 'Walrus', 'Goatee', 'Beard'],
  glasses: ['None', 'Square', 'Aviator', 'Round', 'Sunglasses', 'Classic'],
  hat: ['None', 'Cap', 'Beanie', 'Bucket', 'Beret', 'Headband', 'Top hat', 'Deerstalker', 'Crown', 'Party hat'],
  mask: ['None', 'Face mask', 'Bandana', 'Hero', 'Clown nose', 'Thief'],
  neckwear: ['None', 'Chain', 'Pendant', 'Medal', 'Whistle', 'Scarf', 'ID card', 'Necktie', 'Collar', 'Bow tie'],
  gloves: ['None', 'Full', 'Fingerless', 'Mittens', 'Boxing', 'Cartoon'],
  wrist: ['None', 'Watch', 'Digital', 'Bangles', 'Beads', 'Wristband'],
  // Two layers of tops: the outer one covers part of the inner one.
  inner: ['T-shirt', 'Striped tee', 'Polo', 'Shirt', 'Sweater', 'Turtleneck', 'Blouse', 'Tank top'],
  innerSleeves: ['Short', 'Long'],
  outer: ['None', 'Track jacket', 'Hoodie', 'Varsity', 'Denim jacket', 'Blazer', 'Puffer', 'Cardigan'],
  outerSleeves: ['Short', 'Long'],
  bottoms: ['Sweatpants', 'Jeans', 'Cargos', 'Wide pants', 'Shorts', 'Sport shorts', 'Leggings', 'Skirt', 'Underwear'],
  socks: ['None', 'Ankle', 'Crew', 'Knee-high'],
  sockStripes: ['None', 'One', 'Two', 'Three'],
  footwear: ['Sneakers', 'High-tops', 'Runners', 'Boots', 'Rain boots', 'Loafers', 'Slides'],
} as const;
const CLOTH = ['#ffffff', '#24262b', '#c9262e', '#2458c4', '#3b8f5a', '#f0b92e', '#e88bb0', '#7b3fb0'] as const;
const TRIM = ['#ffffff', '#24262b', '#f5c76a', '#d3222c', '#3a8fd6'] as const;
const HAIR = ['#17130f', '#4a2c1c', '#8f6038', '#a8472a', '#d9a648', '#b9bcc2'] as const;
// The tracksuits' own colors, so that a top and a bottom can match.
const CLOTHES = [...SUITS.map(suit => suit.color), '#ffffff'];
// Colors offered. For `skin`, `soles` and the stripes of tops and bottoms these are all there is.
export const LOOK_COLORS = {
  skin: ['#f3c9a5', '#e8b08a', '#c98a5e', '#a86b45', '#7d4a2e', '#543020'],
  hairColor: [...HAIR, '#3f6fc4'],
  // SAME_AS_HAIR follows the hair's color.
  browColor: ['hair', ...HAIR],
  moustacheColor: ['hair', ...HAIR],
  lashColor: ['#2a1a16', '#0b0d12', '#7c4a2a', '#d9a648', '#ffffff', '#2458c4', '#7b3fb0', '#e88bb0'],
  eyeColor: ['#2a1a12', '#5a3a22', '#96622c', '#3b6f4a', '#3a6ea8', '#7a7f88', '#7b3fb0'],
  frameColor: ['#0b0d12', '#5a3a22', '#d6a13a', '#b9bcc2', '#fff8e7', '#c2262e', '#1f55cc'],
  innerColor: CLOTH, innerStripes: CLOTH, outerColor: CLOTHES, outerStripes: TRIM,
  bottomsColor: CLOTHES, bottomsStripes: TRIM,
  socksColor: CLOTH, sockStripesColor: CLOTH,
  shoes: ['#eeece8', '#1d1f24', '#c9262e', '#2458c4', '#3b8f5a', '#f0b92e', '#e88bb0', '#7b3fb0'],
  soles: TRIM,
  hatColor: CLOTH, maskColor: CLOTH, neckwearColor: CLOTH, glovesColor: CLOTH, wristColor: CLOTH,
} as const;
export const SAME_AS_HAIR = 'hair';
// Colors a player may also mix themselves: any at all.
export const MIXED_COLORS = [
  'hairColor', 'browColor', 'moustacheColor', 'lashColor', 'eyeColor', 'frameColor', 'innerColor', 'innerStripes', 'outerColor', 'bottomsColor',
  'socksColor', 'sockStripesColor', 'shoes', 'hatColor', 'maskColor', 'neckwearColor', 'glovesColor', 'wristColor',
] as const;
export type MixedColor = (typeof MIXED_COLORS)[number];

type Choice = keyof typeof LOOK_CHOICES;
export type LookColor = keyof typeof LOOK_COLORS;
export type PlayerLook = Readonly<{ [K in Choice]: (typeof LOOK_CHOICES)[K][number] } & Record<LookColor, string>>;

// MALE in a red tracksuit over a white T-shirt. His head is the same whether he is picked or put together from these.
export const DEFAULT_LOOK: PlayerLook = {
  character: 'MALE', hair: 'Swept', face: 'Oval', cheeks: 'Light', ears: 'Normal', eyes: 'Round', lashes: 'Short', brows: 'Soft', nose: 'Button',
  mouth: 'Smile', moustache: 'None', glasses: 'None', skin: '#e8b08a', hairColor: '#4a2c1c', browColor: SAME_AS_HAIR, moustacheColor: SAME_AS_HAIR,
  lashColor: '#2a1a16', eyeColor: '#5a3a22', frameColor: '#0b0d12',
  inner: 'T-shirt', innerSleeves: 'Short', innerColor: '#ffffff', innerStripes: '#2458c4',
  outer: 'Track jacket', outerSleeves: 'Long', outerColor: suitColor('Red'), outerStripes: '#ffffff',
  bottoms: 'Sweatpants', bottomsColor: suitColor('Red'), bottomsStripes: '#ffffff',
  socks: 'Crew', socksColor: '#ffffff', sockStripes: 'None', sockStripesColor: '#c9262e', footwear: 'Sneakers', shoes: '#eeece8', soles: '#ffffff',
  hat: 'None', mask: 'None', neckwear: 'None', gloves: 'None', wrist: 'None',
  hatColor: '#24262b', maskColor: '#24262b', neckwearColor: '#24262b', glovesColor: '#24262b', wristColor: '#24262b',
};

// The color and sleeves each top comes with, the color of each bottom and shoe, and which clothes have stripes.
type Of<K extends Choice, V> = Readonly<Record<Exclude<(typeof LOOK_CHOICES)[K][number], 'None'>, V>>;
export const INNER_TOPS: Of<'inner', readonly [color: string, sleeves: PlayerLook['innerSleeves']]> = {
  'T-shirt': ['#ffffff', 'Short'], 'Striped tee': ['#ffffff', 'Short'], Polo: ['#3b8f5a', 'Short'], Shirt: ['#8db6fb', 'Long'], Sweater: ['#b5543a', 'Long'],
  Turtleneck: ['#24262b', 'Long'], Blouse: ['#f3c6d3', 'Long'], 'Tank top': ['#ffffff', 'Short'],
};
export const OUTER_COLORS: Of<'outer', string> = {
  'Track jacket': suitColor('Red'), Hoodie: '#939fba', Varsity: '#27407a', 'Denim jacket': '#4a6d99', Blazer: '#30364a', Puffer: '#f0b92e', Cardigan: '#8a5a3c',
};
export const BOTTOM_COLORS: Of<'bottoms', string> = {
  Sweatpants: suitColor('Red'), Jeans: '#34557f', Cargos: '#66704a', 'Wide pants': '#d8c7a3', Shorts: '#a98d5f', 'Sport shorts': '#2458c4', Leggings: '#24262b',
  Skirt: '#27407a', Underwear: '#8f98a3',
};
export const SHOE_COLORS: Of<'footwear', string> = {
  Sneakers: '#eeece8', 'High-tops': '#c9262e', Runners: '#2458c4', Boots: '#8a5a33', 'Rain boots': '#f0b92e', Loafers: '#5a3220', Slides: '#1d1f24',
};
export const STRIPED_TOPS: readonly string[] = ['Striped tee', 'Sweater', 'Track jacket', 'Varsity'];
export const STRIPED_BOTTOMS: readonly string[] = ['Sweatpants', 'Sport shorts', 'Skirt', 'Underwear'];

// The glasses a ready-made character is known by, put on when the player picks them and wears none.
export const USUAL_GLASSES: Readonly<Partial<Record<PlayerLook['character'], PlayerLook['glasses']>>> = { AKMK: 'Square', TZ: 'Classic', KK: 'Square' };
// Their color, where it is not black.
export const USUAL_FRAMES: Readonly<Partial<Record<PlayerLook['character'], string>>> = { TZ: '#2e1f18' };

// What is worn besides glasses, one of each kind, and the color each thing comes in until the player changes it.
export type Accessory = 'hat' | 'mask' | 'neckwear' | 'gloves' | 'wrist';
type Usual = { readonly [K in Accessory]: Readonly<Record<Exclude<(typeof LOOK_CHOICES)[K][number], 'None'>, string>> };
export const ACCESSORY_COLORS: Usual = {
  hat: {
    Cap: '#2458c4', Beanie: '#c9262e', Bucket: '#d9b36a', Beret: '#24262b', Headband: '#ffffff', 'Top hat': '#24262b', Deerstalker: '#a3794a', Crown: '#e8b23a',
    'Party hat': '#e88bb0',
  },
  mask: { 'Face mask': '#ffffff', Bandana: '#c9262e', Hero: '#24262b', 'Clown nose': '#e0242c', Thief: '#24262b' },
  neckwear: {
    Chain: '#e0a93a', Pendant: '#2f9fe0', Medal: '#2458c4', Whistle: '#f0b92e', Scarf: '#3b8f5a', 'ID card': '#2458c4', Necktie: '#2458c4', Collar: '#24262b',
    'Bow tie': '#24262b',
  },
  gloves: { Full: '#24262b', Fingerless: '#24262b', Mittens: '#c9262e', Boxing: '#c9262e', Cartoon: '#ffffff' },
  wrist: { Watch: '#6b3f22', Digital: '#24262b', Bangles: '#e0a93a', Beads: '#3a8fd6', Wristband: '#ffffff' },
};

// Hats the game will put on players as a punishment, with their colors. Nobody can choose one: cleanLook drops them.
export const PUNISHMENT_HATS = { Grasshopper: '#8fd11f', Giraffe: '#f26a1b' } as const;

// The heads of the two default characters, as choices for an own head. Players start from one of them.
const HEAD_FIELDS = [
  'hair', 'face', 'cheeks', 'ears', 'eyes', 'lashes', 'brows', 'nose', 'mouth', 'moustache', 'skin', 'hairColor', 'browColor', 'moustacheColor', 'lashColor',
  'eyeColor',
] as const;
export type OwnHead = Pick<PlayerLook, (typeof HEAD_FIELDS)[number]>;
export const headOnly = (look: PlayerLook) => Object.fromEntries(HEAD_FIELDS.map(field => [field, look[field]])) as OwnHead;
export const DEFAULT_HEADS: Readonly<Record<'MALE' | 'FEMALE', OwnHead>> = {
  MALE: headOnly(DEFAULT_LOOK),
  FEMALE: {
    ...headOnly(DEFAULT_LOOK), hair: 'Waves', face: 'Soft', cheeks: 'Rosy', eyes: 'Big', lashes: 'Long', brows: 'Thin', nose: 'Small', mouth: 'Lips',
  },
};

const CHOICES = Object.keys(LOOK_CHOICES) as Choice[];
const COLORS = Object.keys(LOOK_COLORS) as LookColor[];
const mayMix = (field: LookColor) => (MIXED_COLORS as readonly string[]).includes(field);

// The look in what a client sent or a browser saved, with anything missing or not allowed as it is in DEFAULT_LOOK.
// Undefined when it holds no look at all.
export function cleanLook(sent: unknown): PlayerLook | undefined {
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) return;
  const from = sent as Record<string, unknown>;
  const look: Record<string, string> = { ...DEFAULT_LOOK };
  for (const field of CHOICES) {
    const value = from[field];
    if (typeof value === 'string' && (LOOK_CHOICES[field] as readonly string[]).includes(value)) look[field] = value;
  }
  for (const field of COLORS) {
    const value = from[field];
    if (typeof value !== 'string') continue;
    if ((LOOK_COLORS[field] as readonly string[]).includes(value) || (mayMix(field) && /^#[0-9a-f]{6}$/.test(value))) look[field] = value;
  }
  return look as PlayerLook;
}

// A look as one short text, which is how the room's state carries it, and back.
const FIELDS = [...CHOICES, ...COLORS];
export const packLook = (look: PlayerLook) => FIELDS.map(field => look[field]).join('|');
export function unpackLook(text: string): PlayerLook {
  const values = text.split('|');
  return cleanLook(Object.fromEntries(FIELDS.map((field, i) => [field, values[i]])))!;
}
