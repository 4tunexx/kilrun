import { describe, expect, it } from 'vitest';
import { mergeModeRules, sanitizeModeRules } from './mode-rules';

describe('mode rule presets', () => {
  it('keeps known keys and clamps numbers', () => {
    const r = sanitizeModeRules({ competitive: { killLimit: 9999, roundCount: 0, friendlyFire: true, nope: 1, respawnInRound: 'yes' } });
    expect(r).toEqual({ competitive: { killLimit: 500, roundCount: 1, friendlyFire: true } });
  });
  it('drops junk and empty groups', () => {
    expect(sanitizeModeRules(null)).toBeUndefined();
    expect(sanitizeModeRules({ horde: { bogus: 5 } })).toBeUndefined();
    expect(sanitizeModeRules({ competitive: { killLimit: NaN } })).toBeUndefined();
  });
  it('lets a map override the preset', () => {
    const rules = sanitizeModeRules({ competitive: { killLimit: 25, respawnInRound: true } });
    expect(mergeModeRules(rules, 'competitive', { killLimit: 10 })).toEqual({ killLimit: 10, respawnInRound: true });
    expect(mergeModeRules(rules, 'competitive', undefined)).toEqual({ killLimit: 25, respawnInRound: true });
    expect(mergeModeRules(undefined, 'horde', { a: 1 })).toEqual({ a: 1 });
  });
});
