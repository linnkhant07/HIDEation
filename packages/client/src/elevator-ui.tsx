import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { PANEL_PROMPT, callButtonAt, callPrompt, carPanelAt, elevatorDisplay, insideCar } from '@hop/shared';
import type { ElevatorRequest, ElevatorSpec, MapDefinition } from '@hop/shared';
import type { NearbyAction } from './interaction';
import type { PracticeConnection } from './network';
import type { Readout } from './play';

// What the elevators add to the game loop: the call-button and car-panel prompts, and a pause while the panel is open.
export type ElevatorOverlay = { paused?: boolean; actions?: () => readonly NearbyAction[] };

// The elevator call buttons on every landing, and the floor panel inside each car. The server checks every press:
// this only offers the prompts and shows what each car is doing.
export function ElevatorUi({ room, map, readout, overlay }: {
  room: PracticeConnection;
  map: MapDefinition;
  readout?: Readout;
  overlay: RefObject<ElevatorOverlay>;
}) {
  const specs = map.elevators ?? [];
  const [panelId, setPanelId] = useState<string>();
  const send = (request: ElevatorRequest) => room.send('elevator', request);
  const cars = () => room.state.elevators;
  const self = readout?.self?.position;
  // The car this player stands in, if any. The position here is refreshed a few times a second while the car moves
  // continuously, so the height check is loose (within a metre of the car floor); the server checks presses exactly.
  const riding = (): ElevatorSpec | undefined => {
    const feet = readout?.self?.position;
    return feet && specs.find(spec => {
      const car = cars()?.get(spec.id);
      return car && Math.abs(feet.y - car.y) < 1 && insideCar(spec, car.y, { ...feet, y: car.y });
    });
  };
  const panel = specs.find(spec => spec.id === panelId);
  const panelRef = useRef(panel);
  panelRef.current = panel;

  // Leaving the car (or the room) closes the panel.
  useEffect(() => {
    if (panelId && riding()?.id !== panelId) setPanelId(undefined);
  });
  useEffect(() => () => { overlay.current = {}; }, [overlay]);

  // Number keys choose a floor and Escape closes the panel while it is open.
  useEffect(() => {
    if (!panelId) return;
    const key = (event: KeyboardEvent) => {
      const spec = panelRef.current;
      if (!spec || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Escape') {
        event.preventDefault();
        setPanelId(undefined);
        return;
      }
      const digit = /^Digit([1-9])$/.exec(event.code);
      const floor = digit ? spec.floors.findIndex(entry => entry.label === digit[1]) : -1;
      if (floor >= 0) {
        event.preventDefault();
        send({ kind: 'select', elevatorId: spec.id, floor });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [panelId]);

  // Who may press elevator buttons: the same players who may use doors. The server checks again.
  const round = readout?.round;
  const me = round?.participants.get(room.sessionId);
  const playing = round?.phase === 'head-start' || round?.phase === 'hunting';
  const allowed = !playing || (me?.status === 'active' && me.stunnedUntilTick <= round!.tick &&
    !(round!.phase === 'head-start' && me.team === 'seeker'));

  overlay.current = {
    paused: !!panel,
    actions: () => {
      if (panelRef.current || !allowed) return [];
      const inside = riding();
      if (inside) {
        const car = cars()?.get(inside.id);
        return car ? [{
          key: `elevator-panel:${inside.id}`, position: carPanelAt(inside, car.y), action: 'elevator-panel',
          title: PANEL_PROMPT,
          run: () => {
            if (document.pointerLockElement) document.exitPointerLock();
            setPanelId(inside.id);
          },
        }] : [];
      }
      return specs.flatMap(spec => spec.floors.map((_, floor) => ({
        key: `elevator-call:${spec.id}:${floor}`, position: callButtonAt(spec, floor), action: 'elevator-call',
        title: callPrompt(spec),
        run: () => send({ kind: 'call', elevatorId: spec.id, floor }),
      })));
    },
  };

  if (!panel || !self) return null;
  const car = cars()?.get(panel.id);
  if (!car) return null;
  const display = elevatorDisplay(panel, car.snapshot(), car.powered);
  return <section className="elevator-panel" role="dialog" aria-label={`${panel.label} panel`}>
    <header>
      <strong>{panel.label}</strong>
      <output className={car.powered ? 'elevator-display' : 'elevator-display out'} data-testid="elevator-display">{display}</output>
    </header>
    <div className="elevator-floors">
      {panel.floors.map((floor, index) => ({ floor, index })).reverse().map(({ floor, index }) => {
        const chosen = (car.carCalls & (1 << index)) !== 0;
        return <button key={floor.label} type="button" aria-pressed={chosen} disabled={!car.powered}
          aria-label={`Floor ${floor.label}`} onClick={() => send({ kind: 'select', elevatorId: panel.id, floor: index })}>
          {floor.label}
        </button>;
      })}
    </div>
    <div className="elevator-doors">
      <button type="button" disabled={!car.powered} onClick={() => send({ kind: 'open', elevatorId: panel.id })}>◀▶ Open doors</button>
      <button type="button" disabled={!car.powered} onClick={() => send({ kind: 'close', elevatorId: panel.id })}>▶◀ Close doors</button>
    </div>
    <p>{car.powered ? <>Press a floor, or <kbd>1</kbd>–<kbd>{panel.floors.at(-1)?.label}</kbd></> : 'Power failure: the elevator will move again when power returns.'}</p>
    <button type="button" className="elevator-leave" onClick={() => setPanelId(undefined)}>Close panel <kbd>Esc</kbd></button>
  </section>;
}
