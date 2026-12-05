import { ReactNode, useEffect, useRef, useState } from 'react';
import { WsIcon } from './icons';

/** The maximise / restore toggle every popup carries in its header. */
export function MaxButton({ max, onToggle, what = 'window' }: { max: boolean; onToggle: () => void; what?: string }) {
  return (
    <button type="button" className="ws-iconbtn" aria-label={max ? `Restore ${what} size` : `Maximise ${what}`} aria-pressed={max} title={max ? 'Restore size' : 'Maximise'} onClick={onToggle}>
      <WsIcon name={max ? 'restore' : 'maximize'} />
    </button>
  );
}

/**
 * Small tasks open here; anything that needs a wide table or a long form gets its own page.
 * `wide` gives forms with tables more room; every modal can be maximised from its header.
 */
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [max, setMax] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ws-modal${wide ? ' is-wide' : ''}${max ? ' is-max' : ''}`}
      aria-label={title}
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="ws-modal-body">
        <div className="ws-modal-head">
          <h2>{title}</h2>
          <span className="ws-modal-acts">
            <MaxButton max={max} onToggle={() => setMax(!max)} />
            <button type="button" className="ws-iconbtn" aria-label="Close" onClick={onClose}>
              <WsIcon name="close" />
            </button>
          </span>
        </div>
        {children}
      </div>
    </dialog>
  );
}
