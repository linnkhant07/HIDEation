import { fileURLToPath } from 'node:url';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { PRACTICE_MAP, ROOM_TYPE, validateMap } from '@hop/shared';
import { initializePhysics } from '@hop/shared/physics';
import { PracticeRoom } from './practice-room.js';

export async function createServer({ serveClient = false, handleSignals = true } = {}) {
  const errors = validateMap(PRACTICE_MAP);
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
  server.define(ROOM_TYPE, PracticeRoom);
  return { server, transport };
}
