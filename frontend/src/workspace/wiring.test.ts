import { describe, expect, it } from 'vitest';
import { addLink, isJoint, jointAt, removeJoint, tapLink } from './wiring';

describe('wiring', () => {
  it('cuts a wire at a joint when another wire is dropped on it', () => {
    expect(tapLink([['a', 'b']], 'a', 'b', 'c', 'j-1')).toEqual([
      ['a', 'j-1'],
      ['j-1', 'b'],
      ['c', 'j-1'],
    ]);
  });

  it('does not tap a wire onto one of its own ends', () => {
    expect(tapLink([['a', 'b']], 'a', 'b', 'a', 'j-1')).toEqual([['a', 'b']]);
  });

  it('gives the wire back whole when its joint is removed', () => {
    expect(removeJoint([['a', 'j-1'], ['j-1', 'b']], 'j-1')).toEqual([['a', 'b']]);
    expect(removeJoint([['a', 'j-1'], ['j-1', 'b'], ['c', 'j-1']], 'j-1')).toEqual([]);
  });

  it('never doubles a wire', () => {
    expect(addLink([['a', 'b']], 'b', 'a')).toEqual([['a', 'b']]);
    expect(addLink([], 'a', 'a')).toEqual([]);
  });

  it('puts a joint on the grid, centred on the drop point', () => {
    expect(jointAt({ x: 103, y: 47 })).toEqual({ x: 91, y: 41 });
    expect(isJoint('j-x')).toBe(true);
    expect(isJoint('item-1')).toBe(false);
  });
});
