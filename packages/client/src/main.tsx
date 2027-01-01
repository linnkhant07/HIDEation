import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { DEFAULT_LOOK, MAX_NAME, MAX_PLAYERS, DEFAULT_MAP, ROOM_CODE_LENGTH, SIM_HZ, cleanName, nameSoFar, packLook } from '@hop/shared';
import type { PlayerLook } from '@hop/shared';
import { MapMenu } from './map-menu';
import type { Play } from './map-menu';
import { Customize, CustomizeButton, MenuStage, saveLook, savedLook } from './customize';
import type { Stage } from './stage';
import { enterRoom, isHunt, resumeRoom, roomMap } from './network';
import { VoiceUi } from './voice-ui';
import { ChatUi } from './chat-ui';
import type { GameMode, PracticeConnection } from './network';
import { startPlay } from './play';
import type { Readout } from './play';
import { positionText } from './yard';
import { DepthUi } from './depth-ui';
import { Lobby, useWhere } from './lobby';
import { LockerHud } from './inventory-ui';
import { CctvUi } from './cctv-ui';
import type { CctvOverlay } from './cctv-ui';
import type { SceneOverlay } from './depth-ui';
import './style.css';

const savedRoomKey = 'hop.reconnect';
const viewKey = 'hop.view';
const savedThirdPerson = () => { try { return localStorage.getItem(viewKey) === 'third'; } catch { return false; } };
const isFixture = new URLSearchParams(window.location.search).has('fixture');

const StudioName = () => <div className="studio">Linn<span>kar</span> <small>Studios</small></div>;

function App() {
  const [room, setRoom] = useState<PracticeConnection | null>(null);
  const [guest, setGuest] = useState('');
  // How the player looks: undefined until they choose, and what they are trying on while customizing.
  const [look, setLook] = useState(savedLook);
  const [trying, setTrying] = useState<PlayerLook>();
  const [customized, setCustomized] = useState(false);
  const [stage, setStage] = useState<Stage>();
  const [code, setCode] = useState('');
  // Choosing the map for a new room.
  const [choosing, setChoosing] = useState<Play>();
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
  // The menu Escape opens over the game, and the camera's place, which V or the menu switches.
  const [menuOpen, setMenuOpen] = useState(false);
  const [thirdPerson, setThirdPerson] = useState(savedThirdPerson);
  const menuRef = useRef(false);
  const thirdRef = useRef(thirdPerson);
  menuRef.current = menuOpen;
  thirdRef.current = thirdPerson;
  const toggleView = () => setThirdPerson(third => {
    try { localStorage.setItem(viewKey, third ? 'first' : 'third'); } catch { /* private browsing */ }
    return !third;
  });
  // A match waits in its lobby, a menu, until the host starts it. Practice goes straight to the map.
  const where = useWhere(room);
  const inGame = where === 'game';
  // Whether the 3D view has drawn its first frame. Until it has, the loading screen covers the room.
  const [shown, setShown] = useState(false);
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
            ...match, paused: match.paused || screen.paused || menuRef.current || (room !== null && !room.connection.isOpen),
            cctv: screen.cameraId, cctvTurn: screen.turn,
            thirdPerson: thirdRef.current, toggleView, openMenu: () => setMenuOpen(true),
            actions: () => [...(match.actions?.() ?? []), ...(screen.actions?.() ?? [])],
          };
        });
      } catch {
        setRenderError('The 3D view needs a browser with WebGL 2 enabled.');
      }
    };
    // The menu has its own small view of the player's character (stage.ts); this one starts with a room. The fixture preview
    // draws at once.
    // A room's map takes seconds to build, all at once, and the page cannot draw while it does, so the loading screen is
    // drawn first: its bar moves on the compositor, which carries on through the build. Once the map's first frame is
    // drawn, the screen fades out.
    if (isFixture) return start();
    if (!room || !inGame) return;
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
      afterFrame(() => setShown(true));
    });
    return () => {
      cancelled = true;
      for (const clear of pending) clear();
      stop?.();
      setShown(false);
      setReadout(undefined);
      setRenderError('');
    };
  }, [room, inGame]);

  // The round begins once every player has the map on screen.
  const phase = readout?.round?.phase;
  useEffect(() => {
    if (room && shown && phase === 'loading' && !reconnecting) room.send('hunt', { kind: 'loaded' });
  }, [room, shown, phase, reconnecting]);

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

  // Making a room starts with choosing its map.
  const chooseMap = (play: Play) => {
    if (busy || !cleanName(guest)) return;
    setError('');
    setChoosing(play);
  };
  // Makes a room of this kind, or joins the one with the code.
  async function connect(to: { mode: GameMode } | { code: string }) {
    if (busy || !cleanName(guest)) return;
    setBusy(true);
    setError('');
    try {
      const joined = await enterRoom(guest, to, look);
      setRenderError('');
      setReadout(undefined);
      setCopyStatus('');
      setCustomized(false);
      setChoosing(undefined);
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
      setMenuOpen(false);
    }
  }

  // Back to the game: the mouse is grabbed again for looking (the browser may make the player click the view first).
  function resume() {
    setMenuOpen(false);
    const canvas = host.current?.querySelector('canvas');
    try { void Promise.resolve(canvas?.requestPointerLock()).catch(() => {}); } catch { /* clicking the view grabs it */ }
  }
  useEffect(() => {
    if (!menuOpen) return;
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'Escape' || event.repeat) return;
      event.preventDefault();
      setMenuOpen(false);
    };
    // Opened by Escape itself: that same press must not close it again.
    const timer = setTimeout(() => window.addEventListener('keydown', key), 0);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', key); };
  }, [menuOpen]);
  useEffect(() => { if (!inGame) setMenuOpen(false); }, [inGame]);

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

  const closeCustomize = (save: boolean) => {
    if (save && trying) {
      saveLook(trying);
      setLook(trying);
    }
    setTrying(undefined);
    setCustomized(true);
  };
  const count = readout?.roster.length ?? 0;
  const match = !!room && isHunt(room.name);
  const ready = shown && phase !== 'loading';
  return (
    <main className={inGame ? 'play-screen' : 'menu-screen'}>
      <div ref={host} className="yard" />
      {!room && !choosing && <MenuStage view={trying ? 'studio' : 'caught'} look={trying ?? look ?? DEFAULT_LOOK} name={cleanName(guest)} onStage={setStage} />}
      {!room && trying ? (
        <Customize name={guest} onName={typed => setGuest(nameSoFar(typed))} stage={stage} look={trying} onChange={setTrying} changed={packLook(trying) !== packLook(look ?? DEFAULT_LOOK)}
          onSave={() => closeCustomize(true)} onBack={() => closeCustomize(false)} />
      ) : !room && choosing ? (
        <MapMenu play={choosing} busy={busy} error={error} onStart={mode => void connect({ mode })} onBack={() => { setError(''); setChoosing(undefined); }} />
      ) : !room ? <>
        <section className="menu" aria-label="Main menu">
          <StudioName />
          <div className="identity">
            <h1>HOP<span>.</span></h1>
            <p>Hide or get Punished</p>
          </div>
          <form onSubmit={(event: FormEvent) => { event.preventDefault(); chooseMap('match'); }}>
            <label htmlFor="guest">Player Name</label>
            <input id="guest" autoComplete="nickname" placeholder="Required" required value={guest} maxLength={MAX_NAME}
              onChange={event => setGuest(nameSoFar(event.target.value))} />
            <button type="submit" className="create" disabled={busy || !cleanName(guest)}>Create Private Room <span aria-hidden="true">↗</span></button>
            <button type="button" className="practice" disabled={busy || !cleanName(guest)} onClick={() => chooseMap('practice')}>Practice</button>
          </form>
          <form className="join" onSubmit={(event: FormEvent) => { event.preventDefault(); if (code.trim()) void connect({ code }); }}>
            <label htmlFor="room-code">Room Code</label>
            <div>
              <input id="room-code" placeholder="5 Characters" autoComplete="off" spellCheck={false}
                value={code} maxLength={ROOM_CODE_LENGTH} onChange={event => setCode(event.target.value.toUpperCase())} />
              <button type="submit" disabled={busy || !cleanName(guest) || !code.trim()}>Join</button>
            </div>
          </form>
          {busy && <p role="status">Connecting…</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
        <CustomizeButton focused={customized} onClick={() => setTrying(look ?? DEFAULT_LOOK)} />
      </> : !inGame ? (where === 'lobby' && (
        <Lobby room={room} busy={busy} copied={copyStatus} onCopy={() => void copyCode()} onLeave={() => void leave().catch(() => setError('The room connection closed.'))} />
      )) : (
        <>
          <header className="room-bar">
            <div className="room-info">
              <h1>{map.name}</h1>
            </div>
            <div className="room-actions">
              {(match || count > 1) && <button type="button" aria-expanded={showRoster} onClick={() => setShowRoster(!showRoster)}
                aria-label={`Players ${count} of ${MAX_PLAYERS}`}>{count}/{MAX_PLAYERS} players</button>}
              <button type="button" onClick={() => void leave().catch(() => setError('The room connection closed.'))}
                disabled={busy}>Leave room</button>
            </div>
          </header>
          <div className={ready ? 'loading-screen done' : 'loading-screen'} role="status" aria-live="polite"
            aria-hidden={ready}>
            <div className="loading-card">
              <StudioName />
              <p className="loading-map">{map.name}</p>
              <div className="loading-bar" aria-hidden="true"><span /></div>
              <p className="loading-note">{ready ? 'Ready' : shown ? 'Waiting for the other players…' : 'Building the map…'}</p>
            </div>
          </div>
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
              <button type="button" onClick={() => setMenuOpen(true)}><kbd>Esc</kbd> Menu</button>
              <button type="button" aria-pressed={thirdPerson} onClick={toggleView}><kbd>V</kbd> {thirdPerson ? 'Third person' : 'First person'}</button>
              <button type="button" aria-expanded={showControls} onClick={() => setShowControls(!showControls)}>Controls</button>
              <button type="button" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>Diagnostics</button>
            </div>
          </footer>
          {showControls && <aside className="controls" aria-label="Controls">
            <p><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> Move</p>
            <p>Click the 3D view once to look with the mouse, or use arrow keys</p>
            <p>Point the center dot at something, then <kbd>E</kbd> / <kbd>Left click</kbd> to use it (doors, lockers, drawers and cabinets, CCTV, elevator buttons, rescue…) <kbd>H</kbd> Hide in / exit a large locker <kbd>F</kbd> Tag the hider under the dot <kbd>Tab</kbd> Inventory</p>
            <p>Hold <kbd>Left Alt</kbd> to look around without turning your body</p>
            <p><kbd>Shift</kbd> Sprint <kbd>C</kbd> Sneak <kbd>V</kbd> First / third person <kbd>Enter</kbd> Chat <kbd>Esc</kbd> Menu</p>
          </aside>}
          {menuOpen && <div className="game-menu" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="game-menu-card">
              <h2>Menu</h2>
              <button type="button" className="game-menu-main" autoFocus onClick={resume}>Resume</button>
              <fieldset>
                <legend>Camera <small>(V)</small></legend>
                <div className="game-menu-pair">
                  <button type="button" aria-pressed={!thirdPerson} onClick={() => thirdPerson && toggleView()}>First person</button>
                  <button type="button" aria-pressed={thirdPerson} onClick={() => !thirdPerson && toggleView()}>Third person</button>
                </div>
              </fieldset>
              <button type="button" aria-expanded={showControls} onClick={() => setShowControls(!showControls)}>{showControls ? 'Hide controls' : 'Show controls'}</button>
              <button type="button" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>{showDetails ? 'Hide diagnostics' : 'Show diagnostics'}</button>
              <button type="button" className="game-menu-leave" onClick={() => void leave().catch(() => setError('The room connection closed.'))} disabled={busy}>Leave room</button>
              <p>Voice and chat stay usable while the menu is open. The game keeps going.</p>
            </div>
          </div>}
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
      {/* One voice connection from the lobby through the game and back. Practice is played alone. */}
      {room && where && (match || count > 1) && <VoiceUi room={room} />}
      {room && where && (match || count > 1) && <ChatUi room={room} />}
      {room && reconnecting && <div className="network-status" role="status">Reconnecting to room…</div>}
      {renderError && <div className="render-error" role="alert">{renderError}</div>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
