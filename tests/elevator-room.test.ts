import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import {
  HUNT_PROTOCOL, HUNT_ROOM, IDLE, OFFICE_HUNT_MAP, OFFICE_MAP, ROOM_TYPE, callButtonAt, carButtons, insideCar,
} from '@hop/shared';
import type { ElevatorRequest, HuntMap, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, faceAway, nextSeq } from './facing.js';

const [LEFT, RIGHT] = OFFICE_MAP.elevators!;
const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
// The Office Building with everyone starting in the elevator lobbies: four on floor 1, two on floor 2.
const LOBBY_SPAWNS = [at(15.6, 0.06, -9.6), at(15.6, 0.06, -8.2), at(18.2, 0.06, -9.6), at(18.2, 0.06, -8.2),
  at(18.2, 4.06, -9.6), at(16.9, 4.06, -8.2)];
const PRACTICE: MapDefinition = { ...OFFICE_MAP, spawns: LOBBY_SPAWNS };
const HUNT: HuntMap = { ...OFFICE_HUNT_MAP, spawns: LOBBY_SPAWNS, seekerSpawns: [at(16.9, 0.06, -7), at(15.2, 0.06, -6.8), ...OFFICE_HUNT_MAP.seekerSpawns.slice(2)] };

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'connection' | 'leave' | 'roomId'> &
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

const poll = <T>(read: () => T, timeout = 6000) => expect.poll(read, { interval: 20, timeout });
const feet = (room: Seat) => room.state.players.get(room.sessionId)!;
const car = (room: Seat, id = LEFT.id) => room.state.elevators.get(id)!;
const SPECS = new Map([LEFT, RIGHT].map(spec => [spec.id, spec]));
// Where the button for a request is: the landing call button, or the button inside the car.
function buttonFor(room: Seat, request: ElevatorRequest) {
  const spec = SPECS.get(request.elevatorId)!;
  if (request.kind === 'call') return callButtonAt(spec, request.floor);
  return carButtons(spec, car(room, spec.id).y).find(button => button.request.kind === request.kind &&
    (request.kind !== 'select' || (button.request.kind === 'select' && button.request.floor === request.floor)))!.position;
}
// Presses a button the way a player does: look at it, then use it.
async function press(room: Seat, request: ElevatorRequest) {
  await face(room, buttonFor(room, request));
  room.send('elevator', request);
}

async function walkTo(room: Seat, goal: Pick<Vec3, 'x' | 'z'>, tolerance = 0.3) {
  const input = (value: Partial<Movement>) => room.send('input', { ...IDLE, ...value, seq: nextSeq(room) });
  for (let i = 0; i < 150; i++) {
    const from = feet(room);
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const gap = Math.hypot(dx, dz);
    if (gap < tolerance * 0.8) break;
    const scale = 1 / Math.max(gap, 0.85);
    input({ x: dx * scale, z: dz * scale });
    await delay(34);
  }
  input({});
  await delay(150);
  const end = feet(room);
  if (Math.hypot(goal.x - end.x, goal.z - end.z) > tolerance) throw new Error(`Did not reach (${goal.x}, ${goal.z}); at ${end.x}, ${end.z}`);
}
// Holds a direction for a while, as a player trying to walk somewhere would.
async function push(room: Seat, move: Partial<Movement>, ms: number) {
  for (let i = 0; i < ms / 34; i++) { room.send('input', { ...IDLE, ...move, seq: nextSeq(room) }); await delay(34); }
  room.send('input', { ...IDLE, seq: nextSeq(room) });
  await delay(150);
}

it('runs the two elevators independently, for every client, and carries two riders to different floors', async () => {
  const endpoint = await start({ map: PRACTICE });
  const a = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  rooms.push(a);
  const others: Seat[] = [];
  for (let i = 0; i < 4; i++) {
    const seat = await new Client(endpoint).joinById<PracticeState>(a.roomId, { name: 'Tester' }, PracticeState);
    rooms.push(seat);
    others.push(seat);
  }
  const [b, c, , upstairs] = others;
  const everyone = [a, ...others];
  await poll(() => upstairs.state.players.size).toBe(5);
  expect(feet(upstairs).y).toBeGreaterThan(3.9);
  for (const room of everyone) {
    expect(car(room).y).toBe(0);
    expect(car(room, RIGHT.id).y).toBe(0);
  }

  // Floor 2 calls the right elevator: only the right car travels up; the left one never moves or opens.
  await press(upstairs, { kind: 'call', elevatorId: RIGHT.id, floor: 1 });
  await poll(() => car(upstairs, RIGHT.id).phase).toBe('moving');
  await poll(() => car(a, RIGHT.id).y).toBeGreaterThan(1);
  expect(car(a).phase).toBe('idle');
  expect(car(a).y).toBe(0);
  expect(car(a).door).toBe(0);
  await poll(() => car(c, RIGHT.id).phase, 8000).toBe('open');
  for (const room of everyone) expect(car(room, RIGHT.id).y).toBe(4);
  expect(car(a).door).toBe(0);

  // A presses a floor button from the lobby: refused, they are not in the car. A far-away call is refused too.
  await press(a, { kind: 'select', elevatorId: LEFT.id, floor: 2 });
  await press(a, { kind: 'call', elevatorId: LEFT.id, floor: 2 });
  await delay(300);
  expect(car(a).carCalls | car(a).hallCalls).toBe(0);

  // A calls the left elevator, which is already on floor 1: it opens without travelling.
  await press(a, { kind: 'call', elevatorId: LEFT.id, floor: 0 });
  await poll(() => car(b).phase).toBe('open');
  expect(car(b).y).toBe(0);
  // A and B walk in; A chooses floor 3 and B floor 2. The car stops at 2 first, then 3.
  await walkTo(a, { x: LEFT.x - 0.5, z: -13.4 });
  await walkTo(b, { x: LEFT.x + 0.5, z: -13.4 });
  for (const rider of [a, b]) expect(insideCar(LEFT, 0, feet(rider))).toBe(true);
  // Turned away from the buttons, a press does nothing: the server checks the player looks toward the button.
  await faceAway(b, buttonFor(b, { kind: 'select', elevatorId: LEFT.id, floor: 1 }));
  b.send('elevator', { kind: 'select', elevatorId: LEFT.id, floor: 1 });
  await delay(300);
  expect(car(c).carCalls).toBe(0);
  await press(a, { kind: 'select', elevatorId: LEFT.id, floor: 2 });
  await press(b, { kind: 'select', elevatorId: LEFT.id, floor: 1 });
  await poll(() => car(c).carCalls).toBe(0b110);
  await poll(() => car(c).phase, 8000).toBe('moving');
  // Both riders travel with the car, and every client agrees where it is.
  await poll(() => car(c).y).toBeGreaterThan(2);
  expect(Math.abs(feet(a).y - car(a).y)).toBeLessThan(0.15);
  await poll(() => car(c).phase, 8000).toBe('open');
  expect(car(c).y).toBe(4);
  for (const room of everyone) expect(car(room).y).toBe(4);
  for (const rider of [a, b]) expect(feet(rider).y).toBeGreaterThan(3.9);
  // B steps out on floor 2; A rides on to floor 3 alone.
  await walkTo(b, { x: LEFT.x + 0.5, z: -10 });
  await poll(() => car(c).y, 15000).toBe(8);
  await poll(() => car(c).phase).toBe('open');
  expect(feet(a).y).toBeGreaterThan(7.9);
  expect(feet(b).y).toBeGreaterThan(3.9);
  expect(feet(b).y).toBeLessThan(4.2);
  expect(car(c, RIGHT.id).y).toBe(4);
}, 60000);

it('stops both elevators dead in a blackout, keeps riders in, refuses buttons, and finishes the trip afterwards', async () => {
  const endpoint = await start({
    huntMap: HUNT, huntRules: { headStartSeconds: 0, huntSeconds: 90 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  const third = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other, third);
  await poll(() => host.state.players.size).toBe(3);
  await startMatch(host, other, third);
  await poll(() => host.state.round.phase).toBe('hunting');
  const team = (room: Seat) => (room as unknown as Room<unknown, HuntState>).state.round.participants.get(room.sessionId);
  const hiders = [host, other, third].filter(room => team(room)?.team === 'hider');
  const rider = hiders.find(room => room !== host)!;
  expect(team(host)?.status).toBe('active');
  // Round start: both cars on floor 1, doors shut.
  expect([car(host).y, car(host).door, car(host, RIGHT.id).y]).toEqual([0, 0, 0]);

  // The rider calls the left car (already here), steps in and chooses floor 3. The right car goes up empty.
  await walkTo(rider, { x: LEFT.x, z: -10 });
  await press(rider, { kind: 'call', elevatorId: LEFT.id, floor: 0 });
  await poll(() => car(host).phase).toBe('open');
  await walkTo(rider, { x: LEFT.x, z: -13.4 });
  await press(rider, { kind: 'select', elevatorId: LEFT.id, floor: 2 });
  await walkTo(third === rider ? other : third, { x: RIGHT.x, z: -10 });
  await press(third === rider ? other : third, { kind: 'call', elevatorId: RIGHT.id, floor: 0 });
  await poll(() => car(host).y, 12000).toBeGreaterThan(2.5);

  // Blackout mid-trip: both cars stop where they are, without snapping to a floor, and show no power.
  host.send('depth', { kind: 'blackout' });
  await poll(() => car(rider).powered).toBe(false);
  await delay(150);
  const stopped = car(rider).y;
  expect([0, 4, 8]).not.toContain(stopped);
  expect(car(rider).speed).toBe(0);
  expect(car(rider).door).toBe(0);
  const right = { y: car(host, RIGHT.id).y, door: car(host, RIGHT.id).door };
  // The rider tries every way out, and every button: nothing changes.
  for (const way of [{ z: 1 }, { z: -1 }, { x: 1 }, { x: -1 }]) await push(rider, { ...way, sprint: true }, 500);
  await press(rider, { kind: 'open', elevatorId: LEFT.id });
  await press(rider, { kind: 'select', elevatorId: LEFT.id, floor: 0 });
  await press(host, { kind: 'call', elevatorId: LEFT.id, floor: 0 });
  await delay(300);
  expect(car(host).y).toBe(stopped);
  expect(car(host).door).toBe(0);
  expect(car(host).carCalls).toBe(1 << 2);
  expect(insideCar(LEFT, stopped, feet(rider))).toBe(true);
  expect(Math.abs(feet(rider).y - stopped)).toBeLessThan(0.1);
  expect({ y: car(host, RIGHT.id).y, door: car(host, RIGHT.id).door }).toEqual(right);

  // Power returns after the 8-second blackout: the trip carries on to floor 3 by itself and the doors open there.
  await poll(() => car(host).powered, 12000).toBe(true);
  await poll(() => car(host).phase, 12000).toBe('open');
  expect(car(host).y).toBe(8);
  expect(feet(rider).y).toBeGreaterThan(7.9);
  // Every client saw the same thing.
  for (const room of [host, other, third]) expect([car(room).y, car(room).phase]).toEqual([8, 'open']);
}, 90000);
