import { beforeAll, describe, expect, it } from 'vitest';
import {
  IDLE, INTERACT_DISTANCE, PLAN_D, PLAN_W, TOWER_GLASS_SPAN, TOWER_MAP, TOWER_PARAPET, TOWER_ROOF_ROOMS, TOWER_ROOF_Y,
  deskBody, deskCavity, deskExitSpots, deskReach, distance, exitSpots, lockerReach,
} from '@hop/shared';
import type { Box, Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';

// The rooftop (R), above floor 5. Plan coordinates in metres: x 0 to 60 west to east, z 0 to 40 north to south.
const R = TOWER_ROOF_Y;
const { solids, decor = [], desks = [], lockers = [] } = TOWER_MAP;
const at = (x: number, y: number, z: number): Vec3 => ({ x: x - PLAN_W / 2, y, z: z - PLAN_D / 2 });
const plan = (p: Vec3): [number, number] => [p.x + PLAN_W / 2, p.z + PLAN_D / 2];
const holds = ({ center, size }: Box, p: Vec3) => (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - center[axis]) <= size[axis] / 2 + 1e-6);
const overlap = (a: Box, b: Box, slack: number) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(a.center[axis] - b.center[axis]) < (a.size[axis] + b.size[axis]) / 2 - slack);
// Everything standing on the deck, up to the roofs of its houses.
const roofSolids = solids.filter(({ center, size }) => center.y + size.y / 2 > R + 0.01 && center.y - size.y / 2 < R + 3.4);
const onDeck = (box: Box) => Math.abs(box.center.y - box.size.y / 2 - R) < 0.01;
// The edge, and how far a point is in from it.
const fromEdge = (x: number, z: number) => Math.min(x, z, PLAN_W - x, PLAN_D - z);
// The parapet, the outer walls behind the houses, and the houses themselves stand at the edge on purpose.
const edgeParts = /^(r-parapet|r-edge|f6-wall|f6-over|outer|elevator|tower-elevator)/;

// The 8 hiding areas of the approved plan, each at a spot a hider can stand.
const HIDING: Record<string, [number, number]> = {
  'H1 plant yard': [10.5, 8.4], 'H2 vents': [16.5, 18.7], 'H3 tanks': [55.8, 4.2], 'H4 shed': [7.5, 33],
  'H5 garden': [30, 36.4], 'H6 solar rows': [50.5, 30.3], 'H7 crane': [16.5, 35.3], 'H8 comms': [46, 20.9],
};

// Grid cells a player can stand in, flooded from the plaza. Low things can be stepped over and high ones walked under.
function reachable() {
  const [nx, nz, step] = [PLAN_W * 10, PLAN_D * 10, 0.1];
  const blocked = new Uint8Array(nx * nz);
  for (const { center, size } of roofSolids) {
    if (center.y + size.y / 2 < R + 0.25 || center.y - size.y / 2 > R + 1.75) continue;
    const [cx, cz, hx, hz] = [center.x + PLAN_W / 2, center.z + PLAN_D / 2, size.x / 2 + 0.32, size.z / 2 + 0.32];
    for (let z = Math.max(0, Math.ceil((cz - hz) / step - 0.5)); z < nz && (z + 0.5) * step < cz + hz; z++) {
      for (let x = Math.max(0, Math.ceil((cx - hx) / step - 0.5)); x < nx && (x + 0.5) * step < cx + hx; x++) blocked[z * nx + x] = 1;
    }
  }
  const seen = new Uint8Array(nx * nz);
  const queue = [Math.floor(22 / step) * nx + Math.floor(30 / step)];
  seen[queue[0]] = 1;
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head];
    const [x, z] = [c % nx, Math.floor(c / nx)];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x2, z2] = [x + dx, z + dz];
      const next = z2 * nx + x2;
      if (x2 < 0 || z2 < 0 || x2 >= nx || z2 >= nz || seen[next] || blocked[next]) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return (x: number, z: number) => !!seen[Math.floor(z / step) * nx + Math.floor(x / step)];
}

// Runs toward points one after another, as a player would, and fails if one is not reached.
function walk(physics: LobbyPhysics, from: Vec3, route: readonly (readonly [number, number])[]) {
  const character = physics.addCharacter(from);
  for (const [x, z] of route) {
    const goal = at(x, 0, z);
    let left = Infinity;
    for (let i = 0; i < 600 && left > 0.25; i++) {
      const { position } = character.pose;
      const [dx, dz] = [goal.x - position.x, goal.z - position.z];
      left = Math.hypot(dx, dz);
      const move: Movement = { ...IDLE, x: dx / Math.max(left, 0.01), z: dz / Math.max(left, 0.01), sprint: true };
      physics.move(character, move);
    }
    expect(left, `stuck at ${plan(character.pose.position).map(n => n.toFixed(2))} heading for ${x}, ${z}`).toBeLessThanOrEqual(0.25);
    expect(character.pose.position.y, `left the deck near ${x}, ${z}`).toBeCloseTo(R, 1);
  }
  return character.pose.position;
}

beforeAll(() => initializePhysics());

describe('the rooftop', () => {
  it('has three stair houses, a glazed lift lobby and a shed, and is otherwise open to the sky', () => {
    expect(TOWER_ROOF_ROOMS.map(room => room.id).sort()).toEqual(['east-stairs', 'main-stairs', 'roofLobby', 'roofShed', 'west-stairs']);
    // Nothing covers the deck outside the houses, the canopy, the pergola and the shelters: walk the plaza and the edges.
    const roofs = solids.filter(box => box.center.y > R + 2.2 && box.center.y < R + 4 && box.size.y < 1);
    for (const [x, z] of [[30, 22], [15, 22], [45, 20], [1.2, 30], [58.8, 30], [30, 38.8], [20, 1.2]]) {
      expect(roofs.filter(box => holds({ ...box, size: { ...box.size, y: 10 } }, at(x, box.center.y, z))).map(box => box.id), `${x}, ${z}`).toEqual([]);
    }
    expect(TOWER_MAP.sky).toEqual({ from: R });
  });

  it('closes every edge with a visible parapet or glass balustrade at least 1.1 m tall, and no invisible walls', () => {
    const outside = solids.filter(box => box.center.y + box.size.y / 2 > R && box.center.y - box.size.y / 2 < R + 2 && fromEdge(...plan(box.center)) < 0.6);
    for (let t = 0.25; t < 60; t += 0.5) for (const [x, z] of [[t, -0.3], [t, PLAN_D + 0.3], ...(t < PLAN_D ? [[-0.3, t], [PLAN_W + 0.3, t]] : [])]) {
      for (let y = R + 0.05; y < R + TOWER_PARAPET; y += 0.1) {
        const wall = outside.find(box => holds(box, at(x, y, z)));
        expect(wall?.id, `${x}, ${y}, ${z}`).toBeDefined();
      }
    }
    // Over the garden the top is glass with a steel rail on it, up to 1.2 m.
    const glass = solids.filter(box => box.id.endsWith('-glass') && box.id.startsWith('r-parapet-s'));
    expect(glass.length).toBeGreaterThan(0);
    for (const pane of glass) {
      expect(pane.look).toBe('glass');
      expect(pane.center.y + pane.size.y / 2 - R).toBeCloseTo(1.2, 6);
      expect(pane.center.x - pane.size.x / 2 + PLAN_W / 2).toBeGreaterThanOrEqual(TOWER_GLASS_SPAN[0]);
    }
    // Barriers are invisible; the roof has none.
    expect((TOWER_MAP.barriers ?? []).filter(box => box.center.y > R - 1)).toEqual([]);
  });

  it('builds nothing a player could step up onto within 1.5 m of the edge', () => {
    // A player steps up at most 0.25 m and cannot jump, so anything lower next to the edge would be a first step.
    const near = roofSolids.filter(box => onDeck(box) && !edgeParts.test(box.id) && !box.id.startsWith('r-house'));
    for (const box of near) {
      const [cx, cz] = plan(box.center);
      const [hx, hz] = [box.size.x / 2, box.size.z / 2];
      const gap = Math.min(cx - hx, cz - hz, PLAN_W - cx - hx, PLAN_D - cz - hz);
      if (gap >= 1.5) continue;
      expect(box.center.y + box.size.y / 2 - R, `${box.id} is ${gap.toFixed(2)} m from the edge`).toBeGreaterThan(1.5);
    }
  });

  it('holds a player running into every edge', () => {
    const physics = new LobbyPhysics(TOWER_MAP);
    const free = reachable();
    let tried = 0;
    for (let t = 1; t < 60; t += 2) for (const [x, z, dx, dz] of [[t, 1.2, 0, -1], [t, PLAN_D - 1.2, 0, 1], [1.2, t, -1, 0], [PLAN_W - 1.2, t, 1, 0]]) {
      // Inside a stair house the floor is open over the stairs: that is the way down, not off the roof.
      const inHouse = TOWER_ROOF_ROOMS.some(({ rect: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
      if (x > PLAN_W || z > PLAN_D || inHouse || !free(x, z)) continue;
      tried++;
      const runner = physics.addCharacter(at(x, R + 0.02, z));
      for (let i = 0; i < 90; i++) physics.move(runner, { ...IDLE, x: dx, z: dz, sprint: true });
      const [px, pz] = plan(runner.pose.position);
      expect(fromEdge(px, pz), `ran out from ${x}, ${z}`).toBeGreaterThan(0.2);
      expect(runner.pose.position.y, `fell from ${x}, ${z}`).toBeCloseTo(R, 1);
    }
    expect(tried).toBeGreaterThan(80);
    physics.dispose();
  });

  it('reaches every hiding area, exit pass spot, stair house and the lift lobby from the plaza', () => {
    const free = reachable();
    for (const [name, [x, z]] of Object.entries(HIDING)) expect(free(x, z), name).toBe(true);
    for (const spot of TOWER_MAP.itemSpawns.filter(entry => entry.position.y > R)) expect(free(...plan(spot.position)), spot.id).toBe(true);
    // Inside each stair house at the top of its stairs, and inside the lobby in front of both elevators.
    for (const [name, x, z] of [['main stairs', 37, 1], ['west stairs', 7, 19.3], ['east stairs', 53, 17.3], ['lobby left', 29.2, 4], ['lobby right', 31.8, 4]] as const) {
      expect(free(x, z), name).toBe(true);
    }
    // Most of the deck is open to run on.
    let open = 0;
    for (let x = 0.05; x < PLAN_W; x += 0.1) for (let z = 0.05; z < PLAN_D; z += 0.1) if (free(x, z)) open++;
    expect(open / (PLAN_W * PLAN_D * 100)).toBeGreaterThan(0.45);
  });

  it('lets a player run right round the roof and into the yards, the garden and the solar rows', () => {
    const physics = new LobbyPhysics(TOWER_MAP);
    // Round the edge, past every house, the tanks, the solar rows, the crane and the shed.
    const lap: [number, number][] = [
      [1.2, 1.2], [25, 1.2], [25, 12.6], [39, 12.6], [40.7, 11], [40.7, 1.2], [58.8, 1.2], [58.8, 15], [51, 15], [51, 22], [58.8, 22], [58.8, 38.8],
      [19.5, 38.8], [19.5, 36.4], [13, 36.4], [13, 27.8], [1.2, 27.8], [1.2, 24], [9, 24], [9, 17], [1.2, 17], [1.2, 1.2],
    ];
    walk(physics, at(1.2, R + 0.02, 1.2), lap);
    // From the plaza into each hiding area and back out.
    const trips: [number, number][][] = [
      [[24, 14.5], [8.2, 14.5], [8.2, 12.2], [10.5, 12.2], [10.5, 8.4], [10.5, 3.9], [15.2, 3.9], [15.2, 2], [15.2, 3.9], [17.5, 3.9], [18.5, 7.3], [21.9, 6.8], [24.5, 6.5]],
      [[17, 20], [16.5, 18.7]],
      [[41, 21], [44, 14], [58, 14], [58, 4], [55.8, 4.2], [58, 4], [58, 14], [53.5, 13], [53.5, 11]],
      [[30, 26], [30, 28.5], [25, 28.8], [24.8, 35.4], [30, 35.6], [30, 38.5]],
      [[43, 27], [43, 30.3], [50.5, 30.3], [57.5, 30.3]],
      [[16, 26], [16.5, 35.3]],
      [[46, 20.9], [50.5, 20.6], [50.5, 18.5]],
    ];
    for (const trip of trips) walk(physics, at(30, R + 0.02, 22), trip);
    physics.dispose();
  });

  it('gives the shed’s lockers and the roof’s tables room to hide, to be used and to come out of', () => {
    const free = reachable();
    const physics = new LobbyPhysics(TOWER_MAP);
    const spots = (points: readonly Vec3[]) => points.filter(p => free(...plan(p)));
    const roofDesks = desks.filter(desk => Math.abs(desk.center.y - R) < 0.01);
    expect(roofDesks.map(desk => desk.label).sort()).toEqual(['Picnic table 1', 'Picnic table 2', 'Workbench']);
    for (const desk of roofDesks) {
      const cavity = deskCavity(desk);
      for (const solid of roofSolids) if (!solid.id.startsWith(`${desk.id}-`)) expect(overlap({ ...cavity, id: '', color: '' }, solid, 0.001), `${solid.id} under ${desk.id}`).toBe(false);
      expect(deskBody(desk).length).toBeGreaterThan(0);
      const out = spots(deskExitSpots(desk));
      expect(out.length, `${desk.id} exits`).toBeGreaterThan(0);
      expect(out.some(p => distance({ ...p, y: p.y + 1 }, deskReach(desk)) <= INTERACT_DISTANCE && physics.hasLineOfSight({ ...p, y: p.y + 1.5 }, deskReach(desk))), `${desk.id} reach`).toBe(true);
    }
    // The picnic tables look like picnic tables: a bench along each side, seat height, and no desk panels.
    for (const desk of roofDesks.filter(desk => desk.label.startsWith('Picnic'))) {
      const seats = roofSolids.filter(solid => solid.id.startsWith(`${desk.id}-seat-`) && !solid.id.includes('leg'));
      expect(seats.map(seat => Math.sign(seat.center.z - desk.center.z)).sort(), desk.id).toEqual([-1, 1]);
      for (const seat of seats) expect(seat.center.y + seat.size.y / 2 - R, seat.id).toBeCloseTo(0.45, 6);
      expect(desk.parts.some(part => /left|right|modesty/.test(part)), desk.id).toBe(false);
    }
    expect(roofSolids.filter(solid => /^r-garden-bench-\w+-seat$/.test(solid.id))).toHaveLength(2);
    const roofLockers = lockers.filter(locker => locker.hideable && locker.front.y > R - 0.01 && locker.front.y < R + 3);
    expect(roofLockers.map(locker => locker.id)).toEqual(['6L01', '6L02']);
    for (const locker of roofLockers) {
      const stand = { x: locker.front.x, y: R + 1, z: locker.front.z + locker.facing * 1 };
      expect(free(...plan(stand)), `${locker.id} front`).toBe(true);
      expect(physics.hasLineOfSight(stand, lockerReach(locker)), `${locker.id} in view`).toBe(true);
      expect(spots(exitSpots(locker)).length, `${locker.id} exits`).toBeGreaterThan(0);
    }
    physics.dispose();
  });

  it('closes the top of every staircase with a wall from the stair house floor to its ceiling', () => {
    for (const stairs of ['main', 'west', 'east']) {
      const wall = solids.find(box => box.id === `stairs-${stairs}-top-wall`)!;
      expect(wall.center.y - wall.size.y / 2, stairs).toBeCloseTo(R, 6);
      expect(wall.center.y + wall.size.y / 2, stairs).toBeCloseTo(R + 3.4, 6);
      expect(TOWER_MAP.walls!.filter(finish => finish.id.startsWith(`stairs-${stairs}-top-wall`)).map(finish => finish.material)).toEqual(['stairwell', 'stairwell']);
    }
    // Each stair house's lamp hangs over the landing inside its door, not across the wall between the flights.
    for (const house of ['main-stairs', 'west-stairs', 'east-stairs']) {
      const lamp = decor.find(box => box.id === `r-house-${house}-lamp`)!;
      const spine = solids.find(box => box.id === `stairs-${house.split('-')[0]}-spine`)!;
      expect(overlap({ ...lamp, size: { ...lamp.size, y: 10 } }, spine, 0), house).toBe(false);
    }
  });

  it('tilts each row of solar panels from 0.4 m at the front up to 1.7 m at the back', () => {
    const panels = (TOWER_MAP.slopes ?? []).filter(slope => /^r-solar-\d+-panel$/.test(slope.id));
    expect(panels).toHaveLength(4);
    for (const { from, to, color } of panels) {
      expect([from.y - R, to.y - R]).toEqual([0.4, 1.7].map(n => expect.closeTo(n, 6)));
      expect(from.z).toBeGreaterThan(to.z);
      expect(color).toBeDefined();
    }
  });

  it('watches the plaza, the garden and the west side with three cameras, and leaves the yards, the shed and the solar rows unwatched', () => {
    const cameras = TOWER_MAP.depth!.cameras.filter(camera => camera.position.y > R);
    expect(cameras.map(camera => camera.label)).toEqual(['Rooftop Plaza', 'Rooftop Garden', 'Rooftop West Stairs']);
    expect(TOWER_MAP.itemSpawns.filter(spot => spot.position.y > R)).toHaveLength(2);
  });

  it('signs the edge, the yards and the way in, and lights the plaza, the canopy and the pergola', () => {
    const texts = (TOWER_MAP.signs ?? []).filter(sign => sign.position.y > R).map(sign => sign.text);
    expect(texts.filter(text => text === 'CAUTION ROOF EDGE')).toHaveLength(8);
    expect(texts).toContain('ROOFTOP');
    // R outside each stair house and on each half landing below the roof, and no FLOOR R anywhere.
    expect(texts.filter(text => text === 'R')).toHaveLength(3);
    expect(texts.filter(text => /floor/i.test(text))).toEqual([]);
    expect(texts.filter(text => text === 'AUTHORISED PERSONNEL ONLY')).toHaveLength(2);
    expect(texts).toContain('NO SMOKING');
    const glow = decor.filter(box => box.look === 'glow' && box.center.y > R);
    for (const part of ['lamp-post', 'canopy-light', 'string-lights', 'door-light']) expect(glow.some(box => box.id.includes(part)), part).toBe(true);
  });

  it('meets cleanly at every corner: hazard stripes in an L and parapet copings in one straight edge, none overlapping', () => {
    const stripes = decor.filter(box => box.id.startsWith('r-hazard-'));
    const copings = decor.filter(box => box.id.startsWith('r-parapet-') && box.id.endsWith('-coping'));
    for (const group of [stripes, copings]) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      expect(overlap(group[i], group[j], 1e-6), `${group[i].id} and ${group[j].id}`).toBe(false);
    }
    const covering = (group: readonly Box[], x: number, y: number, z: number) => group.filter(box => holds(box, at(x, y, z))).length;
    const top = R + TOWER_PARAPET + 0.025;
    for (const [x, z, sx, sz] of [[0, 0, 1, 1], [PLAN_W, 0, -1, 1], [0, PLAN_D, 1, -1], [PLAN_W, PLAN_D, -1, -1]]) {
      // The stripe's corner, and either arm of the L just beyond it, are each covered once.
      for (const [u, v] of [[0.38, 0.38], [0.38, 0.6], [0.6, 0.38]]) expect(covering(stripes, x + sx * u, R + 0.01, z + sz * v), `stripe at ${x}, ${z}`).toBe(1);
      // The coping reaches the outer corner of the parapet, overhang and all, and its two arms are one line.
      for (const [u, v] of [[-0.63, -0.63], [-0.63, 0.5], [0.5, -0.63], [0.03, 0.03]]) expect(covering(copings, x + sx * u, top, z + sz * v), `coping at ${x}, ${z}`).toBe(1);
      expect(covering(copings, x - sx * 0.66, top, z - sz * 0.3), `coping edge at ${x}, ${z}`).toBe(0);
      expect(covering(copings, x - sx * 0.3, top, z - sz * 0.66), `coping edge at ${x}, ${z}`).toBe(0);
    }
  });
});
