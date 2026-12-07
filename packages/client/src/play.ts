import { FIXED_DT, INTERACT_DISTANCE, MOCK_PLAYERS, SIM_HZ, distance, huntMovementSpeeds } from '@hop/shared';
import type { CameraView, InputFrame, InteractionPoint, PlayerState, Vec3 } from '@hop/shared';
import type { Character, LobbyPhysics } from '@hop/shared/physics';
import type { HuntRoundState, HuntState } from '@hop/shared/hunt-state';
import type { PracticeState } from '@hop/shared/state';
import { isHunt, roomMap } from './network';
import type { PracticeConnection } from './network';
import { createYard } from './yard';
import { PlayerTrail } from './player-trail';

export type Readout = {
  self?: PlayerState;
  roster: readonly PlayerState[];
  nearby?: InteractionPoint;
  nearbyActive: boolean;
  ack: number;
  fps: number;
  ping?: number;
  round?: HuntRoundState;
};

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'KeyC', 'KeyE', 'KeyF', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);

export function startPlay(host: HTMLElement, connection: PracticeConnection | null, report: (readout: Readout) => void,
  onFailure: (message: string) => void, fixture = false,
  overlay: () => { paused?: boolean; view?: CameraView; marker?: Vec3; interact?: () => boolean; capture?: () => void } = () => ({})) {
  const hunt = !!connection && isHunt(connection.name);
  const map = roomMap(connection?.name);
  const yard = createYard(host, map);
  const canvas = host.querySelector('canvas')!;
  let raf = 0;
  let disposed = false;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(raf);
    onFailure('The 3D renderer lost its connection. Leave the room and rejoin to try again.');
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  if (!connection) {
    const draw = () => yard.render(fixture ? MOCK_PLAYERS : [], '', 0, 0, new Set(), 1);
    draw();
    const previewResize = new ResizeObserver(draw);
    previewResize.observe(host);
    return () => {
      previewResize.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      yard.dispose();
    };
  }

  const room = connection;
  const trail = new PlayerTrail();
  const keys = new Set<string>();
  let yaw = 0;
  let pitch = 0.34;
  let pending: InputFrame[] = [];
  let seq = 0;
  let physics: LobbyPhysics | undefined;
  let local: Character | undefined;
  let previous: PlayerState | undefined;
  let roster: readonly PlayerState[] = [];
  let active = new Set<string>();
  let nearby: InteractionPoint | undefined;
  let ping: number | undefined;
  let dragging = false;
  let round: HuntRoundState | undefined;
  const localHunt = () => round?.participants.get(room.sessionId);
  const speeds = () => {
    const team = localHunt()?.team;
    if (!round || !team || round.phase === 'waiting' || round.phase === 'finished') return;
    return huntMovementSpeeds(team, team === 'seeker' ? round.seekerSpeed : round.hiderSpeed);
  };

  function canMove() {
    if (overlay().paused) return false;
    if (!round || round.phase === 'waiting') return true;
    const self = localHunt();
    return self?.status === 'active' && self.stunnedUntilTick <= round.tick &&
      (round.phase === 'hunting' || (round.phase === 'head-start' && self.team === 'hider'));
  }

  void import('@hop/shared/physics').then(async ({ initializePhysics, LobbyPhysics }) => {
    await initializePhysics();
    if (disposed) return;
    physics = new LobbyPhysics(map);
    receive(room.state);
  }).catch(() => {
    if (!disposed) onFailure('The physics engine could not load.');
  });

  function receive(state: PracticeState | undefined) {
    if (!state?.players) return;
    if (hunt) round = (state as HuntState).round;
    roster = Array.from(state.players, ([id, player]) => player.snapshot(id));
    trail.record(performance.now(), roster);
    active = new Set(Array.from(state.interactions).filter(([, value]) => value.active).map(([id]) => id));
    if (round) {
      for (const [id, item] of round.items) if (item.status === 'available') active.add(id);
      for (const id of round.openExits) active.add(id);
    }
    const snapshot = roster.find(player => player.id === room.sessionId);
    if (!snapshot || !physics) return;
    const { x, y, z } = snapshot.position;
    if (previous?.ack === snapshot.ack && previous.position.x === x &&
        previous.position.y === y && previous.position.z === z &&
        previous.verticalSpeed === snapshot.verticalSpeed && previous.grounded === snapshot.grounded) return;
    previous = snapshot;
    local ??= physics.addCharacter(snapshot.position);
    pending = pending.filter(frame => frame.seq > snapshot.ack);
    physics.reset(local, snapshot);
    if (canMove()) for (const frame of pending) physics.move(local, frame, speeds());
  }
  room.onStateChange(receive);
  receive(room.state);

  function keyDown(event: KeyboardEvent) {
    if (overlay().paused || !GAME_KEYS.has(event.code) || event.altKey || event.metaKey ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.ctrlKey && (event.code === 'KeyC' || event.code === 'KeyA')) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.code === 'KeyE' && !event.repeat && !overlay().interact?.() && nearby) room.send('interact', { id: nearby.id });
    if (event.code === 'KeyF' && !event.repeat) overlay().capture?.();
  }
  function keyUp(event: KeyboardEvent) { keys.delete(event.code); }
  function resetKeys() { keys.clear(); dragging = false; }
  function rotate(dx: number, dy: number) {
    yaw = Math.atan2(Math.sin(yaw - dx), Math.cos(yaw - dx));
    pitch = Math.min(0.9, Math.max(0.12, pitch + dy));
  }
  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || overlay().paused) return;
    dragging = true;
    if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
      try { void Promise.resolve(canvas.requestPointerLock()).catch(() => {}); } catch { /* Drag still works. */ }
    }
  }
  function pointerMove(event: PointerEvent) {
    if (!overlay().paused && (dragging || document.pointerLockElement === canvas)) rotate(event.movementX * 0.0032, event.movementY * 0.0025);
  }
  function pointerUp() { dragging = false; }
  function lockChange() {
    if (!document.pointerLockElement) resetKeys();
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', resetKeys);
  canvas.addEventListener('pointerdown', pointerDown);
  window.addEventListener('pointerup', pointerUp);
  window.addEventListener('pointermove', pointerMove);
  document.addEventListener('pointerlockchange', lockChange);

  let last = performance.now();
  let sinceReport = 0.15;
  let sincePing = 1.5;
  let accumulated = 0;
  let frames = 0;
  const pressed = (...codes: string[]) => codes.some(code => keys.has(code));
  const frame = (time: number) => {
    const dt = Math.min((time - last) / 1000, 0.1);
    last = time;
    if (overlay().paused) resetKeys();
    accumulated = Math.min(accumulated + dt, 3 * FIXED_DT);
    rotate((+pressed('ArrowLeft') - +pressed('ArrowRight')) * dt * -1.85,
      (+pressed('ArrowDown') - +pressed('ArrowUp')) * dt * 0.65);
    while (accumulated >= FIXED_DT) {
      accumulated -= FIXED_DT;
      if (!local || !physics || !room.connection.isOpen) continue;
      const movable = canMove();
      const input: InputFrame = {
        seq: ++seq,
        x: movable ? +pressed('KeyD') - +pressed('KeyA') : 0,
        z: movable ? +pressed('KeyS') - +pressed('KeyW') : 0,
        yaw,
        sprint: pressed('ShiftLeft', 'ShiftRight'),
        sneak: movable && pressed('KeyC', 'ControlLeft', 'ControlRight'),
      };
      room.send('input', input);
      pending.push(input);
      if (pending.length > SIM_HZ) pending.shift();
      physics.move(local, input, speeds());
    }
    let players = trail.sample(time, roster, room.sessionId);
    if (previous && local) {
      const sneak = canMove() && pressed('KeyC', 'ControlLeft', 'ControlRight');
      const self: PlayerState = {
        ...previous, ...local.pose, yaw, sneak,
        movement: sneak ? 'sneak' : pressed('ShiftLeft', 'ShiftRight') ? 'run' : 'walk',
      };
      players = players.map(player => player.id === room.sessionId ? self : player);
      const origin = { ...local.pose.position, y: local.pose.position.y + 1 };
      nearby = map.interactions.find(point =>
        distance(origin, point.position) <= INTERACT_DISTANCE && physics!.hasLineOfSight(origin, point.position));
    }
    const overlayState = overlay();
    if (round) {
      players = players.filter(player => round!.participants.get(player.id)?.status !== 'escaped' || player.id === room.sessionId);
    }
    const fixed = map.depth?.cameras.find(camera => camera.id === overlayState.view?.id);
    const blackout = !!round && round.phase === 'hunting' && round.blackoutUntilTick > round.tick;
    yard.render(fixed ? overlayState.view!.players : players, fixed ? '' : room.sessionId, yaw, pitch, active, dt,
      fixed, blackout, overlayState.marker);

    frames += 1;
    sinceReport += dt;
    sincePing += dt;
    if (sincePing >= 1.5 && room.connection.isOpen) {
      sincePing = 0;
      room.ping(ms => { ping = ms; });
    }
    if (sinceReport >= 0.15) {
      report({
        self: previous, roster, nearby, nearbyActive: nearby !== undefined && active.has(nearby.id),
        ack: previous?.ack ?? 0, fps: Math.round(frames / sinceReport), ping, round,
      });
      frames = 0;
      sinceReport = 0;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    window.removeEventListener('blur', resetKeys);
    canvas.removeEventListener('pointerdown', pointerDown);
    window.removeEventListener('pointerup', pointerUp);
    window.removeEventListener('pointermove', pointerMove);
    document.removeEventListener('pointerlockchange', lockChange);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    room.onStateChange.remove(receive);
    physics?.dispose();
    yard.dispose();
  };
}
