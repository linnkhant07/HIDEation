// Text chat for everyone in a room, from the lobby through the game.
export const MAX_CHAT = 200;

export type ChatRequest = { text: string };
export type ChatLine = { id: string; name: string; text: string };

// What a sent line becomes: one line, trimmed, at most MAX_CHAT characters. Empty means nothing is sent.
export function cleanChat(sent: unknown) {
  if (typeof sent !== 'string') return '';
  return Array.from(sent.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, MAX_CHAT).join('');
}
