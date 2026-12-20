import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOOR_OPEN_ANGLE, DOOR_SWING_SECONDS, leafPose, sealsShut } from '@hop/shared';
import type { DoorSpec } from '@hop/shared';
import { createDoorModel } from './door-model';

export type DoorHit = Readonly<{ doorId: string }>;
const HIGHLIGHT = 0x2a3a18;

type View = { spec: DoorSpec; leaves: THREE.Group[]; panels: THREE.Mesh[]; seals: THREE.Mesh[]; shown: number; target: number };

// Door models that follow each door's synced angle. `model` decides the look; this file only moves them.
export function createDoorViews(scene: THREE.Scene, doors: readonly DoorSpec[], model = createDoorModel) {
  const views = new Map<string, View>();
  const panels: THREE.Mesh[] = [];
  const seals: THREE.Mesh[] = [];
  const sealLook = new THREE.MeshStandardMaterial({ color: '#e4ddcd', roughness: 0.8 });
  let highlighted = '';
  const place = (view: View) => {
    view.spec.leaves.forEach((leaf, index) => {
      const pose = leafPose(leaf, view.shown);
      view.leaves[index].position.set(pose.center.x, pose.center.y, pose.center.z);
      view.leaves[index].rotation.set(0, pose.yaw, 0);
    });
    // Seals exist only while the door is shut and not about to move, exactly like their colliders.
    const shut = sealsShut(view.shown) && sealsShut(view.target);
    for (const seal of view.seals) seal.visible = shut;
  };
  for (const spec of doors) {
    const view: View = { spec, leaves: [], panels: [], seals: [], shown: 0, target: 0 };
    // A door's seals show and hide together, so they are one mesh.
    if (spec.seals.length) {
      const seal = new THREE.Mesh(mergeGeometries(spec.seals.map(({ center, size }) => new THREE.BoxGeometry(size.x, size.y, size.z)
        .translate(center.x - spec.center.x, center.y - spec.center.y, center.z - spec.center.z))), sealLook);
      seal.position.set(spec.center.x, spec.center.y, spec.center.z);
      // Aiming at a seal aims at its door.
      seal.userData.door = spec.id;
      scene.add(seal);
      view.seals.push(seal);
      seals.push(seal);
    }
    for (const leaf of spec.leaves) {
      const { root, panels: parts } = model(leaf, spec.color);
      root.userData.storey = true;
      for (const panel of parts) panel.userData.door = spec.id;
      scene.add(root);
      view.leaves.push(root);
      view.panels.push(...parts);
      panels.push(...parts);
    }
    place(view);
    views.set(spec.id, view);
  }
  return {
    // Meshes that block aiming and the camera, and that identify a door when aimed at: every panel, and the seals of
    // shut doors.
    get targets() { return [...panels, ...seals.filter(seal => seal.visible)]; },
    doorOf: (object: THREE.Object3D) => object.userData.door as string | undefined,
    sync(angles: ReadonlyMap<string, number>) {
      for (const [id, angle] of angles) {
        const view = views.get(id);
        if (!view || view.target === angle) continue;
        view.target = angle;
        // A door starting to open drops its seals at once.
        place(view);
      }
    },
    // Moves each door toward its synced angle at swing speed, so 20 Hz updates still look smooth.
    update(dt: number) {
      const step = DOOR_OPEN_ANGLE / DOOR_SWING_SECONDS * dt * 1.25;
      for (const view of views.values()) {
        if (view.shown === view.target) continue;
        const gap = view.target - view.shown;
        view.shown = Math.abs(gap) <= step ? view.target : view.shown + Math.sign(gap) * step;
        place(view);
      }
    },
    highlight(id?: string) {
      if (highlighted === (id ?? '')) return;
      for (const panel of views.get(highlighted)?.panels ?? []) (panel.material as THREE.MeshStandardMaterial).emissive.setHex(0);
      highlighted = id ?? '';
      for (const panel of views.get(highlighted)?.panels ?? []) (panel.material as THREE.MeshStandardMaterial).emissive.setHex(HIGHLIGHT);
    },
  };
}
