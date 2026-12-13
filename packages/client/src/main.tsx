import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { MAX_PLAYERS, DEFAULT_MAP, SIM_HZ } from '@hop/shared';
import { enterRoom, roomMap } from './network';
import type { GameMode, PracticeConnection } from './network';
import { startPlay } from './play';
import type { Readout } from './play';
import { positionText } from './yard';
import { DepthUi } from './depth-ui';
import { LockerHud } from './inventory-ui';
import { CctvUi } from './cctv-ui';
import type { CctvOverlay } from './cctv-ui';
import { ElevatorUi } from './elevator-ui';
import type { ElevatorOverlay } from './elevator-ui';
import { CAMERA_MODES, cameraMode } from './camera';
import type { SceneOverlay } from './depth-ui';
import './style.css';

const isFixture = new URLSearchParams(window.location.search).has('fixture');

function App() {
  const [room, setRoom] = useState<PracticeConnection | null>(null);
  const [guest, setGuest] = useState('');
  const [mode, setMode] = useState<GameMode>('practice');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [readout, setReadout] = useState<Readout>();
  const [showDetails, setShowDetails] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  const [showInventory, setShowInventory] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const host = useRef<HTMLDivElement>(null);
  const view = useSyncExternalStore(cameraMode.subscribe, cameraMode.get);
  const overlay = useRef<SceneOverlay>({});
  const cctv = useRef<CctvOverlay>({});
  const lifts = useRef<ElevatorOverlay>({});
  const map = roomMap(room?.name);

  useEffect(() => {
    try {
      // The match HUD, the CCTV screen and the elevator panel each add to what the game loop sees: pauses, prompts
      // and the CCTV camera.
      return startPlay(host.current!, room, setReadout, setRenderError, isFixture, () => {
        const match = overlay.current;
        const screen = cctv.current;
        const lift = lifts.current;
        return {
          ...match, paused: match.paused || screen.paused || lift.paused, cctv: screen.cameraId, cctvTurn: screen.turn,
          actions: () => [...(match.actions?.() ?? []), ...(screen.actions?.() ?? []), ...(lift.actions?.() ?? [])],
        };
      });
    } catch {
      setRenderError('The 3D view needs a browser with WebGL 2 enabled.');
    }
  }, [room]);

  useEffect(() => {
    if (!room) return;
    const closed = (closeCode: number) => {
      setRoom(null);
      if (closeCode !== 4000) setError('The room connection closed. Create a room or join again.');
    };
    room.onLeave(closed);
    return () => { room.onLeave.remove(closed); };
  }, [room]);

  async function connect(event: FormEvent<HTMLFormElement>, joining: boolean) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const joined = await enterRoom(guest, joining ? code : undefined, mode);
      setRenderError('');
      setReadout(undefined);
      setCopyStatus('');
      setRoom(joined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not connect to the room.');
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!room || busy) return;
    setBusy(true);
    try {
      await room.leave();
    } finally {
      setBusy(false);
      setRoom(null);
      setRenderError('');
      setShowDetails(false);
      setShowControls(false);
      setShowRoster(false);
      setShowInventory(false);
    }
  }

  async function copyCode() {
    if (!room) return;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(room.roomId);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Select the code to copy it.');
    }
  }

  if (isFixture) return (
    <main className="play-screen">
      <div ref={host} className="yard" />
      <header className="room-bar">
        <div className="room-info"><h1>{DEFAULT_MAP.name} fixture</h1><a href="/">Back to menu</a></div>
      </header>
      {renderError && <div className="render-error" role="alert">{renderError}</div>}
    </main>
  );

  const count = readout?.roster.length ?? 0;
  return (
    <main className={room ? 'play-screen' : 'menu-screen'}>
      <div ref={host} className="yard" />
      {!room ? (
        <section className="menu" aria-label="Main menu">
          <div className="studio">LINNKAR STUDIOS</div>
          <div className="identity">
            <h1>HOP<span>.</span></h1>
            <p>Hide or get Punished</p>
          </div>
          <form onSubmit={event => void connect(event, false)}>
            <label htmlFor="guest">Guest name</label>
            <input id="guest" autoComplete="nickname" placeholder="Optional" value={guest} maxLength={22}
              onChange={event => setGuest(event.target.value)} />
            <label htmlFor="game-mode">Room mode (host only)</label>
            <select id="game-mode" value={mode} onChange={event => setMode(event.target.value as GameMode)}>
              <option value="practice">Office Tower practice</option>
              <option value="office-hunt">Office Tower match</option>
              <option value="hunt">Fixture match</option>
            </select>
            <button type="submit" disabled={busy}>Create private room <span aria-hidden="true">↗</span></button>
          </form>
          <form className="join" onSubmit={event => void connect(event, true)}>
            <label htmlFor="room-code">Room code</label>
            <div>
              <input id="room-code" placeholder="10 characters" autoComplete="off" spellCheck={false}
                value={code} maxLength={10} onChange={event => setCode(event.target.value.toUpperCase())} />
              <button type="submit" disabled={busy || !code.trim()}>Join</button>
            </div>
          </form>
          {busy && <p role="status">Connecting…</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      ) : (
        <>
          <header className="room-bar">
            <div className="room-info">
              <h1>{map.name}</h1>
              <div className="room-code"><span>Room code</span> <code data-testid="room-code">{room.roomId}</code>
                <button type="button" onClick={() => void copyCode()}>{copyStatus === 'Copied' ? 'Copied' : 'Copy'}</button>
              </div>
              {copyStatus && copyStatus !== 'Copied' && <small role="status">{copyStatus}</small>}
            </div>
            <div className="room-actions">
              <button type="button" aria-expanded={showRoster} onClick={() => setShowRoster(!showRoster)}
                aria-label={`Players ${count} of ${MAX_PLAYERS}`}>{count}/{MAX_PLAYERS} players</button>
              <button type="button" onClick={() => void leave().catch(() => setError('The room connection closed.'))}
                disabled={busy}>Leave room</button>
            </div>
          </header>
          <DepthUi key={room.roomId} room={room} map={map} readout={readout} overlay={overlay} />
          <CctvUi key={`cctv-${room.roomId}`} room={room} map={map} readout={readout} overlay={cctv} />
          <ElevatorUi key={`lifts-${room.roomId}`} room={room} map={map} readout={readout} overlay={lifts} />
          <LockerHud key={`lockers-${room.roomId}`} room={room} readout={readout}
            open={showInventory} setOpen={setShowInventory} />
          {showRoster && <ul className="roster" aria-label="Room players">
            {readout?.roster.map(player => <li key={player.id}>{player.name}{player.id === room.sessionId && ' (you)'}
              {readout.round?.participants.has(player.id) && <small> · {readout.round.participants.get(player.id)?.team}</small>}
            </li>)}
          </ul>}
          <footer className="hud-bar">
            {readout?.nearby && <div className="hud-status">
              <span className={readout.nearbyActive ? 'signal active' : 'signal'} />
              {readout.nearby.label} {readout.nearbyActive ? 'on' : 'off'}
            </div>}
            <div className="hud-actions">
              {CAMERA_MODES.length > 1 && <button type="button" className="camera-toggle" data-camera={view}
                title="Switch camera (V)"
                aria-label={`Camera: ${view === 'first' ? 'first person' : 'third person'}. Switch with V.`}
                onClick={event => { cameraMode.toggle(); event.currentTarget.blur(); }}>
                <span aria-hidden="true">🎥</span> {view === 'first' ? '1P' : '3P'}
              </button>}
              <button type="button" aria-expanded={showControls} onClick={() => setShowControls(!showControls)}>Controls</button>
              <button type="button" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>Diagnostics</button>
            </div>
          </footer>
          {showControls && <aside className="controls" aria-label="Controls">
            <p><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> Move</p>
            <p>Click the 3D view once to look with the mouse, or use arrow keys</p>
            <p><kbd>E</kbd> / <kbd>Left click</kbd> Use the prompt (doors, lockers, CCTV, elevators, rescue…) <kbd>F</kbd> Tag <kbd>Tab</kbd> Inventory</p>
            <p><kbd>V</kbd> Switch first and third person</p>
            <p><kbd>Shift</kbd> Sprint <kbd>C</kbd> Sneak <kbd>Esc</kbd> Release mouse</p>
          </aside>}
          {showDetails && <aside className="diagnostics" aria-label="Developer diagnostics">
            <dl>
              <dt>Server position</dt><dd data-testid="server-position">{readout?.self ? positionText(readout.self.position) : 'Waiting…'}</dd>
              <dt>Input ACK</dt><dd>{readout?.ack ?? 0}</dd>
              <dt>Network RTT</dt><dd>{readout?.ping === undefined ? '—' : `${readout.ping} ms`}</dd>
              <dt>Client FPS</dt><dd>{readout?.fps ?? '—'}</dd>
              <dt>Server simulation</dt><dd>{SIM_HZ} Hz</dd>
            </dl>
          </aside>}
        </>
      )}
      {renderError && <div className="render-error" role="alert">{renderError}</div>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
