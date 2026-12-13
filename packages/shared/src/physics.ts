import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider } from '@dimforge/rapier3d-compat';
import { FIXED_DT } from './contracts.js';
import { DEFAULT_MOVEMENT_SPEEDS } from './hunt.js';
import type { MovementSpeeds } from './hunt.js';
export { DEFAULT_MOVEMENT_SPEEDS };
export type { MovementSpeeds };
import type { MapDefinition, Movement, Vec3 } from './contracts.js';
import { leafPose } from './doors.js';

const RADIUS = 0.31;
const HALF_SEGMENT = 0.55;
const CENTER_HEIGHT = RADIUS + HALF_SEGMENT;
const STATIC_GROUP = 0x00010001;
const CHARACTER_GROUP = 0x00020000;
// Barriers belong to their own group. Normal movement ignores them; confined movement also collides with them.
const BARRIER_GROUP = 0x00040001;
const CONFINED_GROUP = 0x00010005;
const GRAVITY = 19;
// Rapier's character controller occasionally lets one tick of gravity (about 2 cm) sink a body into the floor, and a
// sunk body cannot slide sideways. Each move lifts the feet back onto a floor at most this far above them.
const MAX_FLOOR_LIFT = 0.05;
// Where the controller's skin normally rests the feet above the floor.
const REST_HEIGHT = 0.0175;
let initialization: Promise<void> | undefined;

export const initializePhysics = () => initialization ??= RAPIER.init();


export type BodyPose = { position: Vec3; verticalSpeed: number; grounded: boolean };
// `confined` players (jailed hiders) also collide with the map's barriers, so they cannot leave the jail.
export type Character = { collider: Collider; pose: BodyPose; confined?: boolean };

export class LobbyPhysics {
  private world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private controller = this.world.createCharacterController(0.018);
  // Each door's panels: solid colliders that move as the door turns.
  private doors = new Map<string, { leaves: NonNullable<MapDefinition['doors']>[number]['leaves']; colliders: Collider[] }>();

  constructor(map: MapDefinition) {
    this.world.timestep = FIXED_DT;
    this.controller.enableAutostep(0.25, 0.34, false);
    this.controller.enableSnapToGround(0.25);
    for (const { center, size } of map.solids) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
        .setTranslation(center.x, center.y, center.z)
        .setCollisionGroups(STATIC_GROUP));
    }
    for (const { center, size } of map.barriers ?? []) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
        .setTranslation(center.x, center.y, center.z)
        .setCollisionGroups(BARRIER_GROUP));
    }
    for (const door of map.doors ?? []) {
      const colliders = door.leaves.map(leaf => this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(leaf.width / 2, leaf.height / 2, leaf.thickness / 2).setCollisionGroups(STATIC_GROUP)));
      this.doors.set(door.id, { leaves: door.leaves, colliders });
      this.setDoorAngle(door.id, 0);
    }
    this.world.step();
  }

  // Turns a door's panels to an opening angle. They block movement and sight wherever they are.
  setDoorAngle(id: string, angle: number) {
    const door = this.doors.get(id);
    if (!door) return;
    door.leaves.forEach((leaf, index) => {
      const pose = leafPose(leaf, angle);
      door.colliders[index].setTranslation(pose.center);
      door.colliders[index].setRotation({ x: 0, y: Math.sin(pose.yaw / 2), z: 0, w: Math.cos(pose.yaw / 2) });
    });
    // Ray casts and movement only see moved colliders after a step. The world has no free bodies, so this only refreshes queries.
    this.world.step();
  }

  // The sideways move that would lift a character clear of a door's panels, or undefined when they do not touch.
  doorOverlap(id: string, character: Character): Vec3 | undefined {
    const door = this.doors.get(id);
    let x = 0;
    let z = 0;
    for (const collider of door?.colliders ?? []) {
      const contact = character.collider.contactCollider(collider, 0);
      if (!contact || contact.distance >= -0.001) continue;
      // normal1 points from the character toward the panel; move the other way by the overlap depth.
      const flat = Math.hypot(contact.normal1.x, contact.normal1.z) || 1;
      x -= contact.normal1.x / flat * -contact.distance;
      z -= contact.normal1.z / flat * -contact.distance;
    }
    return x || z ? { x, y: 0, z } : undefined;
  }

  // Moves a character sideways as far as walls allow, ignoring the given door so it can slide out of it.
  shove(character: Character, delta: Vec3, doorId: string) {
    const ignore = new Set((this.doors.get(doorId)?.colliders ?? []).map(collider => collider.handle));
    this.controller.computeColliderMovement(character.collider, { x: delta.x, y: 0, z: delta.z }, undefined,
      character.confined ? CONFINED_GROUP : STATIC_GROUP, collider => !ignore.has(collider.handle));
    const moved = this.controller.computedMovement();
    const { position } = character.pose;
    this.reset(character, { ...character.pose, position: { x: position.x + moved.x, y: position.y, z: position.z + moved.z } });
  }

  addCharacter(position: Vec3): Character {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(HALF_SEGMENT, RADIUS)
      .setTranslation(position.x, position.y + CENTER_HEIGHT, position.z)
      .setCollisionGroups(CHARACTER_GROUP));
    return { collider, pose: { position, verticalSpeed: 0, grounded: false } };
  }

  removeCharacter(character: Character) {
    this.world.removeCollider(character.collider, false);
  }

  reset(character: Character, pose: BodyPose) {
    character.pose = pose;
    const { x, y, z } = pose.position;
    character.collider.setTranslation({ x, y: y + CENTER_HEIGHT, z });
  }

  move(character: Character, input: Movement, speeds: MovementSpeeds = DEFAULT_MOVEMENT_SPEEDS): BodyPose {
    const { position, verticalSpeed, grounded } = character.pose;
    const scale = (input.sneak ? speeds.sneak : input.sprint ? speeds.run : speeds.walk) * FIXED_DT;
    const length = Math.max(1, Math.hypot(input.x, input.z));
    const localX = input.x / length;
    const localZ = input.z / length;
    const sin = Math.sin(input.yaw);
    const cos = Math.cos(input.yaw);
    const falling = Math.max(-25, (grounded ? 0 : verticalSpeed) - GRAVITY * FIXED_DT);
    this.controller.computeColliderMovement(character.collider, {
      x: (localX * cos + localZ * sin) * scale,
      y: falling * FIXED_DT,
      z: (localZ * cos - localX * sin) * scale,
    }, undefined, character.confined ? CONFINED_GROUP : STATIC_GROUP);
    const delta = this.controller.computedMovement();
    const onGround = this.controller.computedGrounded();
    const next = { x: position.x + delta.x, y: position.y + delta.y, z: position.z + delta.z };
    const floor = this.floorUnder(next, character.confined ? CONFINED_GROUP : STATIC_GROUP);
    if (floor !== undefined && floor > next.y && floor - next.y <= MAX_FLOOR_LIFT) next.y = floor + REST_HEIGHT;
    const pose = {
      position: next,
      verticalSpeed: onGround ? 0 : falling,
      grounded: onGround,
    };
    this.reset(character, pose);
    return pose;
  }

  // The top of the floor straight below a body standing at `feet`, if one lies within reach of its centre.
  private floorUnder(feet: Vec3, groups: number): number | undefined {
    const top = feet.y + CENTER_HEIGHT;
    const hit = this.world.castRay(new RAPIER.Ray({ x: feet.x, y: top, z: feet.z }, { x: 0, y: -1, z: 0 }),
      CENTER_HEIGHT + MAX_FLOOR_LIFT, true, undefined, groups);
    return hit ? top - hit.timeOfImpact : undefined;
  }

  // True when nothing solid lies between the points. `ignoreDoor` leaves that door's own panels out.
  hasLineOfSight(from: Vec3, to: Vec3, ignoreDoor?: string): boolean {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const z = to.z - from.z;
    const length = Math.hypot(x, y, z);
    if (length < 0.001) return true;
    const ray = new RAPIER.Ray(from, { x: x / length, y: y / length, z: z / length });
    const ignore = ignoreDoor ? new Set((this.doors.get(ignoreDoor)?.colliders ?? []).map(collider => collider.handle)) : undefined;
    return !this.world.castRay(ray, length, true, undefined, STATIC_GROUP, undefined, undefined,
      ignore && (collider => !ignore.has(collider.handle)));
  }

  dispose() {
    this.world.free();
  }
}
