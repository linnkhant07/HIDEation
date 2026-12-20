import { randomInt } from 'node:crypto';
import { CAPTURE_RANGE, INTERACT_DISTANCE, POWER_NAMES, SIM_HZ, TEAM_POWERS, distance, facesTarget, waterAim } from '@hop/shared';
import type { CaptureMode, DepthNotice, DepthProfile, HuntMap, Power, Station, Vec3 } from '@hop/shared';
import type { HuntRoundState, HuntState } from '@hop/shared/hunt-state';

type Profile = { tools: Map<Power, number>; usedStations: Set<string>; near: boolean; last: string; listening: boolean };
type Send = (id: string, type: 'depth' | 'notice', value: DepthProfile | DepthNotice) => void;

const ACTIVE_COOLDOWN = 3 * SIM_HZ;
const MAX_TOOL_STACK = 2;
const CAPTURE_COOLDOWNS: Readonly<Record<CaptureMode, number>> = {
  tag: 0, 'name-tag': SIM_HZ, water: Math.ceil(SIM_HZ * 0.65),
};

export class HuntDepth {
  private profiles = new Map<string, Profile>();
  private captureReady = new Map<string, number>();
  private nextCaptureNotice = new Map<string, number>();
  private codes = new Map<string, string>();
  private nextTool = new Map<string, number>();

  constructor(private state: HuntState, private map: HuntMap, private send: Send,
    private canReach: (id: string, target: Vec3, range: number) => boolean,
    private cancelPuzzle: (id: string) => void,
    // Reach for using a station: as canReach, and the player must face it.
    private canUseAt: (id: string, target: Vec3, range: number) => boolean = canReach,
    // Whether a player is shut in a closed locker. Nobody can capture or stun them, and they cannot do either.
    private concealed: (id: string) => boolean = () => false,
    // Points on the body of a player lying under a desk, chest first. Undefined for anyone standing.
    private lyingBody: (id: string) => readonly Vec3[] | undefined = () => undefined) {}

  get round(): HuntRoundState { return this.state.round; }

  join(id: string) {
    this.profiles.set(id, { tools: new Map(), usedStations: new Set(), near: false, last: '', listening: false });
  }

  leave(id: string) {
    this.profiles.delete(id);
    this.captureReady.delete(id);
    this.nextCaptureNotice.delete(id);
    this.nextTool.delete(id);
    this.codes.delete(id);
    this.publishAll();
  }

  reset() {
    this.captureReady.clear();
    this.nextCaptureNotice.clear();
    this.nextTool.clear();
    this.codes.clear();
    let code = randomInt(1_000, 10_000);
    for (const [id, profile] of this.profiles) {
      profile.tools.clear();
      profile.usedStations.clear();
      profile.near = false;
      this.cancelPuzzle(id);
      if (this.round.participants.get(id)?.team === 'hider') {
        this.codes.set(id, String(code));
        code = code === 9999 ? 1000 : code + 1;
      }
    }
    this.publishAll();
  }

  sync(id: string) {
    const profile = this.profiles.get(id);
    if (profile) {
      profile.last = '';
      profile.listening = true;
    }
    this.publish(id);
  }

  listening(id: string) { return this.profiles.get(id)?.listening === true; }

  publishAll() { for (const id of this.profiles.keys()) this.publish(id); }

  canPuzzle(id: string, station: Station, reward: Power | undefined) {
    const profile = this.profiles.get(id);
    const player = this.round.participants.get(id);
    return this.round.phase === 'hunting' && !!profile && player?.status === 'active' &&
      player.stunnedUntilTick <= this.round.tick && reward !== undefined &&
      TEAM_POWERS[player.team].includes(reward) && !profile.usedStations.has(station.id) &&
      this.count(id, reward) < this.limit(reward) && this.canUseAt(id, station.position, INTERACT_DISTANCE);
  }

  grant(id: string, stationId: string, reward: Power) {
    const profile = this.profiles.get(id);
    if (!profile || profile.usedStations.has(stationId) || this.count(id, reward) >= this.limit(reward)) return;
    profile.usedStations.add(stationId);
    profile.tools.set(reward, this.count(id, reward) + 1);
    this.notice(id, `Earned ${POWER_NAMES[reward]}.`, 'reward');
    this.publishAll();
  }

  captureAllowed(id: string, target: string, mode: CaptureMode, code: unknown): boolean {
    const from = this.state.players.get(id);
    const to = this.state.players.get(target);
    const seeker = this.round.participants.get(id);
    const hider = this.round.participants.get(target);
    if (!from || !to || this.round.phase !== 'hunting' || seeker?.team !== 'seeker' || seeker.status !== 'active' ||
        seeker.stunnedUntilTick > this.round.tick || hider?.team !== 'hider' || hider.status !== 'active') return false;

    const range = CAPTURE_RANGE[mode];
    if ((this.captureReady.get(id) ?? 0) > this.round.tick) return this.captureMiss(id, 'Capture is cooling down.');
    const body = this.body(target, to);
    const chest = this.body(id, from)[0];
    if (!body.some(point => distance(chest, point) <= range)) return this.captureMiss(id, 'Move closer to capture.');
    const exposed = body.filter(point => this.canReach(id, point, range));
    if (this.concealed(id) || this.concealed(target) || !exposed.length) {
      return this.captureMiss(id, 'Capture blocked. Clear the line of sight.');
    }
    if (hider.protectedUntilTick > this.round.tick) return this.captureMiss(id, 'That hider is briefly protected.');

    this.captureReady.set(id, this.round.tick + CAPTURE_COOLDOWNS[mode]);
    if (mode === 'name-tag' && (typeof code !== 'string' || code !== this.codes.get(target))) {
      return this.captureMiss(id, 'The name-tag code did not match.');
    }
    // The seeker's own game requires the center dot on the hider. The server cannot see the dot, so it checks that the
    // seeker at least faces them.
    if (mode === 'tag' && !exposed.some(point => facesTarget(chest, from.yaw, point))) {
      return this.captureMiss(id, 'Face the hider to tag.');
    }
    if (mode === 'water' && !exposed.some(point => waterAim(from.yaw, from, point))) return this.captureMiss(id, 'Water shot missed.');
    return true;
  }

  // Where a player can be hit: the chest when standing, or the points of a body lying under a desk.
  private body(id: string, feet: Vec3): readonly Vec3[] {
    return this.lyingBody(id) ?? [{ x: feet.x, y: feet.y + 1, z: feet.z }];
  }

  private captureMiss(id: string, text: string): false {
    if ((this.nextCaptureNotice.get(id) ?? 0) <= this.round.tick) {
      this.nextCaptureNotice.set(id, this.round.tick + Math.ceil(SIM_HZ / 2));
      if (this.listening(id)) this.send(id, 'notice', { text, durationMs: 1800 });
    }
    return false;
  }

  secondLife(id: string): boolean {
    if (!this.count(id, 'second-life')) return false;
    this.consume(id, 'second-life');
    this.notice(id, 'Your second life prevented a capture.', 'alert');
    return true;
  }

  use(id: string, power: Power, target?: string) {
    const player = this.round.participants.get(id);
    const from = this.state.players.get(id);
    if (this.round.phase !== 'hunting' || !from || player?.status !== 'active' ||
        player.stunnedUntilTick > this.round.tick || !TEAM_POWERS[player.team].includes(power) ||
        !this.count(id, power) || (this.nextTool.get(id) ?? 0) > this.round.tick) return;

    if (power === 'hint') {
      const nearest = this.map.itemSpawns.filter(spot => this.round.items.get(spot.id)?.status === 'available')
        .sort((a, b) => distance(from, a.position) - distance(from, b.position))[0];
      if (!nearest) return;
      this.notice(id, 'An available pass is marked on your screen.', 'reward', nearest);
    } else if (power === 'stun' || power === 'snapshot') {
      const other = target ? this.round.participants.get(target) : undefined;
      const to = target ? this.state.players.get(target) : undefined;
      if (!target || !to || other?.status !== 'active' || other.team === player.team) return;
      const position = { x: to.x, y: to.y, z: to.z };
      if (power === 'stun') {
        if (other.stunnedUntilTick > this.round.tick || this.concealed(id) || this.concealed(target) ||
            !this.body(target, to).some(point => this.canReach(id, point, 3))) return;
        other.stunnedUntilTick = this.round.tick + 2 * SIM_HZ;
        this.cancelPuzzle(target);
        this.notice(target, 'You were stunned for two seconds.', 'alert');
        this.notice(id, 'Seeker stunned.');
      } else {
        this.notice(id, `Position scan: ${to.name}.`, 'reward', { id: 'scan', position });
        this.notice(target, 'A seeker revealed a snapshot of your location.', 'alert');
      }
    } else {
      return;
    }
    this.nextTool.set(id, this.round.tick + ACTIVE_COOLDOWN);
    this.consume(id, power);
  }

  tick() {
    for (const [id, profile] of this.profiles) {
      const player = this.round.participants.get(id);
      const from = this.state.players.get(id);
      if (this.round.phase !== 'hunting' || !from || player?.status !== 'active' || !this.count(id, 'proximity')) {
        profile.near = false;
      } else {
        const threshold = profile.near ? 6 : 5;
        const near = Array.from(this.round.participants).some(([otherId, other]) => {
          const to = this.state.players.get(otherId);
          return other.team === 'seeker' && other.status === 'active' && !!to &&
            Math.abs(from.y - to.y) < 1.8 && distance(from, to) <= threshold;
        });
        if (near && !profile.near) this.notice(id, 'A seeker is nearby.', 'alert');
        profile.near = near;
      }
    }
    this.publishAll();
  }

  hasRadio(id: string) { return this.count(id, 'radio') > 0; }

  private count(id: string, power: Power) { return this.profiles.get(id)?.tools.get(power) ?? 0; }

  private limit(power: Power) {
    return power === 'stun' || power === 'hint' || power === 'snapshot' ? MAX_TOOL_STACK : 1;
  }

  private consume(id: string, power: Power) {
    this.profiles.get(id)?.tools.set(power, this.count(id, power) - 1);
    this.publish(id);
  }

  private notice(id: string, text: string, tone?: DepthNotice['tone'], pin?: DepthNotice['pin']) {
    if (this.listening(id)) this.send(id, 'notice', { text, tone, pin });
  }

  private publish(id: string) {
    const profile = this.profiles.get(id);
    if (!profile?.listening) return;
    const player = this.round.participants.get(id);
    const radio = this.round.phase === 'hunting' && player?.team === 'hider' &&
      player.status !== 'escaped' && this.count(id, 'radio') > 0;
    const snapshot: DepthProfile = {
      tools: Array.from(profile.tools).filter(([, remaining]) => remaining > 0)
        .map(([power, remaining]) => ({ power, remaining, readyTick: this.nextTool.get(id) ?? 0 })),
      radioPeers: radio ? Array.from(this.round.participants)
        .filter(([otherId, other]) => otherId !== id && other.team === 'hider' &&
          other.status !== 'escaped' && this.count(otherId, 'radio') > 0)
        .map(([otherId, other]) => ({ id: otherId, jailed: other.status === 'jailed' })) : [],
      codes: this.round.phase === 'hunting' && this.round.captureMode === 'name-tag' &&
        player?.team === 'seeker' && player.status === 'active' && player.stunnedUntilTick <= this.round.tick
        ? Array.from(this.codes).filter(([otherId]) => {
          const other = this.round.participants.get(otherId);
          const to = this.state.players.get(otherId);
          return other?.status === 'active' && to && this.body(otherId, to).some(point => this.canReach(id, point, CAPTURE_RANGE['name-tag']));
        }).map(([otherId, code]) => ({ id: otherId, code })) : [],
    };
    const serialized = JSON.stringify(snapshot);
    if (profile.last === serialized) return;
    profile.last = serialized;
    this.send(id, 'depth', snapshot);
  }
}
