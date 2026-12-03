import type { SubAssemblyLayout, SubAssemblyLayoutInput } from '../index';
import type { Lane, Point, RailGeo } from './layout';

/**
 * What to save with a group of parts: where each one sits on the board, the wires drawn between them, and the rails they hang on.
 * `lanes` is the board as drawn now, so parts nobody dragged still keep their place.
 */
export function captureLayout(lanes: Lane[], chosen: Set<string>, links: [string, string][]): SubAssemblyLayoutInput {
  const positions: Record<string, Point> = {};
  const rails: Record<string, RailGeo> = {};
  for (const lane of lanes) {
    const mine = lane.parts.filter((p) => chosen.has(p.item.id));
    if (!mine.length) continue;
    rails[lane.rail] = { x: lane.x, y: lane.y, width: lane.width };
    for (const p of mine) positions[p.item.id] = p.position;
  }
  return { positions, rails, links: links.filter(([a, b]) => chosen.has(a) && chosen.has(b)) };
}

const PART_H = 150;
const BELOW = 80;

/** The lowest edge of what is already on a board, so imported parts go underneath instead of on top. */
export function boardBottom(lanes: Lane[]): number {
  return lanes.reduce((low, l) => Math.max(low, l.y + 40, ...l.parts.map((p) => p.position.y + PART_H)), 0);
}

/**
 * Turn a saved layout (parts counted 0, 1, 2 ...) into positions for the new part ids, shifted so the group lands below
 * `bottom`. Rails the project already has keep their own place; only new rails get the saved one.
 */
export function placeImport(layout: SubAssemblyLayout, createdIds: string[], bottom: number, haveRails: Set<string>) {
  const saved = Object.entries(layout.positions ?? {}).filter(([i]) => createdIds[Number(i)]);
  const railTop = Object.values(layout.rails ?? {}).map((r) => r.y);
  const top = Math.min(...saved.map(([, p]) => p.y), ...railTop, Infinity);
  const left = Math.min(...saved.map(([, p]) => p.x), ...Object.values(layout.rails ?? {}).map((r) => r.x), Infinity);
  const dx = Number.isFinite(left) ? -left : 0;
  const dy = (bottom ? bottom + BELOW : 0) - (Number.isFinite(top) ? top : 0);

  const positions: Record<string, Point> = {};
  for (const [i, p] of saved) positions[createdIds[Number(i)]!] = { x: p.x + dx, y: p.y + dy };
  const rails: Record<string, RailGeo> = {};
  for (const [name, r] of Object.entries(layout.rails ?? {})) if (!haveRails.has(name)) rails[name] = { x: r.x + dx, y: r.y + dy, width: r.width };
  const links = (layout.links ?? []).flatMap(([a, b]) => (createdIds[a] && createdIds[b] ? [[createdIds[a]!, createdIds[b]!] as [string, string]] : []));
  return { positions, rails, links };
}
