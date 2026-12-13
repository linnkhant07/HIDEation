import {
  INTERACT_DISTANCE, callButtonAt, carButtons, initialElevator, insideCar, pressElevator, readElevatorRequest,
} from '@hop/shared';
import type { ElevatorSpec, ElevatorState, Vec3 } from '@hop/shared';
import type { Character, LobbyPhysics } from '@hop/shared/physics';
import { ElevatorSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

export type ElevatorHooks = {
  // Whether the player may use buttons right now (free to act, not watching CCTV, not in a puzzle).
  canUse: (playerId: string) => boolean;
  // Reach check (distance, line of sight and facing) to a button.
  canReach: (playerId: string, point: Vec3, range: number) => boolean;
  // Every player's body: where they stand, and the bodies the cars carry.
  characters: () => Iterable<[string, Character]>;
  // False during a blackout: cars stop dead and refuse every button.
  powered: () => boolean;
};

// Owns every elevator. Each car keeps its own floor, destination, doors and calls; nothing is shared between cars.
// The server is the only authority: it steps the cars every tick, carries their riders, and checks every press.
export class ElevatorSystem {
  private specs: Map<string, ElevatorSpec>;
  private states = new Map<string, ElevatorState>();

  constructor(private state: PracticeState, specs: readonly ElevatorSpec[], private physics: LobbyPhysics, private hooks: ElevatorHooks) {
    this.specs = new Map(specs.map(spec => [spec.id, spec]));
    for (const spec of specs) state.elevators.set(spec.id, new ElevatorSlot());
    this.reset();
  }

  // Every car back to the bottom floor with its doors shut and no calls. Used at the start of each round, after
  // players have been placed, so nobody is inside.
  reset() {
    for (const spec of this.specs.values()) this.states.set(spec.id, initialElevator(spec));
    this.physics.setElevators(this.states);
    this.publish();
  }

  // A button press. Every button needs reach (close, in sight and faced); buttons inside a car also need the player to
  // be in that car.
  request(playerId: string, payload: unknown): boolean {
    const request = readElevatorRequest(payload);
    const spec = request && this.specs.get(request.elevatorId);
    const car = spec && this.states.get(spec.id);
    if (!request || !spec || !car || !this.hooks.canUse(playerId)) return false;
    if (request.kind === 'call') {
      if (request.floor >= spec.floors.length ||
          !this.hooks.canReach(playerId, callButtonAt(spec, request.floor), INTERACT_DISTANCE)) return false;
    } else {
      const button = carButtons(spec, car.y).find(entry => entry.request.kind === request.kind &&
        (request.kind !== 'select' || (entry.request.kind === 'select' && entry.request.floor === request.floor)));
      if (!button || !this.riding(playerId, spec, car) ||
          !this.hooks.canReach(playerId, button.position, INTERACT_DISTANCE)) return false;
    }
    const done = pressElevator(spec, car, request, this.hooks.powered());
    if (done) this.publish();
    return done;
  }

  // One tick: every car moves (or, without power, stops where it is) and carries whoever stands in it.
  step(dt: number) {
    const powered = this.hooks.powered();
    this.physics.stepElevators(this.states, dt, powered, Array.from(this.hooks.characters(), ([, body]) => body));
    this.publish(powered);
  }

  private riding(playerId: string, spec: ElevatorSpec, car: ElevatorState) {
    for (const [id, body] of this.hooks.characters()) if (id === playerId) return insideCar(spec, car.y, body.pose.position);
    return false;
  }

  private publish(powered = this.hooks.powered()) {
    for (const [id, car] of this.states) {
      const slot = this.state.elevators.get(id)!;
      for (const [key, value] of Object.entries(car) as [keyof ElevatorState, number | string][]) {
        if (slot[key] !== value) (slot as unknown as Record<string, unknown>)[key] = value;
      }
      if (slot.powered !== powered) slot.powered = powered;
    }
  }
}
