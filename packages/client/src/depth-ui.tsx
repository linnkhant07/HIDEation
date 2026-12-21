import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  CAPTURE_MODES, CAPTURE_RANGE, HEAD_START_CHOICES, HUNT_SPEED_MAX, HUNT_SPEED_MIN, INTERACT_DISTANCE, MAX_HUNT_SEEKERS, ROUND_MINUTE_CHOICES,
  MIN_HUNT_PLAYERS, POWER_NAMES, TEAM_POWERS, deskBody, distance, huntTeamSplit, validHuntSeekerCount, waterAim,
} from '@hop/shared';
import type {
  CaptureEvent, DepthNotice, DepthProfile, DepthRequest, HuntAction, HuntMap, MapDefinition,
  Power, PuzzleRequest, PuzzleView, Station, Vec3,
} from '@hop/shared';
import { isHunt } from './network';
import type { PracticeConnection } from './network';
import type { Readout } from './play';
import type { UseAction } from './interaction';

export type SceneOverlay = {
  paused?: boolean;
  marker?: Vec3;
  // Things used by standing near them. E and left click run the one the game picks.
  actions?: () => readonly UseAction[];
  // `aimed` is the players the center dot is on, nearest first.
  capture?: (aimed: readonly string[]) => void;
};

const EMPTY_PROFILE: DepthProfile = { tools: [], codes: [], radioPeers: [] };
// Aim boxes matching the marker shapes drawn for posts (stations, rescue, recovery, exits) and passes, with a few
// centimetres to spare so the edges are easy to hit. A post stands on the floor, 1 m below its use point, up to 0.31 m
// above it: any part of it can be aimed at.
const post = (at: Vec3) => ({ center: { ...at, y: at.y + 0.31 - 1.31 / 2 }, size: { x: 0.48, y: 1.35, z: 0.38 } });
const PIN = { size: { x: 0.4, y: 0.4, z: 0.4 } };
const CAPTURE_NAMES = { tag: 'Tag', 'name-tag': 'Name-tag code', water: 'Water blaster' };
// Minutes and seconds, such as 14:05, or seconds alone under a minute.
export const clock = (ms: number) => {
  const total = Math.ceil(ms / 1000);
  return total < 60 ? `${total}s` : `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
// The lobby's choices, with the room's own value added when the server was started with another one.
const withCurrent = (choices: readonly number[], current: number) => choices.includes(current) ? choices : [...choices, current].sort((a, b) => a - b);
const SPEED_CHOICES = Array.from({ length: (HUNT_SPEED_MAX - HUNT_SPEED_MIN) / 5 + 1 }, (_, index) => HUNT_SPEED_MIN + index * 5);
const SEEKER_CHOICES = Array.from({ length: MAX_HUNT_SEEKERS }, (_, index) => index + 1);

function PuzzlePanel({ puzzle, send, close }: { puzzle: PuzzleView; send: (request: PuzzleRequest) => void; close: () => void }) {
  const [guess, setGuess] = useState('');
  const [flag, setFlag] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const playing = puzzle.status === 'playing';
  const board = puzzle.board;
  const move = (value: { guess: string } | { cell: number; flag: boolean }) =>
    send({ kind: 'move', sessionId: puzzle.id, seq: puzzle.ack + 1, move: value });

  return <section className="depth-modal" role="dialog" aria-modal="true" aria-label={board.game === 'word' ? 'Codeword puzzle' : 'Minesweeper puzzle'}>
    <div className="modal-top">
      <h2>{board.game === 'word' ? 'Codeword' : 'Minesweeper'}</h2>
      {playing && <span>{Math.max(0, Math.ceil((puzzle.expiresAt - now) / 1000))}s</span>}
      <button type="button" onClick={close}>{playing ? 'Cancel' : 'Close'}</button>
    </div>
    {board.game === 'word' ? <>
      <p>Guess the five-letter word in six tries.</p>
      <div className="word-board" aria-label="Guesses">
        {Array.from({ length: 6 }, (_, row) => {
          const entry = board.guesses[row];
          return <div key={row}>{Array.from({ length: 5 }, (_, col) =>
            <span key={col} className={entry?.marks[col]} aria-label={entry ? `${entry.word[col]} ${entry.marks[col]}` : undefined}>
              {entry?.word[col]}
            </span>)}</div>;
        })}
      </div>
      {playing && <form onSubmit={event => {
        event.preventDefault();
        if (/^[A-Z]{5}$/.test(guess)) { move({ guess }); setGuess(''); }
      }}>
        <label htmlFor="puzzle-guess">Five-letter guess</label>
        <div className="depth-row">
          <input id="puzzle-guess" autoFocus autoComplete="off" maxLength={5} value={guess}
            onChange={event => setGuess(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
          <button type="submit" disabled={guess.length !== 5}>Submit</button>
        </div>
      </form>}
      {board.answer && puzzle.status === 'lost' && <p>Answer: {board.answer}</p>}
    </> : <>
      <p>Reveal the safe cells. There are {board.mines} mines.</p>
      <button type="button" disabled={!playing} aria-pressed={flag} onClick={() => setFlag(!flag)}>{flag ? 'Flag mode on' : 'Flag mode off'}</button>
      <div className="mine-board" style={{ gridTemplateColumns: `repeat(${board.size}, 1fr)` }}>
        {board.cells.map((cell, index) => <button key={index} type="button" data-cell={cell}
          aria-label={`Cell ${index + 1}: ${cell === 0 ? 'clear' : cell}`}
          disabled={!playing || typeof cell === 'number'} onClick={() => move({ cell: index, flag })}>
          {cell === 'flag' ? '⚑' : cell === 'mine' ? '×' : typeof cell === 'number' && cell !== 0 ? cell : ''}
        </button>)}
      </div>
    </>}
    {!playing && <p role="status">
      {puzzle.status === 'won' ? puzzle.reward ? `Solved. Reward: ${POWER_NAMES[puzzle.reward]}.` : 'Practice puzzle solved.'
        : puzzle.status === 'lost' ? 'Puzzle lost.' : puzzle.status === 'expired' ? 'Session expired.' : 'Session cancelled.'}
    </p>}
  </section>;
}

export function DepthUi({ room, map, readout, overlay }: {
  room: PracticeConnection;
  map: MapDefinition;
  readout?: Readout;
  overlay: RefObject<SceneOverlay>;
}) {
  const [profile, setProfile] = useState<DepthProfile>(EMPTY_PROFILE);
  const [puzzle, setPuzzle] = useState<PuzzleView>();
  const [station, setStation] = useState<Station>();
  const [power, setPower] = useState<Power>();
  const [notice, setNotice] = useState<DepthNotice>();
  const [pin, setPin] = useState<DepthNotice['pin']>();
  const [code, setCode] = useState('');
  const [target, setTarget] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [shot, setShot] = useState(0);
  const audio = useRef<AudioContext | undefined>(undefined);
  const dismissedPuzzle = useRef('');
  const notices = useRef({ notice: 0, pin: 0 });
  const hunt = isHunt(room.name) ? map as HuntMap : undefined;
  const round = readout?.round;
  const playerCount = readout?.roster.length ?? 0;
  const seekerOptions = SEEKER_CHOICES.filter(count => validHuntSeekerCount(playerCount, count));
  const chosenSplit = round && seekerOptions.includes(round.seekerCount) ? round.seekerCount : 0;
  const split = huntTeamSplit(playerCount, chosenSplit);
  const player = round?.participants.get(room.sessionId);
  const feet = readout?.self?.position;
  const active = round?.phase === 'hunting' && player?.status === 'active';
  const blackout = round?.phase === 'hunting' && round.blackoutUntilTick > round.tick;
  const practice = !hunt || round?.phase === 'waiting';
  const sight = player?.team === 'seeker' && active;
  const stunned = !!player && !!round && player.stunnedUntilTick > round.tick;
  const nearby = (position: Vec3, range = INTERACT_DISTANCE) =>
    !!feet && distance({ ...feet, y: feet.y + 1 }, position) <= range;
  const canPlayStations = (practice || active) && !stunned;
  const roundMode = round?.captureMode ?? 'tag';
  const opponents = readout?.roster.filter(entry => {
    const other = round?.participants.get(entry.id);
    return other?.status === 'active' && other.team !== player?.team;
  }) ?? [];
  const chosen = opponents.find(entry => entry.id === target) ?? opponents[0];
  // Nobody shut in a closed locker can be caught, and nobody inside one can catch: the door must be opened first.
  const shut = (id: string) => Array.from(room.state.lockers?.values() ?? []).some(slot => slot.occupant === id && !slot.open);
  // Where a player can be hit, as the server judges it: lower down for someone under a desk.
  const body = (id: string, spot: Vec3) => {
    const desk = map.desks?.find(spec => room.state.desks?.get(spec.id)?.occupant === id);
    return desk ? deskBody(desk) : [{ ...spot, y: spot.y + 1 }];
  };
  const armed = sight && !stunned && !puzzle && !shut(room.sessionId);
  const captureCandidates = armed ? opponents.filter(entry => !shut(entry.id) &&
    body(entry.id, entry.position).some(point => nearby(point, CAPTURE_RANGE[roundMode])) &&
    (roundMode !== 'name-tag' || profile.codes.some(record => record.id === entry.id))) : [];
  const aimed = captureCandidates.find(entry => feet &&
    body(entry.id, entry.position).some(point => waterAim(readout?.self?.yaw ?? 0, feet, point)));
  // A tag needs the center dot on the hider.
  const tagTarget = (ids: readonly string[] = []) =>
    ids.map(id => captureCandidates.find(entry => entry.id === id)).find(entry => !!entry);
  const captureTarget = roundMode === 'tag' ? tagTarget(readout?.aimed) : roundMode === 'water' ? aimed : captureCandidates.find(entry => entry.id === target) ?? captureCandidates[0];
  const openExits = hunt?.exits.filter(exit => round?.openExits.includes(exit.id)) ?? [];
  const passes = hunt?.itemSpawns.filter(item => round?.items.get(item.id)?.status === 'available') ?? [];
  const confiscated = Array.from(round?.items ?? []).filter(([, item]) => item.status === 'confiscated');
  const prisoners = readout?.roster.filter(entry => round?.participants.get(entry.id)?.status === 'jailed') ?? [];
  const send = (payload: DepthRequest) => room.send('depth', payload);
  const huntAction = (payload: HuntAction) => room.send('hunt', payload);

  function tone(frequency: number, length: number, volume = 0.055, delay = 0, type: OscillatorType = 'sine') {
    const context = audio.current;
    if (!context || context.state !== 'running') return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(volume * 0.02, start + length);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + length);
  }

  function showNotice(value: DepthNotice) {
    setNotice(value);
    window.clearTimeout(notices.current.notice);
    notices.current.notice = window.setTimeout(() => setNotice(undefined), value.durationMs ?? 4000);
  }

  function unlockAudio() {
    if (!window.AudioContext) return;
    audio.current ??= new AudioContext();
    void audio.current.resume().catch(() => {});
  }

  useEffect(() => {
    const puzzleOff = room.onMessage<PuzzleView>('puzzle', value => {
      if (value.id !== dismissedPuzzle.current) setPuzzle(value);
    });
    const depthOff = room.onMessage<DepthProfile>('depth', setProfile);
    const noticeOff = room.onMessage<DepthNotice>('notice', value => {
      showNotice(value);
      if (value.pin) {
        setPin(value.pin);
        window.clearTimeout(notices.current.pin);
        notices.current.pin = window.setTimeout(() => setPin(undefined), 6500);
      }
      if (value.tone) tone(value.tone === 'alert' ? 180 : 520, 0.24);
    });
    const captureOff = room.onMessage<CaptureEvent>('capture', event => {
      if (event.hiderId === room.sessionId) {
        tone(200, 0.14);
        tone(125, 0.24, 0.055, 0.1);
      } else if (event.seekerId === room.sessionId) {
        tone(310, 0.1);
        tone(465, 0.2, 0.055, 0.075);
      }
    });
    const latchOff = room.onMessage<{ volume: number }>('rescue-latch', ({ volume }) => {
      if (!(volume > 0 && volume <= 1)) return;
      tone(310, 0.07, 0.02 * volume, 0, 'triangle');
      tone(480, 0.035, 0.012 * volume, 0.065, 'triangle');
    });
    const dropped = () => {
      setStation(undefined);
      setPuzzle(undefined);
      setPin(undefined);
    };
    room.onDrop(dropped);
    if (hunt) room.send('depth', { kind: 'sync' });
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      room.onDrop.remove(dropped);
      puzzleOff(); depthOff(); noticeOff(); captureOff(); latchOff();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.clearTimeout(notices.current.notice);
      window.clearTimeout(notices.current.pin);
      void audio.current?.close();
      overlay.current = {};
    };
  }, [room, hunt, overlay]);

  useEffect(() => { if (blackout) tone(85, 0.6); }, [blackout]);
  useEffect(() => { setPin(undefined); setStation(undefined); }, [round?.number]);

  function openStation(item: Station) {
    if (document.pointerLockElement) document.exitPointerLock();
    if (practice) room.send('puzzle', { kind: 'start', stationId: item.id });
    else {
      setPower(player ? TEAM_POWERS[player.team][0] : undefined);
      setStation(item);
    }
  }

  function fire(ids: readonly string[] | undefined) {
    if (!armed || roundMode === 'name-tag') return;
    // The dot as it is at this moment, not as of the last screen update.
    const captured = roundMode === 'tag' ? tagTarget(ids) : captureTarget;
    if (!captured) {
      // The same words whether or not a hider is close, so a miss gives nobody away.
      const text = roundMode === 'tag' ? 'Put the center dot on a hider up close to tag.' : captureCandidates.length ? 'Aim the water blaster at a hider.' : 'No capture target in reach.';
      showNotice({ text, durationMs: 1800 });
      return;
    }
    if (roundMode === 'water') { setShot(value => value + 1); tone(370, 0.12); }
    send({ kind: 'capture', targetId: captured.id });
  }

  // Everything a player here can use. The game offers one only while the center dot is on it.
  function actions(): UseAction[] {
    const list: UseAction[] = [];
    if (canPlayStations) {
      for (const item of map.depth?.stations ?? []) {
        const game = item.game === 'word' ? 'Codeword' : 'Minesweeper';
        list.push({ key: `station:${item.id}`, position: item.position, action: 'play', aim: post(item.position),
          title: `Play ${game}`, run: () => openStation(item) });
      }
    }
    if (!hunt || !active || player?.team !== 'hider' || stunned) return list;
    for (const item of passes) {
      list.push({ key: `pass:${item.id}`, position: item.position, action: 'pickup', aim: PIN,
        title: 'Pick Up', hint: 'Pass', run: () => huntAction({ kind: 'pickup', targetId: item.id }) });
    }
    // Only the first available pass and prisoner are offered at their shared posts.
    const [held] = confiscated;
    if (held) {
      list.push({ key: `recover:${held[0]}`, position: hunt.locker, action: 'recover', aim: post(hunt.locker),
        title: 'Recover Pass', run: () => huntAction({ kind: 'recover', targetId: held[0] }) });
    }
    const [prisoner] = prisoners;
    if (prisoner) {
      list.push({ key: `rescue:${prisoner.id}`, position: hunt.rescue, action: 'rescue', aim: post(hunt.rescue),
        title: `Rescue ${prisoner.name}`, hint: 'Stay close for 2 seconds', run: () => huntAction({ kind: 'rescue', targetId: prisoner.id }) });
    }
    for (const exit of openExits) {
      const name = `${exit.id.charAt(0).toUpperCase()}${exit.id.slice(1)} Exit`;
      list.push(player.inventory.length
        ? { key: `escape:${exit.id}`, position: exit.position, action: 'escape', aim: post(exit.position), title: 'Escape', hint: name,
            run: () => huntAction({ kind: 'escape', targetId: exit.id }) }
        : { key: `escape:${exit.id}`, position: exit.position, action: 'escape', aim: post(exit.position), title: name, hint: 'Find a pass to escape' });
    }
    return list;
  }

  overlay.current = {
    paused: !!(puzzle || station),
    marker: pin?.position,
    actions,
    capture: fire,
  };

  return <>
    {blackout && <div className="blackout-vignette" aria-hidden="true" />}
    {shot > 0 && <div key={shot} className="shot-flash" aria-hidden="true" />}
    {armed && roundMode === 'water' && <div className="aim-mark" aria-hidden="true">+</div>}
    {notice && <p className={`depth-notice ${notice.tone ?? ''}`} role="status">{notice.text}</p>}
    {round && <section className="round-hud" aria-label="Match status">
      <strong>{round.phase === 'waiting' ? (playerCount < MIN_HUNT_PLAYERS ? 'Waiting for players' : 'Ready to start') : round.phase === 'finished' ? `${round.winner === 'hider' ? 'Hiders' : 'Seekers'} win` :
        round.phase === 'head-start' ? 'Head start' : 'Hunt'}</strong>
      {round.phase !== 'waiting' && <span>{clock(round.remainingMs)} · {round.hiderScore}–{round.seekerScore}</span>}
      {player && <span>{player.team} · {stunned ? 'stunned' : player.status} · {player.inventory.length} pass(es)</span>}
      {player && <span>{confiscated.length} confiscated</span>}
      {blackout && <strong>Blackout</strong>}
      {round.hostId === room.sessionId && (round.phase === 'waiting' || round.phase === 'finished') && <>
        {split ? <span>{split.hiders} {split.hiders === 1 ? 'hider' : 'hiders'} · {split.seekers} {split.seekers === 1 ? 'seeker' : 'seekers'}</span> : <span>Invite one player to start.</span>}
        <label htmlFor="team-split">Team split</label>
        <select id="team-split" value={chosenSplit} disabled={!split}
          onChange={event => huntAction({ kind: 'settings', seekerCount: Number(event.target.value) })}>
          <option value={0}>Automatic</option>
          {seekerOptions.map(count => <option key={count} value={count}>{playerCount - count}v{count}</option>)}
        </select>
        <div className="speed-options">
          <label>Hider speed
            <select value={round.hiderSpeed}
              onChange={event => huntAction({ kind: 'settings', hiderSpeed: Number(event.target.value) })}>
              {SPEED_CHOICES.map(speed => <option key={speed} value={speed}>{speed}%</option>)}
            </select>
          </label>
          <label>Seeker speed
            <select value={round.seekerSpeed}
              onChange={event => huntAction({ kind: 'settings', seekerSpeed: Number(event.target.value) })}>
              {SPEED_CHOICES.map(speed => <option key={speed} value={speed}>{speed}%</option>)}
            </select>
          </label>
        </div>
        <div className="speed-options">
          <label>Head start
            <select value={round.headStartSeconds}
              onChange={event => huntAction({ kind: 'settings', headStartSeconds: Number(event.target.value) })}>
              {withCurrent(HEAD_START_CHOICES, round.headStartSeconds).map(seconds => <option key={seconds} value={seconds}>{seconds} s</option>)}
            </select>
          </label>
          <label>Round time
            <select value={round.huntSeconds}
              onChange={event => huntAction({ kind: 'settings', huntSeconds: Number(event.target.value) })}>
              {withCurrent(ROUND_MINUTE_CHOICES.map(minutes => minutes * 60), round.huntSeconds).map(seconds =>
                <option key={seconds} value={seconds}>{Number.isInteger(seconds / 60) ? `${seconds / 60} min` : `${seconds} s`}</option>)}
            </select>
          </label>
        </div>
        <label htmlFor="capture-mode">Capture mode</label>
        <select id="capture-mode" value={roundMode}
          onChange={event => huntAction({ kind: 'mode', mode: event.target.value as typeof roundMode })}>
          {CAPTURE_MODES.map(mode => <option key={mode} value={mode}>{CAPTURE_NAMES[mode]}</option>)}
        </select>
        <button type="button" disabled={playerCount < MIN_HUNT_PLAYERS}
          onClick={() => huntAction({ kind: round.phase === 'waiting' ? 'start' : 'rematch' })}>
          {round.phase === 'waiting' ? 'Start match' : 'Rematch'}
        </button>
      </>}
    </section>}
    {hunt && <aside className="depth-tools" aria-label="Game tools">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Match tools</button>
      {expanded && <>
        {hunt && <>
          <span>{profile.radioPeers.length ? `Radio peers: ${profile.radioPeers.map(peer => {
            const name = readout?.roster.find(entry => entry.id === peer.id)?.name ?? 'Hider';
            return peer.jailed ? `${name} (jailed)` : name;
          }).join(', ')}` : 'No radio peers equipped'}</span>
          {opponents.length > 0 && <label>Target <select value={chosen?.id ?? ''} onChange={event => setTarget(event.target.value)}>
            {opponents.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>}
          {profile.tools.map(tool => {
            const usable = ['stun', 'hint', 'snapshot'].includes(tool.power);
            const cooling = (round?.tick ?? 0) < tool.readyTick;
            return usable ? <button key={tool.power} type="button" disabled={!active || stunned || cooling}
              onClick={() => send({ kind: 'use', power: tool.power, targetId: chosen?.id })}>
              {POWER_NAMES[tool.power]} ×{tool.remaining}{cooling ? ' · recharging' : ''}
            </button> : <span key={tool.power}>{POWER_NAMES[tool.power]} · equipped</span>;
          })}
          {active && round?.hostId === room.sessionId && !round.blackoutUntilTick &&
            <button type="button" onClick={() => send({ kind: 'blackout' })}>Trigger blackout</button>}
        </>}
      </>}
    </aside>}
    {!puzzle && !station && <div className="depth-nearby">
      {captureTarget && roundMode === 'name-tag' ? <form className="depth-row" onSubmit={event => {
        event.preventDefault();
        send({ kind: 'capture', targetId: captureTarget.id, code });
        setCode('');
      }}>
        <label htmlFor="name-tag-code">{captureTarget.name} · tag {profile.codes.find(info => info.id === captureTarget.id)?.code}</label>
        <input id="name-tag-code" inputMode="numeric" value={code} maxLength={4}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
        <button type="submit" disabled={code.length !== 4}>Capture</button>
      </form> : captureTarget && <button type="button" onClick={() => fire(readout?.aimed)}><kbd>F</kbd> {roundMode === 'water' ? 'Splash' : 'Tag'} {captureTarget.name}</button>}
    </div>}
    {station && <section className="depth-modal" role="dialog" aria-modal="true" aria-label="Choose a minigame reward">
      <div className="modal-top"><h2>{station.game === 'word' ? 'Codeword' : 'Minesweeper'}</h2>
        <button type="button" onClick={() => setStation(undefined)}>Cancel</button></div>
      <label>Reward <select value={power} onChange={event => setPower(event.target.value as Power)}>
        {player && TEAM_POWERS[player.team].map(item => <option key={item} value={item}>{POWER_NAMES[item]}</option>)}
      </select></label>
      <button type="button" disabled={!power} onClick={() => {
        room.send('puzzle', { kind: 'start', stationId: station.id, power });
        setStation(undefined);
      }}>Start puzzle</button>
    </section>}
    {puzzle && <PuzzlePanel key={puzzle.id} puzzle={puzzle} send={payload => room.send('puzzle', payload)}
      close={() => {
        dismissedPuzzle.current = puzzle.id;
        if (puzzle.status === 'playing') room.send('puzzle', { kind: 'cancel', sessionId: puzzle.id });
        setPuzzle(undefined);
      }} />}
  </>;
}
