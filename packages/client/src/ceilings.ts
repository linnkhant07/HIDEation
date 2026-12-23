import * as THREE from 'three';
import type { MapFloor, MapSlope } from '@hop/shared';
import { joined, layFlat, patternTexture, shade, specks, tiles } from './floors';
import type { Material, Pen } from './floors';
import { imagesByName, seeded } from './images';

// ---------- Ceiling materials ----------
//
// Made like the floors: `size` is how many metres one copy covers, and `draw` paints one copy that repeats on all sides.
// An image in ceiling-textures named after the material is used instead. tower/finishes.ts picks the material per room.

const PIXELS = 512;

// Square panels with a sunken middle.
const coffers = (n: number, rim: string, middle: string) => (pen: Pen) => {
  const size = PIXELS / n;
  pen.fillStyle = rim;
  pen.fillRect(0, 0, PIXELS, PIXELS);
  for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
    for (const [inset, color] of [[0.09, 'rgba(0,0,0,0.28)'], [0.11, 'rgba(255,255,255,0.25)'], [0.13, middle], [0.22, 'rgba(0,0,0,0.16)'], [0.235, middle]] as const) {
      pen.fillStyle = color;
      pen.fillRect((col + inset) * size, (row + inset) * size, size * (1 - 2 * inset), size * (1 - 2 * inset));
    }
  }
};
// Long strips with dark gaps.
const strips = (n: number, colors: readonly string[], gap: string, share: number) => (pen: Pen, random: () => number) => {
  const wide = PIXELS / n;
  pen.fillStyle = gap;
  pen.fillRect(0, 0, PIXELS, PIXELS);
  for (let i = 0; i < n; i++) {
    pen.fillStyle = colors[i % colors.length];
    pen.fillRect(0, i * wide, PIXELS, wide * share);
    for (let k = 0; k < 4; k++) shade(pen, 0, i * wide + random() * wide * share, PIXELS, 1.2, (random() - 0.5) * 0.2);
    shade(pen, 0, i * wide, PIXELS, 2, 0.25);
  }
};
const holes = (pen: Pen, x: number, y: number, size: number) => {
  pen.fillStyle = 'rgba(40,50,56,0.3)';
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) pen.fillRect(x + i * size / 10 - 1.5, y + j * size / 10 - 1.5, 3, 3);
};

const MATERIALS: Readonly<Record<string, Material>> = {
  'ceiling-tile': { size: 2.4, roughness: 1, draw: tiles(4, '#b4b7b2', '#8b908d', { gap: 5, vary: 0.05, detail: specks(220, 0.3) }) },
  'ceiling-acoustic': { size: 2.4, roughness: 1, draw: tiles(2, '#a9aaa2', '#7d807b', { gap: 8, second: '#99a3a1', vary: 0.04, detail: specks(400, 0.16) }) },
  'ceiling-acoustic-blue': { size: 4.8, roughness: 1, draw: tiles(4, '#a8b1b5', '#7c868b', { gap: 5, second: '#8fa5b2', vary: 0.06, detail: specks(160, 0.18) }) },
  'ceiling-coffer': { size: 4, roughness: 1, draw: coffers(2, '#b5aea0', '#c6c0b2') },
  'ceiling-slats': { size: 1.6, roughness: 1, draw: strips(10, ['#94704a', '#8a6743', '#9c7851'], '#2d2219', 0.74) },
  'ceiling-metal': { size: 1.8, roughness: 1, draw: tiles(3, '#b1babc', '#808a8d', { gap: 4, vary: 0.04, detail: holes }) },
  // Painted plaster, also used under the stairs.
  'ceiling-plaster': { size: 2, roughness: 1, draw: tiles(1, '#b3b2aa', '#b3b2aa', { gap: 0, vary: 0, detail: specks(2600, 0.09) }) },
  'ceiling-deck': { size: 2, roughness: 1, draw: strips(8, ['#555c60'], '#3a4044', 0.62) },
};
export const CEILING_MATERIALS: ReadonlySet<string> = new Set(Object.keys(MATERIALS));

const supplied = imagesByName(import.meta.glob<string>('./ceiling-textures/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' }));
export const createCeilings = (ceilings: readonly MapFloor[], anisotropy: number) => layFlat(ceilings, MATERIALS, 'ceiling-tile', supplied, anisotropy, 'ceiling');

// The smooth undersides of stairs, as one mesh. Sloped parts are a little lighter than flat ones, so the two can be told apart.
export function createSlopes(slopes: readonly MapSlope[], anisotropy: number): THREE.Mesh[] {
  const quad = ({ from, to, width, upright }: MapSlope, up: boolean) => {
    const [a, b] = [new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.x, to.y, to.z)];
    const along = b.clone().sub(a);
    const part = new THREE.BufferGeometry();
    // Upright: from the bottom edge straight up. Flat: across either side of the line from `from` to `to`.
    const across = upright ? new THREE.Vector3(0, width, 0) : new THREE.Vector3(-along.z, 0, along.x).normalize().multiplyScalar(width / 2);
    const corners = upright ? [a, a.clone().add(across), b, b.clone().add(across)]
      : [a.clone().sub(across), a.clone().add(across), b.clone().sub(across), b.clone().add(across)];
    part.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(point => point.toArray()), 3));
    // Facing up, or facing down.
    part.setIndex(up ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]);
    return { part, along };
  };
  const meshes: THREE.Mesh[] = [];
  const undersides = slopes.filter(slope => !slope.color);
  if (undersides.length) {
    const name = 'ceiling-plaster';
    const { size, draw } = MATERIALS[name];
    const map = patternTexture(supplied.get(name), PIXELS, PIXELS, pen => draw(pen, seeded(name.length)), anisotropy);
    meshes.push(joined(undersides.map(slope => {
      const { part, along } = quad(slope, false);
      const [u, v] = [slope.width / size, along.length() / size];
      part.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, 0, v, u, v], 2));
      const tone = Math.abs(along.y) > 0.01 ? 0.84 : 0.7;
      part.setAttribute('color', new THREE.Float32BufferAttribute(Array<number>(12).fill(tone), 3));
      part.computeVertexNormals();
      return part;
    }), new THREE.MeshBasicMaterial({ map, vertexColors: true }), 'stair-undersides'));
  }
  // Tilted panels, in their own colours and lit like any surface.
  const panels = slopes.filter(slope => slope.color && !slope.upright);
  if (panels.length) {
    const mesh = joined(panels.map(slope => {
      const { part } = quad(slope, true);
      const { r, g, b } = new THREE.Color(slope.color);
      part.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [r, g, b]).flat(), 3));
      part.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
      part.computeVertexNormals();
      return part;
    }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }), 'panels');
    mesh.castShadow = true;
    meshes.push(mesh);
  }
  // Upright bands on walls, such as skirting up a flight of stairs: matte, like the map's boxes, so a band and the board
  // it meets look the same.
  const bands = slopes.filter(slope => slope.color && slope.upright);
  if (bands.length) {
    meshes.push(joined(bands.map(slope => {
      const { part } = quad(slope, true);
      const { r, g, b } = new THREE.Color(slope.color);
      part.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [r, g, b]).flat(), 3));
      part.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
      part.computeVertexNormals();
      return part;
    }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'bands'));
  }
  return meshes;
}
