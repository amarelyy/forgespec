import { describe, expect, it } from 'vitest';
import type { Project } from '../index';
import { projectSlugs, slugify } from './projects';

const p = (id: string, name: string, created_at: string) => ({ id, name, created_at }) as Project;

describe('project addresses', () => {
  it('turns a name into a readable address', () => {
    expect(slugify('My Robot v2!')).toBe('my-robot-v2');
    expect(slugify('  Café   Sensor  ')).toBe('cafe-sensor');
    expect(slugify('!!!')).toBe('project');
  });

  it('keeps two projects with the same name apart, oldest first', () => {
    const slugs = projectSlugs([p('b', 'Robot', '2026-02-01'), p('a', 'Robot', '2026-01-01'), p('c', 'Other', '2026-03-01')]);
    expect(slugs.get('a')).toBe('robot');
    expect(slugs.get('b')).toBe('robot-2');
    expect(slugs.get('c')).toBe('other');
  });
});
