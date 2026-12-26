import { describe, expect, it } from 'vitest';
import { newBossMind, SLAM_WINDUP_MS, SUMMON_COUNT, tickBoss } from './boss-powers';
import { BOSSES, bossForWave } from '../../../shared/horde-bosses';

const me = { x: 0, y: 0 };
const kit = (...attacks: (typeof BOSSES)[number]['attacks']) => ({ ...BOSSES[0]!, attacks });
const cast = (def: ReturnType<typeof kit>, x: number, clock = 4000, hp = 1, mind = newBossMind(0)) =>
  tickBoss(mind, def, clock, hp, me, [{ x, y: 0 }], () => 0);

describe('boss powers', () => {
  it('winds up a slam close in, then lands it once', () => {
    const mind = newBossMind(0);
    expect(cast(kit('slam'), 3, 4000, 1, mind)).toMatchObject({ power: 'slam', rooted: true, slamLands: false });
    expect(cast(kit('slam'), 3, 4000 + SLAM_WINDUP_MS, 1, mind).slamLands).toBe(true);
    expect(cast(kit('slam'), 3, 4100 + SLAM_WINDUP_MS, 1, mind).slamLands).toBe(false);
  });

  it('charges from range, calls help twice and rages when low', () => {
    expect(cast(kit('charge'), 12).speed).toBe(3);
    const mind = newBossMind(0);
    expect(cast(kit('summon'), 30, 4000, 0.6, mind).summon).toBe(SUMMON_COUNT);
    expect(cast(kit('summon'), 30, 4100, 0.6, mind).summon).toBe(0);
    expect(cast(kit('summon'), 30, 8000, 0.2, mind).summon).toBe(SUMMON_COUNT);
    expect(cast(kit('summon'), 30, 20000, 0.2, mind)).toMatchObject({ power: 'enraged', summon: 0, cooldown: 0.7 });
  });

  it('marks the floor before fire or acid lands', () => {
    const storm = cast(kit('storm'), 10).zones;
    expect(storm).toHaveLength(BOSSES[0]!.fireballs);
    expect(storm.every((z) => z.delayMs >= 1500)).toBe(true);
    expect(cast(kit('acid'), 10).zones[0]).toMatchObject({ kind: 'acid', x: 10, y: 0 });
    expect(cast(kit('fissure'), 10).zones).toHaveLength(6);
  });

  it('has fifty bosses, each tougher than the last', () => {
    expect(new Set(BOSSES.map((b) => b.name)).size).toBe(50);
    expect(BOSSES.every((b, i) => !i || b.hp > BOSSES[i - 1]!.hp)).toBe(true);
    expect([bossForWave(5).name, bossForWave(10).name, bossForWave(999).name]).toEqual(['Ravager', 'Spitjaw', 'Oblivion']);
  });
});
