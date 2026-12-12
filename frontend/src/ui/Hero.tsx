import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { HeroBoard } from './HeroBoard';
import { TOUR, dwellFor } from './boardTour';

interface Props {
  /** Opens the sign-up window with this email filled in. */
  onSignUp: (email: string) => void;
  onSignIn: () => void;
  onGuest: () => void;
}

/**
 * Hero: the headline on the left and the 3D board touring its parts on the right, the email sign-up under both. The tour starts on a part straight away and moves on every couple of seconds; rings beam green
 * round a part that checks out and red round the BME280 on the wrong rail. Hovering the board or scrolling away holds it.
 */
export function Hero({ onSignUp, onSignIn, onGuest }: Props) {
  const [email, setEmail] = useState('');
  const [reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Reduced motion: the board rests on the failing sensor, the one part the headline is about.
  const [step, setStep] = useState(() => (reduce ? TOUR.findIndex((s) => s.check && !s.check.pass) : 0));
  const [pointer, setPointer] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const held = pointer || offscreen;

  useEffect(() => {
    if (reduce || held) return;
    const id = window.setTimeout(() => setStep((s) => (s + 1) % TOUR.length), dwellFor(TOUR[step]!));
    return () => clearTimeout(id);
  }, [reduce, held, step]);

  // Nothing moves while the hero is scrolled out of view.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e?.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const onPart = useCallback((id: string) => setStep(TOUR.findIndex((s) => s.id === id)), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSignUp(email.trim());
  };

  return (
    <section ref={sectionRef} className="hero" id="hero" aria-labelledby="hero-title">
      {/* The headline on the left, the board on the right, the sign-up centred under both. */}
      <div className="hero-grid">
        <h1 id="hero-title" className="hero-title">
          <span>Catch</span> <span>electrical</span> <span className="hl-ok">incompatibilities</span>
        </h1>

        <div className="hero-left">
          <div className="hero-board" onPointerEnter={(e) => e.pointerType === 'mouse' && setPointer(true)} onPointerLeave={() => setPointer(false)}>
            <HeroBoard step={step} hold={held} onPart={onPart} />
            <p className="sr-only">
              A 3D circuit board for a line-follower robot. ForgeSpec checks each part against the rail that powers it. The
              BME280 sensor is rated 1.71 to 3.6 V but is wired to the 5 V rail, so it fails the check; the rest pass.
            </p>
          </div>
        </div>

        <div className="hero-text">
          <form className="join" onSubmit={submit} noValidate>
            <label className="sr-only" htmlFor="join-email">
              Email address
            </label>
            <input
              id="join-email"
              className="join-input"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="btn btn-primary join-btn">
              Sign up for ForgeSpec
            </button>
          </form>
          <p className="join-alt">
            <button type="button" className="link-btn" onClick={onGuest}>
              Browse parts as guest
            </button>
            . Have an account?{' '}
            <button type="button" className="link-btn" onClick={onSignIn}>
              Sign in
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}
