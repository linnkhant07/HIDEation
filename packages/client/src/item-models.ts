import * as THREE from 'three';
import type { ItemType } from '@hop/shared';

// Builds the placeholder mesh for an item, centered on the origin and matching ItemModel.size.
// To use a final model, load it here (for example from a path on the item type) and return it scaled to the same size.
export function createItemModel(item: ItemType): THREE.Group {
  const { shape, size, color, accent } = item.model;
  const group = new THREE.Group();
  const main = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const trim = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  if (shape === 'canister') {
    add(new THREE.CylinderGeometry(size.x / 2, size.x / 2, size.y, 16), main);
    add(new THREE.CylinderGeometry(size.x / 2 + 0.002, size.x / 2 + 0.002, size.y * 0.3, 16), trim);
  } else {
    add(new THREE.BoxGeometry(size.x, size.y, size.z), main);
    if (shape === 'envelope') {
      // The flap's seal.
      add(new THREE.BoxGeometry(size.x * 0.18, size.y + 0.002, size.z * 0.18), trim, 0, 0, -size.z * 0.12);
    } else if (shape === 'box') {
      // Packing tape across the top.
      add(new THREE.BoxGeometry(size.x + 0.002, 0.004, size.z * 0.22), trim, 0, size.y / 2, 0);
    } else {
      // String tied around the parcel both ways.
      add(new THREE.BoxGeometry(size.x + 0.004, size.y + 0.004, 0.012), trim);
      add(new THREE.BoxGeometry(0.012, size.y + 0.004, size.z + 0.004), trim);
    }
  }
  return group;
}
