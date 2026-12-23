import { expect } from 'vitest';
import type { Room } from '@colyseus/sdk';
import type { HuntState } from '@hop/shared/hunt-state';

// Takes a match from its lobby into the round, as the game does: everyone but the host gets ready, the host starts, and
// every player says their map is loaded.
export async function startMatch(host: Room<unknown, HuntState>, ...others: Room<unknown, HuntState>[]) {
  const poll = <T>(read: () => T) => expect.poll(read, { interval: 20, timeout: 3500 });
  await poll(() => host.state.round.seats.size).toBe(others.length + 1);
  for (const room of others) room.send('hunt', { kind: 'ready', ready: true });
  await poll(() => Array.from(host.state.round.seats.values()).filter(seat => seat.ready).length).toBeGreaterThanOrEqual(others.length);
  host.send('hunt', { kind: 'start' });
  await poll(() => host.state.round.phase).toBe('loading');
  for (const room of [host, ...others]) room.send('hunt', { kind: 'loaded' });
  await poll(() => host.state.round.phase).not.toBe('loading');
}
