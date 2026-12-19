import { describe, expect, it } from 'vitest';
import { sanitizePowerFx } from '@shared/power-definitions';
import { sanitizePowerupParams, EFFECT_PARAM_SPECS, getPowerupDef } from '@shared/powerups';
import { buffStyles, lookOf } from '@/components/game/effects/powerup-fx';
import { selectPlayerAnim, type AnimSelectInput } from '@/components/game/entities/player-anim-select';

describe('power FX styles', () => {
  it('clamps skill-power looks and drops bad colours', () => {
    expect(sanitizePowerFx({ color: 'red', intensity: 9, size: 0 })).toEqual({ intensity: 2.5, size: 0.4 });
    expect(sanitizePowerFx({ color: '#12ab34', intensity: 0 }).color).toBe('#12ab34');
    expect(sanitizePowerFx(null)).toEqual({});
  });

  it('every non-trail shop power exposes colour / intensity / size', () => {
    for (const [effect, specs] of Object.entries(EFFECT_PARAM_SPECS)) {
      const keys = specs.map((s) => s.key);
      if (effect === 'trail') expect(keys).not.toContain('fxColor');
      else expect(keys).toEqual(expect.arrayContaining(['fxColor', 'fxIntensity', 'fxSize']));
    }
    const p = sanitizePowerupParams('heal', { amount: 50, fxColor: '#ff00ff', fxIntensity: 99 });
    expect(p.fxColor).toBe('#ff00ff');
    expect(p.fxIntensity).toBe(2.5);
    expect(sanitizePowerupParams('heal', {}).fxColor).toBe('');
  });

  it('timed buffs get a look from their numbers, the authored colour wins, intensity 0 hides it', () => {
    const rage = getPowerupDef('damage_boost')!;
    const stock = buffStyles(rage);
    expect(stock.length).toBeGreaterThan(0);
    const tinted = buffStyles({ ...rage, params: { ...rage.params, fxColor: '#00ff00', fxSize: 2 } });
    expect(tinted[0].color).toBe(0x00ff00);
    expect(tinted[0].scale).toBe(2);
    expect(buffStyles({ ...rage, params: { ...rage.params, fxIntensity: 0 } })).toEqual([]);
    expect(lookOf({ params: {} }).intensity).toBe(1);
  });
});

describe('weapon inspect animation', () => {
  const base: AnimSelectInput = {
    alive: true,
    moving: false,
    speed: 0,
    fwd: 0,
    right: 0,
    sprint: false,
    grounded: true,
    crouch: false,
    sliding: false,
    flipping: false,
    aiming: false,
    stance: 'rifle',
    airMs: 0,
    inspecting: true,
  } as unknown as AnimSelectInput;
  const has = () => true;

  it('plays the inspect take standing still, but not while moving or airborne', () => {
    expect(selectPlayerAnim(base, has).base.slot).toBe('inspect');
    expect(selectPlayerAnim({ ...base, moving: true }, has).base.slot).not.toBe('inspect');
    expect(selectPlayerAnim({ ...base, grounded: false }, has).base.slot).not.toBe('inspect');
    expect(selectPlayerAnim(base, (s) => s !== 'inspect').base.slot).not.toBe('inspect');
  });
});
