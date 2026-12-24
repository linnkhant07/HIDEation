import { randomInt, timingSafeEqual } from 'node:crypto';
import { ErrorCode, Room, ServerError, matchMaker } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import {
  FIXED_DT, IDLE, INTERACT_DISTANCE, LOCKER_ITEM_CHANCE, MAX_PLAYERS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, STORAGE_ITEM_CHANCE, DEFAULT_LOOK, SUITS, cleanChat, cleanLook, cleanName, distance, facesTarget, limitLook, packLook, pickSuit, readInput, unpackLook,
} from '@hop/shared';
import type { ChatLine, InputFrame, MapDefinition, MovementSpeeds, Power, Station, Vec3 } from '@hop/shared';
import { LobbyPhysics } from '@hop/shared/physics';
import type { Character } from '@hop/shared/physics';
import { Interaction, Player, PracticeState } from '@hop/shared/state';
import { Puzzle } from './puzzles.js';
import { LockerSystem } from './lockers.js';
import { DeskSystem } from './desks.js';
import { StorageSystem } from './storage.js';
import { DoorSystem } from './doors.js';
import { ElevatorSystem } from './elevators.js';
import { CctvSystem } from './cctv.js';
import type { CctvAccess } from './cctv.js';
import { VoiceRoom } from './voice.js';
import type { VoicePlayer } from './voice.js';

type Session = { character: Character; queue: InputFrame[]; lastSeq: number };

// A room code no open room has. 31^5 codes make a clash rare, but it is checked.
async function freeRoomCode() {
  for (;;) {
    const code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('');
    if (!(await matchMaker.query({ roomId: code })).length) return code;
  }
}

export abstract class PracticeRoom extends Room<{ state: PracticeState }> {
  protected abstract map: MapDefinition;
  maxClients = MAX_PLAYERS;
  patchRate = 50;
  maxMessagesPerSecond = 90;
  state = new PracticeState();
  private physics!: LobbyPhysics;
  private sessions = new Map<string, Session>();
  protected puzzleRandom: (max: number) => number = randomInt;
  private puzzles = new Map<string, Puzzle>();
  private lastInteraction = new Map<string, number>();
  protected lockerChance = LOCKER_ITEM_CHANCE;
  protected lockerRandom: () => number = () => randomInt(0, 2 ** 32) / 2 ** 32;
  protected lockers!: LockerSystem;
  protected storageChance = STORAGE_ITEM_CHANCE;
  protected storage!: StorageSystem;
  protected desks!: DeskSystem;
  protected doors!: DoorSystem;
  protected cctv!: CctvSystem;
  protected elevators!: ElevatorSystem;
  protected reconnectSeconds = 25;
  private chatAt = new Map<string, number>();
  protected playtestKey?: string;
  private voice = new VoiceRoom(id => this.voicePlayer(id),
    (id, message) => this.clients.getById(id)?.send('voice', message));

  async onCreate() {
    this.roomId = await freeRoomCode();
    await this.setPrivate(true, false);
    this.physics = new LobbyPhysics(this.map);
    this.state.mapId = this.map.id;
    for (const point of this.map.interactions) this.state.interactions.set(point.id, new Interaction());
    this.lockers = new LockerSystem(this.state, this.map.lockers ?? [], {
      chance: this.lockerChance,
      random: this.lockerRandom,
      now: () => this.clock.elapsedTime,
      canReach: (id, point, range) => this.canUseAt(id, point, range),
      canUse: id => this.canUseObjects(id),
      picked: (id, pickup) => this.clients.getById(id)?.send('pickup', pickup),
      move: (id, feet, yaw) => this.teleport(id, feet, yaw),
      room: (id, feet) => this.roomAt(id, feet),
    });
    this.lockers.fill();
    this.storage = new StorageSystem(this.state, this.map.storage ?? [], {
      chance: this.storageChance,
      random: this.lockerRandom,
      now: () => this.clock.elapsedTime,
      canReach: (id, point, range) => this.canUseAt(id, point, range),
      // Like lockers, and nobody shut in a locker reaches out of it.
      canUse: id => this.canUseObjects(id) && !this.lockers.hidingIn(id),
      picked: (id, pickup) => this.clients.getById(id)?.send('pickup', pickup),
    });
    this.storage.reset();
    this.desks = new DeskSystem(this.state, this.map.desks ?? [], {
      canReach: (id, point, range) => this.canUseAt(id, point, range),
      // In a locker, a hider uses only that locker.
      canUse: id => this.state.players.has(id) && !this.playingPuzzle(id) && !this.cctv.watching(id) &&
        !this.lockers.hidingIn(id) && this.canUseWorld(id),
      move: (id, feet, yaw) => this.teleport(id, feet, yaw),
      room: (id, feet) => this.roomAt(id, feet),
    });
    this.doors = new DoorSystem(this.state, this.map.doors ?? [], this.physics, {
      canUse: id => this.canUseObjects(id),
      canReach: (id, point, range, doorId) => this.canUseAt(id, point, range, doorId),
      characters: () => Array.from(this.sessions.values(), session => session.character),
      position: id => this.sessions.get(id)?.character.pose.position,
    });
    this.elevators = new ElevatorSystem(this.state, this.map.elevators ?? [], this.physics, {
      canUse: id => this.canUseObjects(id),
      canReach: (id, point, range) => this.canUseAt(id, point, range),
      characters: () => Array.from(this.sessions, ([id, session]) => [id, session.character] as [string, Character]),
      powered: () => this.elevatorPower(),
    });
    this.cctv = new CctvSystem(this.state, this.map.depth?.cameras ?? [], this.map.depth?.monitors ?? [], {
      access: id => this.cctvAccess(id),
      atMonitor: (id, monitor) => this.canReach(id, monitor.position, INTERACT_DISTANCE),
      facing: (id, monitor) => this.faces(id, monitor.position),
      send: (id, status) => this.clients.getById(id)?.send('cctv', status),
    });
    this.onMessage<unknown>('input', (client, payload) => {
      const input = readInput(payload);
      const session = this.sessions.get(client.sessionId);
      if (!input || !session || input.seq <= session.lastSeq) return;
      session.lastSeq = input.seq;
      if (session.queue.length >= 4) session.queue.shift();
      session.queue.push(input);
    });
    this.onMessage<unknown>('puzzle', (client, payload) => this.puzzleRequest(client, payload));
    this.onMessage<unknown>('depth', (client, payload) => this.depthRequest(client, payload));
    this.onMessage<unknown>('interact', (client, payload) => this.interact(client.sessionId, payload));
    this.onMessage<unknown>('locker', (client, payload) => this.lockers.request(client.sessionId, payload));
    this.onMessage<unknown>('storage', (client, payload) => this.storage.request(client.sessionId, payload));
    this.onMessage<unknown>('desk', (client, payload) => this.desks.request(client.sessionId, payload));
    this.onMessage<unknown>('door', (client, payload) => this.doors.request(client.sessionId, payload));
    this.onMessage<unknown>('cctv', (client, payload) => this.cctv.request(client.sessionId, payload));
    this.onMessage<unknown>('elevator', (client, payload) => this.elevators.request(client.sessionId, payload));
    this.onMessage<unknown>('voice', (client, payload) => this.voice.request(client.sessionId, payload));
    this.onMessage<unknown>('chat', (client, payload) => this.chat(client.sessionId, payload));
    this.setSimulationInterval(() => this.tick(), FIXED_DT * 1000);
    this.clock.setInterval(() => this.voice.publish(), 100);
  }

  onAuth(_client: Client, options?: { playtestKey?: unknown; name?: unknown }) {
    const expected = this.playtestKey;
    if (expected) {
      const value = options?.playtestKey;
      if (typeof value !== 'string' || Buffer.byteLength(value) !== Buffer.byteLength(expected) ||
          !timingSafeEqual(Buffer.from(value), Buffer.from(expected))) {
        throw new ServerError(ErrorCode.AUTH_FAILED, 'Open the private playtest invite link before joining.');
      }
    }
    if (!cleanName(options?.name)) throw new ServerError(ErrorCode.AUTH_FAILED, 'Fill in your player name first.');
    return true;
  }

  onJoin(client: Client, options?: { name?: unknown; look?: unknown }) {
    const occupied = new Set(Array.from(this.state.players.values(), player => player.slot));
    const slot = this.map.spawns.findIndex((_, index) => index < MAX_PLAYERS && !occupied.has(index));
    const spawn = this.map.spawns[slot];
    const character = this.physics.addCharacter(spawn);
    const worn = Array.from(this.state.players.values(), player => SUITS.findIndex(({ color }) => color === unpackLook(player.look).outerColor));
    const suit = SUITS[pickSuit(worn)].color;
    const look = packLook(cleanLook(options?.look) ?? { ...DEFAULT_LOOK, outerColor: suit, bottomsColor: suit });
    const player = new Player();
    Object.assign(player, {
      name: cleanName(options?.name), slot, look, x: spawn.x, y: spawn.y, z: spawn.z,
    });
    this.sessions.set(client.sessionId, { character, queue: [], lastSeq: 0 });
    this.state.players.set(client.sessionId, player);
    this.lockers.join(client.sessionId);
  }

  onDrop(client: Client) {
    const id = client.sessionId;
    const player = this.state.players.get(id);
    const session = this.sessions.get(id);
    if (!player || !session) return;
    player.connected = false;
    session.queue.length = 0;
    session.lastSeq = player.ack;
    this.voice.leave(id);
    this.cctv.leave(id);
    this.cancelPuzzle(id);
    void this.allowReconnection(client, this.reconnectSeconds).catch(() => {});
  }

  onReconnect(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
  }

  // Everyone in the room reads every line. A player sends at most one line every 400 ms.
  private chat(id: string, payload: unknown) {
    const player = this.state.players.get(id);
    const text = cleanChat(payload && typeof payload === 'object' && 'text' in payload ? payload.text : undefined);
    const now = this.clock.currentTime;
    if (!player || !text || now - (this.chatAt.get(id) ?? -Infinity) < 400) return;
    this.chatAt.set(id, now);
    const line: ChatLine = { id, name: player.name, text };
    this.broadcast('chat', line);
  }

  protected voicePlayer(id: string): VoicePlayer | undefined {
    const player = this.state.players.get(id);
    if (!player?.connected || !this.clients.getById(id)) return;
    return { position: { x: player.x, y: player.y, z: player.z }, nearby: true };
  }

  // Where a player could stand at `feet`: room for their body there, and nobody else standing in the way.
  private roomAt(id: string, feet: Vec3) {
    const spot = this.physics.standAt(feet);
    const crowded = spot && Array.from(this.state.players).some(([other, player]) => other !== id &&
      Math.hypot(player.x - spot.x, player.z - spot.z) < 0.65 && Math.abs(player.y - spot.y) < 1.5);
    return crowded ? undefined : spot;
  }

  onLeave(client: Client) {
    this.voice.leave(client.sessionId);
    this.chatAt.delete(client.sessionId);
    const session = this.sessions.get(client.sessionId);
    if (session) this.physics.removeCharacter(session.character);
    this.sessions.delete(client.sessionId);
    this.puzzles.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.lockers.leave(client.sessionId);
    this.desks.release(client.sessionId);
    this.cctv.leave(client.sessionId);
  }

  onDispose() {
    this.physics?.dispose();
  }

  protected canMove(_id: string): boolean { return true; }

  // Whether a player may use lockers, doors and elevator buttons right now. Matches add their own conditions. Nobody
  // under a desk can reach them.
  private canUseObjects(id: string) {
    return this.state.players.has(id) && !this.playingPuzzle(id) && !this.cctv.watching(id) &&
      !this.desks.hidingUnder(id) && this.canUseWorld(id);
  }

  // Whether a player may watch CCTV (at a monitor). Matches add their own conditions.
  protected cctvAccess(id: string): CctvAccess { return this.state.players.has(id) ? 'ok' : 'denied'; }

  // Whether the elevators have power. Matches cut it during a blackout.
  protected elevatorPower() { return true; }

  // Whether a player collides with the map's barriers (jailed players in a match).
  protected confined(_id: string) { return false; }

  protected canUseWorld(_id: string): boolean { return true; }

  protected speeds(_id: string): MovementSpeeds | undefined { return undefined; }

  protected place(id: string, position: Vec3) {
    // Being moved by the game (a new round, jail, release, a fall) ends a CCTV session and frees any locker or desk.
    this.cctv.moved(id);
    this.lockers.release(id);
    this.desks.release(id);
    this.teleport(id, position);
  }

  // Moves a player's body at once, discarding inputs sent from where they were. `yaw` turns them too.
  private teleport(id: string, position: Vec3, yaw?: number) {
    const session = this.sessions.get(id);
    const player = this.state.players.get(id);
    if (!session || !player) return;
    session.queue.length = 0;
    this.physics.reset(session.character, { position, verticalSpeed: 0, grounded: false });
    Object.assign(player, position, {
      pitch: 0, headYaw: 0, verticalSpeed: 0, grounded: false, speed: 0, movement: 'idle', sneak: false, ack: session.lastSeq,
      ...(yaw === undefined ? {} : { yaw }),
    });
  }

  protected canReach(id: string, target: Vec3, range: number, ignoreDoor?: string) {
    const feet = this.sessions.get(id)?.character.pose.position;
    if (!feet) return false;
    // From the chest, which is low down for someone lying under a desk.
    const origin = this.desks.body(id)?.[0] ?? { x: feet.x, y: feet.y + 1, z: feet.z };
    return distance(origin, target) <= range && this.physics.hasLineOfSight(origin, target, ignoreDoor);
  }

  // Whether the player is turned toward a point. The client only offers what is under the center dot; the server
  // cannot see the dot, so it checks the player at least faces what they ask to use.
  protected faces(id: string, target: Vec3) {
    const player = this.state.players.get(id);
    const feet = this.sessions.get(id)?.character.pose.position;
    return !!player && !!feet && facesTarget({ x: feet.x, y: feet.y + 1, z: feet.z }, player.yaw, target);
  }

  // Reach for using an object: close enough, in sight, and facing it. Captures and powers use canReach alone.
  protected canUseAt(id: string, target: Vec3, range: number, ignoreDoor?: string) {
    return this.canReach(id, target, range, ignoreDoor) && this.faces(id, target);
  }

  protected playingPuzzle(id: string) { return this.puzzles.get(id)?.status === 'playing'; }

  protected cancelPuzzle(id: string, status: 'cancelled' | 'expired' = 'cancelled') {
    const puzzle = this.puzzles.get(id);
    if (puzzle?.status !== 'playing') return;
    puzzle.status = status;
    this.clients.getById(id)?.send('puzzle', puzzle.view());
  }

  protected canUseStation(id: string, station: Station, reward?: Power): boolean {
    return reward === undefined && this.canUseAt(id, station.position, INTERACT_DISTANCE);
  }

  protected awardPuzzle(_id: string, _puzzle: Puzzle) {}

  // Practice rooms have no other depth requests. Matches handle theirs.
  protected depthRequest(_client: Client, _payload: unknown) {}

  private puzzleRequest(client: Client, payload: unknown) {
    if (!payload || typeof payload !== 'object' || !('kind' in payload)) return;
    const id = client.sessionId;
    const current = this.puzzles.get(id);
    if (payload.kind === 'start' && 'stationId' in payload && typeof payload.stationId === 'string') {
      if (current?.status === 'playing') { client.send('puzzle', current.view()); return; }
      const station = this.map.depth?.stations.find(spot => spot.id === payload.stationId);
      const power = 'power' in payload ? payload.power : undefined;
      if (!station || (power !== undefined && typeof power !== 'string') ||
          !this.canUseStation(id, station, power as Power | undefined)) {
        client.send('notice', { text: 'This station or reward is unavailable.' });
        return;
      }
      const puzzle = new Puzzle(station.id, station.game, power as Power | undefined, this.puzzleRandom);
      this.puzzles.set(id, puzzle);
      client.send('puzzle', puzzle.view());
      return;
    }
    if (!current || !('sessionId' in payload) || payload.sessionId !== current.id) return;
    if (payload.kind === 'cancel') { this.cancelPuzzle(id); return; }
    if (payload.kind !== 'move' || !('seq' in payload) || !('move' in payload)) return;
    if (current.status === 'playing') {
      const station = this.map.depth?.stations.find(spot => spot.id === current.stationId);
      if (Date.now() >= current.expiresAt) { this.cancelPuzzle(id, 'expired'); return; }
      if (!station || !this.canUseStation(id, station, current.reward)) { this.cancelPuzzle(id); return; }
      if (current.move(payload.seq, payload.move) && current.view().status === 'won') this.awardPuzzle(id, current);
    }
    client.send('puzzle', current.view());
  }

  protected tick() {
    // Elevators move first, carrying their riders, then doors, so both act before this tick's movement.
    this.elevators.step(FIXED_DT);
    this.doors.step(FIXED_DT);
    const now = Date.now();
    for (const [id, puzzle] of this.puzzles) if (now >= puzzle.expiresAt) this.cancelPuzzle(id, 'expired');
    this.cctv.tick();
    this.lockers.step();
    for (const [id, player] of this.state.players) {
      const session = this.sessions.get(id)!;
      const input = session.queue.shift();
      // A hider under a desk lies still where the server put them, out of the physics: their standing body would
      // overlap the desktop. They may still look round, as far as their neck turns.
      if (this.desks.hidingUnder(id)) {
        Object.assign(player, { speed: 0, movement: 'idle', sneak: false, verticalSpeed: 0, grounded: true });
        if (input) {
          Object.assign(player, this.desks.look(id, { yaw: input.yaw, pitch: input.pitch ?? 0 }),
            { headYaw: 0, ack: input.seq });
        }
        continue;
      }
      // Players watching CCTV stand still at the monitor, and hiders stand still in their locker. Both may look round.
      const move = input && this.canMove(id) && !this.playingPuzzle(id) && !this.cctv.watching(id) &&
        !this.lockers.hidingIn(id) ? input : IDLE;
      session.character.confined = this.confined(id);
      const before = session.character.pose.position;
      const { position, verticalSpeed, grounded } = this.physics.move(session.character, move, this.speeds(id));
      if (position.y < -12) {
        this.place(id, this.map.spawns[player.slot]);
        continue;
      }
      const speed = Math.hypot(position.x - before.x, position.z - before.z) / FIXED_DT;
      const movement = speed < 0.05 ? 'idle' : move.sneak ? 'sneak' : move.sprint ? 'run' : 'walk';
      Object.assign(player, position, { verticalSpeed, grounded, speed, movement });
      if (input) {
        // The head turns on its own only for someone out in the open; a hider in a locker turns their whole body.
        const { headYaw, pitch } = limitLook({ headYaw: input.headYaw ?? 0, pitch: input.pitch ?? 0 });
        Object.assign(player, {
          yaw: input.yaw, pitch, headYaw: this.lockers.hidingIn(id) ? 0 : headYaw, sneak: move.sneak, ack: input.seq,
        });
      }
    }
  }

  private interact(sessionId: string, payload: unknown) {
    if (!payload || typeof payload !== 'object' || !('id' in payload)) return;
    const point = this.map.interactions.find(item => item.id === payload.id);
    if (!point || !this.canUseAt(sessionId, point.position, INTERACT_DISTANCE)) return;
    const now = this.clock.elapsedTime;
    if (now - (this.lastInteraction.get(point.id) ?? -Infinity) < 250) return;
    const state = this.state.interactions.get(point.id)!;
    this.lastInteraction.set(point.id, now);
    state.active = !state.active;
    state.uses += 1;
    state.by = sessionId;
  }
}
