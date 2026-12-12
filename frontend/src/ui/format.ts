import type { Component, SpecValue } from '../index';

const UNIT_LABEL: Record<string, string> = { ohm: 'Ω', degC: '°C' };
const unit = (u: string | null) => (u ? (UNIT_LABEL[u] ?? u) : '');

const trim = (n: number) => String(Number(n.toPrecision(6)));

export function formatSpec(s: SpecValue | undefined): string {
  if (!s || s.value === null) return s?.raw ?? '';
  return `${trim(s.value)}${s.unit ? ` ${unit(s.unit)}` : ''}`;
}

const PREFIXES: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']];
const SCALED = new Set(['V', 'A', 'Hz', 'W', 'F', 'H']);

/** A number as people read it on a datasheet: 168 MHz, 240 mA, 3.3 V. Units that do not scale stay as they are. */
export function readableSpec(s: SpecValue | undefined): string {
  if (!s || s.value === null) return s?.raw ?? '';
  const u = s.unit ?? '';
  if (!SCALED.has(u) || s.value === 0) return formatSpec(s);
  const abs = Math.abs(s.value);
  const [div, p] = PREFIXES.find(([d]) => abs >= d) ?? PREFIXES[PREFIXES.length - 1]!;
  return `${trim(s.value / div)} ${p}${u}`;
}

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();

/**
 * One short line that says what a part is ("Humidity/pressure/temperature sensor"), for people who only know it by its
 * part number. Built from the catalogue name without the part number; distributor names in capitals fall back to the
 * longer description.
 */
export function partBlurb(c: { mpn: string; name: string; category: string; description?: string }): string {
  const strip = (t: string) => t.replace(new RegExp(`^\\s*${c.mpn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s,:-]*`, 'i'), '').trim();
  let text = strip(c.name);
  const shouty = text.length > 3 && text === text.toUpperCase() && /[A-Z]/.test(text);
  if ((!text || shouty) && c.description) text = strip(c.description);
  if (text && text === text.toUpperCase() && /[A-Z]{4}/.test(text)) text = sentence(text);
  if (!text) return CATEGORY_LABEL[c.category] ?? '';
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (text.length <= 110) return text;
  const cut = text.slice(0, 110);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 60 ? cut.lastIndexOf(' ') : 110).replace(/[,;:-]+$/, '')}...`;
}

const val = (c: Component, key: string) => c.specs[key]?.value ?? null;

function range(c: Component, lo: string, hi: string): string | null {
  const a = val(c, lo);
  const b = val(c, hi);
  if (a === null && b === null) return null;
  const u = unit(c.specs[hi]?.unit ?? c.specs[lo]?.unit ?? null);
  if (a !== null && b !== null) return a === b ? `${trim(a)} ${u}` : `${trim(a)} to ${trim(b)} ${u}`;
  return `${trim((a ?? b)!)} ${u}`;
}

export interface KeySpec {
  label: string;
  value: string;
}

/** The handful of numbers an engineer scans first. */
export function keySpecs(c: Component): KeySpec[] {
  const out: KeySpec[] = [];
  const add = (label: string, value: string | null) => value && out.push({ label, value });
  add('Supply', range(c, 'voltage_min', 'voltage_max'));
  add('Output', val(c, 'output_voltage') !== null ? formatSpec(c.specs.output_voltage) : null);
  add('Draw', val(c, 'current_max') !== null ? formatSpec(c.specs.current_max) : null);
  add('Max output', val(c, 'output_current_max') !== null ? formatSpec(c.specs.output_current_max) : null);
  const dims = ['length_mm', 'width_mm', 'height_mm'].map((k) => val(c, k)).filter((v): v is number => v !== null);
  add('Size', dims.length ? `${dims.map(trim).join(' x ')} mm` : null);
  return out;
}

const LABELS: Record<string, string> = {
  voltage_min: 'Supply voltage (min)',
  voltage_max: 'Supply voltage (max)',
  output_voltage: 'Output voltage',
  current_max: 'Current draw (max)',
  output_current_max: 'Output current (max)',
  power_max: 'Power (max)',
  logic_voltage: 'Logic level',
  frequency: 'Frequency',
  temp_min_c: 'Operating temp (min)',
  temp_max_c: 'Operating temp (max)',
  length_mm: 'Length',
  width_mm: 'Width',
  height_mm: 'Height',
};

export const specLabel = (key: string) => LABELS[key] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const CATEGORY_LABEL: Record<string, string> = {
  mcu: 'Microcontroller',
  power: 'Power',
  sensor: 'Sensor',
  display: 'Display',
  actuator: 'Actuator',
  ic: 'IC',
  passive: 'Passive',
  connector: 'Connector',
  pcb: 'PCB',
  enclosure: 'Enclosure',
};

/** Matches emoji and pictographs (but not the plain text marks (c) (R) TM); used by a test to keep the UI text-only. */
export const EMOJI_RE = /(?![©®™])[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}☀-➿]/u;
