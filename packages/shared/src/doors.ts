import type { Box, Vec3 } from './contracts.js';

// How far a door swings open, either way, and how long a full swing takes.
export const DOOR_OPEN_ANGLE = Math.PI / 2;
export const DOOR_SWING_SECONDS = 0.9;
export const DOOR_HEIGHT = 2.1;
export const DOOR_THICKNESS = 0.05;
// Room left between a closed door and its frame at the free edge, top and bottom, so it never rubs while swinging:
// a swinging corner moves at most thickness² / (8 × width) (well under a millimetre) toward the frame.
export const DOOR_CLEARANCE = 0.003;
// Room doors swing both ways, so each turns on a pivot in the middle of its thickness rather than on one face. The
// panel runs this far past the pivot toward the jamb, and the pivot sits far enough from the jamb that the panel's
// corners clear it at every angle. The gap left at the hinge side (about 1 cm) is covered by the seals.
export const DOOR_TAIL = 0.04;
export const DOOR_PIVOT = Math.hypot(DOOR_TAIL, DOOR_THICKNESS / 2) + DOOR_CLEARANCE;
// Gap between the two leaves of a double door.
export const DOUBLE_GAP = 0.004;
// The seals round a shut door: how far each strip reaches over the door's edge, and how deep the strips are.
export const SEAL_OVERLAP = 0.022;
export const SEAL_DEPTH = 0.02;
// How far a player must stand into the room, past the middle of the wall, to count as inside it (see swingSide).
export const SIDE_MARGIN = 0.05;

export type Flat = Readonly<{ x: number; z: number }>;

// One door panel. It turns about a vertical pivot line through the middle of its thickness.
export type DoorLeaf = Readonly<{
  // Bottom of the pivot line.
  hinge: Vec3;
  // Direction from the pivot to the panel's free edge when closed (along the wall).
  along: Flat;
  // Direction into the room. A positive angle swings the panel this way, a negative one out of the room.
  inward: Flat;
  // Panel length, including the `tail` behind the pivot.
  width: number;
  height: number;
  thickness: number;
  // How far the panel runs past the pivot, toward the jamb.
  tail: number;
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
  // Seals: strips round the shut door, just behind it on the hallway side, that cover every gap round its edges. They
  // are solid (they block sight, aiming and walking) only while the door is fully shut, like the flexible seals of a
  // real swing door, and give way the moment it starts to move in either direction. See sealsShut.
  seals: readonly Box[];
  color: string;
}>;

export type DoorRequest = Readonly<{ kind: 'toggle'; doorId: string }>;

export function readDoorRequest(value: unknown): DoorRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('doorId' in value)) return;
  const { kind, doorId } = value;
  if (kind !== 'toggle' || typeof doorId !== 'string' || doorId.length > 64) return;
  return { kind, doorId };
}

// Prompts name the action only: everyone uses E or left click, so the keys are not repeated.
export const doorPrompt = (open: boolean) => open ? 'Close Door' : 'Open Door';

// Seals are solid only while the door is fully shut.
export const sealsShut = (angle: number) => angle === 0;

// Which way a shut door opens for a player standing at `position`: +1 into the room when they are outside it (in the
// hallway or the doorway), -1 out of the room when they are inside it. Decided by where the player stands, never by
// where they look.
export function swingSide(door: DoorSpec, position: Vec3): 1 | -1 {
  const { inward } = door.leaves[0];
  const into = (position.x - door.center.x) * inward.x + (position.z - door.center.z) * inward.z;
  return into > SIDE_MARGIN ? -1 : 1;
}

// Where a leaf is at a given opening angle (0 closed, +DOOR_OPEN_ANGLE open into the room, -DOOR_OPEN_ANGLE open out of
// it): its center, turn about y, and size.
export function leafPose(leaf: DoorLeaf, angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dir = { x: leaf.along.x * cos + leaf.inward.x * sin, z: leaf.along.z * cos + leaf.inward.z * sin };
  // The pivot runs through the middle of the panel's thickness, `tail` from its jamb end.
  const reach = leaf.width / 2 - leaf.tail;
  return {
    center: { x: leaf.hinge.x + dir.x * reach, y: leaf.hinge.y + leaf.height / 2, z: leaf.hinge.z + dir.z * reach },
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

// A door that fills a doorway in a straight wall. Shut, it sits flush with the room side of the wall.
export function doorway(o: DoorwayOptions): DoorSpec {
  const unit = (along: number, across: number): Flat => o.axis === 'x' ? { x: along, z: across } : { x: across, z: along };
  const face = o.wallAt + o.inward * o.wallThickness / 2;
  const at = (along: number, y: number, across: number): Vec3 => o.axis === 'x'
    ? { x: along, y, z: across } : { x: across, y, z: along };
  const inward = unit(0, o.inward);
  // The pivot line runs down the middle of the shut panel.
  const mid = face - o.inward * DOOR_THICKNESS / 2;
  const hingeGap = DOOR_PIVOT - DOOR_TAIL;
  // The leaves fill the opening up to a hairline at the free edge, top and bottom, and about 1 cm at the hinge side.
  const height = DOOR_HEIGHT - 2 * DOOR_CLEARANCE;
  const leaf = (side: 1 | -1, width: number): DoorLeaf => ({
    hinge: at(o.center + side * (o.width / 2 - DOOR_PIVOT), o.floor + DOOR_CLEARANCE, mid),
    along: unit(-side, 0), inward, width, height, thickness: DOOR_THICKNESS, tail: DOOR_TAIL,
  });
  const double = o.style === 'double';
  const hingeSide = o.hinge ?? -1;
  const leaves = double
    ? [leaf(-1, o.width / 2 - hingeGap - DOUBLE_GAP / 2), leaf(1, o.width / 2 - hingeGap - DOUBLE_GAP / 2)]
    : [leaf(hingeSide, o.width - hingeGap - DOOR_CLEARANCE)];

  // Seals on the hallway side, right behind the shut panel. Each reaches SEAL_EMBED into the wall or lintel beside it,
  // so they overlap rather than meet face to face, and no line along a shared face can slip between them.
  const SEAL_EMBED = 0.005;
  const behind = face - o.inward * (DOOR_THICKNESS + SEAL_DEPTH / 2);
  const floor = o.floor;
  const id = `${o.id}`;
  const seal = (name: string, along: number, y: number, length: number, tall: number): Box => ({
    id: `${id}-seal-${name}`,
    center: at(along, y, behind),
    size: o.axis === 'x' ? { x: length, y: tall, z: SEAL_DEPTH } : { x: SEAL_DEPTH, y: tall, z: length },
    color: '#e4ddcd',
  });
  // A jamb seal covers the gap at that side and overlaps the panel's edge.
  const jamb = (side: 1 | -1, gap: number) => {
    const width = gap + SEAL_OVERLAP + SEAL_EMBED;
    const edge = o.center + side * o.width / 2;
    return seal(side < 0 ? 'a' : 'b', edge - side * (gap + SEAL_OVERLAP - width / 2), floor + (DOOR_HEIGHT - SEAL_OVERLAP) / 2,
      width, DOOR_HEIGHT - SEAL_OVERLAP);
  };
  const headTall = DOOR_CLEARANCE + SEAL_OVERLAP + SEAL_EMBED;
  const seals = [
    jamb(-1, double || hingeSide === -1 ? hingeGap : DOOR_CLEARANCE),
    jamb(1, double || hingeSide === 1 ? hingeGap : DOOR_CLEARANCE),
    seal('head', o.center, floor + DOOR_HEIGHT - DOOR_CLEARANCE - SEAL_OVERLAP + headTall / 2, o.width, headTall),
    ...(double ? [seal('middle', o.center, floor + (DOOR_HEIGHT - SEAL_OVERLAP) / 2, DOUBLE_GAP + 2 * SEAL_OVERLAP, DOOR_HEIGHT - SEAL_OVERLAP)] : []),
  ];
  const middle = o.axis === 'x'
    ? { x: o.center, y: o.floor + 1, z: o.wallAt } : { x: o.wallAt, y: o.floor + 1, z: o.center };
  return { id: o.id, label: o.label, width: o.width, center: middle, leaves, seals, color: o.color ?? '#7b5b3a' };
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
