/** What a player's Horde match history adds up to: waves and bosses. */
export interface HordeRecord {
  bestWave: number;
  finalBlows: number;
  /** Boss number -> times defeated. */
  defeats: Map<number, number>;
}

export function hordeRecord(statsRows: unknown[]): HordeRecord {
  const record: HordeRecord = { bestWave: 0, finalBlows: 0, defeats: new Map() };
  for (const stats of statsRows) {
    const s = stats as { bestWave?: number; bossFinalBlows?: number; bosses?: unknown } | null;
    record.bestWave = Math.max(record.bestWave, Number(s?.bestWave) || 0);
    record.finalBlows += Number(s?.bossFinalBlows) || 0;
    if (!Array.isArray(s?.bosses)) continue;
    for (const n of s.bosses) if (typeof n === 'number') record.defeats.set(n, (record.defeats.get(n) ?? 0) + 1);
  }
  return record;
}

export function hordeRecordValue(record: HordeRecord, metric: string): number {
  if (metric === 'horde_best_wave') return record.bestWave;
  if (metric === 'boss_final_blows') return record.finalBlows;
  if (metric === 'boss_unique') return record.defeats.size;
  if (metric === 'boss_highest') return Math.max(0, ...record.defeats.keys());
  return [...record.defeats.values()].reduce((a, b) => a + b, 0);
}
