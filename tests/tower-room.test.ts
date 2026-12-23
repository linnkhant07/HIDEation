import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { HUNT_PROTOCOL, IDLE, OFFICE_HUNT_ROOM, PLAN_D, PLAN_W, ROOM_TYPE, TOWER_HUNT_ROOM, TOWER_MAP, TOWER_PLANS, TOWER_ROOF_Y, INTERACT_DISTANCE, ROOM_NAMES, carButtons, deskExitSpots, deskReach, distance, floorY, lockerReach } from '@hop/shared';
import type { CctvStatus, MapDefinition, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, nextSeq } from './facing.js';

type Seat = Room<unknown, HuntState>;
type Player = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'state'>;
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});
const poll = <T>(read: () => T, timeout = 5000) => expect.poll(read, { interval: 20, timeout });
const feet = (room: Player) => room.state.players.get(room.sessionId)!;
const at = (room: Player) => { const { x, y, z } = feet(room); return { x, y, z }; };

async function walkToward(room: Player, goal: Pick<Vec3, 'x' | 'z'>, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    const [dx, dz] = [goal.x - feet(room).x, goal.z - feet(room).z];
    const gap = Math.hypot(dx, dz);
    if (gap < 0.25) break;
    room.send('input', { ...IDLE, x: dx / Math.max(gap, 0.85), z: dz / Math.max(gap, 0.85), seq: nextSeq(room) });
    await delay(34);
  }
  room.send('input', { ...IDLE, seq: nextSeq(room) });
  await delay(150);
}

it('starts a match with both teams in the jail: hiders walk out by its doors while the seeker is held until the hunt begins', async () => {
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, huntRules: { headStartSeconds: 7, huntSeconds: 60 }, huntRandomIndex: () => 0 });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };

  // The test map's match room is a different room type on its own map.
  const test = await new Client(endpoint).create<HuntState>(OFFICE_HUNT_ROOM, options, HuntState);
  rooms.push(test);
  const host = await new Client(endpoint).create<HuntState>(TOWER_HUNT_ROOM, options, HuntState);
  rooms.push(host);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(other);
  await poll(() => host.state.players.size).toBe(2);
  await poll(() => test.state.doors.size).toBeGreaterThan(0);
  expect(host.state.doors.size).toBe(TOWER_MAP.doors!.length);
  expect(test.state.doors.size).not.toBe(host.state.doors.size);

  await startMatch(host, other);
  await poll(() => host.state.round.phase).toBe('head-start');
  const seeker = [host, other].find(room => room.state.round.participants.get(room.sessionId)?.team === 'seeker')!;
  const hider = seeker === host ? other : host;
  const [x0, z0, x1, z1] = TOWER_PLANS[0].find(room => room.id === 'jail')!.rect;
  const inJail = ({ x, z }: Vec3) => x + PLAN_W / 2 > x0 && x + PLAN_W / 2 < x1 && z + PLAN_D / 2 > z0 && z + PLAN_D / 2 < z1;
  await poll(() => inJail(at(seeker)) && inJail(at(hider))).toBe(true);

  // The south door of the jail, used the way a player does: walk up, look at it, open it, walk through.
  const gate = TOWER_MAP.doors!.find(door => door.id.startsWith('f1-jail-s'))!;
  const held = at(seeker);
  await Promise.all([walkToward(seeker, { x: 0, z: 10 }, 20), walkToward(hider, { x: 0, z: gate.center.z - 1.6 }, 60)]);
  expect(Math.hypot(at(seeker).x - held.x, at(seeker).z - held.z)).toBeLessThan(0.05);
  await face(hider, gate.center);
  hider.send('door', { kind: 'toggle', doorId: gate.id });
  await poll(() => seeker.state.doors.get(gate.id)?.open).toBe(true);
  await delay(500);
  await walkToward(hider, { x: 0, z: gate.center.z + 2 }, 80);
  expect(inJail(at(hider))).toBe(false);

  // The same walk works for the seeker once the server starts the hunt.
  await poll(() => host.state.round.phase, 9000).toBe('hunting');
  await walkToward(seeker, { x: 0, z: gate.center.z - 1.6 }, 60);
  expect(Math.hypot(at(seeker).x - held.x, at(seeker).z - held.z)).toBeGreaterThan(1);
}, 30000);

it('works in a real room: shut in a cubicle, lockers by their full ID, and every camera from a monitor', async () => {
  const cubicle = TOWER_MAP.doors!.find(door => door.id.includes('cubicle') && door.label.startsWith('Male'))!;
  const first = TOWER_MAP.lockers!.find(locker => locker.id === '1A01')!;
  const monitor = TOWER_MAP.depth!.monitors![0];
  const floor = (x: number, z: number): Vec3 => ({ x, y: 0.06, z });
  // The real map, with the three players starting at what they are here to use.
  const spawns = [
    floor(cubicle.center.x, cubicle.center.z + 1.1), floor(first.front.x, first.front.z + first.facing),
    floor(monitor.position.x + monitor.facing.x * 1.1, monitor.position.z), ...TOWER_MAP.spawns.slice(3),
  ];
  const map: MapDefinition = { ...TOWER_MAP, spawns };
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, map, lockerItemChance: 1 });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  const c = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(...[a, b, c] as unknown as Seat[]);
  await poll(() => c.state.players.size).toBe(3);

  // In through the door, which swings into the cubicle; shut it from inside; open it, now outward; and out.
  const door = () => b.state.doors.get(cubicle.id)!;
  const toggle = async () => { await face(a, cubicle.center); a.send('door', { kind: 'toggle', doorId: cubicle.id }); };
  await toggle();
  await poll(() => door().angle).toBeCloseTo(Math.PI / 2, 3);
  await walkToward(a, { x: cubicle.center.x, z: cubicle.center.z - 1.1 }, 60);
  expect(at(a).z).toBeLessThan(cubicle.center.z - 0.7);
  await toggle();
  await poll(() => door().angle).toBe(0);
  expect(door().open).toBe(false);
  expect(at(a).z).toBeLessThan(cubicle.center.z - 0.35);
  await toggle();
  await poll(() => door().angle).toBeCloseTo(-Math.PI / 2, 3);
  await walkToward(a, { x: cubicle.center.x, z: cubicle.center.z + 1 }, 60);
  expect(at(a).z).toBeGreaterThan(cubicle.center.z + 0.7);

  // Lockers 1A01 and 1B01 both show 01. Using one leaves the other alone, and its item goes into the bag.
  expect(b.state.lockers.size).toBe(TOWER_MAP.lockers!.length);
  await face(b, first.front);
  b.send('locker', { kind: 'toggle', lockerId: '1A01' });
  await poll(() => a.state.lockers.get('1A01')?.open).toBe(true);
  expect(a.state.lockers.get('1B01')?.open).toBe(false);
  expect(a.state.lockers.get('1A01')?.item).not.toBe('');
  await delay(500);
  b.send('locker', { kind: 'pickup', lockerId: '1A01' });
  await poll(() => a.state.lockers.get('1A01')?.item).toBe('');

  // Every camera can be picked from the jail's monitor, and shows that it is being watched.
  let status: CctvStatus | undefined;
  c.onMessage<CctvStatus>('cctv', message => { status = message; });
  await face(c, monitor.position);
  c.send('cctv', { kind: 'open', monitorId: monitor.id });
  await poll(() => status?.open).toBe(true);
  expect(a.state.cctv.size).toBe(TOWER_MAP.depth!.cameras.length);
  for (const { id } of TOWER_MAP.depth!.cameras) {
    c.send('cctv', { kind: 'select', cameraId: id });
    await poll(() => a.state.cctv.get(id)?.watchers).toBe(1);
  }
}, 40000);

it('works on floor 2 in a real room: a desk to hide under, and a small locker whose number repeats on floor 1', async () => {
  const desk = TOWER_MAP.desks!.find(entry => entry.id.startsWith('f2-') && entry.label.startsWith(ROOM_NAMES.cubicleHall))!;
  const first = TOWER_MAP.lockers!.find(locker => locker.id === '2A01')!;
  const reach = deskReach(desk);
  // Beside the desk, where a hider comes out, clear of its chair.
  const beside = deskExitSpots(desk).find(p => distance({ ...p, y: p.y + 1 }, reach) < INTERACT_DISTANCE && !TOWER_MAP.solids.some(({ center, size }) =>
    Math.abs(center.x - p.x) < size.x / 2 + 0.35 && Math.abs(center.z - p.z) < size.z / 2 + 0.35 && Math.abs(center.y - p.y - 1) < size.y / 2 + 0.8))!;
  const map: MapDefinition = { ...TOWER_MAP, spawns: [
    { ...beside, y: floorY(2) + 0.06 }, { x: first.front.x, y: floorY(2) + 0.06, z: first.front.z + first.facing },
    ...TOWER_MAP.spawns.slice(2),
  ] };
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, map, lockerItemChance: 1 });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(...[a, b] as unknown as Seat[]);
  await poll(() => b.state.players.size).toBe(2);
  await poll(() => Math.abs(at(a).y - floorY(2)) < 0.2).toBe(true);

  await face(a, reach);
  a.send('desk', { kind: 'hide', deskId: desk.id });
  await poll(() => b.state.desks.get(desk.id)?.occupant).toBe(a.sessionId);

  await face(b, first.front);
  b.send('locker', { kind: 'toggle', lockerId: '2A01' });
  await poll(() => a.state.lockers.get('2A01')?.open).toBe(true);
  expect(a.state.lockers.get('1A01')?.open).toBe(false);
}, 30000);

it('works on the rooftop in a real room: both elevators ride up to R on their own, and a shed locker hides a player for everyone', async () => {
  const R = TOWER_ROOF_Y;
  const [left, right] = TOWER_MAP.elevators!;
  const locker = TOWER_MAP.lockers!.find(entry => entry.id === '6L01')!;
  // Two players in the two cars on floor 1, and one on the roof in front of the shed's first locker.
  const map: MapDefinition = { ...TOWER_MAP, spawns: [
    { x: left.x, y: 0.06, z: left.z }, { x: right.x, y: 0.06, z: right.z },
    { x: locker.front.x, y: R + 0.06, z: locker.front.z + locker.facing }, ...TOWER_MAP.spawns.slice(3),
  ] };
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, map, lockerItemChance: 0 });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const b = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  const c = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(...[a, b, c] as unknown as Seat[]);
  await poll(() => c.state.players.size).toBe(3);
  await poll(() => Math.abs(at(c).y - R) < 0.2).toBe(true);

  // Each rider presses R (the sixth button) in their own car.
  const press = async (room: Player, spec: typeof left) => {
    const button = carButtons(spec, 0).find(entry => entry.request.kind === 'select' && entry.request.floor === 5)!;
    await face(room, button.position);
    room.send('elevator', { kind: 'select', elevatorId: spec.id, floor: 5 });
  };
  await press(a, left);
  await press(b, right);
  // The third player, on the roof, sees both cars arrive and open, and both riders standing at R.
  for (const [spec, rider] of [[left, a], [right, b]] as const) {
    await poll(() => { const car = c.state.elevators.get(spec.id)!; return Math.abs(car.y - R) < 0.01 && car.door > 0.9; }, 40000).toBe(true);
    await poll(() => Math.abs(c.state.players.get(rider.sessionId)!.y - R) < 0.2).toBe(true);
  }

  // Out of the left car, through the lobby and onto the deck under the canopy.
  await walkToward(a, { x: 30 - PLAN_W / 2, z: 9 - PLAN_D / 2 }, 200);
  expect(Math.abs(at(a).y - R)).toBeLessThan(0.2);
  expect(at(a).z + PLAN_D / 2).toBeGreaterThan(8);

  // In the shed: open locker 6L01 and hide in it. Everyone sees who is inside.
  await face(c, lockerReach(locker));
  c.send('locker', { kind: 'toggle', lockerId: locker.id });
  await poll(() => a.state.lockers.get(locker.id)?.open).toBe(true);
  await delay(600);
  c.send('locker', { kind: 'hide', lockerId: locker.id });
  await poll(() => b.state.lockers.get(locker.id)?.occupant).toBe(c.sessionId);
}, 90000);
