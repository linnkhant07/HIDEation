import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider } from '@dimforge/rapier3d-compat';
import { FIXED_DT } from './contracts.js';
import { DEFAULT_MOVEMENT_SPEEDS } from './hunt.js';
import type { MovementSpeeds } from './hunt.js';
export { DEFAULT_MOVEMENT_SPEEDS };
export type { MovementSpeeds };
import type { MapDefinition, Movement, Vec3 } from './contracts.js';

const RADIUS = 0.31;
const HALF_SEGMENT = 0.55;
const CENTER_HEIGHT = RADIUS + HALF_SEGMENT;
const STATIC_GROUP = 0x00010001;
const CHARACTER_GROUP = 0x00020000;
const GRAVITY = 19;
let initialization: Promise<void> | undefined;

export const initializePhysics = () => initialization ??= RAPIER.init();


export type BodyPose = { position: Vec3; verticalSpeed: number; grounded: boolean };
export type Character = { collider: Collider; pose: BodyPose };

export class LobbyPhysics {
  private world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private controller = this.world.createCharacterController(0.018);

  constructor(map: MapDefinition) {
    this.world.timestep = FIXED_DT;
    this.controller.enableAutostep(0.25, 0.34, false);
    this.controller.enableSnapToGround(0.25);
    for (const { center, size } of map.solids) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
        .setTranslation(center.x, center.y, center.z)
        .setCollisionGroups(STATIC_GROUP));
    }
    this.world.step();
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
    }, undefined, STATIC_GROUP);
    const delta = this.controller.computedMovement();
    const onGround = this.controller.computedGrounded();
    const pose = {
      position: { x: position.x + delta.x, y: position.y + delta.y, z: position.z + delta.z },
      verticalSpeed: onGround ? 0 : falling,
      grounded: onGround,
    };
    this.reset(character, pose);
    return pose;
  }

  hasLineOfSight(from: Vec3, to: Vec3): boolean {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const z = to.z - from.z;
    const length = Math.hypot(x, y, z);
    if (length < 0.001) return true;
    const ray = new RAPIER.Ray(from, { x: x / length, y: y / length, z: z / length });
    return !this.world.castRay(ray, length, true, undefined, STATIC_GROUP);
  }

  dispose() {
    this.world.free();
  }
}
