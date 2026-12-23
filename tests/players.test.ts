import { expect, it } from 'vitest';
import { DEFAULT_HEADS, DEFAULT_LOOK, LOOK_CHOICES, LOOK_COLORS, MAX_NAME, MAX_PLAYERS, SUITS, USUAL_GLASSES, cleanLook, cleanName, nameSoFar, packLook, pickSuit, unpackLook } from '@hop/shared';
import type { PlayerLook } from '@hop/shared';
import { SNEAK_HEIGHT, avatarPoints, createAvatar, poseLook, poseWalk } from '../packages/client/src/avatar.js';
import { repainting } from '../packages/client/src/character.js';
import { EVERY_HEAD } from './heads.js';

type Mesh = ReturnType<typeof createAvatar>['torso'];

it('keeps names to 12 English letters, digits and simple marks', () => {
  expect(MAX_NAME).toBe(12);
  expect(cleanName('  Ark  ')).toBe('Ark');
  expect(cleanName("O'Neil-J. 2")).toBe("O'Neil-J. 2");
  expect(cleanName('SuperHideAndSeekMaster')).toBe('SuperHideAnd');
  expect(cleanName('유재석 Yoo')).toBe('Yoo');
  for (const nothing of ['유재석', '   ', '', '<>', undefined, 7, { name: 'x' }]) expect(cleanName(nothing), String(nothing)).toBe('');
  // While typing, the space before the next word stays.
  expect(nameSoFar('Kim ')).toBe('Kim ');
});

it('gives everyone in a full room a different suit, and every suit a turn', () => {
  expect(SUITS.map(suit => suit.name)).toEqual(['Green', 'Red', 'Blue', 'Purple', 'Yellow', 'Orange', 'Black']);
  for (const random of [0, 0.5, 0.999]) {
    const worn: number[] = [];
    for (let i = 0; i < MAX_PLAYERS; i++) worn.push(pickSuit(worn, random));
    expect(new Set(worn).size).toBe(MAX_PLAYERS);
  }
  expect(SUITS.map((_, i) => pickSuit([], (i + 0.5) / SUITS.length))).toEqual(SUITS.map((_, i) => i));
});

it('is the same size whoever it is and whatever it wears, no wider than the body that collides, with its feet on the floor', () => {
  const span = (avatar: ReturnType<typeof createAvatar>, axis: 'x' | 'y' | 'z') => {
    const values = avatarPoints(avatar).map(point => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  for (const [name, look] of EVERY_HEAD) {
    const avatar = createAvatar(look);
    const [low, high] = span(avatar, 'y');
    expect(low, name).toBeCloseTo(0, 3);
    // Only short hair and a bald head are much lower, and only a mohawk stands higher.
    expect(high, name).toBeLessThan(/Mohawk/.test(name) ? 1.8 : 1.7125);
    expect(high, name).toBeGreaterThan(/Bald|Buzz/.test(name) ? 1.65 : 1.69);
    const [left, right] = span(avatar, 'x');
    expect(Math.max(-left, right), name).toBeLessThan(0.31);
    expect(avatar.head.children.some(part => part.name === 'glasses'), name).toBe(name in USUAL_GLASSES || (name.startsWith('glasses') && name !== 'glasses None'));
    // No hair hangs over the name on the back, whose top is 1.13 m up.
    const hair = avatar.head.children.find(part => part.name === 'hair') as Mesh | undefined;
    hair?.geometry.computeBoundingBox();
    expect(1.46 + (hair?.geometry.boundingBox!.min.y ?? 0), name).toBeGreaterThan(1.15);
  }
  // In every part of a step the lower foot is on the floor, and sneaking comes down to the height the camera does.
  const avatar = createAvatar();
  for (const crouch of [0, 0.5, 1]) for (const stride of [0, 0.23, 0.5, 0.73]) for (let phase = 0; phase < 6.2; phase += 0.7) {
    Object.assign(avatar, { crouch, stride, phase });
    poseWalk(avatar);
    poseLook(avatar, { headYaw: 0, pitch: 0 }, 1);
    const [low, high] = span(avatar, 'y');
    expect(Math.abs(low), `${crouch} ${stride} ${phase}`).toBeLessThan(0.02);
    if (crouch === 1) expect(high, `${stride} ${phase}`).toBeLessThan(1.71 * SNEAK_HEIGHT + 0.03);
  }
});

it('keeps only looks the game offers, whatever a client sends', () => {
  expect(cleanLook({})).toEqual(DEFAULT_LOOK);
  for (const none of [undefined, null, 'LKTY', 7, []]) expect(cleanLook(none)).toBeUndefined();
  for (const [field, values] of [...Object.entries(LOOK_CHOICES), ...Object.entries(LOOK_COLORS)]) for (const value of values) {
    expect(cleanLook({ [field]: value }), `${field} ${value}`).toEqual({ ...DEFAULT_LOOK, [field]: value });
  }
  // Hair, eyes, clothes and accessories may be any color; skin, soles and most stripes only what is listed.
  const mixed = { hairColor: '#8a3fd1', browColor: '#8a3fd1', eyeColor: '#010203', frameColor: '#abcdef', outerColor: '#123456', shoes: '#123456', hatColor: '#0f0f0f' };
  expect(cleanLook(mixed)).toEqual({ ...DEFAULT_LOOK, ...mixed });
  for (const wrong of [
    { skin: '#00ff00' }, { soles: '#123456' }, { outerStripes: '#123456' }, { hairColor: 'red' }, { hairColor: 'hair' }, { earrings: 'Studs' }, { hairColor: '#FFF' }, { hairColor: '#8a3fd1 #000000' }, { hairColor: 7 },
    { outer: 'Cape' }, { character: 'constructor' }, { hair: ['Long'] }, { height: 9, name: 'x' },
  ]) expect(cleanLook(wrong), JSON.stringify(wrong)).toEqual(DEFAULT_LOOK);
});

it('carries a look through the room state unchanged', () => {
  const look: PlayerLook = { ...DEFAULT_LOOK, character: 'OWN', hair: 'Long', glasses: 'Aviator', outer: 'Hoodie', outerColor: '#6a35ad', bottoms: 'Skirt', bottomsColor: '#24262b', hairColor: '#8a3fd1', soles: '#f5c76a' };
  expect(unpackLook(packLook(look))).toEqual(look);
  for (const [name, head] of EVERY_HEAD) expect(unpackLook(packLook(head)), name).toEqual(head);
  // A damaged one still gives somebody to draw.
  expect(unpackLook('')).toEqual(DEFAULT_LOOK);
});

const colorsOf = (avatar: ReturnType<typeof createAvatar>) => {
  const colors: Record<string, string> = {};
  avatar.root.traverse(node => {
    const { geometry, name } = node as Mesh;
    if (geometry?.attributes.color) colors[name] = geometry.attributes.color.array.join();
  });
  return colors;
};
const changed = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter(part => a[part] !== b[part]).map(part => part.split('.')[0]);

it('makes a new own head exactly like the default character it starts from, and changes only what was chosen', () => {
  const shapes = (look: PlayerLook) => createAvatar(look).head.children.map(part => Array.from((part as Mesh).geometry.attributes.position.array).join());
  expect(shapes({ ...DEFAULT_LOOK, character: 'OWN' })).toEqual(shapes(DEFAULT_LOOK));
  for (const character of ['MALE', 'FEMALE'] as const) {
    const own = { ...DEFAULT_LOOK, ...DEFAULT_HEADS[character], character: 'OWN' } as const;
    const ready = { ...DEFAULT_LOOK, character };
    expect(shapes(own), character).toEqual(shapes(ready));
    expect(colorsOf(createAvatar(own)), character).toEqual(colorsOf(createAvatar(ready)));
  }
  const man = colorsOf(createAvatar());
  expect(colorsOf(createAvatar({ ...DEFAULT_LOOK, character: 'OWN' }))).toEqual(man);
  const parts = (change: Partial<PlayerLook>) => new Set(changed(man, colorsOf(createAvatar({ ...DEFAULT_LOOK, ...change }))));
  expect(parts({ outerColor: '#1f55cc' })).toEqual(new Set(['torso', 'upperArm', 'forearm']));
  expect(parts({ outerStripes: '#f5c76a' })).toEqual(new Set(['upperArm', 'forearm']));
  expect(parts({ bottomsColor: '#1f55cc' })).toEqual(new Set(['pelvis', 'thigh', 'shin']));
  expect(parts({ bottomsStripes: '#f5c76a' })).toEqual(new Set(['thigh', 'shin']));
  for (const change of [{ shoes: '#c9262e' }, { soles: '#d3222c' }]) expect(parts(change)).toEqual(new Set(['foot']));
  // The player's own hair and skin wait for their own head: ready-made characters keep theirs.
  expect(parts({ hairColor: '#8a3fd1', skin: '#543020', eyeColor: '#010203' })).toEqual(new Set());
  expect(parts({ character: 'OWN', skin: '#543020' })).toEqual(new Set(['head', 'face', 'neck', 'hand']));
});

it('paints over the same shapes when colors are tried on, without changing anyone in play', () => {
  const playing = createAvatar();
  const before = colorsOf(playing);
  const paints = repainting();
  const first = createAvatar(DEFAULT_LOOK, 'calm', paints);
  const blue = createAvatar({ ...DEFAULT_LOOK, outerColor: '#1f55cc' }, 'calm', paints);
  expect(blue.torso.geometry).toBe(first.torso.geometry);
  expect(colorsOf(blue)).toEqual(colorsOf(createAvatar({ ...DEFAULT_LOOK, outerColor: '#1f55cc' })));
  expect(colorsOf(playing)).toEqual(before);
});
