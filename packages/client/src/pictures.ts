import * as THREE from 'three';
import type { MapPicture } from '@hop/shared';
import { drawnTexture, imagesByName } from './images';
import { artFor } from './picture-art';

// ---------- Posters and paintings on the walls ----------
//
// Where they hang is in the map (tower/pictures.ts). An image in the pictures folder named after a picture's ID replaces
// its placeholder. Only drawn: they never collide, and the center dot passes through them.

const supplied = imagesByName(import.meta.glob<string>('./pictures/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' }));
const BORDER = 0.05;
const DEPTH = 0.04;

// The largest size of a given shape (width over height) that fits a space, so an image is never stretched.
export const fitInside = (shape: number, width: number, height: number) =>
  shape > width / height ? { width, height: width / shape } : { width: height * shape, height };

export function createPictures(pictures: readonly MapPicture[], anisotropy: number, images = supplied): THREE.Mesh[] {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const edge = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.6 });
  // One texture for every picture that shows the same thing.
  const shown = new Map<string, THREE.Texture>();
  const placeholder = (art: string) => {
    const known = shown.get(art);
    if (known) return known;
    const { shape, draw } = artFor(art);
    const texture = drawnTexture(Math.round(shape > 1 ? 512 : 512 * shape), Math.round(shape > 1 ? 512 / shape : 512), draw);
    texture.anisotropy = anisotropy;
    shown.set(art, texture);
    return texture;
  };
  return pictures.map(({ id, art, position, facing, width, height }) => {
    const frame = new THREE.Mesh(unit, edge);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    face.position.z = 0.5 + 0.002 / DEPTH;
    frame.add(face);
    frame.name = id;
    frame.userData.reach = 35;
    face.userData.reach = 35;
    frame.position.set(position.x + facing.x * DEPTH / 2, position.y, position.z + facing.z * DEPTH / 2);
    frame.rotation.y = Math.atan2(facing.x, facing.z);
    const show = (texture: THREE.Texture, shape: number) => {
      const size = fitInside(shape, width - 2 * BORDER, height - 2 * BORDER);
      frame.scale.set(size.width + 2 * BORDER, size.height + 2 * BORDER, DEPTH);
      face.scale.set(size.width / frame.scale.x, size.height / frame.scale.y, 1);
      face.material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
      for (const part of [frame, face]) { part.updateMatrix(); part.matrixAutoUpdate = false; }
      frame.updateMatrixWorld(true);
    };
    show(placeholder(art), artFor(art).shape);
    const url = images.get(id);
    // The placeholder stays up while the image loads, and if it cannot be read.
    if (url) new THREE.TextureLoader().load(url, texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      const { width: w, height: h } = texture.image as { width: number; height: number };
      (face.material as THREE.Material).dispose();
      show(texture, w / h);
    }, undefined, () => console.warn(`Could not load the picture for ${id}.`));
    return frame;
  });
}
