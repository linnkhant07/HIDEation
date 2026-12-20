// For import.meta.glob, which floors.ts and pictures.ts use to find image files.
/// <reference types="vite/client" />
import * as THREE from 'three';

// Image files by name without the extension, from what Vite's import.meta.glob found in a folder.
export function imagesByName(files: Record<string, string>): ReadonlyMap<string, string> {
  return new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.[^.]+$/, ''), url]));
}

// A texture drawn on a canvas, `width` by `height` pixels.
export function drawnTexture(width: number, height: number, draw: (pen: CanvasRenderingContext2D, width: number, height: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A repeatable random number source, so every player sees the same patterns.
export function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
