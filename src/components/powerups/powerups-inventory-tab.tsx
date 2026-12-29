'use client';

import { useCallback, useEffect, useState } from 'react';
import { Hourglass, Loader2, Timer, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { equipPowerup, unequipPowerup } from '@/lib/powerup-actions';
import { getMyPowerups } from '@/lib/reads';
import type { PowerupInventory } from '@/lib/powerup-store';
import { effectiveExpiry } from '@/lib/powerup-rules';
import {
  POWERUP_MAX_SLOTS,
  POWERUP_TRAIL_SLOT,
  describeExpiry,
  formatRemaining,
  isExpired,
  powerupKind,
  type PowerupDef,
} from '@shared/powerups';
import { PowerupIcon, RARITY_STYLES } from './powerup-icon';
import { describeDuration } from './powerup-format';
import { PowerupPreviewButton } from './powerup-preview-dialog';

/** Inventory → Powers: five equip slots, a trail slot, and every stack you own (x1-x5). */
export function PowerupsInventoryTab() {
  const { toast } = useToast();
  const [defs, setDefs] = useState<Map<string, PowerupDef> | null>(null);
  const [inv, setInv] = useState<PowerupInventory | null>(null);
  const [pickedSlot, setPickedSlot] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const res = await getMyPowerups();
      setDefs(new Map(res.defs.map((d) => [d.slug, d])));
      setInv(res.inventory);
    } catch {
      setDefs((cur) => cur ?? new Map());
      setInv((cur) => cur ?? { owned: [], active: [] });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const act = async (fn: () => Promise<{ ok: boolean; error?: string } | unknown>) => {
    setBusy(true);
    try {
      const res = (await fn()) as { ok?: boolean; error?: string };
      if (res && res.ok === false) toast({ title: res.error ?? 'Could not do that', variant: 'destructive' });
      await load();
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Could not do that', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  if (!defs || !inv) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  // The server drops expired copies on every read; this also hides one that expires while the tab is open.
  const live = inv.owned.filter((o) => !isExpired(effectiveExpiry(o.expiresAt, defs.get(o.slug)), now));
  const bySlot = new Map(live.filter((o) => o.slot != null).map((o) => [o.slot as number, o]));
  const activeBySlug = new Map(inv.active.map((a) => [a.slug, Date.parse(a.expiresAt)]));
  const stacks = live.filter((o) => defs.has(o.slug));

  const renderSlot = (slot: number, label: string) => {
    const o = bySlot.get(slot);
    const def = o ? defs.get(o.slug) : undefined;
    const style = def ? (RARITY_STYLES[def.rarity] ?? RARITY_STYLES.common!) : null;
    const endsAt = def ? activeBySlug.get(def.slug) : undefined;
    const running = endsAt != null && endsAt > now;
    const picked = pickedSlot === slot;
    return (
      <div
        key={slot}
        data-testid={`powerup-slot-${slot}`}
        role="button"
        tabIndex={0}
        onClick={() => setPickedSlot(picked ? null : slot)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setPickedSlot(picked ? null : slot);
        }}
        className={cn(
          'relative flex h-28 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 bg-slate-900/60 p-2 text-center transition-colors',
          def && style ? style.border : 'border-dashed border-slate-600/60',
          picked && 'ring-2 ring-primary',
          running && 'shadow-[0_0_14px_rgba(110,231,183,0.5)]'
        )}
      >
        <span className="absolute left-1.5 top-1 text-[10px] font-black text-slate-400">{label}</span>
        {def && o ? (
          <>
            <div className={style?.text}>
              <PowerupIcon icon={def.icon} className="h-8 w-8" />
            </div>
            <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-slate-100">{def.name}</p>
            {(() => {
              const left = describeExpiry(effectiveExpiry(o.expiresAt, def), now);
              return left ? <p className="text-[9px] font-bold text-amber-300">{left}</p> : null;
            })()}
            {powerupKind(def) !== 'cosmetic' && (
              <Badge className="absolute right-1 top-1 h-4 bg-slate-700 px-1 text-[10px] text-white">x{o.quantity}</Badge>
            )}
            {running && (
              <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-emerald-500/80 text-[10px] font-black tabular-nums text-black">
                {formatRemaining((endsAt ?? 0) - now)}
              </span>
            )}
            <button
              type="button"
              aria-label={`Unequip ${def.name}`}
              disabled={busy}
              className="absolute -right-2 -top-2 rounded-full bg-slate-800 p-0.5 text-slate-300 hover:text-white"
              onClick={(e) => {
                e.stopPropagation();
                void act(() => unequipPowerup(def.slug));
              }}
            >
              <X className="h-3 w-3" />
            </button>
          </>
        ) : (
          <span className="text-[11px] text-slate-500">Empty</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1" data-testid="powerups-tab">
      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
          Equipped — keys 1-5 in a match
        </p>
        <div className="flex flex-wrap items-start gap-3">
          {Array.from({ length: POWERUP_MAX_SLOTS }, (_, i) => renderSlot(i, String(i + 1)))}
          <div className="mx-1 w-px self-stretch bg-white/10" />
          {renderSlot(POWERUP_TRAIL_SLOT, 'TRAIL')}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Pick a slot, then an item below to put it there. Timed buffs keep counting down even if you leave the game.
        </p>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">Your power-ups</p>
        {stacks.length === 0 ? (
          <p className="rounded-lg border border-slate-700/40 bg-slate-800/40 p-6 text-center text-sm text-slate-400">
            You do not own any power-ups yet. Buy some in the Store.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {stacks.map((o) => {
              const def = defs.get(o.slug)!;
              const style = RARITY_STYLES[def.rarity] ?? RARITY_STYLES.common!;
              const kind = powerupKind(def);
              const isTrail = kind === 'cosmetic';
              const target = isTrail ? POWERUP_TRAIL_SLOT : pickedSlot != null && pickedSlot < POWERUP_MAX_SLOTS ? pickedSlot : null;
              return (
                <div
                  key={o.slug}
                  className={cn('flex gap-3 rounded-xl border bg-slate-900/60 p-3', style.border, style.glow)}
                >
                  <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border bg-slate-800', style.border, style.text)}>
                    <PowerupIcon icon={def.icon} className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-100">{def.name}</p>
                      {!isTrail && <Badge className="bg-slate-700 text-white">x{o.quantity}</Badge>}
                      <PowerupPreviewButton def={def} className="ml-auto" />
                    </div>
                    {(() => {
                      const left = describeExpiry(effectiveExpiry(o.expiresAt, def), now);
                      return left ? (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                          <Hourglass className="h-3 w-3" /> {left}
                        </p>
                      ) : null;
                    })()}
                    <p className="line-clamp-2 text-[11px] text-slate-400">{def.description}</p>
                    {kind === 'timed' && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-300">
                        <Timer className="h-3 w-3" /> {describeDuration(def.durationMs)}
                        {def.activation === 'round_start' ? ' · starts with the round' : ' · press to start'}
                      </p>
                    )}
                    <div className="mt-2">
                      {o.slot != null ? (
                        <span className="text-[11px] font-bold text-emerald-300">
                          Equipped in {o.slot === POWERUP_TRAIL_SLOT ? 'trail slot' : `slot ${o.slot + 1}`}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={busy}
                          onClick={() => void act(() => equipPowerup(o.slug, target))}
                        >
                          {isTrail
                            ? 'Equip trail'
                            : target != null
                              ? `Equip in slot ${target + 1}`
                              : 'Equip in first free slot'}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
