import { randomInt } from 'node:crypto';
import { ErrorCode, ServerError } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import {
  CAPTURE_MODES, DEFAULT_HUNT_RULES, HUNT_FIXTURE, HUNT_PROTOCOL, INTERACT_DISTANCE, MIN_HUNT_PLAYERS,
  SIM_HZ, distance, huntMovementSpeeds, huntTeamSplit, validHeadStart, validHuntSeekerCount, validHuntSpeed, validRoundSeconds,
} from '@hop/shared';
import type { CaptureEvent, CaptureMode, HuntMap, HuntRules, ItemStatus, Power, Station, Team } from '@hop/shared';
import { HuntItem, HuntParticipant, HuntState } from '@hop/shared/hunt-state';
import { PracticeRoom } from './practice-room.js';
import type { CctvAccess } from './cctv.js';
import { HuntDepth } from './hunt-depth.js';
import type { Puzzle } from './puzzles.js';
import type { VoicePlayer } from './voice.js';

const RESCUE_SECONDS = 2;
const LATCH_RANGE = 8;

export class HuntRoom extends PracticeRoom {
  protected override map: HuntMap = HUNT_FIXTURE;
  protected rules: HuntRules = DEFAULT_HUNT_RULES;
  protected randomIndex: (max: number) => number = randomInt;
  override state = new HuntState();
  private deadline = 0;
  private depth!: HuntDepth;
  private rescueAttempt?: { rescuer: string; prisoner: string; completesAt: number };

  private get round() { return this.state.round; }

  private get playing() {
    return this.round.phase === 'head-start' || this.round.phase === 'hunting';
  }

  override async onCreate() {
    this.round.seekerCount = this.rules.seekers;
    this.round.headStartSeconds = this.rules.headStartSeconds;
    this.round.huntSeconds = this.rules.huntSeconds;
    this.depth = new HuntDepth(this.state, this.map, (id, type, value) => this.clients.getById(id)?.send(type, value),
      (id, point, range) => this.canReach(id, point, range), id => this.cancelPuzzle(id),
      (id, point, range) => this.canUseAt(id, point, range), id => this.lockers.concealed(id),
      id => this.desks.body(id));
    await super.onCreate();
    this.onMessage<unknown>('hunt', (client, action) => this.receiveAction(client.sessionId, action));
  }

  override onAuth(client: Client, options?: { huntProtocol?: unknown; playtestKey?: unknown }) {
    super.onAuth(client, options);
    if (options?.huntProtocol !== HUNT_PROTOCOL) {
      throw new ServerError(ErrorCode.AUTH_FAILED, 'This client cannot join the match. Reload the game and try again.');
    }
    if (this.playing) throw new ServerError(ErrorCode.MATCHMAKE_UNHANDLED, 'The round is already underway.');
    return true;
  }

  override onJoin(client: Client, options?: { name?: unknown }) {
    if (this.playing) throw new ServerError(ErrorCode.MATCHMAKE_UNHANDLED, 'The round is already underway.');
    super.onJoin(client, options);
    if (!this.round.hostId) this.round.hostId = client.sessionId;
    this.depth.join(client.sessionId);
  }

  override onLeave(client: Client) {
    const id = client.sessionId;
    const participant = this.round.participants.get(id);
    if (participant) {
      for (const itemId of Array.from(participant.inventory)) this.transfer(itemId, 'available');
      this.round.participants.delete(id);
    }
    super.onLeave(client);
    this.depth.leave(id);
    this.updateRescue();
    if (this.round.hostId === id) this.round.hostId = this.state.players.keys().next().value ?? '';
    if (this.playing) this.checkWin();
  }

  protected override voicePlayer(id: string): VoicePlayer | undefined {
    const voice = super.voicePlayer(id);
    if (!voice || !this.playing) return voice;
    const player = this.round.participants.get(id);
    if (!player || player.status === 'escaped' ||
        (this.round.phase === 'head-start' && player.team === 'seeker')) return;
    return {
      ...voice,
      state: player.status === 'jailed' ? 'jailed' : 'free',
      radio: this.round.phase === 'hunting' && player.team === 'hider' && this.depth.hasRadio(id),
    };
  }

  protected override canMove(id: string) {
    if (this.round.phase === 'waiting') return true;
    const player = this.round.participants.get(id);
    // Jailed hiders may walk inside the jail; barriers keep them in (see confined).
    if (player?.status === 'jailed') return this.round.phase === 'hunting';
    return player?.status === 'active' && player.stunnedUntilTick <= this.round.tick && (this.round.phase === 'hunting' ||
      (this.round.phase === 'head-start' && player.team === 'hider'));
  }

  // Both teams can use lockers and doors. During a round a player must be active and free to act.
  protected override canUseWorld(id: string) {
    if (!this.playing) return true;
    const player = this.round.participants.get(id);
    return player?.status === 'active' && player.stunnedUntilTick <= this.round.tick &&
      !(this.round.phase === 'head-start' && player.team === 'seeker');
  }

  protected override speeds(id: string) {
    const team = this.round.participants.get(id)?.team;
    if (!team || !this.playing) return;
    return huntMovementSpeeds(team, team === 'seeker' ? this.round.seekerSpeed : this.round.hiderSpeed);
  }

  protected override tick() {
    super.tick();
    if (!this.playing) return;
    this.round.tick++;
    if (this.round.tick >= this.deadline) {
      if (this.round.phase === 'head-start') {
        this.round.phase = 'hunting';
        this.deadline += Math.ceil(this.round.huntSeconds * SIM_HZ);
      } else {
        this.finish(this.round.escapes ? 'hider' : 'seeker');
        return;
      }
    }
    this.round.remainingMs = Math.ceil((this.deadline - this.round.tick) * 1000 / SIM_HZ);
    this.updateRescue();
    if (this.round.tick % 5 === 0) this.depth.tick();
  }

  // CCTV at a monitor: anyone free to act (seekers after the head start) and jailed hiders, never during a blackout.
  protected override cctvAccess(id: string): CctvAccess {
    if (!this.playing) return super.cctvAccess(id);
    if (this.round.phase === 'hunting' && this.round.blackoutUntilTick > this.round.tick) return 'blackout';
    const player = this.round.participants.get(id);
    if (player?.status === 'jailed') return 'ok';
    return player?.status === 'active' && player.stunnedUntilTick <= this.round.tick &&
      !(this.round.phase === 'head-start' && player.team === 'seeker') ? 'ok' : 'denied';
  }

  // A blackout cuts the elevators' power: they stop where they are and resume when it ends.
  protected override elevatorPower() {
    return !(this.playing && this.round.phase === 'hunting' && this.round.blackoutUntilTick > this.round.tick);
  }

  // Jailed hiders walk around the jail but collide with its doorways.
  protected override confined(id: string) {
    return this.playing && this.round.participants.get(id)?.status === 'jailed';
  }

  protected override canUseStation(id: string, station: Station, reward?: Power) {
    return this.round.phase === 'waiting' ? super.canUseStation(id, station, reward) : this.depth.canPuzzle(id, station, reward);
  }

  protected override awardPuzzle(id: string, puzzle: Puzzle) {
    if (puzzle.reward) this.depth.grant(id, puzzle.stationId, puzzle.reward);
  }

  protected override depthRequest(client: Client, value: unknown) {
    if (!value || typeof value !== 'object' || !('kind' in value)) return;
    const id = client.sessionId;
    if (value.kind === 'sync') return this.depth.sync(id);
    if (value.kind === 'blackout') {
      const player = this.round.participants.get(id);
      if (this.round.phase === 'hunting' && id === this.round.hostId && player?.status === 'active' &&
          player.stunnedUntilTick <= this.round.tick && this.round.blackoutUntilTick === 0) {
        this.round.blackoutUntilTick = this.round.tick + 8 * SIM_HZ;
        this.depth.publishAll();
      }
      return;
    }
    if (this.playingPuzzle(id)) return;
    if (value.kind === 'use' && 'power' in value && typeof value.power === 'string') {
      this.depth.use(id, value.power as Power,
        'targetId' in value && typeof value.targetId === 'string' ? value.targetId : undefined);
    }
    if (value.kind === 'capture' && 'targetId' in value && typeof value.targetId === 'string') {
      this.capture(id, value.targetId, this.round.captureMode, 'code' in value ? value.code : undefined);
    }
  }

  private receiveAction(id: string, value: unknown) {
    if (typeof value !== 'object' || value === null || !('kind' in value)) return;
    if (value.kind === 'settings') {
      if (!this.playing && id === this.round.hostId) this.updateSettings(value);
      return;
    }
    if (value.kind === 'mode' && 'mode' in value && !this.playing && id === this.round.hostId &&
        CAPTURE_MODES.includes(value.mode as CaptureMode)) {
      this.round.captureMode = value.mode as CaptureMode;
      return;
    }
    if (value.kind === 'start' || value.kind === 'rematch') {
      if (id === this.round.hostId && this.state.players.size >= MIN_HUNT_PLAYERS &&
          (value.kind === 'start' ? this.round.phase === 'waiting' : this.round.phase === 'finished')) {
        this.start();
      }
      return;
    }
    if (this.round.phase !== 'hunting' || !('targetId' in value) || typeof value.targetId !== 'string') return;
    const participant = this.round.participants.get(id);
    if (participant?.status !== 'active' || participant.stunnedUntilTick > this.round.tick || this.playingPuzzle(id)) return;
    const target = value.targetId;
    if (participant.team === 'seeker') {
      if (value.kind === 'tag' && this.round.captureMode === 'tag') this.capture(id, target, 'tag');
      return;
    }
    if (value.kind === 'pickup') this.pickup(id, target);
    if (value.kind === 'recover' && this.round.items.get(target)?.status === 'confiscated' &&
        this.canUseAt(id, this.map.locker, INTERACT_DISTANCE)) this.transfer(target, 'carried', id);
    if (value.kind === 'rescue') this.rescue(id, target);
    if (value.kind === 'escape') this.escape(id, target, participant);
  }

  private updateSettings(value: object) {
    const seekerCount = 'seekerCount' in value ? value.seekerCount : this.round.seekerCount;
    const hiderSpeed = 'hiderSpeed' in value ? value.hiderSpeed : this.round.hiderSpeed;
    const seekerSpeed = 'seekerSpeed' in value ? value.seekerSpeed : this.round.seekerSpeed;
    // A timer that is not changed keeps its value, which may be one set by the server's own rules.
    const headStartSeconds = 'headStartSeconds' in value ? value.headStartSeconds : this.round.headStartSeconds;
    const huntSeconds = 'huntSeconds' in value ? value.huntSeconds : this.round.huntSeconds;
    if (!validHuntSpeed(hiderSpeed) || !validHuntSpeed(seekerSpeed) || typeof seekerCount !== 'number' ||
        ('seekerCount' in value && seekerCount !== 0 && !validHuntSeekerCount(this.state.players.size, seekerCount)) ||
        ('headStartSeconds' in value && !validHeadStart(headStartSeconds)) || ('huntSeconds' in value && !validRoundSeconds(huntSeconds))) return;
    Object.assign(this.round, { seekerCount, hiderSpeed, seekerSpeed, headStartSeconds, huntSeconds });
  }

  private sample<T>(values: Iterable<T>, count: number): T[] {
    const pool = Array.from(values);
    const selected: T[] = [];
    while (selected.length < count) {
      const index = this.randomIndex(pool.length);
      selected.push(pool.splice(index, 1)[0]);
    }
    return selected;
  }

  private start() {
    const split = huntTeamSplit(this.state.players.size, this.round.seekerCount);
    if (!split) return;
    const round = this.round;
    round.number++;
    round.tick = 0;
    round.winner = '';
    round.captures = 0;
    round.rescues = 0;
    round.escapes = 0;
    round.blackoutUntilTick = 0;
    round.participants.clear();
    round.items.clear();
    round.openExits.clear();
    for (const spot of this.sample(this.map.itemSpawns, this.rules.itemsPerRound)) round.items.set(spot.id, new HuntItem());
    round.openExits.push(...this.sample(this.map.exits, this.rules.openExits).map(exit => exit.id));

    const seekers = this.sample(this.state.players.keys(), split.seekers);
    for (const [id, player] of this.state.players) {
      const seeker = seekers.indexOf(id);
      const participant = new HuntParticipant();
      if (seeker >= 0) participant.team = 'seeker';
      round.participants.set(id, participant);
      this.place(id, seeker < 0 ? this.map.spawns[player.slot] : this.map.seekerSpawns[seeker]);
    }
    const headStartTicks = Math.ceil(round.headStartSeconds * SIM_HZ);
    round.phase = headStartTicks ? 'head-start' : 'hunting';
    this.deadline = headStartTicks || Math.ceil(round.huntSeconds * SIM_HZ);
    round.remainingMs = Math.ceil(this.deadline * 1000 / SIM_HZ);
    this.depth.reset();
    this.lockers.reset();
    this.storage.reset();
    this.doors.reset();
    this.cctv.reset();
    // A new game: both elevators back to floor 1, doors shut, no calls (players are already placed elsewhere).
    this.elevators.reset();
    void this.lock();
  }

  private capture(seekerId: string, targetId: string, mode: CaptureMode, code?: unknown) {
    if (!this.depth.captureAllowed(seekerId, targetId, mode, code)) return;
    const target = this.round.participants.get(targetId)!;
    if (this.depth.secondLife(targetId)) {
      target.protectedUntilTick = this.round.tick + 3 * SIM_HZ;
      return;
    }
    target.status = 'jailed';
    target.stunnedUntilTick = 0;
    this.cancelPuzzle(targetId);
    for (const itemId of Array.from(target.inventory)) this.transfer(itemId, 'confiscated');
    this.place(targetId, this.map.jailSpawn);
    this.round.captures++;
    const event: CaptureEvent = { mode, seekerId, hiderId: targetId, tick: this.round.tick };
    for (const client of this.clients) if (this.depth.listening(client.sessionId)) client.send('capture', event);
    this.depth.publishAll();
    this.checkWin();
  }

  private rescue(id: string, targetId: string) {
    if (this.rescueAttempt || !this.canRescue(id, targetId) || !this.faces(id, this.map.rescue)) return;
    this.rescueAttempt = { rescuer: id, prisoner: targetId, completesAt: this.round.tick + RESCUE_SECONDS * SIM_HZ };
    this.clients.getById(id)?.send('notice', { text: 'Opening jail. Stay close for 2 seconds.' });
    this.clients.getById(targetId)?.send('notice', { text: 'A teammate is opening the jail.' });
    for (const client of this.clients) {
      const player = this.state.players.get(client.sessionId);
      const status = this.round.participants.get(client.sessionId)?.status;
      if (!player || (status !== 'active' && status !== 'jailed')) continue;
      const listener = { x: player.x, y: player.y + 1, z: player.z };
      const gap = distance(listener, this.map.rescue);
      if (gap >= LATCH_RANGE || Math.abs(listener.y - this.map.rescue.y) > 1.75) continue;
      const clear = this.canReach(client.sessionId, this.map.rescue, LATCH_RANGE);
      client.send('rescue-latch', { volume: (1 - gap / LATCH_RANGE) * (clear ? 1 : 0.3) });
    }
  }

  private canRescue(rescuer: string, prisoner: string) {
    const player = this.round.participants.get(rescuer);
    return this.round.phase === 'hunting' && player?.team === 'hider' && player.status === 'active' &&
      player.stunnedUntilTick <= this.round.tick && !this.playingPuzzle(rescuer) && !this.cctv.watching(rescuer) &&
      !this.lockers.hidingIn(rescuer) && this.round.participants.get(prisoner)?.status === 'jailed' &&
      this.canReach(rescuer, this.map.rescue, INTERACT_DISTANCE);
  }

  private updateRescue() {
    const attempt = this.rescueAttempt;
    if (!attempt) return;
    const { rescuer, prisoner, completesAt } = attempt;
    if (!this.canRescue(rescuer, prisoner)) {
      this.rescueAttempt = undefined;
      for (const id of [rescuer, prisoner]) this.clients.getById(id)?.send('notice', { text: 'Rescue interrupted.' });
      return;
    }
    if (this.round.tick < completesAt) return;
    this.rescueAttempt = undefined;
    const target = this.round.participants.get(prisoner)!;
    target.status = 'active';
    target.protectedUntilTick = this.round.tick + Math.ceil(this.rules.protectionSeconds * SIM_HZ);
    this.place(prisoner, this.map.release);
    this.round.rescues++;
    for (const id of [rescuer, prisoner]) this.clients.getById(id)?.send('notice', { text: 'Jail opened.' });
    this.depth.publishAll();
  }

  private pickup(id: string, itemId: string) {
    const spot = this.map.itemSpawns.find(item => item.id === itemId);
    if (spot && this.round.items.get(itemId)?.status === 'available' &&
        this.canUseAt(id, spot.position, INTERACT_DISTANCE)) this.transfer(itemId, 'carried', id);
  }

  private escape(id: string, exitId: string, player: HuntParticipant) {
    if (!this.round.openExits.includes(exitId) || !player.inventory.length) return;
    const exit = this.map.exits.find(spot => spot.id === exitId);
    if (!exit || !this.canUseAt(id, exit.position, INTERACT_DISTANCE)) return;
    this.transfer(player.inventory[0], 'spent');
    for (const itemId of Array.from(player.inventory)) this.transfer(itemId, 'available');
    player.status = 'escaped';
    this.round.escapes++;
    this.depth.publishAll();
    this.checkWin();
  }

  private transfer(id: string, status: ItemStatus, ownerId = '') {
    const item = this.round.items.get(id)!;
    const previous = this.round.participants.get(item.ownerId)?.inventory;
    const index = previous?.indexOf(id) ?? -1;
    if (index >= 0) previous!.splice(index, 1);
    item.status = status;
    item.ownerId = ownerId;
    if (ownerId) this.round.participants.get(ownerId)!.inventory.push(id);
  }

  private checkWin() {
    const participants = Array.from(this.round.participants.values());
    if (!participants.some(player => player.team === 'hider' && player.status === 'active')) {
      this.finish(this.round.escapes ? 'hider' : 'seeker');
    } else if (!participants.some(player => player.team === 'seeker')) {
      this.finish('hider');
    }
  }

  private finish(winner: Team) {
    this.rescueAttempt = undefined;
    this.round.phase = 'finished';
    this.round.winner = winner;
    this.round.remainingMs = 0;
    if (winner === 'hider') this.round.hiderScore++;
    else this.round.seekerScore++;
    for (const id of this.state.players.keys()) this.cancelPuzzle(id);
    this.depth.publishAll();
    void this.unlock();
  }
}
