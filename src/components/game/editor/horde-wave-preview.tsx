'use client';

import { previewWaves } from '@shared/horde-waves';
import { ensureHordeSettings, type MapDocument } from './map-document';
import { mapDocMonsterSpawns, mapDocWaveAnchors } from './prefab-storage';

/** What every wave of this map will throw at a squad of `players`. */
export function HordeWavePreview({ doc, players = 4 }: { doc: MapDocument; players?: number }) {
  const settings = ensureHordeSettings(doc);
  const points = mapDocMonsterSpawns(doc);
  if (points.length === 0) {
    return (
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] text-amber-200">
        Place an Enemy Spawn to see the waves.
      </p>
    );
  }
  const anchors = mapDocWaveAnchors(doc);
  const rows = previewWaves({
    points,
    startingWave: settings.startingWave,
    // Endless maps: show the first stretch.
    maxWaves:
      settings.totalWaves > 0
        ? Math.max(settings.totalWaves, settings.startingWave)
        : settings.startingWave + 19,
    difficultyScale: settings.difficultyScale,
    bossEvery: settings.bossEvery,
    players,
    waveMult: (wave) => anchors.find((a) => a.waveNumber === wave)?.difficultyMultiplier ?? 1,
  });
  const peak = Math.max(1, ...rows.map((r) => r.totalHp));

  return (
    <div className="rounded-lg border border-white/10 bg-black/30 p-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-300/80">
        Wave preview · {players} players
      </p>
      <table className="mt-1 w-full text-[10px] text-white/70">
        <thead className="text-white/40">
          <tr>
            <th className="text-left font-normal">Wave</th>
            <th className="text-right font-normal">Enemies</th>
            <th className="text-right font-normal">Total HP</th>
            <th className="w-1/3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.wave}>
              <td>
                {r.wave}
                {r.boss && <span className="ml-1 font-bold text-rose-300">BOSS</span>}
              </td>
              <td className="text-right">{r.enemies}</td>
              <td className="text-right">{r.totalHp}</td>
              <td className="pl-2">
                <div
                  className={`h-1.5 rounded ${r.boss ? 'bg-rose-400' : 'bg-violet-400'}`}
                  style={{ width: `${Math.max(4, (r.totalHp / peak) * 100)}%` }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
