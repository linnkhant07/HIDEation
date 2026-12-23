import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import {
  HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, LOCKER_ANIMATION_MS, MAX_PLAYERS, ROOM_TYPE, exitSpots, hidingSpot,
  lockerCabinet, lockerGrid, lockerReach,
} from '@hop/shared';
import type { LockerRequest, LockerSpec, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, nextSeq } from './facing.js';

const cabinet = (id: string, x: number, frontZ: number) => lockerCabinet({
  id, label: id, tag: id, x, bottom: 0, frontZ, facing: 1, width: 0.8, height: 2, depth: 0.8,
  frame: '#cccccc', doorColor: '#cc3333',
});
const ground = { id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' };

// Practice: two large lockers and a small bank facing the spawn row at z = 6, about 2 m away.
const A = cabinet('large-a', 0.5, 4);
const B = cabinet('large-b', 3.5, 4);
const BANK = lockerGrid({
  id: 'bank', x: -2.5, bottom: 0, frontZ: 4.6, facing: 1, cols: 1, rows: 2,
  cellWidth: 0.8, cellHeight: 0.4, depth: 0.8, frame: '#cccccc', doorColor: () => '#cc3333',
});
const PRACTICE_MAP: MapDefinition = {
  id: 'hide-test', name: 'Hide test', solids: [ground, ...A.solids, ...B.solids, ...BANK.solids],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0.05, z: 6 })),
  interactions: [], lockers: [A.locker, B.locker, ...BANK.lockers],
};
// Match: a large locker just north of the first hider spawn (-3, 0).
const HUNT_LOCKER = cabinet('hunt-locker', -3, -1.4);
const HUNT_MAP = {
  ...HUNT_FIXTURE, solids: [...HUNT_FIXTURE.solids, ...HUNT_LOCKER.solids], lockers: [HUNT_LOCKER.locker],
};

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'connection' | 'leave' | 'roomId'> & { state: PracticeState };
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});

async function start(options: Parameters<typeof createServer>[0]) {
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, lockerItemChance: 0, ...options });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
}

const poll = <T>(read: () => T, timeout = 4000) => expect.poll(read, { interval: 20, timeout });
const send = (room: Seat, kind: LockerRequest['kind'], locker: LockerSpec) => room.send('locker', { kind, lockerId: locker.id } satisfies LockerRequest);
const slot = (room: Seat, locker: LockerSpec) => room.state.lockers.get(locker.id)!;
const feet = (room: Seat, id = room.sessionId) => room.state.players.get(id)!;
const near = (a: Vec3, b: Vec3, within = 0.05) => Math.hypot(a.x - b.x, a.z - b.z) <= within;
// Inside the locker's walls, door and back board.
const inside = (spot: Vec3, locker: LockerSpec) =>
  Math.abs(spot.x - locker.front.x) < locker.opening.width / 2 && (locker.front.z - spot.z) * locker.facing > 0 &&
  (spot.z - (locker.front.z - locker.facing * locker.opening.depth)) * locker.facing > 0;

// Opens a locker facing it, waiting for the door to finish.
async function open(room: Seat, locker: LockerSpec) {
  await face(room, lockerReach(locker));
  send(room, 'toggle', locker);
  await poll(() => slot(room, locker).open).toBe(true);
  await delay(LOCKER_ANIMATION_MS + 80);
}

async function walk(room: Seat, goal: Vec3, ticks: number) {
  const input = (value: Partial<Movement>) => room.send('input', { ...IDLE, ...value, seq: nextSeq(room) });
  for (let i = 0; i < ticks; i++) {
    const from = feet(room);
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 0.25) break;
    const scale = 1 / Math.max(gap, 0.85);
    input({ x: dx * scale, z: dz * scale });
    await delay(34);
  }
  input({});
  await delay(150);
}

it('hides a player in an open empty large locker, shows them there to everyone, and keeps them still', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);

  // Closed: no hiding.
  await face(host, lockerReach(A.locker));
  send(host, 'hide', A.locker);
  await delay(250);
  expect(slot(guest, A.locker).occupant).toBe('');
  // Open and empty: in. Both players see who is inside and see the body standing inside the locker.
  await open(host, A.locker);
  send(host, 'hide', A.locker);
  await poll(() => slot(guest, A.locker).occupant).toBe(host.sessionId);
  await poll(() => inside(feet(guest, host.sessionId), A.locker)).toBe(true);
  expect(near(feet(guest, host.sessionId), hidingSpot(A.locker).feet)).toBe(true);
  expect(slot(host, A.locker).open).toBe(true);

  // Walking does nothing while hidden.
  const before = { ...feet(host) };
  for (let i = 0; i < 20; i++) {
    host.send('input', { ...IDLE, z: -1, x: 1, yaw: Math.PI, seq: nextSeq(host) });
    await delay(34);
  }
  await delay(150);
  expect(near(feet(host), before, 0.01)).toBe(true);

  // The guest cannot squeeze in too, nor hide in a small locker.
  await face(guest, lockerReach(A.locker));
  send(guest, 'hide', A.locker);
  await walk(guest, { x: -2.5, y: 0, z: 5.6 }, 120);
  await open(guest, BANK.lockers[1]);
  send(guest, 'hide', BANK.lockers[1]);
  await delay(250);
  expect(slot(host, A.locker).occupant).toBe(host.sessionId);
  expect(slot(host, BANK.lockers[1]).occupant).toBe('');

  // The hider closes the door from inside; the guest opens it again and finds them still there.
  await face(host, lockerReach(A.locker));
  send(host, 'toggle', A.locker);
  await poll(() => slot(guest, A.locker).open).toBe(false);
  await delay(LOCKER_ANIMATION_MS + 80);
  expect(inside(feet(guest, host.sessionId), A.locker)).toBe(true);
  await walk(guest, { x: 1.2, y: 0, z: 5.4 }, 120);
  await face(guest, lockerReach(A.locker));
  send(guest, 'toggle', A.locker);
  await poll(() => slot(host, A.locker).open).toBe(true);
  expect(slot(host, A.locker).occupant).toBe(host.sessionId);
  expect(inside(feet(guest, host.sessionId), A.locker)).toBe(true);
}, 30000);

it('lets a hider out of a closed locker: the door opens, they step out in front, and can walk again', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  await open(host, A.locker);
  send(host, 'hide', A.locker);
  await poll(() => slot(host, A.locker).occupant).toBe(host.sessionId);
  send(host, 'toggle', A.locker);
  await poll(() => slot(host, A.locker).open).toBe(false);
  await delay(LOCKER_ANIMATION_MS + 80);

  // Facing the back of the locker: leaving still works.
  await face(host, { x: A.locker.front.x, z: A.locker.front.z - 5 });
  send(host, 'exit', A.locker);
  await poll(() => slot(guest, A.locker).open).toBe(true);
  // Still inside until the door has opened, then out in front of it.
  expect(slot(guest, A.locker).occupant).toBe(host.sessionId);
  await poll(() => slot(guest, A.locker).occupant).toBe('');
  await poll(() => near(feet(guest, host.sessionId), exitSpots(A.locker)[0])).toBe(true);
  expect(inside(feet(host), A.locker)).toBe(false);

  // Free again: the player walks away.
  await walk(host, { x: 2, y: 0, z: 6.5 }, 60);
  expect(feet(host).z).toBeGreaterThan(6);
}, 30000);

it('lets only one of two players pressing at once into a locker, and frees it when the hider disconnects', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const a = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, a, b);
  await poll(() => host.state.players.size).toBe(3);
  // a spawns at x = 1, b at x = 2: both within reach of locker B (x = 3.5).
  await walk(a, { x: 3.1, y: 0, z: 5.6 }, 60);
  await walk(b, { x: 3.9, y: 0, z: 5.6 }, 60);
  await open(a, B.locker);
  await face(b, lockerReach(B.locker));
  await face(a, lockerReach(B.locker));
  send(a, 'hide', B.locker);
  send(b, 'hide', B.locker);
  await poll(() => slot(host, B.locker).occupant).not.toBe('');
  await delay(300);
  const winner = slot(host, B.locker).occupant;
  expect([a.sessionId, b.sessionId]).toContain(winner);
  // Only the winner is inside; the other is still outside where they stood.
  const loser = winner === a.sessionId ? b : a;
  expect(inside(feet(host, winner), B.locker)).toBe(true);
  expect(inside(feet(host, loser.sessionId), B.locker)).toBe(false);

  // The hider disconnects: the locker is free for everyone at once.
  const leaver = winner === a.sessionId ? a : b;
  await leaver.leave();
  await poll(() => slot(host, B.locker).occupant).toBe('');
  await poll(() => slot(loser, B.locker).occupant).toBe('');
  send(loser, 'hide', B.locker);
  await poll(() => slot(host, B.locker).occupant).toBe(loser.sessionId);
}, 30000);

it('hides seekers too, protects a hider behind a closed door, and lets a seeker who opens it tag them', async () => {
  const endpoint = await start({
    huntMap: HUNT_MAP, huntRules: { headStartSeconds: 3, huntSeconds: 60 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other);
  await poll(() => host.state.players.size).toBe(2);

  // In the lobby, anyone may hide: the host (spawned at -3, 0) gets in and out.
  await open(host, HUNT_LOCKER.locker);
  send(host, 'hide', HUNT_LOCKER.locker);
  await poll(() => slot(other, HUNT_LOCKER.locker).occupant).toBe(host.sessionId);

  // Starting the round moves everyone to their spawns and frees the locker.
  await startMatch(host, other);
  await poll(() => host.state.round.phase).toBe('head-start');
  await poll(() => slot(other, HUNT_LOCKER.locker).occupant).toBe('');
  const seeker = [host, other].find(room => room.state.round.participants.get(room.sessionId)?.team === 'seeker')!;
  const hider = seeker === host ? other : host;
  const hiderId = hider.sessionId;

  // The hider goes back, hides and pulls the door shut during the head start.
  await walk(hider, { x: -3, y: 0, z: 0 }, 120);
  await open(hider, HUNT_LOCKER.locker);
  send(hider, 'hide', HUNT_LOCKER.locker);
  await poll(() => slot(seeker, HUNT_LOCKER.locker).occupant).toBe(hiderId);
  await face(hider, lockerReach(HUNT_LOCKER.locker));
  send(hider, 'toggle', HUNT_LOCKER.locker);
  await poll(() => slot(seeker, HUNT_LOCKER.locker).open).toBe(false);

  // Once the hunt is on, the seeker stands right in front of the closed locker: tagging fails.
  await poll(() => seeker.state.round.phase, 6000).toBe('hunting');
  await walk(seeker, { x: -3, y: 0, z: -0.6 }, 150);
  seeker.send('hunt', { kind: 'tag', targetId: hiderId });
  await delay(300);
  expect(seeker.state.round.participants.get(hiderId)?.status).toBe('active');

  // The seeker opens the door, sees the hider inside, and tags them: jailed, and the locker is free again.
  await delay(LOCKER_ANIMATION_MS);
  await open(seeker, HUNT_LOCKER.locker);
  expect(inside(feet(seeker, hiderId), HUNT_LOCKER.locker)).toBe(true);
  seeker.send('hunt', { kind: 'tag', targetId: hiderId });
  await poll(() => seeker.state.round.participants.get(hiderId)?.status).toBe('jailed');
  await poll(() => slot(seeker, HUNT_LOCKER.locker).occupant).toBe('');
  await poll(() => near(feet(seeker, hiderId), HUNT_FIXTURE.jailSpawn, 0.3)).toBe(true);

  // A seeker can hide too.
  await face(seeker, lockerReach(HUNT_LOCKER.locker));
  send(seeker, 'hide', HUNT_LOCKER.locker);
  await poll(() => slot(hider, HUNT_LOCKER.locker).occupant).toBe(seeker.sessionId);
}, 40000);
