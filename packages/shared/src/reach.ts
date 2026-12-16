import type { Vec3 } from './contracts.js';

// How far from straight ahead (left or right) a target may be and still count as looked at. The client only
// offers what is under the center dot; the server, which cannot see the dot, checks the player at least faces it.
// The margin allows for the player turning while the request travels.
export const FACING_LIMIT = (75 * Math.PI) / 180;
// Closer than this (sideways), a target is above or below the player and counts as faced whichever way they turn.
export const FACING_NEAR = 0.6;

// Whether a player at `origin` facing `yaw` (0 looks toward -z, positive turns left) is turned toward `target`.
export function facesTarget(origin: Vec3, yaw: number, target: Vec3, limit = FACING_LIMIT): boolean {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const flat = Math.hypot(dx, dz);
  if (flat < FACING_NEAR) return true;
  const ahead = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / flat;
  return ahead >= Math.cos(limit);
}
