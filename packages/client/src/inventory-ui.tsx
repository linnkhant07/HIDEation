import { useEffect, useRef, useState } from 'react';
import { itemType, lockerPrompt } from '@hop/shared';
import type { LockerPickup, MapDefinition } from '@hop/shared';
import type { PracticeConnection } from './network';
import type { Readout } from './play';

const typing = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;

// Crosshair, locker prompt, pickup message and the Tab inventory.
export function LockerHud({ room, map, readout, open, setOpen }: {
  room: PracticeConnection;
  map: MapDefinition;
  readout?: Readout;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [toast, setToast] = useState<{ key: number; text: string }>();
  const [fresh, setFresh] = useState('');
  const timer = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const off = room.onMessage<LockerPickup>('pickup', ({ itemId }) => {
      const name = itemType(itemId)?.name ?? itemId;
      setToast({ key: Date.now(), text: `Picked up ${name}` });
      setFresh(itemId);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { setToast(undefined); setFresh(''); }, 2200);
    });
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      event.preventDefault();
      if (!event.repeat) setOpen(!openRef.current);
    };
    window.addEventListener('keydown', key);
    return () => {
      off();
      window.removeEventListener('keydown', key);
      window.clearTimeout(timer.current);
    };
  }, [room, setOpen]);

  const target = readout?.locker;
  const spec = target && map.lockers?.find(locker => locker.id === target.lockerId);
  const prompt = target && spec && lockerPrompt(spec, target.open, itemType(target.item)?.name, target.part);
  const bag = readout?.bag ?? [];
  const total = bag.reduce((sum, [, count]) => sum + count, 0);

  return <>
    {readout?.aiming && <div className={prompt ? 'crosshair targeting' : 'crosshair'} aria-hidden="true" />}
    {prompt && <div className="locker-prompt" role="status" data-testid="locker-prompt" data-action={prompt.action}>
      <strong>{prompt.title}</strong>
      {prompt.hint && <span>{prompt.hint}</span>}
    </div>}
    {toast && <p key={toast.key} className="pickup-toast" role="status">{toast.text}</p>}
    <button type="button" className="inventory-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      Inventory{total ? ` (${total})` : ''} <kbd>Tab</kbd>
    </button>
    {open && <aside className="inventory" aria-label="Inventory">
      <h2>Inventory</h2>
      {bag.length === 0 ? <p>No items yet. Search lockers to find some.</p> : <ul>
        {bag.map(([id, count]) => {
          const item = itemType(id);
          return <li key={id} className={id === fresh ? 'fresh' : undefined}>
            <span className="item-icon" aria-hidden="true">{item?.icon ?? '?'}</span>
            <span className="item-text"><strong>{item?.name ?? id}</strong>{item && <small>{item.description}</small>}</span>
            {(item?.stackable ?? true) && <span className="item-count" aria-label={`Quantity ${count}`}>×{count}</span>}
          </li>;
        })}
      </ul>}
    </aside>}
  </>;
}
