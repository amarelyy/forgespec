import { describe, expect, it } from 'vitest';
import type { BomItem } from '../index';
import { layoutBoard } from './layout';
import { boardBottom, captureLayout, placeImport } from './subAssembly';

const item = (id: string, rail = '') => ({ id, rail, extra_rails: [] }) as unknown as BomItem;

describe('sub-assembly layout', () => {
  it('keeps only the chosen parts, their rails and the wires between them', () => {
    const items = [item('a', '3V3'), item('b', '3V3'), item('c', '5V')];
    const lanes = layoutBoard(items);
    const out = captureLayout(lanes, new Set(['a', 'b']), [['a', 'b'], ['b', 'c']]);
    expect(Object.keys(out.positions).sort()).toEqual(['a', 'b']);
    expect(Object.keys(out.rails)).toEqual(['3V3']);
    expect(out.links).toEqual([['a', 'b']]);
  });

  it('puts the imported group under what is there, with wires on the new ids', () => {
    const layout = { positions: { '0': { x: 300, y: 100 }, '1': { x: 540, y: 100 } }, links: [[0, 1]] as [number, number][], rails: { '3V3': { x: 300, y: 20, width: 500 } } };
    const bottom = boardBottom(layoutBoard([item('x', 'old')]));
    const placed = placeImport(layout, ['n0', 'n1'], bottom, new Set(['old']));
    expect(placed.links).toEqual([['n0', 'n1']]);
    expect(placed.positions.n0!.x).toBe(0);
    expect(placed.positions.n1!.x).toBe(240);
    expect(placed.positions.n0!.y).toBeGreaterThan(bottom);
    expect(placed.rails['3V3']!.width).toBe(500);
    expect(placed.rails['3V3']!.y).toBeLessThan(placed.positions.n0!.y);
  });

  it('leaves a rail the project already has where it is', () => {
    const layout = { positions: { '0': { x: 0, y: 0 } }, rails: { '3V3': { x: 0, y: 0, width: 400 } } };
    expect(placeImport(layout, ['n0'], 0, new Set(['3V3'])).rails).toEqual({});
  });
});
