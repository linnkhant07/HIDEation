import * as THREE from 'three';
import type { HeadLook } from '@hop/shared';

// The player's placeholder body: a capsule torso, a head with a visor, a backpack, and two legs that swing at the hip
// and bend at the knee. The origin is on the floor between the feet; the figure faces -z.

const HIP_Y = 0.49;
// The knee sits this far below the hip. The thigh hangs above it and the boot below.
const KNEE_DROP = 0.27;

export type Avatar = {
  root: THREE.Group;
  // Everything drawn, rolled onto its side under a desk. Name tags hang on `root` instead.
  figure: THREE.Group;
  // Head and visor, turning about the middle of the head.
  head: THREE.Group;
  upper: THREE.Group;
  pack: THREE.Mesh;
  // Folded in front of the chest, and only there under a desk: the standing figure has none.
  arms: THREE.Group;
  legs: { hip: THREE.Group; knee: THREE.Group }[];
  phase: number;
  stride: number;
  // 0 standing, 1 fully settled under a desk. Eased by poseUnderDesk.
  tuck: number;
  // The z direction of the open side of the desk it lies (or last lay) under.
  side: 1 | -1;
  // Where the standing figure's head is turned now, eased toward where the player looks.
  look: { headYaw: number; pitch: number };
};

// The torso's capsule: its radius, and the heights of its two end centres.
const TORSO = { radius: 0.31, low: 0.57, high: 1.11 };
const HEAD_Y = 1.46;

// Each arm's shoulder, elbow and hand, in the upper body's space. Lying down, -x is whichever side is toward the floor
// once setTuck has mirrored them: that hand rests on the floor below the chin, the other in front of the chest.
const ARMS = [
  [[-0.2, 1.05, -0.14], [-0.25, 0.98, -0.32], [-0.25, 1.38, -0.33]],
  [[0.2, 1.05, -0.14], [0.12, 0.84, -0.36], [-0.04, 1.14, -0.36]],
] as const;
const ARM_RADIUS = 0.05;

function createArms(suit: THREE.Material, dark: THREE.Material) {
  const arms = new THREE.Group();
  for (const points of ARMS) {
    const [shoulder, elbow, hand] = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    for (const [from, to] of [[shoulder, elbow], [elbow, hand]]) {
      const along = to.clone().sub(from);
      const part = new THREE.Mesh(new THREE.CapsuleGeometry(ARM_RADIUS, along.length(), 4, 8), suit);
      part.position.copy(from).add(to).multiplyScalar(0.5);
      part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
      arms.add(part);
    }
    const glove = new THREE.Mesh(new THREE.SphereGeometry(ARM_RADIUS + 0.01, 8, 6), dark);
    glove.position.copy(hand);
    arms.add(glove);
  }
  arms.visible = false;
  return arms;
}

export function createAvatar(color: number): Avatar {
  const root = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color });
  const dark = new THREE.MeshStandardMaterial({ color: 0x212b22 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(TORSO.radius, TORSO.high - TORSO.low, 4, 8), suit);
  body.position.y = 0.84;
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.13, 0.14), dark);
  visor.position.set(0, 0, -0.21);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), suit), visor);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.36, 0.19), dark);
  pack.position.set(0, 0.95, 0.28);
  const upper = new THREE.Group();
  const arms = createArms(suit, dark);
  upper.add(body, head, pack, arms);
  const figure = new THREE.Group();
  root.add(figure);
  const legs = [-1, 1].map(side => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.15, HIP_Y, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.32, 0.19), suit);
    thigh.position.y = -0.15;
    const knee = new THREE.Group();
    knee.position.y = -KNEE_DROP;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.29, 0.31), dark);
    boot.position.set(0, -0.36 + KNEE_DROP, -0.05);
    knee.add(boot);
    hip.add(thigh, knee);
    figure.add(hip);
    return { hip, knee };
  });
  figure.add(upper);
  return { root, figure, head, upper, pack, arms, legs, phase: 0, stride: 0, tuck: 0, side: 1, look: { headYaw: 0, pitch: 0 } };
}

// ---------- Looking around on foot ----------
//
// The head turns and nods the way the player looks. Past what a neck can do, the shoulders turn the rest of the way; the
// hips and legs keep facing where the body does.

// How far the head turns from the shoulders, in radians.
export const NECK_YAW = 80 * Math.PI / 180;

// Moves a standing avatar's head `blend` (0 to 1) of the way toward a look.
export function poseLook(avatar: Avatar, { headYaw, pitch }: HeadLook, blend: number) {
  const { look } = avatar;
  look.headYaw += (headYaw - look.headYaw) * blend;
  look.pitch += (pitch - look.pitch) * blend;
  const neck = THREE.MathUtils.clamp(look.headYaw, -NECK_YAW, NECK_YAW);
  avatar.upper.rotation.set(0, look.headYaw - neck, 0);
  avatar.head.rotation.set(-look.pitch, neck, 0, 'YXZ');
}

// In first person the player's own chest is drawn this far below and behind where others see it, so looking down shows
// the body without the camera cutting into it.
const OWN_CHEST = { down: 0.05, back: 0.12 };
export function settleOwnChest({ upper }: Avatar) {
  upper.position.set(0, -OWN_CHEST.down, OWN_CHEST.back);
}

// ---------- Hiding under a desk ----------
//
// The hider lies on their side along the desk, chest toward the open side, with the knees drawn up in front and the
// boots tucked toward the seat. The head turns to look where the hider looks. Every part stays inside the desk's cavity
// (tests/desk-layout.test.ts).

// How far the torso tips back from upright, how far the torso's hip end drops, the thigh's swing forward from
// hanging straight down, and the knee's bend back from straight.
export const DESK_POSE = { recline: 1.46, drop: 0.18, thigh: 2.8, knee: -2.9 } as const;
// Once rolled onto its side: how high the middle of the body lies, and how far the spine moves back from the open side.
const LYING = { height: 0.32, back: 0.35 };
// The furthest the head ever turns from straight ahead: just past the corners of DESK_LOOK's range,
// as seen from the slightly reclined chest. Looks are already kept within that range (deskLook); this holds while
// getting up, when the player looks freely again.
export const NECK_LIMIT = 1.45;
export type Look = Readonly<{ yaw: number; pitch: number }>;
// Seconds for the body to settle into the pose (and to get up again).
const TUCK_SECONDS = 0.3;

// Rotates the upper body about the hip line by `angle` (positive tips the head back, toward +z) and lowers it by `drop`.
function placeUpper(upper: THREE.Group, angle: number, drop: number) {
  upper.rotation.set(angle, 0, 0);
  upper.position.set(0, HIP_Y - drop - HIP_Y * Math.cos(angle), -HIP_Y * Math.sin(angle));
}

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
function turnHead(avatar: Avatar, { yaw, pitch }: Look, amount: number) {
  avatar.head.quaternion.identity();
  if (!amount) return;
  avatar.upper.updateWorldMatrix(true, false);
  avatar.upper.getWorldQuaternion(turn).invert();
  gaze.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(turn);
  const angle = gaze.angleTo(STRAIGHT);
  turn.setFromUnitVectors(STRAIGHT, gaze);
  avatar.head.quaternion.slerp(turn, amount * Math.min(1, NECK_LIMIT / Math.max(angle, 0.001)));
}

// Applies a blend between standing (0) and the full under-desk pose (1), smoothed at both ends.
export function setTuck(avatar: Avatar, tuck: number, look: Look) {
  const t = tuck * tuck * (3 - 2 * tuck);
  const { recline, drop, thigh, knee } = DESK_POSE;
  placeUpper(avatar.upper, recline * t, drop * t);
  avatar.figure.rotation.z = avatar.side * t * Math.PI / 2;
  avatar.figure.position.set(avatar.side * LYING.back * t, LYING.height * t, 0);
  // The backpack would push through the back of the desk: it folds away flat while tucked.
  avatar.pack.visible = t < 0.5;
  // The arms are there once it lies down, with the lower one always on the floor side.
  avatar.arms.visible = t >= 0.5;
  avatar.arms.scale.x = avatar.side;
  for (const leg of avatar.legs) {
    leg.hip.rotation.x = thigh * t;
    leg.knee.rotation.x = knee * t;
  }
  turnHead(avatar, look, t);
}

// Where first person sees from under a desk: the front of the drawn head, the way it faces, level with its middle as
// when standing. Looking toward the feet that point nears the torso, so it is kept clear of it.
const EYE_FORWARD = 0.24;
const EYE_CLEARANCE = 0.14;
export function eyesOf(avatar: Avatar): { x: number; y: number; z: number } {
  const ahead = facingOf(avatar.head);
  const flat = Math.hypot(ahead.x, ahead.z) || 1;
  const eyes = avatar.head.getWorldPosition(new THREE.Vector3());
  eyes.x += ahead.x / flat * EYE_FORWARD;
  eyes.z += ahead.z / flat * EYE_FORWARD;
  avatar.upper.worldToLocal(eyes);
  const spine = new THREE.Vector3(0, THREE.MathUtils.clamp(eyes.y, TORSO.low, TORSO.high), 0);
  const away = eyes.clone().sub(spine);
  const clear = TORSO.radius + EYE_CLEARANCE;
  if (away.length() < clear) eyes.copy(spine).add(away.setLength(clear));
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
  const parts = { torso: [avatar.upper.children[0]], arms: [avatar.arms], legs: avatar.legs.map(leg => leg.hip) };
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
