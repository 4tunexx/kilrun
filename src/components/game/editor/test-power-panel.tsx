'use client';

import React from 'react';
import { POWERUP_MAX_SLOTS, powerupKind, type PowerupDef } from '@shared/powerups';

/**
 * Play Test menu for power-ups: pick up to five and a trail, as in the live
 * inventory, and try them. Nothing is bought, spent or saved here.
 */
export function TestPowerPanel({
  defs,
  slugs,
  trail,
  onChange,
  onResetTimers,
  onClose,
}: {
  defs: PowerupDef[];
  /** The slug in each of the five slots ('' = empty). */
  slugs: string[];
  trail: string;
  onChange: (slugs: string[], trail: string) => void;
  onResetTimers: () => void;
  onClose: () => void;
}) {
  const gameplay = defs.filter((d) => powerupKind(d) !== 'cosmetic');
  const trails = defs.filter((d) => powerupKind(d) === 'cosmetic');
  const setSlot = (i: number, slug: string) => {
    const next = [...slugs];
    while (next.length < POWERUP_MAX_SLOTS) next.push('');
    next[i] = slug;
    onChange(next, trail);
  };
  const describe = (slug: string) => defs.find((d) => d.slug === slug);
  return (
    <div
      className="absolute left-3 top-14 z-[130] w-72 rounded-lg border border-white/15 bg-black/85 p-3 text-white shadow-xl backdrop-blur pointer-events-auto"
      data-testid="test-power-panel"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs font-black uppercase tracking-wider text-violet-300">Power-ups</div>
        <button type="button" onClick={onClose} className="text-[11px] text-white/60 hover:text-white">
          Close (P)
        </button>
      </div>
      <div className="space-y-1.5">
        {Array.from({ length: POWERUP_MAX_SLOTS }, (_, i) => {
          const slug = slugs[i] ?? '';
          const def = describe(slug);
          return (
            <div key={i} className="rounded border border-white/10 p-1.5">
              <div className="flex items-center gap-2">
                <span className="w-9 shrink-0 rounded bg-white/10 text-center text-[10px] font-black">Key {i + 1}</span>
                <select
                  value={slug}
                  onChange={(e) => setSlot(i, e.target.value)}
                  className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[11px] text-white"
                >
                  <option value="">Empty</option>
                  {gameplay.map((d) => (
                    <option key={d.slug} value={d.slug}>
                      {d.name} ({powerupKind(d) === 'instant' ? 'instant' : `${Math.round(d.durationMs / 1000)}s`})
                    </option>
                  ))}
                </select>
              </div>
              {def && <div className="mt-1 text-[10px] leading-snug text-white/55">{def.description}</div>}
            </div>
          );
        })}
        <div className="rounded border border-white/10 p-1.5">
          <div className="mb-1 text-[10px] uppercase tracking-wide text-white/50">Trail</div>
          <select
            value={trail}
            onChange={(e) => onChange(slugs, e.target.value)}
            className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[11px] text-white"
          >
            <option value="">None</option>
            {trails.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={onResetTimers}
          className="w-full rounded border border-white/20 px-2 py-1 text-[11px] hover:bg-white/10"
        >
          Reset timers and cooldowns
        </button>
      </div>
    </div>
  );
}
