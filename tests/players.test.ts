import { expect, it } from 'vitest';
import { MAX_NAME, MAX_PLAYERS, SUITS, cleanName, nameSoFar, pickSuit } from '@hop/shared';
import { SNEAK_HEIGHT, avatarPoints, createAvatar, poseLook, poseWalk } from '../packages/client/src/avatar.js';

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

it('is the same size whatever it wears, no wider than the body that collides, with its feet on the floor', () => {
  const span = (avatar: ReturnType<typeof createAvatar>, axis: 'x' | 'y' | 'z') => {
    const values = avatarPoints(avatar).map(point => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  for (const { color } of SUITS) {
    const avatar = createAvatar(color);
    const [low, high] = span(avatar, 'y');
    expect(low).toBeCloseTo(0, 3);
    expect(high).toBeCloseTo(1.71, 2);
    const [left, right] = span(avatar, 'x');
    expect(Math.max(-left, right)).toBeLessThan(0.31);
  }
  // In every part of a step the lower foot is on the floor, and sneaking comes down to the height the camera does.
  const avatar = createAvatar(SUITS[0].color);
  for (const crouch of [0, 0.5, 1]) for (const stride of [0, 0.23, 0.5, 0.73]) for (let phase = 0; phase < 6.2; phase += 0.7) {
    Object.assign(avatar, { crouch, stride, phase });
    poseWalk(avatar);
    poseLook(avatar, { headYaw: 0, pitch: 0 }, 1);
    const [low, high] = span(avatar, 'y');
    expect(Math.abs(low), `${crouch} ${stride} ${phase}`).toBeLessThan(0.02);
    if (crouch === 1) expect(high, `${stride} ${phase}`).toBeLessThan(1.71 * SNEAK_HEIGHT + 0.03);
  }
});
