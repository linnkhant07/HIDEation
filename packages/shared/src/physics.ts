import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider } from '@dimforge/rapier3d-compat';
import { FIXED_DT } from './contracts.js';
import { DEFAULT_MOVEMENT_SPEEDS } from './hunt.js';
import type { MovementSpeeds } from './hunt.js';
export { DEFAULT_MOVEMENT_SPEEDS };
export type { MovementSpeeds };
import type { MapDefinition, Movement, Vec3 } from './contracts.js';
import { leafPose, sealsShut } from './doors.js';
import { carParts, floorAt, inDoorway, initialElevator, insideCar, landingDoors, placeCarPart, stepElevator } from './elevators.js';
import type { ElevatorSpec, ElevatorState } from './elevators.js';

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
  // Each door's panels: solid colliders that move as the door turns. `colliders` holds the panels and then the seals,
  // which are only switched on while the door is shut.
  private doors = new Map<string, { leaves: NonNullable<MapDefinition['doors']>[number]['leaves']; colliders: Collider[]; seals: Collider[] }>();
  // Each elevator's car parts (floor, walls, ceiling, sliding doors) and each floor's landing doors.
  private elevators = new Map<string, { spec: ElevatorSpec; car: Collider[]; landings: Collider[][] }>();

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
    for (const spec of map.elevators ?? []) {
      const cuboid = ({ size }: { size: Vec3 }) => this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setCollisionGroups(STATIC_GROUP));
      const car = carParts(spec, 0).map(cuboid);
      const landings = spec.floors.map((_, floor) => landingDoors(spec, floor, 0).map(cuboid));
      this.elevators.set(spec.id, { spec, car, landings });
      this.placeElevator(spec.id, initialElevator(spec));
    }
    for (const door of map.doors ?? []) {
      const panels = door.leaves.map(leaf => this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(leaf.width / 2, leaf.height / 2, leaf.thickness / 2).setCollisionGroups(STATIC_GROUP)));
      const seals = (door.seals ?? []).map(({ center, size }) => this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(center.x, center.y, center.z)
          .setCollisionGroups(STATIC_GROUP)));
      this.doors.set(door.id, { leaves: door.leaves, colliders: [...panels, ...seals], seals });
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
    // Seals are solid only while the door is fully shut, and give way as soon as it moves either way.
    for (const seal of door.seals) seal.setEnabled(sealsShut(angle));
    // Ray casts and movement only see moved colliders after a step. The world has no free bodies, so this only refreshes queries.
    this.world.step();
  }

  // Puts an elevator's car and doors where `state` says, without refreshing queries (see stepElevators).
  private placeElevator(id: string, state: ElevatorState) {
    const elevator = this.elevators.get(id);
    if (!elevator) return;
    const { spec, car, landings } = elevator;
    carParts(spec, state.door).forEach((part, index) => car[index].setTranslation(placeCarPart(spec, state.y, part).center));
    // Landing doors open together with the car's doors, but only on the floor the car is level with.
    const level = floorAt(spec, state);
    landings.forEach((colliders, floor) => landingDoors(spec, floor, floor === level ? state.door : 0)
      .forEach((part, index) => colliders[index].setTranslation(part.center)));
  }

  // One tick for every elevator, shared by the server and by client prediction: each car moves, anyone standing in
  // it moves the same distance with it, and the colliders follow. `characters` are the bodies the car can carry or
  // that can hold its doors open. Without power, cars stop dead and nothing else changes.
  stepElevators(states: ReadonlyMap<string, ElevatorState>, dt: number, powered: boolean, characters: Iterable<Character>) {
    const bodies = Array.from(characters);
    let moved = false;
    for (const [id, { spec }] of this.elevators) {
      const state = states.get(id);
      if (!state) continue;
      const before = { y: state.y, door: state.door };
      // Only open doors can be held: someone standing at a shut landing door never stops the car.
      const blocked = state.door > 0 && bodies.some(body => inDoorway(spec, state.y, body.pose.position));
      stepElevator(spec, state, dt, powered, blocked);
      const dy = state.y - before.y;
      if (dy) {
        for (const body of bodies) {
          if (!insideCar(spec, before.y, body.pose.position)) continue;
          const { position } = body.pose;
          this.reset(body, { ...body.pose, position: { ...position, y: position.y + dy } });
        }
      }
      if (dy || state.door !== before.door) {
        this.placeElevator(id, state);
        moved = true;
      }
    }
    // Ray casts and movement only see moved colliders after a step. The world has no free bodies.
    if (moved) this.world.step();
  }

  // Puts every elevator exactly where `states` says (a server update, or a new round), refreshing queries once.
  setElevators(states: ReadonlyMap<string, ElevatorState>) {
    for (const [id, state] of states) this.placeElevator(id, state);
    this.world.step();
  }

  // The sideways move that would lift a character clear of a door's panels, or undefined when they do not touch.
  doorOverlap(id: string, character: Character): Vec3 | undefined {
    const door = this.doors.get(id);
    let x = 0;
    let z = 0;
    for (const collider of door?.colliders ?? []) {
      if (!collider.isEnabled()) continue;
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

  // Where a player could stand near `feet`: on the floor found under that spot (up to half a metre below), touching
  // nothing solid (walls, furniture, doors, elevators). Undefined if there is no floor or no room. Other players are
  // not counted; check them separately.
  standAt(feet: Vec3): Vec3 | undefined {
    const top = feet.y + CENTER_HEIGHT;
    const hit = this.world.castRay(new RAPIER.Ray({ x: feet.x, y: top, z: feet.z }, { x: 0, y: -1, z: 0 }),
      CENTER_HEIGHT + 0.5, true, undefined, STATIC_GROUP);
    if (!hit) return;
    const spot = { x: feet.x, y: top - hit.timeOfImpact + REST_HEIGHT, z: feet.z };
    const lift = 0.04;
    let blocked = false;
    this.world.intersectionsWithShape({ x: spot.x, y: spot.y + CENTER_HEIGHT + lift, z: spot.z }, { x: 0, y: 0, z: 0, w: 1 },
      new RAPIER.Capsule(HALF_SEGMENT, RADIUS), () => {
        blocked = true;
        return false;
      }, undefined, STATIC_GROUP);
    return blocked ? undefined : spot;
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
