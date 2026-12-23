import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import {
  HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, MAX_PLAYERS, ROOM_TYPE, DESK_LOOK, deskExitSpots, deskHidingSpot, deskReach,
  workstation,
} from '@hop/shared';
import type { Box, DeskRequest, DeskSpec, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, faceAway, nextSeq } from './facing.js';

const ground: Box = { id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' };
const wall = (id: string, x: number, z: number, w: number, d: number, h = 2): Box =>
  ({ id, center: { x, y: h / 2, z }, size: { x: w, y: h, z: d }, color: '#888888' });

// Practice: two desks with their open sides toward the spawn row at z = 6, about 2 m away.
const A = workstation({ id: 'desk-a', label: 'Desk A', x: 1, floor: 0, z: 3.9, width: 2, depth: 1, facing: 1 });
const B = workstation({ id: 'desk-b', label: 'Desk B', x: 4, floor: 0, z: 3.9, width: 2, depth: 1, facing: 1 });
// A third desk boxed in on every side: walls at its ends and back, and a low counter across the front that a player
// can see and reach over but not stand on. Hiding works; coming out has nowhere to go.
const C = workstation({ id: 'desk-c', label: 'Desk C', x: -6, floor: 0, z: 3.9, width: 2, depth: 1, facing: 1 });
const BOX_IN = [
  wall('c-back', -6, 3.9 - 0.7, 3, 0.2), wall('c-west', -7.2, 3.9, 0.2, 1.4), wall('c-east', -4.8, 3.9, 0.2, 1.4),
  wall('c-counter', -6, 3.9 + 1.33, 2.6, 1.15, 0.6),
];
const PRACTICE_MAP: MapDefinition = {
  id: 'desk-test', name: 'Desk test', solids: [ground, ...A.solids, ...B.solids, ...C.solids, ...BOX_IN],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0.05, z: 6 })),
  interactions: [], desks: [A.desk, B.desk, C.desk],
};
// Match: a desk just north of the first hider spawn (-3, 0), its open side facing it.
const HUNT_DESK = workstation({ id: 'hunt-desk', label: 'Hunt desk', x: -3, floor: 0, z: -1.6, width: 2, depth: 1, facing: 1 });
const HUNT_MAP = { ...HUNT_FIXTURE, solids: [...HUNT_FIXTURE.solids, ...HUNT_DESK.solids], desks: [HUNT_DESK.desk] };

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'onMessage' | 'connection' | 'leave' | 'roomId'> & { state: PracticeState };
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
const send = (room: Seat, kind: DeskRequest['kind'], desk: DeskSpec) =>
  room.send('desk', { kind, deskId: desk.id } satisfies DeskRequest);
const occupant = (room: Seat, desk: DeskSpec) => room.state.desks.get(desk.id)!.occupant;
const feet = (room: Seat, id = room.sessionId) => room.state.players.get(id)!;
const near = (a: Vec3, b: Vec3, within = 0.05) => Math.hypot(a.x - b.x, a.z - b.z) <= within;
// Within the desk's footprint, under the desktop.
const under = (spot: Vec3, desk: DeskSpec) =>
  Math.abs(spot.x - desk.center.x) < desk.width / 2 && Math.abs(spot.z - desk.center.z) < desk.depth / 2;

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

async function hide(room: Seat, desk: DeskSpec) {
  await face(room, deskReach(desk));
  send(room, 'hide', desk);
}

it('lays a player under a desk, shows them there to everyone, keeps them still, and lets them out beside it', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);

  // Facing away: no hiding.
  await face(host, { x: 0, z: 20 });
  send(host, 'hide', A.desk);
  await delay(250);
  expect(occupant(guest, A.desk)).toBe('');

  // Looking at it, within reach: under it. Both players see who is there and where, looking out of the open side.
  await hide(host, A.desk);
  await poll(() => occupant(guest, A.desk)).toBe(host.sessionId);
  const spot = deskHidingSpot(A.desk);
  await poll(() => near(feet(guest, host.sessionId), spot.feet)).toBe(true);
  expect(under(feet(guest, host.sessionId), A.desk)).toBe(true);
  expect(feet(guest, host.sessionId).y).toBeCloseTo(spot.feet.y, 2);
  expect(feet(host).yaw).toBeCloseTo(spot.lookYaw, 2);

  // Walking does nothing while under the desk, and nothing sinks or drifts, but looking round still turns the view.
  const before = { ...feet(host) };
  for (let i = 0; i < 20; i++) {
    host.send('input', { ...IDLE, z: -1, x: 1, yaw: spot.lookYaw - 0.5, pitch: 0.4, seq: nextSeq(host) });
    await delay(34);
  }
  await delay(150);
  expect(near(feet(host), before, 0.001)).toBe(true);
  expect(feet(host).y).toBeCloseTo(before.y, 3);
  expect(feet(host).yaw).toBeCloseTo(spot.lookYaw - 0.5, 2);
  // Others see where the hider looks, up and down too.
  expect(feet(guest, host.sessionId).pitch).toBeCloseTo(0.4, 2);

  // A client that asks to look behind itself is stopped at the neck's limits, for everyone.
  host.send('input', { ...IDLE, yaw: spot.lookYaw - 3, pitch: 1.5, seq: nextSeq(host) });
  await poll(() => Math.abs(feet(guest, host.sessionId).yaw - (spot.lookYaw - DESK_LOOK.yaw)) < 0.01).toBe(true);
  expect(feet(guest, host.sessionId).pitch).toBeCloseTo(DESK_LOOK.pitch, 2);

  // The guest cannot squeeze under the same desk, and the hider cannot take a second one.
  await hide(guest, A.desk);
  await delay(250);
  expect(occupant(host, A.desk)).toBe(host.sessionId);
  expect(under(feet(host, guest.sessionId), A.desk)).toBe(false);
  send(host, 'hide', B.desk);
  await delay(250);
  expect(occupant(host, B.desk)).toBe('');

  // Out again, facing any way: beside the chair, standing, and free to walk.
  send(host, 'exit', A.desk);
  await poll(() => occupant(guest, A.desk)).toBe('');
  const exits = deskExitSpots(A.desk);
  await poll(() => exits.slice(0, 2).some(exit => near(feet(guest, host.sessionId), exit))).toBe(true);
  expect(under(feet(host), A.desk)).toBe(false);
  expect(feet(guest, host.sessionId).pitch).toBe(0);
  await walk(host, { x: 0, y: 0, z: 7.5 }, 80);
  expect(feet(host).z).toBeGreaterThan(7);

  // A free desk is free for anyone: the guest takes it now.
  await hide(guest, A.desk);
  await poll(() => occupant(host, A.desk)).toBe(guest.sessionId);
}, 30000);

it('lets only one of two players pressing at once under a desk, and frees it when the hider disconnects', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const a = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, a, b);
  await poll(() => host.state.players.size).toBe(3);
  // a spawns at x = 1 and b at x = 2: both within reach of desk A.
  await face(a, deskReach(A.desk));
  await face(b, deskReach(A.desk));
  send(a, 'hide', A.desk);
  send(b, 'hide', A.desk);
  await poll(() => occupant(host, A.desk)).not.toBe('');
  await delay(300);
  const winner = occupant(host, A.desk);
  expect([a.sessionId, b.sessionId]).toContain(winner);
  const loser = winner === a.sessionId ? b : a;
  expect(under(feet(host, winner), A.desk)).toBe(true);
  expect(under(feet(host, loser.sessionId), A.desk)).toBe(false);

  // The hider disconnects: the desk is free for everyone at once.
  await (winner === a.sessionId ? a : b).leave();
  await poll(() => occupant(host, A.desk)).toBe('');
  await poll(() => occupant(loser, A.desk)).toBe('');
  send(loser, 'hide', A.desk);
  await poll(() => occupant(host, A.desk)).toBe(loser.sessionId);
}, 30000);

it('keeps a hider under the desk when every way out is blocked', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  rooms.push(host);
  await poll(() => host.state.players.size).toBe(1);
  // Stand in front of the counter, reach over it and hide.
  await walk(host, { x: -6, y: 0, z: 6.1 }, 200);
  await hide(host, C.desk);
  await poll(() => occupant(host, C.desk)).toBe(host.sessionId);
  send(host, 'exit', C.desk);
  await delay(300);
  expect(occupant(host, C.desk)).toBe(host.sessionId);
  expect(near(feet(host), deskHidingSpot(C.desk).feet)).toBe(true);
}, 30000);

it('lets a seeker tag a hider under a desk, jailing them and freeing the desk, and frees it when a round starts', async () => {
  const endpoint = await start({
    huntMap: HUNT_MAP, huntRules: { headStartSeconds: 3, huntSeconds: 60 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other);
  await poll(() => host.state.players.size).toBe(2);

  // In the lobby, anyone may hide. Starting the round moves everyone to their spawns and frees the desk.
  await hide(host, HUNT_DESK.desk);
  await poll(() => occupant(other, HUNT_DESK.desk)).toBe(host.sessionId);
  await startMatch(host, other);
  await poll(() => host.state.round.phase).toBe('head-start');
  await poll(() => occupant(other, HUNT_DESK.desk)).toBe('');
  const seeker = [host, other].find(room => room.state.round.participants.get(room.sessionId)?.team === 'seeker')!;
  const hider = seeker === host ? other : host;
  const hiderId = hider.sessionId;

  // The hider goes back and lies under the desk during the head start.
  await walk(hider, { x: -3, y: 0, z: 0 }, 150);
  await hide(hider, HUNT_DESK.desk);
  await poll(() => occupant(seeker, HUNT_DESK.desk)).toBe(hiderId);

  // Once the hunt is on, the seeker stands at the end of the desk, close enough to tag but with its side panel in the
  // way: refused.
  const notices: string[] = [];
  seeker.onMessage('notice', (notice: { text: string }) => { notices.push(notice.text); });
  seeker.send('depth', { kind: 'sync' });
  await poll(() => seeker.state.round.phase, 6000).toBe('hunting');
  await walk(seeker, { x: -4.6, y: 0, z: -0.4 }, 200);
  await walk(seeker, { x: -4.6, y: 0, z: -1.7 }, 80);
  seeker.send('hunt', { kind: 'tag', targetId: hiderId });
  await poll(() => notices.at(-1)).toBe('Capture blocked. Clear the line of sight.');
  expect(seeker.state.round.participants.get(hiderId)?.status).toBe('active');
  expect(occupant(seeker, HUNT_DESK.desk)).toBe(hiderId);

  // From beside the chair, the body is in the open: tagged, jailed, and the desk is free again.
  await walk(seeker, { x: -4.6, y: 0, z: -0.4 }, 80);
  await walk(seeker, { x: -3.6, y: 0, z: -0.5 }, 80);
  // Turned away, the tag is refused; facing the hider, it lands.
  await faceAway(seeker, feet(seeker, hiderId));
  seeker.send('hunt', { kind: 'tag', targetId: hiderId });
  await poll(() => notices.at(-1)).toBe('Face the hider to tag.');
  expect(seeker.state.round.participants.get(hiderId)?.status).toBe('active');
  await face(seeker, feet(seeker, hiderId));
  seeker.send('hunt', { kind: 'tag', targetId: hiderId });
  await poll(() => seeker.state.round.participants.get(hiderId)?.status).toBe('jailed');
  await poll(() => occupant(seeker, HUNT_DESK.desk)).toBe('');
  await poll(() => near(feet(seeker, hiderId), HUNT_FIXTURE.jailSpawn, 0.3)).toBe(true);

  // A seeker can hide too.
  await walk(seeker, { x: -3, y: 0, z: 0 }, 100);
  await hide(seeker, HUNT_DESK.desk);
  await poll(() => occupant(hider, HUNT_DESK.desk)).toBe(seeker.sessionId);
}, 40000);
