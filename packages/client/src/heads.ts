import * as THREE from 'three';
import type { PlayerLook } from '@hop/shared';
import { at, ball, loft, onLoft, sheet, surfaceOf, tube } from './body-shapes';
import type { Ring } from './body-shapes';
import { GLASSES } from './glasses';
import { piece } from './pieces';
import type { Mood, Paint, Piece, Put } from './pieces';

// The heads players put together: a face shape, eyes, eyebrows, nose, mouth, hair and glasses, in any mix. The first choice
// of each is MALE, and FEMALE is another set of them (DEFAULT_HEADS). Measured from the middle of the skull; his right is +x. The names of the choices
// are in looks.ts (shared).

const { lerp, smoothstep } = THREE.MathUtils;
type Choice<K extends keyof PlayerLook> = PlayerLook[K];
type Points = readonly (readonly number[])[];

const HEAD: readonly Ring[] = [
  { y: -0.215, x: 0.03, f: 0.035, cz: -0.055 }, { y: -0.205, x: 0.075, f: 0.07, b: 0.06, cz: -0.05, p: 2.2 },
  { y: -0.17, x: 0.115, f: 0.11, b: 0.105, cz: -0.036, p: 2.25 }, { y: -0.11, x: 0.147, f: 0.142, b: 0.15, cz: -0.02, p: 2.25 },
  { y: -0.04, x: 0.163, f: 0.163, b: 0.172, cz: -0.006, p: 2.2 }, { y: 0.03, x: 0.168, f: 0.17, b: 0.18, p: 2.15 },
  { y: 0.1, x: 0.16, f: 0.163, b: 0.172, cz: 0.002, p: 2.1 }, { y: 0.155, x: 0.13, f: 0.132, b: 0.14, cz: 0.004 },
  { y: 0.19, x: 0.075, f: 0.076, b: 0.08, cz: 0.006 }, { y: 0.2, x: 0.015, f: 0.015, cz: 0.006 },
];

// How much wider each of the lowest five outlines is, and how much squarer. The skull above them is always the same, so
// all hair fits every face.
const FACES: Record<Choice<'face'>, { wider: readonly number[]; squarer: number }> = {
  Oval: { wider: [1, 1, 1, 1, 1], squarer: 0 },
  Round: { wider: [2, 1.4, 1.2, 1.1, 1.05], squarer: 0 },
  Square: { wider: [2.4, 1.55, 1.25, 1.09, 1.02], squarer: 0.9 },
  Slim: { wider: [0.8, 0.8, 0.82, 0.86, 0.93], squarer: 0 },
  Heart: { wider: [0.5, 0.56, 0.7, 0.89, 1.01], squarer: 0 },
  Soft: { wider: [0.72, 0.74, 0.82, 0.92, 0.985], squarer: 0 },
  Wide: { wider: [1.7, 1.45, 1.3, 1.2, 1.11], squarer: 0.25 },
};
const skullOf = (face: Choice<'face'>): readonly Ring[] => {
  const { wider, squarer } = FACES[face];
  return HEAD.map((ring, i) => (i < wider.length ? { ...ring, x: ring.x * wider[i], p: (ring.p ?? 2) + squarer } : ring));
};

// The ears: their size as shares of the usual one, how far they turn out from the head, and for pointed ones where the tip is.
const EARS: Record<string, { size: readonly [number, number, number]; turn?: number; lobe?: number; tip?: readonly [number, number, number] }> = {
  Normal: { size: [1, 1, 1] }, Small: { size: [0.85, 0.7, 0.72] }, Big: { size: [1.25, 1.42, 1.45], turn: 0.25 }, Round: { size: [1.05, 0.98, 1.4], turn: 0.3 },
  'Long lobes': { size: [1, 1.08, 1], lobe: 0.021 }, 'Stick-out': { size: [1.05, 1.2, 1.3], turn: 0.95 },
  Elf: { size: [1, 1, 1], tip: [0.03, 0.066, 0.04] }, Goblin: { size: [1.05, 1.02, 1.12], turn: 0.2, tip: [0.078, 0.036, 0.03] },
};
export const headPiece = (face: Choice<'face'>, ears = 'Normal') => piece(put => {
  put('skin', loft(skullOf(face), 28, 3));
  const out = Math.max(0, FACES[face].wider[4] - 1) * 0.1;
  const { size: [thick, tall, deep], turn = 0, lobe = 0, tip } = EARS[ears];
  for (const s of [-1, 1]) {
    // Turned out about its front edge, where it joins the head.
    const set = (g: THREE.BufferGeometry) => g.translate(0, 0, 0.024 * deep).rotateY(s * turn).translate(s * (0.169 + out), -0.008, 0.012 - 0.024 * deep);
    put('skin', set(ball(0, 0, 0, 0.02 * thick, 0.043 * tall, 0.03 * deep, 16, 12)));
    put('ear', set(ball(s * (0.0125 + 0.02 * (thick - 1)), 0.002, -0.008 * deep, 0.0095, 0.026 * tall, 0.017 * deep, 14, 10)));
    if (lobe) put('skin', set(ball(s * 0.004, -0.043 * tall + 0.001, -0.004, 0.0135, lobe, 0.0165, 14, 12)));
    if (tip) {
      // Flat against the head when it points up, and facing forward when it points out.
      const wide = tip[0] > tip[1], up = wide ? at(0, 0, 1) : at(s * -tip[1], tip[0], 0).normalize(), fat = wide ? 1.12 : 1;
      const [x, y, z] = tip, path = (k: number) => at(s * (0.003 + (x - 0.003) * k), 0.004 + (y - 0.004) * k, z * k * 0.8);
      put('skin', set(tube([path(-0.1), path(0.25), path(0.6), path(1)], [0.033 * fat, 0.0285 * fat, 0.0185 * fat, 0.0025], { around: 14, steps: 16, flat: 0.42, up })));
      put('ear', set(tube([path(0.05), path(0.35), path(0.72)].map(p => p.add(wide ? at(0, 0.001, -0.0105) : at(s * 0.0105, 0.002, -0.0075))), [0.019, 0.0155, 0.003], { around: 12, steps: 12, flat: 0.42, up })));
    }
  }
});

// `lid` is how far the upper eyelid comes down (radians from the top of the eye) and `shocked` the same with a fright;
// `low` is the lower lid, and `tilt` turns the outer corner: below 0 it is lower. `big` eyes have larger irises and a second glint.
const EYES: Record<Choice<'eyes'>, { lid: number; shocked: number; low?: number; size: [number, number]; tilt: number; big?: boolean }> = {
  Round: { lid: 1.02, shocked: 0.5, size: [1, 1], tilt: 0 },
  Almond: { lid: 1.16, shocked: 0.6, low: 0.75, size: [1.06, 0.84], tilt: -0.1 },
  Sleepy: { lid: 1.42, shocked: 0.72, size: [1, 1], tilt: 0 },
  Wide: { lid: 0.62, shocked: 0.4, size: [1.06, 1.08], tilt: 0 },
  Big: { lid: 0.84, shocked: 0.45, size: [1.07, 1.04], tilt: -0.05, big: true },
};
// The right eyebrow from the nose outwards, and its thickness.
const BROWS: Record<Choice<'brows'>, { points: Points; radii: readonly number[] }> = {
  Soft: { points: [[0.03, 0.073], [0.055, 0.084], [0.082, 0.085], [0.108, 0.071]], radii: [0.006, 0.0088, 0.008, 0.0035] },
  Thick: { points: [[0.026, 0.074], [0.052, 0.083], [0.082, 0.085], [0.112, 0.073]], radii: [0.0105, 0.0145, 0.013, 0.006] },
  Straight: { points: [[0.028, 0.077], [0.055, 0.079], [0.083, 0.079], [0.11, 0.074]], radii: [0.007, 0.009, 0.008, 0.004] },
  Arched: { points: [[0.028, 0.069], [0.054, 0.086], [0.083, 0.098], [0.112, 0.073]], radii: [0.006, 0.0078, 0.0066, 0.0028] },
  Thin: { points: [[0.032, 0.086], [0.055, 0.0945], [0.082, 0.0945], [0.107, 0.079]], radii: [0.0038, 0.0058, 0.005, 0.002] },
};
// How far each point of a brow jumps with a fright.
const JUMP = [0.021, 0.023, 0.022, 0.02];
// The three long lashes at each outer corner: how far round the lid (1 is the corner), and how long.
const FLICKS = [[0.93, 0.017], [0.82, 0.015], [0.71, 0.012]];
// Width, height and depth of the nose, as shares of the default one.
const NOSES: Record<Choice<'nose'>, readonly [number, number, number]> = {
  Button: [1, 1, 1], Small: [0.74, 0.76, 0.8], Wide: [1.5, 1.05, 1.02], Long: [1.02, 1.3, 1.4],
};

type On = (x: number, y: number, lift: number) => THREE.Vector3;
// The area between two lines across the face, `reach` of its half width `wide` to each side.
const patch = (on: On, wide: number, top: (t: number) => number, bottom: (t: number) => number, lift: number, [across, rows]: [number, number], reach = 1) =>
  sheet((u, v) => {
    const t = (u * 2 - 1) * reach;
    return on(t * wide, lerp(bottom(t), top(t), v), lift);
  }, across, rows, true);

// A small round mouth, open with fright, with an edge painted `edge`.
export function openMouth(put: Put, on: On, edge: Paint) {
  const wide = 0.024;
  const arc = (t: number) => Math.sqrt(Math.max(0, 1 - t * t));
  const top = (t: number) => -0.106 - 0.022 * (1 - arc(t));
  const bottom = (t: number) => -0.128 - 0.032 * arc(t);
  const tall = (t: number) => top(t) - bottom(t);
  put('deep', patch(on, wide, top, bottom, 0.0016, [28, 8]));
  put('tongue', patch(on, wide, t => bottom(t) + tall(t) * 0.4 * (1 - t * t * 0.9), t => bottom(t) + tall(t) * 0.04, 0.0024, [28, 8], 0.72));
  const over = Array.from({ length: 17 }, (_, i) => -1 + i / 8).map(t => on(t * wide, top(t), 0.002));
  const under = Array.from({ length: 16 }, (_, i) => 1 - (i + 1) / 8).map(t => on(t * wide, bottom(t), 0.002));
  put(edge, tube([...over, ...under], [0.0026, 0.0026], { around: 8, steps: 96 }));
}

const open = (put: Put, on: On, wide: number, top: (t: number) => number, deep: number, tongue: boolean) => {
  const bottom = (t: number) => top(t) - deep * Math.sqrt(Math.max(0, 1 - t * t));
  put('deep', patch(on, wide, top, bottom, 0.0016, [28, 8]));
  if (tongue) put('tongue', patch(on, wide, t => bottom(t) + (top(t) - bottom(t)) * 0.42 * (1 - t * t), t => bottom(t) + 0.001, 0.0024, [28, 6], 0.75));
  put('eye', patch(on, wide, t => top(t) - 0.0005, t => Math.max(bottom(t) + 0.002, top(t) - 0.0125), 0.003, [28, 4], 0.93));
};
const tooth = (on: On, x: number, y: number, wide: number, tall: number, point: number) => sheet((u, v) => { const k = (u * 2 - 1) * lerp(1 - point, 1, v); return on(x + k * wide, y - tall * (1 - v), 0.0062); }, 6, 4, true);
const MOUTHS: Record<string, (put: Put, on: On) => void> = {
  Laugh: (put, on) => open(put, on, 0.056, t => -0.1 + t * t * 0.013, 0.053, true),
  'Tongue out': (put, on) => {
    line(put, on, t => -0.117 + t * t * 0.0175, 0.05, 0);
    put('tongue', sheet((u, v) => { const k = u * 2 - 1, y = -0.119 - 0.036 * (1 - v), w = 0.0185 * Math.sqrt(Math.max(0, 1 - Math.max(0, (0.45 - v) / 0.45) ** 2.4)); return on(k * w, y, 0.0045 + 0.0065 * (1 - k * k) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * (1 - v)) * 0.8)); }, 12, 12, true));
    put('mouth', tube([-0.12, -0.126, -0.134].map(y => on(0, y, 0.0118)), [0.0008, 0.0012, 0.0006], { steps: 5 }));
  },
  Frown: (put, on) => line(put, on, t => -0.112 - t * t * 0.0175, 0.044, 0),
  Kiss: (put, on) => { for (const [y, rx, ry] of [[-0.1135, 0.0165, 0.0082], [-0.1275, 0.015, 0.0088]]) { const p = on(0, y, 0.002); put(y > -0.12 ? 'lipstick' : 'lipstickLow', ball(p.x, p.y, p.z, rx, ry, 0.0115, 16, 10)); } const m = on(0, -0.1205, 0.0085); put('mouth', ball(m.x, m.y, m.z, 0.0085, 0.0022, 0.0035)); },
  Fangs: (put, on) => { line(put, on, t => -0.12 + t * t * 0.016, 0.05, 0); for (const s of [-1, 1]) put('eye', tooth(on, s * 0.027, -0.1165, 0.0062, 0.0185, 0.92)); },
  'Buck teeth': (put, on) => { line(put, on, t => -0.118 + t * t * 0.0175, 0.05, 0); for (const s of [-1, 1]) put('eye', tooth(on, s * 0.0078, -0.1185, 0.0072, 0.0165, 0.08)); },
  Nervous: (put, on) => put('mouth', tube(Array.from({ length: 25 }, (_, i) => { const t = i / 12 - 1; return on(t * 0.044, -0.118 + 0.0062 * Math.sin(t * 9.4), 0.001); }), [0.0026, 0.0042, 0.0042, 0.0042, 0.0026], { steps: 60 })),
  Smile: (put, on) => line(put, on, t => -0.122 + t * t * 0.0175 + t * 0.003),
  Grin: (put, on) => {
    const top = (t: number) => -0.106 + t * t * 0.01;
    const bottom = (t: number) => top(t) - 0.034 * Math.sqrt(Math.max(0, 1 - t * t));
    put('mouth', patch(on, 0.052, top, bottom, 0.0016, [24, 6]));
    put('eye', patch(on, 0.052, t => top(t) - 0.001, t => Math.max(bottom(t) + 0.002, top(t) - 0.014), 0.0026, [24, 6], 0.9));
  },
  Calm: (put, on) => line(put, on, t => -0.116 + t * t * 0.002, 0.036, 0),
  Smirk: (put, on) => line(put, on, t => -0.121 + t * t * (t < 0 ? 0.003 : 0.024), 0.043),
  // Full pink lips in a smile, dipping in the middle of the upper one.
  Lips: (put, on) => {
    const lip = (above: number, wide: number, lift: number) => [-1, -0.6, -0.22, 0, 0.22, 0.6, 1].map(t =>
      on(t * wide, -0.119 + t * t * 0.019 + above * (1 - t * t) - (t === 0 && above > 0 ? 0.0016 : 0), lift));
    put('lipstick', tube(lip(0.0036, 0.04, 0.0005), [0.0014, 0.004, 0.0054, 0.005, 0.0054, 0.004, 0.0014], { around: 8, steps: 16, flat: 0.95 }));
    put('lipstickLow', tube(lip(-0.0062, 0.036, 0.001), [0.0014, 0.0052, 0.0068, 0.0072, 0.0068, 0.0052, 0.0014], { around: 8, steps: 16, flat: 0.95 }));
    put('mouth', tube(lip(-0.0008, 0.048, 0.0045), [0.0012, 0.0019, 0.0021, 0.0021, 0.0021, 0.0019, 0.0012], { steps: 16 }));
  },
};
function line(put: Put, on: On, height: (t: number) => number, wide = 0.05, middle = 0.004) {
  put('mouth', tube([-1, -0.6, -0.2, 0.2, 0.6, 1].map(t => on(t * wide + middle, height(t), 0.001)),
    [0.0022, 0.0042, 0.0048, 0.0048, 0.0044, 0.0026], { steps: 14 }));
  put('lip', tube([-0.5, 0, 0.5].map(t => on(t * 0.034 + 0.004, -0.1435 + t * t * 0.01, -0.001)), [0.001, 0.0042, 0.001], { steps: 6 }));
}

// Facial hair, over any mouth.
const hairs = (on: On, points: (s: number) => Points, radii: readonly number[], lift = 0.003, flat = 0.75) => [-1, 1].map(s => tube(points(s).map(([x, y]) => on(s * x, y, lift)), radii, { around: 10, steps: 18, flat }));
const FACIAL: Record<string, (put: Put, on: On, skull: readonly Ring[]) => void> = {
  None: () => {},
  Classic: (put, on) => put('moustache', ...hairs(on, () => [[0, -0.082], [0.018, -0.083], [0.038, -0.091], [0.056, -0.104]], [0.0085, 0.0115, 0.0095, 0.002])),
  Pencil: (put, on) => put('moustache', ...hairs(on, () => [[0.004, -0.0865], [0.02, -0.0865], [0.038, -0.092], [0.052, -0.1015]], [0.0025, 0.0038, 0.0034, 0.0012], 0.001)),
  Handlebar: (put, on) => put('moustache', ...hairs(on, () => [[0, -0.083], [0.02, -0.085], [0.042, -0.0965], [0.063, -0.1], [0.078, -0.088], [0.076, -0.072], [0.066, -0.072]], [0.008, 0.0112, 0.0092, 0.0068, 0.0052, 0.0036, 0.0016], 0.004)),
  Walrus: (put, on) => put('moustache', ...hairs(on, () => [[0, -0.083], [0.022, -0.086], [0.046, -0.1], [0.062, -0.125], [0.066, -0.148]], [0.0125, 0.0165, 0.0155, 0.0115, 0.0035], 0.003)),
  Goatee: (put, on) => {
    FACIAL.Classic(put, on, []);
    put('moustache', ...hairs(on, () => [[0.054, -0.1], [0.06, -0.122], [0.05, -0.146], [0.026, -0.163], [0, -0.168]], [0.004, 0.006, 0.0085, 0.0115, 0.0125], 0.001));
  },
  Beard: (put, on, skull) => {
    FACIAL.Classic(put, on, []);
    const low = skull[0].y + 0.004;
    put('moustache', sheet((u, v) => {
      const a = (u * 2 - 1) * 1.36, t = Math.abs(a) / 1.36, top = t < 0.27 ? -0.146 - 0.002 * Math.cos(t / 0.27 * Math.PI) : lerp(-0.146, -0.03, smoothstep(t, 0.27, 0.95));
      const p = onLoft(skull, a, lerp(low, top, v)), thick = 0.0135 * Math.min(1, (1 - v) * 5 + 0.05) * Math.min(1, (1 - t) * 6 + 0.05) + 0.0009 * Math.cos(a * 60);
      return p.addScaledVector(at(p.x, p.y * 0.55, p.z).normalize(), thick);
    }, 120, 12, true));
  },
};

export type FaceLook = Pick<PlayerLook, 'face' | 'cheeks' | 'eyes' | 'lashes' | 'brows' | 'nose' | 'mouth'>;
export const facePiece = ({ face, cheeks, eyes, lashes, brows, nose, mouth, moustache = 'None' }: FaceLook & { moustache?: string }, mood: Mood) => piece(put => {
  const shocked = mood === 'shocked';
  const { front } = surfaceOf(loft(skullOf(face), 28, 3));
  const on: On = (x, y, lift) => at(x, y, front(x, y) - lift);
  const eye = EYES[eyes];
  const brow = BROWS[brows];
  const lid = shocked ? eye.shocked : eye.lid;
  // With a fright the coloured part of the eye looks smaller.
  const small = shocked ? 0.74 : 1;
  const wideIris = eye.big ? 1.06 : 1;
  for (const s of [-1, 1]) {
    // Each eye is made round its own middle, then turned and set into the head.
    const set = new THREE.Matrix4().makeRotationY(s * -0.3).multiply(new THREE.Matrix4().makeRotationZ(s * eye.tilt))
      .multiply(new THREE.Matrix4().makeScale(...eye.size, 1)).setPosition(on(s * 0.066, eye.big ? 0.006 : 0.012, -0.012));
    const shell = (from: number, size: number, lean: number) => {
      const geometry = new THREE.SphereGeometry(1, 16, 5, 0, Math.PI * 2, from, size).scale(0.041, 0.0505, 0.0265).rotateX(lean);
      geometry.deleteAttribute('uv');
      return geometry;
    };
    // The lashes: a set line on the default eye, and the edge of the lid on every other.
    const rim = (u: number, out = 1) => at(-0.0418 * out * Math.sin(lid) * Math.cos(u * Math.PI), 0.0505 * Math.cos(lid),
      -0.0275 * out * Math.sin(lid) * Math.sin(u * Math.PI)).applyAxisAngle(at(1, 0, 0), -0.18);
    const thick = [0.0018, 0.0036, 0.0046, 0.005, 0.0054, 0.0044];
    const lash = lashes === 'Long' ? tube([0.08, 0.27, 0.42, 0.58, 0.73, 0.92].map(u => rim(u, 1.01)), s > 0 ? thick : [...thick].reverse(), { steps: 16 })
      : eyes === 'Round' && !shocked
      ? tube([-1, -0.5, 0, 0.5, 1].map(t => at(t * 0.0385, 0.0245 - t * t * 0.0135, -0.0243 + t * t * 0.0205)), [0.0018, 0.0034, 0.0038, 0.0034, 0.0018], { steps: 8 })
      : tube([0.1, 0.27, 0.42, 0.58, 0.73, 0.9].map(u => rim(u)), [0.0018, 0.0034, 0.004, 0.004, 0.0034, 0.0018], { steps: 14 });
    const parts: [Paint, THREE.BufferGeometry][] = [
      ['eye', ball(0, 0, 0, 0.038, 0.047, 0.023, 18, 12)],
      ['iris', ball(-s * 0.002, -0.004, -0.0138, 0.0245 * small * wideIris, 0.0305 * small * wideIris, 0.0125, 16, 8)],
      ['pupil', ball(-s * 0.002, -0.004, -0.0188, 0.014 * small, 0.0185 * small, 0.0085, 12, 6)],
      ['glint', ball(-s * 0.004 - 0.008 * small, lid > 1.3 ? 0.001 : 0.009 * small, -0.0262, 0.0055, 0.0065, 0.003, 8, 5)],
      ['lid', shell(0, lid, -0.18)],
      ['lash', lash],
    ];
    if (eye.big) parts.push(['glint', ball(-s * 0.004 + 0.008 * small, -0.013 * small, -0.0262, 0.003, 0.0034, 0.002, 8, 5)]);
    if (lashes === 'Long') for (const [round, long] of FLICKS) {
      const root = rim(s > 0 ? round : 1 - round, 1.02);
      const flick = [[0, 0, 0], [0.55, 0.3, -0.003], [0.85, 0.95, -0.003]].map(([x, y, z]) => root.clone().add(at(s * x * long, y * long, z)));
      parts.push(['lash', tube(flick, [0.0034, 0.0024, 0.0005], { steps: 5 })]);
    }
    if (eye.low) parts.push(['lid', shell(Math.PI - eye.low, eye.low, 0.12)]);
    for (const [paint, geometry] of parts) put(paint, geometry.applyMatrix4(set));
    put('brow', tube(brow.points.map(([x, y], i) => on(s * x, y + (shocked ? JUMP[i] : 0), 0.003)), brow.radii, { around: 8, flat: 0.75 }));
    put(cheeks === 'Rosy' ? 'rosy' : 'cheek', sheet((u, v) => {
      const [a, b] = [u * 2 - 1, v * 2 - 1];
      const edge = Math.max(Math.abs(a), Math.abs(b)) > 0.99;
      return on(s * 0.098 + a * Math.sqrt(1 - b * b / 2) * 0.024, -0.068 + b * Math.sqrt(1 - a * a / 2) * 0.0155, edge ? 0.0004 : 0.0012);
    }, 8, 6, true));
  }
  const [wide, tall, deep] = NOSES[nose];
  const bridge = front(0, -0.045);
  put('nose', ball(0, -0.047 - (tall - 1) * 0.016, bridge - 0.006 * deep, 0.0215 * wide, 0.018 * Math.min(tall, 1.05), 0.021 * deep),
    ball(0, -0.028, bridge + 0.004, 0.0135 * Math.sqrt(wide), 0.03, 0.0125 * deep));
  if (shocked) openMouth(put, on, 'mouth');
  else MOUTHS[mouth](put, on);
  FACIAL[moustache](put, on, skullOf(face));
});

// ---------- Hair ----------

// The hairline: its height at each angle round the head, from the forehead past the sideburn and ear to the nape.
const HAIRLINE = [
  [0, 0.112], [0.55, 0.112], [0.85, 0.097], [1.08, 0.05], [1.2, 0], [1.3, -0.028], [1.39, -0.026],
  [1.48, 0.036], [1.84, 0.038], [2.0, -0.02], [2.25, -0.09], [2.65, -0.116], [3.2, -0.12],
];
function hairline(turn: number, line: Points = HAIRLINE) {
  const once = THREE.MathUtils.euclideanModulo(turn, Math.PI * 2);
  const angle = Math.min(once, Math.PI * 2 - once);
  const next = Math.max(1, line.findIndex(([a]) => a >= angle));
  const [[a, low], [b, high]] = [line[next - 1], line[next]];
  return lerp(low, high, smoothstep(angle, a, b));
}

const swept = () => {
  const made = piece(put => {
    // A cap whose columns run from the hairline to the crown, tucked into the head along its edge.
    const [around, rows] = [64, 9];
    put('hair', sheet((u, v) => {
      const angle = u * Math.PI * 2;
      const row = Math.round(v * rows);
      const rise = row < 2 ? 0 : (row - 1) / (rows - 1);
      const y = lerp(hairline(angle), 0.1995, Math.sin(rise * Math.PI / 2));
      const skull = onLoft(HEAD, angle, y);
      const thick = row === 0 ? -0.006 : row === 1 ? 0.012 : 0.02 + 0.0016 * Math.sin(angle * 11 + y * 14);
      return skull.addScaledVector(at(skull.x, y * 0.9 + 0.01, skull.z).normalize(), thick);
    }, around, rows, true), ball(0, 0.205, 0.006, 0.03, 0.017, 0.03, 10, 6));
    const lock = (paint: Paint, points: number[][], radii: number[], flat = 0.55) => put(paint,
      tube(points.map(([x, y, z]) => at(x, y, z)), radii, { around: 8, steps: 9, flat, up: at(0, 0.75, -0.66) }));
    // The fringe, swept up and across from a parting.
    lock('hair', [[0.085, 0.165, -0.085], [0.07, 0.205, -0.13], [0.02, 0.196, -0.162], [-0.04, 0.152, -0.163]], [0.03, 0.043, 0.036, 0.004]);
    lock('streak', [[0.03, 0.185, -0.07], [0.01, 0.222, -0.117], [-0.045, 0.205, -0.152], [-0.1, 0.142, -0.143]], [0.034, 0.045, 0.038, 0.004]);
    lock('hair', [[-0.03, 0.18, -0.05], [-0.055, 0.21, -0.096], [-0.105, 0.18, -0.12], [-0.15, 0.1, -0.104]], [0.034, 0.045, 0.036, 0.004]);
    lock('streak', [[0.105, 0.15, -0.07], [0.115, 0.17, -0.11], [0.1, 0.15, -0.138], [0.066, 0.106, -0.153]], [0.026, 0.033, 0.027, 0.004]);
    lock('hair', [[0.12, 0.14, -0.05], [0.148, 0.13, -0.089], [0.155, 0.09, -0.101], [0.147, 0.045, -0.096]], [0.026, 0.03, 0.023, 0.004]);
    lock('hair', [[0.03, 0.18, 0.02], [0, 0.228, -0.03], [-0.05, 0.222, -0.075], [-0.1, 0.19, -0.092]], [0.03, 0.045, 0.038, 0.005]);
    lock('streak', [[0.09, 0.15, 0.02], [0.095, 0.2, -0.02], [0.062, 0.215, -0.075], [0.015, 0.21, -0.11]], [0.03, 0.042, 0.036, 0.005]);
    // Crown, back and sides.
    for (const [paint, x0, x1, x2, z] of [['streak', 0, 0.02, 0.045, 0.1], ['hair', -0.07, -0.085, -0.075, 0.095], ['hair', 0.07, 0.092, 0.105, 0.09]] as const) {
      lock(paint, [[x0, 0.18, z - 0.06], [x1, 0.185, z + 0.02], [x1, 0.13, z + 0.075], [x2, 0.055, z + 0.098]], [0.03, 0.046, 0.042, 0.004], 0.5);
    }
    for (const [paint, x, y, z, w] of [['hair', -0.05, 0.03, 0.17, 1], ['hair', 0.05, 0.03, 0.172, 1], ['streak', 0, -0.02, 0.182, 1], ['hair', -0.105, 0.01, 0.14, 0.9], ['hair', 0.105, 0.01, 0.14, 0.9]] as const) {
      lock(paint, [[x * 0.9, y + 0.09, z - 0.012], [x, y + 0.02, z + 0.012], [x, y - 0.05, z + 0.006], [x * 0.92, y - 0.11, z - 0.022]],
        [0.028 * w, 0.042 * w, 0.034 * w, 0.004], 0.45);
    }
    for (const s of [-1, 1]) lock('hair', [[s * 0.12, 0.155, -0.01], [s * 0.158, 0.12, 0], [s * 0.175, 0.085, 0.015], [s * 0.18, 0.052, 0.034]], [0.024, 0.032, 0.026, 0.004], 0.42);
  });
  // The top of the hair is the top of the character: 1.71 m.
  made.geometry.scale(1, 0.96, 1);
  return made;
};

// The other hairstyles. Each is a cap over the skull with locks, curls or spikes on it.
type Lock = (paint: Paint, points: Points, radii: readonly number[], flat?: number) => void;
const cap = (put: Put, thick: number, line?: Points) => put('hair', sheet((u, v) => {
  const angle = u * Math.PI * 2;
  const row = Math.round(v * 9);
  const rise = row < 2 ? 0 : (row - 1) / 8;
  const y = lerp(hairline(angle, line), 0.1995, Math.sin(rise * Math.PI / 2));
  const skull = onLoft(HEAD, angle, y);
  return skull.addScaledVector(at(skull.x, y * 0.9 + 0.01, skull.z).normalize(), row === 0 ? -0.006 : row === 1 ? thick * 0.55 : thick);
}, 64, 9, true), ball(0, 0.196 + thick * 0.35, 0.006, 0.034, 0.012 + thick * 0.3, 0.034, 12, 6));
// The point `off` the skull at an angle round from the front (towards his right) and a height. Hair below the ears hangs
// straight down.
const spot = (angle: number, y: number, off: number) => {
  const skull = onLoft(HEAD, angle, THREE.MathUtils.clamp(y, -0.05, 0.196));
  const point = skull.clone().addScaledVector(at(skull.x, skull.y * 0.8, skull.z).normalize(), off);
  if (y < -0.05) point.y += y + 0.05;
  return point;
};
const FALL = [0.02, 0.036, 0.036, 0.026, 0.003];
const streaky = (i: number): Paint => (i % 3 === 1 ? 'streak' : 'hair');

// A little higher over the forehead, for hair parted on one side.
const HIGH_LINE = [
  [0, 0.122], [0.55, 0.118], [0.85, 0.095], [1.08, 0.045], [1.2, 0], [1.3, -0.02], [1.39, -0.02],
  [1.48, 0.036], [1.84, 0.038], [2.0, -0.02], [2.25, -0.09], [2.65, -0.116], [3.2, -0.12],
];
// Parted on his left, sweeping over the forehead to beside the eyes.
function sidePart(lock: Lock) {
  for (const [i, [to, low, off]] of [[0.62, 0.098, 0.03], [0.86, 0.07, 0.033], [1.06, 0.03, 0.035]].entries()) lock(streaky(i), [
    [-0.42, 0.186 + i * 0.004, 0.02], [0.02 + i * 0.12, 0.172 + i * 0.008, off], [to * 0.62, 0.146 + i * 0.008, off], [to * 0.9, (low + 0.146) / 2, off * 0.85], [to + 0.05, low, 0.014],
  ], [0.016, 0.031, 0.032, 0.022, 0.003]);
  for (const [i, [to, low]] of [[-0.78, 0.09], [-1.02, 0.035]].entries()) {
    lock(streaky(i + 1), [[-0.4, 0.188, 0.02], [-0.55 - i * 0.1, 0.168, 0.032], [to * 0.95, 0.13, 0.032], [to - 0.06, low, 0.014]], [0.016, 0.031, 0.028, 0.003]);
  }
}

const STYLES: Record<Exclude<Choice<'hair'>, 'Swept' | 'Bald'>, (put: Put, lock: Lock) => void> = {
  Buzz: put => cap(put, 0.008),
  Curly: put => {
    cap(put, 0.02);
    const rows = [[-0.09, 18], [-0.045, 18], [0, 18], [0.045, 18], [0.09, 17], [0.13, 14], [0.163, 10], [0.186, 6]];
    for (const [row, [y, count]] of rows.entries()) for (let i = 0; i < count; i++) {
      const angle = (i + (row % 2) / 2) / count * 2 * Math.PI;
      if (y < hairline(angle) + 0.004) continue;
      const curl = spot(angle, y, 0.03 + 0.006 * Math.sin(i * 5 + row));
      put((i * 7 + row * 3) % 4 ? 'hair' : 'streak', ball(curl.x, curl.y, curl.z, 0.034, 0.033, 0.034, 12, 8));
    }
    put('hair', ball(0, 0.225, 0, 0.04, 0.03, 0.04));
  },
  Spiky: put => {
    cap(put, 0.018);
    for (const [row, [y, count]] of [[0.05, 15], [0.1, 14], [0.14, 12], [0.17, 9], [0.19, 5]].entries()) for (let i = 0; i < count; i++) {
      const angle = (i + (row % 2) / 2) / count * 2 * Math.PI;
      if (y < hairline(angle) + 0.002) continue;
      const root = spot(angle, y, 0.004);
      const out = at(root.x, 0, root.z).normalize().multiplyScalar(0.036).add(at(0, 0.036 - row * 0.001, -0.008));
      put(i % 3 ? 'hair' : 'streak', tube([root, root.clone().addScaledVector(out, 0.6), root.clone().addScaledVector(out, 1.35)], [0.034, 0.024, 0.0015], { around: 8, steps: 6 }));
    }
  },
  Fringe: (put, lock) => {
    cap(put, 0.02);
    for (let i = 0; i < 9; i++) {
      const a = -0.96 + i * 0.24;
      lock(streaky(i), [[a * 0.5, 0.195, 0.022], [a * 0.8, 0.18, 0.034], [a, 0.145, 0.034], [a, 0.108, 0.027], [a, 0.074 - Math.abs(a) * 0.02, 0.018]], [0.02, 0.034, 0.034, 0.03, 0.012]);
    }
    for (const s of [-1, 1]) for (const [i, a] of [1.2, 1.42, 1.66].entries()) {
      lock(streaky(i), [[s * a, 0.194, 0.022], [s * a, 0.165, 0.036], [s * a, 0.1, 0.034], [s * a, 0.04, 0.026], [s * a, i ? -0.02 : -0.035, 0.014]], FALL);
    }
    for (let i = 0; i < 9; i++) {
      const a = 1.9 + i * 0.31;
      lock(streaky(i), [[a, 0.194, 0.022], [a, 0.165, 0.036], [a, 0.09, 0.034], [a, 0, 0.026], [a, -0.105, 0.012]], [0.022, 0.042, 0.044, 0.036, 0.01]);
    }
  },
  Long: (put, lock) => {
    cap(put, 0.02);
    for (const s of [-1, 1]) for (const [i, [from, to]] of [[0.1, 0.92], [0.2, 1.12], [0.35, 1.36]].entries()) {
      lock(streaky(i), [
        [s * from, 0.195 - i * 0.002, 0.022], [s * (to * 0.62 + 0.05), 0.178, 0.036], [s * to, 0.12, 0.036],
        [s * (to + 0.24), 0.02, 0.034], [s * (to + 0.32), -0.09, 0.034], [s * (to + 0.32), -0.215 + i * 0.01, 0.016],
      ], [0.02, 0.036, 0.038, 0.038, 0.034, 0.005]);
    }
    // Down to the collar and no further, so that the name on the back stays clear.
    for (let i = 0; i < 10; i++) {
      const a = 1.62 + i * 0.338;
      lock(streaky(i), [[a, 0.194, 0.022], [a, 0.165, 0.038], [a, 0.08, 0.038], [a, -0.03, 0.034], [a, -0.13, 0.03], [a, -0.235, 0.012]], [0.022, 0.044, 0.048, 0.048, 0.042, 0.008]);
    }
  },
  Waves: (put, lock) => {
    cap(put, 0.02, HIGH_LINE);
    sidePart(lock);
    for (const s of [-1, 1]) for (const [i, [a, end]] of [[1.1, -0.2], [1.3, -0.225]].entries()) lock(streaky(i), [
      [s * a * 0.45, 0.194, 0.022], [s * a * 0.85, 0.165, 0.038], [s * (a + 0.06), 0.09, 0.034], [s * (a + 0.2), 0, 0.05],
      [s * (a + 0.12), -0.08, 0.036], [s * (a + 0.22), -0.155, 0.054], [s * (a + 0.04), end, 0.04],
    ], [0.02, 0.036, 0.038, 0.036, 0.037, 0.03, 0.004], 0.6);
    for (let i = 0; i < 10; i++) {
      const a = 1.62 + i * 0.338;
      const way = i % 2 ? 1 : -1;
      lock(streaky(i), [
        [a, 0.194, 0.022], [a, 0.165, 0.038], [a + way * 0.03, 0.08, 0.036], [a - way * 0.05, -0.01, 0.046],
        [a + way * 0.05, -0.09, 0.03], [a - way * 0.03, -0.165, 0.044], [a + way * 0.06, -0.235, 0.022],
      ], [0.022, 0.044, 0.048, 0.046, 0.045, 0.038, 0.005], 0.6);
    }
  },
  Ponytail: (put, lock) => {
    cap(put, 0.014, HIGH_LINE);
    sidePart(lock);
    // Combed back to the tie, from the sides and over the top.
    for (let i = 0; i < 11; i++) {
      const a = 1.22 + i * 0.385;
      const low = hairline(a, HIGH_LINE) + 0.012;
      const back = Math.PI + (a - Math.PI) * 0.22;
      lock(streaky(i), [[a, low, 0.004], [lerp(a, back, 0.25), lerp(low, 0.15, 0.45), 0.017], [lerp(a, back, 0.65), lerp(low, 0.15, 0.85), 0.021], [back, 0.148, 0.026]], [0.014, 0.03, 0.03, 0.016], 0.42);
    }
    for (let i = 0; i < 6; i++) {
      const a = -1.1 + i * 0.44;
      const s = a < 0 ? -1 : 1;
      lock(streaky(i), [[a, 0.186, 0.012], [a + s * 0.9, 0.193, 0.022], [s * 2.75, 0.178, 0.024]], [0.02, 0.034, 0.02], 0.45);
    }
    const tie = new THREE.TorusGeometry(0.026, 0.0125, 10, 24).rotateX(0.35).translate(0, 0.155, 0.19);
    tie.deleteAttribute('uv');
    // The hair tie matches the jacket.
    put('jacket', tie);
    for (const [i, [x, wide, long, out]] of [[0, 0.036, 1, 0], [-0.026, 0.03, 0.9, 0], [0.026, 0.03, 0.93, 0], [0, 0.028, 0.8, 0.011]].entries()) put(streaky(i), tube([
      at(x * 0.3, 0.152, 0.17), at(x * 0.8, 0.168, 0.215 + out), at(x * 1.5, 0.1, 0.242 + out), at(x * 1.7, 0, 0.232), at(x * 1.3, -0.11 * long, 0.212), at(x * 0.6, -0.215 * long, 0.228),
    ], [0.018, wide, wide * 1.25, wide * 1.2, wide * 0.85, 0.002], { around: 10, steps: 18, flat: 0.8 }));
    for (const s of [-1, 1]) lock('hair', [[s * 1.16, 0.06, 0.012], [s * 1.2, 0, 0.016], [s * 1.2, -0.06, 0.014], [s * 1.12, -0.11, 0.008]], [0.012, 0.014, 0.01, 0.001]);
  },
  Bob: (put, lock) => {
    cap(put, 0.02, HIGH_LINE);
    for (let i = 0; i < 9; i++) {
      const a = -0.92 + i * 0.23;
      lock(streaky(i), [[a * 0.5, 0.195, 0.022], [a * 0.8, 0.18, 0.033], [a, 0.145, 0.033], [a, 0.11, 0.027], [a * 0.98, 0.082 - Math.abs(a) * 0.012, 0.017]], [0.02, 0.033, 0.033, 0.03, 0.014]);
    }
    for (const s of [-1, 1]) for (const [i, a] of [1.12, 1.36].entries()) {
      lock(streaky(i), [[s * a * 0.8, 0.194, 0.022], [s * a, 0.165, 0.036], [s * a, 0.09, 0.037], [s * a, 0, 0.04], [s * a, -0.085, 0.036], [s * (a - 0.2), -0.15, 0.012]], [0.02, 0.036, 0.038, 0.038, 0.034, 0.006]);
    }
    for (let i = 0; i < 10; i++) {
      const a = 1.62 + i * 0.338;
      lock(streaky(i), [[a, 0.194, 0.022], [a, 0.165, 0.038], [a, 0.08, 0.04], [a, -0.01, 0.041], [a, -0.09, 0.03], [a, -0.15, 0.002]], [0.022, 0.044, 0.049, 0.049, 0.042, 0.012]);
    }
  },
  // Shaved at the sides, with a tall crest from the forehead over the top to the neck.
  Mohawk: put => {
    const line: Points = [[0, 0.112], [0.55, 0.108], [0.85, 0.09], [1.08, 0.045], [1.3, -0.005], [1.48, 0.036], [1.84, 0.038], [2.0, -0.01], [2.25, -0.07], [2.65, -0.095], [3.2, -0.1]];
    const thin = piece(add => cap(add, 0.0045, line));
    put('stubble', thin.geometry);
    const middle = [...[0.132, 0.144, 0.158, 0.172, 0.186, 0.195].map(y => spot(0, y, 0)), at(0, 0.2, 0), ...[0.195, 0.186, 0.172, 0.15, 0.12, 0.08, 0.04, 0, -0.045, -0.085].map(y => spot(Math.PI, y, 0))];
    const path = new THREE.CatmullRomCurve3(middle), COUNT = 21;
    for (let i = 0; i < COUNT; i++) {
      const t = i / (COUNT - 1), root = path.getPointAt(t);
      const out = at(0, root.y - 0.03, root.z).normalize(), back = at(0, 0, 1).addScaledVector(out, -out.z).normalize();
      if (out.y < 0) back.set(0, -1, 0);
      const long = 0.03 + 0.078 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12)) ** 0.8 * (1 - 0.35 * t) + (i % 2 ? 0 : 0.012);
      const step = (k: number, lean: number) => root.clone().addScaledVector(out, long * k).addScaledVector(back, long * lean);
      put(i % 3 === 1 ? 'streak' : 'hair', tube([step(-0.12, 0), step(0.35, 0.03), step(0.72, 0.13), step(1, 0.3)], [0.036, 0.033, 0.021, 0.002], { around: 10, steps: 10, flat: 0.62, up: at(1, 0, 0) }));
    }
  },
  Bun: (put, lock) => {
    cap(put, 0.013);
    for (let i = 0; i < 15; i++) {
      const a = -2.1 + i * 0.3;
      const low = hairline(a) + 0.012;
      lock(streaky(i), [[a, low, 0.004], [a * 0.98, lerp(low, 0.18, 0.4), 0.017], [a * 0.95, lerp(low, 0.18, 0.8), 0.02], [a < 0 ? a - 0.5 : a + 0.5, 0.19, 0.022]], [0.014, 0.03, 0.03, 0.02], 0.4);
    }
    put('streak', ball(0, 0.175, 0.128, 0.05, 0.02, 0.035));
    put('hair', ball(0, 0.208, 0.14, 0.066, 0.056, 0.062, 18, 12));
  },
};

export function hairPiece(style: Choice<'hair'>): Piece | undefined {
  if (style === 'Bald') return;
  if (style === 'Swept') return swept();
  const made = piece(put => STYLES[style](put, (paint, points, radii, flat = 0.5) => {
    const path = points.map(([angle, y, off]) => spot(angle, y, off));
    const middle = path[Math.floor(path.length / 2)];
    put(paint, tube(path, radii, { around: 8, steps: 12, flat, up: at(middle.x, middle.y * 0.8, middle.z).normalize() }));
  }));
  // A mohawk stands higher than any other hair.
  if (style === 'Mohawk') return made;
  // Nobody is taller than 1.71 m, and only the shortest hair is much lower.
  made.geometry.computeBoundingBox();
  const top = made.geometry.boundingBox!.max.y;
  made.geometry.scale(1, THREE.MathUtils.clamp(top, style === 'Buzz' ? 0 : 0.235, 0.25) / top, 1);
  return made;
}

export const glassesPiece = (style: Choice<'glasses'>) => (style === 'None' ? undefined : GLASSES[style]());
