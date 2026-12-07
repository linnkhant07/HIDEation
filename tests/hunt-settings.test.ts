import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import {
  HUNT_PROTOCOL, HUNT_ROOM, IDLE, huntMovementSpeeds, huntTeamSplit, validHuntSeekerCount, validHuntSpeed,
} from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { createServer } from '../packages/server/src/server.js';

it('fills valid teams automatically and caps the number of hiders and seekers', () => {
  expect(Array.from({ length: 5 }, (_, index) => huntTeamSplit(index + 2))).toEqual([
    { hiders: 1, seekers: 1 }, { hiders: 2, seekers: 1 }, { hiders: 3, seekers: 1 },
    { hiders: 3, seekers: 2 }, { hiders: 4, seekers: 2 },
  ]);
  expect(huntTeamSplit(1)).toBeUndefined();
  expect(huntTeamSplit(7)).toBeUndefined();
  expect(huntTeamSplit(4, 2)).toEqual({ hiders: 2, seekers: 2 });
  expect(huntTeamSplit(5, 1)).toEqual({ hiders: 4, seekers: 1 });
  expect(huntTeamSplit(6, 1)).toEqual({ hiders: 4, seekers: 2 });
  expect(validHuntSeekerCount(3, 2)).toBe(false);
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
    const options = { huntProtocol: HUNT_PROTOCOL };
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

    host.send('hunt', { kind: 'start' });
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
    await create(trio.roomId);
    await create(trio.roomId);
    await expect.poll(() => trio.state.players.size).toBe(3);
    trio.send('hunt', { kind: 'settings', seekerCount: 2 });
    trio.send('hunt', { kind: 'start' });
    await expect.poll(() => trio.state.round.phase).toBe('hunting');
    expect(trio.state.round.seekerCount).toBe(0);
    const teams = Array.from(trio.state.round.participants.values(), participant => participant.team);
    expect(teams.sort()).toEqual(['hider', 'hider', 'seeker']);
  } finally {
    await Promise.allSettled(rooms.filter(room => room.connection.isOpen).map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 12_000);
