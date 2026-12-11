import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POWERUPS,
  applyInstantPowerup,
  applyPowerupPhys,
  clampPowerupDef,
  computeMods,
  decodeLoadout,
  emptyMods,
  encodeLoadout,
  getPowerupDef,
  isListedInShop,
  powerupKind,
  sanitizePowerupParams,
  type PowerupHost,
} from './powerups';
import { GRAVITY, JUMP_VELOCITY, MAX_GROUND_SPEED } from './sim-constants';

const by = (slug: string) => getPowerupDef(slug)!;

describe('seeded powers', () => {
  it('ships at least 20 gameplay powers plus trails, with unique slugs', () => {
    const slugs = DEFAULT_POWERUPS.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(DEFAULT_POWERUPS.filter((d) => d.effect !== 'trail').length).toBeGreaterThanOrEqual(20);
    expect(DEFAULT_POWERUPS.filter((d) => d.effect === 'trail').length).toBeGreaterThanOrEqual(6);
  });
  it('every seed survives clamping unchanged and caps stacks at 5', () => {
    for (const d of DEFAULT_POWERUPS) {
      expect(clampPowerupDef(d)).toEqual(d);
      expect(d.stackLimit).toBeLessThanOrEqual(5);
    }
  });
  it('classifies instants, timed buffs and trails', () => {
    expect(powerupKind(by('teleport'))).toBe('instant');
    expect(powerupKind(by('speed_boost'))).toBe('timed');
    expect(powerupKind(by('trail_gold'))).toBe('cosmetic');
  });
});

describe('computeMods', () => {
  const now = 1_000_000;
  it('applies running buffs and ignores expired ones', () => {
    const m = computeMods(
      [
        { slug: 'speed_boost', expiresAt: now + 5000 },
        { slug: 'jump_boost', expiresAt: now - 1 },
      ],
      now
    );
    expect(m.speedMult).toBeCloseTo(1.3);
    expect(m.jumpMult).toBe(1);
  });
  it('stacks multiplicatively but within the global caps', () => {
    const m = computeMods(
      [
        { slug: 'speed_boost', expiresAt: now + 1 },
        { slug: 'adrenaline', expiresAt: now + 1 },
      ],
      now
    );
    expect(m.speedMult).toBeCloseTo(1.3 * 1.45);
    const huge = { ...by('speed_boost'), params: { speedMult: 2 } };
    const capped = computeMods([{ slug: 'x', expiresAt: now + 1 }, { slug: 'x', expiresAt: now + 1 }], now, () => huge);
    expect(capped.speedMult).toBe(2);
  });
  it('is neutral with nothing active', () => {
    expect(computeMods([], now)).toEqual(emptyMods());
  });
});

describe('applyPowerupPhys', () => {
  it('leaves options untouched when nothing is active', () => {
    const opts = { walkSpeed: 7 };
    expect(applyPowerupPhys(opts, emptyMods())).toBe(opts);
  });
  it('scales speed, jump and gravity from the sim defaults', () => {
    const mods = computeMods(
      [
        { slug: 'speed_boost', expiresAt: 10 },
        { slug: 'low_gravity', expiresAt: 10 },
        { slug: 'air_hop', expiresAt: 10 },
        { slug: 'endurance', expiresAt: 10 },
        { slug: 'feather_fall', expiresAt: 10 },
      ],
      0
    );
    const out = applyPowerupPhys(undefined, mods)!;
    expect(out.walkSpeed).toBeCloseTo(MAX_GROUND_SPEED * 1.3);
    expect(out.gravity).toBeCloseTo(GRAVITY * 0.5 * 0.85);
    expect(out.jumpVelocity).toBeCloseTo(JUMP_VELOCITY);
    expect(out.bonusAirJumps).toBe(1);
    expect(out.freeEnergy).toBe(true);
    expect(out.fallDamageReduction).toBe(1);
  });
  it('builds on map overrides and weapon weight already in the options', () => {
    const mods = computeMods([{ slug: 'jump_boost', expiresAt: 10 }], 0);
    const out = applyPowerupPhys({ jumpVelocity: 8, gravity: 30 }, mods)!;
    expect(out.jumpVelocity).toBeCloseTo(10);
    expect(out.gravity).toBe(30);
  });
});

describe('instant powers', () => {
  const host = (): PowerupHost => ({ x: 0, y: 0, z: 0, vz: 0, health: 40, maxHealth: 100, shieldHp: 0, energy: 10, maxEnergy: 100 });
  it('heals up to max and refuses when full', () => {
    const h = host();
    expect(applyInstantPowerup(by('heal_pack'), h, { aimYaw: 0 }).ok).toBe(true);
    expect(h.health).toBe(100);
    expect(applyInstantPowerup(by('heal_pack'), h, { aimYaw: 0 }).ok).toBe(false);
  });
  it('shield stops at the cap', () => {
    const h = host();
    h.shieldHp = 80;
    applyInstantPowerup(by('shield_pack'), h, { aimYaw: 0 });
    expect(h.shieldHp).toBe(100);
  });
  it('teleports along the aim direction through the resolver', () => {
    const h = host();
    const r = applyInstantPowerup(by('teleport'), h, { aimYaw: Math.PI / 2 });
    expect(r.teleported).toBe(true);
    expect(h.x).toBeCloseTo(0);
    expect(h.y).toBeCloseTo(9);
    const h2 = host();
    applyInstantPowerup(by('teleport'), h2, { aimYaw: 0, resolveTeleport: (from) => from });
    expect(h2.x).toBe(0);
  });
  it('launch and nova report their effect', () => {
    const h = host();
    applyInstantPowerup(by('rocket_jump'), h, { aimYaw: 0 });
    expect(h.vz).toBe(17);
    expect(applyInstantPowerup(by('frost_nova'), h, { aimYaw: 0 }).nova).toEqual({ radius: 8, slowMs: 4000 });
  });
});

describe('sanitising', () => {
  it('clamps out-of-range numbers and bad colours', () => {
    const p = sanitizePowerupParams('buff', { speedMult: 99, jumpMult: -3, bogus: 1 });
    expect(p.speedMult).toBe(2);
    expect(p.jumpMult).toBe(0.5);
    expect('bogus' in p).toBe(false);
    const t = sanitizePowerupParams('trail', { color: 'red', shape: 'zigzag' });
    expect(t.color).toBe('#ffffff');
    expect(t.shape).toBe('ribbon');
  });
  it('forces trails to one copy and instants to no duration', () => {
    const trail = clampPowerupDef({ ...by('trail_gold'), stackLimit: 5, durationMs: 9000 });
    expect(trail.stackLimit).toBe(1);
    expect(trail.durationMs).toBe(0);
    expect(clampPowerupDef({ ...by('teleport'), durationMs: 5000 }).durationMs).toBe(0);
    expect(clampPowerupDef({ ...by('speed_boost'), stackLimit: 99 }).stackLimit).toBe(5);
  });
});

describe('listing window and loadout codec', () => {
  it('lists only inside the window', () => {
    const d = { ...by('speed_boost'), listFrom: '2030-01-01T00:00:00Z' };
    expect(isListedInShop(d, Date.parse('2029-01-01'))).toBe(false);
    expect(isListedInShop(d, Date.parse('2031-01-01'))).toBe(true);
    expect(isListedInShop({ ...d, listedInShop: false }, Date.parse('2031-01-01'))).toBe(false);
  });
  it('round-trips and rejects junk', () => {
    const s = encodeLoadout([
      { slot: 2, slug: 'regen', qty: 2 },
      { slot: 0, slug: 'teleport', qty: 1 },
      { slot: 1, slug: 'gone', qty: 0 },
    ]);
    expect(s).toBe('0:teleport:1,2:regen:2');
    expect(decodeLoadout(s)).toHaveLength(2);
    expect(decodeLoadout('9:x:1,a:b:c,,')).toEqual([]);
  });
});
