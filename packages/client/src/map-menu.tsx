import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { HUNT_ROOM, OFFICE_FLOOR_PLANS, OFFICE_HUNT_ROOM, ROOM_TYPE, TOWER_FLOOR_PLANS, TOWER_HUNT_ROOM, TOWER_ROOM } from '@hop/shared';
import type { PlanDrawing } from '@hop/shared';
import type { GameMode } from './network';
import { PLAN_PIXELS, drawPlan } from './plans';

// Choosing the map for a new room, after Create Private Room or Practice. The chosen map's picture fills the screen, and
// Floor Plan at the top shows its floors one at a time. The lowest floor comes first in `plans`.

export type Play = 'match' | 'practice';
type MapChoice = Readonly<{ name: string; about: string; more: string; facts: readonly string[]; picture?: string; plans: readonly PlanDrawing[]; rooms: Readonly<Record<Play, GameMode>> }>;

const MAPS: readonly MapChoice[] = [
  {
    name: 'Office Building', about: 'A whole workplace to get lost in: five busy floors and an open rooftop with a garden.',
    more: 'Hide under desks or in big lockers, search the drawers, and slip away by three staircases or two elevators. Mind the cameras: the jail can watch them.',
    facts: ['Large', '5 Floors + Rooftop', '192 Desks', '37 Cameras', '2 Elevators'],
    picture: '/menu-tower.jpg', plans: TOWER_FLOOR_PLANS, rooms: { match: TOWER_HUNT_ROOM, practice: TOWER_ROOM },
  },
  {
    name: 'Test Map', about: 'A small, simple building with three floors. Good for a quick game or for learning how to play.',
    more: 'Short halls and few rooms, so seekers are never far away. Hide under desks or in lockers, and change floors by the stairs or two elevators.',
    facts: ['Small', '3 Floors', '68 Desks', '4 Cameras', '2 Elevators'],
    picture: '/menu-test.jpg', plans: OFFICE_FLOOR_PLANS, rooms: { match: OFFICE_HUNT_ROOM, practice: ROOM_TYPE },
  },
];
// A bare room for the browser tests, offered only at /?fixture-map.
const FIXTURE: MapChoice = { name: 'Hunt Fixture', about: 'One small room for tests.', more: '', facts: [], plans: [], rooms: { match: HUNT_ROOM, practice: ROOM_TYPE } };
const offered = () => (new URLSearchParams(window.location.search).has('fixture-map') ? [...MAPS, FIXTURE] : MAPS);
// The map a room of this kind is played on.
export const mapChoice = (room: string) => [...MAPS, FIXTURE].find(({ rooms }) => rooms.match === room);
const drawn = ({ picture }: MapChoice) => (picture ? { backgroundImage: `url(${picture})` } : undefined);

// One floor's plan, drawn like the boards in the elevator lobbies but without their "you are here".
function Plan({ plan }: { plan: PlanDrawing }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const pen = canvas.current?.getContext('2d');
    if (pen) drawPlan({ ...plan, marks: plan.marks.filter(({ kind }) => kind !== 'here') }, pen, PLAN_PIXELS.width, PLAN_PIXELS.height);
  }, [plan]);
  return <canvas ref={canvas} {...PLAN_PIXELS} role="img" aria-label={`Floor plan: ${plan.title}`} />;
}

export function MapMenu({ play, busy, error, onStart, onBack }: {
  play: Play; busy: boolean; error: string; onStart: (room: GameMode) => void; onBack: () => void;
}) {
  const [maps] = useState(offered);
  const [chosen, setChosen] = useState(maps[0]);
  const [asPlan, setAsPlan] = useState(false);
  const [level, setLevel] = useState('');
  const plan = asPlan ? chosen.plans.find(entry => entry.level === level) ?? chosen.plans[0] : undefined;
  // Every map's version of a part lies in the same place, all but the chosen one hidden. Each part is then as tall as its
  // longest version, so nothing below it moves when another map is chosen.
  const steady = (part: (map: MapChoice) => ReactNode) => (
    <div className="map-steady">{maps.map(map => <div key={map.name} className={map === chosen ? undefined : 'map-unseen'}>{part(map)}</div>)}</div>
  );
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <section className={plan ? 'map-menu with-plan' : 'map-menu'} aria-label="Choose a Map" style={drawn(chosen)}
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onBack(); }}>
      <div className="map-top">
        <button type="button" className="look-back" disabled={busy} onClick={onBack}>← Back</button>
        {chosen.plans.length > 0 && (
          <div className="map-switch" role="group" aria-label="View">
            <button type="button" aria-pressed={!plan} onClick={() => setAsPlan(false)}>Overview</button>
            <button type="button" aria-pressed={!!plan} onClick={() => setAsPlan(true)}>Floor Plan</button>
          </div>
        )}
      </div>
      <div className="map-middle">
        <div className="map-about">
          <h2 ref={title} tabIndex={-1}>Choose a Map</h2>
          <div aria-live="polite">
            {steady(map => <strong>{map.name}</strong>)}
            {steady(map => <p>{map.about}</p>)}
            {steady(map => <p className="map-more">{map.more}</p>)}
            {steady(map => <ul>{map.facts.map(fact => <li key={fact}>{fact}</li>)}</ul>)}
          </div>
        </div>
        {plan && (
          <div className="map-plan">
            <Plan plan={plan} />
            <div className="map-floors" role="group" aria-label="Floors">
              {chosen.plans.map(entry => (
                <button key={entry.level} type="button" aria-label={entry.title} aria-pressed={entry === plan} onClick={() => setLevel(entry.level)}>{entry.level}</button>
              ))}
            </div>
          </div>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="map-row">
        <div className="map-choices" role="group" aria-label="Maps"
          onWheel={event => { if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY; }}>
          {maps.map(map => (
            <button key={map.name} type="button" aria-pressed={map === chosen} disabled={busy} style={drawn(map)} onClick={() => { setChosen(map); setLevel(''); }}>{map.name}</button>
          ))}
          <span className="map-soon">Coming Soon</span>
        </div>
        <button type="button" className="map-start" disabled={busy} onClick={() => onStart(chosen.rooms[play])}>
          {busy ? 'Connecting…' : play === 'match' ? 'Select Map' : 'Practice'}
        </button>
      </div>
    </section>
  );
}
