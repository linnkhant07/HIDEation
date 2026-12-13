import { beforeAll, expect, it } from 'vitest';
import { HUNT_FIXTURE, IDLE } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';

beforeAll(() => initializePhysics());

// Rapier's character controller sometimes lets one tick of gravity sink a body about 2 cm into the floor, most
// often over the exact centre of a floor box. A sunk body used to be unable to walk at all.
it('lifts a body that sank into the floor so it can still walk away', () => {
  const stuck: string[] = [];
  for (const y of [-0.021, -0.01, -0.003]) for (const x of [0.07, 0.24]) for (const z of [0.03, 0.07]) {
    const physics = new LobbyPhysics(HUNT_FIXTURE);
    const start = { x, y, z };
    const body = physics.addCharacter(start);
    physics.reset(body, { position: start, verticalSpeed: 0, grounded: true });
    for (let i = 0; i < 20; i++) physics.move(body, { ...IDLE, x: -1, sprint: true });
    if (body.pose.position.x > -1 || body.pose.position.y < 0) stuck.push(`${x},${y},${z}`);
    physics.dispose();
  }
  expect(stuck).toEqual([]);
});

it('keeps a body standing still over a floor box centre on top of the floor', () => {
  const physics = new LobbyPhysics(HUNT_FIXTURE);
  const body = physics.addCharacter({ x: 0, y: 0.05, z: 0 });
  let lowest = Infinity;
  for (let i = 0; i < 400; i++) {
    physics.move(body, IDLE);
    if (i > 10) lowest = Math.min(lowest, body.pose.position.y);
  }
  expect(lowest).toBeGreaterThan(0);
  physics.dispose();
});
