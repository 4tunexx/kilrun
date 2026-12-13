import { describe, expect, it } from 'vitest';
import { createEmptyMap, inheritDeathrunDefaults } from './map-document';

describe('inheritDeathrunDefaults', () => {
  const base = createEmptyMap('ref', 'deathrun');
  base.tpsView = { camera: { fov: 77, boomDistance: 5.5 } } as never;
  base.combatSettings = { jumpHeight: 3 } as never;
  base.environment = { ...base.environment!, sky: 'dusk', fogDensity: 0.05 };

  it('fills only what the target lacks', () => {
    const t = createEmptyMap('t', 'competitive');
    delete (t as { environment?: unknown }).environment;
    const own = { camera: { fov: 90 } } as never;
    t.tpsView = own;
    const out = inheritDeathrunDefaults(t, base);
    expect(out.tpsView).toBe(own);
    expect(out.combatSettings).toEqual(base.combatSettings);
    expect(out.environment?.sky).toBe('dusk');
  });
  it('force overwrites (new maps) but never mutates or aliases the reference', () => {
    const t = createEmptyMap('t', 'horde');
    const out = inheritDeathrunDefaults(t, base, { force: true });
    expect(out.tpsView).toEqual(base.tpsView);
    expect(out.tpsView).not.toBe(base.tpsView);
    expect(t.tpsView).toBeUndefined();
  });
  it('can keep a template environment and is a no-op without a reference', () => {
    const t = createEmptyMap('t', 'competitive');
    const env = t.environment;
    expect(inheritDeathrunDefaults(t, base, { force: true, skipEnvironment: true }).environment).toBe(env);
    expect(inheritDeathrunDefaults(t, null)).toBe(t);
  });
});
