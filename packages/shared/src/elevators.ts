import type { Box, Vec3 } from './contracts.js';

// ---------- Settings ----------

// Every timing can be changed here, or per elevator with `ElevatorSpec.timing`.
export type ElevatorTiming = Readonly<{
  maxSpeed: number; // metres per second at full speed
  acceleration: number; // metres per second squared, used both to speed up and to slow down
  doorSeconds: number; // time for the doors to open fully, and again to close
  dwellSeconds: number; // how long the doors stay open before closing by themselves
  departSeconds: number; // pause between the doors closing and the car moving off
}>;
export const ELEVATOR_TIMING: ElevatorTiming = {
  maxSpeed: 1.6, acceleration: 0.8, doorSeconds: 1.2, dwellSeconds: 3, departSeconds: 0.6,
};

// Car shape, in metres. The car is a closed box: floor, ceiling, walls, and a doorway with two sliding doors.
export const CAR_HEIGHT = 2.5;
export const CAR_WALL = 0.08;
export const CAR_DOOR_WIDTH = 1.1;
export const CAR_DOOR_HEIGHT = 2.1;
// Gap between the car front and the landing wall. Narrower than a player (0.62 m), so nobody can slip in.
export const LANDING_GAP = 0.2;
export const LANDING_WALL = 0.2;
// Gap between the car's sides or back and the shaft walls.
export const SHAFT_CLEARANCE = 0.1;

// One elevator: its car, the floors it serves, and which way its doors face.
// `x`, `z` are the centre of the car; `facing` is +1 when the doors face +z (south), -1 for -z.
export type ElevatorFloor = Readonly<{ label: string; y: number }>;
export type ElevatorSpec = Readonly<{
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  facing: 1 | -1;
  floors: readonly ElevatorFloor[];
  timing?: Partial<ElevatorTiming>;
}>;

// How long a call button lights when pressed while the doors on its floor are already fully open, so the press still
// shows it was taken. Otherwise a call button stays lit until the doors on its floor are fully open.
export const CALL_FLASH = 0.4;

export const elevatorTiming = (spec: ElevatorSpec): ElevatorTiming => ({ ...ELEVATOR_TIMING, ...spec.timing });

// ---------- State ----------

// idle: stopped, doors shut. opening / open / closing: stopped at a floor. moving: travelling to `target`.
export type ElevatorPhase = 'idle' | 'opening' | 'open' | 'closing' | 'moving';

// Everything that decides what a car does next. The server owns it; clients copy it to predict between updates.
// Calls are bit masks, one bit per floor: bit 0 = the lowest floor.
export type ElevatorState = {
  y: number; // height of the car floor
  speed: number; // signed vertical speed, metres per second
  phase: ElevatorPhase;
  door: number; // 0 shut to 1 fully open
  timer: number; // seconds left: dwell while open, or the pause before departing while idle
  direction: -1 | 0 | 1; // which way it is serving calls
  target: number; // floor it is heading to while moving, otherwise -1
  carCalls: number; // floors chosen inside the car
  hallCalls: number; // floors where someone pressed this elevator's call button
};

export const initialElevator = (spec: ElevatorSpec, floor = 0): ElevatorState => ({
  y: spec.floors[floor].y, speed: 0, phase: 'idle', door: 0, timer: 0, direction: 0, target: -1, carCalls: 0, hallCalls: 0,
});

const bit = (floor: number) => 1 << floor;
const has = (mask: number, floor: number) => (mask & bit(floor)) !== 0;
const ARRIVE = 0.001;

// The floor the car is level with, if it is stopped there; otherwise -1.
export function floorAt(spec: ElevatorSpec, state: ElevatorState): number {
  return spec.floors.findIndex(floor => Math.abs(floor.y - state.y) < ARRIVE);
}

// The floor the car is nearest to: what its floor display shows.
export function nearestFloor(spec: ElevatorSpec, y: number): number {
  let best = 0;
  spec.floors.forEach((floor, index) => { if (Math.abs(floor.y - y) < Math.abs(spec.floors[best].y - y)) best = index; });
  return best;
}

// ---------- Requests ----------

export type ElevatorRequest =
  | { kind: 'call'; elevatorId: string; floor: number } // the call button on a landing
  | { kind: 'select'; elevatorId: string; floor: number } // a floor button inside the car
  | { kind: 'open'; elevatorId: string } // the door-open button inside the car
  | { kind: 'close'; elevatorId: string }; // the door-close button inside the car

export function readElevatorRequest(value: unknown): ElevatorRequest | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('elevatorId' in value)) return;
  const { kind, elevatorId } = value as Record<string, unknown>;
  if (typeof elevatorId !== 'string' || elevatorId.length > 64) return;
  if (kind === 'open') return { kind, elevatorId };
  if (kind === 'close') return { kind, elevatorId };
  if (kind !== 'call' && kind !== 'select') return;
  const floor = (value as Record<string, unknown>).floor;
  if (typeof floor !== 'number' || !Number.isInteger(floor) || floor < 0 || floor > 30) return;
  return { kind, elevatorId, floor };
}

// Applies one button press. Returns false when the press does nothing (no power, moving doors, unknown floor).
// A call for the floor the car is already at opens or holds its doors instead of sending it away and back.
export function pressElevator(spec: ElevatorSpec, state: ElevatorState, request: ElevatorRequest, powered: boolean): boolean {
  if (!powered) return false;
  const timing = elevatorTiming(spec);
  const here = floorAt(spec, state);
  if (request.kind === 'open') {
    if (state.phase === 'moving' || here < 0) return false;
    if (state.phase === 'closing' || state.phase === 'idle') state.phase = 'opening';
    else if (state.phase === 'open') state.timer = Math.max(state.timer, timing.dwellSeconds);
    return true;
  }
  if (request.kind === 'close') {
    if (state.phase !== 'open') return false;
    state.timer = 0;
    return true;
  }
  if (request.floor >= spec.floors.length) return false;
  if (request.floor === here && state.phase !== 'moving') {
    if (state.phase === 'open') state.timer = Math.max(state.timer, timing.dwellSeconds);
    else if (state.phase !== 'opening') state.phase = 'opening';
    // The call button lights to show the press was taken: until the doors are fully open, or for CALL_FLASH if they
    // already are.
    if (request.kind === 'call') state.hallCalls |= bit(here);
    return true;
  }
  if (request.kind === 'call') state.hallCalls |= bit(request.floor);
  else state.carCalls |= bit(request.floor);
  return true;
}

// ---------- Simulation ----------

// The next floor to stop at: keep going the current way while there are calls that way, then turn round.
// While moving, a call only counts if the car can still stop for it.
function nextStop(spec: ElevatorSpec, state: ElevatorState, timing: ElevatorTiming): number {
  const calls = state.carCalls | state.hallCalls;
  if (!calls) return -1;
  const braking = state.speed * state.speed / (2 * timing.acceleration);
  const reachable = (floor: number, way: number) => {
    const ahead = (spec.floors[floor].y - state.y) * way;
    return ahead > ARRIVE && (state.phase !== 'moving' || ahead >= braking - 1e-6);
  };
  const nearest = (way: number) => {
    let best = -1;
    spec.floors.forEach((floor, index) => {
      if (!has(calls, index) || !reachable(index, way)) return;
      if (best < 0 || Math.abs(floor.y - state.y) < Math.abs(spec.floors[best].y - state.y)) best = index;
    });
    return best;
  };
  const way = state.direction || 1;
  const ahead = nearest(way);
  if (ahead >= 0) return ahead;
  if (state.phase === 'moving') return state.target;
  return nearest(-way);
}

// Advances one car by `dt` seconds. Without power nothing changes except that the car stops dead where it is:
// no snapping to a floor, no doors, no timers. With power back it carries on with exactly what it was doing.
// `blocked` is true while someone stands in the doorway; closing doors then reopen and a car never departs.
export function stepElevator(spec: ElevatorSpec, state: ElevatorState, dt: number, powered: boolean, blocked: boolean) {
  if (!powered) {
    state.speed = 0;
    return;
  }
  const timing = elevatorTiming(spec);
  const doorStep = dt / timing.doorSeconds;
  const here = floorAt(spec, state);
  switch (state.phase) {
    case 'opening':
      state.door = Math.min(1, state.door + doorStep);
      if (state.door === 1) {
        Object.assign(state, { phase: 'open', timer: timing.dwellSeconds });
        // A call button stays lit until the doors on its floor are fully open, then goes out.
        if (here >= 0) state.hallCalls &= ~bit(here);
      }
      break;
    case 'open':
      state.timer = Math.max(0, state.timer - dt);
      // A call pressed while the doors here are already fully open lights for a moment (CALL_FLASH), then goes out,
      // long before they close.
      if (here >= 0 && state.timer <= timing.dwellSeconds - CALL_FLASH) state.hallCalls &= ~bit(here);
      if (state.timer === 0 && !blocked) state.phase = 'closing';
      break;
    case 'closing':
      if (blocked) { state.phase = 'opening'; break; }
      state.door = Math.max(0, state.door - doorStep);
      if (state.door === 0) Object.assign(state, { phase: 'idle', timer: timing.departSeconds });
      break;
    case 'idle': {
      state.timer = Math.max(0, state.timer - dt);
      const calls = state.carCalls | state.hallCalls;
      if (here >= 0 && has(calls, here)) {
        // Someone is waiting right here: open up instead of leaving. The call button stays lit until the doors are open.
        state.carCalls &= ~bit(here);
        state.phase = 'opening';
        break;
      }
      if (!calls) { state.direction = 0; break; }
      if (state.timer > 0 || blocked) break;
      const target = nextStop(spec, state, timing);
      if (target < 0) break;
      Object.assign(state, {
        phase: 'moving', target, direction: Math.sign(spec.floors[target].y - state.y) as -1 | 1,
      });
      break;
    }
    case 'moving': {
      // A call on the way that the car can still stop for becomes the new target. It only ever switches to a
      // nearer floor, so the floor it is already braking for is never dropped.
      const better = nextStop(spec, state, timing);
      if (better >= 0 && Math.abs(spec.floors[better].y - state.y) < Math.abs(spec.floors[state.target].y - state.y)) {
        state.target = better;
      }
      const goal = spec.floors[state.target].y;
      const way = Math.sign(goal - state.y) || state.direction;
      const left = Math.abs(goal - state.y);
      // Speed up at `acceleration`, cruise at `maxSpeed`, and slow down at `acceleration` to stop at the floor.
      const pace = Math.min(timing.maxSpeed, Math.abs(state.speed) + timing.acceleration * dt,
        Math.sqrt(2 * timing.acceleration * left));
      const travel = Math.max(pace * dt, Math.min(left, 0.004));
      if (travel >= left) {
        // Arrived: level with the floor, stopped, doors opening, and the calls for this floor answered. The call button
        // on this floor stays lit until the doors are fully open (see 'opening').
        const arrived = state.target;
        Object.assign(state, { y: goal, speed: 0, phase: 'opening', target: -1 });
        state.carCalls &= ~bit(arrived);
        if (!(state.carCalls | (state.hallCalls & ~bit(arrived)))) state.direction = 0;
        break;
      }
      state.y += way * travel;
      state.speed = way * pace;
      break;
    }
  }
}

// ---------- Geometry ----------

// The solid parts of a car relative to its floor centre, for a car whose doors face +z.
// `door` (0 to 1) slides the two door panels apart, behind the front wall.
export function carParts(spec: ElevatorSpec, door: number): Box[] {
  const { width: w, depth: d } = spec;
  const t = CAR_WALL;
  const side = (w - CAR_DOOR_WIDTH) / 2;
  const front = d / 2 - t / 2;
  // The doors run just outside the front wall, in the gap before the landing, so when open they slide behind the
  // front wall instead of across its inside (where the buttons are).
  const panelZ = d / 2 + 0.03;
  const panel = CAR_DOOR_WIDTH / 2 + 0.02;
  const slide = door * (CAR_DOOR_WIDTH / 2);
  const part = (id: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): Box =>
    ({ id: `${spec.id}-${id}`, center: { x, y, z }, size: { x: sx, y: sy, z: sz }, color: '#9aa2ab' });
  return [
    part('floor', 0, -0.06, 0, w, 0.12, d),
    part('ceiling', 0, CAR_HEIGHT + 0.06, 0, w, 0.12, d),
    part('back', 0, CAR_HEIGHT / 2, -d / 2 + t / 2, w, CAR_HEIGHT, t),
    part('left', -(w / 2 - t / 2), CAR_HEIGHT / 2, 0, t, CAR_HEIGHT, d),
    part('right', w / 2 - t / 2, CAR_HEIGHT / 2, 0, t, CAR_HEIGHT, d),
    part('front-left', -(CAR_DOOR_WIDTH / 2 + side / 2), CAR_HEIGHT / 2, front, side, CAR_HEIGHT, t),
    part('front-right', CAR_DOOR_WIDTH / 2 + side / 2, CAR_HEIGHT / 2, front, side, CAR_HEIGHT, t),
    part('lintel', 0, (CAR_DOOR_HEIGHT + CAR_HEIGHT) / 2, front, CAR_DOOR_WIDTH, CAR_HEIGHT - CAR_DOOR_HEIGHT, t),
    part('door-left', -(CAR_DOOR_WIDTH / 4 + slide), CAR_DOOR_HEIGHT / 2, panelZ, panel, CAR_DOOR_HEIGHT, 0.04),
    part('door-right', CAR_DOOR_WIDTH / 4 + slide, CAR_DOOR_HEIGHT / 2, panelZ, panel, CAR_DOOR_HEIGHT, 0.04),
  ];
}

// The z of the landing wall's middle, and of its two sliding doors, in world coordinates.
export const landingWallZ = (spec: ElevatorSpec) => spec.z + spec.facing * (spec.depth / 2 + LANDING_GAP + LANDING_WALL / 2);

// One landing's two sliding doors, in world coordinates. They open only while the car is level with that floor.
export function landingDoors(spec: ElevatorSpec, floor: number, door: number): Box[] {
  const z = landingWallZ(spec) - spec.facing * (LANDING_WALL / 2 + 0.03);
  const y = spec.floors[floor].y + CAR_DOOR_HEIGHT / 2;
  const slide = door * (CAR_DOOR_WIDTH / 2);
  const size = { x: CAR_DOOR_WIDTH / 2 + 0.02, y: CAR_DOOR_HEIGHT, z: 0.04 };
  return [-1, 1].map(side => ({
    id: `${spec.id}-landing-${floor}-${side < 0 ? 'left' : 'right'}`,
    center: { x: spec.x + side * (CAR_DOOR_WIDTH / 4 + slide), y, z },
    size,
    color: '#b8bec6',
  }));
}

// Moves a car-relative box (built facing +z) to the car's place in the world.
export function placeCarPart(spec: ElevatorSpec, y: number, part: Box): Box {
  return {
    ...part,
    center: { x: spec.x + part.center.x, y: y + part.center.y, z: spec.z + spec.facing * part.center.z },
  };
}

// The static shaft around a car: back, sides, a roof, a pit floor, and on each floor a landing wall with a doorway.
// `bottom` is the bottom of the pit and `top` the underside of the roof.
export function elevatorShaft(spec: ElevatorSpec, bottom: number, top: number, color = '#7c838c'): Box[] {
  const inner = { x: spec.width / 2 + SHAFT_CLEARANCE, z: spec.depth / 2 + SHAFT_CLEARANCE };
  const t = 0.2;
  const height = top - bottom;
  const middle = bottom + height / 2;
  const box = (id: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): Box =>
    ({ id: `${spec.id}-shaft-${id}`, center: { x, y, z }, size: { x: sx, y: sy, z: sz }, color });
  const backZ = spec.z - spec.facing * (inner.z + t / 2);
  const wallZ = landingWallZ(spec);
  const sideDepth = Math.abs(wallZ - backZ) + t;
  const sideZ = (wallZ + backZ) / 2;
  const boxes = [
    box('back', spec.x, middle, backZ, inner.x * 2 + 2 * t, height, t),
    box('left', spec.x - inner.x - t / 2, middle, sideZ, t, height, sideDepth),
    box('right', spec.x + inner.x + t / 2, middle, sideZ, t, height, sideDepth),
    box('pit', spec.x, bottom - 0.1, sideZ, inner.x * 2 + 2 * t, 0.2, sideDepth),
    box('roof', spec.x, top + 0.1, sideZ, inner.x * 2 + 2 * t, 0.2, sideDepth),
  ];
  // Landing walls: from each floor up to the next (the last one up to the roof), with a doorway at the bottom.
  const width = inner.x * 2 + 2 * t;
  const side = (width - CAR_DOOR_WIDTH) / 2;
  spec.floors.forEach((floor, index) => {
    const from = index === 0 ? bottom : floor.y;
    const to = spec.floors[index + 1]?.y ?? top;
    const h = to - from;
    boxes.push(
      box(`landing-${index}-left`, spec.x - (CAR_DOOR_WIDTH / 2 + side / 2), from + h / 2, wallZ, side, h, LANDING_WALL),
      box(`landing-${index}-right`, spec.x + (CAR_DOOR_WIDTH / 2 + side / 2), from + h / 2, wallZ, side, h, LANDING_WALL),
      box(`landing-${index}-lintel`, spec.x, (floor.y + CAR_DOOR_HEIGHT + to) / 2, wallZ, CAR_DOOR_WIDTH,
        to - floor.y - CAR_DOOR_HEIGHT, LANDING_WALL),
    );
    if (index === 0 && floor.y > bottom) {
      boxes.push(box(`landing-${index}-sill`, spec.x, (bottom + floor.y) / 2, wallZ, CAR_DOOR_WIDTH, floor.y - bottom, LANDING_WALL));
    }
  });
  return boxes;
}

// ---------- Who is where ----------

// True when a body standing at `feet` is inside the car (on its floor, within its walls).
export function insideCar(spec: ElevatorSpec, carY: number, feet: Vec3): boolean {
  const halfX = spec.width / 2 - CAR_WALL;
  const halfZ = spec.depth / 2 - CAR_WALL;
  return Math.abs(feet.x - spec.x) < halfX && Math.abs(feet.z - spec.z) < halfZ &&
    feet.y > carY - 0.3 && feet.y < carY + 1.2;
}

// True when a body at `feet` stands in the doorway between car and landing, where closing doors would hit it.
export function inDoorway(spec: ElevatorSpec, carY: number, feet: Vec3, radius = 0.32): boolean {
  const frontInside = spec.z + spec.facing * (spec.depth / 2 - CAR_WALL - 0.08);
  const landingOutside = landingWallZ(spec) + spec.facing * (LANDING_WALL / 2);
  const [near, far] = [frontInside, landingOutside].sort((a, b) => a - b);
  return Math.abs(feet.x - spec.x) < CAR_DOOR_WIDTH / 2 + radius &&
    feet.z > near - radius && feet.z < far + radius &&
    feet.y > carY - 0.3 && feet.y < carY + CAR_DOOR_HEIGHT;
}

// Where a landing's call button sits: on the landing wall beside the doorway, facing the lobby.
export function callButtonAt(spec: ElevatorSpec, floor: number): Vec3 {
  return {
    x: spec.x + (CAR_DOOR_WIDTH / 2 + 0.3),
    y: spec.floors[floor].y + 1.15,
    z: landingWallZ(spec) + spec.facing * (LANDING_WALL / 2 + 0.02),
  };
}

// The buttons inside a car: one per floor, plus Open Doors and Close Doors. They sit on the inside of the front
// wall beside the doorway, facing the back of the car, and are pressed by looking at one and using it.
export type CarButton = Readonly<{
  id: string;
  request: { kind: 'select'; floor: number } | { kind: 'open' } | { kind: 'close' };
  position: Vec3;
}>;
// How big each button's aim area is (a square, in metres).
export const CAR_BUTTON_SIZE = 0.1;
const BUTTONS_PER_COLUMN = 8;

export function carButtons(spec: ElevatorSpec, carY: number): CarButton[] {
  const x = spec.x + CAR_DOOR_WIDTH / 2 + (spec.width - CAR_DOOR_WIDTH) / 4;
  const z = spec.z + spec.facing * (spec.depth / 2 - CAR_WALL - 0.015);
  const columns = Math.ceil(spec.floors.length / BUTTONS_PER_COLUMN);
  const floors = spec.floors.map((_, floor): CarButton => {
    const column = Math.floor(floor / BUTTONS_PER_COLUMN);
    return {
      id: `${spec.id}:floor-${floor}`, request: { kind: 'select', floor },
      position: { x: x + (column - (columns - 1) / 2) * 0.13, y: carY + 1.02 + (floor % BUTTONS_PER_COLUMN) * 0.14, z },
    };
  });
  return [
    ...floors,
    { id: `${spec.id}:open`, request: { kind: 'open' }, position: { x: x - 0.075, y: carY + 0.84, z } },
    { id: `${spec.id}:close`, request: { kind: 'close' }, position: { x: x + 0.075, y: carY + 0.84, z } },
  ];
}

// What a prompt says for an elevator button, and whether pressing it does anything. Nothing at all without power.
export type ElevatorLabel = Readonly<{ title: string; usable: boolean }>;

export function callButtonLabel(state: ElevatorState, floor: number, powered: boolean): ElevatorLabel | undefined {
  if (!powered) return;
  return state.hallCalls & bit(floor) ? { title: 'Elevator Called', usable: false } : { title: 'Call Elevator', usable: true };
}

export function carButtonLabel(spec: ElevatorSpec, state: ElevatorState, button: CarButton, powered: boolean): ElevatorLabel | undefined {
  if (!powered) return;
  const { request } = button;
  if (request.kind === 'open') {
    return state.phase === 'moving' || floorAt(spec, state) < 0 ? undefined : { title: 'Open Doors', usable: true };
  }
  if (request.kind === 'close') return state.phase === 'open' ? { title: 'Close Doors', usable: true } : undefined;
  const label = spec.floors[request.floor].label;
  return state.carCalls & bit(request.floor)
    ? { title: `Floor ${label} Selected`, usable: false }
    : { title: `Select Floor ${label}`, usable: true };
}

// What a floor display shows: the floor and the way the car is heading, or OUT OF SERVICE without power.
export function elevatorDisplay(spec: ElevatorSpec, state: ElevatorState, powered: boolean): string {
  if (!powered) return 'OUT OF SERVICE';
  const label = spec.floors[nearestFloor(spec, state.y)].label;
  const arrow = state.phase === 'moving' ? (state.direction > 0 ? ' ▲' : ' ▼') : '';
  return `${label}${arrow}`;
}
