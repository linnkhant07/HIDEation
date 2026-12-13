import type { Box, Vec3 } from './contracts.js';

// The inputs every world interaction uses, and the prompt wording built from them.
export const USE_KEYS = 'E / Right Click';
export const useText = (verb: string) => `Press ${USE_KEYS} to ${verb}`;

// How far a door swings open, and how long a full swing takes.
export const DOOR_OPEN_ANGLE = Math.PI / 2;
export const DOOR_SWING_SECONDS = 0.9;
export const DOOR_HEIGHT = 2.1;
export const DOOR_THICKNESS = 0.05;

export type Flat = Readonly<{ x: number; z: number }>;

// One door panel. It turns about a vertical hinge line on the room side of the wall.
export type DoorLeaf = Readonly<{
  // Bottom of the hinge line.
  hinge: Vec3;
  // Direction from the hinge to the panel's free edge when closed (along the wall).
  along: Flat;
  // Direction the panel swings toward (into the room).
  inward: Flat;
  width: number;
  height: number;
  thickness: number;
}>;

export type DoorSpec = Readonly<{
  id: string;
  // Width of the doorway the door fills.
  width: number;
  // Name shown in prompts, such as "Room 102".
  label: string;
  // Middle of the doorway, 1 m above the floor. Used for reach checks.
  center: Vec3;
  // One leaf for a single door, two for a double door. All leaves open and close together.
  leaves: readonly DoorLeaf[];
  color: string;
}>;

export type DoorRequest = Readonly<{ kind: 'toggle'; doorId: string }>;

export function readDoorRequest(value: unknown): DoorRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('doorId' in value)) return;
  const { kind, doorId } = value;
  if (kind !== 'toggle' || typeof doorId !== 'string' || doorId.length > 64) return;
  return { kind, doorId };
}

export const doorPrompt = (open: boolean) => useText(open ? 'Close Door' : 'Open Door');

// Where a leaf is at a given opening angle (0 closed, DOOR_OPEN_ANGLE open): its center, turn about y, and size.
export function leafPose(leaf: DoorLeaf, angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dir = { x: leaf.along.x * cos + leaf.inward.x * sin, z: leaf.along.z * cos + leaf.inward.z * sin };
  // The panel's thickness sits behind its room-side face: toward the wall when closed, toward the doorway when open.
  const back = { x: -leaf.inward.x * cos + leaf.along.x * sin, z: -leaf.inward.z * cos + leaf.along.z * sin };
  return {
    center: {
      x: leaf.hinge.x + dir.x * leaf.width / 2 + back.x * leaf.thickness / 2,
      y: leaf.hinge.y + leaf.height / 2,
      z: leaf.hinge.z + dir.z * leaf.width / 2 + back.z * leaf.thickness / 2,
    },
    // Turn about y that points the panel's local x axis along `dir`.
    yaw: Math.atan2(-dir.z, dir.x),
    size: { x: leaf.width, y: leaf.height, z: leaf.thickness },
  };
}

export type DoorwayOptions = {
  id: string;
  label: string;
  // The axis the wall runs along, and the wall's center line on the other axis.
  axis: 'x' | 'z';
  wallAt: number;
  wallThickness: number;
  // Middle of the doorway along the wall, and the floor height.
  center: number;
  floor: number;
  width: number;
  // Which side of the wall is the room (+1 or -1 on the axis across the wall). Doors swing into it.
  inward: 1 | -1;
  // Which jamb holds the hinge for a single door (-1 or +1 along the wall).
  hinge?: 1 | -1;
  style?: 'single' | 'double';
  color?: string;
};

// A door that fills a doorway in a straight wall.
export function doorway(o: DoorwayOptions): DoorSpec {
  const unit = (along: number, across: number): Flat => o.axis === 'x' ? { x: along, z: across } : { x: across, z: along };
  const face = o.wallAt + o.inward * o.wallThickness / 2;
  const point = (along: number, y: number): Vec3 => o.axis === 'x'
    ? { x: along, y, z: face } : { x: face, y, z: along };
  const inward = unit(0, o.inward);
  const height = DOOR_HEIGHT - 0.02;
  const leaf = (side: 1 | -1, width: number): DoorLeaf => ({
    hinge: point(o.center + side * o.width / 2, o.floor + 0.01),
    along: unit(-side, 0), inward, width, height, thickness: DOOR_THICKNESS,
  });
  const leaves = o.style === 'double'
    ? [leaf(-1, o.width / 2 - 0.01), leaf(1, o.width / 2 - 0.01)]
    : [leaf(o.hinge ?? -1, o.width - 0.02)];
  const middle = o.axis === 'x'
    ? { x: o.center, y: o.floor + 1, z: o.wallAt } : { x: o.wallAt, y: o.floor + 1, z: o.center };
  return { id: o.id, label: o.label, width: o.width, center: middle, leaves, color: o.color ?? '#7b5b3a' };
}

// An invisible wall filling a door's doorway, for the map's `barriers`: confined players cannot pass it
// whether the door is open or shut.
export function doorwayBarrier(door: DoorSpec, wallThickness: number): Box {
  const floor = door.leaves[0].hinge.y - 0.01;
  const alongX = Math.abs(door.leaves[0].along.x) > 0.5;
  return {
    id: `${door.id}-barrier`,
    center: { x: door.center.x, y: floor + DOOR_HEIGHT / 2, z: door.center.z },
    size: alongX ? { x: door.width, y: DOOR_HEIGHT, z: wallThickness } : { x: wallThickness, y: DOOR_HEIGHT, z: door.width },
    color: '#000000',
  };
}
