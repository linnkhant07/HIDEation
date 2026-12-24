import {
  CAR_BUTTON_SIZE, FIXED_DT, INTERACT_DISTANCE, LOCKER_ANIMATION_MS, MOCK_PLAYERS, SIM_HZ, callButtonAt, callButtonLabel, carButtonLabel,
  EXIT_PROMPT, HIDE_PROMPT, canHideIn, carButtons, distance, doorPrompt, facesTarget, hidingSpot, huntMovementSpeeds,
  insideCar, itemType, lockerAction, lockerPrompt, lockerReach, STORAGE_ANIMATION_MS, storageAction, storagePrompt, storageReach,
  DESK_EXIT_PROMPT, DESK_HIDE_PROMPT, deskHidingSpot, deskLook, deskReach, limitLook, limitPitch,
} from '@hop/shared';
import type {
  DeskRequest, DeskSpec, ElevatorRequest, ElevatorState, InputFrame, InteractionPoint, LockerAimPart, LockerRequest, PlayerState, StorageRequest, TurnInput, Vec3,
} from '@hop/shared';
import type { Character, LobbyPhysics } from '@hop/shared/physics';
import type { HuntRoundState, HuntState } from '@hop/shared/hunt-state';
import type { PracticeState } from '@hop/shared/state';
import { isHunt, roomMap } from './network';
import type { PracticeConnection } from './network';
import { createYard } from './yard';
import { createMouseGrab, takeGameRelease } from './mouse-grab';
import { PlayerTrail } from './player-trail';
import type { LockerSnapshot } from './locker-view';
import type { StorageHit, StorageSnapshot } from './storage-view';
import { createUseInput, withinUse } from './interaction';
import type { Interaction, UseAction } from './interaction';

// The locker part the player is aiming at and can reach.
export type LockerTarget = Readonly<{ lockerId: string; part: LockerAimPart; open: boolean; item: string }>;

export type Readout = {
  self?: PlayerState;
  locker?: LockerTarget;
  // What the center dot is on and what E and left click will do to it. `usable` is false for information only.
  prompt?: Pick<Interaction, 'title' | 'hint' | 'action'> & { usable: boolean };
  // What the hide key (H) will do: hide in the aimed large locker or under the aimed desk, or leave the one the player
  // is in.
  hide?: { title: string };
  // Collected items as [item type ID, quantity].
  bag: readonly (readonly [string, number])[];
  aiming: boolean;
  // Where the view points, in radians: yaw 0 looks toward -z (positive turns left), positive pitch looks down.
  view?: { yaw: number; pitch: number };
  roster: readonly PlayerState[];
  // The players the center dot is on, nearest first.
  aimed: readonly string[];
  nearby?: InteractionPoint;
  nearbyActive: boolean;
  ack: number;
  fps: number;
  ping?: number;
  round?: HuntRoundState;
};

// How fast the view swings back to straight ahead when free look ends: all but 2% of the way in 0.2 seconds.
const RECENTER_RATE = 20;

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'KeyC', 'KeyE', 'KeyF', 'KeyH', 'AltLeft', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);

export function startPlay(host: HTMLElement, connection: PracticeConnection | null, report: (readout: Readout) => void,
  onFailure: (message: string) => void, fixture = false,
  overlay: () => {
    // `cctv` is the camera this player is watching; the view is drawn from it.
    paused?: boolean; cctv?: string; cctvTurn?: TurnInput; marker?: Vec3; actions?: () => readonly UseAction[]; capture?: (aimed: readonly string[]) => void;
    // The camera behind the player instead of at their eyes; V asks to switch. Escape (or losing the mouse to it) opens the menu.
    thirdPerson?: boolean; toggleView?: () => void; openMenu?: () => void;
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
  // Where the body faces (which also steers walking) and how far down the player looks.
  let yaw = 0;
  let pitch = 0;
  // Free look (hold Left Alt): how far the view is turned from those. It swings back to nothing on release.
  let free = { headYaw: 0, pitch: 0 };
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
  // Drawers and cabinet doors, as last seen, and the one under the center dot this frame.
  let storageStates = new Map<string, StorageSnapshot>();
  let storageSynced = false;
  let storageTarget: StorageHit | undefined;
  const storageSpecs = new Map((map.storage ?? []).map(spec => [spec.id, spec]));
  const storageSentAt = new Map<string, number>();
  let interaction: Interaction | undefined;
  // The locker this player is hiding in, as last seen, and what H will do this frame.
  let hidIn: string | undefined;
  let hideAction: { title: string; run: () => void } | undefined;
  const hidingLocker = () => {
    for (const [id, locker] of lockerStates) if (locker.occupant === room.sessionId) return id;
  };
  // Who lies under each occupied desk, and the desk this player is under, as last seen.
  let deskOccupants = new Map<string, string>();
  let underDesk: string | undefined;
  const deskSpecs = new Map((map.desks ?? []).map(desk => [desk.id, desk]));
  const deskSentAt = new Map<string, number>();
  const hidingDesk = () => {
    for (const [id, occupant] of deskOccupants) if (occupant === room.sessionId) return id;
  };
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
  const lockerSpecs = new Map((map.lockers ?? []).map(locker => [locker.id, locker]));
  // When this client last asked each locker to change. Blocks a second press before the first has played out.
  const lockerSentAt = new Map<string, number>();
  const localHunt = () => round?.participants.get(room.sessionId);
  const speeds = () => {
    const team = localHunt()?.team;
    if (!round || !team || round.phase === 'waiting' || round.phase === 'loading' || round.phase === 'finished') return;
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
    // Hiders stay still in their locker or under their desk until they leave it; they may still look round.
    if (overlay().paused || hidingLocker() || hidingDesk()) return false;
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
    seq = Math.max(seq, state.players.get(room.sessionId)?.ack ?? 0);
    roster = Array.from(state.players, ([id, player]) => player.snapshot(id));
    trail.record(performance.now(), roster);
    active = new Set(Array.from(state.interactions).filter(([, value]) => value.active).map(([id]) => id));
    if (state.desks) {
      deskOccupants = new Map(Array.from(state.desks, ([id, slot]) => [id, slot.occupant] as const).filter(([, who]) => who));
      const hiders = new Map<string, DeskSpec>();
      for (const [id, occupant] of deskOccupants) {
        const spec = deskSpecs.get(id);
        if (spec) hiders.set(occupant, spec);
      }
      const mine = hidingDesk();
      yard.setDeskHiders(hiders, mine ? deskSpecs.get(mine) : undefined);
      // Just put under a desk by the server: look out through its open side.
      if (mine !== underDesk) {
        underDesk = mine;
        const spec = mine ? deskSpecs.get(mine) : undefined;
        if (spec) {
          yaw = deskHidingSpot(spec).lookYaw;
          pitch = 0;
          free = { headYaw: 0, pitch: 0 };
        }
      }
    }
    if (state.lockers) {
      lockerStates = new Map(Array.from(state.lockers,
        ([id, slot]) => [id, { open: slot.open, item: slot.item, occupant: slot.occupant }]));
      yard.syncLockers(lockerStates);
      // Hiders shut in a closed locker, and everyone under a desk, show no name tag above them.
      yard.setConcealed(new Set([
        ...Array.from(lockerStates.values()).filter(locker => locker.occupant && !locker.open).map(locker => locker.occupant!),
        ...deskOccupants.values(),
      ]));
      // Just put in a locker by the server: face out through its door.
      const inside = hidingLocker();
      if (inside !== hidIn) {
        hidIn = inside;
        const spec = inside ? lockerSpecs.get(inside) : undefined;
        if (spec) yaw = hidingSpot(spec).yaw;
      }
    }
    if (state.storage?.size) {
      storageStates = new Map(Array.from(state.storage, ([id, slot]) => [id, { open: slot.open, item: slot.item }]));
      // The first time, show everything as it already is: a late joiner sees open drawers open, without them sliding.
      yard.syncStorage(storageStates, !storageSynced);
      storageSynced = true;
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
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (!overlay().paused && !typing && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
      // With the mouse held, Escape only lets it go, and the menu opens from that (see lockChange).
      if (event.code === 'Escape' && document.pointerLockElement !== canvas) {
        event.preventDefault();
        overlay().openMenu?.();
        return;
      }
      if (event.code === 'KeyV') {
        event.preventDefault();
        overlay().toggleView?.();
        return;
      }
    }
    if (overlay().paused || !GAME_KEYS.has(event.code) || event.metaKey ||
        // With free look held, every game key still works. Any other Alt combination is the browser's.
        (event.altKey && event.code !== 'AltLeft' && !keys.has('AltLeft')) ||
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.ctrlKey && (event.code === 'KeyC' || event.code === 'KeyA')) return;
    event.preventDefault();
    keys.add(event.code);
    // E and left click share one use: whatever the prompt shows.
    if (event.code === 'KeyE' && !event.repeat) use();
    if (event.code === 'KeyF' && !event.repeat) overlay().capture?.(aimedPlayers());
    // H hides in the aimed large locker, or leaves the one the player is in.
    if (event.code === 'KeyH' && !event.repeat) hideAction?.run();
  }
  function keyUp(event: KeyboardEvent) {
    // Letting go of Alt would otherwise open the browser's menu.
    if (keys.delete(event.code) && event.code === 'AltLeft') event.preventDefault();
  }
  function lockerReady(id: string) {
    return !yard.lockerMoving(id) && performance.now() - (lockerSentAt.get(id) ?? -Infinity) >= LOCKER_ANIMATION_MS + 50;
  }
  function useLocker(target: LockerTarget) {
    if (!lockerReady(target.lockerId)) return;
    lockerSentAt.set(target.lockerId, performance.now());
    const kind = lockerAction(target.open, !!target.item, target.part) === 'pickup' ? 'pickup' : 'toggle';
    const request: LockerRequest = { kind, lockerId: target.lockerId };
    room.send('locker', request);
  }
  function storageReady(id: string) {
    return !yard.storageMoving(id) && performance.now() - (storageSentAt.get(id) ?? -Infinity) >= STORAGE_ANIMATION_MS + 50;
  }
  // A drawer or cabinet door under the center dot, within reach, in front of the player and in sight.
  function aimStorage(chest: Vec3, yaw: number, hit: ReturnType<typeof yard.aim>): StorageHit | undefined {
    if (hit?.kind !== 'storage') return;
    const spec = storageSpecs.get(hit.storageId);
    if (!spec || !storageStates.has(spec.id) ||
        !withinUse(chest, yaw, storageReach(spec), point => !!physics?.hasLineOfSight(chest, point))) return;
    return { storageId: hit.storageId, part: hit.part, desk: hit.desk };
  }
  function storageInteraction(target: StorageHit): Interaction | undefined {
    const spec = storageSpecs.get(target.storageId);
    const state = storageStates.get(target.storageId);
    if (!spec || !state || !storageReady(spec.id)) return;
    const prompt = storagePrompt(spec, state.open, itemType(state.item)?.name, target.part);
    return {
      key: `storage:${spec.id}:${prompt.action}`, ...prompt,
      run: () => {
        if (!storageReady(spec.id)) return;
        storageSentAt.set(spec.id, performance.now());
        // A toggle says which way this player wants it, so a press that crosses another player's is ignored, not undone.
        const request: StorageRequest = storageAction(state.open, !!state.item, target.part) === 'pickup'
          ? { kind: 'pickup', storageId: spec.id } : { kind: 'toggle', storageId: spec.id, open: !state.open };
        room.send('storage', request);
      },
    };
  }
  // The players under the center dot that are also in front of this one's body. Looking back over the shoulder,
  // the dot can land on someone behind it.
  function aimedPlayers() {
    if (!local) return [];
    const chest = { ...local.pose.position, y: local.pose.position.y + 1 };
    return yard.aimPlayers().filter(player => facesTarget(chest, yaw, player.center)).map(player => player.id);
  }
  // Hiders cannot walk, but may still use their own locker's door and leave it.
  const canUseWorld = () => canMove() || !!hidingLocker() && canAct() || round?.phase === 'finished';
  function canAct() {
    if (overlay().paused) return false;
    if (!round || round.phase === 'waiting') return true;
    const self = localHunt();
    return self?.status === 'active' && self.stunnedUntilTick <= round.tick &&
      (round.phase === 'hunting' || (round.phase === 'head-start' && self.team === 'hider'));
  }
  // One desk request at a time.
  function sendDesk(kind: DeskRequest['kind'], deskId: string) {
    const now = performance.now();
    if (now - (deskSentAt.get(deskId) ?? -Infinity) < 250) return;
    deskSentAt.set(deskId, now);
    const request: DeskRequest = { kind, deskId };
    room.send('desk', request);
  }
  // A free desk under the center dot, within reach, in front of the player and in sight.
  function aimDesk(chest: Vec3, yaw: number, hit: ReturnType<typeof yard.aim>): DeskSpec | undefined {
    if (hit?.kind !== 'desk' || deskOccupants.has(hit.deskId)) return;
    const spec = deskSpecs.get(hit.deskId);
    if (!spec || !withinUse(chest, yaw, deskReach(spec), point => !!physics?.hasLineOfSight(chest, point))) return;
    return spec;
  }
  // One hide or exit request at a time, with the same pause as locker doors.
  function sendHide(kind: 'hide' | 'exit', lockerId: string) {
    const now = performance.now();
    if (now - (lockerSentAt.get(lockerId) ?? -Infinity) < 250) return;
    lockerSentAt.set(lockerId, now);
    const request: LockerRequest = { kind, lockerId };
    room.send('locker', request);
  }
  function aimLocker(chest: Vec3, yaw: number, hit: ReturnType<typeof yard.aim>): LockerTarget | undefined {
    if (hit?.kind !== 'locker') return;
    const spec = lockerSpecs.get(hit.lockerId);
    const state = spec && lockerStates.get(spec.id);
    if (!spec || !state || !withinUse(chest, yaw, lockerReach(spec), point => !!physics?.hasLineOfSight(chest, point))) return;
    return { lockerId: hit.lockerId, part: hit.part, ...state };
  }
  function lockerInteraction(target: LockerTarget): Interaction | undefined {
    const spec = lockerSpecs.get(target.lockerId);
    if (!spec || !lockerReady(target.lockerId)) return;
    const prompt = lockerPrompt(spec, target.open, itemType(target.item)?.name, target.part);
    return { key: `locker:${spec.id}:${prompt.action}`, ...prompt, run: () => useLocker(target) };
  }
  function doorReachable(chest: Vec3, yaw: number, id: string) {
    const spec = doorSpecs.get(id);
    return !!spec && withinUse(chest, yaw, spec.center, point => !!physics?.hasLineOfSight(chest, point, id));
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
  // Everything used through an aim box: training switches, elevator buttons, and the overlays' monitors, stations,
  // posts, passes and exits. Only the one under the center dot is ever offered.
  function useActions(): UseAction[] {
    const switches = map.interactions.map((point): UseAction => ({
      key: `switch:${point.id}`, position: point.position, action: 'toggle',
      title: active.has(point.id) ? 'Turn Off' : 'Turn On', hint: point.label,
      run: () => room.send('interact', { id: point.id }),
    }));
    return [...(overlay().actions?.() ?? []), ...switches, ...elevatorActions()];
  }
  // Each landing's call button, and the buttons inside the car this player stands in. Unpowered buttons offer nothing.
  function elevatorActions(): UseAction[] {
    if (jailed()) return [];
    const feet = local?.pose.position;
    const press = (request: ElevatorRequest) => () => room.send('elevator', request);
    return liftSpecs.flatMap(spec => {
      const car = lifts.get(spec.id);
      if (!car) return [];
      const powered = liftPower.get(spec.id) ?? true;
      const list: UseAction[] = [];
      spec.floors.forEach((_, floor) => {
        const label = callButtonLabel(car, floor, powered);
        if (!label) return;
        list.push({
          key: `elevator-call:${spec.id}:${floor}`, position: callButtonAt(spec, floor), action: 'elevator-call',
          aim: { size: { x: 0.2, y: 0.3, z: 0.12 } }, title: label.title, hint: spec.label,
          run: label.usable ? press({ kind: 'call', elevatorId: spec.id, floor }) : undefined,
        });
      });
      if (feet && insideCar(spec, car.y, feet)) {
        for (const button of carButtons(spec, car.y)) {
          const label = carButtonLabel(spec, car, button, powered);
          if (!label) continue;
          list.push({
            key: `elevator-button:${button.id}`, position: button.position, action: `elevator-${button.request.kind}`,
            aim: { size: { x: CAR_BUTTON_SIZE, y: CAR_BUTTON_SIZE, z: 0.04 } }, title: label.title,
            run: label.usable ? press({ ...button.request, elevatorId: spec.id }) : undefined,
          });
        }
      }
      return list;
    });
  }
  const mouse = createMouseGrab({
    request: canvas.requestPointerLock && (() => canvas.requestPointerLock()),
    held: () => document.pointerLockElement === canvas,
    wanted: () => !disposed && !overlay().paused,
  });
  function resetKeys() { keys.clear(); dragging = false; }
  // Hiders already look round without free look: under a desk only the head turns, and a locker hides the body.
  const freeLooking = () => keys.has('AltLeft') && !overlay().paused && !hidingDesk() && !hidingLocker();
  function rotate(dx: number, dy: number) {
    // Under a desk only the head turns, and it stops where a neck does.
    const desk = underDesk && deskSpecs.get(underDesk);
    if (desk) {
      ({ yaw, pitch } = deskLook(desk, { yaw, pitch }, { yaw: -dx, pitch: dy }));
      return;
    }
    if (freeLooking()) {
      // Limits apply to the view as a whole, so the part looked up or down is what is left of it.
      const look = limitLook({ headYaw: free.headYaw - dx, pitch: pitch + free.pitch + dy });
      free = { headYaw: look.headYaw, pitch: look.pitch - pitch };
      return;
    }
    yaw = Math.atan2(Math.sin(yaw - dx), Math.cos(yaw - dx));
    pitch = limitPitch(pitch + dy);
  }
  // Right click does nothing in the game and never opens the browser menu over it.
  function contextMenu(event: Event) { event.preventDefault(); }
  // Left click is the second use button. While the mouse is free, the first click only grabs it for looking
  // around, so clicking into the game never opens a door by accident.
  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || overlay().paused) return;
    dragging = true;
    if (mouse.click()) use();
  }
  function pointerMove(event: PointerEvent) {
    if (!overlay().paused && (dragging || document.pointerLockElement === canvas)) rotate(event.movementX * 0.0032, event.movementY * 0.0025);
  }
  function pointerUp() { dragging = false; }
  function lockChange() {
    mouse.changed();
    if (document.pointerLockElement) return;
    resetKeys();
    // The player pressed Escape (the browser takes the key to let go of the mouse): open the menu, so the screen can be used.
    if (!takeGameRelease() && !disposed && !overlay().paused) overlay().openMenu?.();
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', resetKeys);
  window.addEventListener('blur', mouse.cancel);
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
    if (!freeLooking() && (free.headYaw || free.pitch)) {
      const left = Math.exp(-RECENTER_RATE * dt);
      const still = Math.max(Math.abs(free.headYaw), Math.abs(free.pitch)) * left < 0.001;
      free = still ? { headYaw: 0, pitch: 0 } : { headYaw: free.headYaw * left, pitch: free.pitch * left };
    }
    // Under a desk the view keeps to the desk's own limits (see rotate).
    const look = hidingDesk() ? { headYaw: 0, pitch } : limitLook({ headYaw: free.headYaw, pitch: pitch + free.pitch });
    const viewYaw = Math.atan2(Math.sin(yaw + look.headYaw), Math.cos(yaw + look.headYaw));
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
        ...look,
      };
      room.send('input', input);
      pending.push(input);
      if (pending.length > SIM_HZ) pending.shift();
      stepLifts();
      // Under a desk the body stays exactly where the server laid it (see the server's tick).
      if (!hidingDesk()) physics.move(local, input, speeds());
    }
    let players = riding(trail.sample(time, roster, room.sessionId));
    if (previous && local) {
      const sneak = canMove() && pressed('KeyC', 'ControlLeft', 'ControlRight');
      const self: PlayerState = {
        ...previous, ...local.pose, yaw, ...look, sneak,
        movement: sneak ? 'sneak' : pressed('ShiftLeft', 'ShiftRight') ? 'run' : 'walk',
      };
      players = players.map(player => player.id === room.sessionId ? self : player);
      const origin = { ...local.pose.position, y: local.pose.position.y + 1 };
      nearby = map.interactions.find(point =>
        distance(origin, point.position) <= INTERACT_DISTANCE && physics!.hasLineOfSight(origin, point.position));
    }
    const overlayState = overlay();
    yard.setThirdPerson(overlayState.thirdPerson ? (from, to) => physics?.hasLineOfSight(from, to) ?? true : undefined);
    if (round) {
      players = players.filter(player => round!.participants.get(player.id)?.status !== 'escaped' || player.id === room.sessionId);
    }
    // Watching CCTV: draw the live scene, everyone included, from the chosen camera's lens.
    const fixed = overlayState.cctv ? map.depth?.cameras.find(camera => camera.id === overlayState.cctv) : undefined;
    yard.steerCctv(fixed?.id, overlayState.cctvTurn);
    const blackout = !!round && round.phase === 'hunting' && round.blackoutUntilTick > round.tick;
    if (lifts.size) yard.showElevators(lifts, liftPower);
    // This frame's aim boxes, placed before drawing so the aim below sees them where they are now.
    const actions = useActions();
    yard.setUseSpots(actions);
    yard.render(players, fixed ? '' : room.sessionId, viewYaw, look.pitch, active, dt,
      fixed, blackout, overlayState.marker);
    // One target for E and left click, for every kind of object: only what the center dot is on, and only while it
    // is within reach, in front of the player and in sight. Nothing else is ever offered.
    lockerTarget = undefined;
    storageTarget = undefined;
    let doorTarget: string | undefined;
    interaction = undefined;
    hideAction = undefined;
    const hiddenIn = hidingLocker();
    const deskIn = hidingDesk();
    yard.setHiding(hiddenIn ? lockerSpecs.get(hiddenIn) : undefined,
      !!hiddenIn && !lockerStates.get(hiddenIn)?.open && !yard.lockerMoving(hiddenIn));
    if (local && !fixed && !overlayState.paused && deskIn) {
      // Under a desk: the only thing to do is come out (H), whichever way the player looks.
      hideAction = { title: DESK_EXIT_PROMPT, run: () => sendDesk('exit', deskIn) };
    } else if (local && !fixed && !overlayState.paused && hiddenIn) {
      // Inside a locker: the only things to use are its own door (E or left click, while looking out through it) and
      // the way out (H, whichever way the player looks).
      const spec = lockerSpecs.get(hiddenIn)!;
      const state = lockerStates.get(hiddenIn)!;
      const chest = { ...local.pose.position, y: local.pose.position.y + 1 };
      if (canUseWorld() && facesTarget(chest, yaw, lockerReach(spec))) {
        lockerTarget = { lockerId: hiddenIn, part: 'door', open: state.open, item: state.item };
        interaction = lockerInteraction(lockerTarget);
      }
      hideAction = { title: EXIT_PROMPT, run: () => sendHide('exit', hiddenIn) };
    } else if (local && !fixed && !overlayState.paused && canUseWorld()) {
      const chest = { ...local.pose.position, y: local.pose.position.y + 1 };
      const hit = yard.aim();
      // Jailed hiders cannot use doors or lockers; their aim still stops at them.
      if (!jailed()) {
        lockerTarget = aimLocker(chest, yaw, hit);
        storageTarget = aimStorage(chest, yaw, hit);
        if (hit?.kind === 'door' && doorReachable(chest, yaw, hit.doorId)) doorTarget = hit.doorId;
      }
      // A desk's drawer is part of the desk: aiming at it can still hide under the desk with H.
      const deskHit = hit?.kind === 'storage' && hit.desk ? { kind: 'desk' as const, deskId: hit.desk } : hit;
      if (lockerTarget) {
        interaction = lockerInteraction(lockerTarget);
        // A large, open, empty locker nobody is in can be hidden in with H.
        const spec = lockerSpecs.get(lockerTarget.lockerId)!;
        const state = lockerStates.get(spec.id);
        const target = lockerTarget.lockerId;
        if (state && canHideIn(spec, { ...state, occupant: state.occupant ?? '' }) && !yard.lockerMoving(target)) {
          hideAction = { title: HIDE_PROMPT, run: () => sendHide('hide', target) };
        }
      } else if (doorTarget) interaction = doorInteraction(doorTarget);
      else if (deskHit?.kind === 'desk') {
        if (storageTarget) interaction = storageInteraction(storageTarget);
        // A free desk can be hidden under with H. An occupied one offers nothing, so it gives nobody away.
        const desk = !jailed() && canAct() ? aimDesk(chest, yaw, deskHit) : undefined;
        if (desk) hideAction = { title: DESK_HIDE_PROMPT, run: () => sendDesk('hide', desk.id) };
      }
      else if (storageTarget) interaction = storageInteraction(storageTarget);
      else if (hit?.kind === 'use') {
        const action = actions.find(entry => entry.key === hit.key);
        if (action && withinUse(chest, yaw, action.position, point => !!physics?.hasLineOfSight(chest, point))) interaction = action;
      }
    }
    yard.highlightLocker(lockerTarget);
    yard.highlightStorage(storageTarget);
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
        self: previous, roster, aimed: aimedPlayers(), nearby, nearbyActive: nearby !== undefined && active.has(nearby.id),
        locker: lockerTarget, bag, aiming: !!local && !fixed,
        prompt: interaction && {
          title: interaction.title, hint: interaction.hint, action: interaction.action, usable: !!interaction.run,
        },
        hide: hideAction && { title: hideAction.title },
        ack: previous?.ack ?? 0, fps: Math.round(frames / sinceReport), ping, round, view: { yaw: viewYaw, pitch: look.pitch },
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
    window.removeEventListener('blur', mouse.cancel);
    mouse.cancel();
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
