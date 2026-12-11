'use client';

import React, { useEffect, useState } from 'react';
import { formatBindKey } from '@shared/key-bindings';
import { formatRemaining, getPowerupDef, powerupKind } from '@shared/powerups';
import { PowerupIcon, RARITY_STYLES } from '@/components/powerups/powerup-icon';
import { readNetPowerups } from '@/lib/powerup-client';

interface Props {
  customMoves:
    | {
        powerups?: { get(k: string): number | undefined; forEach(cb: (v: number, k: string) => void): void };
        powerupCooldowns?: { get(k: string): number | undefined; forEach(cb: (v: number, k: string) => void): void };
        powerLoadout?: string;
        trail?: string;
      }
    | undefined;
  /** Key labels for slots 1-5 (rebindable). */
  keys: string[];
  className?: string;
}

/** Five equipped power-up slots with hotkeys, stack counts, buff timers and cooldowns. */
export const PowerupHud: React.FC<Props> = ({ customMoves, keys, className }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  const view = readNetPowerups(customMoves);
  const bySlot = new Map(view.slots.map((s) => [s.slot, s]));
  const activeNotInSlots = view.active.filter(
    (a) => a.expiresAt > now && !view.slots.some((s) => s.slug === a.slug)
  );
  if (view.slots.length === 0 && activeNotInSlots.length === 0) return null;

  return (
    <div className={className ?? 'flex items-end gap-2'}>
      {[0, 1, 2, 3, 4].map((i) => {
        const entry = bySlot.get(i);
        const def = entry ? getPowerupDef(entry.slug) : undefined;
        if (!entry || !def) return <div key={i} className="h-12 w-12 rounded-lg border border-white/10 bg-black/25" />;
        const kind = powerupKind(def);
        const activeUntil = view.active.find((a) => a.slug === def.slug)?.expiresAt ?? 0;
        const isActive = activeUntil > now;
        const cdUntil = view.cooldowns[def.slug] ?? 0;
        const onCooldown = cdUntil > now;
        const style = RARITY_STYLES[def.rarity] ?? RARITY_STYLES.common!;
        const frac = isActive && def.durationMs > 0 ? Math.min(1, (activeUntil - now) / def.durationMs) : 0;
        return (
          <div
            key={i}
            className={`relative h-12 w-12 overflow-hidden rounded-lg border bg-black/55 ${
              isActive ? 'border-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.55)]' : style.border
            }`}
            title={`${def.name}${kind === 'timed' ? ' (timed buff)' : ''}`}
          >
            <div className={`flex h-full w-full items-center justify-center ${style.text}`}>
              <PowerupIcon icon={def.icon} className="h-6 w-6" />
            </div>
            {isActive && (
              <>
                <div className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
                  <div className="h-full bg-emerald-300" style={{ width: `${frac * 100}%` }} />
                </div>
                <span className="absolute inset-x-0 top-0 text-center text-[10px] font-black tabular-nums text-emerald-200">
                  {formatRemaining(activeUntil - now)}
                </span>
              </>
            )}
            {onCooldown && !isActive && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/65 text-[12px] font-black tabular-nums text-white">
                {Math.ceil((cdUntil - now) / 1000)}
              </div>
            )}
            <span className="absolute left-0.5 top-0 text-[10px] font-black text-white/80">
              {formatBindKey(keys[i] ?? String(i + 1))}
            </span>
            <span className="absolute bottom-0 right-1 text-[10px] font-black tabular-nums text-white">
              x{entry.qty}
            </span>
          </div>
        );
      })}
      {activeNotInSlots.map((a) => {
        const def = getPowerupDef(a.slug);
        if (!def) return null;
        return (
          <div
            key={a.slug}
            className="relative h-10 w-10 overflow-hidden rounded-lg border border-emerald-300/70 bg-black/55"
            title={`${def.name} (running)`}
          >
            <div className="flex h-full w-full items-center justify-center text-emerald-200">
              <PowerupIcon icon={def.icon} className="h-5 w-5" />
            </div>
            <span className="absolute inset-x-0 top-0 text-center text-[10px] font-black tabular-nums text-emerald-200">
              {formatRemaining(a.expiresAt - now)}
            </span>
          </div>
        );
      })}
    </div>
  );
};
