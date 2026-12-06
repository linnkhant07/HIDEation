import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { ROOM_CODE_PATTERN, ROOM_TYPE } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';

export type PracticeConnection = Room<unknown, PracticeState>;

function endpoint() {
  if (import.meta.env.VITE_SERVER_URL) return import.meta.env.VITE_SERVER_URL;
  if (!import.meta.env.DEV) return window.location.origin;
  const url = new URL(window.location.origin);
  url.port = '2567';
  return url.origin;
}

export async function enterRoom(name: string, code?: string): Promise<PracticeConnection> {
  const client = new Client(endpoint());
  const options = { name };
  const normalized = code?.trim().toUpperCase();
  if (normalized !== undefined && !ROOM_CODE_PATTERN.test(normalized)) {
    throw new Error('Enter the 10-character room code.');
  }
  const room = normalized
    ? await client.joinById<PracticeState>(normalized, options, PracticeState)
    : await client.create<PracticeState>(ROOM_TYPE, options, PracticeState);
  room.reconnection.enabled = false;
  return room;
}
