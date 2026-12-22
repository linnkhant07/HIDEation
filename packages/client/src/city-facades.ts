import * as THREE from 'three';
import { drawnTexture, seeded } from './images';

// ---------- Facades for the city round a rooftop ----------
//
// Each style is one canvas texture of four bays by four storeys, repeated over every building that uses it, so a
// window costs no geometry at all. The walls are drawn pale and neutral: each building's own color, kept in its
// vertices, tints them. Glass and window frames come out darker under any tint.

export type FacadeStyle = 'glass' | 'grid' | 'ribbon' | 'flats' | 'brick';
export const FACADE_STYLES: readonly FacadeStyle[] = ['glass', 'grid', 'ribbon', 'flats', 'brick'];

// One storey of a city building, in metres, and the street-level shop fronts below the first one.
export const CITY_STOREY = 3.5;
export const SHOP_HEIGHT = 4.5;

const PIXELS = 512;
const BAYS = 4;
const STOREYS = 4;

// How many metres of wall one texture covers, across and up.
export const FACADE_SIZE: Record<FacadeStyle | 'shop', { width: number; height: number }> = {
  glass: { width: 8, height: CITY_STOREY * STOREYS },
  grid: { width: 12, height: CITY_STOREY * STOREYS },
  ribbon: { width: 12, height: CITY_STOREY * STOREYS },
  flats: { width: 14, height: CITY_STOREY * STOREYS },
  brick: { width: 12, height: CITY_STOREY * STOREYS },
  shop: { width: 12, height: SHOP_HEIGHT },
};

type Pen = CanvasRenderingContext2D;

// Glass that catches the sky: lighter at the top of each pane, a little different from pane to pane.
function glass(pen: Pen, x: number, y: number, w: number, h: number, random: () => number, dark = 0) {
  const shade = (base: number) => Math.round(Math.min(255, base * (0.86 + random() * 0.22) * (1 - dark)));
  const fill = pen.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, `rgb(${shade(112)},${shade(140)},${shade(160)})`);
  fill.addColorStop(1, `rgb(${shade(46)},${shade(62)},${shade(76)})`);
  pen.fillStyle = fill;
  pen.fillRect(x, y, w, h);
  // A faint diagonal glint.
  pen.fillStyle = 'rgba(255,255,255,0.07)';
  pen.beginPath();
  pen.moveTo(x + w * 0.15, y + h);
  pen.lineTo(x + w * 0.45, y);
  pen.lineTo(x + w * 0.6, y);
  pen.lineTo(x + w * 0.3, y + h);
  pen.fill();
}

// Blinds or curtains drawn part way down some windows, as people leave them.
function blind(pen: Pen, x: number, y: number, w: number, h: number, random: () => number, colors: readonly string[]) {
  if (random() > 0.35) return;
  pen.fillStyle = colors[Math.floor(random() * colors.length)];
  pen.fillRect(x, y, w, h * (0.2 + random() * 0.6));
}

// Fine noise, so a wall is not one flat color up close.
function grain(pen: Pen, random: () => number, strength: number) {
  for (let i = 0; i < 2600; i++) {
    pen.fillStyle = random() < 0.5 ? `rgba(0,0,0,${strength * random()})` : `rgba(255,255,255,${strength * random()})`;
    pen.fillRect(random() * PIXELS, random() * PIXELS, 2, 2);
  }
}

// Each storey from the top of the canvas, which is the top of the texture: storey 0 is the highest of the four.
function storeys(draw: (top: number, height: number, storey: number) => void) {
  const height = PIXELS / STOREYS;
  for (let s = 0; s < STOREYS; s++) draw(s * height, height, s);
}

const BLINDS = ['#d8d2c4', '#c9c2b0', '#e4ddcd', '#b9b3a6'];
const CURTAINS = ['#c9b79a', '#b98b74', '#d8cfb8', '#9aa79a', '#c7a46e', '#e2d9c6'];

const painters: Record<FacadeStyle | 'shop', (pen: Pen, random: () => number) => void> = {
  // An office curtain wall: tall glass between thin mullions, with an opaque spandrel at each floor.
  glass(pen, random) {
    pen.fillStyle = '#e4e8ec';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    const bay = PIXELS / BAYS;
    storeys((top, h) => {
      for (let b = 0; b < BAYS; b++) glass(pen, b * bay + 3, top + 3, bay - 6, h * 0.8 - 3, random);
      pen.fillStyle = '#9ea9b2';
      pen.fillRect(0, top + h * 0.8, PIXELS, h * 0.2 - 2);
      pen.fillStyle = '#7d8891';
      pen.fillRect(0, top + h * 0.8, PIXELS, 3);
    });
  },
  // Punched windows, one to a bay, with frames, sills and the odd blind.
  grid(pen, random) {
    pen.fillStyle = '#e8e4dc';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    grain(pen, random, 0.05);
    const bay = PIXELS / BAYS;
    storeys((top, h) => {
      for (let b = 0; b < BAYS; b++) {
        const [x, y, w, wh] = [b * bay + bay * 0.2, top + h * 0.28, bay * 0.6, h * 0.5];
        pen.fillStyle = '#4c5257';
        pen.fillRect(x - 4, y - 4, w + 8, wh + 8);
        glass(pen, x, y, w, wh, random);
        blind(pen, x, y, w, wh, random, BLINDS);
        pen.fillStyle = '#4c5257';
        pen.fillRect(x + w / 2 - 2, y, 4, wh);
        pen.fillStyle = '#f6f3ee';
        pen.fillRect(x - 8, y + wh + 4, w + 16, 6);
      }
      pen.fillStyle = 'rgba(0,0,0,0.12)';
      pen.fillRect(0, top + h - 4, PIXELS, 4);
    });
  },
  // Long strip windows that run the whole width, between bands of wall.
  ribbon(pen, random) {
    pen.fillStyle = '#ebe9e3';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    grain(pen, random, 0.04);
    storeys((top, h) => {
      const [y, wh] = [top + h * 0.3, h * 0.46];
      pen.fillStyle = '#3f464c';
      pen.fillRect(0, y - 4, PIXELS, wh + 8);
      const pane = PIXELS / (BAYS * 2);
      for (let i = 0; i < BAYS * 2; i++) {
        glass(pen, i * pane + 2, y, pane - 4, wh, random);
        blind(pen, i * pane + 2, y, pane - 4, wh, random, BLINDS);
      }
      pen.fillStyle = 'rgba(0,0,0,0.1)';
      pen.fillRect(0, y + wh + 4, PIXELS, 5);
    });
  },
  // Flats: a window and a balcony door in each bay, with railings across the door and curtains behind the glass.
  flats(pen, random) {
    pen.fillStyle = '#eee7db';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    grain(pen, random, 0.05);
    const bay = PIXELS / BAYS;
    storeys((top, h) => {
      for (let b = 0; b < BAYS; b++) {
        const x = b * bay;
        // The window.
        const [wx, wy, ww, wh] = [x + bay * 0.1, top + h * 0.3, bay * 0.34, h * 0.42];
        pen.fillStyle = '#f7f4ee';
        pen.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        glass(pen, wx, wy, ww, wh, random, 0.1);
        blind(pen, wx, wy, ww, wh, random, CURTAINS);
        // The balcony door, its railing and a plant or two.
        const [dx, dy, dw, dh] = [x + bay * 0.52, top + h * 0.18, bay * 0.38, h * 0.82];
        pen.fillStyle = '#f7f4ee';
        pen.fillRect(dx - 4, dy - 4, dw + 8, dh + 4);
        glass(pen, dx, dy, dw, dh, random, 0.15);
        blind(pen, dx, dy, dw, dh, random, CURTAINS);
        pen.fillStyle = '#3d4246';
        const rail = top + h * 0.62;
        pen.fillRect(dx - 10, rail, dw + 20, 4);
        for (let r = dx - 8; r < dx + dw + 10; r += 7) pen.fillRect(r, rail, 2, h - (rail - top) - 2);
        if (random() < 0.4) {
          pen.fillStyle = random() < 0.5 ? '#5d7f4a' : '#6f8f55';
          pen.beginPath();
          pen.arc(dx + 8 + random() * (dw - 16), top + h - 14, 9, 0, Math.PI * 2);
          pen.fill();
        }
      }
    });
  },
  // An older brick block: tall white-framed windows with a cross of glazing bars and a stone lintel.
  brick(pen, random) {
    pen.fillStyle = '#d9cfc4';
    pen.fillRect(0, 0, PIXELS, PIXELS);
    const [course, length] = [8, 24];
    for (let row = 0; row < PIXELS / course; row++) {
      for (let col = -1; col < PIXELS / length + 1; col++) {
        const x = col * length + (row % 2 ? length / 2 : 0);
        const tone = 0.88 + random() * 0.16;
        pen.fillStyle = `rgb(${Math.round(204 * tone)},${Math.round(186 * tone)},${Math.round(170 * tone)})`;
        pen.fillRect(x + 1, row * course + 1, length - 2, course - 2);
      }
    }
    const bay = PIXELS / BAYS;
    storeys((top, h) => {
      for (let b = 0; b < BAYS; b++) {
        const [x, y, w, wh] = [b * bay + bay * 0.27, top + h * 0.22, bay * 0.46, h * 0.6];
        pen.fillStyle = '#e9e5dc';
        pen.fillRect(x - 7, y - 12, w + 14, 9);
        pen.fillRect(x - 6, y + wh + 2, w + 12, 7);
        pen.fillStyle = '#f2efe8';
        pen.fillRect(x - 4, y - 3, w + 8, wh + 5);
        glass(pen, x, y, w, wh, random, 0.1);
        blind(pen, x, y, w, wh, random, CURTAINS);
        pen.fillStyle = '#f2efe8';
        pen.fillRect(x + w / 2 - 2, y, 4, wh);
        pen.fillRect(x, y + wh * 0.45, w, 4);
      }
    });
  },
  // Shop fronts at street level: a colored fascia with a sign, an awning, big glass with goods behind it, and a door.
  shop(pen, random) {
    const [w, h] = [PIXELS, PIXELS / 2];
    pen.fillStyle = '#cfcac1';
    pen.fillRect(0, 0, w, h);
    const fascias = ['#8c2f2a', '#2f5d8c', '#2f6b48', '#c08a2a', '#5b3f72', '#3c3c3c', '#a2532c', '#1f6f73'];
    const signs = ['#f3ead2', '#ffffff', '#f6d37a', '#e9e2d0'];
    const front = w / 2;
    for (let s = 0; s < 2; s++) {
      const x = s * front;
      const fascia = fascias[Math.floor(random() * fascias.length)];
      pen.fillStyle = fascia;
      pen.fillRect(x + 6, 10, front - 12, h * 0.17);
      pen.fillStyle = signs[Math.floor(random() * signs.length)];
      const sign = front * (0.3 + random() * 0.3);
      pen.fillRect(x + (front - sign) / 2, 10 + h * 0.05, sign, h * 0.07);
      // Awning stripes.
      const [ay, ah] = [10 + h * 0.17, h * 0.1];
      for (let i = 0; i < 12; i++) {
        pen.fillStyle = i % 2 ? '#f1ede4' : fascia;
        pen.fillRect(x + 6 + i * (front - 12) / 12, ay, (front - 12) / 12 + 1, ah);
      }
      pen.fillStyle = 'rgba(0,0,0,0.25)';
      pen.fillRect(x + 6, ay + ah, front - 12, 5);
      // Glass, with shelves of goods behind it, and a door at one side.
      const [gy, gh] = [ay + ah + 5, h - (ay + ah + 5) - 8];
      glass(pen, x + 10, gy, front - 20, gh, random, 0.25);
      for (let shelf = 0; shelf < 3; shelf++) {
        const sy = gy + gh * (0.35 + shelf * 0.22);
        for (let item = x + 18; item < x + front - 24; item += 10 + random() * 10) {
          pen.fillStyle = ['#d9a441', '#c45a4a', '#5f8fbf', '#e7e1d4', '#7aa35a'][Math.floor(random() * 5)];
          pen.fillRect(item, sy - 8 - random() * 6, 6 + random() * 6, 14);
        }
        pen.fillStyle = 'rgba(30,30,30,0.6)';
        pen.fillRect(x + 12, sy + 6, front - 24, 3);
      }
      const door = s ? x + front - 60 : x + 22;
      pen.fillStyle = '#2b2f33';
      pen.fillRect(door - 3, gy, 44, gh);
      glass(pen, door, gy + 3, 38, gh - 3, random, 0.4);
      pen.fillStyle = '#8f8a82';
      pen.fillRect(x, gy - 2, 6, h - gy + 2);
    }
    pen.fillStyle = '#6f6b66';
    pen.fillRect(0, h - 8, w, 8);
  },
};

// The textures for every style, drawn once. `sharp` is the anisotropic filtering to use, which keeps the windows of
// a wall seen at a glancing angle from blurring away.
export function facadeTextures(sharp: number) {
  const random = seeded(2718);
  const textures = {} as Record<FacadeStyle | 'shop', THREE.Texture>;
  for (const style of [...FACADE_STYLES, 'shop'] as const) {
    const texture = drawnTexture(PIXELS, style === 'shop' ? PIXELS / 2 : PIXELS, pen => painters[style](pen, random));
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = sharp;
    textures[style] = texture;
  }
  return textures;
}
