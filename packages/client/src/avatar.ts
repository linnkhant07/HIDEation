import * as THREE from 'three';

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
  legs: { hip: THREE.Group; knee: THREE.Group }[];
  phase: number;
  stride: number;
  // 0 standing, 1 fully settled under a desk. Eased by poseUnderDesk.
  tuck: number;
  // The z direction of the open side of the desk it lies (or last lay) under.
  side: 1 | -1;
};

export function createAvatar(color: number): Avatar {
  const root = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color });
  const dark = new THREE.MeshStandardMaterial({ color: 0x212b22 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.31, 0.54, 4, 8), suit);
  body.position.y = 0.84;
  const head = new THREE.Group();
  head.position.y = 1.46;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.13, 0.14), dark);
  visor.position.set(0, 0, -0.21);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), suit), visor);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.36, 0.19), dark);
  pack.position.set(0, 0.95, 0.28);
  const upper = new THREE.Group();
  upper.add(body, head, pack);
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
  return { root, figure, head, upper, pack, legs, phase: 0, stride: 0, tuck: 0, side: 1 };
}

// ---------- Hiding under a desk ----------
//
// The hider lies on their side along the desk, chest toward the open side, with the knees drawn up in front and the
// boots tucked toward the seat. The head turns to look where the hider looks. Every part stays inside the desk's cavity
// (tests/desk-layout.test.ts).

// How far the torso tips back from upright, how far the hips drop toward the floor, the thigh's swing forward from
// hanging straight down, and the knee's bend back from straight.
export const DESK_POSE = { recline: 1.46, drop: 0.18, thigh: 2.65, knee: -2.9 } as const;
// Once rolled onto its side: how high the middle of the body lies, and how far the spine moves back from the open side.
const LYING = { height: 0.32, back: 0.35 };
// How far the head can turn from straight ahead. Looking further back than this, it stops here.
export const NECK_LIMIT = 1.75;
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
  if (before || avatar.tuck) setTuck(avatar, avatar.tuck, look);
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
  for (const leg of avatar.legs) {
    leg.hip.position.y = HIP_Y - drop * t;
    leg.hip.rotation.x = thigh * t;
    leg.knee.rotation.x = knee * t;
  }
  turnHead(avatar, look, t);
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

// The direction a part of the avatar faces, in world space. For tests.
export function facingOf(part: THREE.Object3D): { x: number; y: number; z: number } {
  part.updateWorldMatrix(true, false);
  const { x, y, z } = new THREE.Vector3(0, 0, -1).transformDirection(part.matrixWorld);
  return { x, y, z };
}
