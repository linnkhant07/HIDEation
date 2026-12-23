import * as THREE from 'three';
import { along, at, ball, loft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { DEFAULT_HEADS, DEFAULT_LOOK, LOOK_CHOICES, SAME_AS_HAIR } from '@hop/shared';
import type { Accessory, OwnHead, PlayerLook } from '@hop/shared';
import { AKMK, KK, KMSM, LKTY, SKTN, TZ, ZJA } from './friends';
import { HOODS, accessory, hairUnder, hatTop, isShiny, paintsOf } from './accessories';
import { forearm, innerTorso, outerTorso, torsoRings, upperArm, wristSize } from './tops';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BARE_LEGS, sockPiece, hipsPiece, shinPiece, skirtPiece, stripes, thighPiece } from './bottoms';
import { shaftPiece, shoePiece } from './shoes';
import { facePiece, glassesPiece, hairPiece, headPiece } from './heads';
import { CLOTH_WHITE, palette, piece } from './pieces';
import type { Glasses, Head, Mood, Palette, Piece } from './pieces';

// The body every character shares, a cartoon figure in a tracksuit on a humanoid skeleton, and putting a whole character
// together from a look. This file is only how a character is built and looks; avatar.ts poses it, and nothing in play
// depends on it. The heads are in heads.ts and friends.ts. See docs/CHARACTER.md for adding characters.
//
// The origin is on the floor between the feet and the figure faces -z, so its right is +x. Metres.

// Joint heights and half widths. Every character shares them, so nobody is easier to see or tag.
export const SKELETON = {
  hip: 0.79, hipX: 0.083, legTop: 0.77, knee: 0.43, ankle: 0.1,
  shoulder: 1.118, shoulderX: 0.2, elbow: 0.915, wrist: 0.705, neck: 1.19, head: 1.46,
} as const;
const S = SKELETON;

const neck = () => piece(put => put('neck', loft([
  { y: -0.06, x: 0.07, f: 0.062, b: 0.066 }, { y: 0, x: 0.062, f: 0.057, b: 0.06 },
  { y: 0.06, x: 0.058, f: 0.054, b: 0.06, cz: 0.003 }, { y: 0.13, x: 0.06, f: 0.055, b: 0.07, cz: 0.006 },
], 16, 2)));

// The jacket and the T-shirt under it, measured from the hips.
const up = (y: number) => y - S.hip;
// The name tag lies on the curve of the upper back. `u` runs to the right as someone behind reads it.
const TAG = { half: 0.124, low: 1.012, high: 1.13 };
export const TAG_ASPECT = 2 * TAG.half / (TAG.high - TAG.low);
function tagShapes(rings: readonly Ring[]) {
  const { back } = surfaceOf(loft(rings, 32, 3));
  const place = (u: number, v: number, lift = 0.008) => {
    const [x, y] = [(u * 2 - 1) * TAG.half, up(TAG.low + (TAG.high - TAG.low) * v)];
    return at(x, y, back(x, y) + lift);
  };
  const [across, rows] = [16, 4];
  const cloth = sheet(place, across, rows);
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(
    Array.from({ length: (across + 1) * (rows + 1) }, (_, k) => [k % (across + 1) / across, Math.floor(k / (across + 1)) / rows]).flat(), 2));
  const edge = piece(put => {
    for (const [a, b] of [[[0, 0], [1, 0]], [[0, 1], [1, 1]], [[0, 0], [0, 1]], [[1, 0], [1, 1]]]) {
      put('white', tube(Array.from({ length: 9 }, (_, k) => place(along([a[0], b[0]], k / 8), along([a[1], b[1]], k / 8), 0.006)), [0.004, 0.004], { steps: 12 }));
    }
  });
  return { cloth, edge };
}

// Limbs hang from their joint; each end is rounded and overlaps the next, so a bend stays closed. `s` is -1 or 1 for the side.
const hand = (s: number) => {
  const made = piece(put => {
    put('skin', ball(0, 0, 0, 0.026, 0.034, 0.029), loft([
      { y: -0.082, x: 0.012, f: 0.028, p: 2.3 }, { y: -0.074, x: 0.0195, f: 0.038, p: 2.5 }, { y: -0.045, x: 0.0215, f: 0.0415, p: 2.5 },
      { y: -0.015, x: 0.021, f: 0.034, p: 2.3 }, { y: 0.01, x: 0.02, f: 0.024 },
    ], 14, 2));
    [0.043, 0.05, 0.047, 0.037].forEach((length, i) => {
      const [z, curl] = [-0.0285 + i * 0.019, -s * (0.007 + i * 0.002)];
      put('skin', tube([at(0, -0.066, z), at(curl * 0.4, -0.07 - length / 2, z * 1.02), at(curl * 1.8, -0.07 - length, z * 0.98)], [0.0108, 0.0106, 0.009], { steps: 4 }));
    });
    put('skin', tube([at(-s * 0.004, -0.022, -0.026), at(-s * 0.01, -0.045, -0.047), at(-s * 0.013, -0.072, -0.053)], [0.0135, 0.0125, 0.0095], { steps: 4 }));
  });
  made.geometry.scale(1.17, 1.17, 1.17);
  return made;
};

// ---------- Putting a character together ----------

// The ready-made characters with heads of their own making. The two default ones are put together from what players choose from.
const FRIENDS: Readonly<Partial<Record<PlayerLook['character'], Head>>> = { AKMK, KK, KMSM, LKTY, SKTN, TZ, ZJA };
const choicesOf = (look: PlayerLook): OwnHead => (look.character === 'FEMALE' || look.character === 'MALE' ? DEFAULT_HEADS[look.character] : look);

// The shapes are the same for everyone, so they are made once and shared; only the colours differ.
const SIDES = [-1, 1] as const;
const pair = (make: (s: number) => Piece) => SIDES.map(make) as [Piece, Piece];
const makeKit = () => ({
  neck: neck(),
  hand: pair(hand),
});
let kit: ReturnType<typeof makeKit> | undefined;
// The parts of a head are made the first time somebody wears them.
const made = new Map<string, unknown>();
function once<T>(key: string, make: () => T) {
  if (!made.has(key)) made.set(key, make());
  return made.get(key) as T;
}
type HeadParts = { head: Piece; face: Piece; hair?: Piece; glasses?: Glasses };
function headOf(look: PlayerLook, mood: Mood): HeadParts {
  const { character, hat } = look;
  const friend = FRIENDS[character];
  const glasses = once(`glasses ${look.glasses}`, () => glassesPiece(look.glasses));
  // Pressed down under the hat, if one is worn.
  const pressed = (style: string, make: () => Piece | undefined) => {
    const hair = once(`hair ${style}`, make);
    return hair && once(`hair ${style} under ${hat}`, () => hairUnder(hair, hat));
  };
  if (friend) return {
    head: once(`${character} head`, friend.head), face: once(`${character} face ${mood}`, () => friend.face(mood)),
    hair: pressed(character, friend.hair), glasses,
  };
  const { face, cheeks, eyes, lashes, brows, nose, mouth, hair, ...own } = choicesOf(look);
  // Inside a hood or a ski mask every ear is pressed flat.
  const ears = HOODS[hat] || look.mask === 'Thief' ? 'Normal' : own.ears;
  // A mask over the mouth covers it.
  const moustache = ['Thief', 'Face mask', 'Bandana'].includes(look.mask) ? 'None' : own.moustache;
  return {
    head: once(`head ${face} ${ears}`, () => headPiece(face, ears)),
    face: once(`face ${[face, cheeks, eyes, lashes, brows, nose, mouth, moustache, mood].join()}`, () => facePiece({ face, cheeks, eyes, lashes, brows, nose, mouth, moustache }, mood)),
    hair: pressed(hair, () => hairPiece(hair)), glasses,
  };
}
function colorsOf(look: PlayerLook) {
  const { skin, hairColor, eyeColor, browColor, lashColor, moustacheColor } = choicesOf(look);
  const own = FRIENDS[look.character]?.colors ?? {
    skin, hair: hairColor, iris: eyeColor,
    paints: { lash: lashColor, ...(moustacheColor !== SAME_AS_HAIR && { moustache: moustacheColor }), ...(browColor !== SAME_AS_HAIR && { brow: browColor }) },
  };
  return palette({
    ...look, ...own, paints: { ...own.paints, frame: look.frameColor }, inner: look.innerColor, jacket: look.outerColor, trousers: look.bottomsColor,
    socks: look.socksColor, sockStripes: look.sockStripesColor,
  });
}

// Colours a piece. It gives back the same geometry for the same colours.
export type Paints = (made: Piece, colors: Palette) => THREE.BufferGeometry;
const colorKey = ({ paints }: Piece, colors: Palette) => paints.map(({ paint }) => colors[paint].toArray().join()).join(' ');
function fill({ paints }: Piece, colors: Palette, values: Float32Array) {
  let at = 0;
  for (const { paint, count } of paints) {
    const { r, g, b } = colors[paint];
    for (const end = at + count * 3; at < end; at += 3) {
      values[at] = r;
      values[at + 1] = g;
      values[at + 2] = b;
    }
  }
}
function painted(made: Piece, colors: Palette) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(made.geometry.index);
  for (const name of ['position', 'normal']) geometry.setAttribute(name, made.geometry.attributes[name]);
  Object.assign(geometry.morphAttributes, made.geometry.morphAttributes);
  geometry.morphTargetsRelative = made.geometry.morphTargetsRelative;
  const values = new Float32Array(made.geometry.attributes.position.count * 3);
  fill(made, colors, values);
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry;
}
// For play: every colouring is kept, and shared by everyone who wears it.
const kept = new WeakMap<Piece, Map<string, THREE.BufferGeometry>>();
const sharedPaints: Paints = (made, colors) => {
  if (!kept.has(made)) kept.set(made, new Map());
  const looks = kept.get(made)!;
  const key = colorKey(made, colors);
  if (!looks.has(key)) looks.set(key, painted(made, colors));
  return looks.get(key)!;
};
// For trying colours on one character: each piece is painted over, so that a hundred colours take no more memory than one.
export function repainting(): Paints {
  const pieces = new Map<Piece, { key: string; geometry: THREE.BufferGeometry }>();
  return (made, colors) => {
    const key = colorKey(made, colors);
    const worn = pieces.get(made);
    if (!worn) {
      const geometry = painted(made, colors);
      pieces.set(made, { key, geometry });
      return geometry;
    }
    if (worn.key !== key) {
      const color = worn.geometry.attributes.color as THREE.BufferAttribute;
      fill(made, colors, color.array as Float32Array);
      color.needsUpdate = true;
      worn.key = key;
    }
    return worn.geometry;
  };
}

export type Character = ReturnType<typeof createCharacter>;

export function createCharacter(look: PlayerLook = DEFAULT_LOOK, mood: Mood = 'calm', paints: Paints = sharedPaints) {
  kit ??= makeKit();
  const shapes = kit;
  const own = headOf(look, mood);
  const colors = colorsOf(look);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const doubled = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const joint = new THREE.Bone();
    joint.name = name;
    joint.position.set(x, y, z);
    parent.add(joint);
    return joint;
  };
  const wear = (name: string, joint: THREE.Object3D, made: Piece, finish: THREE.Material = material, palette = colors) => {
    const mesh = new THREE.Mesh(paints(made, palette), finish);
    mesh.name = name;
    // Other characters use the same geometry: it is not thrown away with this one.
    mesh.userData.shared = true;
    joint.add(mesh);
    return mesh;
  };

  const root = new THREE.Group();
  const figure = new THREE.Group();
  root.add(figure);
  const hips = bone('hips', figure, 0, S.hip);
  const upper = bone('spine', hips, 0, 0);
  const neck = bone('neck', upper, 0, S.neck - S.hip);
  const head = bone('head', neck, 0, S.head - S.neck);
  wear('head', head, own.head);
  wear('face', head, own.face);
  if (own.hair && look.mask !== 'Thief') wear('hair', head, own.hair);
  if (own.glasses) {
    wear('glasses', head, own.glasses.frame, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35 }));
    wear('lenses', head, own.glasses.lenses, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.15, transparent: true, opacity: own.glasses.dark ? 0.93 : 0.09, depthWrite: false, side: THREE.DoubleSide,
    }));
  }
  wear('neck', neck, shapes.neck);
  const { inner, innerSleeves, outer, outerSleeves, bottoms: below, socks, footwear } = look;
  const chest = once(`inner ${inner} ${outer !== 'None'}`, () => innerTorso(inner, outer !== 'None'));
  const coat = once(`outer ${outer}`, () => outerTorso(outer));
  const vest = wear('inner', upper, chest, doubled);
  const torso = coat ? wear('torso', upper, coat, doubled) : vest;
  const tag = once(`tag ${outer === 'None' || outer === 'Puffer' ? outer : ''}`, () => tagShapes(torsoRings(inner, outer)));
  const sleeves = SIDES.map(s => [upperArm, forearm].map((make, i) => once(`sleeve ${i} ${inner} ${innerSleeves} ${outer} ${outerSleeves} ${s}`, () => make(inner, innerSleeves, outer, outerSleeves, s))));
  wear('pelvis', hips, once(`hips ${below}`, () => hipsPiece(below)));
  const skirtShape = once(`skirt ${below}`, () => skirtPiece(below));
  const skirt = skirtShape && wear('skirt', hips, skirtShape, doubled);

  const nameTag = new THREE.Group();
  nameTag.name = 'nameTag';
  upper.add(nameTag);
  // Blank until writeNameTag (name-tag.ts) puts the name on it.
  const tagCloth = new THREE.Mesh(tag.cloth, new THREE.MeshStandardMaterial({ color: CLOTH_WHITE, roughness: 0.85 }));
  tagCloth.userData.shared = true;
  nameTag.add(tagCloth);
  wear('tagEdge', nameTag, tag.edge);

  const arms = SIDES.map((s, i) => {
    const side = s < 0 ? 'left' : 'right';
    const shoulder = bone(`shoulder.${side}`, upper, s * S.shoulderX, S.shoulder - S.hip, 0.004);
    const elbow = bone(`elbow.${side}`, shoulder, 0, S.elbow - S.shoulder);
    const wrist = bone(`wrist.${side}`, elbow, 0, S.wrist - S.elbow);
    wear(`upperArm.${side}`, shoulder, sleeves[i][0], doubled);
    wear(`forearm.${side}`, elbow, sleeves[i][1], doubled);
    wear(`hand.${side}`, wrist, shapes.hand[i]);
    return { shoulder, elbow, wrist };
  });
  const bands = LOOK_CHOICES.sockStripes.indexOf(look.sockStripes);
  const shaft = SIDES.map(s => once(`shaft ${footwear} ${s}`, () => shaftPiece(footwear, s)));
  const legs = SIDES.map((s, i) => {
    const side = s < 0 ? 'left' : 'right';
    const hip = bone(`hip.${side}`, hips, s * S.hipX, S.legTop - S.hip);
    const knee = bone(`knee.${side}`, hip, 0, S.knee - S.legTop);
    const ankle = bone(`ankle.${side}`, knee, 0, S.ankle - S.knee);
    wear(`thigh.${side}`, hip, once(`thigh ${below} ${s}`, () => thighPiece(below, s)));
    wear(`shin.${side}`, knee, once(`shin ${below} ${s} ${!!shaft[i]}`, () => shinPiece(below, s, !!shaft[i])));
    wear(`foot.${side}`, ankle, once(`shoe ${footwear} ${s} ${socks === 'None'}`, () => shoePiece(footwear, s, socks === 'None')), doubled);
    if (socks !== 'None' && BARE_LEGS.includes(below)) wear(`sock.${side}`, knee, once(`sock ${socks} ${bands}`, () => sockPiece(socks, bands)));
    // Wide trousers hang over a tall shoe.
    if (shaft[i] && below !== 'Wide pants') wear(`shaft.${side}`, knee, shaft[i], doubled);
    return { hip, knee, ankle };
  });

  const put = (kind: Accessory, joint: THREE.Object3D, on: Piece, s = 0) => {
    const name = look[kind];
    if (name === 'None') return;
    // Masks are laid on this very face; everything else is worn over what everyone shares.
    const face = kind === 'mask' || kind === 'neckwear' ? on.geometry.uuid : '';
    const worn = once(`${kind} ${name} ${s} ${face}`, () => accessory(kind, name, on.geometry, s));
    if (!worn) return;
    const finish = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: isShiny(name) ? 0.4 : 0.8 });
    return wear(s ? `${kind}.${s < 0 ? 'left' : 'right'}` : kind, joint, worn.piece, finish, paintsOf(worn, look[`${kind}Color`]));
  };
  const hat = put('hat', head, own.head);
  let top: THREE.Group | undefined;
  if (HOODS[look.hat]) {
    const worn = once(`hat top ${look.hat}`, () => hatTop(look.hat))!;
    top = new THREE.Group();
    top.position.y = HOODS[look.hat].pivot;
    head.add(top);
    wear('hatTop', top, worn.piece, hat!.material as THREE.Material, paintsOf(worn, look.hatColor));
  }
  put('mask', head, own.head);
  if (look.neckwear !== 'None') put('neckwear', upper, once(`chest ${inner} ${outer}`, () => ({ geometry: coat ? mergeGeometries([chest.geometry, coat.geometry]) : chest.geometry, paints: [] })));
  SIDES.forEach((s, i) => {
    put('gloves', arms[i].wrist, shapes.hand[i], s);
    const size = wristSize(inner, innerSleeves, outer, outerSleeves);
    put('wrist', arms[i].elbow, sleeves[i][1], s)?.scale.set(size, 1, size);
  });
  return { root, figure, hat, top, skirt, hips, upper, neck, head, torso, tagCloth, arms, legs };
}
