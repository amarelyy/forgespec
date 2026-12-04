import type { Point } from './layout';

/** A wire drawn on the board: two ends, each a part id or a joint id. */
export type LinkPair = [string, string];

/** Size of a joint dot on the canvas, in canvas units. */
export const JOINT = 18;

/** A joint is a dot where wires meet: the end of a wire dropped on another wire or on empty board. */
export const isJoint = (id: string) => id.startsWith('j-');
export const newJointId = () => `j-${Math.random().toString(36).slice(2, 10)}`;

/** Top-left corner for a joint whose middle is at `p`, on the 10-unit grid. */
export const jointAt = (p: Point): Point => ({ x: Math.round(p.x / 10) * 10 - JOINT / 2, y: Math.round(p.y / 10) * 10 - JOINT / 2 });

const same = ([x, y]: LinkPair, a: string, b: string) => (x === a && y === b) || (x === b && y === a);

/** Add a wire between a and b, unless it is there already or would join a thing to itself. */
export const addLink = (links: LinkPair[], a: string, b: string): LinkPair[] => (a === b || links.some((l) => same(l, a, b)) ? links : [...links, [a, b]]);

/** Join `from` onto the middle of the wire a-b: the wire is cut at a new joint, and `from` is wired to that joint. */
export function tapLink(links: LinkPair[], a: string, b: string, from: string, joint: string): LinkPair[] {
  if (from === a || from === b) return links;
  return addLink(addLink(addLink(links.filter((l) => !same(l, a, b)), a, joint), joint, b), from, joint);
}

/** Take a joint away. A joint in the middle of one wire gives the wire back whole; otherwise its wires go with it. */
export function removeJoint(links: LinkPair[], joint: string): LinkPair[] {
  const mine = links.filter((l) => l.includes(joint));
  const rest = links.filter((l) => !l.includes(joint));
  if (mine.length !== 2) return rest;
  const [p, q] = mine.map(([x, y]) => (x === joint ? y : x));
  return addLink(rest, p!, q!);
}
