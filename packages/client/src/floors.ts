import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapFloor } from '@hop/shared';
import { drawnTexture, imagesByName, seeded } from './images';

// ---------- Floor materials ----------
//
// `size` is how many metres one copy of the pattern covers. `draw` paints one copy, which must match up with itself on all
// sides. An image in floor-textures named after the material is used instead. tower/floors.ts chooses the material for
// each room.

export type Pen = CanvasRenderingContext2D;
export type Material = { size: number; roughness: number; draw: (pen: Pen, random: () => number) => void };
const PIXELS = 512;

// `n` by `n` tiles, each a slightly different shade, with joints between them. The joints are drawn half on each edge of
// the pattern, so they line up where two copies meet.
export const tiles = (n: number, color: string, joint: string, o: { gap?: number; vary?: number; second?: string; detail?: (pen: Pen, x: number, y: number, size: number, random: () => number) => void } = {}) =>
  (pen: Pen, random: () => number) => {
    const size = PIXELS / n;
    const gap = o.gap ?? 2;
    pen.fillStyle = joint;
    pen.fillRect(0, 0, PIXELS, PIXELS);
    for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
      const [x, y] = [col * size + gap / 2, row * size + gap / 2];
      pen.save();
      pen.beginPath();
      pen.rect(x, y, size - gap, size - gap);
      pen.clip();
      pen.fillStyle = o.second && (row + col) % 2 ? o.second : color;
      pen.fill();
      shade(pen, x, y, size, size, (random() - 0.5) * (o.vary ?? 0.08));
      o.detail?.(pen, x, y, size - gap, random);
      pen.restore();
    }
  };
// Lightens (above 0) or darkens an area a little.
export function shade(pen: Pen, x: number, y: number, w: number, h: number, amount: number) {
  pen.fillStyle = amount > 0 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${-amount})`;
  pen.fillRect(x, y, w, h);
}
export const specks = (count: number, strength: number) => (pen: Pen, x: number, y: number, size: number, random: () => number) => {
  for (let i = 0; i < count; i++) shade(pen, x + random() * size, y + random() * size, 1 + random() * 2.5, 1 + random() * 2.5, (random() - 0.5) * strength);
};
// Faint wandering lines, as in marble.
const veins = (pen: Pen, x: number, y: number, size: number, random: () => number) => {
  for (let i = 0; i < 3; i++) {
    pen.strokeStyle = `rgba(90,84,74,${0.1 + random() * 0.1})`;
    pen.lineWidth = 1 + random() * 1.5;
    pen.beginPath();
    let [px, py] = [x + random() * size, y];
    pen.moveTo(px, py);
    while (py < y + size) { px += (random() - 0.5) * size * 0.35; py += size * 0.14; pen.lineTo(px, py); }
    pen.stroke();
  }
};
// The pile of a carpet tile, brushed one way on one tile and the other way on the next.
const pile = (pen: Pen, x: number, y: number, size: number, random: () => number) => {
  const turned = (Math.round(x / (size + 2)) + Math.round(y / (size + 2))) % 2 === 1;
  for (let i = 0; i < size; i += 3) {
    const tone = (random() - 0.5) * 0.14;
    if (turned) shade(pen, x + i, y, 1.5, size, tone); else shade(pen, x, y + i, size, 1.5, tone);
  }
};
// Boards running across, with staggered ends.
const boards = (rows: number, colors: readonly string[]) => (pen: Pen, random: () => number) => {
  const tall = PIXELS / rows;
  for (let row = 0; row < rows; row++) {
    const start = (row * 0.37 % 1) * PIXELS;
    for (const half of [0, 1]) {
      const color = colors[Math.floor(random() * colors.length)];
      const grain = Array.from({ length: 5 }, () => [random() * tall, (random() - 0.5) * 0.16] as const);
      // Drawn twice, one pattern apart, so a board running off one side comes back in on the other.
      for (const wrap of [-PIXELS, 0]) {
        const x = start + half * PIXELS / 2 + wrap;
        pen.fillStyle = color;
        pen.fillRect(x, row * tall, PIXELS / 2, tall);
        for (const [y, tone] of grain) shade(pen, x, row * tall + y, PIXELS / 2, 1.5, tone);
        shade(pen, x, row * tall, 1.5, tall, -0.35);
      }
    }
    shade(pen, 0, row * tall, PIXELS, 1.5, -0.3);
  }
};
// Square blocks of four strips, turned by a quarter from one block to the next.
const basket = (colors: readonly string[]) => (pen: Pen, random: () => number) => {
  const block = PIXELS / 4;
  const strip = block / 4;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) for (let i = 0; i < 4; i++) {
    const upright = (row + col) % 2 === 1;
    const [x, y, w, h] = upright ? [col * block + i * strip, row * block, strip, block] : [col * block, row * block + i * strip, block, strip];
    pen.fillStyle = colors[Math.floor(random() * colors.length)];
    pen.fillRect(x, y, w, h);
    for (let k = 0; k < 3; k++) if (upright) shade(pen, x + random() * w, y, 1, h, -0.1); else shade(pen, x, y + random() * h, w, 1, -0.1);
    shade(pen, x, y, upright ? 1.5 : w, upright ? h : 1.5, -0.28);
  }
};

const MATERIALS: Readonly<Record<string, Material>> = {
  // Reception: large polished stone in two close tones, with a small dark square at every corner.
  'polished-stone': { size: 2.4, roughness: 0.35, draw: (pen, random) => {
    tiles(4, '#cdc5b4', '#a59c8a', { second: '#bfb5a1', vary: 0.06, detail: veins })(pen, random);
    pen.fillStyle = '#6b6254';
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      pen.save();
      pen.translate(i * PIXELS / 4, j * PIXELS / 4);
      pen.rotate(Math.PI / 4);
      pen.fillRect(-9, -9, 18, 18);
      pen.restore();
    }
  } },
  'corridor-tile': { size: 2.4, roughness: 0.6, draw: tiles(4, '#a39d92', '#88827a', { second: '#9a948a', detail: specks(70, 0.35) }) },
  'carpet-tile': { size: 2, roughness: 1, draw: tiles(4, '#64737f', '#5c6a75', { gap: 1, vary: 0.1, detail: pile }) },
  'carpet-fine': { size: 2, roughness: 1, draw: tiles(4, '#56637f', '#4f5b75', { gap: 1, second: '#5c6986', vary: 0.04, detail: pile }) },
  'parquet': { size: 1.6, roughness: 0.5, draw: basket(['#8a6240', '#936a46', '#805a3a', '#8d6644']) },
  'concrete-tile': { size: 3, roughness: 0.9, draw: tiles(2, '#8b8882', '#74716c', { gap: 3, vary: 0.07, detail: specks(260, 0.22) }) },
  'rubber-tile': { size: 2, roughness: 0.95, draw: tiles(4, '#66757a', '#59676b', { detail: (pen, x, y, size) => {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      pen.beginPath();
      pen.arc(x + (i + 0.5) * size / 6, y + (j + 0.5) * size / 6, size / 22, 0, 7);
      pen.fillStyle = 'rgba(255,255,255,0.09)';
      pen.fill();
    }
  } }) },
  'small-ceramic': { size: 1.6, roughness: 0.35, draw: tiles(8, '#d3dcda', '#a9b5b3', { gap: 3, second: '#c6d2d0', vary: 0.05 }) },
  'access-floor': { size: 2.4, roughness: 0.7, draw: tiles(4, '#646c77', '#4b525b', { gap: 3, vary: 0.05, detail: specks(120, 0.3) }) },
  'vinyl-plank': { size: 2, roughness: 0.65, draw: boards(10, ['#a88a66', '#b19470', '#9f815e', '#ab8f6c']) },
  // The stairwells' landings, in the same dark stone as the steps.
  'stair-stone': { size: 2, roughness: 0.85, draw: tiles(2, '#625c55', '#4f4a44', { gap: 3, vary: 0.06, detail: specks(120, 0.2) }) },
  'slate-tile': { size: 2.4, roughness: 0.85, draw: tiles(4, '#6d605e', '#554a49', { gap: 3, vary: 0.12, detail: specks(50, 0.25) }) },
  'garden-stone': { size: 2.4, roughness: 0.95, draw: tiles(3, '#8b9379', '#69745a', { gap: 8, vary: 0.12, detail: specks(80, 0.3) }) },
  // Rooftop: large light concrete pavers on the open deck, and timber decking under the pergola.
  'roof-paver': { size: 2.4, roughness: 0.95, draw: tiles(4, '#c4beb2', '#8f8a80', { gap: 4, vary: 0.1, detail: specks(180, 0.25) }) },
  'deck-timber': { size: 2, roughness: 0.8, draw: (pen, random) => {
    const boards = 8;
    const size = PIXELS / boards;
    pen.fillStyle = '#4a3423';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    for (let i = 0; i < boards; i++) {
      pen.fillStyle = ['#8b5e34', '#94673b', '#83582f', '#9a6d40'][i % 4];
      pen.fillRect(0, i * size + 2, PIXELS, size - 4);
      shade(pen, 0, i * size + 2, PIXELS, size - 4, (random() - 0.5) * 0.12);
      // A butt joint somewhere along each board.
      pen.fillStyle = '#4a3423';
      pen.fillRect(Math.floor(random() * PIXELS), i * size, 3, size);
    }
  } },
};
export const FLOOR_MATERIALS: ReadonlySet<string> = new Set(Object.keys(MATERIALS));

const supplied = imagesByName(import.meta.glob<string>('./floor-textures/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' }));

export const createFloors = (floors: readonly MapFloor[], anisotropy: number) => layFlat(floors, MATERIALS, 'corridor-tile', supplied, anisotropy, 'floor');

// One mesh per material and storey. The pattern is placed by position in the building rather than per room, so tiles keep
// their real size everywhere and run on without a seam from one rectangle to the next. Ceilings face down, where no
// light reaches, so they are drawn at full brightness.
export function layFlat(covers: readonly MapFloor[], materials: Readonly<Record<string, Material>>, fallback: string, images: ReadonlyMap<string, string>, anisotropy: number, as: 'floor' | 'ceiling'): THREE.Mesh[] {
  const of = (name: string) => materials[name] ?? materials[fallback];
  const lookOf = looks(name => {
    const { draw, roughness } = of(name);
    const map = patternTexture(images.get(name), PIXELS, PIXELS, pen => draw(pen, seeded(name.length * 7919 + name.charCodeAt(0))), anisotropy);
    return as === 'floor' ? new THREE.MeshStandardMaterial({ map, roughness }) : new THREE.MeshBasicMaterial({ map });
  });
  return Array.from(groupBy(covers, ({ material, center }) => `${material} ${center.y}`), group => {
    const { size } = of(group[0].material);
    return joined(group.map(({ center, width, depth }) => {
      const part = new THREE.PlaneGeometry(width, depth).rotateX(as === 'floor' ? -Math.PI / 2 : Math.PI / 2).translate(center.x, center.y, center.z);
      const at = part.getAttribute('position');
      const uv = part.getAttribute('uv');
      for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / size, -at.getZ(i) / size);
      return part;
    }), lookOf(group[0].material), group[0].material);
  });
}

// ---------- Shared with walls.ts ----------
export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Iterable<T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item); else groups.set(key, [item]);
  }
  return groups.values();
}
// Makes each named material once.
export function looks(make: (name: string) => THREE.Material) {
  const known = new Map<string, THREE.Material>();
  return (name: string) => {
    const look = known.get(name) ?? make(name);
    known.set(name, look);
    return look;
  };
}
// A repeating texture from an image file, or drawn when there is none.
export function patternTexture(url: string | undefined, width: number, height: number, draw: (pen: Pen) => void, anisotropy: number) {
  const map = url ? new THREE.TextureLoader().load(url) : drawnTexture(width, height, draw);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  return map;
}
export function joined(parts: readonly THREE.BufferGeometry[], look: THREE.Material, name: string) {
  const mesh = new THREE.Mesh(mergeGeometries([...parts]), look);
  mesh.name = name;
  for (const part of parts) part.dispose();
  return mesh;
}
