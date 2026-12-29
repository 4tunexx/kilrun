'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Coins, Crown, Hourglass, Loader2, Minus, Plus, Timer, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { buyPowerup } from '@/lib/powerup-actions';
import { getMyPowerupAccess, getMyPowerups, getShopPowerups } from '@/lib/reads';
import { stackCapFor } from '@/lib/powerup-rules';
import { powerupKind, type PowerupDef } from '@shared/powerups';
import { PowerupIcon, RARITY_STYLES } from './powerup-icon';
import { describeDuration, describeLifetime } from './powerup-format';
import { PowerupPreviewButton } from './powerup-preview-dialog';

type Filter = 'all' | 'instant' | 'timed' | 'cosmetic';
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'instant', label: 'Instant' },
  { id: 'timed', label: 'Timed buffs' },
  { id: 'cosmetic', label: 'Trails' },
];

/** The Power-ups section of the shop: buy copies (up to x5 each) that land in the Powers tab of your inventory. */
export function PowerupShopSection() {
  const { toast } = useToast();
  const [defs, setDefs] = useState<PowerupDef[] | null>(null);
  const [owned, setOwned] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [isVip, setIsVip] = useState(false);

  const load = useCallback(async () => {
    try {
      const [shop, mine, access] = await Promise.all([getShopPowerups(), getMyPowerups(), getMyPowerupAccess()]);
      setDefs(shop);
      setIsVip(access.isVip);
      setOwned(Object.fromEntries(mine.inventory.owned.map((o) => [o.slug, o.quantity])));
    } catch {
      setDefs((cur) => cur ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => (defs ?? []).filter((d) => filter === 'all' || powerupKind(d) === filter),
    [defs, filter]
  );

  const buy = async (def: PowerupDef) => {
    setBusy(def.slug);
    try {
      const n = qty[def.slug] ?? 1;
      const res = await buyPowerup(def.slug, n);
      if (!res.ok) {
        toast({ title: res.error ?? 'Purchase failed', variant: 'destructive' });
      } else {
        toast({
          title: `${def.name} x${n} added`,
          description: `${res.spent} VP · equip it from Inventory → Powers`,
        });
        setQty((q) => ({ ...q, [def.slug]: 1 }));
        await load();
      }
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Purchase failed', variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  if (defs === null || defs.length === 0) return null;

  return (
    <div className="space-y-3" data-testid="powerup-shop">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
          <Zap className="h-4 w-4 text-amber-400" /> Power-ups
        </h3>
        <div className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide transition-colors',
                filter === f.id
                  ? 'border-primary/50 bg-primary/20 text-primary'
                  : 'border-slate-700/50 text-slate-400 hover:text-white'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          Equip up to 5 in Inventory → Powers. Own up to x5 of each.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {shown.map((def) => {
          const have = owned[def.slug] ?? 0;
          const cap = stackCapFor(def);
          const room = cap - have;
          const n = Math.min(qty[def.slug] ?? 1, Math.max(1, room));
          const style = RARITY_STYLES[def.rarity] ?? RARITY_STYLES.common!;
          const kind = powerupKind(def);
          const vipLocked = def.availability === 'vip' && !isVip;
          const lifetime = describeLifetime(def);
          return (
            <Card
              key={def.slug}
              className={cn('bg-slate-900/60 backdrop-blur-md border overflow-hidden', style.border, style.glow)}
            >
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className={cn('h-14 w-14 shrink-0 rounded-lg border bg-slate-800 flex items-center justify-center', style.border, style.text)}>
                    <PowerupIcon icon={def.icon} className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-100 truncate">{def.name}</p>
                    <p className={cn('text-[10px] font-bold uppercase tracking-wider', style.text)}>
                      {def.rarity} · {kind === 'cosmetic' ? 'trail' : kind}
                    </p>
                    {kind === 'timed' && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-300">
                        <Timer className="h-3 w-3" /> {describeDuration(def.durationMs)}
                      </p>
                    )}
                  </div>
                  {have > 0 && <Badge className="bg-slate-700 text-white">x{have}</Badge>}
                  <PowerupPreviewButton def={def} />
                </div>
                {(def.availability === 'vip' || lifetime) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide">
                    {def.availability === 'vip' && (
                      <span className="flex items-center gap-1 rounded bg-orange-500/20 px-1.5 py-0.5 text-orange-300">
                        <Crown className="h-3 w-3" /> VIP
                      </span>
                    )}
                    {lifetime && (
                      <span className="flex items-center gap-1 rounded bg-slate-700/60 px-1.5 py-0.5 text-slate-300">
                        <Hourglass className="h-3 w-3" /> {lifetime}
                      </span>
                    )}
                  </div>
                )}
                <p className="text-xs text-slate-400 min-h-[2.5rem]">{def.description}</p>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-yellow-400 flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5" />
                    {def.vpPrice * n} VP
                  </p>
                  <div className="flex items-center gap-1.5">
                    {room > 1 && (
                      <div className="flex items-center rounded-md border border-slate-700">
                        <button
                          type="button"
                          aria-label="Fewer"
                          className="px-1.5 py-1 text-slate-300 disabled:opacity-30"
                          disabled={n <= 1}
                          onClick={() => setQty((q) => ({ ...q, [def.slug]: n - 1 }))}
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center text-xs tabular-nums">{n}</span>
                        <button
                          type="button"
                          aria-label="More"
                          className="px-1.5 py-1 text-slate-300 disabled:opacity-30"
                          disabled={n >= room}
                          onClick={() => setQty((q) => ({ ...q, [def.slug]: n + 1 }))}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    <Button size="sm" disabled={busy === def.slug || room < 1 || vipLocked} onClick={() => void buy(def)}>
                      {busy === def.slug ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : vipLocked ? (
                        'VIP only'
                      ) : room < 1 ? (
                        kind === 'cosmetic' ? 'Owned' : 'Max x5'
                      ) : (
                        'Buy'
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
