import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { MAX_NAME, MAX_PLAYERS, DEFAULT_MAP, SIM_HZ, nameSoFar } from '@hop/shared';
import { enterRoom, resumeRoom, roomMap } from './network';
import { VoiceUi } from './voice-ui';
import type { GameMode, PracticeConnection } from './network';
import { startPlay } from './play';
import type { Readout } from './play';
import { positionText } from './yard';
import { DepthUi } from './depth-ui';
import { LockerHud } from './inventory-ui';
import { CctvUi } from './cctv-ui';
import type { CctvOverlay } from './cctv-ui';
import type { SceneOverlay } from './depth-ui';
import './style.css';

const savedRoomKey = 'hop.reconnect';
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
  const [reconnecting, setReconnecting] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  // The room whose 3D view has drawn its first frame. Until it has, the loading screen covers the room.
  const [shown, setShown] = useState<PracticeConnection | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<SceneOverlay>({});
  const cctv = useRef<CctvOverlay>({});
  const map = roomMap(room?.name);

  useEffect(() => {
    const start = () => {
      try {
        // The match HUD and the CCTV screen each add to what the game loop sees: pauses, objects to use and the CCTV
        // camera.
        return startPlay(host.current!, room, setReadout, setRenderError, isFixture, () => {
          const match = overlay.current;
          const screen = cctv.current;
          return {
            ...match, paused: match.paused || screen.paused || (room !== null && !room.connection.isOpen), cctv: screen.cameraId, cctvTurn: screen.turn,
            actions: () => [...(match.actions?.() ?? []), ...(screen.actions?.() ?? [])],
          };
        });
      } catch {
        setRenderError('The 3D view needs a browser with WebGL 2 enabled.');
      }
    };
    // The menu shows a saved picture of the Office Tower (public/menu-tower.jpg, from `pnpm menu-picture`): drawing the
    // tower itself would take seconds, with the page unable to answer meanwhile. The fixture preview draws at once.
    // A room's map takes seconds to build, all at once, and the page cannot draw while it does, so the loading screen is
    // drawn first: its bar moves on the compositor, which carries on through the build. Once the map's first frame is
    // drawn, the screen fades out.
    if (isFixture) return start();
    if (!room) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const pending = new Set<() => void>();
    // After the next frame is drawn, or a moment later in a tab the browser is not drawing, such as one in the background.
    const afterFrame = (then: () => void) => {
      let done = false;
      const run = () => {
        if (done || cancelled) return;
        done = true;
        pending.delete(clear);
        then();
      };
      const [frame, timer] = [requestAnimationFrame(() => setTimeout(run, 0)), setTimeout(run, 150)];
      const clear = () => { cancelAnimationFrame(frame); clearTimeout(timer); };
      pending.add(clear);
    };
    afterFrame(() => {
      stop = start();
      afterFrame(() => setShown(room));
    });
    return () => {
      cancelled = true;
      for (const clear of pending) clear();
      stop?.();
    };
  }, [room]);

  useEffect(() => {
    if (isFixture) return;
    const token = sessionStorage.getItem(savedRoomKey);
    if (!token) return;
    setBusy(true);
    void resumeRoom(token).then(setRoom, () => {
      sessionStorage.removeItem(savedRoomKey);
      setError('Your previous room is no longer available.');
    }).finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!room) return;
    const remember = () => sessionStorage.setItem(savedRoomKey, room.reconnectionToken);
    const dropped = () => setReconnecting(true);
    const resumed = () => queueMicrotask(() => {
      remember();
      setReconnecting(false);
      room.send('depth', { kind: 'sync' });
    });
    const closed = (closeCode: number) => {
      sessionStorage.removeItem(savedRoomKey);
      setReconnecting(false);
      setRoom(null);
      if (closeCode !== 4000) setError('The room connection closed. Create a room or join again.');
    };
    remember();
    room.onDrop(dropped);
    room.onReconnect(resumed);
    room.onLeave(closed);
    return () => {
      room.onDrop.remove(dropped);
      room.onReconnect.remove(resumed);
      room.onLeave.remove(closed);
    };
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
      sessionStorage.removeItem(savedRoomKey);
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
            <input id="guest" autoComplete="nickname" placeholder="Optional" value={guest} maxLength={MAX_NAME}
              aria-describedby="guest-rule" onChange={event => setGuest(nameSoFar(event.target.value))} />
            <small id="guest-rule">English letters and numbers, up to {MAX_NAME}.</small>
            <label htmlFor="game-mode">Room mode (host only)</label>
            <select id="game-mode" value={mode} onChange={event => setMode(event.target.value as GameMode)}>
              <option value="practice">Test Map practice</option>
              <option value="office-hunt">Test Map match</option>
              <option value="tower-practice">Office Tower practice</option>
              <option value="tower-hunt">Office Tower match</option>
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
          {reconnecting && <div className="network-status" role="status">Reconnecting to room…</div>}
          <div className={shown === room ? 'loading-screen done' : 'loading-screen'} role="status" aria-live="polite"
            aria-hidden={shown === room}>
            <div className="loading-card">
              <div className="studio">LINNKAR STUDIOS</div>
              <p className="loading-map">{map.name}</p>
              <div className="loading-bar" aria-hidden="true"><span /></div>
              <p className="loading-note">{shown === room ? 'Ready' : 'Building the map…'}</p>
              <p className="loading-code">Room code <code>{room.roomId}</code></p>
            </div>
          </div>
          <VoiceUi room={room} />
          <DepthUi key={room.roomId} room={room} map={map} readout={readout} overlay={overlay} />
          <CctvUi key={`cctv-${room.roomId}`} room={room} map={map} readout={readout} overlay={cctv} />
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
              <button type="button" aria-expanded={showControls} onClick={() => setShowControls(!showControls)}>Controls</button>
              <button type="button" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>Diagnostics</button>
            </div>
          </footer>
          {showControls && <aside className="controls" aria-label="Controls">
            <p><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> Move</p>
            <p>Click the 3D view once to look with the mouse, or use arrow keys</p>
            <p>Point the center dot at something, then <kbd>E</kbd> / <kbd>Left click</kbd> to use it (doors, lockers, drawers and cabinets, CCTV, elevator buttons, rescue…) <kbd>H</kbd> Hide in / exit a large locker <kbd>F</kbd> Tag the hider under the dot <kbd>Tab</kbd> Inventory</p>
            <p>Hold <kbd>Left Alt</kbd> to look around without turning your body</p>
            <p><kbd>Shift</kbd> Sprint <kbd>C</kbd> Sneak <kbd>Esc</kbd> Release mouse</p>
          </aside>}
          {showDetails && <aside className="diagnostics" aria-label="Developer diagnostics">
            <dl>
              <dt>Server position</dt><dd data-testid="server-position">{readout?.self ? positionText(readout.self.position) : 'Waiting…'}</dd>
              <dt>View</dt><dd data-testid="view-angles">{readout?.view ? `${readout.view.yaw.toFixed(4)}, ${readout.view.pitch.toFixed(4)}` : '—'}</dd>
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
