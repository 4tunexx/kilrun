import { describe, expect, it } from 'vitest';
import { scopeLevels } from './scope';

describe('sniper scope levels', () => {
  it('gives bolt snipers one or two zooms and nothing else a scope', () => {
    expect(scopeLevels('bolt', 32)).toEqual([32]);
    expect(scopeLevels('bolt', 26)).toEqual([34, 13]);
    expect(scopeLevels('auto', 64)).toEqual([]);
    expect(scopeLevels('semi', 26)).toEqual([]);
    expect(scopeLevels(undefined, 0)).toEqual([]);
  });
});
