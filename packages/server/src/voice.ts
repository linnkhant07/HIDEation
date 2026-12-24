import { createHmac } from 'node:crypto';
import type { Vec3, VoiceIceServer, VoiceMessage, VoicePeer, VoiceSignal } from '@hop/shared';

// `nearby` is false while a player may not be heard around them (a seeker held during the head start). `channel` is
// the walkie-talkie they carry, if any: only players on the same channel hear each other over it.
export type VoicePlayer = { position: Vec3; nearby: boolean; channel?: 'hider' | 'seeker' };

// Everyone nearby on the same floor hears everyone else, whatever their team and whether or not they are in jail.
export function voiceRoutes(a: VoicePlayer, b: VoicePlayer) {
  const horizontal = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
  const local = a.nearby && b.nearby && Math.abs(a.position.y - b.position.y) < 1.75 && horizontal < 9;
  return {
    proximity: local ? Math.max(0.1, Math.round((1 - horizontal / 9) * 10) / 10) : 0,
    radio: !!a.channel && a.channel === b.channel,
  };
}

// Without a STUN server, browsers on different networks find no address to reach each other at and every link fails.
const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

export function voiceIce(id: string): VoiceIceServer[] {
  // HOP_STUN_URL=none turns STUN off, for a LAN with no Internet access.
  const stun = process.env.HOP_STUN_URL ?? DEFAULT_STUN;
  const turn = process.env.HOP_TURN_URL;
  const secret = process.env.HOP_TURN_SECRET;
  const servers: VoiceIceServer[] = stun && stun !== 'none' ? [{ urls: stun }] : [];
  if (turn && secret) {
    const username = `${Math.floor(Date.now() / 1000) + 3600}:${id}`;
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    servers.push({ urls: turn.split(',').map(url => url.trim()), username, credential });
  }
  return servers;
}

function signalFrom(value: unknown): VoiceSignal | undefined {
  if (!value || typeof value !== 'object' || !('type' in value)) return;
  if ((value.type === 'offer' || value.type === 'answer') && 'sdp' in value &&
      typeof value.sdp === 'string' && value.sdp.length <= 12000 &&
      /^v=0\r?\n/.test(value.sdp) && /^m=audio /m.test(value.sdp) && !/^m=(?!audio )/m.test(value.sdp)) {
    return { type: value.type, sdp: value.sdp };
  }
  if (value.type === 'candidate' && 'candidate' in value && typeof value.candidate === 'string' &&
      value.candidate.startsWith('candidate:') && value.candidate.length <= 600 &&
      'sdpMid' in value && (value.sdpMid === null || typeof value.sdpMid === 'string' && value.sdpMid.length <= 16) &&
      'sdpMLineIndex' in value && (value.sdpMLineIndex === null || value.sdpMLineIndex === 0)) {
    return { type: value.type, candidate: value.candidate, sdpMid: value.sdpMid, sdpMLineIndex: value.sdpMLineIndex };
  }
}

export class VoiceRoom {
  private enabled = new Set<string>();
  private links = new Map<string, number>();
  private views = new Map<string, string>();
  private revision = 0;

  constructor(
    private readonly player: (id: string) => VoicePlayer | undefined,
    private readonly send: (id: string, message: VoiceMessage) => void,
  ) {}

  request(id: string, value: unknown) {
    if (!value || typeof value !== 'object' || !('kind' in value)) return;
    if (value.kind === 'disable') return this.leave(id);
    if (value.kind === 'enable') {
      if (!this.enabled.has(id)) {
        this.enabled.add(id);
        this.send(id, { kind: 'ready', ice: voiceIce(id) });
        this.publish();
      }
      return;
    }
    if ((value.kind !== 'signal' && value.kind !== 'reset') || !this.enabled.has(id) || !('peer' in value) ||
        typeof value.peer !== 'string' || value.peer === id || !this.enabled.has(value.peer) ||
        !('link' in value)) return;
    const [a, b] = [id, value.peer].sort();
    const key = JSON.stringify([a, b]);
    const link = this.links.get(key);
    if (!link || link !== value.link) return;
    // A link that failed starts again under a new number, so both browsers drop it and negotiate afresh.
    if (value.kind === 'reset') {
      this.links.delete(key);
      return this.publish();
    }
    if (!('signal' in value)) return;
    const signal = signalFrom(value.signal);
    if (!signal || (signal.type === 'offer' && id !== a) || (signal.type === 'answer' && id !== b)) return;
    this.send(value.peer, { kind: 'signal', peer: id, link, signal });
  }

  leave(id: string) {
    if (!this.enabled.delete(id)) return;
    this.views.delete(id);
    this.publish();
  }

  publish() {
    const ids = Array.from(this.enabled).sort();
    const peers = new Map<string, VoicePeer[]>(ids.map(id => [id, []]));
    const links = new Map<string, number>();
    for (const [index, a] of ids.entries()) {
      const source = this.player(a);
      if (!source) continue;
      for (const b of ids.slice(index + 1)) {
        const target = this.player(b);
        if (!target) continue;
        // Everyone in voice stays linked, so walking into range or picking up a radio is heard at once. Each browser
        // sends its microphone only on the routes the server gives it.
        const route = voiceRoutes(source, target);
        const key = JSON.stringify([a, b]);
        const link = this.links.get(key) ?? ++this.revision;
        links.set(key, link);
        peers.get(a)!.push({ id: b, link, offer: true, ...route });
        peers.get(b)!.push({ id: a, link, offer: false, ...route });
      }
    }
    this.links = links;
    for (const [id, routes] of peers) {
      const view = JSON.stringify(routes);
      if (view === this.views.get(id)) continue;
      this.views.set(id, view);
      this.send(id, { kind: 'peers', peers: routes });
    }
  }
}
