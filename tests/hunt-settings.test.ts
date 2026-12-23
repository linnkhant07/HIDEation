import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import {
  HEAD_START_CHOICES, HUNT_PROTOCOL, HUNT_ROOM, IDLE, ROUND_MINUTE_CHOICES, SIM_HZ, TOWER_HUNT_ROOM, huntMovementSpeeds, huntTeamSplit,
  validHeadStart, validHuntSeekerCount, validHuntSpeed, validRoundSeconds,
} from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';

it('fills valid teams automatically and allows any split from 1v5 to 5v1', () => {
  expect(Array.from({ length: 5 }, (_, index) => huntTeamSplit(index + 2))).toEqual([
    { hiders: 1, seekers: 1 }, { hiders: 2, seekers: 1 }, { hiders: 3, seekers: 1 },
    { hiders: 3, seekers: 2 }, { hiders: 4, seekers: 2 },
  ]);
  expect(huntTeamSplit(1)).toBeUndefined();
  expect(huntTeamSplit(7)).toBeUndefined();
  expect(huntTeamSplit(4, 2)).toEqual({ hiders: 2, seekers: 2 });
  expect(huntTeamSplit(5, 1)).toEqual({ hiders: 4, seekers: 1 });
  expect(huntTeamSplit(6, 1)).toEqual({ hiders: 5, seekers: 1 });
  expect(huntTeamSplit(6, 5)).toEqual({ hiders: 1, seekers: 5 });
  // A choice too big for the players left becomes the nearest that fits.
  expect(huntTeamSplit(3, 5)).toEqual({ hiders: 1, seekers: 2 });
  for (const [players, seekers, valid] of [[3, 2, true], [6, 5, true], [6, 6, false], [6, 0, false], [2, 2, false]] as const) {
    expect(validHuntSeekerCount(players, seekers), `${seekers} of ${players}`).toBe(valid);
  }
  expect(validHuntSpeed(102)).toBe(false);
  expect(validHuntSpeed(200)).toBe(false);
});

it('starts two- and three-player rooms and only accepts host speed edits before a round', async () => {
  const { server, transport } = await createServer({
    handleSignals: false,
    huntRules: { headStartSeconds: 0 },
    huntRandomIndex: max => max - 1,
  });
  const rooms: Room<unknown, HuntState>[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const endpoint = `http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`;
    const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
    const create = async (id?: string) => {
      const client = new Client(endpoint);
      const room = id ? await client.joinById<HuntState>(id, options, HuntState)
        : await client.create<HuntState>(HUNT_ROOM, options, HuntState);
      rooms.push(room);
      return room;
    };
    const host = await create();
    const guest = await create(host.roomId);
    await expect.poll(() => host.state.players.size).toBe(2);
    guest.send('hunt', { kind: 'settings', seekerSpeed: 150 });
    host.send('hunt', { kind: 'settings', hiderSpeed: 130, seekerSpeed: 200 });
    await delay(120);
    expect(host.state.round.hiderSpeed).toBe(100);
    expect(host.state.round.seekerSpeed).toBe(100);
    host.send('hunt', { kind: 'settings', hiderSpeed: 125, seekerSpeed: 80 });
    await expect.poll(() => guest.state.round.seekerSpeed).toBe(80);
    expect(guest.state.round.hiderSpeed).toBe(125);

    await startMatch(host, guest);
    await expect.poll(() => host.state.round.phase).toBe('hunting');
    expect(host.state.round.participants.get(host.sessionId)?.team).toBe('hider');
    expect(host.state.round.participants.get(guest.sessionId)?.team).toBe('seeker');
    host.send('hunt', { kind: 'settings', seekerSpeed: 150 });
    const samples: Record<string, number[]> = { [host.sessionId]: [], [guest.sessionId]: [] };
    host.onStateChange(state => {
      for (const [id, player] of state.players) if (player.movement === 'walk') samples[id].push(player.speed);
    });
    for (let seq = 1; seq <= 8; seq++) {
      for (const room of [host, guest]) room.send('input', { ...IDLE, z: -1, seq });
      await delay(34);
    }
    expect(host.state.round.seekerSpeed).toBe(80);
    expect(samples[host.sessionId].some(speed => Math.abs(speed - huntMovementSpeeds('hider', 125).walk) < 0.05)).toBe(true);
    expect(samples[guest.sessionId].some(speed => Math.abs(speed - huntMovementSpeeds('seeker', 80).walk) < 0.05)).toBe(true);

    const trio = await create();
    const friends = [await create(trio.roomId), await create(trio.roomId)];
    await expect.poll(() => trio.state.players.size).toBe(3);
    trio.send('hunt', { kind: 'settings', seekerCount: 3 });
    await delay(120);
    expect(trio.state.round.seekerCount).toBe(0);
    trio.send('hunt', { kind: 'settings', seekerCount: 2 });
    await startMatch(trio, ...friends);
    await expect.poll(() => trio.state.round.phase).toBe('hunting');
    expect(trio.state.round.seekerCount).toBe(2);
    const teams = Array.from(trio.state.round.participants.values(), participant => participant.team);
    expect(teams.sort()).toEqual(['hider', 'seeker', 'seeker']);
  } finally {
    await Promise.allSettled(rooms.filter(room => room.connection.isOpen).map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 12_000);

it('offers a head start of 15 to 120 seconds in steps of 5 and a round of 3 to 30 whole minutes', () => {
  expect([HEAD_START_CHOICES[0], HEAD_START_CHOICES.at(-1), HEAD_START_CHOICES.length]).toEqual([15, 120, 22]);
  expect([ROUND_MINUTE_CHOICES[0], ROUND_MINUTE_CHOICES.at(-1), ROUND_MINUTE_CHOICES.length]).toEqual([3, 30, 28]);
  for (const seconds of [15, 45, 120]) expect(validHeadStart(seconds), String(seconds)).toBe(true);
  for (const seconds of [0, 10, 47, 125, 45.5, '45', undefined]) expect(validHeadStart(seconds), String(seconds)).toBe(false);
  for (const seconds of [180, 900, 1800]) expect(validRoundSeconds(seconds), String(seconds)).toBe(true);
  for (const seconds of [120, 210, 1860, 0, '900']) expect(validRoundSeconds(seconds), String(seconds)).toBe(false);
});

it('lets only the host change the head start and round time, only before a round, and starts the round with them', async () => {
  const { server, transport } = await createServer({ handleSignals: false, huntRandomIndex: max => max - 1 });
  const rooms: Room<unknown, HuntState>[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const endpoint = `http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`;
    const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
    const join = async (type: string, id?: string) => {
      const client = new Client(endpoint);
      const room = id ? await client.joinById<HuntState>(id, options, HuntState) : await client.create<HuntState>(type, options, HuntState);
      rooms.push(room);
      return room;
    };
    // Office Building starts at 45 seconds and 15 minutes; the other maps keep the shorter defaults.
    const tower = await join(TOWER_HUNT_ROOM);
    await expect.poll(() => tower.state.round?.huntSeconds).toBe(900);
    expect(tower.state.round.headStartSeconds).toBe(45);

    const host = await join(HUNT_ROOM);
    const guest = await join(HUNT_ROOM, host.roomId);
    await expect.poll(() => host.state.players.size).toBe(2);
    expect([host.state.round.headStartSeconds, host.state.round.huntSeconds]).toEqual([15, 180]);
    guest.send('hunt', { kind: 'settings', headStartSeconds: 60, huntSeconds: 600 });
    for (const bad of [{ headStartSeconds: 10 }, { headStartSeconds: 47 }, { huntSeconds: 2400 }, { huntSeconds: 90 }, { headStartSeconds: 30, huntSeconds: 125 }]) {
      host.send('hunt', { kind: 'settings', ...bad });
    }
    await delay(150);
    expect([host.state.round.headStartSeconds, host.state.round.huntSeconds]).toEqual([15, 180]);
    host.send('hunt', { kind: 'settings', headStartSeconds: 20, huntSeconds: 25 * 60 });
    await expect.poll(() => guest.state.round.huntSeconds).toBe(1500);
    expect(guest.state.round.headStartSeconds).toBe(20);
    // Changing one timer keeps the other.
    host.send('hunt', { kind: 'settings', hiderSpeed: 110 });
    await expect.poll(() => guest.state.round.hiderSpeed).toBe(110);
    expect([guest.state.round.headStartSeconds, guest.state.round.huntSeconds]).toEqual([20, 1500]);

    // Back to what the map starts with, and then to the chosen times again.
    host.send('hunt', { kind: 'reset' });
    await expect.poll(() => guest.state.round.huntSeconds).toBe(180);
    expect([guest.state.round.headStartSeconds, guest.state.round.hiderSpeed]).toEqual([15, 100]);
    host.send('hunt', { kind: 'settings', headStartSeconds: 20, huntSeconds: 25 * 60 });
    await startMatch(host, guest);
    await expect.poll(() => host.state.round.phase).toBe('head-start');
    expect(host.state.round.remainingMs).toBeGreaterThan(20_000 - 1000);
    expect(host.state.round.remainingMs).toBeLessThanOrEqual(Math.ceil(20 * SIM_HZ) * 1000 / SIM_HZ);
    host.send('hunt', { kind: 'settings', headStartSeconds: 120, huntSeconds: 180 });
    await delay(150);
    expect([guest.state.round.headStartSeconds, guest.state.round.huntSeconds]).toEqual([20, 1500]);
  } finally {
    await Promise.allSettled(rooms.filter(room => room.connection.isOpen).map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 30_000);
