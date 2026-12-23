import * as THREE from 'three';
import { packLook } from '@hop/shared';
import type { PlayerLook } from '@hop/shared';
import { createAvatar, poseLook, poseWalk } from './avatar';
import type { Avatar } from './avatar';
import { repainting } from './character';
import { nameTexture } from './name-tag';

// The menu's own small 3D view of the player's character: caught in a flashlight on the first screen (`caught`), or on a
// plate to be dressed and turned round (`studio`). It also draws the little pictures on the choices. Nothing in it moves by
// itself, so it draws only when something changed.

export type StageView = 'caught' | 'studio';
// What a little picture shows: the height it is centred on, how much height fits in it, how far the character is turned
// from facing the viewer, how far above that height it is seen from, and how far to the wearer's right its middle is.
const SHOTS = {
  // Head and shoulders, for the round pictures in the lobby.
  lobby: { y: 1.44, height: 0.72, turn: 0.12, above: 0.2 },
  card: { y: 1.45, height: 0.486, turn: 0.12 },
  hair: { y: 1.47, height: 0.46, turn: 0.35 },
  mohawk: { y: 1.505, height: 0.56, turn: 0.6 },
  // From the side, where the bun shows.
  bun: { y: 1.47, height: 0.46, turn: 1 },
  face: { y: 1.47, height: 0.48, turn: 0 },
  cheeks: { y: 1.4, height: 0.2, turn: 0.2 },
  // From the side, where the ear shows.
  ears: { y: 1.46, height: 0.26, turn: 0.8, x: 0.19 },
  eyes: { y: 1.47, height: 0.16, turn: 0 },
  brows: { y: 1.526, height: 0.166, turn: 0 },
  lashes: { y: 1.48, height: 0.13, turn: -0.3 },
  nose: { y: 1.42, height: 0.157, turn: 0 },
  mouth: { y: 1.355, height: 0.157, turn: 0 },
  moustache: { y: 1.365, height: 0.24, turn: 0.15 },
  glasses: { y: 1.47, height: 0.47, turn: 0.25 },
  hat: { y: 1.535, height: 0.6, turn: 0.4 },
  // A tall hat, close enough to be about as big as the other hats.
  tall: { y: 1.58, height: 0.65, turn: 0.4 },
  mask: { y: 1.42, height: 0.46, turn: 0.3 },
  neckwear: { y: 1.07, height: 0.46, turn: 0.12 },
  // The left hand, seen from its own side.
  gloves: { y: 0.665, height: 0.27, turn: -0.95, x: -0.235 },
  wrist: { y: 0.71, height: 0.17, turn: -1.1, x: -0.235 },
  jacket: { y: 0.97, height: 0.64, turn: 0.3 },
  sleeve: { y: 0.93, height: 0.68, turn: 0.5 },
  trousers: { y: 0.4, height: 0.84, turn: 0.5 },
  socks: { y: 0.23, height: 0.5, turn: 0.65, above: 1.4 },
  stripes: { y: 0.24, height: 0.36, turn: 0.65, above: 1.4 },
  shoes: { y: 0.15, height: 0.42, turn: 0.65, above: 2.6 },
} as const satisfies Record<string, { y: number; height: number; turn: number; above?: number; x?: number }>;
export type Shot = keyof typeof SHOTS;
// Where the studio looks from closer by: the height it looks at, how much of the usual view it shows, how far the character
// is turned at first, and how far to the wearer's right the middle is.
const CLOSE = {
  head: { y: 1.38, part: 0.42, turn: 0.4, x: 0 },
  tall: { y: 1.52, part: 0.56, turn: 0.4, x: 0 },
  // With the head below the name box.
  chest: { y: 1.2, part: 0.64, turn: 0.35, x: 0 },
  legs: { y: 0.5, part: 0.52, turn: 0.5, x: 0 },
  feet: { y: 0.2, part: 0.36, turn: 0.6, x: 0 },
  neck: { y: 1.11, part: 0.42, turn: 0.25, x: 0 },
  hand: { y: 0.82, part: 0.42, turn: -0.75, x: -0.235 },
  wrist: { y: 0.78, part: 0.3, turn: -0.95, x: -0.235 },
} as const;
export type Close = keyof typeof CLOSE;

type Scenery = { scene: THREE.Scene; camera: THREE.PerspectiveCamera; fov: number; narrowest: number };
const STUDIO_TURN = 0.3;
// How long the studio takes to move from one view to the next, in ms.
const GLIDE = 550;
// Where the studio is seen from, and the height it looks at.
const STUDIO_EYE = { y: 1.875, z: 7.4, at: 0.675 };

function lights(scene: THREE.Scene) {
  const fill = new THREE.HemisphereLight(0xfff3d6, 0x364c4a, 2.2);
  const sun = new THREE.DirectionalLight(0xffd7a4, 2.15);
  sun.position.set(-7, 14, 10);
  scene.add(fill, sun);
  return { fill, sun };
}
const camera = (eye: [number, number, number], target: [number, number, number]) => {
  const made = new THREE.PerspectiveCamera(20, 1, 0.5, 40);
  made.position.set(...eye);
  made.lookAt(...target);
  return made;
};
const solid = (geometry: THREE.BufferGeometry, y: number, finish: THREE.MeshStandardMaterialParameters) => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial(finish));
  mesh.position.y = y;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

// A dark room with a wall close behind, and a flashlight from the left that throws a big shadow on it.
function caughtSet(): Scenery {
  const scene = new THREE.Scene();
  const { fill, sun } = lights(scene);
  fill.intensity = 0.2;
  sun.color.set('#7fa0ff');
  sun.intensity = 0.35;
  const floor = solid(new THREE.BoxGeometry(14, 0.1, 9), -0.05, { color: '#6f7682', roughness: 0.7 });
  floor.position.z = 0.6;
  const wall = solid(new THREE.BoxGeometry(14, 6, 0.1), 3, { color: '#7b8391', roughness: 0.7 });
  wall.position.z = -1.5;
  const flashlight = new THREE.SpotLight('#ffe9b8', 260, 0, 0.2, 0.32, 2);
  flashlight.position.set(-4.2, 1.7, 5.6);
  flashlight.target.position.set(0.25, 0.75, -0.3);
  flashlight.castShadow = true;
  flashlight.shadow.mapSize.set(2048, 2048);
  flashlight.shadow.normalBias = 0.02;
  scene.add(floor, wall, flashlight, flashlight.target);
  return { scene, camera: camera([0, 1.3, 7.2], [0, 0.86, 0]), fov: 18.5, narrowest: 0.8 };
}

// A round dark green plate with gold rings. What is behind it is the page's own background.
function studioSet(host: HTMLElement): Scenery {
  const tone = (name: string) => getComputedStyle(host).getPropertyValue(name).trim();
  const scene = new THREE.Scene();
  const { sun } = lights(scene);
  sun.position.set(-2.5, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  const gold = { color: '#f5c76a', emissive: '#8a5a14' };
  const disc = (top: number, bottom: number, height: number) => new THREE.CylinderGeometry(top, bottom, height, 96);
  scene.add(
    solid(disc(0.62, 0.64, 0.07), -0.035, { color: tone('--plate'), roughness: 0.55 }),
    solid(disc(0.645, 0.645, 0.022), -0.05, { ...gold, roughness: 0.55 }),
    solid(disc(0.67, 0.7, 0.07), -0.096, { color: tone('--plate-low'), roughness: 0.55 }),
    solid(new THREE.TorusGeometry(0.53, 0.006, 8, 96).rotateX(Math.PI / 2), 0.001, gold),
  );
  return { scene, camera: camera([0, STUDIO_EYE.y, STUDIO_EYE.z], [0, STUDIO_EYE.at, 0]), fov: 18.6, narrowest: 0.62 };
}

const eachMesh = (avatar: Avatar, use: (mesh: THREE.Mesh) => void) => avatar.root.traverse(node => {
  if (node instanceof THREE.Mesh) use(node);
});
// Its shapes are shared and stay; the name's picture belongs to the stage.
const letGo = (avatar?: Avatar) => {
  if (!avatar) return;
  avatar.root.removeFromParent();
  eachMesh(avatar, ({ material }) => (material as THREE.Material).dispose());
};

export function createStage(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setScissorTest(false);
  host.append(renderer.domElement);

  const sets: Partial<Record<StageView, Scenery>> = {};
  const paints = repainting();
  let wanted: { view: StageView; look: PlayerLook; key: string } | undefined;
  let close: Close | undefined;
  let shown = '';
  let actor: Avatar | undefined;
  let turn = STUDIO_TURN;
  // Where the studio is seen from now, and the view it is moving away from.
  let seen: { x: number; y: number; eye: number; part: number; turn: number } | undefined;
  let leaving: { from: NonNullable<typeof seen>; start: number } | undefined;
  let name: string | undefined;
  let tag: THREE.Texture | undefined;

  function dress() {
    if (!wanted || shown === wanted.key) return;
    const { view, look } = wanted;
    const before = actor;
    actor = createAvatar(look, view === 'caught' ? 'shocked' : 'calm', paints);
    if (view === 'caught') {
      Object.assign(actor, { crouch: 0.75, stride: 0.35, phase: 1.2 });
      poseWalk(actor);
      poseLook(actor, { headYaw: -0.95, pitch: -0.05 }, 1);
      actor.root.position.x = 0.15;
      actor.root.rotation.y = Math.PI + 0.75;
    }
    eachMesh(actor, mesh => { mesh.castShadow = mesh.receiveShadow = mesh.name !== 'lenses'; });
    (sets[view] ??= view === 'caught' ? caughtSet() : studioSet(host)).scene.add(actor.root);
    shown = wanted.key;
    letGo(before);
  }

  // ---------- Little pictures ----------

  const pictures = new Map<HTMLCanvasElement, { look: PlayerLook; shot: Shot }>();
  const picturePaints = repainting();
  const pictureScene = new THREE.Scene();
  lights(pictureScene);
  const pictureCamera = new THREE.PerspectiveCamera(5, 1, 0.5, 40);
  let model: Avatar | undefined;
  // Drawn in a corner of the stage and copied from there, before the stage itself is drawn over it in the same frame.
  function drawPicture(canvas: HTMLCanvasElement, look: PlayerLook, shot: Shot) {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    const pen = canvas.getContext('2d');
    if (!width || !height || !pen) return;
    const { y, height: tall, turn: turned, above = 0, x = 0 }: { y: number; height: number; turn: number; above?: number; x?: number } = SHOTS[shot];
    const before = model;
    model = createAvatar(look, 'calm', picturePaints);
    model.root.rotation.y = Math.PI + turned;
    pictureScene.add(model.root);
    letGo(before);
    const middle = -x * Math.cos(turned);
    pictureCamera.position.set(middle, y + above, 9);
    pictureCamera.lookAt(middle, y, 0);
    pictureCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tall / 2 / Math.hypot(9, above)));
    pictureCamera.aspect = width / height;
    pictureCamera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.render(pictureScene, pictureCamera);
    renderer.setScissorTest(false);
    const ratio = renderer.getPixelRatio();
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    pen.drawImage(renderer.domElement, 0, renderer.domElement.height - canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  }

  // ---------- Drawing ----------

  let frame = 0;
  const redraw = () => { frame ||= requestAnimationFrame(draw); };
  function draw() {
    frame = 0;
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    // As many pictures as fit in a frame, and the rest in the next ones.
    const start = performance.now();
    for (const [canvas, { look, shot }] of pictures) {
      pictures.delete(canvas);
      drawPicture(canvas, look, shot);
      if (performance.now() - start > 10) break;
    }
    // The lobby shows only pictures.
    if (!wanted) {
      if (pictures.size) redraw();
      return;
    }
    dress();
    const { scene, camera: view, fov, narrowest } = sets[wanted.view]!;
    const near = wanted.view === 'studio' && close ? CLOSE[close] : undefined;
    if (wanted.view === 'studio') {
      // All of the character, with room above for the name box, and more of it for a tall hat.
      const whole = ['Top hat', 'Party hat'].includes(wanted.look.hat) ? { y: 0.86, part: 1.24 } : { y: 0.75, part: 1.08 };
      const goal: NonNullable<typeof seen> = { x: near?.x ?? 0, y: near?.y ?? whole.y, eye: near ? near.y + 0.5 : STUDIO_EYE.y, part: near?.part ?? whole.part, turn };
      const done = leaving ? Math.min(1, (performance.now() - leaving.start) / GLIDE) : 1;
      if (leaving) {
        const [{ from }, t] = [leaving, THREE.MathUtils.smootherstep(done, 0, 1)];
        for (const key of ['x', 'y', 'eye', 'part', 'turn'] as const) goal[key] = THREE.MathUtils.lerp(from[key], goal[key], t);
      }
      if (done === 1) leaving = undefined;
      seen = goal;
      const middle = -goal.x * Math.cos(goal.turn);
      view.position.set(middle, goal.eye, STUDIO_EYE.z);
      view.lookAt(middle, goal.y, 0);
      actor!.root.rotation.y = Math.PI + goal.turn;
      const { material } = actor!.tagCloth;
      if (tag && material.map !== tag) {
        material.map = tag;
        material.needsUpdate = true;
      }
    }
    view.aspect = width / height;
    // On a narrow screen the view opens up, so that the character always fits across.
    const open = Math.max(1, narrowest / view.aspect) * (wanted.view === 'studio' ? seen!.part : 1);
    view.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * open));
    view.updateProjectionMatrix();
    renderer.setViewport(0, 0, width, height);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, view);
    if (pictures.size || leaving) redraw();
  }
  const observer = new ResizeObserver(() => {
    renderer.setSize(host.clientWidth, host.clientHeight);
    redraw();
  });
  observer.observe(host);

  let gone = false;
  return {
    show(view: StageView, look: PlayerLook) {
      const key = `${view} ${packLook(look)}`;
      if (wanted?.key === key) return;
      if (wanted?.view !== view) {
        turn = close ? CLOSE[close].turn : STUDIO_TURN;
        // The first view is there at once.
        seen = leaving = undefined;
      }
      wanted = { view, look, key };
      redraw();
    },
    // Brings the studio closer to one part of the character, or back to all of it.
    // `keep` leaves the character turned as it is.
    closeUp(part?: Close, keep = false) {
      if (close === part) return;
      close = part;
      if (seen && !matchMedia('(prefers-reduced-motion: reduce)').matches) leaving = { from: { ...seen }, start: performance.now() };
      if (!keep) turn = part ? CLOSE[part].turn : STUDIO_TURN;
      redraw();
    },
    // The name on the back, which only the studio shows.
    async write(next: string) {
      if (name === next) return;
      name = next;
      const texture = await nameTexture(next);
      if (gone || name !== next) return texture.dispose();
      tag?.dispose();
      tag = texture;
      redraw();
    },
    turnBy(angle: number) {
      turn += angle;
      redraw();
    },
    // Draws `look` on a small canvas, soon. A later request for the same canvas replaces one still waiting.
    picture(canvas: HTMLCanvasElement, look: PlayerLook, shot: Shot) {
      pictures.set(canvas, { look, shot });
      redraw();
      return () => { pictures.delete(canvas); };
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      letGo(actor);
      letGo(model);
      tag?.dispose();
      for (const { scene } of Object.values(sets)) scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        (node.material as THREE.Material).dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
