import { lazy, Suspense, useEffect, useRef, useState } from 'react';

/**
 * "See it in the workspace": one large window that plays a recording-like demo of the real ForgeSpec workspace
 * (GitHub-style product demo). The window itself (AppDemoWindow) is the real workspace board, part panel and checks,
 * driven by a script with sample data. It is downloaded only when the section comes near the screen, because the
 * board needs the canvas library. Without IntersectionObserver (tests) the caption and steps still show.
 */
const Window = lazy(() => import('./AppDemoWindow'));

export const DEMO_STEPS = ['Add a part', 'See the check fail', 'Move it to the right rail', 'Commit a version', 'Invite a teammate'] as const;

export function AppDemo() {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [step, setStep] = useState(0);
  const [reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const load = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: '800px 0px' });
    const play = new IntersectionObserver(([e]) => setOnScreen(!!e?.isIntersecting), { threshold: 0.25 });
    load.observe(el);
    play.observe(el);
    return () => (load.disconnect(), play.disconnect());
  }, []);

  return (
    <section ref={ref} className="block demo" id="demo" aria-label="ForgeSpec workspace demo">
      <ol className="demo-steps" aria-label="What the demo shows">
        {DEMO_STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'is-on' : ''} aria-current={i === step ? 'step' : undefined}>
            <span aria-hidden="true">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <div className="demo-wrap">
        <div className="demo-window">
          <div className="demo-chrome" aria-hidden="true">
            <i />
            <i />
            <i />
            <span className="demo-url">forgespec.vercel.app/projects/line-follower/bom</span>
          </div>
          {near ? (
            <Suspense fallback={<div className="demo-viewport demo-loading" />}>
              <Window playing={!reduce && onScreen} reduce={reduce} onStep={setStep} />
            </Suspense>
          ) : (
            <div className="demo-viewport demo-loading" />
          )}
        </div>
        <div className="demo-foot">
          <p>Example project with sample parts and prices.</p>
        </div>
      </div>
    </section>
  );
}
