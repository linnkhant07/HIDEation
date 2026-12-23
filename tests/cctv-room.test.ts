import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, ROOM_TYPE, monitorDesk, turnLimits } from '@hop/shared';
import type { CameraAnchor, CctvMonitor, CctvRequest, CctvStatus, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, faceAway, nextSeq } from './facing.js';

// Practice map: a monitor at the origin facing +z, three spawns in reach of it and three far away.
const MONITOR: CctvMonitor = { id: 'desk-monitor', label: 'Monitor', position: { x: 0, y: 1.15, z: 0 }, facing: { x: 0, z: 1 } };
const CAMERAS: CameraAnchor[] = [-9, -3, 3, 9].map((x, i) => ({
  id: `cam-${i + 1}`, label: `Area ${i + 1}`, position: { x, y: 3, z: -9 }, lookAt: { x, y: 0, z: 0 },
}));
const PRACTICE_MAP: MapDefinition = {
  id: 'cctv-test', name: 'CCTV test',
  solids: [{ id: 'ground', center: { x: 0.3, y: -0.5, z: 0.3 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' }, monitorDesk(MONITOR)],
  spawns: [[0, 1.5], [0.8, 1.5], [-0.8, 1.5], [8, 8], [9, 8], [10, 8]].map(([x, z]) => ({ x, y: 0.05, z })),
  interactions: [],
  depth: { stations: [], cameras: CAMERAS, monitors: [MONITOR] },
};

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'connection' | 'leave' | 'roomId' | 'onMessage'> &
  { state: PracticeState };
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
const lights = (room: Seat, ids = CAMERAS.map(camera => camera.id)) => ids.map(id => room.state.cctv.get(id)?.watchers ?? -1);
function watch(room: Seat) {
  const inbox: CctvStatus[] = [];
  room.onMessage<CctvStatus>('cctv', status => inbox.push(status));
  return {
    inbox,
    last: () => inbox.at(-1),
    send: (request: CctvRequest) => room.send('cctv', request),
  };
}
const feet = (room: Seat) => room.state.players.get(room.sessionId)!;

it('lets several players watch different cameras at once and lights exactly the watched cameras for everyone', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  rooms.push(a);
  const others: Seat[] = [];
  for (let i = 0; i < 3; i++) {
    const seat = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
    rooms.push(seat);
    others.push(seat);
  }
  const [b, c, far] = others;
  await poll(() => far.state.players.size).toBe(4);
  const [A, B, C, FAR] = [a, b, c, far].map(watch);
  const open = { kind: 'open', monitorId: MONITOR.id } as const;
  for (const room of [a, b, c, far]) expect(lights(room)).toEqual([0, 0, 0, 0]);

  // Far from the monitor: refused, nothing lights up. There is no other way in.
  FAR.send(open);
  far.send('depth', { kind: 'camera', cameraId: 'cam-1' });
  await poll(() => FAR.last()).toEqual({ open: false, reason: 'denied' });

  // A watches camera 1, B camera 3, C camera 2. Every client sees the same three lights.
  A.send(open);
  await poll(() => A.last()).toEqual({ open: true, monitorId: MONITOR.id, cameraId: 'cam-1' });
  B.send(open);
  await poll(() => B.last()?.open).toBe(true);
  B.send({ kind: 'select', cameraId: 'cam-3' });
  C.send(open);
  await poll(() => C.last()?.open).toBe(true);
  C.send({ kind: 'select', cameraId: 'cam-2' });
  for (const room of [a, b, c, far]) await poll(() => lights(room)).toEqual([1, 1, 1, 0]);
  // Nobody else's view changed.
  expect(A.last()).toMatchObject({ cameraId: 'cam-1' });
  expect(B.last()).toMatchObject({ cameraId: 'cam-3' });
  expect(C.last()).toMatchObject({ cameraId: 'cam-2' });

  // A watcher stands still: movement input is ignored while watching.
  const before = feet(a);
  const stay = { x: before.x, z: before.z };
  const near = (value: number, target: number) => Math.abs(value - target) < 0.001;
  for (let seq = 1; seq <= 8; seq++) { a.send('input', { ...IDLE, x: 1, seq }); await delay(34); }
  await poll(() => feet(a).ack).toBe(8);
  expect(near(feet(a).x, stay.x) && near(feet(a).z, stay.z)).toBe(true);

  // B moves to camera 1 as well: camera 1 has two viewers, camera 3 goes dark.
  B.send({ kind: 'select', cameraId: 'cam-1' });
  await poll(() => lights(far)).toEqual([2, 1, 0, 0]);
  // A exits: camera 1 stays lit for B.
  A.send({ kind: 'close' });
  await poll(() => A.last()).toEqual({ open: false, reason: 'closed' });
  await poll(() => lights(far)).toEqual([1, 1, 0, 0]);
  // B disconnects while watching: camera 1 goes dark. C exits: everything is off.
  await b.leave();
  await poll(() => lights(far)).toEqual([0, 1, 0, 0]);
  C.send({ kind: 'close' });
  await poll(() => lights(far)).toEqual([0, 0, 0, 0]);
  // After exiting, A can walk again.
  for (let seq = 9; seq <= 20; seq++) { a.send('input', { ...IDLE, x: 1, seq }); await delay(34); }
  await poll(() => feet(a).ack).toBe(20);
  expect(feet(a).x).toBeGreaterThan(stay.x + 0.5);
}, 20000);

it('gives jailed hiders and seekers CCTV in a match, ends it on capture, and cuts every feed in a blackout', async () => {
  const endpoint = await start({
    huntMap: HUNT_FIXTURE, huntRules: { headStartSeconds: 0, huntSeconds: 60 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  // A third player keeps the round going after one hider is caught.
  const bystander = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other, bystander);
  await poll(() => host.state.players.size).toBe(3);
  await startMatch(host, other, bystander);
  await poll(() => host.state.round.phase).toBe('hunting');
  const team = (room: Seat) => (room as unknown as Room<unknown, HuntState>).state.round.participants.get(room.sessionId);
  const seeker = [host, other, bystander].find(room => team(room)?.team === 'seeker')!;
  const hider = [host, other, bystander].find(room => room !== seeker && room !== bystander)!;
  expect(team(bystander)?.team).toBe('hider');
  const ids = HUNT_FIXTURE.depth!.cameras.map(camera => camera.id);
  const [H, S] = [hider, seeker].map(watch);
  const open = { kind: 'open', monitorId: 'cell-monitor' } as const;

  // A free hider and the seeker walk up to the cell monitor and watch different cameras.
  await walkTo(hider, { x: 5, y: 0, z: 1 });
  await walkTo(hider, { x: 5, y: 0, z: 2.9 });
  await walkTo(seeker, { x: 5, y: 0, z: 1 });
  // The seeker stays outside the open cell front, within reach of the monitor.
  await walkTo(seeker, { x: 5.4, y: 0, z: 1.8 });
  // In reach but turned away, the monitor will not open: the player has to be looking at it.
  const monitor = HUNT_FIXTURE.depth!.monitors![0].position;
  await faceAway(hider, monitor);
  H.send(open);
  await poll(() => H.last()).toEqual({ open: false, reason: 'denied' });
  await face(hider, monitor);
  await face(seeker, monitor);
  H.send(open);
  await poll(() => H.last()).toMatchObject({ open: true, cameraId: ids[0] });
  S.send(open);
  await poll(() => S.last()?.open).toBe(true);
  S.send({ kind: 'select', cameraId: ids[1] });
  await poll(() => lights(hider, ids)).toEqual([1, 1]);

  // The seeker stops watching to tag the hider. Being moved to the jail ends the hider's session.
  S.send({ kind: 'close' });
  await face(seeker, seeker.state.players.get(hider.sessionId)!);
  seeker.send('hunt', { kind: 'tag', targetId: hider.sessionId });
  await poll(() => team(hider)?.status).toBe('jailed');
  await poll(() => H.last()).toEqual({ open: false, reason: 'lost-access' });
  await poll(() => lights(seeker, ids)).toEqual([0, 0]);

  // Jailed, the hider can use the cell monitor again.
  H.send(open);
  await poll(() => H.last()?.open).toBe(true);
  S.send(open);
  await poll(() => S.last()?.open).toBe(true);
  await poll(() => lights(seeker, ids)).toEqual([2, 0]);

  // A blackout cuts every feed and turns every light off; nobody can reopen until it ends.
  host.send('depth', { kind: 'blackout' });

  expect(host.state.round.phase).toBe('hunting');
  await poll(() => H.last()).toEqual({ open: false, reason: 'blackout' });
  await poll(() => S.last()).toEqual({ open: false, reason: 'blackout' });
  await poll(() => lights(hider, ids)).toEqual([0, 0]);
  H.send(open);
  await delay(200);
  expect(H.last()).toEqual({ open: false, reason: 'blackout' });
  expect(lights(hider, ids)).toEqual([0, 0]);
}, 30000);

async function walkTo(room: Seat, goal: Vec3) {
  const input = (value: Partial<Movement>) => room.send('input', { ...IDLE, ...value, seq: nextSeq(room) });
  for (let i = 0; i < 150; i++) {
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
  const at = feet(room);
  if (Math.hypot(goal.x - at.x, goal.z - at.z) > 0.4) throw new Error(`Did not reach (${goal.x}, ${goal.z}); at ${at.x}, ${at.z}`);
}

it('turns one physical camera for every viewer and every client, within its limits, from held keys only', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  const far = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(a, b, far);
  await poll(() => far.state.players.size).toBe(3);
  const [A, B] = [a, b].map(watch);
  const open = { kind: 'open', monitorId: MONITOR.id } as const;
  const aim = (room: Seat, id = 'cam-1') => room.state.cctv.get(id)!;
  const limit = turnLimits(CAMERAS[0]);
  A.send(open);
  B.send(open);
  await poll(() => [A.last()?.open, B.last()?.open]).toEqual([true, true]);

  // Out-of-range or malformed turns are ignored: nothing moves.
  for (const bad of [{ kind: 'turn', x: 50, y: 0 }, { kind: 'turn', x: 1 }, { kind: 'turn', x: '1', y: '1' }]) a.send('cctv', bad);
  await delay(300);
  expect([aim(far).yaw, aim(far).pitch]).toEqual([0, 0]);

  // A holds left and up: everyone, including a player who is not watching, sees camera 1 turn the same way.
  A.send({ kind: 'turn', x: -1, y: 1 });
  await poll(() => aim(far).yaw).toBeGreaterThan(0.1);
  await poll(() => aim(far).pitch).toBeCloseTo(limit.pitch, 4);
  // Held long enough, it stops exactly at its limits and goes no further.
  await poll(() => aim(far).yaw).toBeCloseTo(limit.yaw, 4);
  await delay(300);
  for (const room of [a, b, far]) {
    expect(aim(room).yaw).toBeCloseTo(limit.yaw, 4);
    expect(aim(room).pitch).toBeCloseTo(limit.pitch, 4);
  }
  // B pushes the other way while A still holds: the camera holds still instead of jittering.
  B.send({ kind: 'turn', x: 1, y: -1 });
  await delay(150);
  const held = aim(far).yaw;
  await delay(400);
  expect(aim(far).yaw).toBe(held);
  // A lets go: B's keys now turn it back.
  A.send({ kind: 'turn', x: 0, y: 0 });
  await poll(() => aim(far).yaw).toBeLessThan(held - 0.1);
  // B exits while holding: the camera stops where it is, and no other camera moved.
  B.send({ kind: 'close' });
  await poll(() => B.last()?.open).toBe(false);
  // The exit reply is instant, but angles arrive with the next state update (every 50 ms): let the last one land.
  await delay(200);
  const stopped = aim(far).yaw;
  await delay(400);
  expect(aim(far).yaw).toBe(stopped);
  expect(['cam-2', 'cam-3', 'cam-4'].map(id => [aim(far, id).yaw, aim(far, id).pitch])).toEqual([[0, 0], [0, 0], [0, 0]]);
}, 20000);
