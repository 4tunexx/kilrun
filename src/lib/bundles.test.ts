import { describe, expect, it } from 'vitest';
import { bundleListed, bundleSavings, bundleValue, checkBundleInput, suggestBundlePrice } from './bundles';

const base = { name: 'Xmas', vpPrice: 400, itemIds: ['a', 'b'], powerupSlugs: [], isAvailable: true };

describe('bundle pricing', () => {
  it('sums and suggests a discounted tidy price', () => {
    expect(bundleValue([100, 250, 150.4])).toBe(500);
    expect(suggestBundlePrice(500)).toBe(400);
    expect(suggestBundlePrice(0)).toBe(0);
    expect(suggestBundlePrice(7, 90)).toBe(1);
  });
  it('reports savings', () => {
    expect(bundleSavings(500, 400)).toEqual({ vp: 100, pct: 20 });
    expect(bundleSavings(500, 600)).toEqual({ vp: 0, pct: 0 });
  });
});

describe('bundle input', () => {
  it('needs a name, two parts and a price', () => {
    expect(checkBundleInput({ ...base, name: ' ' }).ok).toBe(false);
    expect(checkBundleInput({ ...base, itemIds: ['a'] }).ok).toBe(false);
    expect(checkBundleInput({ ...base, vpPrice: 0 }).ok).toBe(false);
    const ok = checkBundleInput({ ...base, itemIds: ['a', 'a'], powerupSlugs: ['trail_frost'] });
    expect(ok.ok && ok.value.itemIds).toEqual(['a']);
  });
  it('rejects a backwards date window', () => {
    expect(checkBundleInput({ ...base, listFrom: '2026-12-10', listUntil: '2026-12-01' }).ok).toBe(false);
  });
  it('lists only inside the window', () => {
    const now = Date.parse('2026-12-11');
    expect(bundleListed({ isAvailable: true, listUntil: new Date('2026-12-25') }, now)).toBe(true);
    expect(bundleListed({ isAvailable: true, listUntil: new Date('2026-12-01') }, now)).toBe(false);
    expect(bundleListed({ isAvailable: true, listFrom: new Date('2027-01-01') }, now)).toBe(false);
    expect(bundleListed({ isAvailable: false }, now)).toBe(false);
  });
});
