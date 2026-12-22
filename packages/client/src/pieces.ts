import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// What the parts of a character are made of: painted shapes, and the colours a look gives each paint.

// The colours that make one character look different from another. `paints` are its own colours for single paints.
export type HeadColors = Readonly<{ skin: string; hair: string; iris: string; paints?: Readonly<Partial<Record<Paint, string>>> }>;
export type Look = HeadColors & Readonly<{ suit: string }>;

const tint = (color: string, by: number) => new THREE.Color(color).multiplyScalar(by);
const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
// The lights are warm: whites are bluer and brighter than white so that they look white.
export const CLOTH_WHITE = new THREE.Color(1.02, 1.17, 1.6);

// Every colour on the body, from the few in a look.
const basePalette = ({ suit, skin, hair, iris }: Look) => ({
  suit: new THREE.Color(suit), rib: tint(suit, 0.76), white: CLOTH_WHITE,
  skin: new THREE.Color(skin), neck: tint(skin, 0.95), lid: tint(skin, 0.93), lip: tint(skin, 0.84),
  nose: mix(skin, '#d9805c', 0.07), ear: mix(skin, '#b5553c', 0.35), cheek: mix(skin, '#e06a4c', 0.15), mouth: new THREE.Color('#6b2a22'),
  upperLip: mix(skin, '#b8605c', 0.42), lowerLip: mix(skin, '#d4766f', 0.45), mole: mix(skin, '#3a1f16', 0.9),
  hair: new THREE.Color(hair), streak: mix(hair, '#a8683c', 0.3), brow: tint(hair, 0.8), lash: new THREE.Color('#2a1a16'),
  eye: new THREE.Color('#fffaf0'), iris: new THREE.Color(iris), pupil: new THREE.Color('#15100e'), glint: new THREE.Color(2.5, 2.5, 2.5),
  zip: new THREE.Color('#b9b9b6'), shoe: new THREE.Color('#eeece8'), sole: new THREE.Color('#ffffff'), lace: new THREE.Color('#a9aeb6'),
  frame: new THREE.Color('#0b0d12'), metal: new THREE.Color('#b4bac6'), lens: new THREE.Color('#dfeee9'),
});
export type Paint = keyof ReturnType<typeof basePalette>;
export function palette(look: Look): Record<Paint, THREE.Color> {
  const colors = basePalette(look);
  for (const [paint, color] of Object.entries(look.paints ?? {})) colors[paint as Paint] = new THREE.Color(color);
  return colors;
}

// One separate piece of the body: its shapes, each in one paint, merged into a single geometry.
export type Piece = { geometry: THREE.BufferGeometry; paints: { paint: Paint; count: number }[] };
export function piece(add: (put: (paint: Paint, ...shapes: THREE.BufferGeometry[]) => void) => void): Piece {
  const shapes: THREE.BufferGeometry[] = [];
  const paints: Piece['paints'] = [];
  add((paint, ...more) => {
    for (const geometry of more) {
      shapes.push(geometry);
      paints.push({ paint, count: geometry.attributes.position.count });
    }
  });
  return { geometry: mergeGeometries(shapes), paints };
}

// A character's own part: the head, measured from the middle of the skull, and its colours.
export type Head = Readonly<{
  colors: HeadColors;
  head: () => Piece;
  face: () => Piece;
  hair: () => Piece;
  glasses?: () => { frame: Piece; lenses: Piece };
}>;
