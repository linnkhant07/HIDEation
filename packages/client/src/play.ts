import {
  FIXED_DT, INTERACT_DISTANCE, LOCKER_ANIMATION_MS, MOCK_PLAYERS, SIM_HZ, distance, doorPrompt, huntMovementSpeeds, itemType,
  insideCar, lockerAction, lockerPrompt, lockerReach, useText,
} from '@hop/shared';
import type {
  ElevatorState, InputFrame, InteractionPoint, LockerAimPart, LockerRequest, PlayerState, TurnInput, Vec3,
} from '@hop/shared';
import type { Character, LobbyPhysics } from '@hop/shared/physics';
import type { HuntRoundState, HuntState } from '@hop/shared/hunt-state';
import type { PracticeState } from '@hop/shared/state';
import { isHunt, roomMap } from './network';
import type { PracticeConnection } from './network';
import { createYard } from './yard';
import { PlayerTrail } from './player-trail';
import type { LockerSnapshot } from './locker-view';
import { cameraMode, clampPitch, modeBlend, stepBlend } from './camera';
import { chooseInteraction, chooseNearby, createUseInput } from './interaction';
import type { Interaction, NearbyAction } from './interaction';

// The locker part the player is aiming at and can reach.
export type LockerTarget = Readonly<{ lockerId: string; part: LockerAimPart; open: boolean; item: string }>;

export type Readout = {
  self?: PlayerState;
  locker?: LockerTarget;
  // What E and left click will do right now.
  prompt?: Pick<Interaction, 'title' | 'hint' | 'action'>;
  // Collected items as [item type ID, quantity].
  bag: readonly (readonly [string, number])[];
  aiming: boolean;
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
  'KeyC', 'KeyE', 'KeyF', 'KeyV', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);

export function startPlay(host: HTMLElement, connection: PracticeConnection | null, report: (readout: Readout) => void,
  onFailure: (message: string) => void, fixture = false,
  overlay: () => {
    // `cctv` is the camera this player is watching; the view is drawn from it.
    paused?: boolean; cctv?: string; cctvTurn?: TurnInput; marker?: Vec3; actions?: () => readonly NearbyAction[]; capture?: () => void;
  } = () => ({})) {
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
  let lockerStates = new Map<string, LockerSnapshot>();
  let bag: [string, number][] = [];
  let lockerTarget: LockerTarget | undefined;
  let interaction: Interaction | undefined;
  // Elevators: the server's last word on each car, the cars as predicted up to this client's newest input (what is
  // drawn and collided with), and whether each has power.
  let liftsServer = new Map<string, ElevatorState>();
  let lifts = new Map<string, ElevatorState>();
  let liftPower = new Map<string, boolean>();
  const liftSpecs = map.elevators ?? [];
  const copyLifts = (from: ReadonlyMap<string, ElevatorState>) => new Map(Array.from(from, ([id, car]) => [id, { ...car }]));
  // One prediction tick for the cars, carrying this player if they ride one. Other players are the server's job.
  const stepLifts = (carry = true) => {
    if (!physics || !lifts.size) return;
    const powered = Array.from(liftPower.values()).every(Boolean);
    physics.stepElevators(lifts, FIXED_DT, powered, carry && local ? [local] : []);
  };
  // Restarts the cars from the server's states and runs them forward over the inputs it has not confirmed yet.
  const replayLifts = (carry: boolean) => {
    lifts = copyLifts(liftsServer);
    if (!lifts.size || !physics) return;
    physics.setElevators(lifts);
    for (let i = 0; i < pending.length; i++) stepLifts(carry);
  };
  // Each door's synced state, and the angle last given to local physics.
  let doorStates = new Map<string, { open: boolean; angle: number }>();
  const doorApplied = new Map<string, number>();
  const doorSpecs = new Map((map.doors ?? []).map(door => [door.id, door]));
  const doorSentAt = new Map<string, number>();
  const use = createUseInput(() => interaction);
  // Camera only: switching perspective never changes the player's position, yaw or movement.
  let cameraBlend = modeBlend(cameraMode.get());
  const lockerSpecs = new Map((map.lockers ?? []).map(locker => [locker.id, locker]));
  // When this client last asked each locker to change. Blocks a second press before the first has played out.
  const lockerSentAt = new Map<string, number>();
  const localHunt = () => round?.participants.get(room.sessionId);
  const speeds = () => {
    const team = localHunt()?.team;
    if (!round || !team || round.phase === 'waiting' || round.phase === 'finished') return;
    return huntMovementSpeeds(team, team === 'seeker' ? round.seekerSpeed : round.hiderSpeed);
  };

  // Other players are drawn a moment in the past, but the cars are drawn now. Someone riding a car is therefore drawn
  // at their height above its floor, on the car as shown, so they never appear to sink into it or float above it.
  function riding(players: PlayerState[]) {
    if (!lifts.size) return players;
    return players.map(player => {
      if (player.id === room.sessionId) return player;
      const latest = roster.find(entry => entry.id === player.id)?.position;
      for (const spec of liftSpecs) {
        const server = liftsServer.get(spec.id);
        const shown = lifts.get(spec.id);
        if (!latest || !server || !shown || !insideCar(spec, server.y, latest)) continue;
        return { ...player, position: { ...player.position, y: latest.y - server.y + shown.y } };
      }
      return player;
    });
  }

  function canMove() {
    if (overlay().paused) return false;
    if (!round || round.phase === 'waiting') return true;
    const self = localHunt();
    if (self?.status === 'jailed') return round.phase === 'hunting';
    return self?.status === 'active' && self.stunnedUntilTick <= round.tick &&
      (round.phase === 'hunting' || (round.phase === 'head-start' && self.team === 'hider'));
  }
  // Jailed hiders move like everyone else but collide with the jail's doorways, and cannot use doors or lockers.
  const jailed = () => !!round && (round.phase === 'head-start' || round.phase === 'hunting') &&
    localHunt()?.status === 'jailed';

  void import('@hop/shared/physics').then(async ({ initializePhysics, LobbyPhysics }) => {
    await initializePhysics();
    if (disposed) return;
    physics = new LobbyPhysics(map);
    doorApplied.clear();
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
    if (state.lockers) {
      lockerStates = new Map(Array.from(state.lockers, ([id, slot]) => [id, { open: slot.open, item: slot.item }]));
      yard.syncLockers(lockerStates);
    }
    if (state.doors) {
      doorStates = new Map(Array.from(state.doors, ([id, slot]) => [id, { open: slot.open, angle: slot.angle }]));
      yard.syncDoors(new Map(Array.from(doorStates, ([id, door]) => [id, door.angle])));
      // Local prediction collides with doors where the server has them.
      for (const [id, door] of doorStates) {
        if (!physics || doorApplied.get(id) === door.angle) continue;
        physics.setDoorAngle(id, door.angle);
        doorApplied.set(id, door.angle);
      }
    }
    if (state.elevators) {
      liftsServer = new Map(Array.from(state.elevators, ([id, slot]) => [id, slot.snapshot()]));
      liftPower = new Map(Array.from(state.elevators, ([id, slot]) => [id, slot.powered]));
      if (!lifts.size) lifts = copyLifts(liftsServer);
    }
    if (state.cctv) {
      yard.syncCctv(new Map(Array.from(state.cctv, ([id, slot]) => [id, { watchers: slot.watchers, yaw: slot.yaw, pitch: slot.pitch }])));
    }
    bag = Array.from(state.bags?.get(room.sessionId)?.items ?? [], ([id, count]) => [id, count]);
    if (round) {
      for (const [id, item] of round.items) if (item.status === 'available') active.add(id);
      for (const id of round.openExits) active.add(id);
    }
    const snapshot = roster.find(player => player.id === room.sessionId);
    if (!snapshot || !physics) return replayLifts(false);
    const { x, y, z } = snapshot.position;
    // This player has not moved since the last update: only the cars need to catch up.
    if (previous?.ack === snapshot.ack && previous.position.x === x &&
        previous.position.y === y && previous.position.z === z &&
        previous.verticalSpeed === snapshot.verticalSpeed && previous.grounded === snapshot.grounded) return replayLifts(false);
    previous = snapshot;
    local ??= physics.addCharacter(snapshot.position);
    pending = pending.filter(frame => frame.seq > snapshot.ack);
    physics.reset(local, snapshot);
    local.confined = jailed();
    // Replay the inputs the server has not confirmed yet, with the cars moving on from where the server has them.
    lifts = copyLifts(liftsServer);
    if (lifts.size) physics.setElevators(lifts);
    const movable = canMove();
    for (const frame of pending) {
      stepLifts();
      if (movable) physics.move(local, frame, speeds());
    }
  }
  room.onStateChange(receive);
  receive(room.state);

  function keyDown(event: KeyboardEvent) {
    if (overlay().paused || !GAME_KEYS.has(event.code) || event.altKey || event.metaKey ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.ctrlKey && (event.code === 'KeyC' || event.code === 'KeyA')) return;
    event.preventDefault();
    keys.add(event.code);
    // E and left click share one use: whatever the prompt shows.
    if (event.code === 'KeyE' && !event.repeat) use();
    if (event.code === 'KeyF' && !event.repeat) overlay().capture?.();
    if (event.code === 'KeyV' && !event.repeat) cameraMode.toggle();
  }
  function keyUp(event: KeyboardEvent) { keys.delete(event.code); }
  function useLocker(target: LockerTarget) {
    const now = performance.now();
    if (yard.lockerMoving(target.lockerId) || now - (lockerSentAt.get(target.lockerId) ?? -Infinity) < LOCKER_ANIMATION_MS + 50) return;
    lockerSentAt.set(target.lockerId, now);
    const kind = lockerAction(target.open, !!target.item, target.part) === 'pickup' ? 'pickup' : 'toggle';
    const request: LockerRequest = { kind, lockerId: target.lockerId };
    room.send('locker', request);
  }
  const canUseWorld = () => canMove() || round?.phase === 'finished';
  function aimLocker(origin: Vec3, hit: ReturnType<typeof yard.aim>): LockerTarget | undefined {
    if (hit?.kind !== 'locker') return;
    const spec = lockerSpecs.get(hit.lockerId);
    const state = spec && lockerStates.get(spec.id);
    if (!spec || !state) return;
    const reach = lockerReach(spec);
    if (distance(origin, reach) > INTERACT_DISTANCE || !physics?.hasLineOfSight(origin, reach)) return;
    return { lockerId: hit.lockerId, part: hit.part, ...state };
  }
  function lockerInteraction(target: LockerTarget): Interaction | undefined {
    const spec = lockerSpecs.get(target.lockerId);
    if (!spec) return;
    const prompt = lockerPrompt(spec, target.open, itemType(target.item)?.name, target.part);
    return { key: `locker:${spec.id}:${prompt.action}`, ...prompt, run: () => useLocker(target) };
  }
  function doorReachable(origin: Vec3, id: string) {
    const spec = doorSpecs.get(id);
    return !!spec && distance(origin, spec.center) <= INTERACT_DISTANCE && !!physics?.hasLineOfSight(origin, spec.center, id);
  }
  function doorInteraction(id: string): Interaction | undefined {
    const state = doorStates.get(id);
    if (!state) return;
    return {
      key: `door:${id}:${state.open}`, door: id, title: doorPrompt(state.open), action: state.open ? 'close-door' : 'open-door',
      run: () => {
        // A door ignores a second press until its swing has had time to start on the server.
        const now = performance.now();
        if (now - (doorSentAt.get(id) ?? -Infinity) < 250) return;
        doorSentAt.set(id, now);
        room.send('door', { kind: 'toggle', doorId: id });
      },
    };
  }
  // Doors, switches and the overlay's stations, rescue posts, passes and exits, for when nothing is aimed at.
  function nearbyActions(): NearbyAction[] {
    const doors = jailed() ? [] : Array.from(doorStates.keys(), id => {
      const spec = doorSpecs.get(id)!;
      const door = doorInteraction(id);
      return door && { ...door, position: spec.center, range: 1.6 };
    }).filter(entry => !!entry);
    const switches = map.interactions.map(point => ({
      key: `switch:${point.id}`, position: point.position, action: 'toggle',
      title: `${point.label} - ${useText(active.has(point.id) ? 'Turn Off' : 'Turn On')}`,
      run: () => room.send('interact', { id: point.id }),
    }));
    return [...(overlay().actions?.() ?? []), ...doors, ...switches];
  }
  function resetKeys() { keys.clear(); dragging = false; }
  function rotate(dx: number, dy: number) {
    yaw = Math.atan2(Math.sin(yaw - dx), Math.cos(yaw - dx));
    pitch = clampPitch(cameraMode.get(), pitch + dy);
  }
  // Right click does nothing in the game and never opens the browser menu over it.
  function contextMenu(event: Event) { event.preventDefault(); }
  // Set once the browser refuses to lock the mouse: from then on every left click is a use, and dragging turns.
  let lockRefused = false;
  // Left click is the second use button. While the mouse is free, the first click only grabs it for looking
  // around, so clicking into the game never opens a door by accident.
  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || overlay().paused) return;
    dragging = true;
    if (document.pointerLockElement === canvas || lockRefused || !canvas.requestPointerLock) {
      use();
      return;
    }
    try {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => { lockRefused = true; });
    } catch { lockRefused = true; }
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
  canvas.addEventListener('contextmenu', contextMenu);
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
      local.confined = jailed();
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
      stepLifts();
      physics.move(local, input, speeds());
    }
    let players = riding(trail.sample(time, roster, room.sessionId));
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
    // Watching CCTV: draw the live scene, everyone included, from the chosen camera's lens.
    const fixed = overlayState.cctv ? map.depth?.cameras.find(camera => camera.id === overlayState.cctv) : undefined;
    yard.steerCctv(fixed?.id, overlayState.cctvTurn);
    const mode = cameraMode.get();
    cameraBlend = stepBlend(cameraBlend, mode, dt);
    // Ease the view into the new perspective's look-up and look-down limits instead of snapping.
    pitch += (clampPitch(mode, pitch) - pitch) * Math.min(1, dt * 10);
    const blackout = !!round && round.phase === 'hunting' && round.blackoutUntilTick > round.tick;
    if (lifts.size) yard.showElevators(lifts, liftPower);
    yard.render(players, fixed ? '' : room.sessionId, yaw, pitch, active, dt,
      fixed, blackout, overlayState.marker, cameraBlend);
    // One target for E and left click: what the center dot is on first, otherwise the best nearby action.
    lockerTarget = undefined;
    let doorTarget: string | undefined;
    interaction = undefined;
    if (local && !fixed && !overlayState.paused && canUseWorld()) {
      const chest = { ...local.pose.position, y: local.pose.position.y + 1 };
      // Jailed hiders cannot use doors or lockers; their aim still stops at them.
      const hit = jailed() ? undefined : yard.aim();
      lockerTarget = aimLocker(chest, hit);
      if (hit?.kind === 'door' && doorReachable(chest, hit.doorId)) doorTarget = hit.doorId;
      const aimed = lockerTarget ? lockerInteraction(lockerTarget) : doorTarget ? doorInteraction(doorTarget) : undefined;
      const close = aimed ? undefined : chooseNearby(nearbyActions(), chest, yaw,
        action => !!physics?.hasLineOfSight(chest, action.position, action.door));
      interaction = chooseInteraction(aimed, close);
      doorTarget = interaction?.door;
    }
    yard.highlightLocker(lockerTarget);
    yard.highlightDoor(doorTarget);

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
        locker: lockerTarget, bag, aiming: !!local && !fixed,
        prompt: interaction && { title: interaction.title, hint: interaction.hint, action: interaction.action },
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
    canvas.removeEventListener('contextmenu', contextMenu);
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
