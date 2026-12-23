import { INTERACT_DISTANCE, deskBody, deskExitSpots, deskHidingSpot, deskLook, deskReach, readDeskRequest } from '@hop/shared';
import type { DeskSpec, Vec3 } from '@hop/shared';
import { DeskSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

// A way out may be at most this far above or below the desk's floor: a step, not a climb onto furniture.
const MAX_EXIT_STEP = 0.1;

export type DeskHooks = {
  canReach: (playerId: string, point: Vec3, range: number) => boolean;
  // Whether the player is free to hide or come out now (not in a puzzle, at CCTV, in a locker, stunned...).
  canUse: (playerId: string) => boolean;
  // Moves a player to a spot (feet), facing `yaw` if given, without the usual clean-up of a forced move.
  move: (playerId: string, feet: Vec3, yaw?: number) => void;
  // Where a player could stand at a spot, or undefined when there is no room (see LockerHooks.room).
  room: (playerId: string, feet: Vec3) => Vec3 | undefined;
};

// Owns who hides under which desk. One hider per desk; the server is the only judge.
export class DeskSystem {
  private specs: Map<string, DeskSpec>;
  // Player to desk. The desks' `occupant` fields say the same for everyone to see.
  private hiding = new Map<string, string>();

  constructor(private state: PracticeState, desks: readonly DeskSpec[], private hooks: DeskHooks) {
    this.specs = new Map(desks.map(desk => [desk.id, desk]));
    for (const id of this.specs.keys()) state.desks.set(id, new DeskSlot());
  }

  // The desk a player is hiding under, if any.
  hidingUnder(playerId: string): string | undefined { return this.hiding.get(playerId); }

  // Where the body of a player under a desk is, or undefined for anyone else.
  body(playerId: string): Vec3[] | undefined {
    const spec = this.specs.get(this.hiding.get(playerId) ?? '');
    return spec && deskBody(spec);
  }

  // Where a player under a desk ends up looking when they ask to look `look`: no further round than a neck turns.
  look(playerId: string, look: { yaw: number; pitch: number }) {
    const spec = this.specs.get(this.hiding.get(playerId) ?? '');
    return spec ? deskLook(spec, look) : look;
  }

  // Frees whatever desk a player is under, without moving them. Used when they leave, are captured, moved by the game
  // or a new round starts.
  release(playerId: string) {
    const deskId = this.hiding.get(playerId);
    if (!deskId) return;
    this.hiding.delete(playerId);
    const slot = this.state.desks.get(deskId);
    if (slot?.occupant === playerId) slot.occupant = '';
  }

  // Handles one 'desk' message. Returns true when it changed something.
  request(playerId: string, payload: unknown): boolean {
    const request = readDeskRequest(payload);
    const spec = request && this.specs.get(request.deskId);
    const slot = spec && this.state.desks.get(spec.id);
    if (!request || !spec || !slot || !this.hooks.canUse(playerId)) return false;
    if (request.kind === 'exit') return this.exit(playerId, spec);
    if (this.hiding.has(playerId) || slot.occupant || !this.hooks.canReach(playerId, deskReach(spec), INTERACT_DISTANCE)) {
      return false;
    }
    slot.occupant = playerId;
    this.hiding.set(playerId, spec.id);
    const { feet, lookYaw } = deskHidingSpot(spec);
    this.hooks.move(playerId, feet, lookYaw);
    return true;
  }

  // Out again, to the first nearby spot with room on the desk's own floor (never up on a chair or other furniture).
  // Refused (the hider stays put, safe) if every spot is blocked.
  private exit(playerId: string, spec: DeskSpec): boolean {
    if (this.hiding.get(playerId) !== spec.id) return false;
    let feet: Vec3 | undefined;
    for (const spot of deskExitSpots(spec)) {
      feet = this.hooks.room(playerId, spot);
      if (feet && Math.abs(feet.y - spec.center.y) <= MAX_EXIT_STEP) break;
      feet = undefined;
    }
    if (!feet) return false;
    this.release(playerId);
    this.hooks.move(playerId, feet);
    return true;
  }
}
