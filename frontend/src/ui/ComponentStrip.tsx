import { useEffect, useRef, useState } from 'react';
import { CATALOG } from './catalog';
import { PartArt } from './PartArt';

const PARTS = CATALOG.flatMap(([, parts]) => parts);
/** Seven parts of different kinds: enough to say "there are parts here", not a catalogue. */
const SHOWN = ['ATMEGA328P-AU', 'ESP32-WROOM-32E', 'LM7805CT', 'BME280', 'STM32F407VGT6', 'HC-SR04', 'RP2040']
  .map((mpn) => PARTS.find((p) => p.mpn === mpn)!)
  .filter(Boolean);

/**
 * DigiKey says it offers "more than 17.7 million components" (its Q3 2026 announcement). The page shows the whole
 * millions only, with "++" for the rest, so the figure is never higher than the real one. Not fetched: a fixed number.
 */
const DIGIKEY_MILLIONS = 17;

/** Counts from 0 to `to` once it is on screen, easing out; reduced motion shows the number straight away. */
function useCountUp(to: number, start: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(to);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 2000);
      setN(Math.round(to * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, start]);
  return n;
}

/**
 * "17M++ components": DigiKey's catalogue size, counting up from zero when the section comes into view.
 * Under it a few parts glide past on a loop. Picking one looks it up below.
 */
export function ComponentStrip({ onPick }: { onPick: (mpn: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const shown = useCountUp(DIGIKEY_MILLIONS, seen);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setSeen(true);
    const on = new IntersectionObserver(([e]) => e?.isIntersecting && (setSeen(true), on.disconnect()), { threshold: 0.4 });
    on.observe(el);
    return () => on.disconnect();
  }, []);

  const card = (p: (typeof SHOWN)[number], copy: boolean) => (
    <li key={`${p.mpn}${copy ? '-2' : ''}`} aria-hidden={copy || undefined}>
      <button type="button" className="strip-card" tabIndex={copy ? -1 : undefined} onClick={() => onPick(p.mpn)} aria-label={`Look up ${p.mpn} in the Component Library`}>
        <PartArt mpn={p.mpn} kind={p.ic} className="strip-art" silk={false} />
        <span className="strip-mpn">{p.mpn}</span>
      </button>
    </li>
  );

  return (
    <section ref={ref} className="block strip" id="parts" aria-labelledby="strip-title">
      <h2 id="strip-title" className="strip-title">
        <span className="strip-count" aria-hidden="true">{shown}M++</span>
        <span className="sr-only">{DIGIKEY_MILLIONS}M++</span> components
      </h2>
      {/* Two copies of the row back to back, so the loop never shows a gap. Hovering or focusing holds it. */}
      <div className="strip-marquee">
        <ul className="strip-rail" aria-label="Parts you can check">
          {SHOWN.map((p) => card(p, false))}
          {SHOWN.map((p) => card(p, true))}
        </ul>
      </div>
    </section>
  );
}
