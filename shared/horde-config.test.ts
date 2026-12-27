import { describe, expect, it } from 'vitest';
import { BOSSES } from './horde-bosses';
import { bossByNumber, configuredBoss, monsterStats, parseHordeConfig } from './horde-config';

describe('horde config', () => {
  it('falls back to the built-in values for junk', () => {
    const config = parseHordeConfig('not json');
    expect(bossByNumber(config, 1)).toEqual(BOSSES[0]);
    expect(monsterStats(config, 'runt').hp).toBe(16);
  });

  it('applies edits, clamped, on top of the defaults', () => {
    const config = parseHordeConfig({
      rules: { bossEvery: 3, introSeconds: 99 },
      bosses: { '2': { name: 'Sir Stink', hp: 500, attacks: ['acid', 'nonsense'] }, '99': { name: 'x' } },
      monsters: { runt: { hp: 50 } },
    });
    const boss = configuredBoss(config, 6, 5);
    expect(boss.name).toBe('Sir Stink');
    expect(boss.hp).toBe(50);
    expect(boss.attacks).toEqual(['acid']);
    expect(boss.story).toBe(BOSSES[1]!.story);
    expect(config.rules.introSeconds).toBe(12);
    expect(Object.keys(config.bosses)).toEqual(['2']);
    expect(monsterStats(config, 'runt').hp).toBe(50);
    expect(monsterStats(config, 'runt').speed).toBe(4.3);
  });
});
