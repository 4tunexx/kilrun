import { describe, expect, it } from 'vitest';
import { DEFAULT_POWERUPS, type PowerupDef } from '@shared/powerups';
import { validatePowerupDraft } from './powerup-validate';

const speed = DEFAULT_POWERUPS.find((d) => d.slug === 'speed_boost')!;
const ember = DEFAULT_POWERUPS.find((d) => d.slug === 'trail_ember')!;
const ok = (def: PowerupDef, isNew = false) => validatePowerupDraft(def, { isNew, existingSlugs: ['speed_boost'] });

describe('validatePowerupDraft', () => {
  it('accepts a seeded power', () => {
    expect(ok(speed).errors).toEqual([]);
    expect(ok(ember).errors).toEqual([]);
  });
  it('rejects a buff that changes nothing', () => {
    const dud: PowerupDef = { ...speed, params: { speedMult: 1 } };
    expect(ok(dud).errors.map((e) => e.field)).toContain('params');
  });
  it('needs a name, a clean slug and a unique slug when new', () => {
    expect(ok({ ...speed, name: ' ' }).errors.map((e) => e.field)).toContain('name');
    expect(ok({ ...speed, slug: 'Bad Slug!' }).errors.map((e) => e.field)).toContain('slug');
    expect(ok(speed, true).errors.map((e) => e.field)).toContain('slug');
  });
  it('checks the listing window and the expiry date', () => {
    const now = Date.UTC(2026, 0, 10);
    const run = (d: PowerupDef) => validatePowerupDraft(d, { isNew: false, existingSlugs: [], now });
    expect(
      run({ ...speed, listFrom: '2026-02-01T00:00:00Z', listUntil: '2026-01-15T00:00:00Z' }).errors.map((e) => e.field)
    ).toContain('listUntil');
    expect(run({ ...speed, fixedExpiry: '2026-01-01T00:00:00Z' }).errors.map((e) => e.field)).toContain('fixedExpiry');
    expect(run({ ...speed, fixedExpiry: '2026-03-01T00:00:00Z' }).errors).toEqual([]);
  });
  it('blocks icons that are not allowed', () => {
    expect(ok({ ...speed, icon: 'javascript:alert(1)' }).errors.map((e) => e.field)).toContain('icon');
  });
  it('warns about free VIP / award oddities without blocking', () => {
    const v = ok({ ...speed, availability: 'award', listedInShop: true, vpPrice: 0 });
    expect(v.errors).toEqual([]);
    expect(v.warnings.map((w) => w.field)).toContain('availability');
  });
});
