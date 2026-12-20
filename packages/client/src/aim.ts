import * as THREE from 'three';
import type { MapDefinition, Vec3 } from '@hop/shared';
import { createLockerViews } from './locker-view';
import type { LockerHit, LockerSnapshot } from './locker-view';
import { createDoorViews } from './door-view';
import type { DoorHit } from './door-view';
import { DEFAULT_AIM_SIZE } from './interaction';
import type { UseAction } from './interaction';

type Views = ReturnType<typeof createLockerViews>;
type Doors = ReturnType<typeof createDoorViews>;
// What the center dot is on: a locker part, a door, a desk, or another object's aim box (by its action key).
export type AimHit = (LockerHit & { kind: 'locker' }) | (DoorHit & { kind: 'door' }) | { kind: 'desk'; deskId: string } |
  { kind: 'use'; key: string };
const AIM_RANGE = 12;

// Invisible boxes for everything used by looking at it that has no mesh of its own to aim at: monitors, buttons,
// stations, posts, exits. They follow the current list of actions, so a moving button's box moves with it.
export function createUseSpots(scene: THREE.Scene) {
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const group = new THREE.Group();
  scene.add(group);
  const boxes = new Map<string, THREE.Mesh>();
  const targets: THREE.Mesh[] = [];
  return {
    targets,
    keyOf: (object: THREE.Object3D) => object.userData.use as string | undefined,
    set(actions: readonly UseAction[]) {
      const keep = new Set<string>();
      for (const action of actions) {
        keep.add(action.key);
        let box = boxes.get(action.key);
        if (!box) {
          box = new THREE.Mesh(unit, hidden);
          box.userData.use = action.key;
          group.add(box);
          boxes.set(action.key, box);
          targets.push(box);
        }
        const center = action.aim?.center ?? action.position;
        const size = action.aim?.size ?? DEFAULT_AIM_SIZE;
        box.position.set(center.x, center.y, center.z);
        box.scale.set(size.x, size.y, size.z);
        box.updateMatrixWorld();
      }
      for (const [key, box] of boxes) {
        if (keep.has(key)) continue;
        group.remove(box);
        boxes.delete(key);
        targets.splice(targets.indexOf(box), 1);
      }
    },
    dispose() { scene.remove(group); unit.dispose(); hidden.dispose(); },
  };
}
type Spots = ReturnType<typeof createUseSpots>;

// The one targeting ray for every object: the first thing along it decides. Walls, shelves, doors, elevator cars and
// any other solid in `blockers` stop it, so nothing behind them can be targeted.
export function createAim(views: Views, blockers: readonly THREE.Object3D[], doors?: Doors, spots?: Spots) {
  const ray = new THREE.Raycaster();
  const center = new THREE.Vector2(0, 0);
  const cast = (): AimHit | undefined => {
    ray.far = AIM_RANGE;
    const hits = ray.intersectObjects([...blockers, ...views.targets, ...(doors?.targets ?? []), ...(spots?.targets ?? [])], false);
    const locker = views.resolve(hits);
    if (locker) return { kind: 'locker', ...locker };
    // Closed locker openings and hidden items do not stop the ray; the first other thing decides.
    const first = hits.find(hit => !hit.object.userData.locker);
    if (!first) return;
    const doorId = doors?.doorOf(first.object);
    if (doorId) return { kind: 'door', doorId };
    const deskId = first.object.userData.desk as string | undefined;
    if (deskId) return { kind: 'desk', deskId };
    const key = spots?.keyOf(first.object);
    return key ? { kind: 'use', key } : undefined;
  };
  return {
    // What is under the center of the screen.
    fromCamera(camera: THREE.Camera) {
      ray.setFromCamera(center, camera);
      return cast();
    },
    fromPoints(eye: Vec3, target: Vec3) {
      const origin = new THREE.Vector3(eye.x, eye.y, eye.z);
      ray.set(origin, new THREE.Vector3(target.x, target.y, target.z).sub(origin).normalize());
      return cast();
    },
  };
}

// Solid ID to the desk it belongs to, for every desk part (not chairs). The game tags those meshes so the aim can
// tell which desk the center dot is on.
export function deskPartIds(map: MapDefinition) {
  return new Map((map.desks ?? []).flatMap(desk => desk.parts.map(part => [part, desk.id] as const)));
}

// A renderer-free copy of a map's aim targets, for automated tests of targeting.
export function createAimWorld(map: MapDefinition) {
  const scene = new THREE.Scene();
  const deskParts = deskPartIds(map);
  const blockers = map.solids.map(({ id, center, size }) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
    mesh.position.set(center.x, center.y, center.z);
    const desk = deskParts.get(id);
    if (desk) mesh.userData.desk = desk;
    scene.add(mesh);
    return mesh;
  });
  const views = createLockerViews(scene, map.lockers ?? []);
  const doors = createDoorViews(scene, map.doors ?? []);
  const spots = createUseSpots(scene);
  const aim = createAim(views, blockers, doors, spots);
  return {
    sync(states: ReadonlyMap<string, LockerSnapshot>, doorAngles: ReadonlyMap<string, number> = new Map()) {
      views.sync(states, 0);
      views.update(1e9);
      doors.sync(doorAngles);
      doors.update(1e9);
      scene.updateMatrixWorld(true);
    },
    // The aim boxes of every other object, as the game sets them each frame.
    useSpots: (actions: readonly UseAction[]) => spots.set(actions),
    aim: (eye: Vec3, target: Vec3) => aim.fromPoints(eye, target),
  };
}
