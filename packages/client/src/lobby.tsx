import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  HEAD_START_MAX, HEAD_START_MIN, HUNT_SPEED_MAX, HUNT_SPEED_MIN, MAX_PLAYERS, MAX_TEAM, MIN_HUNT_PLAYERS, ROUND_MINUTES_MAX, ROUND_MINUTES_MIN,
  huntTeamSplit, startBlock, unpackLook,
} from '@hop/shared';
import type { HuntAction, Team } from '@hop/shared';
import type { HuntState } from '@hop/shared/hunt-state';
import { mapChoice } from './map-menu';
import { isHunt } from './network';
import type { PracticeConnection } from './network';
import { createStage } from './stage';
import type { Stage } from './stage';

// The lobby of a match: a menu, with no 3D map behind it, where players gather, choose teams and get ready. Starting the
// game takes everyone to the loading screen and straight into the round. The server owns every rule (hunt-room.ts).

// Where a room is: in its lobby, in a game, or not known until the room's first state arrives. Practice has no lobby.
export function useWhere(room: PracticeConnection | null): 'lobby' | 'game' | undefined {
  const read = () => {
    if (!room) return undefined;
    if (!isHunt(room.name)) return 'game';
    const { round, players } = room.state as HuntState;
    return !players?.size ? undefined : round.phase === 'waiting' ? 'lobby' : 'game';
  };
  const [, refresh] = useState<string>();
  useEffect(() => {
    if (!room) return;
    const changed = () => refresh(read());
    changed();
    room.onStateChange(changed);
    return () => { room.onStateChange.remove(changed); };
  }, [room]);
  return read();
}

type Person = { id: string; name: string; look: string; connected: boolean; ready: boolean; team: Team };

const Tick = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.7 4.7L19.5 7.5" /></svg>;
const Gear = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" />
    <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" /></svg>
);

// One player: their character in a circle, with their name. Without a person, a place still waiting for one.
function Seat({ person, stage, host, you }: { person?: Person; stage?: Stage; host?: boolean; you?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const look = person?.look;
  useEffect(() => (look ? stage?.picture(canvas.current!, unpackLook(look), 'lobby') : undefined), [stage, look]);
  if (!person) return <li className="seat seat-empty"><span className="seat-face" aria-hidden="true">+</span><b>Waiting…</b></li>;
  return (
    <li className={person.connected ? 'seat' : 'seat seat-gone'} style={{ '--shirt': unpackLook(person.look).outerColor } as CSSProperties}>
      <span className="seat-face">
        <canvas ref={canvas} aria-hidden="true" />
        {host && <em>HOST</em>}
        {!host && person.ready && <i className="seat-ready" role="img" aria-label="Ready"><Tick /></i>}
      </span>
      <b>{person.connected ? person.name : 'Reconnecting…'}{you && <small> (You)</small>}</b>
    </li>
  );
}

function Slider({ label, value, min, max, step, show, ends, onChange }: {
  label: string; value: number; min: number; max: number; step: number; show: (value: number) => string; ends: [string, string]; onChange?: (value: number) => void;
}) {
  // While the slider moves it shows the player's own hand. The room's value takes over once it has caught up.
  const [mine, setMine] = useState<number>();
  useEffect(() => { if (mine === value) setMine(undefined); }, [mine, value]);
  const shown = mine ?? value;
  const part = Math.min(1, Math.max(0, (shown - min) / (max - min)));
  return (
    <label className="slider" style={{ '--part': `${part * 100}%` } as CSSProperties}>
      <span><span>{label}</span><b>{show(shown)}</b></span>
      <input type="range" aria-label={label} aria-valuetext={show(shown)} min={min} max={max} step={step} value={shown} disabled={!onChange}
        onChange={event => { const next = Number(event.target.value); setMine(next); onChange?.(next); }} />
      <span className="slider-ends" aria-hidden="true"><small>{ends[0]}</small><small>{ends[1]}</small></span>
    </label>
  );
}

const minutes = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} ${value === 1 ? 'minute' : 'minutes'}`;
const percent = (value: number) => `${value}%`;
const SPEED = { min: HUNT_SPEED_MIN, max: HUNT_SPEED_MAX, step: 5, show: percent, ends: [percent(HUNT_SPEED_MIN), percent(HUNT_SPEED_MAX)] as [string, string] };

function Settings({ round, send, onClose }: { round: HuntState['round']; send?: (action: HuntAction) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const change = (key: 'headStartSeconds' | 'huntSeconds' | 'hiderSpeed' | 'seekerSpeed', scale = 1) =>
    send && ((value: number) => send({ kind: 'settings', [key]: value * scale }));
  return (
    <dialog ref={dialog} className="lobby-settings" aria-label="Settings" onClose={onClose}>
      <header><h2>Settings</h2><button type="button" aria-label="Close" onClick={onClose}>✕</button></header>
      <Slider label="Head Start" value={round.headStartSeconds} min={HEAD_START_MIN} max={HEAD_START_MAX} step={5} show={value => `${value} seconds`}
        ends={[`${HEAD_START_MIN} s`, `${HEAD_START_MAX} s`]} onChange={change('headStartSeconds')} />
      <Slider label="Round Time" value={round.huntSeconds / 60} min={ROUND_MINUTES_MIN} max={ROUND_MINUTES_MAX} step={1} show={minutes}
        ends={[`${ROUND_MINUTES_MIN} min`, `${ROUND_MINUTES_MAX} min`]} onChange={change('huntSeconds', 60)} />
      <Slider label="Hider Speed" value={round.hiderSpeed} {...SPEED} onChange={change('hiderSpeed')} />
      <Slider label="Seeker Speed" value={round.seekerSpeed} {...SPEED} onChange={change('seekerSpeed')} />
      <footer>
        {send ? <button type="button" className="lobby-reset" onClick={() => send({ kind: 'reset' })}>Reset to Default</button> : <span />}
        <button type="button" className="lobby-done" onClick={onClose}>Done</button>
      </footer>
    </dialog>
  );
}

export function Lobby({ room, busy, copied, onCopy, onLeave }: {
  room: PracticeConnection; busy: boolean; copied: string; onCopy: () => void; onLeave: () => void;
}) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh(count => count + 1);
    room.onStateChange(changed);
    return () => { room.onStateChange.remove(changed); };
  }, [room]);

  // The characters are drawn by one small 3D view that itself is never seen.
  const studio = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>();
  useEffect(() => {
    try {
      const made = createStage(studio.current!);
      setStage(made);
      return () => made.dispose();
    } catch {
      // Without WebGL the circles stay empty, and the lobby still works.
    }
  }, []);
  const [settings, setSettings] = useState(false);

  const state = room.state as HuntState;
  const { round } = state;
  const send = (action: HuntAction) => room.send('hunt', action);
  const hosting = round.hostId === room.sessionId;
  const people = Array.from(state.players, ([id, player]): Person => {
    const seat = round.seats.get(id);
    return { id, name: player.name, look: player.look, connected: player.connected, ready: seat?.ready ?? false, team: seat?.team ?? 'hider' };
  });
  const me = people.find(({ id }) => id === room.sessionId);
  const others = people.filter(({ id }) => id !== round.hostId);
  const readyCount = others.filter(({ ready }) => ready).length;
  const block = startBlock(round);
  const selected = round.teamMode === 'selected';
  const split = huntTeamSplit(people.length, round.seekerCount);
  const map = mapChoice(room.name);
  const seat = (person: Person) => <Seat key={person.id} person={person} stage={stage} host={person.id === round.hostId} you={person === me} />;

  // Places still open go to the hiders first, as far as that team can grow.
  const hiders = people.filter(({ team }) => team === 'hider');
  const seekers = people.filter(({ team }) => team === 'seeker');
  const open = MAX_PLAYERS - people.length;
  const openHiders = Math.min(open, MAX_TEAM - hiders.length);
  const empty = (count: number) => Array.from({ length: count }, (_, index) => <Seat key={`open-${index}`} />);
  const box = (team: Team, title: string, members: Person[], free: number) => (
    <section className={`lobby-team lobby-${team}`} aria-label={title} style={{ flexGrow: Math.max(1, members.length + free) }}>
      <header>
        <h2>{title} <small>{members.length}</small></h2>
        {me && me.team !== team && members.length < MAX_TEAM && <button type="button" aria-label={`Join ${title}`} onClick={() => send({ kind: 'team', team })}>Join</button>}
      </header>
      <ul>{members.map(seat)}{empty(free)}</ul>
    </section>
  );

  // Taking one from a team gives it to the other, so the two always add up to everyone here.
  const size = (title: string, team: Team) => {
    const count = split?.[team === 'hider' ? 'hiders' : 'seekers'];
    const step = (by: number) => {
      const next = split && split.seekers + (team === 'seeker' ? by : -by);
      const fits = !!next && next < people.length && next <= MAX_TEAM && people.length - next <= MAX_TEAM;
      return <button type="button" aria-label={`${by > 0 ? 'More' : 'Fewer'} ${title}`} disabled={!fits}
        onClick={() => send({ kind: 'settings', seekerCount: next })}>{by > 0 ? '+' : '−'}</button>;
    };
    return (
      <div className={`lobby-size lobby-${team}`} role="group" aria-label={title}>
        <span>{title}</span>
        <div>{hosting && step(-1)}<b>{count ?? '–'}</b>{hosting && step(1)}</div>
      </div>
    );
  };

  const note = block === 'players' ? `Waiting for players (at least ${MIN_HUNT_PLAYERS})` : block === 'teams' ? 'Each team needs a player'
    : block === 'ready' ? `${readyCount} of ${others.length} ready` : hosting ? 'Everyone is ready' : 'Waiting for the host to start';
  return (
    <section className="lobby" aria-label="Lobby">
      <div className="lobby-back" style={map?.picture ? { backgroundImage: `url(${map.picture})` } : undefined} aria-hidden="true" />
      <div ref={studio} className="lobby-studio" aria-hidden="true" />
      <header className="lobby-top">
        <button type="button" className="look-back" disabled={busy} onClick={onLeave}>← Leave</button>
        {hosting ? (
          <div className="map-switch" role="group" aria-label="Teams">
            <button type="button" aria-pressed={!selected} onClick={() => send({ kind: 'settings', teamMode: 'random' })}>Random</button>
            <button type="button" aria-pressed={selected} onClick={() => send({ kind: 'settings', teamMode: 'selected' })}>Selected</button>
          </div>
        ) : <p className="map-switch lobby-mode">{selected ? 'Selected' : 'Random'}</p>}
        <div className="lobby-code"><span>Room Code</span> <code data-testid="room-code">{room.roomId}</code>
          <button type="button" onClick={onCopy}>{copied === 'Copied' ? 'Copied' : 'Copy'}</button>
        </div>
      </header>
      {copied && copied !== 'Copied' && <p className="lobby-copied" role="status">{copied}</p>}
      <div className="lobby-teams">
        {selected ? <>{box('hider', 'Hiders', hiders, openHiders)}{box('seeker', 'Seekers', seekers, open - openHiders)}</> : (
          <section className="lobby-team" aria-label="Players">
            <header><h2>Players <small>{people.length}</small></h2></header>
            <ul>{people.map(seat)}{empty(open)}</ul>
          </section>
        )}
      </div>
      <div className="lobby-bottom">
        <div className="lobby-setup">
          <button type="button" className="lobby-gear" onClick={() => setSettings(true)}><Gear /> Settings</button>
          <div className="lobby-map" style={map?.picture ? { backgroundImage: `linear-gradient(0deg, #0a1730e8, #0a173000 60%), url(${map.picture})` } : undefined}>
            <small>Map</small><b>{map?.name}</b>
          </div>
        </div>
        {!selected && <div className="lobby-sizes">{size('Hiders', 'hider')}{size('Seekers', 'seeker')}</div>}
        <div className="lobby-go">
          <p role="status">{note}</p>
          {hosting ? <button type="button" className="map-start" disabled={!!block || busy} onClick={() => send({ kind: 'start' })}>Start Game</button>
            : <button type="button" className="map-start" aria-pressed={!!me?.ready} onClick={() => send({ kind: 'ready', ready: !me?.ready })}>{me?.ready && <Tick />}Ready</button>}
        </div>
      </div>
      {settings && <Settings round={round} send={hosting ? send : undefined} onClose={() => setSettings(false)} />}
    </section>
  );
}
