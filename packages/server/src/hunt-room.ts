import { randomInt } from 'node:crypto';
import { ErrorCode, ServerError } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import {
  DEFAULT_HUNT_RULES, HUNT_FIXTURE, HUNT_PROTOCOL, INTERACT_DISTANCE, MIN_HUNT_PLAYERS,
  SEEKER_SPEEDS, SIM_HZ,
} from '@hop/shared';
import type { HuntMap, HuntRules, ItemStatus, Team } from '@hop/shared';
import { HuntItem, HuntParticipant, HuntState } from '@hop/shared/hunt-state';
import { PracticeRoom } from './practice-room.js';

const TAG_RANGE = 1.65;

export class HuntRoom extends PracticeRoom {
  protected override map: HuntMap = HUNT_FIXTURE;
  protected rules: HuntRules = DEFAULT_HUNT_RULES;
  protected randomIndex: (max: number) => number = randomInt;
  override state = new HuntState();
  private deadline = 0;

  private get round() { return this.state.round; }

  private get playing() {
    return this.round.phase === 'head-start' || this.round.phase === 'hunting';
  }

  override async onCreate() {
    await super.onCreate();
    this.onMessage<unknown>('hunt', (client, action) => this.receiveAction(client.sessionId, action));
  }

  override onAuth(_client: Client, options?: { huntProtocol?: unknown }) {
    return options?.huntProtocol === HUNT_PROTOCOL && !this.playing;
  }

  override onJoin(client: Client, options?: { name?: unknown }) {
    if (this.playing) throw new ServerError(ErrorCode.MATCHMAKE_UNHANDLED, 'The round is already underway.');
    super.onJoin(client, options);
    if (!this.round.hostId) this.round.hostId = client.sessionId;
  }

  override onLeave(client: Client) {
    const id = client.sessionId;
    const participant = this.round.participants.get(id);
    if (participant) {
      for (const itemId of Array.from(participant.inventory)) this.transfer(itemId, 'available');
      this.round.participants.delete(id);
    }
    super.onLeave(client);
    if (this.round.hostId === id) this.round.hostId = this.state.players.keys().next().value ?? '';
    if (this.playing) this.checkWin();
  }

  protected override canMove(id: string) {
    if (this.round.phase === 'waiting') return true;
    const player = this.round.participants.get(id);
    return player?.status === 'active' && (this.round.phase === 'hunting' ||
      (this.round.phase === 'head-start' && player.team === 'hider'));
  }

  protected override speeds(id: string) {
    return this.round.participants.get(id)?.team === 'seeker' ? SEEKER_SPEEDS : undefined;
  }

  protected override tick() {
    super.tick();
    if (!this.playing) return;
    this.round.tick++;
    if (this.round.tick >= this.deadline) {
      if (this.round.phase === 'head-start') {
        this.round.phase = 'hunting';
        this.deadline += Math.ceil(this.rules.huntSeconds * SIM_HZ);
      } else {
        this.finish(this.round.escapes ? 'hider' : 'seeker');
        return;
      }
    }
    this.round.remainingMs = Math.ceil((this.deadline - this.round.tick) * 1000 / SIM_HZ);
  }

  private receiveAction(id: string, value: unknown) {
    if (typeof value !== 'object' || value === null || !('kind' in value)) return;
    if (value.kind === 'start' || value.kind === 'rematch') {
      if (id === this.round.hostId && this.state.players.size >= MIN_HUNT_PLAYERS &&
          (value.kind === 'start' ? this.round.phase === 'waiting' : this.round.phase === 'finished')) {
        this.start();
      }
      return;
    }
    if (this.round.phase !== 'hunting' || !('targetId' in value) || typeof value.targetId !== 'string') return;
    const participant = this.round.participants.get(id);
    if (participant?.status !== 'active') return;
    const target = value.targetId;
    if (participant.team === 'seeker') {
      if (value.kind === 'tag') this.tag(id, target);
      return;
    }
    if (value.kind === 'pickup') this.pickup(id, target);
    if (value.kind === 'recover' && this.round.items.get(target)?.status === 'confiscated' &&
        this.canReach(id, this.map.locker, INTERACT_DISTANCE)) this.transfer(target, 'carried', id);
    if (value.kind === 'rescue') this.rescue(id, target);
    if (value.kind === 'escape') this.escape(id, target, participant);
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
    const round = this.round;
    round.number++;
    round.tick = 0;
    round.winner = '';
    round.captures = 0;
    round.rescues = 0;
    round.escapes = 0;
    round.participants.clear();
    round.items.clear();
    round.openExits.clear();
    for (const spot of this.sample(this.map.itemSpawns, this.rules.itemsPerRound)) round.items.set(spot.id, new HuntItem());
    round.openExits.push(...this.sample(this.map.exits, this.rules.openExits).map(exit => exit.id));

    const seekers = this.sample(this.state.players.keys(), this.rules.seekers);
    for (const [id, player] of this.state.players) {
      const seeker = seekers.indexOf(id);
      const participant = new HuntParticipant();
      if (seeker >= 0) participant.team = 'seeker';
      round.participants.set(id, participant);
      this.place(id, seeker < 0 ? this.map.spawns[player.slot] : this.map.seekerSpawns[seeker]);
    }
    const headStartTicks = Math.ceil(this.rules.headStartSeconds * SIM_HZ);
    round.phase = headStartTicks ? 'head-start' : 'hunting';
    this.deadline = headStartTicks || Math.ceil(this.rules.huntSeconds * SIM_HZ);
    round.remainingMs = Math.ceil(this.deadline * 1000 / SIM_HZ);
    void this.lock();
  }

  private tag(seekerId: string, targetId: string) {
    const target = this.round.participants.get(targetId);
    const player = this.state.players.get(targetId);
    if (!player || target?.team !== 'hider' || target.status !== 'active' ||
        target.protectedUntilTick > this.round.tick ||
        !this.canReach(seekerId, { x: player.x, y: player.y + 1, z: player.z }, TAG_RANGE)) return;
    target.status = 'jailed';
    for (const itemId of Array.from(target.inventory)) this.transfer(itemId, 'confiscated');
    this.place(targetId, this.map.jailSpawn);
    this.round.captures++;
    this.checkWin();
  }

  private rescue(id: string, targetId: string) {
    const target = this.round.participants.get(targetId);
    if (target?.status !== 'jailed' || !this.canReach(id, this.map.rescue, INTERACT_DISTANCE)) return;
    target.status = 'active';
    target.protectedUntilTick = this.round.tick + Math.ceil(this.rules.protectionSeconds * SIM_HZ);
    this.place(targetId, this.map.release);
    this.round.rescues++;
  }

  private pickup(id: string, itemId: string) {
    const spot = this.map.itemSpawns.find(item => item.id === itemId);
    if (spot && this.round.items.get(itemId)?.status === 'available' &&
        this.canReach(id, spot.position, INTERACT_DISTANCE)) this.transfer(itemId, 'carried', id);
  }

  private escape(id: string, exitId: string, player: HuntParticipant) {
    if (!this.round.openExits.includes(exitId) || !player.inventory.length) return;
    const exit = this.map.exits.find(spot => spot.id === exitId);
    if (!exit || !this.canReach(id, exit.position, INTERACT_DISTANCE)) return;
    this.transfer(player.inventory[0], 'spent');
    for (const itemId of Array.from(player.inventory)) this.transfer(itemId, 'available');
    player.status = 'escaped';
    this.round.escapes++;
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
    this.round.phase = 'finished';
    this.round.winner = winner;
    this.round.remainingMs = 0;
    if (winner === 'hider') this.round.hiderScore++;
    else this.round.seekerScore++;
    void this.unlock();
  }
}
