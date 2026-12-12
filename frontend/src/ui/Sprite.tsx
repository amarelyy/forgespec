/** Shared icon sprite. Use with <Icon name="search" />. One stroke weight, no emoji. */
export function Sprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></symbol>
      <symbol id="i-chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></symbol>
      <symbol id="i-left" viewBox="0 0 24 24"><path d="M19 12H5m6-6-6 6 6 6" /></symbol>
      <symbol id="i-right" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></symbol>
      <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" /></symbol>
      <symbol id="i-play" viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" /></symbol>
      <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></symbol>
      <symbol id="i-pen" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z" /></symbol>
      <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5.5h4V20" /></symbol>
    </svg>
  );
}

export type IconName = 'search' | 'chev' | 'left' | 'right' | 'pause' | 'play' | 'lock' | 'pen' | 'home';

export function Icon({ name, size, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ico ${className}`.trim()} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

/**
 * The logo: a pixel-art chip on a 16 x 16 grid, four legs top and bottom, "FS" printed on it.
 * Drawn at whole multiples of 16 px (16, 32, 48) so every pixel stays square. Same drawing as public/favicon.svg.
 */
export function LogoMark({ className = 'logo-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#94a3b8" d="M3 1h1v2H3zM6 1h1v2H6zM9 1h1v2H9zM12 1h1v2h-1zM3 13h1v2H3zM6 13h1v2H6zM9 13h1v2H9zM12 13h1v2h-1z" />
      <path fill="#2563eb" d="M3 3h10v1H3zM2 4h12v8H2z" />
      <path fill="#1e3a8a" d="M3 12h10v1H3z" />
      <path fill="#ffffff" d="M4 5h3v1H4zM4 6h1v1H4zM4 7h2v1H4zM4 8h1v2H4zM9 5h3v1H9zM9 6h1v1H9zM9 7h3v1H9zM11 8h1v1h-1zM9 9h3v1H9z" />
    </svg>
  );
}

/**
 * The landing page wordmark: "ForgeSpec" with the chip standing in for the "o". The chip's body is as tall as the
 * capitals, so its legs stick out above and below the letters. The workspace shows the chip on its own (LogoMark).
 */
export function Wordmark() {
  return (
    <span className="wordmark" aria-hidden="true">
      F<LogoMark className="wm-chip" />
      rge<span className="wm-spec">Spec</span>
    </span>
  );
}
