import type { ShopKit as Kit, ShopPart } from '../index';
import type { Cart } from './checks';

/** What is picked for one slot of a kit. */
export interface Pick {
  part: string;
  qty: number;
  /** Left out of the order; the part is kept so it can be added back. */
  off: boolean;
}
export type Picks = Record<string, Pick>;

export const fromPackage = (kit: Kit, pkgId: string): Picks => {
  const pkg = kit.packages.find((p) => p.id === pkgId) ?? kit.packages[0]!;
  return Object.fromEntries(kit.slots.map((s) => [s.id, { part: pkg.picks[s.id] ?? s.options[0]!, qty: s.qty, off: !pkg.picks[s.id] }]));
};

export const toCart = (kit: Kit, parts: Map<string, ShopPart>, picks: Picks): Cart =>
  Object.fromEntries(kit.slots.map((s) => [s.id, picks[s.id]!.off ? undefined : { part: parts.get(picks[s.id]!.part)!, qty: picks[s.id]!.qty }]));

export const priceOf = (parts: Map<string, ShopPart>, picks: Picks) =>
  Object.values(picks).reduce((sum, p) => sum + (p.off ? 0 : parts.get(p.part)!.price * p.qty), 0);

/** Same parts, same counts, same slots left out. */
export const samePicks = (a: Picks, b: Picks) =>
  Object.keys(a).every((k) => a[k]!.off === b[k]!.off && (a[k]!.off || (a[k]!.part === b[k]!.part && a[k]!.qty === b[k]!.qty)));
