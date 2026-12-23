import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import {
  ACCESSORY_COLORS, BOTTOM_COLORS, DEFAULT_HEADS, DEFAULT_LOOK, INNER_TOPS, LOOK_CHOICES, LOOK_COLORS, MAX_NAME, MIXED_COLORS, OUTER_COLORS, SAME_AS_HAIR,
  SHOE_COLORS, STRIPED_BOTTOMS, STRIPED_TOPS, SUITS, USUAL_FRAMES, USUAL_GLASSES, cleanLook, headOnly, packLook,
} from '@hop/shared';
import type { Accessory, LookColor, MixedColor, PlayerLook } from '@hop/shared';
import { createStage } from './stage';
import type { Close, Shot, Stage, StageView } from './stage';

// The menu's character: the 3D view of it, and the screen where players choose how they look. The look is kept in this
// browser for next time and sent when joining a room.

const savedLookKey = 'hop.look';
// The look saved in this browser, or undefined when nobody has chosen one.
export function savedLook(): PlayerLook | undefined {
  try {
    return cleanLook(JSON.parse(localStorage.getItem(savedLookKey) ?? 'null'));
  } catch {
    return;
  }
}
export function saveLook(look: PlayerLook) {
  try {
    localStorage.setItem(savedLookKey, JSON.stringify(look));
  } catch {
    // A browser that keeps nothing still uses the look until the page is closed.
  }
}

export function MenuStage({ view, look, name, onStage }: { view: StageView; look: PlayerLook; name: string; onStage: (stage?: Stage) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made: Stage;
    try {
      made = createStage(host.current!);
    } catch {
      setFailed(true);
      return;
    }
    setStage(made);
    onStage(made);
    return () => {
      onStage(undefined);
      made.dispose();
    };
  }, [onStage]);
  useEffect(() => stage?.show(view, look), [stage, view, look]);
  useEffect(() => { if (view === 'studio') void stage?.write(name); }, [stage, view, name]);

  const from = useRef<number>(undefined);
  const turning = view === 'studio' ? {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      from.current = event.clientX;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent) => {
      if (from.current === undefined) return;
      stage?.turnBy((event.clientX - from.current) * 0.01);
      from.current = event.clientX;
    },
    onLostPointerCapture: () => { from.current = undefined; },
    onKeyDown: (event: KeyboardEvent) => {
      const way = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!way) return;
      event.preventDefault();
      stage?.turnBy(way * 0.25);
    },
    tabIndex: 0, 'aria-label': 'Your character. Drag, or use the left and right arrow keys, to turn it.',
  } : { 'aria-label': 'Your character' };
  return (
    <div className={`stage stage-${view}`}>
      <div ref={host} className="stage-view" role="img" {...turning} />
      {failed ? <p className="stage-note">The 3D view needs a browser with WebGL 2 enabled.</p>
        : view === 'studio' && <p className="stage-note" aria-hidden="true">Drag to Turn</p>}
    </div>
  );
}

// ---------- Icons ----------

const icon = (paths: ReactNode) => <svg viewBox="0 0 32 32" aria-hidden="true">{paths}</svg>;
const ICONS = {
  Head: icon(<path d="M8 14c0-6 3-10 8-10s8 4 8 10c0 7-3 13-8 13S8 21 8 14zM8 13c4 0 7-1 9-4 1 2 4 4 7 4M13 21c2 1.5 4 1.5 6 0" />),
  Tops: icon(<path d="M11 5l5 4 5-4 6 3 3 13-5 1-2-6v12H9V16l-2 6-5-1L5 8zM16 9v19" />),
  Bottoms: icon(<path d="M8 4h16l2 24h-7l-3-15-3 15H6zM8 9h16" />),
  Feet: icon(<path d="M3 11c3 2 6 2 8-1l9 7c4 1 9 1 9 6v2H3zM3 21h26M14 14l2-2M17 16l2-2" />),
  Accessories: icon(<path d="M4 20C4 12 9 7 15.5 7S26 12 26 19M4 20c4-2 9-3 13-3 4 0 7 .7 9 2 2.5 1.2 4 3 4 5-3-1.5-7-2.5-12-2.5-6 0-10 1-14 2.5zM15.5 7V5M15.5 7c-3 3-4 6-4 10.5" />),
  Characters: icon(<><circle cx="16" cy="10" r="5" /><path d="M7 27c0-6 4-9 9-9s9 3 9 9M7.5 15a4 4 0 1 1 1-7.5M2 24c0-3 1-5 3-6M24.5 15a4 4 0 1 0-1-7.5M30 24c0-3-1-5-3-6" /></>),
  Customize: icon(<><path d="M4 9h12M24 9h4M4 23h4M16 23h12" /><circle cx="20" cy="9" r="4" /><circle cx="12" cy="23" r="4" /></>),
};

export function CustomizeButton({ onClick, focused }: { onClick: () => void; focused: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (focused) button.current?.focus({ preventScroll: true }); }, [focused]);
  return (
    <button ref={button} type="button" className="customize-button" aria-label="Customize Character" title="Customize Character" onClick={onClick}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="20" cy="14.5" r="8.2" />
        <path d="M4.5 38.5C4.5 30 11 25.8 20 25.8c3.2 0 6.1.5 8.5 1.6L18.8 37.1c-.6.6-1 1.3-1.2 2.1L17.2 41H7a2.5 2.5 0 0 1-2.5-2.5z" />
        <path d="M22 38.6 36.2 24.4a3.4 3.4 0 0 1 4.8 0l.9.9a3.4 3.4 0 0 1 0 4.8L27.7 44.3l-6 1.3a1 1 0 0 1-1.2-1.2z" />
      </svg>
    </button>
  );
}

// ---------- Choosing any color ----------

type Hsv = { h: number; s: number; v: number };
const clamp = (value: number) => Math.min(1, Math.max(0, value));
export function toHex({ h, s, v }: Hsv) {
  const channel = (n: number) => {
    const k = (n + h * 6) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}
export function toHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  const h = !range ? 0 : v === r ? ((g - b) / range + 6) % 6 : v === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { h: h / 6, s: v ? range / v : 0, v };
}

// Follows a pointer held down on an area: where it is, from 0 to 1 across and down.
const dragged = (move: (x: number, y: number) => void) => {
  const at = (event: PointerEvent<HTMLDivElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    move(clamp((event.clientX - left) / width), clamp((event.clientY - top) / height));
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => { event.currentTarget.setPointerCapture(event.pointerId); at(event); },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) at(event); },
  };
};
const arrows = (move: (x: number, y: number) => void) => (event: KeyboardEvent) => {
  const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!by) return;
  event.preventDefault();
  move(by[0] * 0.02, by[1] * 0.02);
};

function AnyColor({ start, onChange, onUse, onCancel }: { start: string; onChange: (color: string) => void; onUse: () => void; onCancel: () => void }) {
  const [color, setColor] = useState(() => toHsv(start));
  const popup = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number>();
  // Above the row of colors it belongs to when it fits there, and always inside the panel.
  useEffect(() => {
    const box = popup.current!;
    const row = box.parentElement!.getBoundingClientRect();
    const panel = box.closest('.look-panel')!.getBoundingClientRect();
    const above = row.top - box.offsetHeight - 14;
    setTop(Math.max(panel.top + 12, Math.min(above, panel.bottom - box.offsetHeight - 12)) - row.top);
    box.querySelector<HTMLElement>('[role=slider]')!.focus({ preventScroll: true });
  }, []);
  const change = (next: Hsv) => {
    setColor(next);
    onChange(toHex(next));
  };
  const { h, s, v } = color;
  const pure = `hsl(${h * 360} 100% 50%)`;
  const square = (x: number, y: number) => change({ h, s: clamp(x), v: clamp(1 - y) });
  const strip = (y: number) => change({ h: Math.min(0.999, clamp(y)), s, v });
  return (
    <div ref={popup} className="any-color" role="dialog" aria-label="Any Color" style={{ top }}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}>
      <header>Any Color <button type="button" aria-label="Cancel" onClick={onCancel}>✕</button></header>
      <div className="any-color-areas">
        <div className="any-color-square" role="slider" tabIndex={0} aria-label="Strength and brightness"
          aria-valuenow={Math.round(s * 100)} aria-valuetext={`${Math.round(s * 100)}% strong, ${Math.round(v * 100)}% bright`}
          style={{ background: `linear-gradient(0deg, #000, #0000), linear-gradient(90deg, #fff, ${pure})` }}
          {...dragged(square)} onKeyDown={arrows((x, y) => square(s + x, 1 - v + y))}>
          <i style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: toHex(color) }} />
        </div>
        <div className="any-color-hue" role="slider" tabIndex={0} aria-label="Hue" aria-orientation="vertical"
          aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(h * 360)}
          {...dragged((_, y) => strip(y))} onKeyDown={arrows((x, y) => strip(h + x + y))}>
          <i style={{ top: `${h * 100}%`, background: pure }} />
        </div>
      </div>
      <footer><i style={{ background: toHex(color) }} /><button type="button" onClick={onUse}>Use This Color</button></footer>
    </div>
  );
}

// ---------- The screen ----------

const COLOR_NAMES: Readonly<Record<string, string>> = {
  '#ffffff': 'White', '#24262b': 'Black', '#f5c76a': 'Gold', '#d3222c': 'Red', '#3a8fd6': 'Blue',
  '#f3c9a5': 'Light', '#e8b08a': 'Peach', '#c98a5e': 'Tan', '#a86b45': 'Brown', '#7d4a2e': 'Dark brown', '#543020': 'Deep brown',
  '#eeece8': 'White', '#1d1f24': 'Black', '#c9262e': 'Red', '#2458c4': 'Blue', '#f0b92e': 'Yellow', '#7c4a2a': 'Brown',
  '#17130f': 'Black', '#4a2c1c': 'Dark brown', '#8f6038': 'Light brown', '#a8472a': 'Ginger', '#d9a648': 'Blond', '#b9bcc2': 'Silver', '#3f6fc4': 'Blue',
  '#2a1a12': 'Black brown', '#5a3a22': 'Brown', '#96622c': 'Amber', '#3b6f4a': 'Green', '#3a6ea8': 'Blue', '#7a7f88': 'Grey', '#7b3fb0': 'Violet',
  '#0b0d12': 'Black', '#d6a13a': 'Gold', '#fff8e7': 'Cream', '#c2262e': 'Red', '#1f55cc': 'Blue',
};
// How a choice is written on the screen: each word starts with a capital.
const titled = (name: string) => name.replace(/(^|[\s-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
const TABS = ['Head', 'Tops', 'Bottoms', 'Feet', 'Accessories'] as const;
const PARTS = ['Hair', 'Face', 'Eyes', 'Nose', 'Ears', 'Mouth'] as const;
// The kinds of accessories, and what the character is seen closer by for each.
const EXTRAS = {
  Hats: { field: 'hat', close: 'head' }, Glasses: { field: 'glasses', close: 'head' }, Masks: { field: 'mask', close: 'head' },
  Neck: { field: 'neckwear', close: 'neck' }, Gloves: { field: 'gloves', close: 'hand' }, Wrist: { field: 'wrist', close: 'wrist' },
} as const satisfies Record<string, { field: Accessory | 'glasses'; close: Close }>;
type Extra = keyof typeof EXTRAS;
// Hats that need more room above.
const TALL: readonly string[] = ['Top hat', 'Party hat'];
const DEFAULTS = ['MALE', 'FEMALE'] as const;
const isDefault = (name: PlayerLook['character']): name is (typeof DEFAULTS)[number] => (DEFAULTS as readonly string[]).includes(name);
type ReadyMade = Exclude<PlayerLook['character'], 'OWN'>;
// The characters modelled on real people, in alphabetical order.
const SPECIAL = LOOK_CHOICES.character.filter((name): name is Exclude<ReadyMade, 'MALE' | 'FEMALE'> => !isDefault(name) && name !== 'OWN').sort();
const { hat, mask, neckwear, gloves, wrist, hatColor, maskColor, neckwearColor, glovesColor, wristColor, frameColor } = DEFAULT_LOOK;
const NO_ACCESSORIES = { hat, mask, neckwear, gloves, wrist, hatColor, maskColor, neckwearColor, glovesColor, wristColor, frameColor };
// Picking a character replaces the head and takes off every accessory but the glasses they are known by. Clothes and shoes stay.
const readyMade = (look: PlayerLook, name: PlayerLook['character']): PlayerLook =>
  ({ ...look, ...NO_ACCESSORIES, ...DEFAULT_HEADS[isDefault(name) ? name : 'MALE'], character: name, glasses: USUAL_GLASSES[name] ?? 'None', frameColor: USUAL_FRAMES[name] ?? frameColor });
// An own head starts as a default one and keeps what is worn, except glasses that belong to the character it replaces.
const startOwn = (look: PlayerLook): PlayerLook => ({
  ...look, ...DEFAULT_HEADS[look.character === 'FEMALE' ? 'FEMALE' : 'MALE'], character: 'OWN',
  ...(look.glasses === USUAL_GLASSES[look.character] && { glasses: 'None', frameColor: DEFAULT_LOOK.frameColor }),
});

// Metal suits the thin glasses and black the rest, until the player chooses a frame color.
const usualFrame = (glasses: PlayerLook['glasses']) => (glasses === 'Aviator' ? '#b9bcc2' : DEFAULT_LOOK.frameColor);
const withGlasses = (look: PlayerLook, glasses: PlayerLook['glasses']): PlayerLook =>
  ({ ...look, glasses, frameColor: look.frameColor === usualFrame(look.glasses) ? usualFrame(glasses) : look.frameColor });

// Shoes that show the sock.
const OPEN_SHOES: readonly string[] = ['Loafers', 'Slides'];
// The look with one thing picked. Clothes and accessories come in their own color.
function withChoice(look: PlayerLook, field: Exclude<keyof typeof LOOK_CHOICES, 'character'>, value: string): PlayerLook {
  if (field === 'glasses') return withGlasses(look, value as PlayerLook['glasses']);
  const next = { ...look, [field]: value };
  if (field === 'inner') return { ...next, innerColor: INNER_TOPS[next.inner][0], innerSleeves: INNER_TOPS[next.inner][1] };
  if (field === 'outer') return next.outer === 'None' ? next : { ...next, outerColor: OUTER_COLORS[next.outer] };
  if (field === 'bottoms') return { ...next, bottomsColor: BOTTOM_COLORS[next.bottoms] };
  if (field === 'footwear') return { ...next, shoes: SHOE_COLORS[next.footwear] };
  const own = field in ACCESSORY_COLORS && (ACCESSORY_COLORS[field as Accessory] as Record<string, string>)[value];
  return { ...next, ...(own && { [`${field}Color`]: own }) };
}

function Choice({ stage, label, look, shot, on, onPick }: { stage?: Stage; label: string; look: PlayerLook; shot: Shot; on: boolean; onPick: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const key = packLook(look);
  // `key` stands for the look, which is a new object every time.
  useEffect(() => stage?.picture(canvas.current!, look, shot), [stage, key, shot]);
  return <button type="button" className="look-choice" aria-pressed={on} onClick={onPick}><canvas ref={canvas} className={shot} />{titled(label)}</button>;
}

export function Customize({ name, onName, stage, look, onChange, onSave, onBack, changed }: {
  name: string; onName: (typed: string) => void; stage?: Stage; look: PlayerLook; onChange: (look: PlayerLook) => void; onSave: () => void; onBack: () => void; changed: boolean;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Head');
  const [part, setPart] = useState<(typeof PARTS)[number]>('Hair');
  const [extra, setExtra] = useState<Extra>('Hats');
  const [ownHead, setOwnHead] = useState(look.character === 'OWN');
  const [leaving, setLeaving] = useState(false);
  // The color being mixed, and what it was before.
  const [mixing, setMixing] = useState<{ field: MixedColor; before: string }>();
  // The last color mixed for each, which stays in its row.
  const [mixed, setMixed] = useState<Partial<Record<MixedColor, string>>>(() => Object.fromEntries(MIXED_COLORS
    .filter(field => !(LOOK_COLORS[field] as readonly string[]).includes(look[field])).map(field => [field, look[field]])));
  const [layer, setLayer] = useState<'Inner' | 'Outer'>('Inner');
  const [foot, setFoot] = useState<'Socks' | 'Shoes'>('Socks');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const near = tab === 'Accessories' ? EXTRAS[extra].close : tab === 'Head' ? 'head' : tab === 'Feet' ? 'feet' : tab === 'Bottoms' ? 'legs' : 'chest';
  const close = near === 'head' && TALL.includes(look.hat) ? 'tall' : near;
  // Switching between the two views keeps the character turned as it is; another part turns it to show that part.
  const [full, setFull] = useState(false);
  const facing = useRef<Close>(undefined);
  useEffect(() => {
    stage?.closeUp(full ? undefined : close, facing.current === close);
    facing.current = close;
  }, [stage, close, full]);
  useEffect(() => () => stage?.closeUp(), [stage]);

  const set = (change: Partial<PlayerLook>) => {
    // Picking a stripe color for plain socks gives them a stripe.
    if (Object.keys(change).join() === 'sockStripesColor' && look.sockStripes === 'None') change = { ...change, sockStripes: 'One' };
    setLeaving(false);
    onChange({ ...look, ...change });
  };
  const cancelMix = () => {
    if (mixing) set({ [mixing.field]: mixing.before });
    setMixing(undefined);
  };
  const go = (move: () => void) => {
    cancelMix();
    move();
  };
  const back = () => {
    if (changed) setLeaving(true);
    else onBack();
  };

  function choices(heading: string, field: Exclude<keyof typeof LOOK_CHOICES, 'character'>, shot: Shot) {
    const change = (value: string) => withChoice(look, field, value);
    // Small pictures leave out what would cover the thing they show.
    const shown = (value: string): PlayerLook => {
      const next = change(value);
      if (shot === 'ears') return { ...next, hair: 'Buzz', hat: 'None', mask: 'None' };
      if (shot === 'jacket' || shot === 'sleeve') return layer === 'Inner' ? { ...next, outer: 'None' } : next;
      if (shot !== 'socks' && shot !== 'stripes') return next;
      return { ...next, bottoms: 'Shorts', bottomsColor: '#4a4f57', ...(!OPEN_SHOES.includes(look.footwear) && { footwear: 'Sneakers', shoes: SHOE_COLORS.Sneakers }) };
    };
    const framed = (value: string): Shot => (value === 'Mohawk' ? 'mohawk' : value === 'Bun' ? 'bun' : TALL.includes(value) ? 'tall' : shot);
    return (
      <section>
        <h3>{titled(heading)}</h3>
        <div className="look-choices">
          {LOOK_CHOICES[field].map(value => (
            <Choice key={value} stage={stage} label={value} look={shown(value)} shot={framed(value)}
              on={look[field] === value} onPick={() => { setMixing(undefined); set(change(value)); }} />
          ))}
        </div>
      </section>
    );
  }
  // `usual` is the color the thing comes in: it is always first, and the common ones after it, as many as fit on one line.
  function colors(heading: string, field: LookColor, usual?: string) {
    const mix = (MIXED_COLORS as readonly string[]).includes(field) ? field as MixedColor : undefined;
    const own = mix && mixed[mix] !== usual ? mixed[mix] : undefined;
    const offered: readonly string[] = usual ? [usual, ...LOOK_COLORS[field].filter(color => color !== usual)].slice(0, own ? 7 : 8) : LOOK_COLORS[field];
    const swatch = (color: string, name: string) => color === SAME_AS_HAIR ? (
      <button key={color} type="button" className="look-color" title="Same as Hair" aria-label="Same as Hair" aria-pressed={look[field] === SAME_AS_HAIR} style={{ background: look.hairColor }} onClick={() => { setMixing(undefined); set({ [field]: SAME_AS_HAIR }); }} />
    ) : (
      <button key={color} type="button" className="look-color" aria-label={titled(name)} title={titled(name)} aria-pressed={!(mixing && mixing.field === mix) && look[field] === color}
        style={{ background: color }} onClick={() => { setMixing(undefined); set({ [field]: color }); }} />
    );
    return (
      <section>
        <h3>{titled(heading)}</h3>
        <div className="look-colors" role="group" aria-label={heading}>
          {offered.map(color => swatch(color, COLOR_NAMES[color] ?? SUITS.find(suit => suit.color === color)?.name ?? 'Original color'))}
          {own && swatch(own, 'Your color')}
          {mix && <button type="button" className="look-color any" aria-label="Any Color" title="Any Color" aria-expanded={mixing?.field === mix}
            onClick={() => (mixing ? cancelMix() : setMixing({ field: mix, before: look[mix] }))}>+</button>}
          {mix && mixing?.field === mix && <AnyColor start={look[mix] === SAME_AS_HAIR ? look.hairColor : look[mix]} onChange={color => set({ [mix]: color })} onCancel={cancelMix}
            onUse={() => {
              if (!offered.includes(look[mix])) setMixed({ ...mixed, [mix]: look[mix] });
              setMixing(undefined);
            }} />}
        </div>
      </section>
    );
  }
  const accessory = (field: Accessory) => {
    const usual = (ACCESSORY_COLORS[field] as Record<string, string>)[look[field]];
    return <>{choices('Style', field, field)}{usual && colors('Color', `${field}Color`, usual)}</>;
  };
  const character = (name: ReadyMade) => (
    <Choice key={name} stage={stage} label={name} look={readyMade(look, name)} shot="card" on={look.character === name} onPick={() => { if (look.character !== name) set(readyMade(look, name)); }} />
  );

  return (
    <div className="look-screen" role="region" aria-label="Customize Character"
      onKeyDown={event => { if (event.key !== 'Escape') return; if (leaving) setLeaving(false); else back(); }}>
      <nav className="look-bar" aria-label="Parts">
        {TABS.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => go(() => setTab(name))}>{ICONS[name]}{name}</button>)}
      </nav>
      <label className="look-name">
        <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 26l1.5-6L21 6.5a3 3 0 0 1 4.5 4.5L12 24.5zM18.5 9l4.5 4.5" /></svg>
        <input aria-label="Player Name" placeholder="Player Name" autoComplete="nickname" spellCheck={false} maxLength={MAX_NAME} value={name} onChange={event => onName(event.target.value)} />
      </label>
      <div className="look-view" role="group" aria-label="View">
        <button type="button" aria-label="Close-Up" title="Close-Up" aria-pressed={!full} onClick={() => setFull(false)}>{icon(<><circle cx="14" cy="14" r="8.5" /><path d="M20.5 20.5 27 27M10.5 14h7M14 10.5v7" /></>)}</button>
        <button type="button" aria-label="Full Body" title="Full Body" aria-pressed={full} onClick={() => setFull(true)}>{icon(<><circle cx="16" cy="6.5" r="3.5" /><path d="M10.5 20v-5.5a3.5 3.5 0 0 1 3.5-3.5h4a3.5 3.5 0 0 1 3.5 3.5V20M13.5 14.5V29M18.5 14.5V29M13.5 21h5" /></>)}</button>
      </div>
      <div className="look-panel">
        <button type="button" className="look-back" onClick={back}>← Back</button>
        <div className="look-title">
          <h2 ref={title} tabIndex={-1}>{tab}</h2>
          {tab === 'Head' && ownHead && <div className="look-reset" role="group" aria-label="Reset the head">Reset to {DEFAULTS.map(name => (
            <button key={name} type="button" aria-label={`Reset to ${name}`} onClick={() => { setMixing(undefined); set(DEFAULT_HEADS[name]); }}>{name}</button>
          ))}</div>}
        </div>
        {tab === 'Head' && <div className="look-tabs">
          <button type="button" aria-pressed={!ownHead} onClick={() => go(() => setOwnHead(false))}>{ICONS.Characters}Characters</button>
          <button type="button" aria-pressed={ownHead} onClick={() => { setOwnHead(true); set(look.character === 'OWN' ? {} : startOwn(look)); }}>{ICONS.Customize}Customize</button>
        </div>}
        {tab === 'Head' && ownHead && <div className="look-parts">
          {PARTS.map(name => <button key={name} type="button" aria-pressed={part === name} onClick={() => go(() => setPart(name))}>{name}</button>)}
        </div>}
        {tab === 'Accessories' && <div className="look-parts">
          {(Object.keys(EXTRAS) as Extra[]).map(name => <button key={name} type="button" aria-pressed={extra === name} onClick={() => go(() => setExtra(name))}>{name}</button>)}
        </div>}
        {tab === 'Tops' && <div className="look-parts">
          {(['Inner', 'Outer'] as const).map(name => <button key={name} type="button" aria-pressed={layer === name} onClick={() => go(() => setLayer(name))}>{name} Layer</button>)}
        </div>}
        {tab === 'Feet' && <div className="look-parts">
          {(['Socks', 'Shoes'] as const).map(name => <button key={name} type="button" aria-pressed={foot === name} onClick={() => go(() => setFoot(name))}>{name}</button>)}
        </div>}
        <div className="look-options" key={`${tab} ${layer} ${foot} ${ownHead} ${part} ${extra}`}>
          {tab === 'Head' && !ownHead && <>
            <section><h3>Default</h3><div className="look-choices">{DEFAULTS.map(character)}</div></section>
            <section><h3>Special</h3><div className="look-choices">{SPECIAL.map(character)}</div></section>
          </>}
          {tab === 'Head' && ownHead && part === 'Hair' && <>{choices('Style', 'hair', 'hair')}{colors('Color', 'hairColor')}</>}
          {tab === 'Head' && ownHead && part === 'Face' && <>{choices('Shape', 'face', 'face')}{colors('Skin', 'skin')}{choices('Cheeks', 'cheeks', 'cheeks')}</>}
          {tab === 'Head' && ownHead && part === 'Eyes' && <>{choices('Shape', 'eyes', 'eyes')}{colors('Color', 'eyeColor')}{choices('Eyelashes', 'lashes', 'lashes')}{colors('Eyelash color', 'lashColor')}{choices('Eyebrows', 'brows', 'brows')}{colors('Eyebrow color', 'browColor')}</>}
          {tab === 'Head' && ownHead && part === 'Nose' && choices('Shape', 'nose', 'nose')}
          {tab === 'Head' && ownHead && part === 'Ears' && choices('Shape', 'ears', 'ears')}
          {tab === 'Head' && ownHead && part === 'Mouth' && <>{choices('Shape', 'mouth', 'mouth')}{choices('Moustache & beard', 'moustache', 'moustache')}{look.moustache !== 'None' && colors('Moustache color', 'moustacheColor')}</>}
          {tab === 'Accessories' && extra === 'Glasses' && <>{choices('Style', 'glasses', 'glasses')}{look.glasses !== 'None' && colors('Frame color', 'frameColor', USUAL_FRAMES[look.character])}</>}
          {tab === 'Accessories' && extra !== 'Glasses' && accessory(EXTRAS[extra].field)}
          {tab === 'Tops' && layer === 'Inner' && <>
            {choices('Type', 'inner', 'jacket')}
            {colors('Color', 'innerColor', INNER_TOPS[look.inner][0])}
            {STRIPED_TOPS.includes(look.inner) && colors('Stripes', 'innerStripes')}
            {look.inner !== 'Tank top' && choices('Sleeves', 'innerSleeves', 'sleeve')}
          </>}
          {tab === 'Tops' && layer === 'Outer' && <>
            {choices('Type', 'outer', 'jacket')}
            {look.outer !== 'None' && colors('Color', 'outerColor', OUTER_COLORS[look.outer])}
            {STRIPED_TOPS.includes(look.outer) && colors('Stripes', 'outerStripes')}
            {look.outer !== 'None' && choices('Sleeves', 'outerSleeves', 'sleeve')}
          </>}
          {tab === 'Bottoms' && <>{choices('Type', 'bottoms', 'trousers')}{colors('Color', 'bottomsColor', BOTTOM_COLORS[look.bottoms])}{STRIPED_BOTTOMS.includes(look.bottoms) && colors('Stripes', 'bottomsStripes')}</>}
          {tab === 'Feet' && foot === 'Shoes' && <>
            {choices('Type', 'footwear', 'shoes')}
            {colors('Color', 'shoes', SHOE_COLORS[look.footwear])}
            {colors('Soles', 'soles')}
          </>}
          {tab === 'Feet' && foot === 'Socks' && <>
            {choices('Length', 'socks', 'socks')}
            {look.socks !== 'None' && <>
              {colors('Color', 'socksColor')}
              {choices('Stripes', 'sockStripes', 'stripes')}
              {colors('Stripe color', 'sockStripesColor')}
            </>}
          </>}
        </div>
        {leaving ? <div className="look-leave" role="alert">
          <span>Leave Without Saving?</span>
          <button type="button" onClick={onBack}>Leave</button>
          <button type="button" className="look-save" onClick={onSave}>Save</button>
        </div> : <button type="button" className="look-save" onClick={() => { setMixing(undefined); onSave(); }}>Save</button>}
      </div>
    </div>
  );
}
