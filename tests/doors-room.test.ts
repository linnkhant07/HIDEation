import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { DOOR_OPEN_ANGLE, HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, MAX_PLAYERS, ROOM_TYPE, doorway } from '@hop/shared';
import type { Box, DoorRequest, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, faceAway, nextSeq } from './facing.js';

const block = (id: string, x: number, z: number, w: number, d: number): Box =>
  ({ id, center: { x, y: 1.25, z }, size: { x: w, y: 2.5, z: d }, color: '#cccccc' });
const ground: Box = { id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' };

// Practice: a wall at z = 4.6 with two 1 m doors (x = 0 and x = 3), north of the spawn row at z = 6.
const wallDoor = (id: string, x: number, wallAt: number, inward: 1 | -1) =>
  doorway({ id, label: id, axis: 'x', wallAt, wallThickness: 0.4, center: x, floor: 0, width: 1, inward });
const PRACTICE_DOORS = [wallDoor('door-a', 0, 4.6, -1), wallDoor('door-b', 3, 4.6, -1)];
const PRACTICE_MAP: MapDefinition = {
  id: 'door-room-test', name: 'Door room test',
  solids: [ground, block('w1', -5.25, 4.6, 9.5, 0.4), block('w2', 1.5, 4.6, 2, 0.4), block('w3', 7, 4.6, 7, 0.4)],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0.05, z: 6 })),
  interactions: [], doors: PRACTICE_DOORS,
};
// Match: one door at (-3, 2), between the first hider spawn (z = 0) and the seeker spawns (z = 4).
const HUNT_DOOR = wallDoor('hunt-door', -3, 2, 1);
const HUNT_MAP = {
  ...HUNT_FIXTURE, doors: [HUNT_DOOR],
  solids: [...HUNT_FIXTURE.solids, block('hw1', -4, 2, 1, 0.4), block('hw2', -2, 2, 1, 0.4)],
};

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'connection' | 'leave' | 'roomId'> & { state: PracticeState };
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});

async function start(options: Parameters<typeof createServer>[0]) {
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, ...options });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
}

const poll = <T>(read: () => T, timeout = 4000) => expect.poll(read, { interval: 20, timeout });
const toggle = (room: Seat, doorId: string) => room.send('door', { kind: 'toggle', doorId } satisfies DoorRequest);
const door = (room: Seat, id: string) => room.state.doors.get(id);
const feet = (room: Seat) => room.state.players.get(room.sessionId)!;

it('shares each door between players, swings it fully, blocks walking while closed and lets players through when open', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  expect(door(guest, 'door-a')).toMatchObject({ open: false, angle: 0 });

  // Closed: walking north into the doorway stops against the door, which sits at the wall's far face (z = 4.4 to 4.45).
  await walkToward(host, { x: 0, y: 0, z: 2 }, 40);
  expect(feet(host).z).toBeGreaterThan(4.45 + 0.3);

  // The guest (x = 1, in reach) opens it. Everyone sees it swing all the way; the other door stays shut.
  toggle(guest, 'door-a');
  await poll(() => door(host, 'door-a')?.open).toBe(true);
  await poll(() => door(host, 'door-a')?.angle).toBeCloseTo(DOOR_OPEN_ANGLE, 3);
  expect(door(host, 'door-a')?.by).toBe(guest.sessionId);
  expect(door(guest, 'door-b')).toMatchObject({ open: false, angle: 0 });

  // Open: the host walks through.
  await walkToward(host, { x: 0, y: 0, z: 2 }, 90);
  expect(feet(host).z).toBeLessThan(3);

  // Out of reach (the guest is now about 4 m away from the host's side): nothing happens.
  const far = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(far);
  await poll(() => far.state.players.size).toBe(3);
  await walkToward(far, { x: 7, y: 0, z: 9 }, 60);
  toggle(far, 'door-b');
  await delay(300);
  expect(door(host, 'door-b')?.open).toBe(false);
}, 20000);

it('opens a door away from whoever pushes it, the same way for every player', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  const b = PRACTICE_DOORS[1];

  // From the hallway (the spawn row, z = 6) door A opens into its room, north of the wall.
  await face(guest, PRACTICE_DOORS[0].center);
  toggle(guest, 'door-a');
  await poll(() => door(host, 'door-a')?.angle).toBeCloseTo(DOOR_OPEN_ANGLE, 3);
  // The host walks through it into the room and over to door B, from the inside.
  await walkToward(host, { x: 0, y: 0, z: 3.4 }, 90);
  await walkToward(host, { x: 3, y: 0, z: 3.5 }, 90);
  expect(feet(host).z).toBeLessThan(4);
  await face(host, b.center);
  toggle(host, b.id);
  // From inside the room, door B swings out into the hallway: a negative angle, the same for both players.
  await poll(() => door(guest, b.id)?.angle).toBeCloseTo(-DOOR_OPEN_ANGLE, 3);
  expect(door(host, b.id)?.angle).toBeCloseTo(-DOOR_OPEN_ANGLE, 3);

  // The guest closes it from the hallway: it comes back the way it went and never swings into the room.
  await walkToward(guest, { x: 4.4, y: 0, z: 6.2 }, 90);
  await face(guest, b.center);
  const seen: number[] = [];
  const watch = setInterval(() => seen.push(door(host, b.id)!.angle), 15);
  toggle(guest, b.id);
  await poll(() => door(host, b.id)?.angle).toBe(0);
  clearInterval(watch);
  expect(Math.max(...seen)).toBeLessThanOrEqual(0);
  expect(door(guest, b.id)?.angle).toBe(0);

  // Opened again from the hallway, it now swings into the room.
  toggle(guest, b.id);
  await poll(() => door(host, b.id)?.angle).toBeCloseTo(DOOR_OPEN_ANGLE, 3);
}, 30000);

it('lets both teams use doors when free to act, and closes every door for a new round', async () => {
  const endpoint = await start({
    huntMap: HUNT_MAP, huntRules: { headStartSeconds: 4, huntSeconds: 60 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other);
  await poll(() => host.state.players.size).toBe(2);

  // In the lobby the host (spawned at x = -3, z = 0) is in reach of the door. Turned away from it, the server refuses:
  // a client cannot use what it is not looking at. Facing it, the door opens.
  await faceAway(host, HUNT_DOOR.center);
  toggle(host, HUNT_DOOR.id);
  await delay(300);
  expect(door(other, HUNT_DOOR.id)?.open).toBe(false);
  await face(host, HUNT_DOOR.center);
  toggle(host, HUNT_DOOR.id);
  await poll(() => door(other, HUNT_DOOR.id)?.open).toBe(true);

  await startMatch(host, other);
  await poll(() => host.state.round.phase).toBe('head-start');
  await poll(() => door(host, HUNT_DOOR.id)).toMatchObject({ open: false, angle: 0 });
  const seeker = [host, other].find(room => room.state.round.participants.get(room.sessionId)?.team === 'seeker')!;
  const hider = seeker === host ? other : host;

  // During the head start the seeker may not use doors, but the hider may.
  await poll(() => Math.hypot(feet(seeker).x + 3, feet(seeker).z - 4)).toBeLessThan(2.2);
  await face(seeker, HUNT_DOOR.center);
  toggle(seeker, HUNT_DOOR.id);
  await delay(300);
  expect(door(hider, HUNT_DOOR.id)?.open).toBe(false);
  await walkToward(hider, { x: -3, y: 0, z: 0.8 }, 90);
  await face(hider, HUNT_DOOR.center);
  toggle(hider, HUNT_DOOR.id);
  await poll(() => door(seeker, HUNT_DOOR.id)?.open).toBe(true);

  // Once the hunt starts the seeker can close it again.
  await poll(() => host.state.round.phase, 8000).toBe('hunting');
  toggle(seeker, HUNT_DOOR.id);
  await poll(() => door(hider, HUNT_DOOR.id)?.open).toBe(false);
}, 20000);

// Walks toward a goal for at most `ticks` inputs, stopping early once there. Doors and walls may stop the player.
async function walkToward(room: Seat, goal: Vec3, ticks: number) {
  const input = (value: Partial<Movement>) => room.send('input', { ...IDLE, ...value, seq: nextSeq(room) });
  for (let i = 0; i < ticks; i++) {
    const from = feet(room);
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 0.3) break;
    const scale = 1 / Math.max(gap, 0.85);
    input({ x: dx * scale, z: dz * scale });
    await delay(34);
  }
  input({});
  await delay(150);
}
