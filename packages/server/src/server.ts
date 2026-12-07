import { fileURLToPath } from 'node:url';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { DEFAULT_MAP, ROOM_TYPE, validateMap } from '@hop/shared';
import { initializePhysics } from '@hop/shared/physics';
import { PracticeRoom } from './practice-room.js';

export async function createServer({ serveClient = false, handleSignals = true, map = DEFAULT_MAP } = {}) {
  const errors = validateMap(map);
  if (errors.length) throw new Error(errors.join('\n'));
  await initializePhysics();

  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({
    transport,
    greet: false,
    gracefullyShutdown: handleSignals,
    express(app) {
      app.get('/healthz', (_request, response) => response.json({ status: 'ok' }));
      if (serveClient) app.use(express.static(fileURLToPath(new URL('../../client/dist/', import.meta.url))));
    },
  });
  server.define(ROOM_TYPE, class extends PracticeRoom {
    protected override map = map;
  });
  return { server, transport };
}
