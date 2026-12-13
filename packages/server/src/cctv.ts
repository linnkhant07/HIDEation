import { readCctvRequest, watcherCounts } from '@hop/shared';
import type { CameraAnchor, CctvCloseReason, CctvMonitor, CctvStatus } from '@hop/shared';
import { CctvSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

// Whether a player may watch CCTV right now, and if not, why.
export type CctvAccess = 'ok' | 'blackout' | 'denied';

export type CctvHooks = {
  access: (playerId: string) => CctvAccess;
  // Whether the player stands within reach of the monitor and can see it.
  atMonitor: (playerId: string, monitor: CctvMonitor) => boolean;
  send: (playerId: string, status: CctvStatus) => void;
};

type Session = { monitorId: string; cameraId: string };

// Owns every player's CCTV session. Each player watches at most one camera, and only while standing at a monitor.
// The shared watcher counts (the red lights) are always recomputed from these sessions, never adjusted by hand,
// so a light can only be on while someone is actually watching that camera.
export class CctvSystem {
  private sessions = new Map<string, Session>();
  private cameras: readonly CameraAnchor[];
  private monitors: Map<string, CctvMonitor>;

  constructor(private state: PracticeState, cameras: readonly CameraAnchor[], monitors: readonly CctvMonitor[],
    private hooks: CctvHooks) {
    this.cameras = cameras;
    this.monitors = new Map(monitors.map(monitor => [monitor.id, monitor]));
    for (const camera of cameras) state.cctv.set(camera.id, new CctvSlot());
  }

  watching(playerId: string) { return this.sessions.has(playerId); }
  cameraOf(playerId: string) { return this.sessions.get(playerId)?.cameraId; }

  request(playerId: string, payload: unknown): boolean {
    const request = readCctvRequest(payload);
    if (!request) return false;
    if (request.kind === 'close') {
      if (!this.sessions.has(playerId)) return false;
      this.end(playerId, 'closed');
      return true;
    }
    if (request.kind === 'select') {
      const session = this.sessions.get(playerId);
      if (!session || !this.cameras.some(camera => camera.id === request.cameraId)) return false;
      session.cameraId = request.cameraId;
      this.publish();
      this.hooks.send(playerId, { open: true, monitorId: session.monitorId, cameraId: session.cameraId });
      return true;
    }
    // Already watching (a repeated click or message): repeat the current view rather than refuse it, so the
    // client never shows CCTV closed while the server still counts it as a viewer.
    const current = this.sessions.get(playerId);
    if (current) {
      this.hooks.send(playerId, { open: true, ...current });
      return false;
    }
    const monitor = this.monitors.get(request.monitorId);
    const access = this.hooks.access(playerId);
    if (!monitor || !this.cameras.length || access !== 'ok' ||
        !this.hooks.atMonitor(playerId, monitor)) {
      this.hooks.send(playerId, { open: false, reason: access === 'blackout' ? 'blackout' : 'denied' });
      return false;
    }
    const session = { monitorId: monitor.id, cameraId: this.cameras[0].id };
    this.sessions.set(playerId, session);
    this.publish();
    this.hooks.send(playerId, { open: true, ...session });
    return true;
  }

  // Runs every tick: anyone who no longer may watch, or is no longer at their monitor, stops watching.
  tick() {
    for (const [playerId, session] of this.sessions) {
      const access = this.hooks.access(playerId);
      if (access !== 'ok') this.end(playerId, access === 'blackout' ? 'blackout' : 'lost-access');
      else if (!this.hooks.atMonitor(playerId, this.monitors.get(session.monitorId)!)) this.end(playerId, 'lost-access');
    }
  }

  // The player was moved by the game (captured, rescued, respawned, new round): their session ends.
  moved(playerId: string) {
    if (this.sessions.has(playerId)) this.end(playerId, 'lost-access');
  }

  // The player left the room. There is nobody to tell.
  leave(playerId: string) {
    if (this.sessions.delete(playerId)) this.publish();
  }

  // Ends every session, such as at the start of a round.
  reset() {
    for (const playerId of Array.from(this.sessions.keys())) this.end(playerId, 'lost-access');
  }

  private end(playerId: string, reason: CctvCloseReason) {
    this.sessions.delete(playerId);
    this.publish();
    this.hooks.send(playerId, { open: false, reason });
  }

  private publish() {
    const counts = watcherCounts(this.cameras.map(camera => camera.id),
      Array.from(this.sessions.values(), session => session.cameraId));
    for (const [cameraId, count] of counts) {
      const slot = this.state.cctv.get(cameraId);
      if (slot && slot.watchers !== count) slot.watchers = count;
    }
  }
}
