import type { AddressInfo } from 'node:net';
import { Client } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import { MAX_CHAT, ROOM_TYPE, cleanChat } from '@hop/shared';
import type { ChatLine } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { createServer } from '../packages/server/src/server.js';

it('cleans a chat line to one trimmed line of at most MAX_CHAT characters', () => {
  expect(cleanChat('  hi\nthere\t ')).toBe('hi there');
  expect(cleanChat(42)).toBe('');
  expect(cleanChat('   ')).toBe('');
  expect(Array.from(cleanChat('é'.repeat(300)))).toHaveLength(MAX_CHAT);
});

it('sends every line to everyone in the room, named, and drops empty and too-fast lines', async () => {
  const { server, transport } = await createServer({ handleSignals: false, practiceSeats: 6 });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  try {
    const host = await sdk.create<PracticeState>(ROOM_TYPE, { name: 'Host' }, PracticeState);
    const guest = await sdk.joinById<PracticeState>(host.roomId, { name: 'Guest' }, PracticeState);
    const heard: ChatLine[] = [];
    host.onMessage<ChatLine>('chat', line => heard.push(line));
    guest.onMessage<ChatLine>('chat', () => {});
    guest.send('chat', { text: '   ' });
    guest.send('chat', { text: ' over here ' });
    guest.send('chat', { text: 'spam' });
    await expect.poll(() => heard).toEqual([{ id: guest.sessionId, name: 'Guest', text: 'over here' }]);
    await new Promise(resolve => setTimeout(resolve, 450));
    guest.send('chat', { text: 'again' });
    await expect.poll(() => heard.map(line => line.text)).toEqual(['over here', 'again']);
    await Promise.allSettled([host.leave(), guest.leave()]);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
