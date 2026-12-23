import { expect, it } from 'vitest';
import { DEFAULT_LOOK, LOOK_CHOICES, OFFICE_MAP, PUNISHMENT_HATS, TOWER_MAP, DESK_LOOK, cleanLook, deskCavity, deskHidingSpot, hidingSpot, lockerCabinet } from '@hop/shared';
import type { Box, DeskSpec, PlayerLook } from '@hop/shared';
import { avatarPoints, createAvatar, deskSlide, poseLook, poseWalk, setTuck } from '../packages/client/src/avatar.js';
import type { Avatar } from '../packages/client/src/avatar.js';
import { MOST_BACK, createBodyClearance } from '../packages/client/src/body-clearance.js';

// Everything a player can wear, one thing at a time, by name.
const WORN = (['hat', 'mask', 'neckwear', 'gloves', 'wrist', 'glasses', 'inner', 'outer', 'bottoms', 'footwear', 'socks'] as const).flatMap(field =>
  LOOK_CHOICES[field].map(value => [`${field} ${value}`, { ...DEFAULT_LOOK, [field]: value } as PlayerLook] as const));
const furthest = (avatar: Avatar, axis: 'x' | 'y' | 'z', side: 1 | -1) => avatarPoints(avatar).reduce((most, point) => Math.max(most, point[axis] * side), -Infinity);
const inBox = ({ center, size }: Box, point: Box['center'], margin = 0) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(point[axis] - center[axis]) < size[axis] / 2 - margin);
// A door leaf filling a box: only the bounds of a drawn door matter.
function leafOf({ center, size }: Box) {
  const leaf = createAvatar().torso.clone();
  leaf.geometry = leaf.geometry.clone().center();
  leaf.geometry.computeBoundingBox();
  const { min, max } = leaf.geometry.boundingBox!;
  leaf.geometry.scale(size.x / (max.x - min.x), size.y / (max.y - min.y), size.z / (max.z - min.z));
  leaf.position.copy(center);
  leaf.updateMatrixWorld();
  return leaf;
}
const deskOf = (map: { desks?: readonly DeskSpec[] }) => map.desks ?? [];

it('keeps the knitted Thief mask within its budget of triangles', () => {
  let triangles = 0;
  createAvatar({ ...DEFAULT_LOOK, mask: 'Thief' }).root.traverse(node => { if (node.name === 'mask') triangles += (node as Avatar['torso']).geometry.index!.count / 3; });
  expect(triangles).toBeGreaterThan(10_000);
  expect(triangles).toBeLessThan(20_000);
}, 30_000);

it('draws every combination of the two layers of tops, and every sock with every bottom and shoe', () => {
  for (const inner of LOOK_CHOICES.inner) for (const innerSleeves of LOOK_CHOICES.innerSleeves) for (const outer of LOOK_CHOICES.outer) for (const outerSleeves of LOOK_CHOICES.outerSleeves) {
    const avatar = createAvatar({ ...DEFAULT_LOOK, inner, innerSleeves, outer, outerSleeves });
    expect(avatar.tagCloth.visible, `${inner} ${outer}`).toBe(true);
    expect(furthest(avatar, 'x', 1), `${inner} ${outer}`).toBeLessThan(0.31);
  }
  for (const bottoms of LOOK_CHOICES.bottoms) for (const socks of LOOK_CHOICES.socks) for (const footwear of LOOK_CHOICES.footwear) {
    const avatar = createAvatar({ ...DEFAULT_LOOK, bottoms, socks, footwear });
    // Feet stay on the floor whatever is on them.
    expect(furthest(avatar, 'y', -1), `${bottoms} ${socks} ${footwear}`).toBeCloseTo(0, 2);
  }
}, 30_000);

it('lets nobody choose a punishment hat', () => {
  for (const hat of Object.keys(PUNISHMENT_HATS)) expect(cleanLook({ hat })).toEqual(DEFAULT_LOOK);
});

it('fits everything worn under the tightest desks', () => {
  const desks = [...deskOf(OFFICE_MAP), ...deskOf(TOWER_MAP)];
  const tightest = new Set((['x', 'y', 'z'] as const).map(axis => desks.reduce((a, b) => (deskCavity(a).size[axis] <= deskCavity(b).size[axis] ? a : b))));
  const reach = (look: PlayerLook, desk: DeskSpec, turn: number, tilt: number) => {
    const avatar = createAvatar(look);
    const { feet, bodyYaw, lookYaw } = deskHidingSpot(desk);
    avatar.root.position.copy(feet);
    avatar.root.rotation.y = bodyYaw;
    avatar.side = desk.facing;
    setTuck(avatar, 1, { yaw: lookYaw + turn * DESK_LOOK.yaw, pitch: tilt * DESK_LOOK.pitch });
    const { center, size } = deskCavity(desk);
    return (['x', 'y', 'z'] as const).flatMap(axis => ([-1, 1] as const).map(side => ({
      way: `${axis}${side}`, open: axis === 'z' && side === desk.facing, over: furthest(avatar, axis, side) - side * center[axis] - size[axis] / 2,
    })));
  };
  const out: string[] = [];
  for (const desk of tightest) for (const turn of [-1, 0, 1]) for (const tilt of [-1, 0, 1]) {
    const plain = reach(DEFAULT_LOOK, desk, turn, tilt);
    // Clothes lie the same way wherever the head turns.
    for (const [name, look] of WORN) if (/^(hat|mask|neck|glasses)/.test(name) || (!turn && !tilt)) reach(look, desk, turn, tilt).forEach(({ way, open, over }, i) => {
      // Out through the open side a brim or a ponytail may stand, and the panels hide the last few centimetres.
      if (!open && over > Math.max(0, plain[i].over) + (way[0] === 'x' ? 0.04 : 0.02)) out.push(`${name} ${desk.id} ${turn} ${tilt} ${way}: ${(over * 100).toFixed(1)} cm, plain ${(plain[i].over * 100).toFixed(1)}`);
    });
  }
  expect(out).toEqual([]);
}, 60_000);

it('gets under a desk from the front, never through the desktop or its panels', () => {
  const desk = deskOf(OFFICE_MAP).find(entry => entry.facing === 1)!;
  const { center, size } = deskCavity(desk);
  const { bodyYaw, lookYaw } = deskHidingSpot(desk);
  const parts = OFFICE_MAP.solids.filter(box => desk.parts.includes(box.id));
  for (const from of [-0.6, 0.6]) for (const look of [DEFAULT_LOOK, { ...DEFAULT_LOOK, hat: 'Top hat' as const }]) {
    const avatar = createAvatar(look);
    const stand = { x: desk.center.x + from, y: desk.center.y, z: center.z + size.z / 2 + 0.45 };
    avatar.root.rotation.y = bodyYaw;
    avatar.side = desk.facing;
    for (let tuck = 0; tuck <= 1.0001; tuck += 0.05) {
      deskSlide(avatar.root.position, desk, stand, Math.min(1, tuck));
      setTuck(avatar, Math.min(1, tuck), { yaw: lookYaw, pitch: 0 });
      const inside = avatarPoints(avatar).filter(point => parts.some(box => inBox(box, point, 0.012)));
      expect(inside.length, `${look.hat} from ${from} at ${tuck.toFixed(2)}`).toBe(0);
    }
    expect(avatar.root.position.z).toBeCloseTo(deskHidingSpot(desk).feet.z);
  }
});

// How deep any point of an avatar is inside a box, along z.
const deep = (avatar: Avatar, box: Box, side: 1 | -1) => box.center.z * side + box.size.z / 2 - Math.min(...avatarPoints(avatar)
  .filter(({ x, y }) => Math.abs(x - box.center.x) < box.size.x / 2 && Math.abs(y - box.center.y) < box.size.y / 2).map(({ z }) => z * side));

it('draws players clear of a wall or a door they stand against, however they move and whatever they wear', () => {
  const wall: Box = { id: 'wall', center: { x: 0, y: 1.5, z: -0.33 - 0.1 }, size: { x: 6, y: 3, z: 0.2 }, color: '#fff' };
  const leaf: Box = { ...wall, id: 'door', center: { x: 0, y: 1.05, z: -0.36 }, size: { x: 1.2, y: 2.1, z: 0.06 } };
  const door = leafOf(leaf);
  for (const [clear, box] of [[createBodyClearance([wall], () => []), wall], [createBodyClearance([], () => [door]), leaf]] as const) {
    for (const [name, look] of WORN.filter(([label]) => label.startsWith('hat'))) {
      const avatar = createAvatar(look);
      // Standing or sneaking any way round, and running along it.
      for (const [stride, crouch, yaw] of [...[0, 0.7, Math.PI].flatMap(way => [[0, 0, way], [0.1, 1, way]]), [0.73, 0, Math.PI / 2]]) for (const pitch of [0, 0.7]) for (const phase of [0, 1.6, 3.1]) {
        avatar.root.rotation.y = yaw;
        Object.assign(avatar, { stride, crouch, phase });
        poseWalk(avatar);
        poseLook(avatar, { headYaw: 0, pitch }, 1);
        clear(avatar, 1);
        expect(deep(avatar, box, 1), `${name} ${box.id} ${stride} ${crouch} ${yaw} ${pitch} ${phase}`).toBeLessThan(0.05);
        expect(avatar.figure.position.length()).toBeLessThanOrEqual(MOST_BACK + 1e-6);
      }
    }
  }
  // In the open nobody is moved at all.
  const avatar = createAvatar();
  createBodyClearance([{ ...wall, center: { x: 0, y: 1.5, z: -3 } }], () => [])(avatar, 1);
  expect(avatar.figure.position.length()).toBe(0);
}, 30_000);

it('keeps a hider and everything they wear inside a locker, looking straight out or down', () => {
  const { locker, solids } = lockerCabinet({
    id: 'l', label: 'Locker', tag: '1', x: 0, frontZ: 0, facing: 1, bottom: 0, width: 0.8, height: 2, depth: 0.8, frame: '#fff', doorColor: '#fff',
  });
  expect(locker.hideable).toBe(true);
  const door = leafOf({ id: 'door', center: locker.door.center, size: { x: locker.door.width, y: locker.door.height, z: 0.03 }, color: '#fff' });
  const clear = createBodyClearance(solids, () => [door]);
  const { feet, yaw } = hidingSpot(locker);
  for (const [name, look] of WORN) for (const pitch of [0, 1.2]) {
    const avatar = createAvatar(look);
    avatar.root.position.copy(feet);
    avatar.root.rotation.y = yaw;
    poseLook(avatar, { headYaw: 0, pitch }, 1);
    // The hat is not drawn behind a shut door.
    if (avatar.hat) avatar.hat.visible = false;
    clear(avatar, 1);
    expect(furthest(avatar, 'z', 1), `${name} ${pitch}`).toBeLessThan(0.015);
    if (avatar.hat) avatar.hat.visible = true;
    // With the door open it is, below the locker's top.
    expect(furthest(avatar, 'y', 1), name).toBeLessThan(locker.front.y + locker.opening.height / 2);
  }
}, 30_000);
