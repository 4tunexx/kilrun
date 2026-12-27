import { describe, expect, it } from 'vitest';
import { hordeRecord, hordeRecordValue } from './horde-record';
import { builtinCatalogMetrics } from './requirement-catalog';

describe('horde record', () => {
  const record = hordeRecord([
    { bestWave: 12, bosses: [1, 2], bossFinalBlows: 1 },
    { bestWave: 7, bosses: [1] },
    null,
  ]);

  it('adds up bosses and waves across matches', () => {
    expect(hordeRecordValue(record, 'boss_kills')).toBe(3);
    expect(hordeRecordValue(record, 'boss_unique')).toBe(2);
    expect(hordeRecordValue(record, 'boss_highest')).toBe(2);
    expect(hordeRecordValue(record, 'boss_final_blows')).toBe(1);
    expect(hordeRecordValue(record, 'horde_best_wave')).toBe(12);
    expect(record.defeats.get(1)).toBe(2);
  });

  it('offers every boss as a tracked requirement, without duplicates', () => {
    const all = builtinCatalogMetrics();
    expect(all.filter((m) => m.category === 'boss_each')).toHaveLength(50);
    expect(new Set(all.map((m) => m.value)).size).toBe(all.length);
    expect(all.filter((m) => m.source !== 'wired').map((m) => m.value)).toEqual([]);
  });
});
