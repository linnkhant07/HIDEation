import type { PlayerState } from '@hop/shared';

type Snapshot = { at: number; players: ReadonlyMap<string, PlayerState> };
const INTERPOLATION_MS = 90;
export const TELEPORT_DISTANCE = 2.5;

export class PlayerTrail {
  private frames: Snapshot[] = [];

  record(at: number, players: readonly PlayerState[]) {
    this.frames.push({ at, players: new Map(players.map(player => [player.id, player])) });
    if (this.frames.length > 8) this.frames.shift();
  }

  sample(now: number, current: readonly PlayerState[], localId: string): PlayerState[] {
    const time = now - INTERPOLATION_MS;
    const after = this.frames.findIndex(frame => frame.at > time);
    if (after < 0) return [...current];
    const before = this.frames[Math.max(0, after - 1)];
    const next = this.frames[after];
    const blend = before === next ? 0 : (time - before.at) / (next.at - before.at);
    return current.map(player => {
      if (player.id === localId) return player;
      const a = before.players.get(player.id);
      const b = next.players.get(player.id);
      if (!a || !b) return player;
      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const dz = b.position.z - a.position.z;
      if (Math.hypot(dx, dy, dz) > TELEPORT_DISTANCE) return a;
      const angle = b.yaw - a.yaw;
      return {
        ...a,
        position: { x: a.position.x + dx * blend, y: a.position.y + dy * blend, z: a.position.z + dz * blend },
        yaw: a.yaw + Math.atan2(Math.sin(angle), Math.cos(angle)) * blend,
        pitch: a.pitch + (b.pitch - a.pitch) * blend,
        headYaw: a.headYaw + (b.headYaw - a.headYaw) * blend,
      };
    });
  }
}
