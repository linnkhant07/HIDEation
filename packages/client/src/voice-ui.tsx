import { useEffect, useRef, useState } from 'react';
import type { PracticeConnection } from './network';
import { connectVoice } from './voice';
import type { VoiceView } from './voice';

export function VoiceUi({ room }: { room: PracticeConnection }) {
  const [view, setView] = useState<VoiceView>();
  const voice = useRef<ReturnType<typeof connectVoice>>(null);

  useEffect(() => {
    const session = connectVoice(room, setView);
    voice.current = session;
    return () => {
      session.dispose();
      voice.current = null;
    };
  }, [room]);

  return <section className="voice-tools" aria-label="Voice chat">
    {!view?.enabled ? <button type="button" disabled={view?.pending} onClick={() => void voice.current?.start()}>
      {view?.pending ? 'Opening microphone…' : 'Join voice'}
    </button> : <>
      <button type="button" aria-pressed={view.muted} onClick={() => voice.current?.mute()}>
        {view.muted ? 'Unmute mic' : 'Mute mic'}
      </button>
      {view.radio && <button type="button" aria-pressed={view.mode === 'radio'}
        onClick={() => voice.current?.setMode(view.mode === 'radio' ? 'proximity' : 'radio')}>
        {view.mode === 'radio' ? 'Walkie-talkie on' : 'Use walkie-talkie'}
      </button>}
      <button type="button" onClick={() => voice.current?.stop()}>Leave voice</button>
      <small role="status" data-testid="voice-peers">{view.connected} voice {view.connected === 1 ? 'peer' : 'peers'}</small>
    </>}
    {view?.message && <div role="status">
      <small>{view.message}</small>
      {view.enabled && <button type="button" onClick={() => view.message.includes('Enable audio')
        ? void voice.current?.resumeAudio() : voice.current?.retry()}>
        {view.message.includes('Enable audio') ? 'Enable audio' : 'Reconnect voice'}
      </button>}
    </div>}
  </section>;
}
