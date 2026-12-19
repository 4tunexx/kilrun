import { describe, expect, it } from 'vitest';
import {
  REACTIVE_KIND_ORDER,
  blastFalloff,
  createReactiveState,
  ensureReactive,
  reactiveHit,
  reactiveIsDown,
  reactiveKindDefaults,
  reactiveStep,
  type ReactiveHit,
} from './reactive-material';

const shot = (damage: number, nowMs = 0, source: ReactiveHit['source'] = 'bullet'): ReactiveHit => ({
  damage,
  source,
  dirX: 1,
  dirY: 0,
  nowMs,
});
const types = (ev: Array<{ type: string }>) => ev.map((e) => e.type);

describe('reactive materials', () => {
  it('has ten kinds with sane defaults', () => {
    expect(REACTIVE_KIND_ORDER).toHaveLength(10);
    for (const k of REACTIVE_KIND_ORDER) expect(ensureReactive(reactiveKindDefaults(k)).kind).toBe(k);
  });

  it('clamps bad numbers and colours', () => {
    const c = ensureReactive({ kind: 'explosive', blastRadius: 999, blastDamage: -5, color: 'red', intensity: Number.NaN });
    expect(c.blastRadius).toBe(20);
    expect(c.blastDamage).toBe(0);
    expect(c.color).toBe('');
    expect(c.intensity).toBe(1);
    expect(ensureReactive({ kind: 'nope' as never }).kind).toBe('breakable');
  });

  it('breakable props break once health runs out, then stop colliding', () => {
    const cfg = ensureReactive({ kind: 'breakable', health: 50 });
    const st = createReactiveState(cfg);
    expect(types(reactiveHit(cfg, st, shot(20)))).not.toContain('break');
    expect(reactiveIsDown(st)).toBe(false);
    expect(types(reactiveHit(cfg, st, shot(40)))).toContain('break');
    expect(reactiveIsDown(st)).toBe(true);
    expect(reactiveHit(cfg, st, shot(40))).toEqual([]);
  });

  it('explosive props blow up with the configured blast, and can come back', () => {
    const cfg = ensureReactive({ kind: 'explosive', health: 10, blastRadius: 6, respawnMs: 2000 });
    const st = createReactiveState(cfg);
    const ev = reactiveHit(cfg, st, shot(30));
    const boom = ev.find((e) => e.type === 'explode');
    expect(boom).toMatchObject({ radius: 6, chain: true });
    expect(reactiveStep(cfg, st, 0.1, 1000, { standingOn: false })).toEqual([]);
    expect(types(reactiveStep(cfg, st, 0.1, 2100, { standingOn: false }))).toContain('respawn');
    expect(st.phase).toBe('intact');
    expect(st.hp).toBe(10);
  });

  it('flammable props catch fire, hurt around them, then burn out', () => {
    const cfg = ensureReactive({ kind: 'flammable', burnMs: 1000, burnDamage: 20 });
    const st = createReactiveState(cfg);
    expect(types(reactiveHit(cfg, st, shot(5, 0)))).toContain('ignite');
    expect(st.phase).toBe('burning');
    const tick = reactiveStep(cfg, st, 0.3, 300, { standingOn: false });
    expect(tick.find((e) => e.type === 'burn_tick')).toMatchObject({ damage: 5 });
    expect(types(reactiveStep(cfg, st, 0.3, 1200, { standingOn: false }))).toContain('break');
    expect(reactiveIsDown(st)).toBe(true);
  });

  it('a bullet only lights it when allowed, but a blast always does', () => {
    const cfg = ensureReactive({ kind: 'flammable', igniteOnHit: false });
    const st = createReactiveState(cfg);
    expect(types(reactiveHit(cfg, st, shot(5)))).not.toContain('ignite');
    expect(types(reactiveHit(cfg, st, shot(5, 0, 'explosion')))).toContain('ignite');
  });

  it('pushable props slide away from the hit and slow down', () => {
    const cfg = ensureReactive({ kind: 'pushable', pushForce: 6, friction: 2 });
    const st = createReactiveState(cfg);
    reactiveHit(cfg, st, shot(10));
    expect(st.velX).toBeGreaterThan(0);
    let moved = 0;
    for (let t = 0; t < 40; t++) {
      for (const e of reactiveStep(cfg, st, 0.1, t * 100, { standingOn: false })) {
        if (e.type === 'push') moved += e.dx;
      }
    }
    expect(moved).toBeGreaterThan(1);
    expect(st.velX).toBe(0);
  });

  it('crumbling props fall after the warning and return later', () => {
    const cfg = ensureReactive({ kind: 'crumbling', crumbleDelayMs: 500, respawnMs: 3000 });
    const st = createReactiveState(cfg);
    expect(types(reactiveStep(cfg, st, 0.016, 0, { standingOn: false }))).toEqual([]);
    expect(types(reactiveStep(cfg, st, 0.016, 100, { standingOn: true }))).toContain('crumble_start');
    expect(types(reactiveStep(cfg, st, 0.016, 700, { standingOn: true }))).toContain('break');
    expect(types(reactiveStep(cfg, st, 0.016, 3800, { standingOn: false }))).toContain('respawn');
  });

  it('electric props zap on a hit but respect the pause', () => {
    const cfg = ensureReactive({ kind: 'electric', shockIntervalMs: 1000 });
    const st = createReactiveState(cfg);
    expect(types(reactiveHit(cfg, st, shot(5, 0)))).toContain('shock');
    expect(types(reactiveHit(cfg, st, shot(5, 400)))).not.toContain('shock');
    expect(types(reactiveHit(cfg, st, shot(5, 1500)))).toContain('shock');
  });

  it('toxic props burst into a cloud that keeps hurting', () => {
    const cfg = ensureReactive({ kind: 'toxic', health: 5, cloudMs: 2000, cloudDamage: 8 });
    const st = createReactiveState(cfg);
    expect(types(reactiveHit(cfg, st, shot(20, 0)))).toContain('toxic_burst');
    expect(types(reactiveStep(cfg, st, 0.3, 400, { standingOn: false }))).toContain('toxic_tick');
    expect(types(reactiveStep(cfg, st, 0.3, 2600, { standingOn: false }))).not.toContain('toxic_tick');
  });

  it('metal never breaks and jelly only wobbles', () => {
    for (const kind of ['metal', 'jelly'] as const) {
      const cfg = ensureReactive({ kind });
      const st = createReactiveState(cfg);
      for (let i = 0; i < 50; i++) reactiveHit(cfg, st, shot(500));
      expect(reactiveIsDown(st)).toBe(false);
      expect(st.hitAmp).toBeGreaterThan(0);
    }
  });

  it('blast damage fades with distance', () => {
    expect(blastFalloff(100, 5, 0)).toBe(100);
    expect(blastFalloff(100, 5, 2.5)).toBeLessThan(100);
    expect(blastFalloff(100, 5, 2.5)).toBeGreaterThan(0);
    expect(blastFalloff(100, 5, 5)).toBe(0);
  });
});

import { pushBlocked as pushBlockedTest } from './reactive-material';

describe('pushBlocked', () => {
  const crate = { x: 0, y: 0, z: 1, width: 1, depth: 1, height: 1, entityId: 'c' };
  it('blocks into a wall', () => {
    const wall = { x: 1.2, y: 0, z: 3, width: 1, depth: 4, height: 3, entityId: 'w' };
    expect(pushBlockedTest([crate], 0.4, 0, [wall], 'c')).toBe(true);
  });
  it('lets it slide along open floor and over a floor slab beneath', () => {
    const floor = { x: 0, y: 0, z: 0, width: 20, depth: 20, height: 1, entityId: 'f' };
    expect(pushBlockedTest([crate], 0.4, 0, [floor], 'c')).toBe(false);
  });
  it('ignores itself and hidden pads', () => {
    const hidden = { x: 0.5, y: 0, z: 3, width: 1, depth: 1, height: 3, entityId: 'h', fxHidden: true };
    expect(pushBlockedTest([crate], 0.4, 0, [crate, hidden], 'c')).toBe(false);
  });
});
