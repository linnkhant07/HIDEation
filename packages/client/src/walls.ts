import * as THREE from 'three';
import type { MapWall } from '@hop/shared';
import { groupBy, joined, looks, patternTexture, shade } from './floors';
import type { Pen } from './floors';
import { imagesByName, seeded } from './images';

// ---------- Wall materials ----------
//
// One copy of a wall pattern is the whole wall, floor to ceiling (3.4 m), and `size` metres wide. Its left and right edges
// must match, because it repeats along the wall. An image in wall-textures named after the material is used instead.
// tower/finishes.ts chooses the material for each room.

type Draw = (pen: Pen, random: () => number, w: number) => void;
type Finish = { size: number; roughness: number; draw: Draw };
const HIGH = 3.4;
// Pixels per metre.
const M = 256;
const TALL = Math.round(HIGH * M);

// Fills a rectangle given in metres, with `bottom` and `top` measured up from the floor.
const fill = (pen: Pen, color: string, x: number, bottom: number, width: number, top: number) => {
  pen.fillStyle = color;
  pen.fillRect(x * M, TALL - top * M, width * M, (top - bottom) * M);
};
// Painted plaster: one color, very slightly uneven.
const paint = (pen: Pen, random: () => number, w: number, color: string, bottom = 0, top = HIGH) => {
  fill(pen, color, 0, bottom, w, top);
  for (let i = 0; i < w * (top - bottom) * 90; i++) shade(pen, random() * w * M, TALL - (bottom + random() * (top - bottom)) * M, 2, 2, (random() - 0.5) * 0.1);
};
// Runs `draw` for a copy on either side too, so whatever crosses an edge comes back in on the other.
const wrapped = (w: number, draw: (shift: number) => void) => { for (const shift of [-w, 0, w]) draw(shift); };

// Two colors of paint with a rail between them.
const band = (upper: string, lower: string, rail: string, at = 1.02): Draw => (pen, random, w) => {
  paint(pen, random, w, upper);
  paint(pen, random, w, lower, 0, at);
  fill(pen, rail, 0, at, w, at + 0.07);
  fill(pen, 'rgba(255,255,255,0.25)', 0, at + 0.06, w, at + 0.07);
  fill(pen, 'rgba(0,0,0,0.2)', 0, at - 0.012, w, at);
};
// Wallpaper: a small motif every `step` metres, each row shifted by half.
const paper = (back: string, step: number, motif: (pen: Pen, x: number, y: number, unit: number) => void): Draw => (pen, random, w) => {
  paint(pen, random, w, back);
  const rows = Math.ceil(HIGH / step * 2);
  for (let row = 0; row < rows; row++) for (let x = (row % 2) * step / 2; x < w + step; x += step) motif(pen, x * M, row * step / 2 * M, step * M);
};
const leaf = (color: string) => (pen: Pen, x: number, y: number, unit: number) => {
  pen.fillStyle = color;
  for (const turn of [-0.7, 0, 0.7]) { pen.save(); pen.translate(x, y); pen.rotate(turn); pen.beginPath(); pen.ellipse(0, -unit * 0.16, unit * 0.05, unit * 0.15, 0, 0, 7); pen.fill(); pen.restore(); }
};
const damask = (color: string) => (pen: Pen, x: number, y: number, unit: number) => {
  pen.strokeStyle = color; pen.fillStyle = color; pen.lineWidth = unit * 0.025;
  pen.beginPath(); pen.moveTo(x, y - unit * 0.3); pen.quadraticCurveTo(x + unit * 0.3, y, x, y + unit * 0.3); pen.quadraticCurveTo(x - unit * 0.3, y, x, y - unit * 0.3); pen.stroke();
  pen.beginPath(); pen.ellipse(x, y, unit * 0.06, unit * 0.13, 0, 0, 7); pen.fill();
};
const diamond = (color: string) => (pen: Pen, x: number, y: number, unit: number) => {
  pen.strokeStyle = color; pen.lineWidth = 2;
  pen.beginPath(); pen.moveTo(x, y - unit / 2); pen.lineTo(x + unit / 2, y); pen.lineTo(x, y + unit / 2); pen.lineTo(x - unit / 2, y); pen.closePath(); pen.stroke();
};
// Large polished stone panels, stacked, with faint veins and fine joints, over a brushed steel plinth.
const stone = (tones: readonly string[], vein: string, plinth: string): Draw => (pen, random, w) => {
  const rows = [0.14, 1.25, 2.33, HIGH];
  const across = 0.7;
  for (let i = 0; i * across < w - 1e-6; i++) for (let r = 0; r < rows.length - 1; r++) {
    const [x, bottom, top] = [i * across, rows[r], rows[r + 1]];
    fill(pen, tones[Math.floor(random() * tones.length)], x, bottom, across, top);
    // A few long soft veins across each panel.
    pen.strokeStyle = vein;
    for (let v = 0; v < 3; v++) {
      pen.lineWidth = 1 + random() * 2;
      pen.beginPath();
      const y = TALL - (bottom + random() * (top - bottom)) * M;
      pen.moveTo(x * M, y);
      pen.bezierCurveTo((x + across * 0.3) * M, y - (random() - 0.5) * 120, (x + across * 0.7) * M, y - (random() - 0.5) * 120, (x + across) * M, y - (random() - 0.5) * 60);
      pen.stroke();
    }
    fill(pen, 'rgba(0,0,0,0.55)', x, bottom, 0.006, top);
    fill(pen, 'rgba(0,0,0,0.55)', x, top - 0.006, across, top);
    fill(pen, 'rgba(255,255,255,0.07)', x + 0.006, bottom, 0.004, top - 0.006);
  }
  // The plinth: brushed steel, with a dark line along its top.
  fill(pen, plinth, 0, 0, w, rows[0]);
  for (let i = 0; i < w * 60; i++) { const y = random() * rows[0]; fill(pen, `rgba(255,255,255,${0.04 + random() * 0.08})`, 0, y, w, y + 1 / M); }
  fill(pen, 'rgba(0,0,0,0.5)', 0, rows[0] - 0.008, w, rows[0]);
};
const lines = (back: string, colors: readonly string[]): Draw => (pen, random, w) => {
  paint(pen, random, w, back);
  const n = w * 5;
  for (let i = 0; i < n; i++) fill(pen, colors[i % colors.length], i * w / n + 0.03, 0, i % 2 ? 0.02 : 0.08, HIGH);
};
// Bricks or blocks, `long` by `tall` metres, in courses that overlap by half. Both must fit the pattern a whole number of times.
const masonry = (colors: readonly string[], mortar: string, long: number, tall: number, joint: number): Draw => (pen, random, w) => {
  fill(pen, mortar, 0, 0, w, HIGH);
  const n = Math.round(w / long);
  for (let row = 0; row * tall < HIGH; row++) for (let i = 0; i < n; i++) {
    const color = colors[Math.floor(random() * colors.length)];
    const tone = (random() - 0.5) * 0.12;
    const x = (i + (row % 2) / 2) * long;
    wrapped(w, shift => {
      fill(pen, color, x + shift + joint / 2, row * tall + joint / 2, long - joint, (row + 1) * tall - joint / 2);
      shade(pen, (x + shift + joint / 2) * M, TALL - ((row + 1) * tall - joint / 2) * M, (long - joint) * M, (tall - joint) * M, tone);
      fill(pen, 'rgba(0,0,0,0.12)', x + shift + joint / 2, row * tall + joint / 2, long - joint, row * tall + joint / 2 + 0.008);
    });
  }
};
// Upright wooden slats over a dark backing up to `top`, and paint above.
const slats = (woods: readonly string[], above: string, top = 2.5): Draw => (pen, random, w) => {
  paint(pen, random, w, above);
  fill(pen, '#2a2019', 0, 0, w, top);
  const n = Math.round(w / 0.1);
  for (let i = 0; i < n; i++) {
    const x = i * w / n;
    fill(pen, woods[Math.floor(random() * woods.length)], x, 0, 0.068, top);
    for (let k = 0; k < 3; k++) fill(pen, 'rgba(0,0,0,0.1)', x + random() * 0.06, 0, 0.005, top);
    fill(pen, 'rgba(255,255,255,0.16)', x, 0, 0.006, top);
  }
  fill(pen, woods[0], 0, top, w, top + 0.06);
};
// Glossy tiles up to `top` with a colored border row, and paint above.
const tiled = (tile: string, second: string, border: string, above: string, long: number, tall: number, top = 2.2): Draw => (pen, random, w) => {
  paint(pen, random, w, above);
  fill(pen, '#9fa9a8', 0, 0, w, top);
  const n = Math.round(w / long);
  for (let row = 0; row * tall < top - 1e-6; row++) for (let i = 0; i < n; i++) {
    const edge = Math.abs(row * tall - 1.2) < tall / 2;
    const x = (i + (row % 2) / 2) * long;
    const color = edge ? border : random() < 0.12 ? second : tile;
    wrapped(w, shift => {
      fill(pen, color, x + shift + 0.004, row * tall + 0.004, long - 0.008, (row + 1) * tall - 0.004);
      fill(pen, 'rgba(255,255,255,0.3)', x + shift + 0.01, (row + 1) * tall - 0.018, long - 0.02, (row + 1) * tall - 0.01);
    });
  }
  fill(pen, border, 0, top, w, top + 0.035);
};
// A raised or sunken rectangle: light on two edges, shadow on the others.
const relief = (pen: Pen, x: number, bottom: number, width: number, top: number, raised: boolean, edge = 0.018) => {
  const [light, dark] = raised ? ['rgba(255,255,255,0.3)', 'rgba(0,0,0,0.3)'] : ['rgba(0,0,0,0.3)', 'rgba(255,255,255,0.25)'];
  fill(pen, light, x, top - edge, width, top);
  fill(pen, light, x, bottom, edge, top);
  fill(pen, dark, x, bottom, width, bottom + edge);
  fill(pen, dark, x + width - edge, bottom, edge, top);
};
// Framed panels all the way up, as in a director's office.
const panelled = (color: string): Draw => (pen, random, w) => {
  paint(pen, random, w, color);
  const n = Math.round(w / 1);
  for (let i = 0; i < n; i++) {
    const x = i * w / n + 0.1;
    for (const [bottom, top] of [[0.22, 0.95], [1.15, 3.1]] as const) { relief(pen, x, bottom, w / n - 0.2, top, true); relief(pen, x + 0.04, bottom + 0.04, w / n - 0.28, top - 0.04, false, 0.01); }
  }
  fill(pen, 'rgba(0,0,0,0.18)', 0, 1.0, w, 1.012);
  fill(pen, 'rgba(255,255,255,0.22)', 0, 1.06, w, 1.075);
};
// Dark wooden panels below, patterned paper above.
const wainscot = (wood: string, above: Draw): Draw => (pen, random, w) => {
  above(pen, random, w);
  fill(pen, wood, 0, 0, w, 1.05);
  for (let i = 0; i < 90; i++) fill(pen, 'rgba(0,0,0,0.07)', random() * w, 0, 0.004, 1.05);
  const n = Math.round(w / 0.5);
  for (let i = 0; i < n; i++) relief(pen, i * w / n + 0.06, 0.2, w / n - 0.12, 0.88, true);
  fill(pen, 'rgba(255,255,255,0.2)', 0, 1.03, w, 1.05);
  fill(pen, 'rgba(0,0,0,0.35)', 0, 0.97, w, 0.98);
};
// Metal sheets with rivets, and a band of color.
const sheets = (metal: string, stripe: string): Draw => (pen, random, w) => {
  paint(pen, random, w, metal);
  for (let x = 0; x < w; x++) for (const [bottom, top] of [[0.14, 1.2], [1.2, 2.3], [2.3, 3.38]] as const) {
    shade(pen, x * M, TALL - top * M, M, (top - bottom) * M, (random() - 0.5) * 0.08);
    relief(pen, x + 0.01, bottom + 0.01, 0.98, top - 0.01, true, 0.01);
    pen.fillStyle = 'rgba(30,36,42,0.5)';
    for (const dx of [0.06, 0.94]) for (const y of [bottom + 0.07, top - 0.07]) { pen.beginPath(); pen.arc((x + dx) * M, TALL - y * M, 3, 0, 7); pen.fill(); }
  }
  fill(pen, stripe, 0, 1.24, w, 1.34);
};
// Soft panels in changing tones from knee height up.
const felt = (wall: string, tones: readonly string[]): Draw => (pen, random, w) => {
  paint(pen, random, w, wall);
  const n = Math.round(w / 0.5);
  for (let i = 0; i < n; i++) for (const [row, [bottom, top]] of ([[0.75, 1.75], [1.75, 2.75]] as const).entries()) {
    fill(pen, tones[(i + row * 2) % tones.length], i * w / n + 0.008, bottom + 0.008, w / n - 0.016, top - 0.008);
    relief(pen, i * w / n + 0.008, bottom + 0.008, w / n - 0.016, top - 0.008, true, 0.012);
    for (let k = 0; k < 120; k++) shade(pen, (i + random()) * w / n * M, TALL - (bottom + random() * (top - bottom)) * M, 3, 1, (random() - 0.5) * 0.16);
  }
};
// Big slanted blocks of color rising along the wall.
const blocks = (wall: string, colors: readonly [string, string, string]): Draw => (pen, random, w) => {
  paint(pen, random, w, wall);
  const shape = (color: string, points: readonly (readonly [number, number])[]) => wrapped(w, shift => {
    pen.fillStyle = color; pen.beginPath();
    for (const [x, y] of points) pen.lineTo((x * w + shift) * M, TALL - y * M);
    pen.fill();
  });
  shape(colors[0], [[0, 0], [0.55, 0], [0.4, 1.5], [0, 2.3]]);
  shape(colors[0], [[0.75, 0], [1, 0], [1, 2.3]]);
  shape(colors[1], [[0.35, 0], [0.8, 0], [0.62, 1.1], [0.43, 1.2]]);
  shape(colors[2], [[0.62, 1.1], [0.72, 0.5], [0.86, 1.25]]);
};
// Long flowing curves of color.
const curves = (wall: string, colors: readonly string[]): Draw => (pen, random, w) => {
  paint(pen, random, w, wall);
  colors.forEach((color, i) => {
    pen.fillStyle = color;
    pen.beginPath();
    pen.moveTo(0, TALL);
    for (let k = 0; k <= 120; k++) pen.lineTo(k / 120 * w * M, TALL - (2.35 - i * 0.48 + 0.3 * Math.sin(k / 120 * 2 * Math.PI * (1 + i % 2) + i * 1.9)) * M);
    pen.lineTo(w * M, TALL);
    pen.fill();
  });
};
const hazard: Draw = (pen, random, w) => {
  band('#a9b0b5', '#5c666e', '#d9ab2c', 1.02)(pen, random, w);
  pen.save();
  pen.beginPath(); pen.rect(0, TALL - 1.16 * M, w * M, 0.14 * M); pen.clip();
  fill(pen, '#d9ab2c', 0, 1.02, w, 1.16);
  pen.fillStyle = '#23282c';
  for (let x = -0.25; x < w + 0.25; x += 0.25) { pen.beginPath(); for (const [dx, y] of [[0, 1.02], [0.125, 1.02], [0.265, 1.16], [0.14, 1.16]] as const) pen.lineTo((x + dx) * M, TALL - y * M); pen.fill(); }
  pen.restore();
};
const plants: Draw = (pen, random, w) => {
  fill(pen, '#2f4a30', 0, 0, w, HIGH);
  for (let i = 0; i < 1500; i++) {
    const [x, y, r, turn] = [random() * w, random() * HIGH, 0.03 + random() * 0.05, random() * 3.1];
    const color = ['#4f864b', '#3f6f41', '#6b9a55', '#5c9654', '#86ad5e'][Math.floor(random() * 5)];
    wrapped(w, shift => { pen.fillStyle = color; pen.beginPath(); pen.ellipse((x + shift) * M, y * M, r * M, r * M * 0.45, turn, 0, 7); pen.fill(); });
  }
};

const MATERIALS: Readonly<Record<string, Finish>> = {
  // Corridors
  'band-sand': { size: 2, roughness: 0.9, draw: band('#cdc3ad', '#a98f70', '#6b4a32') },
  'band-blue': { size: 2, roughness: 0.9, draw: band('#d0d5d6', '#6f8fa6', '#3f5163') },
  'band-hazard': { size: 2, roughness: 0.8, draw: hazard },
  'wainscot': { size: 2, roughness: 0.7, draw: wainscot('#6b4a32', paper('#c9bd9f', 0.5, damask('#b5a682'))) },
  'mural': { size: 8, roughness: 0.9, draw: curves('#e4dccb', ['#e0b25c', '#d98058', '#5f9a93', '#2f5d62']) },
  'lift-stone': { size: 1.4, roughness: 0.35, draw: stone(['#3b3f45', '#41454b', '#373b40', '#3e4248'], 'rgba(220, 225, 230, 0.07)', '#9aa1a8') },
  'stairwell': { size: 2, roughness: 0.95, draw: band('#b4b8b8', '#8f979b', '#5d666e', 1.2) },
  // Offices
  'paper-sage': { size: 2, roughness: 0.95, draw: paper('#b9c1aa', 0.25, (pen, x, y, unit) => { pen.fillStyle = '#a3ad92'; pen.beginPath(); pen.arc(x, y, unit * 0.09, 0, 7); pen.fill(); }) },
  'paper-leaf': { size: 2, roughness: 0.95, draw: paper('#d3ccb4', 0.5, leaf('#93a583')) },
  'paper-lines': { size: 2, roughness: 0.95, draw: lines('#c7cdd0', ['#b3bec5', '#8fa3b0']) },
  'paper-grid': { size: 2, roughness: 0.95, draw: paper('#c6cbd0', 0.5, diamond('#a9b4be')) },
  'paper-damask': { size: 2, roughness: 0.95, draw: paper('#c8b49a', 0.5, damask('#b59d7e')) },
  'panelling': { size: 2, roughness: 0.7, draw: panelled('#7d5a3e') },
  'panelling-green': { size: 2, roughness: 0.75, draw: panelled('#5f7566') },
  // Meeting rooms and open halls
  'felt-panels': { size: 2, roughness: 1, draw: felt('#cdc6b6', ['#7f8f86', '#9aa69a', '#6f7f7c', '#b3b5a2']) },
  'felt-panels-blue': { size: 2, roughness: 1, draw: felt('#c9cfd2', ['#5f7f99', '#8ba3b3', '#4f6a82', '#a9b7bf']) },
  'felt-panels-warm': { size: 2, roughness: 1, draw: felt('#d3c8b5', ['#b97a55', '#d1a06d', '#a3634a', '#d9bd93']) },
  'wood-slats': { size: 2, roughness: 0.7, draw: slats(['#8a6240', '#936a46', '#7f5939'], '#cdc3ad') },
  'wood-slats-light': { size: 2, roughness: 0.7, draw: slats(['#b99468', '#c29e73', '#ae8a5f'], '#dcd5c5') },
  'colour-blocks': { size: 6, roughness: 0.9, draw: blocks('#d2d6d5', ['#5d86a3', '#e0a94f', '#34506a']) },
  'colour-blocks-warm': { size: 6, roughness: 0.9, draw: blocks('#d8d1c4', ['#c26f4d', '#e3b565', '#7b3f39']) },
  'colour-blocks-green': { size: 6, roughness: 0.9, draw: blocks('#d3d7cd', ['#6f9a76', '#d9c168', '#3f6152']) },
  // Stores, technical rooms and locker rooms
  'block-grey': { size: 2, roughness: 1, draw: masonry(['#a5a49e', '#9c9b95', '#adaca6'], '#85847f', 0.4, 0.2, 0.012) },
  'brick-grey': { size: 2, roughness: 1, draw: masonry(['#8f8d8b', '#7f7d7c', '#9b9895'], '#6a6866', 0.25, 0.085, 0.012) },
  'metal-panels': { size: 2, roughness: 0.5, draw: sheets('#99a4ab', '#4f7f9c') },
  'two-tone-teal': { size: 2, roughness: 0.6, draw: band('#cfd6d2', '#4f8583', '#e0c060', 1.5) },
  'two-tone-orange': { size: 2, roughness: 0.6, draw: band('#d8d4c9', '#c2784a', '#3d4850', 1.5) },
  // Washrooms
  'metro-tile': { size: 2, roughness: 0.3, draw: tiled('#dfe6e4', '#cfdad8', '#3f7f86', '#c2cfcc', 0.2, 0.1) },
  'metro-tile-blue': { size: 2, roughness: 0.3, draw: tiled('#d5e0e8', '#b9cddb', '#2f5f86', '#b9c8d1', 0.2, 0.1) },
  'metro-tile-green': { size: 2, roughness: 0.3, draw: tiled('#dde6d6', '#c5d6bb', '#4f7a55', '#cbd2bf', 0.2, 0.1) },
  'marble-tile': { size: 2, roughness: 0.25, draw: tiled('#dcd8cf', '#cbc5b9', '#8a7350', '#c6bda9', 0.5, 0.3, 2.4) },
  // Lounges, the garden and the jail
  'brick-white': { size: 2, roughness: 0.95, draw: masonry(['#d5d0c6', '#dcd8cf', '#cdc7bb'], '#b5afa3', 0.25, 0.085, 0.012) },
  'brick-red': { size: 2, roughness: 1, draw: masonry(['#a3604a', '#95543f', '#ad6b52', '#8b4e3c'], '#b9ab98', 0.25, 0.085, 0.012) },
  'living-wall': { size: 2, roughness: 1, draw: plants },
  'jail-brick': { size: 2, roughness: 0.95, draw: masonry(['#8e3b36', '#833530', '#99433d'], '#5c211d', 0.4, 0.2, 0.014) },
};
export const WALL_MATERIALS: ReadonlySet<string> = new Set(Object.keys(MATERIALS));

const supplied = imagesByName(import.meta.glob<string>('./wall-textures/*.{jpg,jpeg,png,webp,avif}', { eager: true, query: '?url', import: 'default' }));

// One mesh per material and storey. The pattern is placed by position in the building, so it runs on over doors and past
// windows, and by height above the floor, so rails and borders stay level.
export function createWalls(walls: readonly MapWall[], anisotropy: number): THREE.Mesh[] {
  const of = (name: string) => MATERIALS[name] ?? MATERIALS['band-sand'];
  const lookOf = looks(name => {
    const { draw, size, roughness } = of(name);
    // Long patterns are drawn at a smaller scale, so no texture is wider than 1024 pixels.
    const scale = Math.min(1, 4 / size);
    const map = patternTexture(supplied.get(name), Math.round(size * M * scale), Math.round(TALL * scale), pen => {
      pen.scale(scale, scale);
      draw(pen, seeded(name.length * 7919 + name.charCodeAt(name.length - 1)), size);
    }, anisotropy);
    return new THREE.MeshStandardMaterial({ map, roughness });
  });
  return Array.from(groupBy(walls, ({ material, center, height, up }) => `${material} ${Math.round(center.y - height / 2 - up)}`), group => {
    const { size } = of(group[0].material);
    return joined(group.map(({ center, facing, width, height, up }) => {
      const part = new THREE.PlaneGeometry(width, height).rotateY(Math.atan2(facing.x, facing.z)).translate(center.x, center.y, center.z);
      const at = part.getAttribute('position');
      const uv = part.getAttribute('uv');
      const floor = center.y - height / 2 - up;
      // Left to right as seen from in front, so images are not mirrored.
      for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) * facing.z - at.getZ(i) * facing.x) / size, (at.getY(i) - floor) / HIGH);
      return part;
    }), lookOf(group[0].material), group[0].material);
  });
}
