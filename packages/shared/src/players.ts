// Who a player is to everyone else: the name they typed and the tracksuit colours there are. How they look is in looks.ts.

// Names are drawn on the back of the character, so they are short and use only what its lettering has.
export const MAX_NAME = 12;

// What is left of a name as it is being typed: English letters, digits, spaces and . _ - ' only, up to MAX_NAME.
export const nameSoFar = (typed: string) => typed.replace(/[^A-Za-z0-9 ._'-]/g, '').trimStart().slice(0, MAX_NAME);

// The name a player gets from what a client sent, or '' when nothing usable is left.
export const cleanName = (sent: unknown) => (typeof sent === 'string' ? nameSoFar(sent).trim() : '');

// Colours for the jacket and the trousers. There are more than MAX_PLAYERS, so everyone who has not chosen a look differs.
export const SUITS = [
  { name: 'Green', color: '#1f9a48' },
  { name: 'Red', color: '#d3222c' },
  { name: 'Blue', color: '#1f55cc' },
  { name: 'Purple', color: '#6a35ad' },
  { name: 'Yellow', color: '#f7c815' },
  { name: 'Orange', color: '#f26a12' },
  { name: 'Black', color: '#24262b' },
] as const;

// The index of a suit nobody in the room wears yet, for a player who has not chosen. Players who choose may wear the same.
// `random` is from 0 up to 1.
export function pickSuit(worn: Iterable<number>, random = Math.random()): number {
  const taken = new Set(worn);
  const free = SUITS.map((_, index) => index).filter(index => !taken.has(index));
  return free[Math.floor(random * free.length)] ?? 0;
}
