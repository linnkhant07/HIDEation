import * as THREE from 'three';
import type { MapDefinition, Vec3 } from '@hop/shared';
import { createLockerViews } from './locker-view';
import type { LockerHit, LockerSnapshot } from './locker-view';
import { createDoorViews } from './door-view';
import type { DoorHit } from './door-view';

type Views = ReturnType<typeof createLockerViews>;
type Doors = ReturnType<typeof createDoorViews>;
// What the center of the screen is on: a locker part or a door.
export type AimHit = (LockerHit & { kind: 'locker' }) | (DoorHit & { kind: 'door' });
const AIM_RANGE = 12;

// Finds the locker part or door along a ray. Walls, shelves, doors and any other solid in `blockers` stop the ray.
export function createLockerAim(views: Views, blockers: readonly THREE.Object3D[], doors?: Doors) {
  const ray = new THREE.Raycaster();
  const center = new THREE.Vector2(0, 0);
  const cast = (): AimHit | undefined => {
    ray.far = AIM_RANGE;
    const hits = ray.intersectObjects([...blockers, ...views.targets, ...(doors?.targets ?? [])], false);
    const locker = views.resolve(hits);
    if (locker) return { kind: 'locker', ...locker };
    // Closed locker openings and hidden items do not stop the ray; the first other thing decides.
    const first = hits.find(hit => !hit.object.userData.locker);
    const doorId = first && doors?.doorOf(first.object);
    return doorId ? { kind: 'door', doorId } : undefined;
  };
  return {
    // The locker under the center of the screen.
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

// A renderer-free copy of a map's aim targets, for automated tests of targeting.
export function createAimWorld(map: MapDefinition) {
  const scene = new THREE.Scene();
  const blockers = map.solids.map(({ center, size }) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
    mesh.position.set(center.x, center.y, center.z);
    scene.add(mesh);
    return mesh;
  });
  const views = createLockerViews(scene, map.lockers ?? []);
  const doors = createDoorViews(scene, map.doors ?? []);
  const aim = createLockerAim(views, blockers, doors);
  return {
    sync(states: ReadonlyMap<string, LockerSnapshot>, doorAngles: ReadonlyMap<string, number> = new Map()) {
      views.sync(states, 0);
      views.update(1e9);
      doors.sync(doorAngles);
      doors.update(1e9);
      scene.updateMatrixWorld(true);
    },
    aim: (eye: Vec3, target: Vec3) => aim.fromPoints(eye, target),
  };
}
