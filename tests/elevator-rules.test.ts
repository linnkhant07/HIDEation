import { describe, expect, it } from 'vitest';
import {
  ELEVATOR_TIMING, elevatorDisplay, floorAt, initialElevator, pressElevator, readElevatorRequest, stepElevator,
} from '@hop/shared';
import type { ElevatorSpec, ElevatorState } from '@hop/shared';

const DT = 1 / 30;
const SPEC: ElevatorSpec = {
  id: 'lift', label: 'Test Elevator', x: 0, z: 0, width: 2.2, depth: 2.2, facing: 1,
  floors: [{ label: '1', y: 0 }, { label: '2', y: 4 }, { label: '3', y: 8 }],
};

type Run = { state: ElevatorState; seconds: number; trace: ElevatorState[] };
function rig(floor = 0) {
  const run: Run = { state: initialElevator(SPEC, floor), seconds: 0, trace: [] };
  const step = (seconds: number, powered = true, blocked = false) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      stepElevator(SPEC, run.state, DT, powered, blocked);
      run.seconds += DT;
      run.trace.push({ ...run.state });
    }
  };
  // Steps until `done` holds, returning the seconds it took (or Infinity after a minute).
  const until = (done: (state: ElevatorState) => boolean, powered = true, blocked = false) => {
    const start = run.seconds;
    for (let i = 0; i < 60 * 30 && !done(run.state); i++) step(DT, powered, blocked);
    return done(run.state) ? run.seconds - start : Infinity;
  };
  const press = (kind: 'call' | 'select', floor: number, powered = true) =>
    pressElevator(SPEC, run.state, { kind, elevatorId: SPEC.id, floor }, powered);
  const button = (kind: 'open' | 'close', powered = true) => pressElevator(SPEC, run.state, { kind, elevatorId: SPEC.id }, powered);
  return { run, step, until, press, button };
}

describe('travel', () => {
  it('travels for a realistic time that grows with distance, speeding up and slowing down, and stops exactly at the floor', () => {
    const one = rig();
    one.press('select', 1);
    const oneFloor = one.until(state => state.phase === 'opening');
    const two = rig();
    two.press('select', 2);
    const twoFloors = two.until(state => state.phase === 'opening');
    // About 4.5 s for one floor and 7 s for two, plus the short pause before departing.
    expect(oneFloor).toBeGreaterThan(4);
    expect(oneFloor).toBeLessThan(6);
    expect(twoFloors).toBeGreaterThan(oneFloor + 2);
    expect(twoFloors).toBeLessThan(9);
    expect(one.run.state.y).toBe(4);
    expect(two.run.state.y).toBe(8);
    // Never faster than the top speed, and the speed changes gradually: no jumps bigger than a slow walk's
    // worth (the very last few centimetres settle onto the floor).
    const speeds = two.run.trace.map(state => Math.abs(state.speed));
    expect(Math.max(...speeds)).toBeLessThanOrEqual(ELEVATOR_TIMING.maxSpeed + 1e-9);
    for (let i = 1; i < speeds.length; i++) expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThanOrEqual(0.15);
    // Position never jumps by more than one tick at top speed: no teleporting.
    const ys = two.run.trace.map(state => state.y);
    for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i] - ys[i - 1])).toBeLessThanOrEqual(ELEVATOR_TIMING.maxSpeed * DT + 1e-9);
  });

  it('keeps its doors shut the whole time it moves and only opens level with a floor', () => {
    const t = rig();
    t.press('call', 2);
    t.until(state => state.phase === 'open');
    for (const state of t.run.trace) {
      if (state.phase === 'moving') expect(state.door).toBe(0);
      if (state.door > 0) expect([0, 4, 8]).toContain(state.y);
    }
    expect(floorAt(SPEC, t.run.state)).toBe(2);
    expect(t.run.state.door).toBe(1);
  });

  it('opens instead of travelling when called to the floor it is already on', () => {
    const t = rig(1);
    t.press('call', 1);
    t.step(2);
    expect(t.run.state.y).toBe(4);
    expect(t.run.trace.every(state => state.y === 4)).toBe(true);
    expect(t.run.state.phase).toBe('open');
    // Pressing again while open just keeps the doors open longer.
    t.step(2);
    t.press('call', 1);
    expect(t.run.state.timer).toBeCloseTo(ELEVATOR_TIMING.dwellSeconds);
    expect(t.run.state.y).toBe(4);
  });

  it('closes its doors, waits, then leaves when called from another floor, and opens on arrival', () => {
    const t = rig(2);
    t.press('call', 2);
    t.until(state => state.phase === 'open');
    t.press('call', 0);
    const closeAt = t.until(state => state.phase === 'closing');
    expect(closeAt).toBeGreaterThan(ELEVATOR_TIMING.dwellSeconds - 0.5);
    t.until(state => state.phase === 'moving');
    expect(t.run.state.door).toBe(0);
    t.until(state => state.phase === 'open');
    expect(t.run.state.y).toBe(0);
    expect(t.run.state.hallCalls).toBe(0);
  });
});

describe('queue', () => {
  it('stops on the way for a floor it can still brake for, and comes back for one it has already passed', () => {
    const t = rig();
    t.press('select', 2);
    t.until(state => state.phase === 'moving');
    t.step(0.5);
    // Floor 2 is still far enough ahead: stop there first, then carry on to 3.
    t.press('call', 1);
    t.until(state => state.phase === 'opening');
    expect(t.run.state.y).toBe(4);
    t.until(state => state.phase === 'opening' && state.y === 8);
    expect(t.run.state.y).toBe(8);

    // Going down from 3 to 1, past floor 2: a call for 2 that comes too late is served after.
    const late = rig(2);
    late.press('select', 0);
    late.until(state => state.phase === 'moving');
    late.until(state => state.y < 4.3);
    late.press('call', 1);
    late.until(state => state.phase === 'opening');
    expect(late.run.state.y).toBe(0);
    late.until(state => state.phase === 'opening' && state.y === 4);
    expect(late.run.state.y).toBe(4);
  });

  it('serves several riders’ floors in one sweep without bouncing between them', () => {
    const t = rig();
    t.press('select', 2);
    t.press('select', 1);
    t.until(state => state.phase === 'opening');
    expect(t.run.state.y).toBe(4);
    t.until(state => state.phase === 'opening' && state.y !== 4);
    expect(t.run.state.y).toBe(8);
    // Every move went upward: one sweep.
    for (let i = 1; i < t.run.trace.length; i++) expect(t.run.trace[i].y).toBeGreaterThanOrEqual(t.run.trace[i - 1].y);
    expect(t.run.state.carCalls).toBe(0);
  });

  it('runs the door buttons only while stopped at a floor', () => {
    const t = rig();
    expect(t.button('close')).toBe(false);
    expect(t.button('open')).toBe(true);
    t.until(state => state.phase === 'open');
    expect(t.button('close')).toBe(true);
    t.step(DT * 2);
    expect(t.run.state.phase).toBe('closing');
    expect(t.button('open')).toBe(true);
    expect(t.run.state.phase).toBe('opening');
    t.until(state => state.phase === 'open');
    t.press('select', 2);
    t.until(state => state.phase === 'moving');
    expect(t.button('open')).toBe(false);
    expect(t.button('close')).toBe(false);
    expect(t.run.state.door).toBe(0);
  });
});

describe('door safety', () => {
  it('reopens closing doors and never departs while someone stands in the doorway', () => {
    const t = rig();
    t.press('call', 0);
    t.until(state => state.phase === 'open');
    t.press('select', 2);
    t.until(state => state.phase === 'closing');
    t.step(0.2);
    // Someone steps into the doorway: the doors go back open and stay open while they are there.
    t.step(DT, true, true);
    expect(t.run.state.phase).toBe('opening');
    t.step(8, true, true);
    expect(t.run.state.phase).toBe('open');
    expect(t.run.state.y).toBe(0);
    // They step clear: the doors close and the car leaves.
    t.until(state => state.phase === 'moving');
    expect(t.run.state.door).toBe(0);
  });
});

describe('blackout', () => {
  it('stops dead between floors, keeps its doors shut and its calls, refuses buttons, then finishes the trip', () => {
    const t = rig();
    t.press('select', 2);
    t.until(state => state.y > 2);
    const stoppedAt = t.run.state.y;
    // Power fails: stopped at once, exactly where it was.
    t.step(DT, false);
    expect(t.run.state.speed).toBe(0);
    expect(t.run.state.y).toBe(stoppedAt);
    t.step(5, false);
    expect(t.run.state.y).toBe(stoppedAt);
    expect(t.run.state.door).toBe(0);
    expect(t.run.state.phase).toBe('moving');
    expect(t.press('call', 0, false)).toBe(false);
    expect(t.press('select', 1, false)).toBe(false);
    expect(t.button('open', false)).toBe(false);
    expect(t.run.state.carCalls).toBe(1 << 2);
    expect(elevatorDisplay(SPEC, t.run.state, false)).toBe('OUT OF SERVICE');
    // Power back: it speeds up again from rest (no jump) and goes on to floor 3 by itself.
    const before = t.run.state.y;
    t.step(DT);
    expect(t.run.state.y - before).toBeLessThan(0.05);
    t.until(state => state.phase === 'open');
    expect(t.run.state.y).toBe(8);
    expect(elevatorDisplay(SPEC, t.run.state, true)).toBe('3');
  });

  for (const phase of ['opening', 'open', 'closing'] as const) {
    it(`freezes its doors while ${phase} and carries on from there when power returns`, () => {
      const t = rig();
      t.press('call', 0);
      if (phase === 'closing') { t.until(state => state.phase === 'open'); t.button('close'); }
      t.until(state => state.phase === phase);
      t.step(0.3);
      const frozen = { ...t.run.state };
      t.step(6, false);
      expect(t.run.state).toEqual(frozen);
      t.step(DT);
      expect(t.run.state.phase === frozen.phase || t.run.state.door !== frozen.door).toBe(true);
      // Power back: the normal cycle finishes and the car is fully usable again.
      t.until(state => state.phase === 'idle' && state.door === 0);
      t.press('select', 1);
      t.until(state => state.phase === 'open');
      expect(t.run.state.y).toBe(4);
    });
  }
});

it('reads only well-formed elevator requests', () => {
  expect(readElevatorRequest({ kind: 'call', elevatorId: 'lift', floor: 2 })).toEqual({ kind: 'call', elevatorId: 'lift', floor: 2 });
  expect(readElevatorRequest({ kind: 'close', elevatorId: 'lift' })).toEqual({ kind: 'close', elevatorId: 'lift' });
  for (const bad of [{ kind: 'call', elevatorId: 'lift', floor: 1.5 }, { kind: 'call', elevatorId: 'lift', floor: -1 },
    { kind: 'select', elevatorId: 'lift' }, { kind: 'teleport', elevatorId: 'lift', floor: 1 }, { kind: 'open' },
    { kind: 'call', elevatorId: 'x'.repeat(65), floor: 0 }, null]) {
    expect(readElevatorRequest(bad)).toBeUndefined();
  }
  // A floor the elevator does not serve does nothing.
  const state = initialElevator(SPEC);
  expect(pressElevator(SPEC, state, { kind: 'select', elevatorId: 'lift', floor: 3 }, true)).toBe(false);
});
