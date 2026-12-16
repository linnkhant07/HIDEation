import * as THREE from 'three';
import type { DoorLeaf } from '@hop/shared';

// Builds the look of one door panel, centered on the origin: width along x, height along y, thickness along z.
// Swap this function to give doors handles, knobs, windows or a per-room style. Door logic never reads the model.
// Return the meshes that should count as "the door" for aiming; they are tagged by the caller.
export function createDoorModel(leaf: DoorLeaf, color: string): { root: THREE.Group; panels: THREE.Mesh[] } {
  const root = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.BoxGeometry(leaf.width, leaf.height, leaf.thickness),
    new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
  root.add(panel);
  // A simple bar handle on both faces, near the free edge.
  const handle = new THREE.MeshStandardMaterial({ color: '#d7d2c4', metalness: 0.6, roughness: 0.35 });
  for (const side of [1, -1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.03), handle);
    bar.position.set(leaf.width / 2 - 0.13, -leaf.height / 2 + 1.0, side * (leaf.thickness / 2 + 0.025));
    root.add(bar);
  }
  return { root, panels: [panel] };
}
