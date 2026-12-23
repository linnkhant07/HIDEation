import { seeded } from './images';

// ---------- Placeholder artwork ----------
//
// What a picture shows until an image file with its ID is added. `shape` is width over height; `draw` paints it on a
// canvas `w` by `h` pixels. pictures.ts in the shared tower folder picks one of these by name.

type Pen = CanvasRenderingContext2D;
type Art = { shape: number; draw: (pen: Pen, w: number, h: number) => void };

const fill = (pen: Pen, color: string, x: number, y: number, w: number, h: number) => { pen.fillStyle = color; pen.fillRect(x, y, w, h); };
function sky(pen: Pen, w: number, h: number, top: string, bottom: string) {
  const fade = pen.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, top);
  fade.addColorStop(1, bottom);
  pen.fillStyle = fade;
  pen.fillRect(0, 0, w, h);
}
const disc = (pen: Pen, color: string, x: number, y: number, r: number) => { pen.fillStyle = color; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill(); };
// A ridge or wave across the whole picture, filled down to the bottom.
function ridge(pen: Pen, w: number, h: number, color: string, at: (t: number) => number) {
  pen.fillStyle = color;
  pen.beginPath();
  pen.moveTo(0, h);
  for (let i = 0; i <= 60; i++) pen.lineTo(i / 60 * w, at(i / 60) * h);
  pen.lineTo(w, h);
  pen.fill();
}
function words(pen: Pen, text: string, x: number, y: number, size: number, width: number, color: string, weight = 700) {
  pen.font = `${weight} ${size}px system-ui`;
  pen.fillStyle = color;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(text, x, y, width);
}

// A poster: a band of color with a simple drawing, and a line or two of text.
const poster = (back: string, ink: string, title: string, line: string, icon: (pen: Pen, x: number, y: number, r: number, ink: string) => void): Art => ({
  shape: 0.72,
  draw(pen, w, h) {
    fill(pen, back, 0, 0, w, h);
    icon(pen, w / 2, h * 0.36, w * 0.27, ink);
    words(pen, title, w / 2, h * 0.74, h * 0.1, w * 0.86, ink, 800);
    words(pen, line, w / 2, h * 0.86, h * 0.048, w * 0.86, ink, 500);
  },
});
const skyline = (shape: number, seed: number): Art => ({
  shape,
  draw(pen, w, h) {
    sky(pen, w, h, '#2b4162', '#f0a868');
    disc(pen, '#ffe0a8', w * 0.68, h * 0.56, h * 0.09);
    const random = seeded(seed);
    for (const [color, low, tall] of [['#6f6a86', 0.4, 0.28], ['#2a3048', 0.2, 0.34]] as const) {
      for (let x = 0; x < w;) {
        const wide = h * (0.07 + random() * 0.08);
        const up = h * (low + random() * tall);
        fill(pen, color, x, h - up, wide + 1, up);
        if (color === '#2a3048') for (let y = h - up + h * 0.03; y < h - h * 0.04; y += h * 0.045) for (let k = 0.2; k < 0.8; k += 0.3) {
          if (random() > 0.45) fill(pen, '#ffd98a', x + wide * k, y, wide * 0.14, h * 0.018);
        }
        x += wide;
      }
    }
  },
});
const shapes = (back: string, colors: readonly string[], seed: number): Art => ({
  shape: 1.5,
  draw(pen, w, h) {
    fill(pen, back, 0, 0, w, h);
    const random = seeded(seed);
    const size = h / 4;
    for (let x = 0; x < w; x += size) for (let y = 0; y < h; y += size) {
      const color = colors[Math.floor(random() * colors.length)];
      const pick = random();
      if (pick < 0.35) { pen.fillStyle = color; pen.beginPath(); pen.moveTo(x, y); pen.arc(x, y, size, 0, Math.PI / 2); pen.fill(); }
      else if (pick < 0.6) disc(pen, color, x + size / 2, y + size / 2, size * 0.36);
      else if (pick < 0.85) { pen.fillStyle = color; pen.beginPath(); pen.moveTo(x, y + size); pen.lineTo(x + size, y + size); pen.lineTo(x + size, y); pen.fill(); }
    }
  },
});

const ART: Readonly<Record<string, Art>> = {
  mountains: { shape: 1.6, draw(pen, w, h) {
    sky(pen, w, h, '#8fb8cf', '#f5dcb8');
    disc(pen, '#fff3d6', w * 0.7, h * 0.3, h * 0.08);
    const peaks = (base: number, tall: number, n: number, shift: number) => (t: number) => base - tall * Math.abs(Math.sin(t * n + shift)) - 0.03 * Math.sin(t * n * 5);
    ridge(pen, w, h, '#90a7b5', peaks(0.68, 0.3, 5, 0.4));
    ridge(pen, w, h, '#5f7f86', peaks(0.8, 0.25, 4, 1.7));
    ridge(pen, w, h, '#33545a', peaks(0.95, 0.2, 6, 0.9));
  } },
  sea: { shape: 1.6, draw(pen, w, h) {
    sky(pen, w, h * 0.55, '#6aa5c0', '#fbe6c4');
    ['#3f88a5', '#33779a', '#28668c', '#1f557a'].forEach((color, i) => ridge(pen, w, h, color, t => 0.5 + i * 0.12 + 0.016 * Math.sin(t * (18 - i * 3) + i)));
    pen.fillStyle = '#fffaf0';
    pen.beginPath(); pen.moveTo(w * 0.3, h * 0.28); pen.lineTo(w * 0.3, h * 0.5); pen.lineTo(w * 0.39, h * 0.5); pen.fill();
    fill(pen, '#7a4a35', w * 0.27, h * 0.505, w * 0.13, h * 0.03);
  } },
  skyline: skyline(0.77, 11),
  'skyline-wide': skyline(1.6, 29),
  shapes: shapes('#ece6d8', ['#2f5d62', '#d98f4e', '#c9b458', '#7c9aa0'], 5),
  'shapes-warm': shapes('#f1e4d0', ['#a8483a', '#d98f4e', '#3a3f58', '#d9b88c'], 17),
  'shapes-blue': shapes('#e6ebee', ['#2c5a86', '#5f93b8', '#e0a33e', '#24364d'], 41),
  waves: { shape: 0.73, draw(pen, w, h) {
    sky(pen, w, h, '#f2e9d6', '#e9c79b');
    disc(pen, '#d9694a', w * 0.62, h * 0.26, w * 0.17);
    ['#9cc0c4', '#5f97a3', '#357085', '#1f4f66', '#173a50'].forEach((color, i) => ridge(pen, w, h, color, t => 0.42 + i * 0.12 + 0.045 * Math.sin(t * 7 + i * 1.4)));
  } },
  // A team photo: a row of people in front of a window.
  team: { shape: 1.5, draw(pen, w, h) {
    sky(pen, w, h, '#b9d3de', '#e8e3d6');
    for (let i = 0; i < 5; i++) fill(pen, '#f4f1ea', w * (0.2 * i + 0.19), 0, w * 0.012, h * 0.7);
    fill(pen, '#a58a68', 0, h * 0.86, w, h * 0.14);
    for (const [x, tall, skin, shirt, hair] of [[0.13, 0.5, '#e0b08c', '#2f6f9f', '#3a2a20'], [0.28, 0.56, '#8d5a3c', '#c79a2b', '#1c1512'], [0.43, 0.48, '#f0c7a4', '#b5483c', '#a5632f'], [0.58, 0.58, '#c58f66', '#3d8a57', '#2a1d16'], [0.73, 0.52, '#6f4630', '#e9e4d6', '#17110e'], [0.87, 0.5, '#ecc09a', '#73508f', '#8a8580']] as const) {
      const top = h * (0.95 - tall);
      pen.fillStyle = shirt; pen.beginPath(); pen.roundRect(w * x - w * 0.06, top + h * 0.16, w * 0.12, h, w * 0.03); pen.fill();
      disc(pen, hair, w * x, top + h * 0.06, h * 0.078);
      disc(pen, skin, w * x, top + h * 0.085, h * 0.068);
    }
  } },
  targets: poster('#22394d', '#f0c24b', 'HIT THE TARGET', 'Ten calls before lunch', (pen, x, y, r) => {
    ['#f2efe6', '#c8483a', '#f2efe6', '#c8483a'].forEach((color, i) => disc(pen, color, x, y, r * (1 - i * 0.25)));
  }),
  paper: poster('#e3ead8', '#3f6b3f', 'PRINT LESS', 'Both sides, please', (pen, x, y, r, ink) => {
    for (const [dx, dy, color] of [[0.25, -0.2, '#b9ccab'], [0, 0, '#fbfaf4']] as const) fill(pen, color, x + r * (dx - 0.65), y + r * (dy - 0.75), r * 1.2, r * 1.6);
    for (let i = 0; i < 5; i++) fill(pen, ink, x - r * 0.48, y - r * 0.5 + i * r * 0.26, r * (i === 4 ? 0.5 : 0.86), r * 0.07);
  }),
  kanban: { shape: 1.45, draw(pen, w, h) {
    fill(pen, '#f7f8f5', 0, 0, w, h);
    const random = seeded(8);
    ['TO DO', 'DOING', 'DONE'].forEach((title, col) => {
      words(pen, title, w * (0.18 + col * 0.32), h * 0.09, h * 0.075, w * 0.26, '#2b3a44', 800);
      if (col) fill(pen, '#9aa5aa', w * (0.02 + col * 0.32), h * 0.04, w * 0.004, h * 0.92);
      for (let i = 0; i < [4, 3, 5][col]; i++) fill(pen, ['#f6df6b', '#f3a586', '#a6dba0', '#9ccbe8'][Math.floor(random() * 4)], w * (0.055 + col * 0.32 + (i % 2) * 0.135), h * (0.18 + (i >> 1) * 0.27), w * 0.11, h * 0.22);
    });
  } },
  leaves: { shape: 0.75, draw(pen, w, h) {
    fill(pen, '#efe9db', 0, 0, w, h);
    pen.strokeStyle = '#4b6b4a';
    pen.lineWidth = w * 0.014;
    pen.beginPath(); pen.moveTo(w / 2, h * 0.93); pen.quadraticCurveTo(w * 0.46, h * 0.5, w * 0.54, h * 0.12); pen.stroke();
    for (let i = 0; i < 8; i++) for (const side of [-1, 1]) {
      pen.save();
      pen.translate(w * 0.5, h * (0.84 - i * 0.088));
      pen.rotate(side * 0.95);
      pen.fillStyle = i % 2 ? '#6c8f68' : '#4f7650';
      pen.beginPath(); pen.ellipse(0, -h * 0.1, w * 0.06, h * (0.1 - i * 0.005), 0, 0, 7); pen.fill();
      pen.restore();
    }
  } },
  company: { shape: 1.5, draw(pen, w, h) {
    fill(pen, '#1f3142', 0, 0, w, h);
    for (let i = 0; i < 5; i++) fill(pen, i === 2 ? '#e2b04a' : '#e9e4d6', w * (0.38 + i * 0.05), h * (0.42 - [0.1, 0.18, 0.28, 0.2, 0.12][i]), w * 0.035, h * [0.1, 0.18, 0.28, 0.2, 0.12][i]);
    words(pen, 'OFFICE BUILDING', w / 2, h * 0.6, h * 0.13, w * 0.84, '#f4f0e4', 800);
    words(pen, 'Five floors. One team.', w / 2, h * 0.76, h * 0.065, w * 0.8, '#e2b04a', 500);
  } },
  notices: { shape: 1.33, draw(pen, w, h) {
    fill(pen, '#b98d5c', 0, 0, w, h);
    const random = seeded(3);
    for (const [x, y, sw, sh, color] of [[0.06, 0.08, 0.26, 0.42, '#fbf8ef'], [0.38, 0.1, 0.22, 0.3, '#f6e58d'], [0.66, 0.07, 0.28, 0.4, '#fbf8ef'], [0.1, 0.58, 0.22, 0.32, '#a9d3e0'], [0.39, 0.48, 0.26, 0.44, '#fbf8ef'], [0.71, 0.56, 0.2, 0.3, '#f0b7a4']] as const) {
      fill(pen, 'rgba(0,0,0,0.18)', (x + 0.008) * w, (y + 0.012) * h, sw * w, sh * h);
      fill(pen, color, x * w, y * h, sw * w, sh * h);
      for (let line = 0.22; line < 0.9; line += 0.16) fill(pen, 'rgba(50,55,60,0.5)', (x + sw * 0.12) * w, (y + sh * line) * h, sw * w * (0.4 + random() * 0.35), h * 0.012);
      disc(pen, '#b5392f', (x + sw / 2) * w, (y + 0.025) * h, h * 0.014);
    }
  } },
  teamwork: shapesPoster('#2f5d62', 'BETTER TOGETHER'),
  growth: { shape: 1.5, draw(pen, w, h) {
    fill(pen, '#f3efe4', 0, 0, w, h);
    for (let i = 0; i < 6; i++) fill(pen, ['#7fa3ad', '#5f8d99', '#437684', '#2f5d62', '#d98f4e', '#c2703a'][i], w * (0.14 + i * 0.125), h * (0.72 - i * 0.085), w * 0.085, h * (0.06 + i * 0.085));
    words(pen, 'STEADY GROWTH', w / 2, h * 0.88, h * 0.09, w * 0.8, '#2a3a42', 800);
  } },
  coffee: poster('#f0dfc4', '#5a3524', 'COFFEE FIRST', 'Please wash your cup', (pen, x, y, r, ink) => {
    fill(pen, ink, x - r * 0.75, y - r * 0.2, r * 1.3, r);
    pen.strokeStyle = ink; pen.lineWidth = r * 0.16;
    pen.beginPath(); pen.arc(x + r * 0.62, y + r * 0.25, r * 0.28, -1.5, 1.5); pen.stroke();
    for (const dx of [-0.45, -0.1, 0.25]) { pen.beginPath(); pen.moveTo(x + r * dx, y - r * 0.4); pen.quadraticCurveTo(x + r * (dx + 0.2), y - r * 0.65, x + r * dx, y - r * 0.95); pen.stroke(); }
  }),
  safety: poster('#e9b93b', '#22262a', 'LIFT WITH CARE', 'Bend your knees, not your back', (pen, x, y, r, ink) => {
    pen.fillStyle = ink; pen.beginPath(); pen.moveTo(x, y - r); pen.lineTo(x + r * 1.1, y + r * 0.85); pen.lineTo(x - r * 1.1, y + r * 0.85); pen.fill();
    fill(pen, '#e9b93b', x - r * 0.1, y - r * 0.35, r * 0.2, r * 0.65);
    disc(pen, '#e9b93b', x, y + r * 0.55, r * 0.13);
  }),
  hands: poster('#d9ecec', '#1f6470', 'WASH YOUR HANDS', '20 seconds, with soap', (pen, x, y, r, ink) => {
    pen.fillStyle = ink; pen.beginPath(); pen.moveTo(x, y - r); pen.bezierCurveTo(x + r * 1.1, y + r * 0.2, x + r * 0.7, y + r, x, y + r); pen.bezierCurveTo(x - r * 0.7, y + r, x - r * 1.1, y + r * 0.2, x, y - r); pen.fill();
    disc(pen, 'rgba(255,255,255,0.5)', x - r * 0.25, y + r * 0.4, r * 0.18);
  }),
  visitors: poster('#24476b', '#f2efe6', 'VISITORS', 'Please sign in at reception', (pen, x, y, r, ink) => {
    disc(pen, ink, x, y - r * 0.45, r * 0.4);
    pen.fillStyle = ink; pen.beginPath(); pen.arc(x, y + r * 0.85, r * 0.8, Math.PI, 0); pen.fill();
  }),
  welcome: poster('#f2e6d8', '#a8483a', 'WELCOME', 'Ask us anything', (pen, x, y, r, ink) => {
    pen.fillStyle = ink; pen.beginPath(); pen.roundRect(x - r, y - r * 0.7, r * 2, r * 1.2, r * 0.25); pen.fill();
    pen.beginPath(); pen.moveTo(x - r * 0.4, y + r * 0.4); pen.lineTo(x - r * 0.5, y + r * 0.95); pen.lineTo(x + r * 0.1, y + r * 0.4); pen.fill();
    for (const dx of [-0.45, 0, 0.45]) disc(pen, '#f2e6d8', x + r * dx, y - r * 0.1, r * 0.11);
  }),
  ideas: poster('#31456b', '#f5d76e', 'SHARE IDEAS', 'No question is too small', (pen, x, y, r, ink) => {
    disc(pen, ink, x, y - r * 0.2, r * 0.65);
    fill(pen, ink, x - r * 0.28, y + r * 0.3, r * 0.56, r * 0.3);
    for (const dy of [0.68, 0.85]) fill(pen, '#c9d0da', x - r * 0.26, y + r * dy, r * 0.52, r * 0.1);
  }),
  stairs: poster('#dfe8d6', '#3b6b45', 'TAKE THE STAIRS', 'Every step counts', (pen, x, y, r, ink) => {
    for (let i = 0; i < 5; i++) fill(pen, ink, x - r + i * r * 0.4, y + r * (0.6 - i * 0.35), r * 0.42, r * (0.35 + i * 0.35));
  }),
  voltage: poster('#f2c230', '#1d2126', 'DANGER', 'High voltage. Staff only', (pen, x, y, r, ink) => {
    pen.fillStyle = ink; pen.beginPath();
    for (const [dx, dy] of [[0.15, -1], [-0.45, 0.1], [0, 0.1], [-0.15, 1], [0.45, -0.1], [0, -0.1]]) pen.lineTo(x + dx * r, y + dy * r);
    pen.fill();
  }),
  aisles: poster('#e8ecee', '#c0392b', 'KEEP AISLES CLEAR', 'Fire route. Do not block', (pen, x, y, r, ink) => {
    fill(pen, ink, x - r, y - r * 0.12, r * 2, r * 0.24);
    pen.fillStyle = ink; pen.beginPath(); pen.moveTo(x + r * 1.1, y); pen.lineTo(x + r * 0.55, y - r * 0.5); pen.lineTo(x + r * 0.55, y + r * 0.5); pen.fill();
  }),
  music: poster('#2b2140', '#f0c24b', 'OPEN MIC', 'Fridays in the music room', (pen, x, y, r, ink) => {
    disc(pen, ink, x - r * 0.3, y + r * 0.55, r * 0.3);
    fill(pen, ink, x - r * 0.06, y - r * 0.8, r * 0.12, r * 1.4);
    fill(pen, ink, x - r * 0.06, y - r * 0.8, r * 0.55, r * 0.14);
  }),
  menu: { shape: 0.75, draw(pen, w, h) {
    fill(pen, '#22262a', 0, 0, w, h);
    words(pen, 'TODAY', w / 2, h * 0.1, h * 0.07, w * 0.8, '#f0c24b', 800);
    ['Soup of the day', 'Pasta bake', 'Grilled chicken', 'Garden salad', 'Fruit and yoghurt', 'Coffee and tea'].forEach((item, i) => {
      words(pen, item, w * 0.42, h * (0.24 + i * 0.12), h * 0.045, w * 0.7, '#f2efe6', 500);
      fill(pen, '#8f9ba0', w * 0.82, h * (0.24 + i * 0.12) - h * 0.012, w * 0.08, h * 0.024);
    });
  } },
  network: { shape: 1.4, draw(pen, w, h) {
    fill(pen, '#14283a', 0, 0, w, h);
    const nodes = [[0.5, 0.2], [0.22, 0.48], [0.5, 0.5], [0.78, 0.48], [0.12, 0.8], [0.34, 0.8], [0.66, 0.8], [0.88, 0.8]];
    pen.strokeStyle = '#5aa8e0'; pen.lineWidth = Math.max(2, h * 0.012);
    for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 5], [2, 6], [3, 6], [3, 7]]) {
      pen.beginPath(); pen.moveTo(nodes[a][0] * w, nodes[a][1] * h); pen.lineTo(nodes[b][0] * w, nodes[b][1] * h); pen.stroke();
    }
    nodes.forEach(([nx, ny], i) => fill(pen, i ? '#5fd38a' : '#f0c24b', nx * w - h * 0.05, ny * h - h * 0.035, h * 0.1, h * 0.07));
    words(pen, 'NETWORK MAP', w / 2, h * 0.07, h * 0.07, w * 0.8, '#dfe8ee', 800);
  } },
};
function shapesPoster(back: string, title: string): Art {
  return { shape: 1.5, draw(pen, w, h) {
    fill(pen, back, 0, 0, w, h);
    ['#e2b04a', '#e9e4d6', '#d98f4e', '#9cc0bd'].forEach((color, i) => {
      disc(pen, color, w * (0.26 + i * 0.16), h * 0.3, h * 0.075);
      pen.fillStyle = color; pen.beginPath(); pen.arc(w * (0.26 + i * 0.16), h * 0.57, h * 0.14, Math.PI, 0); pen.fill();
    });
    words(pen, title, w / 2, h * 0.78, h * 0.11, w * 0.84, '#f4f0e4', 800);
  } };
}

export const artFor = (name: string): Art => ART[name] ?? ART.shapes;
export const ART_NAMES: ReadonlySet<string> = new Set(Object.keys(ART));
