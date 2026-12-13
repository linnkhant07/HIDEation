import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { CCTV_PROMPT, cameraNumber, stepCamera } from '@hop/shared';
import type { CctvCloseReason, CctvRequest, CctvStatus, MapDefinition } from '@hop/shared';
import type { PracticeConnection } from './network';
import type { Readout } from './play';
import type { NearbyAction } from './interaction';

// What the CCTV screen adds to the game loop: the camera to draw from, a pause while open, and the monitor prompt.
export type CctvOverlay = { paused?: boolean; cameraId?: string; actions?: () => readonly NearbyAction[] };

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
    return () => { off(); window.clearTimeout(timer); overlay.current = {}; };
  }, [room, overlay]);

  const select = (step: number) => {
    const current = sessionRef.current;
    const next = current && stepCamera(cameras, current.cameraId, step);
    if (!current || !next || next.id === current.cameraId) return;
    setSession({ ...current, cameraId: next.id });
    send({ kind: 'select', cameraId: next.id });
  };
  const close = () => { if (sessionRef.current) send({ kind: 'close' }); };

  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault();
        if (!event.repeat) select(event.code === 'ArrowLeft' ? -1 : 1);
      } else if (event.code === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', key);
    return () => { window.clearInterval(timer); window.removeEventListener('keydown', key); };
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
    actions: () => session || !allowed || !cameras.length ? [] : monitors.map(monitor => ({
      key: `cctv:${monitor.id}`, position: monitor.position, action: 'cctv', title: CCTV_PROMPT,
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
    <footer className="cctv-bar">
      <button type="button" onClick={() => select(-1)} disabled={cameras.length < 2}><kbd>←</kbd> Previous camera</button>
      <button type="button" onClick={() => select(1)} disabled={cameras.length < 2}>Next camera <kbd>→</kbd></button>
      <button type="button" className="cctv-exit" onClick={close}>Exit CCTV <kbd>Esc</kbd></button>
    </footer>
  </section>;
}
