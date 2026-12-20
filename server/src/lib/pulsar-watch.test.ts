import { describe, expect, it } from 'vitest';
import { MAX_MISSES, PulsarMissCounter } from './pulsar-watch.js';

describe('PulsarMissCounter', () => {
  it('removes a player only after enough misses in a row', () => {
    const c = new PulsarMissCounter();
    for (let i = 0; i < MAX_MISSES - 1; i++) expect(c.update({ a: false, b: true })).toEqual([]);
    expect(c.update({ a: false, b: true })).toEqual(['a']);
  });

  it('a clean check clears the count', () => {
    const c = new PulsarMissCounter();
    for (let i = 0; i < MAX_MISSES - 1; i++) c.update({ a: false });
    c.update({ a: true });
    for (let i = 0; i < MAX_MISSES - 1; i++) expect(c.update({ a: false })).toEqual([]);
  });
});
