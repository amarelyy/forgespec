import { CARD_W, Lane, Point, RAIL_H } from './layout';

/** A circuit board drawn under the parts, like a PCB: the parts and rails on it move with it. */
export interface Pcb {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  color: PcbColor;
}

/** Text printed on the board, like silkscreen, or a plain note beside it. */
export interface Silk {
  id: string;
  x: number;
  y: number;
  text: string;
  size: number;
  tone: 'silk' | 'ink';
}

export const PCB_COLORS = {
  green: '#1e6b45',
  blue: '#1c4f8a',
  black: '#1d2127',
  red: '#8e2b2b',
  purple: '#5a3b8c',
  white: '#e9e6dc',
} as const;
export type PcbColor = keyof typeof PCB_COLORS;

/** Rail colours to pick from; the first is the theme accent. */
export const RAIL_COLORS = ['', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#7c3aed', '#475569'] as const;

export const TEXT_SIZES = [
  [14, 'Small'],
  [20, 'Medium'],
  [28, 'Large'],
  [40, 'Title'],
] as const;

export const isPcb = (id: string) => id.startsWith('pcb-');
export const isSilk = (id: string) => id.startsWith('txt-');
const newId = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 10)}`;
export const newPcbId = () => newId('pcb-');
export const newSilkId = () => newId('txt-');

const PART_H = 96;
const MARGIN = 40;
const snap = (v: number) => Math.round(v / 10) * 10;

/** The smallest board, on the grid, that holds every rail and part with a margin round them. */
export function fitBoard(lanes: Lane[], extra: Point[] = []): { x: number; y: number; w: number; h: number } {
  const boxes = [
    ...lanes.map((l) => ({ x1: l.x, y1: l.y, x2: l.x + l.width, y2: l.y + RAIL_H })),
    ...lanes.flatMap((l) => l.parts.map(({ position: p }) => ({ x1: p.x, y1: p.y, x2: p.x + CARD_W, y2: p.y + PART_H }))),
    ...extra.map((p) => ({ x1: p.x, y1: p.y, x2: p.x + 20, y2: p.y + 20 })),
  ];
  if (!boxes.length) return { x: 0, y: 0, w: 480, h: 320 };
  const x1 = Math.min(...boxes.map((b) => b.x1)) - MARGIN;
  const y1 = Math.min(...boxes.map((b) => b.y1)) - MARGIN - 30; // room for the board's name
  const x2 = Math.max(...boxes.map((b) => b.x2)) + MARGIN;
  const y2 = Math.max(...boxes.map((b) => b.y2)) + MARGIN;
  return { x: snap(x1), y: snap(y1), w: snap(x2 - x1), h: snap(y2 - y1) };
}

/** Is the middle of a box inside the board? Such things ride along when the board is dragged. */
export const onBoard = (b: Pick<Pcb, 'x' | 'y' | 'w' | 'h'>, p: Point, size: { w: number; h: number }) => {
  const cx = p.x + size.w / 2;
  const cy = p.y + size.h / 2;
  return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
};
