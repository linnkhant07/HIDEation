import { describe, expect, it } from 'vitest';
import {
  DOOR_OPEN_ANGLE, ITEM_TYPES, PANEL_THICKNESS, STORAGE_OPEN_ANGLE, TOWER_MAP, TOWER_PLANS, deskCavity, deskHidingSpot, floorY, itemType, leafPose,
  readStorageRequest, rollStorageItem, storageAction, storageFits, storageItemCenter, storagePose, storagePrompt, storageReach,
  storageSweep, storageUnit, underDrawer,
} from '@hop/shared';
import type { Box, DeskSpec, StorageSpec, Vec3 } from '@hop/shared';
import { avatarPoints, createAvatar, eyesOf, setTuck } from '../packages/client/src/avatar.js';
import { outerWindows, windowOpening } from '../packages/shared/src/tower/windows.js';

const overlap = (a: Pick<Box, 'center' | 'size'>, b: Pick<Box, 'center' | 'size'>, slack = 0) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(a.center[axis] - b.center[axis]) < (a.size[axis] + b.size[axis]) / 2 - slack);
const touch = (a: Pick<Box, 'center' | 'size'>, b: Pick<Box, 'center' | 'size'>, gap = 0.006) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(a.center[axis] - b.center[axis]) <= (a.size[axis] + b.size[axis]) / 2 + gap);
const holds = ({ center, size }: Pick<Box, 'center' | 'size'>, p: Vec3, grow = 0) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - center[axis]) <= size[axis] / 2 + grow);

describe('drawer and cabinet rules', () => {
  const unit = storageUnit({
    id: 'u', label: 'Unit', x: 0, bottom: 0, z: 0, facing: { x: 1, z: 0 }, length: 1.2, depth: 0.5, height: 0.9,
    cols: 2, rows: [1, 1], cell: (_, row) => row ? 'drawer' : 'door', frame: '#888888', handle: '#555555',
  });
  const drawer = unit.storage.find(spec => spec.kind === 'drawer')!;
  const door = unit.storage.find(spec => spec.kind === 'door')!;
  const desk = underDrawer({ id: 'd', label: 'Desk · Drawer', desk: 'desk', x: 0, z: 0.48, top: 0.76, facing: 1, color: '#8b5a2b', handle: '#5d666e' });

  it('reads only well-formed requests, which say which way the player wants it', () => {
    expect(readStorageRequest({ kind: 'toggle', storageId: 'a', open: true })).toEqual({ kind: 'toggle', storageId: 'a', open: true });
    expect(readStorageRequest({ kind: 'pickup', storageId: 'a' })).toEqual({ kind: 'pickup', storageId: 'a' });
    for (const bad of [null, {}, { kind: 'toggle', storageId: 'a' }, { kind: 'toggle', storageId: 'a', open: 1 }, { kind: 'hide', storageId: 'a' },
      { kind: 'pickup', storageId: 'x'.repeat(65) }, { kind: 'pickup', storageId: 4 }]) expect(readStorageRequest(bad)).toBeUndefined();
  });

  it('maps each press to one action and names it in the prompt', () => {
    expect(storageAction(false, true, 'item')).toBe('open');
    expect(storageAction(true, true, 'inside')).toBe('pickup');
    expect(storageAction(true, true, 'front')).toBe('close');
    expect(storageAction(true, false, 'inside')).toBe('close');
    expect(storagePrompt(drawer, false, undefined, 'front')).toMatchObject({ title: 'Open Drawer', hint: drawer.label });
    expect(storagePrompt(door, true, undefined, 'inside')).toMatchObject({ title: 'Close Cabinet', hint: `${door.label} · Empty` });
    expect(storagePrompt({ ...door, noun: 'Fridge' }, false, undefined, 'front').title).toBe('Open Fridge');
    expect(storagePrompt(desk, true, 'Envelope', 'item')).toMatchObject({ title: 'Pick Up', hint: 'Envelope' });
  });

  it('slides a drawer straight out, carrying its item, and swings a door out on its hinge', () => {
    const shut = storagePose(drawer, 0);
    const open = storagePose(drawer, 1);
    expect(open.center.x - shut.center.x).toBeCloseTo(drawer.travel);
    expect(open.center.z).toBeCloseTo(shut.center.z);
    const envelope = itemType('envelope')!.model;
    expect(storageItemCenter(drawer, envelope, 1).x - storageItemCenter(drawer, envelope, 0).x).toBeCloseTo(drawer.travel);
    // Shut, the door lies flat on the front; open, it stands out from it, its free edge well in front.
    const closed = storagePose(door, 0);
    expect(closed.center.x).toBeCloseTo(door.front.x + PANEL_THICKNESS / 2);
    const swung = storagePose(door, 1);
    expect(swung.center.x - door.front.x).toBeGreaterThan(door.panel.width * 0.4);
    expect(Math.abs(Math.abs(swung.yaw - closed.yaw) - STORAGE_OPEN_ANGLE)).toBeLessThan(1e-9);
    // The swept space holds the panel at every point of its travel.
    const sweep = storageSweep(door);
    for (let k = 0; k <= 10; k++) expect(holds(sweep, storagePose(door, k / 10).center, 1e-6)).toBe(true);
  });

  it('rolls only items that fit: nothing but an envelope fits a desk drawer', () => {
    const fitting = ITEM_TYPES.filter(item => storageFits(desk, item.model)).map(item => item.id);
    expect(fitting).toEqual(['envelope']);
    expect(ITEM_TYPES.every(item => storageFits(drawer, item.model))).toBe(true);
    for (let i = 0; i < 50; i++) {
      const rolls = [0, i / 50];
      expect(rollStorageItem(desk, 1, () => rolls.shift() ?? 0)).toBe('envelope');
    }
    expect(rollStorageItem(drawer, 0, () => 0)).toBe('');
  });
});

// Every level that has drawers and doors, and the fewest of each kind of piece it must have. 6 is the rooftop.
const LEVELS: { level: number; name: string; pieces: Record<string, number> }[] = [
  { level: 1, name: 'floor 1', pieces: { desk: 34, filing: 78, sideboard: 8, kitchen: 16, fridge: 2, cupboard: 6, bookcase: 2 } },
  { level: 2, name: 'floor 2', pieces: { desk: 66, filing: 86, sideboard: 4, kitchen: 26, fridge: 2, cupboard: 8, bookcase: 2 } },
  { level: 3, name: 'floor 3', pieces: { desk: 22, filing: 11, sideboard: 18, kitchen: 14, fridge: 2, bookcase: 21 } },
  { level: 4, name: 'floor 4', pieces: { desk: 46, filing: 8, kitchen: 10, cupboard: 2, fridge: 2, rack: 14, workbench: 8, toolchest: 4 } },
  { level: 5, name: 'floor 5', pieces: { desk: 21, filing: 8, sideboard: 2, kitchen: 42, cupboard: 2, fridge: 2, workbench: 6, vending: 1, arcade: 2 } },
  { level: 6, name: 'the rooftop', pieces: { desk: 1, cupboard: 2, comms: 4, toolchest: 4, gardenbox: 2 } },
];
const levelOf = (y: number) => Math.floor((y + 0.5) / 4) + 1;
const near = (level: number) => (box: Pick<Box, 'center' | 'size'>) => box.center.y + box.size.y / 2 > floorY(level) - 0.5 && box.center.y - box.size.y / 2 < floorY(level) + 3.6;

it('puts drawers only on the levels listed here, with unique IDs', () => {
  const storage = TOWER_MAP.storage ?? [];
  expect(new Set(storage.map(spec => spec.id)).size).toBe(storage.length);
  expect(storage.every(spec => spec.id.length <= 64)).toBe(true);
  expect([...new Set(storage.map(spec => levelOf(spec.front.y)))].sort()).toEqual(LEVELS.map(({ level }) => level));
});

describe.each(LEVELS)('drawers and cabinets on $name of the Office Building', ({ level, pieces }) => {
  const storage = (TOWER_MAP.storage ?? []).filter(spec => levelOf(spec.front.y) === level);
  // Everything to hide under. The rooftop's picnic tables are, but have no drawer.
  const hides = (TOWER_MAP.desks ?? []).filter(desk => levelOf(desk.center.y) === level);
  const desks = hides.filter(desk => !desk.id.includes('picnic'));
  const everything = [...TOWER_MAP.solids, ...TOWER_MAP.decor ?? []].filter(near(level));
  // The piece a drawer or door belongs to: its desk, or the unit its ID is numbered under.
  const pieceOf = (spec: StorageSpec) => spec.desk ?? spec.id.replace(/-\d+$/, '');
  const panel = (spec: StorageSpec, t: number): Box => {
    const { center, yaw, size } = storagePose(spec, t);
    const across = Math.abs(Math.cos(yaw)) > 0.5;
    return { id: spec.id, color: '', center, size: across ? size : { x: size.z, y: size.y, z: size.x } };
  };

  it('has a drawer under every desk, and every kind of furniture that opens', () => {
    for (const desk of desks) expect(storage.filter(spec => spec.desk === desk.id), desk.id).toHaveLength(1);
    const count: Record<string, number> = {};
    for (const spec of storage) { const kind = spec.desk ? 'desk' : spec.id.split('-')[1]; count[kind] = (count[kind] ?? 0) + 1; }
    expect(count).toEqual(pieces);
  });

  it('closes every drawer and door flush against its own furniture, and gives each room for an item', () => {
    for (const spec of storage) {
      const own = everything.filter(box => box.id.startsWith(`${pieceOf(spec)}-`));
      expect(own.some(box => touch(panel(spec, 0), box)), spec.id).toBe(true);
      expect(ITEM_TYPES.some(item => storageFits(spec, item.model)), spec.id).toBe(true);
      // Within reach of someone standing in front of it.
      expect(storageReach(spec).y - spec.front.y).toBe(0);
    }
  });

  it('opens every drawer and door clear of walls, other furniture, doors and their swings, and the windows and glass entrance', () => {
    const bad: string[] = [];
    const doors = (TOWER_MAP.doors ?? []).filter(door => levelOf(door.center.y - 1) === level);
    const openings = level > TOWER_PLANS.length ? [] : outerWindows(TOWER_PLANS[level - 1]).map(window => ({ id: window.id, box: windowOpening(level, window) }));
    const others = TOWER_MAP.solids.filter(near(level));
    for (const spec of storage) {
      const sweep = storageSweep(spec);
      const piece = pieceOf(spec);
      for (const box of others) if (!box.id.startsWith(`${piece}-`) && overlap(sweep, box, 0.003)) bad.push(`${spec.id} hits ${box.id}`);
      for (const other of storage) if (other.id > spec.id && pieceOf(other) !== piece && overlap(sweep, storageSweep(other), 0.003)) bad.push(`${spec.id} meets ${other.id}`);
      for (const { id, box } of openings) if (overlap(sweep, { ...box, size: { x: box.size.x + 0.08, y: box.size.y, z: box.size.z + 0.08 } })) bad.push(`${spec.id} in window ${id}`);
      for (const door of doors) {
        // The doorway itself, a step either side of the wall.
        const alongX = Math.abs(door.leaves[0].along.x) > 0.5;
        const way = { center: door.center, size: alongX ? { x: door.width, y: 2, z: 1.2 } : { x: 1.2, y: 2, z: door.width } };
        if (overlap(sweep, way)) bad.push(`${spec.id} in doorway ${door.id}`);
        for (const leaf of door.leaves) for (let k = -12; k <= 12; k++) {
          const pose = leafPose(leaf, DOOR_OPEN_ANGLE * k / 12);
          for (let u = -0.48; u <= 0.48; u += 0.08) for (const v of [-0.45, 0, 0.45]) {
            const p = { x: pose.center.x + u * pose.size.x * Math.cos(pose.yaw), y: pose.center.y + v * pose.size.y, z: pose.center.z - u * pose.size.x * Math.sin(pose.yaw) };
            if (holds(sweep, p, -0.003)) { bad.push(`${spec.id} in the swing of ${door.id}`); break; }
          }
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('keeps every drawer and door out of the hiding places: other desks, and the space in front of a tall locker', () => {
    const bad: string[] = [];
    const lockers = (TOWER_MAP.lockers ?? []).filter(locker => locker.hideable && levelOf(locker.front.y - 1) === level);
    for (const spec of storage) {
      const sweep = storageSweep(spec);
      for (const desk of hides) if (desk.id !== spec.desk && overlap(sweep, { ...deskCavity(desk) })) bad.push(`${spec.id} under ${desk.id}`);
      for (const locker of lockers) {
        const front = { center: { x: locker.front.x, y: locker.front.y, z: locker.front.z + locker.facing * 0.5 }, size: { x: locker.opening.width, y: locker.opening.height, z: 1 } };
        if (overlap(sweep, front)) bad.push(`${spec.id} in front of ${locker.id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('keeps a desk drawer, shut and open, clear of the hider lying under it and of their view out', () => {
    const posed = (desk: DeskSpec) => {
      const avatar = createAvatar();
      const { feet, bodyYaw, lookYaw } = deskHidingSpot(desk);
      avatar.root.position.set(feet.x, feet.y, feet.z);
      avatar.root.rotation.y = bodyYaw;
      avatar.side = desk.facing;
      setTuck(avatar, 1, { yaw: lookYaw, pitch: 0 });
      return avatar;
    };
    for (const desk of desks) {
      const spec = storage.find(entry => entry.desk === desk.id)!;
      const avatar = posed(desk);
      const body = avatarPoints(avatar);
      const eyes = eyesOf(avatar);
      for (const t of [0, 0.5, 1]) {
        const box = panel(spec, t);
        // The tray behind the front reaches the opening's depth back under the desk.
        const tray = { center: { ...box.center, z: box.center.z - desk.facing * spec.opening.depth / 2 }, size: { ...box.size, z: spec.opening.depth + box.size.z } };
        for (const part of [box, tray]) {
          expect(body.filter(point => holds(part, point, 0.01)).length, `${spec.id} at ${t}`).toBe(0);
          // Above the hider's eyes and body, so it never blocks the view out level or downward.
          expect(part.center.y - part.size.y / 2, spec.id).toBeGreaterThan(Math.max(eyes.y, ...body.map(point => point.y)) + 0.02);
        }
      }
    }
  });
});
