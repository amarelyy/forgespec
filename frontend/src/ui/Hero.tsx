import { CSSProperties, useEffect, useRef, useState } from 'react';
import { HeroBoard } from './HeroBoard';
import type { BoardPick } from './boardMotion';

interface Props {
  onGuest: () => void;
}

/** What the app does. Each item ends in a real line from the sample project, split into pieces that arrive one by one. */
const FEATURES = [
  { name: 'Search', desc: 'Type a part number. Specs come straight from the distributor.', proof: ['"1.71V ~ 3.6V"', '→', '1.71–3.6 V'] },
  { name: 'Check', desc: 'Every part is checked against your power rail.', proof: ['BME280', 'fails on the 5 V rail'], bad: true },
  { name: 'Versions', desc: 'Every save is a version you can compare.', proof: ['v14', '→', 'v15', '2 parts added'] },
  { name: 'Export', desc: 'A clean parts list for suppliers, with prices.', proof: ['CSV', 'PDF', 'total $7.41'] },
] as const;

/**
 * Where each item sits relative to the active one, like a wheel turning: one above, the active one in the middle
 * with its details open, two below. Values are [top in rem, scale, opacity].
 */
const SLOTS: Record<number, [number, number, number]> = { [-1]: [3.6, 0.5, 0.3], 0: [10, 1, 1], 1: [22.6, 0.5, 0.42], 2: [26.8, 0.5, 0.26] };

/** Scroll distance for one step, and the shortest time between two steps (one trackpad swipe sends many events). */
const TURN_PX = 30;
const TURN_MS = 420;

export function Hero({ onGuest }: Props) {
  const n = FEATURES.length;
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const prevOffset = useRef<number[]>([]);

  // The wheel only turns while the pointer is over it and the user scrolls, and it loops: after the last item
  // comes the first again. Scrolling with the pointer anywhere else on the hero still moves the page.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let travelled = 0;
    let lastTurn = -Infinity;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return; // pinch zoom and sideways scrolling are not ours
      if (e.timeStamp - lastTurn < TURN_MS) return e.preventDefault();
      const next = (activeRef.current + Math.sign(e.deltaY) + n) % n; // endless: past the last item it comes back to the first
      e.preventDefault();
      travelled += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // some browsers count lines, not pixels
      if (Math.abs(travelled) < TURN_PX) return;
      travelled = 0;
      lastTurn = e.timeStamp;
      activeRef.current = next;
      setActive(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false }); // React's onWheel cannot stop the page scrolling
    return () => el.removeEventListener('wheel', onWheel);
  }, [n]);

  // Board parts link into the page: the MCU to the library, the sensor and regulator to the walkthrough.
  const onPick = (id: BoardPick) => {
    if (id === 'mcu') onGuest();
    else document.getElementById('tour')?.scrollIntoView({ behavior: 'smooth' });
  };

  const offsets = FEATURES.map((_, i) => ((i - active + n + 1) % n) - 1);
  // An item that wraps from the top to the bottom of the wheel moves instantly instead of sliding through the others.
  const jumps = offsets.map((o, i) => prevOffset.current[i] !== undefined && Math.abs(o - prevOffset.current[i]!) > 1);
  useEffect(() => {
    prevOffset.current = offsets;
  });

  return (
    <section className="hero" id="hero" aria-labelledby="hero-title">
      <h1 id="hero-title" className="sr-only">
        ForgeSpec: catch the 3.3&nbsp;V part on your 5&nbsp;V rail before you buy it.
      </h1>
      <div className="wrap hero-grid">
        <div ref={ref} className="wheel">
          <ol className="wheel-list" aria-label="What you can do">
            {FEATURES.map((f, i) => {
              const on = i === active;
              const [y, s, o] = SLOTS[offsets[i]!]!;
              const style = { '--y': `${y}rem`, '--s': s, '--o': o } as CSSProperties;
              return (
                <li key={f.name} className={`wi${on ? ' is-on' : ''}${'bad' in f ? ' is-bad' : ''}${jumps[i] ? ' is-jump' : ''}`} style={style}>
                  <button type="button" className="wi-name" aria-expanded={on} aria-controls={`wi-${i}`} onClick={() => setActive(i)}>
                    {f.name}
                  </button>
                  <div className="wi-more" id={`wi-${i}`}>
                    <div className="wi-inner">
                      <p className="wi-desc">{f.desc}</p>
                      <p className="wi-proof">
                        {f.proof.map((seg, k) => (
                          <span key={k} className={seg === '→' ? 'wi-seg is-arrow' : 'wi-seg'} style={{ '--i': k } as CSSProperties}>
                            {seg}
                          </span>
                        ))}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <HeroBoard onPick={onPick} />
      </div>
    </section>
  );
}
