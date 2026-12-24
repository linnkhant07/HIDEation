import type { AddressInfo } from 'node:net';
import { Client } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import { HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, ROOM_TYPE } from '@hop/shared';
import type { PuzzleView, VoiceMessage, VoicePeer, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { face } from './facing.js';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { VoiceRoom, voiceRoutes } from '../packages/server/src/voice.js';
import type { VoicePlayer } from '../packages/server/src/voice.js';

const feet = (x: number, y = 0): Vec3 => ({ x, y, z: 0 });
const member = (x: number, channel?: VoicePlayer['channel'], nearby = true): VoicePlayer =>
  ({ position: feet(x), nearby, channel });
const peers = (messages: VoiceMessage[]): VoicePeer[] =>
  messages.filter(message => message.kind === 'peers').at(-1)?.peers ?? [];
const offer = { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' } as const;

it('routes proximity on the same floor for everyone and radio within one channel', () => {
  expect(voiceRoutes(member(0), member(2)).proximity).toBeGreaterThan(0);
  expect(voiceRoutes(member(0), member(12)).proximity).toBe(0);
  expect(voiceRoutes(member(0), { ...member(0), position: feet(0, 4) }).proximity).toBe(0);
  // Teams and jail do not matter nearby: a prisoner talks to whoever stands close, seeker or hider.
  expect(voiceRoutes(member(0, 'seeker'), member(2, 'hider')).proximity).toBeGreaterThan(0);
  expect(voiceRoutes(member(0), member(2, undefined, false))).toEqual({ proximity: 0, radio: false });
  expect(voiceRoutes(member(0, 'hider'), member(30, 'hider'))).toEqual({ proximity: 0, radio: true });
  expect(voiceRoutes(member(0, 'seeker'), member(30, 'seeker', false))).toEqual({ proximity: 0, radio: true });
  expect(voiceRoutes(member(0, 'hider'), member(30, 'seeker'))).toEqual({ proximity: 0, radio: false });
  expect(voiceRoutes(member(0, 'hider'), member(30))).toEqual({ proximity: 0, radio: false });
});

it('keeps everyone in voice linked, rejects unsolicited and stale signaling, and resets a failed link', () => {
  const players = new Map([['a', member(0)], ['b', member(3)]]);
  const records = new Map<string, VoiceMessage[]>([['a', []], ['b', []]]);
  const voice = new VoiceRoom(id => players.get(id), (id, message) => records.get(id)!.push(message));
  const a = records.get('a')!;
  const b = records.get('b')!;
  voice.request('a', { kind: 'enable' });
  voice.request('a', { kind: 'signal', peer: 'b', link: 1, signal: offer });
  expect(b).toEqual([]);
  voice.request('b', { kind: 'enable' });
  const first = peers(a)[0].link;
  voice.request('b', { kind: 'signal', peer: 'a', link: first, signal: offer });
  expect(a.at(-1)?.kind).toBe('peers');
  voice.request('a', { kind: 'signal', peer: 'b', link: first, signal: offer });
  expect(b.at(-1)).toMatchObject({ kind: 'signal', peer: 'a', link: first });

  // Out of range the link stays, silent, so coming back is heard at once.
  players.set('b', member(30));
  voice.publish();
  expect(peers(a)).toEqual([{ id: 'b', link: first, offer: true, proximity: 0, radio: false }]);

  voice.request('a', { kind: 'reset', peer: 'b', link: first + 5 });
  expect(peers(a)[0].link).toBe(first);
  voice.request('b', { kind: 'reset', peer: 'a', link: first });
  expect(peers(a)).toEqual([{ id: 'b', link: first + 1, offer: true, proximity: 0, radio: false }]);
  voice.request('a', { kind: 'signal', peer: 'b', link: first, signal: offer });
  expect(b.at(-1)?.kind).toBe('peers');

  players.delete('b');
  voice.publish();
  expect(peers(a)).toEqual([]);
});

it('protects a private playtest and preserves a reserved seat across reconnection', async () => {
  const playtestKey = 'test-invite-private-000001';
  const { server, transport } = await createServer({ handleSignals: false, practiceSeats: 6, playtestKey, reconnectSeconds: 3 });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  try {
    await expect(sdk.create(ROOM_TYPE)).rejects.toThrow(/private playtest invite/);
    const host = await sdk.create<PracticeState>(ROOM_TYPE, { name: 'Tester', playtestKey }, PracticeState);
    const guest = await sdk.joinById<PracticeState>(host.roomId, { name: 'Guest', playtestKey }, PracticeState);
    const messages: VoiceMessage[] = [];
    host.onMessage<VoiceMessage>('voice', packet => messages.push(packet));
    guest.onMessage<VoiceMessage>('voice', () => {});
    host.send('voice', { kind: 'enable' });
    guest.send('voice', { kind: 'enable' });
    await expect.poll(() => peers(messages).map(peer => peer.id)).toEqual([guest.sessionId]);
    guest.reconnection.enabled = false;
    guest.connection.close(4010);
    await expect.poll(() => host.state.players.get(guest.sessionId)?.connected).toBe(false);
    await expect.poll(() => peers(messages)).toEqual([]);
    const resumed = await sdk.reconnect<PracticeState>(guest.reconnectionToken, PracticeState);
    resumed.onMessage<VoiceMessage>('voice', () => {});
    expect(resumed.sessionId).toBe(guest.sessionId);
    await expect.poll(() => host.state.players.get(guest.sessionId)?.connected).toBe(true);
    expect(host.state.players.get(guest.sessionId)?.name).toBe('Guest');
    resumed.send('voice', { kind: 'enable' });
    await expect.poll(() => peers(messages).map(peer => peer.id)).toEqual([guest.sessionId]);
    await resumed.leave();
    await expect.poll(() => host.state.players.has(guest.sessionId)).toBe(false);
    const expired = await sdk.joinById<PracticeState>(host.roomId, { name: 'Tester', playtestKey }, PracticeState);
    await expect.poll(() => host.state.players.has(expired.sessionId)).toBe(true);
    expired.reconnection.enabled = false;
    expired.connection.close(4010);
    await expect.poll(() => host.state.players.get(expired.sessionId)?.connected).toBe(false);
    await expect.poll(() => host.state.players.has(expired.sessionId), { timeout: 5000 }).toBe(false);
    await expect(sdk.reconnect(expired.reconnectionToken)).rejects.toThrow();
    await host.leave();
  } finally {
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('links equipped hiders across jail, gives seekers walkie-talkies, and removes a hider from voice when they escape', async () => {
  const huntMap = {
    ...HUNT_FIXTURE,
    seekerSpawns: [{ x: -3, y: 0.05, z: 1.3 }, ...HUNT_FIXTURE.seekerSpawns.slice(1)],
    exits: HUNT_FIXTURE.exits.map(exit => exit.id === 'west' ? { ...exit, position: { x: -2, y: 1, z: -1.6 } } : exit),
  };
  const { server, transport } = await createServer({
    handleSignals: false, practiceSeats: 6, huntMap, huntRules: { headStartSeconds: 0, huntSeconds: 30, openExits: 3, itemsPerRound: 6 },
    huntRandomIndex: max => max - 1, puzzleRandomIndex: () => 0,
  });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  try {
    const a = await sdk.create<HuntState>(HUNT_ROOM, options, HuntState);
    const join = () => sdk.joinById<HuntState>(a.roomId, options, HuntState);
    const b = await join();
    const bystander = await join();
    const seeker = await join();
    const messagesA: VoiceMessage[] = [];
    const messagesB: VoiceMessage[] = [];
    a.onMessage<VoiceMessage>('voice', value => messagesA.push(value));
    b.onMessage<VoiceMessage>('voice', value => messagesB.push(value));
    for (const room of [a, b]) room.send('voice', { kind: 'enable' });
    await expect.poll(() => a.state.players.size).toBe(4);
    await startMatch(a, b, bystander, seeker);
    await expect.poll(() => a.state.round.phase).toBe('hunting');

    const station = HUNT_FIXTURE.depth!.stations[0];
    for (const player of [a, b]) {
      let puzzle: PuzzleView | undefined;
      player.onMessage<PuzzleView>('puzzle', value => { puzzle = value; });
      await face(player, station.position);
      player.send('puzzle', { kind: 'start', stationId: station.id, power: 'radio' });
      await expect.poll(() => puzzle?.status).toBe('playing');
      player.send('puzzle', { kind: 'move', sessionId: puzzle!.id, seq: 1, move: { guess: 'CRANE' } });
      await expect.poll(() => puzzle?.status).toBe('won');
      if (player === a) expect(peers(messagesA)[0].radio).toBe(false);
    }
    await expect.poll(() => peers(messagesA)[0]?.radio).toBe(true);

    await face(seeker, a.state.players.get(a.sessionId)!);
    seeker.send('hunt', { kind: 'tag', targetId: a.sessionId });
    await expect.poll(() => a.state.round.participants.get(a.sessionId)?.status).toBe('jailed');
    // A prisoner keeps the radio and still hears anyone standing near the jail.
    await expect.poll(() => peers(messagesA)).toEqual([
      expect.objectContaining({ id: b.sessionId, proximity: expect.any(Number), radio: true }),
    ]);

    const pass = HUNT_FIXTURE.itemSpawns.find(spot => spot.id === 'pass-2')!;
    await face(b, pass.position);
    b.send('hunt', { kind: 'pickup', targetId: pass.id });
    await expect.poll(() => b.state.round.participants.get(b.sessionId)?.inventory.length).toBe(1);
    b.send('hunt', { kind: 'escape', targetId: 'west' });
    await expect.poll(() => b.state.round.participants.get(b.sessionId)?.status).toBe('escaped');
    await expect.poll(() => peers(messagesA)).toEqual([]);
    await expect.poll(() => peers(messagesB)).toEqual([]);
    expect(b.state.round.participants.get(bystander.sessionId)?.status).toBe('active');
    await Promise.allSettled([a, b, bystander, seeker].map(room => room.leave()));
  } finally {
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('lets seekers talk over walkie-talkies from the head start, but not be heard nearby while held', async () => {
  const { server, transport } = await createServer({
    handleSignals: false, practiceSeats: 6, huntMap: HUNT_FIXTURE,
    huntRules: { headStartSeconds: 30, huntSeconds: 60, openExits: 3, itemsPerRound: 6 },
  });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  try {
    const host = await sdk.create<HuntState>(HUNT_ROOM, options, HuntState);
    const rooms = [host];
    for (let i = 0; i < 5; i++) rooms.push(await sdk.joinById<HuntState>(host.roomId, options, HuntState));
    const messages = new Map(rooms.map(room => [room.sessionId, [] as VoiceMessage[]]));
    for (const room of rooms) {
      room.onMessage<VoiceMessage>('voice', value => messages.get(room.sessionId)!.push(value));
      room.send('voice', { kind: 'enable' });
    }
    await startMatch(host, ...rooms.slice(1));
    await expect.poll(() => host.state.round.phase).toBe('head-start');
    const seekers = Array.from(host.state.round.participants).filter(([, player]) => player.team === 'seeker').map(([id]) => id);
    expect(seekers).toHaveLength(2);
    const [first, second] = seekers;
    await expect.poll(() => peers(messages.get(first)!).find(peer => peer.id === second))
      .toEqual(expect.objectContaining({ proximity: 0, radio: true }));
    // Hiders have no radio yet and hear no held seeker.
    const hider = rooms.find(room => !seekers.includes(room.sessionId))!.sessionId;
    expect(peers(messages.get(first)!).find(peer => peer.id === hider)).toEqual(expect.objectContaining({ proximity: 0, radio: false }));
    await Promise.allSettled(rooms.map(room => room.leave()));
  } finally {
    await server.gracefullyShutdown(false);
  }
}, 15_000);
