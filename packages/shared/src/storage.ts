import type { Box, Vec3 } from './contracts.js';
import type { Flat } from './doors.js';
import { ITEM_TYPES, pickItemType } from './items.js';
import type { ItemModel } from './items.js';

// ---------- Drawers and cabinet doors that open (see docs/DRAWERS.md) ----------
//
// A drawer slides straight out of its furniture; a cabinet door swings out on its hinge. Either may hold one item. The
// moving parts are only drawn: nobody collides with them and they never block sight, so an open one cannot trap a
// player or block a doorway. The furniture round them (sides, back, top, boards) is solid as usual.

// Chance that a drawer or cabinet holds an item when contents are rolled. The server can override it
// (HOP_STORAGE_ITEM_CHANCE).
export const STORAGE_ITEM_CHANCE = 0.2;
// How long a drawer or door takes to open or close. The server ignores new requests on it until it has finished.
export const STORAGE_ANIMATION_MS = 300;
// How far a cabinet door swings open, in radians (100 degrees).
export const STORAGE_OPEN_ANGLE = (100 * Math.PI) / 180;
export const PANEL_THICKNESS = 0.02;

export type StorageKind = 'drawer' | 'door';
export type PanelStyle = 'louvres' | 'window';

export type StorageSpec = Readonly<{
  id: string;
  // Name shown under the prompt, such as "Admin Office Desk 3 · Drawer".
  label: string;
  kind: StorageKind;
  // What the prompt calls a door: "Cabinet" unless given ("Fridge", "Cupboard").
  noun?: string;
  // Middle of the opening, on the furniture's front face.
  front: Vec3;
  // Unit vector out of the front, along x or z.
  facing: Flat;
  // The empty space inside: width (across the front), height, depth (into the furniture).
  opening: Readonly<{ width: number; height: number; depth: number }>;
  // The drawer front or door, which sits just outside the front face, centred on `front`.
  // `style` is only how it looks: slats across it, or a dark pane with lights behind it.
  panel: Readonly<{ width: number; height: number; color: string; style?: PanelStyle }>;
  handle: string;
  // Drawer: how far it slides out. 0 for a door.
  travel: number;
  // Door: which edge holds the hinge, -1 or +1 along storageRight (to the right of a player facing the front).
  hinge: 1 | -1;
  // Where an item sits, shut: the middle of the surface it rests on. A drawer carries it out as it opens.
  rest: Vec3;
  // The desk this drawer belongs to. Aiming at it still offers hiding under that desk (H).
  desk?: string;
}>;

export type StorageAimPart = 'front' | 'inside' | 'item';
export type StorageAction = 'open' | 'close' | 'pickup';
// toggle asks for the drawer or door to be open or shut (`open`, the state wanted); pickup takes the item.
export type StorageRequest =
  | Readonly<{ kind: 'toggle'; storageId: string; open: boolean }>
  | Readonly<{ kind: 'pickup'; storageId: string }>;
// Sent privately to a player after a successful pickup, on the same 'pickup' message as lockers.
export type StoragePickup = Readonly<{ storageId: string; itemId: string }>;

export function readStorageRequest(value: unknown): StorageRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('storageId' in value)) return;
  const { kind, storageId } = value;
  if (typeof storageId !== 'string' || storageId.length > 64) return;
  if (kind === 'pickup') return { kind, storageId };
  if (kind !== 'toggle' || !('open' in value) || typeof value.open !== 'boolean') return;
  return { kind, storageId, open: value.open };
}

// To the right of a player standing in front, looking at it.
export const storageRight = (spec: Pick<StorageSpec, 'facing'>): Flat => ({ x: spec.facing.z, z: -spec.facing.x });

// The point the server and client use for reach and line-of-sight checks: just in front of the opening.
export const storageReach = (spec: StorageSpec): Vec3 =>
  ({ x: spec.front.x + spec.facing.x * 0.05, y: spec.front.y, z: spec.front.z + spec.facing.z * 0.05 });

// What E does. One press always maps to exactly one action.
export function storageAction(open: boolean, hasItem: boolean, part: StorageAimPart): StorageAction {
  if (!open) return 'open';
  if (hasItem && part !== 'front') return 'pickup';
  return 'close';
}

export const storageNoun = (spec: StorageSpec) => spec.kind === 'drawer' ? 'Drawer' : spec.noun ?? 'Cabinet';

export function storagePrompt(spec: StorageSpec, open: boolean, itemName: string | undefined, part: StorageAimPart) {
  const action = storageAction(open, !!itemName, part);
  const noun = storageNoun(spec);
  if (action === 'open') return { action, title: `Open ${noun}`, hint: spec.label };
  if (action === 'pickup') return { action, title: 'Pick Up', hint: itemName };
  return { action, title: `Close ${noun}`, hint: itemName ? spec.label : `${spec.label} · Empty` };
}

// Where the drawer front or door is when it is `t` of the way open (0 shut, 1 open): its center, turn about y (local +z
// points out of the front when shut), and size; and how far a drawer has carried what is in it.
export function storagePose(spec: StorageSpec, t: number) {
  const f = spec.facing;
  const size = { x: spec.panel.width, y: spec.panel.height, z: PANEL_THICKNESS };
  const yaw0 = Math.atan2(f.x, f.z);
  if (spec.kind === 'drawer') {
    const out = spec.travel * t;
    const reach = PANEL_THICKNESS / 2 + out;
    return {
      center: { x: spec.front.x + f.x * reach, y: spec.front.y, z: spec.front.z + f.z * reach },
      yaw: yaw0, size, carry: { x: f.x * out, y: 0, z: f.z * out },
    };
  }
  const right = storageRight(spec);
  const hinge = storageHinge(spec);
  const angle = STORAGE_OPEN_ANGLE * t;
  // From the hinge to the free edge, and from the outer face in to the panel's middle, both turned by the swing.
  const d0 = { x: -right.x * spec.hinge, z: -right.z * spec.hinge };
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const d = { x: d0.x * cos + f.x * sin, z: d0.z * cos + f.z * sin };
  const n = { x: -f.x * cos + d0.x * sin, z: -f.z * cos + d0.z * sin };
  const half = spec.panel.width / 2;
  // three.js turns (x, z) by yaw θ to (x cos θ + z sin θ, -x sin θ + z cos θ); the free edge turns toward the front.
  const sign = Math.sign(d0.z * f.x - d0.x * f.z) || 1;
  return {
    center: { x: hinge.x + d.x * half + n.x * PANEL_THICKNESS / 2, y: spec.front.y, z: hinge.z + d.z * half + n.z * PANEL_THICKNESS / 2 },
    yaw: yaw0 + sign * angle, size, carry: { x: 0, y: 0, z: 0 },
  };
}

// A door's hinge line, on its outer face at the hinge edge.
export function storageHinge(spec: StorageSpec): Vec3 {
  const right = storageRight(spec);
  const half = spec.panel.width / 2;
  return {
    x: spec.front.x + right.x * spec.hinge * half + spec.facing.x * PANEL_THICKNESS,
    y: spec.front.y,
    z: spec.front.z + right.z * spec.hinge * half + spec.facing.z * PANEL_THICKNESS,
  };
}

// Center of an item resting in the drawer or cabinet, `t` of the way open.
export function storageItemCenter(spec: StorageSpec, model: ItemModel, t = 0): Vec3 {
  const { carry } = storagePose(spec, t);
  return { x: spec.rest.x + carry.x, y: spec.rest.y + model.size.y / 2, z: spec.rest.z + carry.z };
}

// True when the item fits inside without touching its sides, back or top.
export function storageFits(spec: StorageSpec, model: ItemModel, margin = 0.01): boolean {
  const right = storageRight(spec);
  const across = Math.abs(right.x) * model.size.x + Math.abs(right.z) * model.size.z;
  const deep = Math.abs(spec.facing.x) * model.size.x + Math.abs(spec.facing.z) * model.size.z;
  const top = spec.front.y + spec.opening.height / 2;
  return spec.rest.y + model.size.y + margin <= top && across + 2 * margin <= spec.opening.width &&
    deep + 2 * margin <= spec.opening.depth;
}

// Rolls what a drawer or cabinet holds: an item type ID, or '' for nothing. Only items that fit can be rolled.
export function rollStorageItem(spec: StorageSpec, chance: number, random: () => number): string {
  const fitting = ITEM_TYPES.filter(item => storageFits(spec, item.model));
  if (!fitting.length || random() >= chance) return '';
  return pickItemType(random(), fitting).id;
}

// The space the moving part passes through while opening, as a box (doors: the square their swing stays inside). Map
// tests keep it clear of walls, doors, windows and hiding places.
export function storageSweep(spec: StorageSpec): Box {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let k = 0; k <= 20; k++) {
    const { center, yaw, size } = storagePose(spec, k / 20);
    for (const u of [-0.5, 0.5]) for (const w of [-0.5, 0.5]) {
      // Local x across the panel, local z through it, turned by yaw as three.js does.
      const [lx, lz] = [u * size.x, w * size.z];
      xs.push(center.x + lx * Math.cos(yaw) + lz * Math.sin(yaw));
      zs.push(center.z - lx * Math.sin(yaw) + lz * Math.cos(yaw));
    }
  }
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return {
    id: `${spec.id}-sweep`, color: '#000000',
    center: { x: (x0 + x1) / 2, y: spec.front.y, z: (z0 + z1) / 2 },
    size: { x: x1 - x0, y: spec.panel.height, z: z1 - z0 },
  };
}

// ---------- Building furniture with drawers and doors ----------

const BOARD = 0.025;
// Gap round each drawer front and door.
const PANEL_GAP = 0.008;

export type StorageCell = 'drawer' | 'door' | 'open';

export type StorageUnitOptions = {
  // ID of the piece. Its boards are `${id}-back` and so on; its drawers and doors `${id}-1`, `${id}-2`...
  id: string;
  // Name of the piece in prompts, such as "Admin Office Filing Cabinet 1".
  label: string;
  // Middle of the footprint, the floor (or wall bracket) it stands on, and which way its front faces.
  x: number;
  bottom: number;
  z: number;
  facing: Flat;
  // Outside size: across the front, front to back (doors and drawer fronts included), and height.
  length: number;
  depth: number;
  height: number;
  cols: number;
  // Relative heights of the rows, bottom first.
  rows: readonly number[];
  // What fills each cell. Doors hinge on the outer edge of an end column, and on the left elsewhere unless `hinge` says.
  cell: (col: number, row: number) => StorageCell;
  hinge?: (col: number, row: number) => 1 | -1;
  // A plinth under the bottom board, in the handle colour.
  plinth?: number;
  frame: string;
  panel?: string;
  handle: string;
  style?: PanelStyle;
  noun?: string;
  // Name of each opening in prompts, after the piece's name. Leave out for "Drawer 1", "Door 2"...
  name?: (n: number, kind: StorageKind) => string;
};

// Furniture with cells behind drawers and doors: back, ends, top, plinth, and a board between neighbouring cells.
// Returns its drawers and doors and the boxes to add (solid, or only drawn for things up on a wall).
export type UnitCell = Readonly<{ col: number; row: number; kind: StorageCell; floor: Vec3; width: number; height: number; depth: number }>;

export function storageUnit(o: StorageUnitOptions): { storage: StorageSpec[]; boxes: Box[]; cells: UnitCell[] } {
  const f = o.facing;
  const right = storageRight({ facing: f });
  // Local frame: u across the front (to the right), v up from the bottom, w toward the front, from the footprint's middle.
  const world = (u: number, v: number, w: number): Vec3 =>
    ({ x: o.x + right.x * u + f.x * w, y: o.bottom + v, z: o.z + right.z * u + f.z * w });
  const box = (key: string, u: number, v: number, w: number, du: number, dv: number, dw: number, color: string): Box => ({
    id: `${o.id}-${key}`, center: world(u, v, w), color,
    size: { x: Math.abs(right.x) * du + Math.abs(f.x) * dw, y: dv, z: Math.abs(right.z) * du + Math.abs(f.z) * dw },
  });
  const L = o.length;
  const D = o.depth - PANEL_THICKNESS;
  const frontW = -o.depth / 2 + D;
  const midW = -o.depth / 2 + D / 2;
  const plinth = o.plinth ?? 0;
  const boxes: Box[] = [
    box('back', 0, o.height / 2, -o.depth / 2 + BOARD / 2, L, o.height, BOARD, o.frame),
    box('left', -L / 2 + BOARD / 2, o.height / 2, midW + BOARD / 2, BOARD, o.height, D - BOARD, o.frame),
    box('right', L / 2 - BOARD / 2, o.height / 2, midW + BOARD / 2, BOARD, o.height, D - BOARD, o.frame),
    box('top', 0, o.height - BOARD / 2, midW + BOARD / 2, L - 2 * BOARD, BOARD, D - BOARD, o.frame),
    box('bottom', 0, plinth + BOARD / 2, midW + BOARD / 2, L - 2 * BOARD, BOARD, D - BOARD, o.frame),
  ];
  if (plinth > 0) boxes.push(box('plinth', 0, plinth / 2, midW, L - 2 * BOARD, plinth, D - 0.04, o.handle));
  const cw = (L - BOARD * (o.cols + 1)) / o.cols;
  const inner = o.height - plinth - BOARD * (o.rows.length + 1);
  const total = o.rows.reduce((sum, r) => sum + r, 0);
  const heights = o.rows.map(r => inner * r / total);
  const colU = (col: number) => -L / 2 + BOARD + cw / 2 + col * (cw + BOARD);
  const rowV: number[] = [];
  heights.reduce((v, h) => { rowV.push(v + h / 2); return v + h + BOARD; }, plinth + BOARD);
  for (let col = 1; col < o.cols; col++) {
    boxes.push(box(`divider-${col}`, colU(col) - cw / 2 - BOARD / 2, (plinth + o.height) / 2, midW + BOARD / 2, BOARD, o.height - plinth - 2 * BOARD, D - BOARD, o.frame));
  }
  for (let row = 1; row < heights.length; row++) {
    boxes.push(box(`shelf-${row}`, 0, rowV[row] - heights[row] / 2 - BOARD / 2, midW + BOARD / 2, L - 2 * BOARD, BOARD, D - BOARD, o.frame));
  }
  const storage: StorageSpec[] = [];
  const cells: UnitCell[] = [];
  const depth = D - BOARD;
  for (let row = 0; row < heights.length; row++) for (let col = 0; col < o.cols; col++) {
    const kind = o.cell(col, row);
    const h = heights[row];
    const floor = rowV[row] - h / 2;
    // The middle of the cell's floor, halfway back.
    cells.push({ col, row, kind, floor: world(colU(col), floor, frontW - depth / 2), width: cw, height: h, depth });
    if (kind === 'open') continue;
    const n = storage.length + 1;
    const drawer = kind === 'drawer';
    // A drawer's own floor is a centimetre up; its item rests in the middle of it.
    const restW = frontW - depth / 2;
    const hinge = o.hinge?.(col, row) ?? (col === o.cols - 1 && o.cols > 1 ? 1 : -1);
    storage.push({
      id: `${o.id}-${n}`,
      label: `${o.label} · ${o.name ? o.name(n, kind) : `${drawer ? 'Drawer' : 'Door'} ${n}`}`,
      kind, noun: o.noun, front: world(colU(col), rowV[row], frontW), facing: f,
      opening: { width: cw, height: h, depth },
      panel: { width: cw + BOARD - PANEL_GAP, height: h + BOARD - PANEL_GAP, color: o.panel ?? o.frame, ...(o.style ? { style: o.style } : {}) },
      handle: o.handle, travel: drawer ? Math.min(0.4, depth * 0.8) : 0, hinge,
      rest: world(colU(col), floor + (drawer ? 0.012 : 0), restW),
    });
  }
  return { storage, boxes, cells };
}

// The shallow drawer under a desktop. (x, z) is the middle of its front, `facing` the way out; `top` the height of the
// desktop's underside. Its tray hangs from the desktop.
export function underDrawer(o: { id: string; label: string; desk: string; x: number; z: number; top: number; facing: 1 | -1; color: string; handle: string }): StorageSpec {
  const [width, height, depth] = [0.41, 0.06, 0.4];
  return {
    id: o.id, label: o.label, kind: 'drawer', desk: o.desk,
    front: { x: o.x, y: o.top - height / 2 - 0.008, z: o.z },
    facing: { x: 0, z: o.facing },
    opening: { width, height, depth },
    panel: { width: 0.45, height: 0.075, color: o.color },
    handle: o.handle, travel: 0.32, hinge: -1,
    rest: { x: o.x, y: o.top - height - 0.008 + 0.012, z: o.z - o.facing * depth / 2 },
  };
}
