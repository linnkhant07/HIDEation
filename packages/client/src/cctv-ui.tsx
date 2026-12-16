import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { CCTV_PROMPT, NO_TURN, cameraNumber, stepCamera } from '@hop/shared';
import type { CctvCloseReason, CctvRequest, CctvStatus, MapDefinition, TurnInput } from '@hop/shared';
import type { PracticeConnection } from './network';
import type { Readout } from './play';
import type { UseAction } from './interaction';

// What the CCTV screen adds to the game loop: the camera to draw from, the turn keys held, a pause while open,
// and the monitor prompt.
export type CctvOverlay = { paused?: boolean; cameraId?: string; turn?: TurnInput; actions?: () => readonly UseAction[] };

// The keys that turn the watched camera. Walking is frozen while watching, so these never move the player.
const TURN_KEYS: Record<string, [x: number, y: number]> = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] };
const heldTurn = (held: ReadonlySet<string>): TurnInput => {
  let x = 0;
  let y = 0;
  for (const code of held) { x += TURN_KEYS[code][0]; y += TURN_KEYS[code][1]; }
  return { x: Math.sign(x) as TurnInput['x'], y: Math.sign(y) as TurnInput['y'] };
};

const CLOSED_TEXT: Partial<Record<CctvCloseReason, string>> = {
  blackout: 'CCTV is offline during the blackout.',
  'lost-access': 'CCTV connection lost.',
  denied: 'You cannot use CCTV right now.',
};

// The monitor prompt and the CCTV interface. The server decides when it opens and closes; switching is instant here
// and confirmed by the server, which also lights the chosen camera's red light for everyone.
export function CctvUi({ room, map, readout, overlay }: {
  room: PracticeConnection;
  map: MapDefinition;
  readout?: Readout;
  overlay: RefObject<CctvOverlay>;
}) {
  const cameras = map.depth?.cameras ?? [];
  const monitors = map.depth?.monitors ?? [];
  const [session, setSession] = useState<{ monitorId: string; cameraId: string }>();
  const [message, setMessage] = useState('');
  const [clock, setClock] = useState(() => new Date());
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // Turn keys held right now, and the turn last sent to the server.
  const held = useRef(new Set<string>());
  const turn = useRef<TurnInput>(NO_TURN);
  const sendTurn = () => {
    const next = held.current.size ? heldTurn(held.current) : NO_TURN;
    if (next.x === turn.current.x && next.y === turn.current.y) return;
    turn.current = next;
    if (sessionRef.current) send({ kind: 'turn', ...next });
  };
  const releaseTurn = () => { held.current.clear(); sendTurn(); };
  const send = (request: CctvRequest) => room.send('cctv', request);

  useEffect(() => {
    let timer = 0;
    const off = room.onMessage<CctvStatus>('cctv', status => {
      if (status.open) {
        setSession({ monitorId: status.monitorId, cameraId: status.cameraId });
        setMessage('');
        return;
      }
      setSession(undefined);
      const text = CLOSED_TEXT[status.reason] ?? '';
      setMessage(text);
      window.clearTimeout(timer);
      if (text) timer = window.setTimeout(() => setMessage(''), 3500);
    });
    const dropped = () => {
      held.current.clear();
      turn.current = NO_TURN;
      setSession(undefined);
    };
    room.onDrop(dropped);
    return () => {
      room.onDrop.remove(dropped);
      off();
      window.clearTimeout(timer);
      overlay.current = {};
    };
  }, [room, overlay]);

  const select = (step: number) => {
    const current = sessionRef.current;
    const next = current && stepCamera(cameras, current.cameraId, step);
    if (!current || !next || next.id === current.cameraId) return;
    setSession({ ...current, cameraId: next.id });
    send({ kind: 'select', cameraId: next.id });
    // The server drops held keys on a switch; re-send any still held so the new camera turns too.
    turn.current = NO_TURN;
    sendTurn();
  };
  const close = () => { if (sessionRef.current) send({ kind: 'close' }); };

  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code in TURN_KEYS) {
        event.preventDefault();
        held.current.add(event.code);
        sendTurn();
      } else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault();
        if (!event.repeat) select(event.code === 'ArrowLeft' ? -1 : 1);
      } else if (event.code === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    const keyUp = (event: KeyboardEvent) => {
      if (!held.current.delete(event.code)) return;
      sendTurn();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', releaseTurn);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', releaseTurn);
      // Closing (for any reason) lets go of the keys; the server already dropped this viewer.
      held.current.clear();
      turn.current = NO_TURN;
    };
  }, [!!session]);

  // Who may see the monitor prompt. The server checks again when the player uses it.
  const round = readout?.round;
  const me = round?.participants.get(room.sessionId);
  const playing = round?.phase === 'head-start' || round?.phase === 'hunting';
  const allowed = !playing || (!(round!.phase === 'hunting' && round!.blackoutUntilTick > round!.tick) &&
    (me?.status === 'jailed' || (me?.status === 'active' && me.stunnedUntilTick <= round!.tick &&
      !(round!.phase === 'head-start' && me.team === 'seeker'))));
  overlay.current = {
    paused: !!session,
    cameraId: session?.cameraId,
    turn: session ? turn.current : undefined,
    actions: () => session || !allowed || !cameras.length ? [] : monitors.map(monitor => ({
      key: `cctv:${monitor.id}`, position: monitor.position, action: 'cctv', title: CCTV_PROMPT,
      // The screen: 0.95 m wide and 0.62 m high, thin along the way it faces.
      aim: { size: Math.abs(monitor.facing.x) > Math.abs(monitor.facing.z) ? { x: 0.2, y: 0.62, z: 0.95 } : { x: 0.95, y: 0.62, z: 0.2 } },
      run: () => {
        if (document.pointerLockElement) document.exitPointerLock();
        send({ kind: 'open', monitorId: monitor.id });
      },
    })),
  };

  if (!session) return message ? <p className="cctv-message" role="status">{message}</p> : null;
  const index = Math.max(0, cameras.findIndex(camera => camera.id === session.cameraId));
  const camera = cameras[index];
  return <section className="cctv" role="dialog" aria-label="CCTV">
    <header className="cctv-bar">
      <span className="cctv-rec" aria-label="Recording">REC</span>
      <strong data-testid="cctv-camera">{cameraNumber(index)} · {camera?.label}</strong>
      <span data-testid="cctv-count">{index + 1} / {cameras.length}</span>
      <time>{clock.toLocaleTimeString([], { hour12: false })}</time>
    </header>
    <div className="cctv-screen" aria-label={`Live feed from ${cameraNumber(index)}, ${camera?.label}`} />
    <p className="cctv-hint" data-testid="cctv-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Turn camera</p>
    <footer className="cctv-bar">
      <button type="button" onClick={() => select(-1)} disabled={cameras.length < 2}><kbd>←</kbd> Previous camera</button>
      <button type="button" onClick={() => select(1)} disabled={cameras.length < 2}>Next camera <kbd>→</kbd></button>
      <button type="button" className="cctv-exit" onClick={close}>Exit CCTV <kbd>Esc</kbd></button>
    </footer>
  </section>;
}
