import { INTERACT_DISTANCE, distance, facesTarget } from '@hop/shared';
import type { Vec3 } from '@hop/shared';

// The one thing E and left click will do right now, and the prompt that says so.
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

// An object used through an invisible aim box: a monitor, a button, a station, a post or an exit. Doors and lockers
// are aimed at through their own meshes instead. `position` is the point the server measures reach to; `aim` is the
// box the center dot must be on (centered on `position` when it has no center of its own).
export type UseAction = Interaction & Readonly<{ position: Vec3; aim?: Readonly<{ center?: Vec3; size: Vec3 }> }>;
export const DEFAULT_AIM_SIZE: Vec3 = { x: 0.6, y: 0.6, z: 0.6 };

// How long after one use a second press counts as the same input (E and left click together, or a double click).
export const USE_COOLDOWN_MS = 200;

// The one rule for every object, matching the server: the point it is used from must be within reach of the chest,
// in front of the player (never behind, even in third person where the camera sits behind them), and in sight.
export function withinUse(chest: Vec3, yaw: number, point: Vec3, sees: (point: Vec3) => boolean) {
  return distance(chest, point) <= INTERACT_DISTANCE && facesTarget(chest, yaw, point) && sees(point);
}

// Turns E presses and left clicks into uses: each input runs at most one action, and a second input that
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
