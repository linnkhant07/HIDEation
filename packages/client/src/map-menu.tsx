import { useEffect, useRef, useState } from 'react';
import { HUNT_ROOM, OFFICE_HUNT_ROOM, ROOM_TYPE, TOWER_HUNT_ROOM, TOWER_ROOM } from '@hop/shared';
import type { GameMode } from './network';

// Choosing the map for a new room, after Create Private Room or Practice. The chosen map's picture fills the screen.

export type Play = 'match' | 'practice';
type MapChoice = Readonly<{ name: string; about: string; facts: readonly string[]; picture?: string; rooms: Readonly<Record<Play, GameMode>> }>;

const MAPS: readonly MapChoice[] = [
  {
    name: 'Office Tower', about: '5 floors and a rooftop. Lots of rooms, lockers and desks to hide in.', facts: ['Large', '5 Floors + Rooftop'],
    picture: '/menu-tower.jpg', rooms: { match: TOWER_HUNT_ROOM, practice: TOWER_ROOM },
  },
  {
    name: 'Test Map', about: '3 floors. Smaller, good for a quick game.', facts: ['Small', '3 Floors'],
    picture: '/menu-test.jpg', rooms: { match: OFFICE_HUNT_ROOM, practice: ROOM_TYPE },
  },
];
// A bare room for the browser tests, offered only at /?fixture-map.
const FIXTURE: MapChoice = { name: 'Hunt Fixture', about: 'One small room for tests.', facts: [], rooms: { match: HUNT_ROOM, practice: ROOM_TYPE } };
const offered = () => (new URLSearchParams(window.location.search).has('fixture-map') ? [...MAPS, FIXTURE] : MAPS);
const drawn = ({ picture }: MapChoice) => (picture ? { backgroundImage: `url(${picture})` } : undefined);

export function MapMenu({ play, busy, error, onStart, onBack }: {
  play: Play; busy: boolean; error: string; onStart: (room: GameMode) => void; onBack: () => void;
}) {
  const [maps] = useState(offered);
  const [chosen, setChosen] = useState(maps[0]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  return (
    <section className="map-menu" aria-label="Choose a Map" style={drawn(chosen)}
      onKeyDown={event => { if (event.key === 'Escape' && !busy) onBack(); }}>
      <button type="button" className="look-back" disabled={busy} onClick={onBack}>← Back</button>
      <div className="map-about">
        <h2 ref={title} tabIndex={-1}>Choose a Map</h2>
        <div aria-live="polite">
          <strong>{chosen.name}</strong>
          <p>{chosen.about}</p>
          <ul>{chosen.facts.map(fact => <li key={fact}>{fact}</li>)}</ul>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="map-row">
        <div className="map-choices" role="group" aria-label="Maps">
          {maps.map(map => (
            <button key={map.name} type="button" aria-pressed={map === chosen} disabled={busy} style={drawn(map)} onClick={() => setChosen(map)}>{map.name}</button>
          ))}
          <span className="map-soon">Coming Soon</span>
        </div>
        <button type="button" className="map-start" disabled={busy} onClick={() => onStart(chosen.rooms[play])}>
          {busy ? 'Connecting…' : play === 'match' ? 'Create Room' : 'Start Practice'}
        </button>
      </div>
    </section>
  );
}
