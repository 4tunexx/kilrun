'use client';

import React from 'react';
import { Check, Coins, Loader2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { bundleSavings } from '@/lib/bundles';
import type { BundleDto } from '@/lib/bundle-actions';
import { cn } from '@/lib/utils';

/** A bundle as shown in the shop (and as the admin's live preview). */
export function BundleCard({
  bundle,
  onBuy,
  buying = false,
  preview = false,
}: {
  bundle: Pick<BundleDto, 'name' | 'description' | 'imageUrl' | 'vpPrice' | 'parts' | 'value' | 'owned'>;
  onBuy?: () => void;
  buying?: boolean;
  preview?: boolean;
}) {
  const save = bundleSavings(bundle.value, bundle.vpPrice);
  const ownedAll = bundle.parts.length > 0 && bundle.owned.length >= bundle.parts.length;
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-amber-500/30 bg-slate-900/70 shadow-lg">
      <div className="relative aspect-[16/9] w-full bg-gradient-to-br from-sky-900/60 via-slate-900 to-indigo-900/60">
        {bundle.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bundle.imageUrl} alt={bundle.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Package className="h-12 w-12 text-slate-600" />
          </div>
        )}
        {save.pct > 0 && (
          <span className="absolute left-2 top-2 rounded-md bg-gradient-to-r from-emerald-600 to-lime-500 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-lg">
            Save {save.pct}%
          </span>
        )}
        <span className="absolute right-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[11px] font-bold text-white">
          {bundle.parts.length} items
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-lg font-bold leading-tight">{bundle.name || 'Untitled bundle'}</h3>
        {bundle.description && <p className="text-xs text-slate-400">{bundle.description}</p>}
        <ul className="space-y-1">
          {bundle.parts.map((p) => {
            const have = bundle.owned.includes(p.key);
            return (
              <li key={`${p.kind}:${p.key}`} className="flex items-center gap-2 text-xs text-slate-300">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt="" className="h-6 w-6 rounded object-contain bg-slate-800" />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-slate-500">
                    <Package className="h-3.5 w-3.5" />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-[10px] uppercase text-slate-500">{p.category}</span>
                {have && <Check className="h-3.5 w-3.5 text-emerald-400" aria-label="Owned" />}
              </li>
            );
          })}
        </ul>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div>
            {save.pct > 0 && <p className="text-xs text-slate-500 line-through">{bundle.value} VP</p>}
            <p className="flex items-center gap-1 text-lg font-black text-yellow-400">
              <Coins className="h-4 w-4" />
              {bundle.vpPrice} VP
            </p>
          </div>
          <Button size="sm" disabled={preview || buying || ownedAll || !onBuy} onClick={onBuy} className={cn(ownedAll && 'opacity-60')}>
            {buying ? <Loader2 className="h-4 w-4 animate-spin" /> : ownedAll ? 'Owned' : 'Buy bundle'}
          </Button>
        </div>
      </div>
    </div>
  );
}
