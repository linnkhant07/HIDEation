import { beforeAll, expect, it } from 'vitest';
import { DOOR_OPEN_ANGLE, DOOR_SWING_SECONDS, FIXED_DT, IDLE, MAX_PLAYERS, doorway } from '@hop/shared';
import type { Box, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';
import type { Character } from '@hop/shared/physics';
import { PracticeState } from '@hop/shared/state';
import { DoorSystem } from '../packages/server/src/doors.js';

const color = '#ffffff';
const block = (id: string, x: number, y: number, z: number, w: number, h: number, d: number): Box =>
  ({ id, center: { x, y, z }, size: { x: w, y: h, z: d }, color });

// A wall along x at z = 0 with two 1 m doorways (x = 0 and x = 4). The rooms are on the +z side.
const WALL: Box[] = [
  block('ground', 0, -0.5, 0, 30, 1, 30),
  block('wall-a', -3, 1.25, 0, 5, 2.5, 0.4),
  block('wall-b', 2, 1.25, 0, 3, 2.5, 0.4),
  block('wall-c', 7, 1.25, 0, 5, 2.5, 0.4),
];
const DOOR = doorway({ id: 'door-a', label: 'Door A', axis: 'x', wallAt: 0, wallThickness: 0.4, center: 0, floor: 0, width: 1, inward: 1 });
const OTHER = doorway({ id: 'door-b', label: 'Door B', axis: 'x', wallAt: 0, wallThickness: 0.4, center: 4, floor: 0, width: 1, inward: 1 });
const map = (extra: Box[] = []): MapDefinition => ({
  id: 'door-test', name: 'Door test', solids: [...WALL, ...extra],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0, z: -4 })), interactions: [], doors: [DOOR, OTHER],
});

beforeAll(() => initializePhysics());

function world(extra: Box[] = []) {
  const physics = new LobbyPhysics(map(extra));
  const state = new PracticeState();
  const characters: Character[] = [];
  const named = new Map<string, Character>();
  const doors = new DoorSystem(state, [DOOR, OTHER], physics, {
    canUse: () => true, canReach: () => true, characters: () => characters,
    position: id => named.get(id)?.pose.position,
  });
  // A player standing at `feet`. Give an id to let them press doors from there.
  const add = (feet: Vec3, id?: string) => {
    const c = physics.addCharacter(feet);
    physics.reset(c, { position: feet, verticalSpeed: 0, grounded: true });
    characters.push(c);
    if (id) named.set(id, c);
    return c;
  };
  const walk = (c: Character, move: Partial<Movement>, ticks: number) => {
    for (let i = 0; i < ticks; i++) { doors.step(FIXED_DT); physics.move(c, { ...IDLE, ...move }); }
  };
  const settle = (ticks = Math.ceil(DOOR_SWING_SECONDS / FIXED_DT) + 5) => { for (let i = 0; i < ticks; i++) doors.step(FIXED_DT); };
  return { physics, state, doors, add, walk, settle, slot: (id: string) => state.doors.get(id)! };
}

it('blocks a player at a closed door and lets them through once it is open', () => {
  const t = world();
  const player = t.add({ x: 0, y: 0, z: -2 });
  // Walk south (+z) toward the closed door for two seconds.
  t.walk(player, { z: 1 }, 60);
  // The closed panel's front face is at z = 0.15; the player (0.31 m radius) stops against it.
  expect(player.pose.position.z).toBeLessThan(0.15 - 0.31 + 0.001);
  expect(t.doors.request('p', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBeCloseTo(DOOR_OPEN_ANGLE);
  t.walk(player, { z: 1 }, 45);
  expect(player.pose.position.z).toBeGreaterThan(1.5);
  // The other door never moved.
  expect(t.slot(OTHER.id).angle).toBe(0);
  expect(t.slot(OTHER.id).open).toBe(false);
});

it('keeps the open door solid and ignores presses while it swings', () => {
  const t = world();
  t.doors.request('p', { kind: 'toggle', doorId: DOOR.id });
  t.settle(5);
  expect(t.doors.request('p', { kind: 'toggle', doorId: DOOR.id })).toBe(false);
  t.settle();
  // The open panel lies along the left jamb, pointing into the room: walking into it from the side stops the player.
  const player = t.add({ x: -1.4, y: 0, z: 0.7 });
  t.walk(player, { x: 1 }, 45);
  expect(player.pose.position.x).toBeLessThan(-0.45 - 0.3);
  expect(t.doors.request('p', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBe(0);
});

it('pushes a player out of the swing path in small steps, never through walls', () => {
  const t = world();
  const player = t.add({ x: 0.1, y: 0, z: 0.6 });
  let previous = player.pose.position;
  let largest = 0;
  t.doors.request('p', { kind: 'toggle', doorId: DOOR.id });
  for (let i = 0; i < 40; i++) {
    t.doors.step(FIXED_DT);
    const now = player.pose.position;
    largest = Math.max(largest, Math.hypot(now.x - previous.x, now.z - previous.z));
    previous = now;
  }
  expect(t.slot(DOOR.id).angle).toBeCloseTo(DOOR_OPEN_ANGLE);
  expect(t.physics.doorOverlap(DOOR.id, player)).toBeUndefined();
  // Gentle: no single tick moves the player more than 12 cm.
  expect(largest).toBeGreaterThan(0);
  expect(largest).toBeLessThan(0.12);
  expect(player.pose.position.z).toBeGreaterThan(0.2 + 0.3);
});

it('stops the door instead of forcing a pinned player, then finishes once they step away', () => {
  // A pocket that holds the player right in the door's path.
  const t = world([block('cap', 0, 1, 1.2, 4, 2, 0.6), block('side', 1.0, 1, 0.55, 0.8, 2, 0.7)]);
  const player = t.add({ x: 0.25, y: 0, z: 0.56 });
  t.doors.request('p', { kind: 'toggle', doorId: DOOR.id });
  t.settle();
  const held = t.slot(DOOR.id).angle;
  expect(held).toBeGreaterThan(0);
  expect(held).toBeLessThan(DOOR_OPEN_ANGLE);
  // The player stays inside the pocket, not pushed into the walls around it.
  const { x, z } = player.pose.position;
  expect(z).toBeLessThan(0.9 - 0.3);
  expect(x).toBeLessThan(0.6 - 0.3);
  // A held door can be sent back, and it closes.
  expect(t.doors.request('p', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBe(0);
  // Open it again with the player gone: it now swings all the way.
  t.physics.reset(player, { position: { x: -2, y: 0, z: -3 }, verticalSpeed: 0, grounded: true });
  t.doors.request('p', { kind: 'toggle', doorId: DOOR.id });
  t.settle();
  expect(t.slot(DOOR.id).angle).toBeCloseTo(DOOR_OPEN_ANGLE);
});

it('opens away from whoever pushes it: into the room from the hallway, out of it from inside', () => {
  const t = world();
  // The rooms are on the +z side of the wall.
  t.add({ x: -2, y: 0, z: -1.2 }, 'hall');
  t.add({ x: 2.5, y: 0, z: 1.2 }, 'room');
  expect(t.doors.request('hall', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBeCloseTo(DOOR_OPEN_ANGLE);
  // Closing from the other side brings it straight back; it never swings through to the other side.
  expect(t.doors.request('room', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  let lowest = Infinity;
  for (let i = 0; i < 40; i++) { t.doors.step(FIXED_DT); lowest = Math.min(lowest, t.slot(DOOR.id).angle); }
  expect(t.slot(DOOR.id).angle).toBe(0);
  expect(lowest).toBe(0);
  // From inside the room, the shut door opens outward: a negative angle.
  expect(t.doors.request('room', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBeCloseTo(-DOOR_OPEN_ANGLE);
  // Closing it from the hallway also returns it to shut, from the outward side.
  expect(t.doors.request('hall', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  let highest = -Infinity;
  for (let i = 0; i < 40; i++) { t.doors.step(FIXED_DT); highest = Math.max(highest, t.slot(DOOR.id).angle); }
  expect(t.slot(DOOR.id).angle).toBe(0);
  expect(highest).toBe(0);
});

it('lets the first of two simultaneous presses choose the way, and ignores the other', () => {
  const t = world();
  t.add({ x: 0.5, y: 0, z: -1.2 }, 'hall');
  t.add({ x: -0.5, y: 0, z: 1.4 }, 'room');
  // Both press within the same tick; the server handles them one at a time.
  expect(t.doors.request('room', { kind: 'toggle', doorId: DOOR.id })).toBe(true);
  expect(t.doors.request('hall', { kind: 'toggle', doorId: DOOR.id })).toBe(false);
  t.settle();
  expect(t.slot(DOOR.id).angle).toBeCloseTo(-DOOR_OPEN_ANGLE);
  expect(t.slot(DOOR.id).by).toBe('room');
});

it('swings outward through a player in the hallway by pushing them gently aside', () => {
  const t = world();
  t.add({ x: 2.5, y: 0, z: 1.2 }, 'room');
  // Standing right in front of the door in the hallway, where it swings out.
  const player = t.add({ x: 0.1, y: 0, z: -0.6 });
  let previous = player.pose.position;
  let largest = 0;
  t.doors.request('room', { kind: 'toggle', doorId: DOOR.id });
  for (let i = 0; i < 40; i++) {
    t.doors.step(FIXED_DT);
    const now = player.pose.position;
    largest = Math.max(largest, Math.hypot(now.x - previous.x, now.z - previous.z));
    previous = now;
  }
  expect(t.slot(DOOR.id).angle).toBeCloseTo(-DOOR_OPEN_ANGLE);
  expect(t.physics.doorOverlap(DOOR.id, player)).toBeUndefined();
  expect(largest).toBeGreaterThan(0);
  expect(largest).toBeLessThan(0.12);
});

it('keeps its seals solid only while shut: they give way as soon as the door moves, either way', () => {
  const t = world();
  t.add({ x: -2, y: 0, z: -1.2 }, 'hall');
  t.add({ x: 2.5, y: 0, z: 1.2 }, 'room');
  // A short line through the hinge-side seal only: in the 1 cm gap between the jamb and the pivot end of the panel,
  // where the panel never reaches at any angle, behind the shut panel on the hallway side.
  const seal = DOOR.seals.find(entry => entry.id.endsWith('-seal-a'))!;
  const x = -DOOR.width / 2 + 0.005;
  const through = () => t.physics.hasLineOfSight({ x, y: 1, z: seal.center.z - 0.05 }, { x, y: 1, z: seal.center.z + 0.009 });
  expect(through()).toBe(false);
  for (const who of ['hall', 'room']) {
    t.doors.request(who, { kind: 'toggle', doorId: DOOR.id });
    t.doors.step(FIXED_DT);
    expect(Math.abs(t.slot(DOOR.id).angle)).toBeGreaterThan(0);
    expect(through(), who).toBe(true);
    t.settle();
    t.doors.request(who, { kind: 'toggle', doorId: DOOR.id });
    t.settle();
    expect(t.slot(DOOR.id).angle).toBe(0);
    expect(through(), `${who} shut again`).toBe(false);
  }
});

it('rejects malformed and unknown door requests', () => {
  const t = world();
  for (const payload of [null, {}, { kind: 'open', doorId: DOOR.id }, { kind: 'toggle', doorId: 'nope' }]) {
    expect(t.doors.request('p', payload)).toBe(false);
  }
});
