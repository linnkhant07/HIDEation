import { INTERACT_DISTANCE, distance } from '@hop/shared';
import type { Vec3 } from '@hop/shared';

// The one thing E and right click will do right now, and the prompt that says so.
export type Interaction = Readonly<{
  key: string;
  title: string;
  hint?: string;
  // Short name of the action, for styling and tests (open, close, pickup, rescue, ...).
  action: string;
  // Missing when the prompt is only information, such as an exit without a pass.
  run?: () => void;
  // The door this acts on: highlighted while targeted, and never hiding itself from sight checks.
  door?: string;
}>;

// Something used by standing near it, such as a rescue post or a puzzle station.
export type NearbyAction = Interaction & Readonly<{ position: Vec3; range?: number }>;

// How long after one use a second press counts as the same input (E and right click together, or a double click).
export const USE_COOLDOWN_MS = 200;

// Picks the nearby action to offer: in range, preferring what the player faces, then the closest.
// `visible` lets the caller drop actions behind walls.
export function chooseNearby(actions: readonly NearbyAction[], chest: Vec3, yaw: number,
  visible: (action: NearbyAction) => boolean = () => true): NearbyAction | undefined {
  const forward = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  let best: NearbyAction | undefined;
  let bestScore = Infinity;
  for (const action of actions) {
    const gap = distance(chest, action.position);
    if (gap > (action.range ?? INTERACT_DISTANCE)) continue;
    const flat = Math.hypot(action.position.x - chest.x, action.position.z - chest.z);
    const facing = flat < 0.05 ? 1 : ((action.position.x - chest.x) * forward.x + (action.position.z - chest.z) * forward.z) / flat;
    // Something straight ahead counts as half as far away as the same thing directly behind.
    const score = gap * (1.5 - facing / 2);
    if (score < bestScore && visible(action)) {
      best = action;
      bestScore = score;
    }
  }
  return best;
}

// The camera-targeted object always wins over things that are merely nearby.
export const chooseInteraction = (aimed: Interaction | undefined, nearby: Interaction | undefined) => aimed ?? nearby;

// Turns E presses and right clicks into uses: each input runs at most one action, and a second input that
// arrives within the cooldown (pressing both together) is ignored.
export function createUseInput(current: () => Interaction | undefined, now: () => number = () => performance.now()) {
  let last = -Infinity;
  return () => {
    const interaction = current();
    if (!interaction?.run) return false;
    const time = now();
    if (time - last < USE_COOLDOWN_MS) return false;
    last = time;
    interaction.run();
    return true;
  };
}
