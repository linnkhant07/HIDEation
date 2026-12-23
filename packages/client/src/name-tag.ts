import * as THREE from 'three';
import type { Character } from './character';
import { TAG_ASPECT } from './character';
import fontUrl from './fonts/name-tag.woff2?url';

// The name on a character's back: a white cloth tag with the name stitched on in thick black thread.

const FAMILY = 'HOP Name Tag';
let font: Promise<unknown> | undefined;
// Loaded once, the first time anyone needs a tag. Without it the name is still written, in the browser's own bold.
const loadFont = () => font ??= new FontFace(FAMILY, `url(${fontUrl})`, { weight: '800' }).load()
  .then(face => document.fonts.add(face)).catch(() => undefined);

const WIDTH = 512;
const HEIGHT = Math.round(WIDTH / TAG_ASPECT);
// A long name is first made narrower, down to this share of its width, and only then smaller.
const NARROWEST = 0.66;

function canvas() {
  const element = document.createElement('canvas');
  element.width = WIDTH;
  element.height = HEIGHT;
  return { element, pen: element.getContext('2d')! };
}
// Fine slanted lines over the whole picture: the weave of the cloth, or the thread of the letters.
function threads(pen: CanvasRenderingContext2D, style: string, gap: number, slant: number) {
  pen.strokeStyle = style;
  pen.lineWidth = 1;
  pen.beginPath();
  for (let x = -HEIGHT; x < WIDTH; x += gap) {
    pen.moveTo(x, HEIGHT);
    pen.lineTo(x + HEIGHT * slant, 0);
  }
  pen.stroke();
}

function draw(name: string) {
  const { element, pen } = canvas();
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  threads(pen, 'rgba(120, 115, 105, 0.13)', 4.5, 1);
  pen.strokeStyle = '#c9c4b8';
  pen.lineWidth = 2;
  pen.setLineDash([7.5, 4.5]);
  pen.strokeRect(20, 20, WIDTH - 40, HEIGHT - 40);

  const { element: letters, pen: ink } = canvas();
  ink.textAlign = 'center';
  ink.lineJoin = 'round';
  ink.fillStyle = ink.strokeStyle = '#111111';
  let size = 168;
  let narrow = 1;
  for (; size > 30; size -= 2) {
    ink.font = `800 ${size}px "${FAMILY}", system-ui, sans-serif`;
    narrow = Math.min(1, (WIDTH - 62) / (ink.measureText(name).width + size * 0.06));
    if (narrow >= NARROWEST) break;
  }
  // Every name sits on the same line, whether or not it has letters that reach below it.
  const { actualBoundingBoxAscent: tall } = ink.measureText('H');
  ink.lineWidth = size * 0.05;
  ink.setTransform(narrow, 0, 0, 1, WIDTH / 2, 0);
  ink.strokeText(name, 0, HEIGHT / 2 + tall / 2);
  ink.fillText(name, 0, HEIGHT / 2 + tall / 2);
  ink.resetTransform();
  ink.globalCompositeOperation = 'source-atop';
  threads(ink, 'rgba(255, 255, 255, 0.17)', 3.5, -0.35);
  pen.drawImage(letters, 0, 0);

  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// The picture of a name, for the caller to use and dispose of.
export async function nameTexture(name: string) {
  await loadFont();
  return draw(name);
}

export async function writeNameTag({ tagCloth }: Pick<Character, 'tagCloth'>, name: string) {
  tagCloth.material.map = await nameTexture(name);
  tagCloth.material.needsUpdate = true;
}
