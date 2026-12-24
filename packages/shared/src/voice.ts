export type VoiceMode = 'proximity' | 'radio';
export type VoicePeer = {
  id: string;
  link: number;
  offer: boolean;
  proximity: number;
  radio: boolean;
};
export type VoiceIceServer = { urls: string | string[]; username?: string; credential?: string };
export type VoiceSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'candidate'; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
export type VoiceRequest =
  | { kind: 'enable' | 'disable' }
  | { kind: 'signal'; peer: string; link: number; signal: VoiceSignal }
  // Drops a link that failed so both ends negotiate it again under a new number.
  | { kind: 'reset'; peer: string; link: number };
export type VoiceMessage =
  | { kind: 'ready'; ice: VoiceIceServer[] }
  | { kind: 'peers'; peers: VoicePeer[] }
  | { kind: 'signal'; peer: string; link: number; signal: VoiceSignal };
