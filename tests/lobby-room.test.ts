import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { HUNT_PROTOCOL, HUNT_ROOM, IDLE, ROOM_TYPE, TOWER_ROOM, startBlock } from '@hop/shared';
import type { HuntAction, LobbySeat, Team } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { createServer } from '../packages/server/src/server.js';
import { startMatch } from './match.js';

type Seat = Room<unknown, HuntState>;
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Room[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.all(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});

const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
async function serve(rules: Parameters<typeof createServer>[0] = {}) {
  const instance = await createServer({ handleSignals: false, ...rules });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
}
async function gather(endpoint: string, players: number) {
  const host: Seat = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  rooms.push(host);
  const all = [host];
  while (all.length < players) all.push(await join(endpoint, host.roomId));
  await poll(() => host.state.round.seats.size).toBe(players);
  return all;
}
async function join(endpoint: string, code: string): Promise<Seat> {
  const room = await new Client(endpoint).joinById<HuntState>(code, options, HuntState);
  rooms.push(room);
  return room;
}
const poll = <T>(read: () => T, timeout = 3500) => expect.poll(read, { interval: 20, timeout });
const act = (room: Seat, action: HuntAction) => room.send('hunt', action);
const seat = (host: Seat, who: Seat) => host.state.round.seats.get(who.sessionId)!;
const teams = (host: Seat) => Array.from(host.state.round.seats.values(), ({ team }) => team).join(' ');

it('says why a game cannot start yet', () => {
  const seats = (...all: [boolean, Team][]) => all.map(([ready, team], index): [string, LobbySeat] => [`p${index}`, { ready, team }]);
  const check = (teamMode: 'random' | 'selected', ...all: [boolean, Team][]) => startBlock({ hostId: 'p0', teamMode, seats: seats(...all) });
  expect(check('random', [false, 'hider'])).toBe('players');
  expect(check('random', [false, 'hider'], [false, 'hider'])).toBe('ready');
  // The host need not be ready, and random games do not mind who picked what.
  expect(check('random', [false, 'hider'], [true, 'hider'])).toBeUndefined();
  expect(check('selected', [false, 'hider'], [true, 'hider'])).toBe('teams');
  expect(check('selected', [false, 'seeker'], [true, 'seeker'])).toBe('teams');
  expect(check('selected', [false, 'seeker'], [true, 'hider'])).toBeUndefined();
});

it('starts only for the host, once everyone else is ready, and holds the head start until every map is loaded', async () => {
  const endpoint = await serve({ huntRules: { headStartSeconds: 5 } });
  const [host, a, b] = await gather(endpoint, 3);
  act(host, { kind: 'start' });
  act(a, { kind: 'ready', ready: true });
  await poll(() => seat(host, a).ready).toBe(true);
  act(host, { kind: 'start' });
  act(b, { kind: 'ready', ready: true });
  act(b, { kind: 'start' });
  await poll(() => seat(host, b).ready).toBe(true);
  await delay(120);
  expect(host.state.round.phase).toBe('waiting');
  // Ready can be taken back.
  act(a, { kind: 'ready', ready: false });
  await poll(() => seat(host, a).ready).toBe(false);
  act(host, { kind: 'start' });
  await delay(120);
  expect(host.state.round.phase).toBe('waiting');
  act(a, { kind: 'ready', ready: true });
  await poll(() => seat(host, a).ready).toBe(true);
  act(host, { kind: 'start' });
  await poll(() => host.state.round.phase).toBe('loading');

  for (const room of [host, a]) act(room, { kind: 'loaded' });
  const hider = [host, a, b].find(room => host.state.round.participants.get(room.sessionId)?.team === 'hider')!;
  const { x } = host.state.players.get(hider.sessionId)!;
  for (let seq = 1; seq <= 10; seq++) {
    hider.send('input', { ...IDLE, x: 1, seq });
    await delay(34);
  }
  expect(host.state.round.phase).toBe('loading');
  expect(host.state.players.get(hider.sessionId)!.x).toBeCloseTo(x, 3);
  act(b, { kind: 'loaded' });
  await poll(() => host.state.round.phase).toBe('head-start');
  expect(host.state.round.remainingMs).toBeGreaterThan(4000);
});

it('starts without a player whose map takes too long, and without one who leaves while it loads', async () => {
  const endpoint = await serve({ huntRules: { headStartSeconds: 5, loadSeconds: 0.6 } });
  const [host, slow] = await gather(endpoint, 2);
  act(slow, { kind: 'ready', ready: true });
  await poll(() => seat(host, slow).ready).toBe(true);
  act(host, { kind: 'start' });
  await poll(() => host.state.round.phase).toBe('loading');
  act(host, { kind: 'loaded' });
  await poll(() => host.state.round.phase, 2000).toBe('head-start');
  const other = await serve({ huntRules: { headStartSeconds: 5, loadSeconds: 60 }, huntRandomIndex: () => 0 });
  const [first, second, third] = await gather(other, 3);
  for (const room of [second, third]) act(room, { kind: 'ready', ready: true });
  await poll(() => seat(first, second).ready && seat(first, third).ready).toBe(true);
  act(first, { kind: 'start' });
  await poll(() => first.state.round.phase).toBe('loading');
  for (const room of [first, second]) act(room, { kind: 'loaded' });
  await delay(120);
  expect(first.state.round.phase).toBe('loading');
  await third.leave();
  await poll(() => first.state.round.phase).toBe('head-start');
});

it('turns new players away from the start until everyone is back in the lobby', async () => {
  const endpoint = await serve({ huntRules: { headStartSeconds: 0, huntSeconds: 1, resultSeconds: 1.2 } });
  const [host, guest] = await gather(endpoint, 2);
  act(guest, { kind: 'ready', ready: true });
  await poll(() => seat(host, guest).ready).toBe(true);
  act(host, { kind: 'start' });
  for (const phase of ['loading', 'hunting', 'finished'] as const) {
    await poll(() => host.state.round.phase).toBe(phase);
    await expect(join(endpoint, host.roomId), phase).rejects.toThrow(/is locked/);
    if (phase === 'loading') for (const room of [host, guest]) act(room, { kind: 'loaded' });
  }
  await poll(() => host.state.round.phase).toBe('waiting');
  expect(seat(host, guest).ready).toBe(false);
  await join(endpoint, host.roomId);
  await poll(() => host.state.round.seats.size).toBe(3);
});

it('lets players jump between selected teams, up to five on one side, and plays the teams they chose', async () => {
  const endpoint = await serve({ huntRules: { headStartSeconds: 5 } });
  const all = await gather(endpoint, 6);
  const [host, ...others] = all;
  // Teams cannot be picked while they are random, and only the host changes that.
  act(others[0], { kind: 'team', team: 'seeker' });
  act(others[0], { kind: 'settings', teamMode: 'selected' });
  await delay(120);
  expect(host.state.round.teamMode).toBe('random');
  act(host, { kind: 'settings', seekerCount: 1 });
  act(host, { kind: 'settings', teamMode: 'selected' });
  await poll(() => host.state.round.teamMode).toBe('selected');
  // They begin with the numbers of the random game.
  expect(teams(host)).toBe('hider hider hider hider hider seeker');
  // Five is the most: a sixth hider is refused.
  act(others[4], { kind: 'team', team: 'hider' });
  await delay(120);
  expect(seat(host, others[4]).team).toBe('seeker');
  for (const room of others.slice(0, 4)) act(room, { kind: 'team', team: 'seeker' });
  await poll(() => teams(host)).toBe('hider seeker seeker seeker seeker seeker');
  await startMatch(host, ...others);
  const { participants } = host.state.round;
  expect(Array.from(participants.values()).filter(({ team }) => team === 'seeker')).toHaveLength(5);
  expect(participants.get(host.sessionId)?.team).toBe('hider');
  // Nobody starts on top of anybody else.
  const spots = Array.from(host.state.players.values(), ({ x, z }) => ({ x, z }));
  for (const [index, spot] of spots.entries()) for (const other of spots.slice(index + 1)) {
    expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(0.8);
  }
});

it('hands the lobby to the next player when the host leaves', async () => {
  const [host, next] = await gather(await serve(), 3);
  await host.leave();
  await poll(() => next.state.round.hostId).toBe(next.sessionId);
  expect(next.state.round.seats.size).toBe(2);
});

it('keeps practice for one player', async () => {
  const endpoint = await serve();
  for (const kind of [ROOM_TYPE, TOWER_ROOM]) {
    const alone = await new Client(endpoint).create(kind, options);
    rooms.push(alone);
    await expect(new Client(endpoint).joinById(alone.roomId, options), kind).rejects.toThrow(/is locked/);
  }
});
