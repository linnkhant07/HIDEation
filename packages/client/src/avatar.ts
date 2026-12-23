import * as THREE from 'three';
import { deskHidingSpot } from '@hop/shared';
import type { DeskSpec, HeadLook, PlayerLook } from '@hop/shared';
import { SKELETON, createCharacter } from './character';
import { swing } from './bottoms';
import type { Character, Paints } from './character';
import type { Mood } from './pieces';

// Poses a player's character (character.ts): walking, running, sneaking, looking around and lying under a desk. The origin
// is on the floor between the feet; the figure faces -z. Nameplates hang on `root`; everything else drawn is in `figure`.

export type Avatar = Character & {
  phase: number;
  stride: number;
  // 0 standing, 1 fully crouched to sneak.
  crouch: number;
  // 0 standing, 1 fully settled under a desk. Eased by poseUnderDesk.
  tuck: number;
  // The z direction of the open side of the desk it lies (or last lay) under.
  side: 1 | -1;
  // Where the standing figure's head is turned now, eased toward where the player looks.
  look: { headYaw: number; pitch: number };
};

export function createAvatar(look?: PlayerLook, mood?: Mood, paints?: Paints): Avatar {
  const avatar: Avatar = {
    ...createCharacter(look, mood, paints),
    phase: 0, stride: 0, crouch: 0, tuck: 0, side: 1, look: { headYaw: 0, pitch: 0 },
  };
  poseWalk(avatar);
  return avatar;
}

// ---------- On foot ----------

// How tall a sneaking player is, as a share of standing. The camera comes down by the same share.
export const SNEAK_HEIGHT = 0.77;
// The crouch that brings the figure to that height: thighs forward, knees bent back twice as far so the feet stay under
// the hips, and the back leaning forward over them with the neck part way upright again.
const CROUCH = { thigh: 1.03, lean: 0.62, neck: 0.42, back: 0.1, elbow: 0.75 };
const RUN_STRIDE = [0.52, 0.72] as const;
// The sole's heel and toe from the ankle.
const SOLE = [[SKELETON.ankle, 0.09], [SKELETON.ankle, -0.165]] as const;
const ARM_OUT = 0.085;

// Applies the walking pose for the avatar's `phase` (radians through a pair of steps), `stride` (how far the thighs swing,
// 0 standing still) and `crouch`. The hips are set so that the lower foot is on the floor.
export function poseWalk(avatar: Avatar) {
  const { phase, stride, crouch } = avatar;
  const run = THREE.MathUtils.smoothstep(stride, ...RUN_STRIDE);
  const lean = CROUCH.lean * crouch + stride * (0.05 + 0.13 * run);
  let height = 0;
  avatar.legs.forEach(({ hip, knee, ankle }, i) => {
    const s = i ? -1 : 1;
    const swing = s * Math.sin(phase) * stride;
    // The leg coming forward bends to clear the floor.
    const lift = Math.max(0, s * Math.cos(phase)) * stride;
    hip.rotation.x = swing + lift * 0.35 + CROUCH.thigh * crouch;
    knee.rotation.x = -(lift * (1.5 + 0.7 * run) + stride * 0.12 + 2 * CROUCH.thigh * crouch);
    // Heel down in front, toes down behind.
    const pitch = 0.6 * swing - 0.5 * lift;
    ankle.rotation.x = pitch - hip.rotation.x - knee.rotation.x;
    const shin = hip.rotation.x + knee.rotation.x;
    const reach = (SKELETON.legTop - SKELETON.knee) * Math.cos(hip.rotation.x) + (SKELETON.knee - SKELETON.ankle) * Math.cos(shin);
    for (const [down, back] of SOLE) height = Math.max(height, reach + down * Math.cos(pitch) + back * Math.sin(pitch));
  });
  avatar.hips.rotation.x = 0;
  avatar.hips.position.set(0, height + SKELETON.hip - SKELETON.legTop, CROUCH.back * crouch);
  avatar.arms.forEach(({ shoulder, elbow }, i) => {
    const s = i ? -1 : 1;
    // Each arm swings against the leg on its side.
    shoulder.rotation.set(lean * 0.8 - s * Math.sin(phase) * stride * (0.75 + 0.35 * run), 0, (i ? 1 : -1) * ARM_OUT);
    elbow.rotation.x = 0.06 + stride * 0.35 + 1.15 * run + CROUCH.elbow * crouch;
  });
  swing(avatar.skirt, avatar.legs.map(({ hip }) => hip.rotation.x));
  avatar.upper.rotation.x = -lean;
  avatar.neck.rotation.x = CROUCH.neck * crouch;
}

// The head turns and nods the way the player looks. Past what a neck can do, the shoulders turn the rest of the way; the
// hips and legs keep facing where the body does.

// How far the head turns from the shoulders, in radians.
export const NECK_YAW = 80 * Math.PI / 180;

const inverse = new THREE.Quaternion();
// Where the head sits on the neck, and how far below the head's middle it nods about: the base of the skull. Looking up, the
// head tips back over it less.
const HEAD_REST = SKELETON.head - SKELETON.neck;
const NOD = { down: 0.13, up: 0.05 };

// Moves a standing avatar's head `blend` (0 to 1) of the way toward a look. Call it after poseWalk, whose lean it keeps.
export function poseLook(avatar: Avatar, { headYaw, pitch }: HeadLook, blend: number) {
  const { look, upper, neck, head } = avatar;
  look.headYaw += (headYaw - look.headYaw) * blend;
  look.pitch += (pitch - look.pitch) * blend;
  upper.rotation.y = look.headYaw - THREE.MathUtils.clamp(look.headYaw, -NECK_YAW, NECK_YAW);
  // However the back leans, the head looks exactly where the player does.
  head.rotation.set(-look.pitch, look.headYaw, 0, 'YXZ');
  head.quaternion.premultiply(inverse.copy(upper.quaternion).multiply(neck.quaternion).invert());
  // What stands up on a hood stays nearly upright however the head tips.
  if (avatar.top) avatar.top.rotation.x = look.pitch * 0.92;
  const nod = look.pitch > 0 ? NOD.down : NOD.up;
  head.position.set(0, nod, 0).applyQuaternion(head.quaternion);
  head.position.y += HEAD_REST - nod;
}

// In first person the head and neck are not drawn. A sneaking player leans forward under the camera, so their own body is
// drawn this far behind where others see it: looking down shows it, not the inside of its collar.
const OWN_CROUCH_BACK = 0.16;
export function settleOwnBody({ hips, crouch }: Avatar) {
  hips.position.z += OWN_CROUCH_BACK * crouch;
}

// ---------- Hiding under a desk ----------
//
// The hider lies on their side along the desk, chest toward the open side, with the knees drawn up in front and the
// feet tucked toward the seat. The head turns to look where the hider looks. Every part stays inside the desk's cavity
// (tests/desk-layout.test.ts).

// Lying on its side: how far the body tips back from upright before it is rolled over, the thigh's swing forward and the
// knee's bend back from straight, and the ankle.
export const DESK_POSE = { recline: 1.5, thigh: 1.7, knee: -2.3, ankle: 0.25 } as const;
// Where the hips lie once rolled over: how high, how far back from the open side, and how far along toward the head.
const LYING = { height: 0.32, back: 0.13, along: 0.22 };
// The arm toward the floor lies below the chin; the other is folded in front of the chest.
const LYING_ARMS = {
  floor: { forward: 1.25, out: 0.02, elbow: 1.55 },
  top: { forward: 0.5, out: -0.15, elbow: 1.5 },
};
// The furthest the head ever turns from straight ahead: just past the corners of DESK_LOOK's range,
// as seen from the slightly reclined chest. Looks are already kept within that range (deskLook); this holds while
// getting up, when the player looks freely again.
export const NECK_LIMIT = 1.45;
export type Look = Readonly<{ yaw: number; pitch: number }>;
// Seconds for the body to settle into the pose (and to get up again).
const TUCK_SECONDS = 0.3;

// Moves an avatar `dt` seconds toward lying under a desk with its open side toward `side`, or toward standing when there
// is none, and applies the blend. `look` is where the player looks. Returns true while the body is (at least partly)
// tucked, when the walking animation should leave it alone.
export function poseUnderDesk(avatar: Avatar, side: 1 | -1 | undefined, look: Look, dt: number): boolean {
  if (side) avatar.side = side;
  const goal = side ? 1 : 0;
  const step = dt / TUCK_SECONDS;
  const before = avatar.tuck;
  avatar.tuck = goal > avatar.tuck ? Math.min(goal, avatar.tuck + step) : Math.max(goal, avatar.tuck - step);
  if (before || avatar.tuck) {
    setTuck(avatar, avatar.tuck, look);
    avatar.look = { headYaw: 0, pitch: 0 };
  }
  return avatar.tuck > 0;
}

const STRAIGHT = new THREE.Vector3(0, 0, -1);
const gaze = new THREE.Vector3();
const turn = new THREE.Quaternion();

// Turns the head from straight ahead toward `look`, by `amount` (0 to 1), however the body lies.
function turnHead({ head, neck }: Avatar, { yaw, pitch }: Look, amount: number) {
  head.position.set(0, HEAD_REST, 0);
  head.quaternion.identity();
  if (!amount) return;
  neck.updateWorldMatrix(true, false);
  neck.getWorldQuaternion(turn).invert();
  gaze.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(turn);
  const angle = gaze.angleTo(STRAIGHT);
  turn.setFromUnitVectors(STRAIGHT, gaze);
  head.quaternion.slerp(turn, amount * Math.min(1, NECK_LIMIT / Math.max(angle, 0.001)));
}

// The body is down before `DOWN` of the way, and slides under the desk in the rest.
const DOWN = 0.6;
// Where somebody getting under a desk (or out from it) is drawn: from where they stand to in front of the desk while they
// lie down, then straight in.
export function deskSlide(at: THREE.Vector3, desk: DeskSpec, stand: THREE.Vector3Like, tuck: number) {
  const { feet } = deskHidingSpot(desk);
  at.set(feet.x, feet.y, feet.z + desk.facing * (desk.depth + 0.1));
  if (tuck < DOWN) at.lerpVectors(stand as THREE.Vector3, at, THREE.MathUtils.smoothstep(tuck, 0, DOWN * 0.7));
  else at.z = THREE.MathUtils.lerp(at.z, feet.z, THREE.MathUtils.smoothstep(tuck, DOWN, 1));
}

// Applies a blend between standing (0) and the full under-desk pose (1), smoothed at both ends.
export function setTuck(avatar: Avatar, tuck: number, look: Look) {
  const t = THREE.MathUtils.smoothstep(tuck, 0, DOWN);
  avatar.stride = avatar.crouch = 0;
  poseWalk(avatar);
  avatar.upper.rotation.set(0, 0, 0);
  avatar.hips.position.multiplyScalar(1 - t);
  avatar.hips.rotation.x = DESK_POSE.recline * t;
  avatar.figure.rotation.z = avatar.side * t * Math.PI / 2;
  avatar.figure.position.set(avatar.side * LYING.back * t, LYING.height * t, LYING.along * t);
  for (const { hip, knee, ankle } of avatar.legs) {
    hip.rotation.x = DESK_POSE.thigh * t;
    knee.rotation.x = DESK_POSE.knee * t;
    ankle.rotation.x = DESK_POSE.ankle * t;
  }
  avatar.arms.forEach(({ shoulder, elbow }, i) => {
    const s = i ? 1 : -1;
    const { forward, out, elbow: bend } = s === avatar.side ? LYING_ARMS.top : LYING_ARMS.floor;
    shoulder.rotation.set(forward * t, 0, s * THREE.MathUtils.lerp(ARM_OUT, out, t));
    elbow.rotation.x = bend * t;
  });
  turnHead(avatar, look, t);
}

// Where first person sees from under a desk: the front of the drawn head, the way it faces, level with its middle as
// when standing. Looking toward the feet that point nears the chest, so it is kept clear of it.
const EYE_FORWARD = 0.22;
// The chest as eyesOf keeps clear of it: from the hips up to the shoulders, and how far round that line.
const CHEST = { low: 0, high: 0.33, clear: 0.32 };
export function eyesOf(avatar: Avatar): { x: number; y: number; z: number } {
  const ahead = facingOf(avatar.head);
  const flat = Math.hypot(ahead.x, ahead.z) || 1;
  const eyes = avatar.head.getWorldPosition(new THREE.Vector3());
  eyes.x += ahead.x / flat * EYE_FORWARD;
  eyes.z += ahead.z / flat * EYE_FORWARD;
  avatar.upper.worldToLocal(eyes);
  const spine = new THREE.Vector3(0, THREE.MathUtils.clamp(eyes.y, CHEST.low, CHEST.high), 0);
  const away = eyes.clone().sub(spine);
  if (away.length() < CHEST.clear) eyes.copy(spine).add(away.setLength(CHEST.clear));
  const { x, y, z } = avatar.upper.localToWorld(eyes);
  return { x, y, z };
}

// Every vertex of the avatar's visible meshes, in world space, as it is posed now. For tests and checks: the posed body
// must fit wherever it is put.
export function avatarPoints(avatar: Avatar): { x: number; y: number; z: number }[] {
  avatar.root.updateMatrixWorld(true);
  const points: { x: number; y: number; z: number }[] = [];
  const vertex = new THREE.Vector3();
  avatar.root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const position = node.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      points.push({ x: vertex.x, y: vertex.y, z: vertex.z });
    }
  });
  return points;
}

// How much of a 16:10 view (0 to 1) from `eye` toward `target` each part of the avatar's own body fills, counting only
// what is in front. For tests.
export function bodyInView(avatar: Avatar, eye: THREE.Vector3Like, target: THREE.Vector3Like) {
  avatar.root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(58, 1.6, 0.05, 10);
  camera.position.copy(eye);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateMatrixWorld();
  const parts = { torso: [avatar.torso], arms: avatar.arms.map(arm => arm.shoulder), legs: avatar.legs.map(leg => leg.hip) };
  const owner = new Map<THREE.Object3D, keyof typeof parts>();
  for (const key of ['torso', 'arms', 'legs'] as const) for (const part of parts[key]) part.traverse(node => owner.set(node, key));
  const share = { torso: 0, arms: 0, legs: 0 };
  const ray = new THREE.Raycaster();
  const [columns, rows] = [40, 25];
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    ray.setFromCamera(new THREE.Vector2((2 * i + 1) / columns - 1, (2 * j + 1) / rows - 1), camera);
    const hit = ray.intersectObjects(Object.values(parts).flat(), true)[0];
    if (hit) share[owner.get(hit.object)!] += 1 / (columns * rows);
  }
  return share;
}

// The direction a part of the avatar faces, in world space. For tests.
export function facingOf(part: THREE.Object3D): { x: number; y: number; z: number } {
  part.updateWorldMatrix(true, false);
  const { x, y, z } = new THREE.Vector3(0, 0, -1).transformDirection(part.matrixWorld);
  return { x, y, z };
}
