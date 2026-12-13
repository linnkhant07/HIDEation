import * as THREE from 'three';
import { DOOR_OPEN_ANGLE, DOOR_SWING_SECONDS, leafPose } from '@hop/shared';
import type { DoorSpec } from '@hop/shared';
import { createDoorModel } from './door-model';

export type DoorHit = Readonly<{ doorId: string }>;
const HIGHLIGHT = 0x2a3a18;

type View = { spec: DoorSpec; leaves: THREE.Group[]; panels: THREE.Mesh[]; shown: number; target: number };

// Door models that follow each door's synced angle. `model` decides the look; this file only moves them.
export function createDoorViews(scene: THREE.Scene, doors: readonly DoorSpec[], model = createDoorModel) {
  const views = new Map<string, View>();
  const targets: THREE.Mesh[] = [];
  let highlighted = '';
  const place = (view: View) => view.spec.leaves.forEach((leaf, index) => {
    const pose = leafPose(leaf, view.shown);
    view.leaves[index].position.set(pose.center.x, pose.center.y, pose.center.z);
    view.leaves[index].rotation.set(0, pose.yaw, 0);
  });
  for (const spec of doors) {
    const view: View = { spec, leaves: [], panels: [], shown: 0, target: 0 };
    for (const leaf of spec.leaves) {
      const { root, panels } = model(leaf, spec.color);
      for (const panel of panels) panel.userData.door = spec.id;
      scene.add(root);
      view.leaves.push(root);
      view.panels.push(...panels);
      targets.push(...panels);
    }
    place(view);
    views.set(spec.id, view);
  }
  return {
    // Meshes that block aiming and the camera, and that identify a door when aimed at.
    targets,
    doorOf: (object: THREE.Object3D) => object.userData.door as string | undefined,
    sync(angles: ReadonlyMap<string, number>) {
      for (const [id, angle] of angles) {
        const view = views.get(id);
        if (view) view.target = angle;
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
