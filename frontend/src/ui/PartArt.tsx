import type { ReactNode } from 'react';
import type { IconKey } from './catalog';

/*
 * Larger drawings of parts for the landing page, in the spirit of a breadboard simulator: boards seen from above with
 * their headers, chips and connectors. Generic on purpose: no maker logos, only the part number in the silkscreen.
 * All drawn on a 160 x 100 grid.
 */

const GOLD = '#d4b04a';
const PIN = '#c4ccd4';
const CHIP = '#171b21';
const SILK = '#f2f4f6';

/** A row of header holes with gold rings. */
function holes(x: number, y: number, n: number, gap = 7, vertical = false) {
  return Array.from({ length: n }, (_, i) => (
    <g key={`${x}-${y}-${i}`}>
      <circle cx={vertical ? x : x + i * gap} cy={vertical ? y + i * gap : y} r="2.3" fill={GOLD} />
      <circle cx={vertical ? x : x + i * gap} cy={vertical ? y + i * gap : y} r="1.1" fill="#2a2f36" />
    </g>
  ));
}

/** Legs along the sides of a chip package. */
function legs(x: number, y: number, w: number, h: number, n: number, sides: 'tb' | 'lr' | 'all') {
  const out: ReactNode[] = [];
  const step = (len: number) => len / (n + 1);
  if (sides !== 'lr')
    for (let i = 1; i <= n; i++) {
      out.push(<rect key={`t${i}`} x={x + i * step(w) - 0.8} y={y - 3} width="1.6" height="3" fill={PIN} />);
      out.push(<rect key={`b${i}`} x={x + i * step(w) - 0.8} y={y + h} width="1.6" height="3" fill={PIN} />);
    }
  if (sides !== 'tb')
    for (let i = 1; i <= n; i++) {
      out.push(<rect key={`l${i}`} x={x - 3} y={y + i * step(h) - 0.8} width="3" height="1.6" fill={PIN} />);
      out.push(<rect key={`r${i}`} x={x + w} y={y + i * step(h) - 0.8} width="3" height="1.6" fill={PIN} />);
    }
  return out;
}

const label = (x: number, y: number, text: string, size = 6, fill = SILK, anchor: 'start' | 'middle' = 'middle') => (
  <text x={x} y={y} fill={fill} fontSize={size} fontFamily="JetBrains Mono, ui-monospace, monospace" fontWeight="600" textAnchor={anchor}>
    {text}
  </text>
);

type Art = (mpn: string) => ReactNode;

const ART: Record<string, Art> = {
  // An 8-bit dev board: blue, USB-B, barrel jack, a DIP chip and long header rows.
  avr: (mpn) => (
    <>
      <rect x="10" y="12" width="140" height="76" rx="5" fill="#1d63b8" />
      <rect x="6" y="22" width="22" height="20" rx="2" fill="#aab3bc" />
      <rect x="6" y="58" width="20" height="18" rx="3" fill={CHIP} />
      {holes(46, 18, 14)}
      {holes(52, 82, 12)}
      <rect x="64" y="50" width="62" height="16" rx="1.5" fill={CHIP} />
      {legs(64, 50, 62, 16, 12, 'tb')}
      <circle cx="69" cy="58" r="1.6" fill="#3a434c" />
      {label(95, 46, mpn, 6)}
      <rect x="40" y="34" width="7" height="4" fill={GOLD} />
      <circle cx="140" cy="20" r="2.6" fill={CHIP} />
    </>
  ),
  // A Wi-Fi module on a black carrier: a metal can and the meandering antenna at the top.
  esp32: (mpn) => (
    <>
      <rect x="20" y="8" width="120" height="84" rx="6" fill="#20252c" />
      {holes(30, 14, 15)}
      {holes(30, 86, 15)}
      <rect x="40" y="24" width="80" height="52" rx="3" fill="#2d333b" />
      <rect x="64" y="30" width="50" height="40" rx="2" fill="#b9c2ca" />
      <rect x="67" y="33" width="44" height="34" rx="1.5" fill="#cfd6dc" />
      {label(89, 53, mpn.split('-')[0] ?? mpn, 6, '#2d333b')}
      <path d="M44 30h12v6h-12v6h12v6h-12v6h12v6h-12v6h12" fill="none" stroke={GOLD} strokeWidth="1.6" />
      <rect x="22" y="44" width="10" height="12" rx="2" fill="#aab3bc" />
      <circle cx="132" cy="44" r="3" fill="#e9edf1" />
      <circle cx="132" cy="58" r="3" fill="#e9edf1" />
    </>
  ),
  // A slim white Cortex-M board with a round crystal and a square chip.
  stm32: (mpn) => (
    <>
      <rect x="12" y="20" width="136" height="60" rx="4" fill="#eef1f4" />
      {holes(26, 26, 17)}
      {holes(26, 74, 17)}
      <rect x="62" y="36" width="28" height="28" rx="1.5" fill={CHIP} />
      {legs(62, 36, 28, 28, 6, 'all')}
      <circle cx="66" cy="40" r="1.3" fill="#3a434c" />
      <rect x="104" y="42" width="16" height="9" rx="4.5" fill="#aab3bc" />
      <rect x="12" y="42" width="12" height="16" rx="2" fill="#aab3bc" />
      <circle cx="132" cy="50" r="4" fill="#1d63b8" />
      {label(76, 72, mpn.slice(0, 11), 5, '#3a434c')}
    </>
  ),
  // A green board with castellated edges and a USB port at one end.
  pico: (mpn) => (
    <>
      <rect x="14" y="24" width="132" height="52" rx="3" fill="#1f7a3a" />
      {Array.from({ length: 18 }, (_, i) => (
        <g key={i}>
          <rect x={22 + i * 6.8} y="24" width="3.6" height="5" fill={GOLD} />
          <rect x={22 + i * 6.8} y="71" width="3.6" height="5" fill={GOLD} />
        </g>
      ))}
      <rect x="6" y="40" width="14" height="20" rx="2" fill="#aab3bc" />
      <rect x="70" y="36" width="28" height="28" rx="1.5" fill={CHIP} />
      {legs(70, 36, 28, 28, 6, 'all')}
      <rect x="110" y="40" width="22" height="20" rx="1.5" fill="#2a2f36" />
      {label(84, 53, mpn, 5)}
      <rect x="40" y="42" width="8" height="5" rx="1" fill="#e9edf1" />
    </>
  ),
  // A linear regulator in a TO-220 package: metal tab with its hole, black body, three legs.
  reg: (mpn) => (
    <>
      <rect x="50" y="6" width="60" height="26" rx="2" fill="#b9c2ca" />
      <circle cx="80" cy="19" r="6" fill="#59636e" />
      <rect x="48" y="30" width="64" height="38" rx="2" fill={CHIP} />
      {label(80, 52, mpn, 6)}
      {[62, 80, 98].map((x) => (
        <rect key={x} x={x - 2.5} y="68" width="5" height="26" fill={PIN} />
      ))}
    </>
  ),
  // A small low-dropout regulator on a breakout: SOT-223 chip and two capacitors.
  ldo: (mpn) => (
    <>
      <rect x="34" y="18" width="92" height="64" rx="4" fill="#1d63b8" />
      {holes(58, 74, 3, 22)}
      <rect x="64" y="30" width="32" height="20" rx="1.5" fill={CHIP} />
      <rect x="72" y="24" width="16" height="6" fill={PIN} />
      {[68, 80, 92].map((x) => (
        <rect key={x} x={x - 2} y="50" width="4" height="5" fill={PIN} />
      ))}
      <rect x="42" y="34" width="10" height="14" rx="1.5" fill="#d8a64a" />
      <rect x="108" y="34" width="10" height="14" rx="1.5" fill="#d8a64a" />
      {label(80, 64, mpn, 5.5)}
    </>
  ),
  // A purple sensor breakout: a tiny metal-lid sensor in the middle and a header row.
  sensor: (mpn) => (
    <>
      <rect x="36" y="14" width="88" height="72" rx="5" fill="#5b34a6" />
      <circle cx="46" cy="24" r="4" fill="#20252c" />
      <circle cx="114" cy="24" r="4" fill="#20252c" />
      <rect x="70" y="32" width="20" height="20" rx="2" fill="#cfd6dc" />
      <circle cx="80" cy="42" r="2.2" fill="#8a949e" />
      {holes(56, 76, 5, 12)}
      {label(80, 64, mpn, 6)}
    </>
  ),
  // A motion sensor breakout: blue board, square chip.
  imu: (mpn) => (
    <>
      <rect x="40" y="14" width="80" height="72" rx="4" fill="#1d63b8" />
      <rect x="66" y="30" width="28" height="28" rx="1.5" fill={CHIP} />
      {legs(66, 30, 28, 28, 6, 'all')}
      {holes(52, 76, 8)}
      {label(80, 68, mpn, 6)}
    </>
  ),
  // The ultrasonic module: two round transducers on a blue board.
  sonar: (mpn) => (
    <>
      <rect x="8" y="22" width="144" height="56" rx="3" fill="#1d63b8" />
      {[44, 116].map((x) => (
        <g key={x}>
          <circle cx={x} cy="50" r="22" fill="#c4ccd4" />
          <circle cx={x} cy="50" r="17" fill="#3a434c" />
          <circle cx={x} cy="50" r="10" fill="#2a2f36" />
        </g>
      ))}
      <rect x="72" y="26" width="16" height="8" rx="2" fill="#aab3bc" />
      {holes(70, 72, 4, 7)}
      {label(80, 66, mpn, 5)}
    </>
  ),
  // A hobby servo from above: body, mounting ears and the horn.
  servo: (mpn) => (
    <>
      <rect x="8" y="40" width="144" height="20" rx="3" fill="#20252c" />
      <rect x="28" y="20" width="104" height="60" rx="4" fill="#2d333b" />
      <circle cx="60" cy="50" r="16" fill="#1a1e24" />
      <rect x="54" y="18" width="12" height="64" rx="6" fill="#e9edf1" />
      <circle cx="60" cy="50" r="5" fill="#aab3bc" />
      <circle cx="18" cy="50" r="3" fill="#0f1215" />
      <circle cx="142" cy="50" r="3" fill="#0f1215" />
      {label(104, 53, mpn, 7)}
    </>
  ),
  // A motor driver breakout: red board with a power chip and screw terminals.
  driver: (mpn) => (
    <>
      <rect x="28" y="16" width="104" height="68" rx="4" fill="#b8332f" />
      <rect x="62" y="32" width="36" height="24" rx="1.5" fill={CHIP} />
      {legs(62, 32, 36, 24, 8, 'tb')}
      {holes(40, 76, 12)}
      {label(80, 70, mpn.slice(0, 7), 6)}
      <rect x="32" y="22" width="20" height="12" rx="1" fill="#1d63b8" />
      <rect x="108" y="22" width="20" height="12" rx="1" fill="#1d63b8" />
    </>
  ),
  res: (mpn) => (
    <>
      <line x1="10" y1="50" x2="150" y2="50" stroke={PIN} strokeWidth="3" />
      <rect x="46" y="36" width="68" height="28" rx="12" fill="#d9b98c" />
      {[60, 72, 84, 100].map((x, i) => (
        <rect key={x} x={x} y="36" width="5" height="28" fill={['#8b5a2b', '#111', '#e2711d', '#c9a227'][i]} />
      ))}
      {label(80, 84, mpn.slice(0, 10), 6, '#8a949e')}
    </>
  ),
  cap: (mpn) => (
    <>
      <line x1="62" y1="60" x2="62" y2="94" stroke={PIN} strokeWidth="3" />
      <line x1="98" y1="60" x2="98" y2="94" stroke={PIN} strokeWidth="3" />
      <ellipse cx="80" cy="42" rx="34" ry="26" fill="#d98c2b" />
      {label(80, 46, mpn.slice(0, 10), 5.5, '#3a2108')}
    </>
  ),
  conn: (mpn) => (
    <>
      <rect x="44" y="26" width="72" height="44" rx="3" fill="#f2f0e8" />
      <rect x="52" y="34" width="56" height="24" rx="2" fill="#d8d3c2" />
      {[68, 92].map((x) => (
        <rect key={x} x={x - 3} y="40" width="6" height="12" fill={PIN} />
      ))}
      {[68, 92].map((x) => (
        <rect key={`l${x}`} x={x - 1.5} y="70" width="3" height="20" fill={PIN} />
      ))}
      {label(80, 20, mpn, 6, '#8a949e')}
    </>
  ),
  module: (mpn) => ART.esp32!(mpn),
  mcu: (mpn) => ART.avr!(mpn),
};

/** Which drawing a part gets: a few well-known parts have their own board, the rest follow their kind. */
export function artFor(mpn: string, kind: IconKey | string): string {
  const m = mpn.toUpperCase();
  if (m.startsWith('ESP32')) return 'esp32';
  if (m.startsWith('STM32')) return 'stm32';
  if (m.startsWith('RP2040')) return 'pico';
  if (m.startsWith('ATMEGA')) return 'avr';
  if (m.startsWith('AMS1117')) return 'ldo';
  if (m.startsWith('MPU')) return 'imu';
  return kind in ART ? kind : 'mcu';
}

/** `silk` prints the part number on the board; leave it off where the name is already written next to the drawing. */
export function PartArt({ mpn, kind, className, silk = true }: { mpn: string; kind: IconKey | string; className?: string; silk?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 160 100" aria-hidden="true" focusable="false">
      {ART[artFor(mpn, kind)]!(silk ? mpn : '')}
    </svg>
  );
}
