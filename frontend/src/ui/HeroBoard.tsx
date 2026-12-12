import { memo, useEffect, useRef, useState } from 'react';
import type { BoardController } from './boardMotion';

interface Props {
  /** Tour stop to focus (index into TOUR), or -1 for the whole board. */
  step: number;
  /** Stop the board turning. */
  hold: boolean;
  /** A part on the tour was clicked on the board. */
  onPart: (id: string) => void;
  /** The first frame is on screen (the tour waits for the intro to play). */
  onReady?: () => void;
}

/**
 * The hero's 3D circuit board. three.js loads in its own chunk after the page is up, so the headline is never
 * waiting on it. Decorative (aria-hidden): the tour box under it says the same things in text.
 */
export const HeroBoard = memo(function HeroBoard({ step, hold, onPart, onReady }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useRef<BoardController | null>(null);
  const latest = useRef({ step, hold, onPart, onReady });
  latest.current = { step, hold, onPart, onReady };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof WebGLRenderingContext === 'undefined') return; // no WebGL (old browsers, tests): the tour box still works
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;
    import('./boardMotion')
      .then(({ initHeroBoard }) => {
        if (cancelled || !ref.current) return;
        board.current = initHeroBoard(ref.current, {
          reduce,
          onPart: (id) => latest.current.onPart(id),
          onReady: () => {
            setReady(true);
            latest.current.onReady?.();
          },
        });
        board.current?.show(latest.current.step);
        board.current?.hold(latest.current.hold);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      board.current?.destroy();
      board.current = null;
    };
  }, []);

  useEffect(() => board.current?.show(step), [step]);
  useEffect(() => board.current?.hold(hold), [hold]);

  return <div ref={ref} className={`hero-stage${ready ? ' is-ready' : ''}`} aria-hidden="true" />;
});
