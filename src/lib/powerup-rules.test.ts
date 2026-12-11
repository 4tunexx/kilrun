import { describe, expect, it } from 'vitest';
import { DEFAULT_POWERUPS, type PowerupDef } from '@shared/powerups';
import { afterUse, checkPurchase, planEquip, type OwnedEntry } from './powerup-rules';

const speed = DEFAULT_POWERUPS.find((d) => d.slug === 'speed_boost')!;
const trail = DEFAULT_POWERUPS.find((d) => d.slug === 'trail_ember')!;

describe('checkPurchase', () => {
  it('buys within the stack cap', () => {
    const r = checkPurchase({ def: speed, owned: 3, qty: 2, vp: 10_000 });
    expect(r).toEqual({ ok: true, qty: 2, total: speed.vpPrice * 2 });
  });
  it('refuses a sixth copy', () => {
    expect(checkPurchase({ def: speed, owned: 5, qty: 1, vp: 10_000 }).ok).toBe(false);
    expect(checkPurchase({ def: speed, owned: 4, qty: 2, vp: 10_000 }).ok).toBe(false);
  });
  it('needs enough VP and a listed power', () => {
    expect(checkPurchase({ def: speed, owned: 0, qty: 1, vp: 1 })).toMatchObject({ ok: false, error: 'Not enough VP' });
    const hidden: PowerupDef = { ...speed, listedInShop: false };
    expect(checkPurchase({ def: hidden, owned: 0, qty: 1, vp: 9999 }).ok).toBe(false);
  });
  it('honours a listing window', () => {
    const future: PowerupDef = { ...speed, listFrom: new Date(Date.now() + 86_400_000).toISOString() };
    expect(checkPurchase({ def: future, owned: 0, qty: 1, vp: 9999 }).ok).toBe(false);
    const ended: PowerupDef = { ...speed, listUntil: new Date(Date.now() - 1000).toISOString() };
    expect(checkPurchase({ def: ended, owned: 0, qty: 1, vp: 9999 }).ok).toBe(false);
  });
  it('trails are single-copy', () => {
    expect(checkPurchase({ def: trail, owned: 1, qty: 1, vp: 9999 }).ok).toBe(false);
  });
});

describe('planEquip', () => {
  const own = (slug: string, slot: number | null, quantity = 1): OwnedEntry => ({ slug, slot, quantity });
  it('uses the first free slot', () => {
    const owned = [own('speed_boost', null), own('teleport', 0), own('regen', 1)];
    expect(planEquip(owned, speed, null)).toEqual({ ok: true, slot: 2, displaced: null });
  });
  it('errors when all 5 slots are full and none is chosen', () => {
    const owned = [own('speed_boost', null), ...['a', 'b', 'c', 'd', 'e'].map((s, i) => own(s, i))];
    expect(planEquip(owned, speed, null).ok).toBe(false);
    expect(planEquip(owned, speed, 3)).toEqual({ ok: true, slot: 3, displaced: 'd' });
  });
  it('rejects slots outside 0-4 and unowned powers', () => {
    expect(planEquip([own('speed_boost', null)], speed, 5).ok).toBe(false);
    expect(planEquip([], speed, 0).ok).toBe(false);
  });
  it('puts trails in their own slot', () => {
    const owned = [own('trail_ember', null), own('trail_frost', 5)];
    expect(planEquip(owned, trail, null)).toEqual({ ok: true, slot: 5, displaced: 'trail_frost' });
    expect(planEquip(owned, trail, 2).ok).toBe(false);
  });
});

describe('afterUse', () => {
  it('spends one copy', () => {
    expect(afterUse(3)).toBe(2);
    expect(afterUse(1)).toBe(0);
    expect(afterUse(0)).toBe(0);
  });
});
