import { DEFAULT_MAP } from './maps.js';
import { DEFAULT_LOOK, packLook } from './looks.js';
import { SUITS } from './players.js';
import type { InteractionState, Inventory, MatchState, PlayerState } from './contracts.js';

export const FIXTURE_MAP = DEFAULT_MAP;
export const MOCK_PLAYERS: readonly PlayerState[] = FIXTURE_MAP.spawns.map((position, index) => ({
  id: `fixture-${index + 1}`, name: `Guest ${index + 1}`, slot: index, position,
  look: packLook({ ...DEFAULT_LOOK, outerColor: SUITS[index].color, bottomsColor: SUITS[index].color }),
  yaw: 0, pitch: 0, headYaw: 0, verticalSpeed: 0, grounded: true, sneak: false, speed: 0, movement: 'idle', ack: 0,
}));
export const MOCK_MATCH: MatchState = { phase: 'practice', mapId: FIXTURE_MAP.id };
export const MOCK_INTERACTIONS: Readonly<Record<string, InteractionState>> = Object.fromEntries(
  FIXTURE_MAP.interactions.map(({ id }) => [id, { active: false, uses: 0, by: '' }]),
);
export const EMPTY_INVENTORY: Inventory = { items: [] };
