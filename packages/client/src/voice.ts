import type { VoiceMessage, VoiceMode, VoicePeer, VoiceRequest, VoiceSignal } from '@hop/shared';
import type { PracticeConnection } from './network';

export type VoiceView = {
  enabled: boolean;
  pending: boolean;
  muted: boolean;
  mode: VoiceMode;
  radio: boolean;
  connected: number;
  message: string;
};

type Link = {
  pc: RTCPeerConnection;
  track: MediaStreamTrack;
  audio: HTMLAudioElement;
  peer: VoicePeer;
  candidates: RTCIceCandidateInit[];
  received: Promise<void>;
  began: boolean;
};

export function connectVoice(room: PracticeConnection, report: (view: VoiceView) => void) {
  const links = new Map<string, Link>();
  let microphone: MediaStreamTrack | undefined;
  let ice: RTCIceServer[] = [];
  let pending = false;
  let disposed = false;
  let muted = false;
  let mode: VoiceMode = 'proximity';
  let message = '';
  const send = (request: VoiceRequest) => {
    if (room.connection.isOpen) room.send('voice', request);
  };
  const update = () => {
    if (!disposed) report({
      enabled: !!microphone, pending, muted, mode,
      radio: Array.from(links.values()).some(link => link.peer.radio),
      connected: Array.from(links.values()).filter(link => link.pc.connectionState === 'connected').length,
      message,
    });
  };

  function applyRouting() {
    if (!Array.from(links.values()).some(link => link.peer.radio)) mode = 'proximity';
    for (const link of links.values()) {
      link.track.enabled = !muted && (mode === 'radio' ? link.peer.radio : link.peer.proximity > 0);
      link.audio.volume = link.peer.radio ? 1 : link.peer.proximity;
    }
    update();
  }

  function close(id: string) {
    const link = links.get(id);
    if (!link) return;
    links.delete(id);
    link.track.stop();
    link.pc.close();
    link.audio.pause();
    link.audio.srcObject = null;
  }

  function signal(link: Link, payload: VoiceSignal) {
    send({ kind: 'signal', peer: link.peer.id, link: link.peer.link, signal: payload });
  }

  function sendDescription(link: Link) {
    const description = link.pc.localDescription;
    if (description?.type === 'offer' || description?.type === 'answer') {
      signal(link, { type: description.type, sdp: description.sdp });
    }
  }

  function addPeer(peer: VoicePeer, mic: MediaStreamTrack) {
    const pc = new RTCPeerConnection({ iceServers: ice });
    const track = mic.clone();
    const audio = new Audio();
    audio.autoplay = true;
    const link = { pc, track, audio, peer, candidates: [], received: Promise.resolve(), began: false };
    links.set(peer.id, link);
    // Disable audio before attaching the track, then open only the authorized route.
    track.enabled = false;
    pc.addTrack(track, new MediaStream([track]));
    pc.ontrack = event => {
      audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      void audio.play().catch(() => {
        message = 'Click Enable audio to hear other players.';
        update();
      });
    };
    pc.onconnectionstatechange = () => {
      if (links.get(peer.id) !== link) return;
      if (pc.connectionState === 'failed') {
        message = 'A voice connection failed. Reconnect voice to retry.';
      }
      update();
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && links.get(peer.id) === link) signal(link, {
        type: 'candidate', candidate: candidate.candidate,
        sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex,
      });
    };
    if (peer.offer) {
      void pc.setLocalDescription().then(() => {
        if (links.get(peer.id) === link) sendDescription(link);
      }).catch(() => voiceFailure(link));
    }
  }

  function voiceFailure(link: Link) {
    if (links.get(link.peer.id) !== link) return;
    message = 'A voice connection failed. Reconnect voice to retry.';
    update();
  }

  async function receiveSignal(link: Link, payload: VoiceSignal) {
    if (links.get(link.peer.id) !== link) return;
    if (payload.type === 'candidate') {
      if (!link.pc.remoteDescription) link.candidates.push(payload);
      else await link.pc.addIceCandidate(payload);
      return;
    }
    if (link.began) return;
    link.began = true;
    await link.pc.setRemoteDescription(payload);
    for (const candidate of link.candidates.splice(0)) await link.pc.addIceCandidate(candidate);
    if (payload.type === 'offer') {
      await link.pc.setLocalDescription();
      if (links.get(link.peer.id) === link) sendDescription(link);
    }
  }

  const off = room.onMessage<VoiceMessage>('voice', packet => {
    if (!microphone) return;
    if (packet.kind === 'ready') {
      ice = packet.ice;
    } else if (packet.kind === 'peers') {
      for (const [id, link] of links) {
        if (!packet.peers.some(peer => peer.id === id && peer.link === link.peer.link)) close(id);
      }
      for (const peer of packet.peers) {
        const current = links.get(peer.id);
        if (current) current.peer = peer;
        else addPeer(peer, microphone);
      }
      applyRouting();
    } else {
      const link = links.get(packet.peer);
      if (link?.peer.link === packet.link) {
        link.received = link.received.then(() => receiveSignal(link, packet.signal)).catch(() => voiceFailure(link));
      }
    }
  });

  function drop() {
    for (const id of links.keys()) close(id);
    applyRouting();
  }

  function rejoin() {
    if (microphone) send({ kind: 'enable' });
  }

  const reconnected = () => queueMicrotask(rejoin);
  room.onDrop(drop);
  room.onReconnect(reconnected);

  function stop() {
    microphone?.stop();
    microphone = undefined;
    drop();
    send({ kind: 'disable' });
  }

  return {
    async start() {
      if (pending || microphone) return;
      pending = true;
      message = '';
      update();
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
          throw new Error('Voice needs HTTPS or localhost and a WebRTC-capable browser.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true }, video: false,
        });
        if (disposed) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        microphone = stream.getAudioTracks()[0];
        if (!microphone) throw new Error('No microphone track was available.');
        microphone.addEventListener('ended', () => {
          message = 'Your microphone disconnected.';
          stop();
        }, { once: true });
        rejoin();
      } catch (error) {
        message = error instanceof DOMException ? 'Microphone unavailable. Check your browser permissions.'
          : error instanceof Error ? error.message : 'Could not open the microphone.';
      } finally {
        pending = false;
        update();
      }
    },
    stop,
    mute() {
      muted = !muted;
      applyRouting();
    },
    setMode(value: VoiceMode) {
      mode = value;
      applyRouting();
    },
    retry() {
      drop();
      message = '';
      send({ kind: 'disable' });
      rejoin();
      update();
    },
    async resumeAudio() {
      try {
        await Promise.all(Array.from(links.values(), link => link.audio.play()));
        message = '';
      } catch {
        message = 'Audio playback is blocked by your browser.';
      }
      update();
    },
    dispose() {
      disposed = true;
      stop();
      room.onDrop.remove(drop);
      room.onReconnect.remove(reconnected);
      off();
    },
  };
}
