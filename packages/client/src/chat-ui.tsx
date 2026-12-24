import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MAX_CHAT, cleanChat } from '@hop/shared';
import type { ChatLine } from '@hop/shared';
import type { PracticeConnection } from './network';

// How long a line stays on screen while the chat is closed.
const SHOWN_MS = 12_000;
const KEPT = 60;

type Shown = ChatLine & { key: number; at: number };

// Room-wide text chat. Enter opens it and sends; Escape closes it.
export function ChatUi({ room }: { room: PracticeConnection }) {
  const [lines, setLines] = useState<Shown[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let key = 0;
    return room.onMessage<ChatLine>('chat', line => {
      setLines(old => [...old.slice(1 - KEPT), { ...line, key: ++key, at: Date.now() }]);
      setNow(Date.now());
    });
  }, [room]);

  // Lines fade out on their own while the chat is closed.
  useEffect(() => {
    if (open || !lines.some(line => now - line.at < SHOWN_MS)) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, lines, now]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement ||
          (target instanceof HTMLElement && target.isContentEditable)) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [open, lines]);

  function send(event: FormEvent) {
    event.preventDefault();
    const text = cleanChat(draft);
    if (text && room.connection.isOpen) room.send('chat', { text });
    setDraft('');
    close();
  }
  function close() {
    setOpen(false);
    input.current?.blur();
    setNow(Date.now());
  }

  const visible = open ? lines : lines.filter(line => now - line.at < SHOWN_MS).slice(-6);
  return <section className={open ? 'chat open' : 'chat'} aria-label="Text chat">
    {visible.length > 0 && <ol ref={list} aria-live="polite">
      {visible.map(line => <li key={line.key} className={line.id === room.sessionId ? 'own' : undefined}>
        <b>{line.name}</b> {line.text}
      </li>)}
    </ol>}
    {open ? <form onSubmit={send}>
      <input ref={input} aria-label="Chat message" placeholder="Say something to everyone…" maxLength={MAX_CHAT}
        value={draft} onChange={event => setDraft(event.target.value)} onBlur={() => { if (!draft) close(); }}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setDraft(''); close(); } }} />
    </form> : <button type="button" className="chat-open" onClick={() => setOpen(true)}><kbd>Enter</kbd> Chat</button>}
  </section>;
}
