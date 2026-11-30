import { describe, expect, it } from 'vitest';
import { keepDue, soften } from './keep';

describe('keepDue', () => {
  it('first asks at the third session', () => {
    expect(keepDue(1)).toBe(false);
    expect(keepDue(2)).toBe(false);
    expect(keepDue(3)).toBe(true);
  });
  it('then every three sessions after the last time it asked', () => {
    expect(keepDue(4, 3)).toBe(false);
    expect(keepDue(5, 3)).toBe(false);
    expect(keepDue(6, 3)).toBe(true);
  });
  it('asks someone with a long road the next time, then waits again', () => {
    expect(keepDue(21)).toBe(true);
    expect(keepDue(22, 21)).toBe(false);
  });
  it('still asks when a count was skipped (a session saved early in between)', () => {
    expect(keepDue(7, 3)).toBe(true);
  });
});

describe('soften', () => {
  it('leaves greys grey', () => {
    const [r, g, b] = soften(128, 128, 128);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
  it('takes some colour out', () => {
    const [r, g, b] = soften(240, 60, 60);
    expect(r - g).toBeLessThan(180);
    expect(r).toBeGreaterThan(g);
    expect(g).toBe(b);
  });
  it('stays in range', () => {
    for (const v of [0, 255]) for (const x of soften(v, v, v)) expect(x).toBeGreaterThanOrEqual(0), expect(x).toBeLessThanOrEqual(255);
  });
});
