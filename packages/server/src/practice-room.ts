import { randomBytes } from 'node:crypto';
import { Room } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import { FIXED_DT, IDLE, INTERACT_DISTANCE, MAX_PLAYERS, distance, readInput } from '@hop/shared';
import type { InputFrame, MapDefinition } from '@hop/shared';
import { LobbyPhysics } from '@hop/shared/physics';
import type { Character } from '@hop/shared/physics';
import { Interaction, Player, PracticeState } from '@hop/shared/state';

type Session = { character: Character; queue: InputFrame[]; lastSeq: number };

export abstract class PracticeRoom extends Room<{ state: PracticeState }> {
  protected abstract map: MapDefinition;
  maxClients = MAX_PLAYERS;
  patchRate = 50;
  maxMessagesPerSecond = 90;
  state = new PracticeState();
  private physics!: LobbyPhysics;
  private sessions = new Map<string, Session>();
  private lastInteraction = new Map<string, number>();

  async onCreate() {
    this.roomId = randomBytes(5).toString('hex').toUpperCase();
    await this.setPrivate(true, false);
    this.physics = new LobbyPhysics(this.map);
    this.state.mapId = this.map.id;
    for (const point of this.map.interactions) this.state.interactions.set(point.id, new Interaction());
    this.onMessage<unknown>('input', (client, payload) => {
      const input = readInput(payload);
      const session = this.sessions.get(client.sessionId);
      if (!input || !session || input.seq <= session.lastSeq) return;
      session.lastSeq = input.seq;
      if (session.queue.length >= 4) session.queue.shift();
      session.queue.push(input);
    });
    this.onMessage<unknown>('interact', (client, payload) => this.interact(client.sessionId, payload));
    this.setSimulationInterval(() => this.tick(), FIXED_DT * 1000);
  }

  onJoin(client: Client, options?: { name?: unknown }) {
    const occupied = new Set(Array.from(this.state.players.values(), player => player.slot));
    const slot = this.map.spawns.findIndex((_, index) => index < MAX_PLAYERS && !occupied.has(index));
    const spawn = this.map.spawns[slot];
    const character = this.physics.addCharacter(spawn);
    const guest = typeof options?.name === 'string'
      ? Array.from(options.name.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, 22).join('')
      : '';
    const player = new Player();
    Object.assign(player, {
      name: guest || `Guest ${slot + 1}`, slot, x: spawn.x, y: spawn.y, z: spawn.z,
    });
    this.sessions.set(client.sessionId, { character, queue: [], lastSeq: 0 });
    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (session) this.physics.removeCharacter(session.character);
    this.sessions.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }

  onDispose() {
    this.physics.dispose();
  }

  private tick() {
    for (const [id, player] of this.state.players) {
      const session = this.sessions.get(id)!;
      const input = session.queue.shift();
      const pose = this.physics.move(session.character, input ?? IDLE);
      if (pose.position.y < -12) {
        this.physics.reset(session.character, {
          position: this.map.spawns[player.slot], verticalSpeed: 0, grounded: false,
        });
      }
      const { position, verticalSpeed, grounded } = session.character.pose;
      Object.assign(player, { x: position.x, y: position.y, z: position.z, verticalSpeed, grounded });
      if (input) Object.assign(player, { yaw: input.yaw, sneak: input.sneak, ack: input.seq });
    }
  }

  private interact(sessionId: string, payload: unknown) {
    if (!payload || typeof payload !== 'object' || !('id' in payload)) return;
    const point = this.map.interactions.find(item => item.id === payload.id);
    const session = this.sessions.get(sessionId);
    if (!point || !session) return;
    const feet = session.character.pose.position;
    const origin = { x: feet.x, y: feet.y + 1, z: feet.z };
    if (distance(origin, point.position) > INTERACT_DISTANCE ||
        !this.physics.hasLineOfSight(origin, point.position)) return;
    const now = this.clock.elapsedTime;
    if (now - (this.lastInteraction.get(point.id) ?? -Infinity) < 250) return;
    const state = this.state.interactions.get(point.id)!;
    this.lastInteraction.set(point.id, now);
    state.active = !state.active;
    state.uses += 1;
    state.by = sessionId;
  }
}
