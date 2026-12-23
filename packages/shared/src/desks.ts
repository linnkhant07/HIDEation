import type { Box, Vec3 } from './contracts.js';

// ---------- Office workstations: a desk a player can hide under, with its chair ----------
//
// Every desk runs along x (its width) and has its open side, where the chair stands, toward +z or -z. Under the desktop
// is a cavity closed by a side panel at each end and a modesty panel at the back. The modesty panel stops short of
// the floor, so a hider can be glimpsed from behind at floor level; the open side is partly screened by the chair.

export type DeskSpec = Readonly<{
  id: string;
  // Name shown in prompts, such as "Room 301 Desk 4".
  label: string;
  // Middle of the desk's footprint, on the floor it stands on.
  center: Vec3;
  // Outside size: width along x, depth along z, height to the top of the desktop.
  width: number;
  depth: number;
  height: number;
  // The z direction of the open side, where the chair stands and where a hider looks out.
  facing: 1 | -1;
  // IDs of the solids that make up the desk itself (desktop and panels), for aiming. The chair is not part of it.
  parts: readonly string[];
}>;

// A hider's synced request: hide under a desk, or leave the one they are under (H).
export type DeskRequest = Readonly<{ kind: 'hide' | 'exit'; deskId: string }>;

export function readDeskRequest(value: unknown): DeskRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('deskId' in value)) return;
  const { kind, deskId } = value;
  if ((kind !== 'hide' && kind !== 'exit') || typeof deskId !== 'string' || deskId.length > 64) return;
  return { kind, deskId };
}

export const DESK_HIDE_PROMPT = 'Hide Under Desk';
export const DESK_EXIT_PROMPT = 'Leave Desk';

export const DESK_HEIGHT = 0.8;
export const DESK_TOP = 0.04;
export const DESK_PANEL = 0.04;
export const MODESTY_PANEL = 0.03;
// The modesty panel's bottom edge, above the floor. Below it, a hider can be seen from behind the desk.
export const MODESTY_GAP = 0.3;
// The chair's seat starts this far out from the desk's open edge.
const CHAIR_GAP = 0.08;
const SEAT = { width: 0.5, depth: 0.48, top: 0.48, thickness: 0.06 };
const BACKREST = { width: 0.46, thickness: 0.05, bottom: 0.5, top: 0.86 };
const STEM = 0.08;

// The empty space under the desktop, as a box: between the side panels, from the floor to the desktop's underside, and
// from the modesty panel to the open edge. A hider's whole body stays inside it.
export function deskCavity(desk: DeskSpec): { center: Vec3; size: Vec3 } {
  const { center: c, width, depth, height, facing } = desk;
  const inner = { x: width - 2 * DESK_PANEL, y: height - DESK_TOP, z: depth - MODESTY_PANEL };
  return {
    center: { x: c.x, y: c.y + inner.y / 2, z: c.z + facing * MODESTY_PANEL / 2 },
    size: inner,
  };
}

// The point the server and client use for reach and line-of-sight checks: just above the middle of the desktop.
export const deskReach = (desk: DeskSpec): Vec3 =>
  ({ x: desk.center.x, y: desk.center.y + desk.height + 0.1, z: desk.center.z });

// Where a hider is placed and how they lie. The body lies along the desk with the head toward +x: `bodyYaw` turns the
// avatar so its back points that way; the pose then rolls it onto its side, facing out through the open side.
// `feet` is the avatar's origin on the floor, under the hips; HIP_SHIFT puts the
// figure in the middle of the cavity. `lookYaw` is where the view starts: straight out through the open side.
// The client's pose (avatar.ts) and its test keep the figure inside deskCavity.
export const HIP_SHIFT = 0.45;
export function deskHidingSpot(desk: DeskSpec): { feet: Vec3; bodyYaw: number; lookYaw: number } {
  return {
    feet: { x: desk.center.x - HIP_SHIFT, y: desk.center.y + 0.02, z: desk.center.z },
    bodyYaw: Math.PI / 2,
    // Yaw 0 looks toward -z; an open side toward +z is looked out of at yaw pi.
    lookYaw: desk.facing === 1 ? Math.PI : 0,
  };
}

// How far a hider's head turns from straight out through the open side, in radians: to either side, and up or down. The
// hider's own view, the head everyone sees and the server all keep to this.
export const DESK_LOOK = { yaw: Math.PI / 3, pitch: 70 * Math.PI / 180 } as const;

// Turns a hider's look by `turn` and keeps it within DESK_LOOK of the desk's open side. A turn stops at the limit, however
// large it is; a look that starts beyond it comes back to the nearer side.
export function deskLook(desk: DeskSpec, look: { yaw: number; pitch: number }, turn = { yaw: 0, pitch: 0 }) {
  const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const limit = (angle: number, max: number) => Math.min(max, Math.max(-max, angle));
  const { lookYaw } = deskHidingSpot(desk);
  return {
    yaw: wrap(lookYaw + limit(wrap(look.yaw - lookYaw) + turn.yaw, DESK_LOOK.yaw)),
    pitch: limit(look.pitch + turn.pitch, DESK_LOOK.pitch),
  };
}

// Points inside the body of a hider lying under a desk: middle of the torso (first), head and knees. Captures and stuns
// aim at these instead of a standing player's chest, so the desk and chair block them as they block the view.
export function deskBody(desk: DeskSpec): Vec3[] {
  const { x, y, z } = desk.center;
  return [[-0.03, -0.11], [0.44, -0.08], [-0.2, 0.18]].map(([dx, out]) => ({ x: x + dx, y: y + 0.34, z: z + desk.facing * out }));
}

// Places to come out to, best first: beside the chair on the open side, further out past it, then behind the desk and
// past its ends. The server takes the first one with room for the player.
export function deskExitSpots(desk: DeskSpec): Vec3[] {
  const { center: c, width, depth, facing } = desk;
  const front = depth / 2 + 0.45;
  const back = -(depth / 2 + 0.45);
  const end = width / 2 + 0.45;
  return [
    [-0.6, front], [0.6, front], [0, depth / 2 + 1.15], [-0.6, depth / 2 + 1.0], [0.6, depth / 2 + 1.0],
    [0, back], [-0.5, back], [0.5, back], [-end, 0], [end, 0],
  ].map(([dx, dz]) => ({ x: c.x + dx, y: c.y + 0.02, z: c.z + facing * dz }));
}

export type WorkstationOptions = {
  id: string;
  label: string;
  // Middle of the desk's footprint and the floor it stands on.
  x: number;
  floor: number;
  z: number;
  width: number;
  depth: number;
  facing: 1 | -1;
  color?: string;
  chairColor?: string;
};

const block = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string): Box =>
  ({ id, center: { x, y, z }, size: { x: w, y: h, z: d }, color });

// A desk with its chair pulled up to the open side, facing the desk. Returns the desk, every solid to add to the map, and
// the small parts that are only drawn.
export function workstation(o: WorkstationOptions): { desk: DeskSpec; solids: Box[]; drawn: Box[] } {
  const color = o.color ?? '#8b5a2b';
  const chair = o.chairColor ?? '#2f343b';
  const { id, x, z, floor: y0, width, depth, facing } = o;
  const under = DESK_HEIGHT - DESK_TOP;
  const modesty = under - MODESTY_GAP;
  const desk = [
    block(`${id}-top`, x, y0 + DESK_HEIGHT - DESK_TOP / 2, z, width, DESK_TOP, depth, color),
    block(`${id}-left`, x - width / 2 + DESK_PANEL / 2, y0 + under / 2, z, DESK_PANEL, under, depth, color),
    block(`${id}-right`, x + width / 2 - DESK_PANEL / 2, y0 + under / 2, z, DESK_PANEL, under, depth, color),
    block(`${id}-modesty`, x, y0 + MODESTY_GAP + modesty / 2, z - facing * (depth / 2 - MODESTY_PANEL / 2),
      width - 2 * DESK_PANEL, modesty, MODESTY_PANEL, color),
  ];
  // The chair: seat, backrest on the far side of the seat, and a single stem down to the floor.
  const seatZ = z + facing * (depth / 2 + CHAIR_GAP + SEAT.depth / 2);
  const backZ = z + facing * (depth / 2 + CHAIR_GAP + SEAT.depth - BACKREST.thickness / 2);
  const seats = [
    block(`${id}-chair-seat`, x, y0 + SEAT.top - SEAT.thickness / 2, seatZ, SEAT.width, SEAT.thickness, SEAT.depth, chair),
    block(`${id}-chair-back`, x, y0 + (BACKREST.bottom + BACKREST.top) / 2, backZ,
      BACKREST.width, BACKREST.top - BACKREST.bottom, BACKREST.thickness, chair),
    block(`${id}-chair-stem`, x, y0 + (SEAT.top - SEAT.thickness) / 2, seatZ, STEM, SEAT.top - SEAT.thickness, STEM, chair),
  ];
  return {
    desk: {
      id, label: o.label, center: { x, y: y0, z }, width, depth, height: DESK_HEIGHT, facing,
      parts: desk.map(part => part.id),
    },
    solids: [...desk, ...seats],
    // Joins the backrest to the seat, across the gap left between them.
    drawn: [block(`${id}-chair-joint`, x, y0 + (SEAT.top + BACKREST.bottom) / 2, backZ, 0.3, 0.06, 0.03, chair)],
  };
}

// How far the chair reaches out from the desk's middle (for layout checks).
export const CHAIR_REACH = (depth: number) => depth / 2 + CHAIR_GAP + SEAT.depth;
