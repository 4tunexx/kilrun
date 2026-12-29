'use client';

import React, { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { type MyBoosterRow } from '@/lib/booster-actions';
import { getMyActiveBoosters } from '@/lib/reads';
import { formatBoosterTime } from '@/lib/boosters';

/** Boosters running now, with a live countdown. `refreshKey` reloads after one is used. */
export function ActiveBoostersStrip({ refreshKey = 0 }: { refreshKey?: number }) {
  const [rows, setRows] = useState<MyBoosterRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt, setLoadedAt] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    getMyActiveBoosters()
      .then((r) => {
        if (!alive) return;
        setRows(r);
        setLoadedAt(Date.now());
        setNow(Date.now());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!rows.length) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [rows.length]);

  const live = rows
    .map((r) => ({ ...r, left: r.msLeft - (now - loadedAt) }))
    .filter((r) => r.left > 0);
  if (!live.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="active-boosters">
      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Running</span>
      {live.map((r) => (
        <span
          key={r.id}
          title={r.summary}
          className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200"
        >
          <Zap className="h-3 w-3" />
          {r.itemName}
          <span className="tabular-nums text-emerald-300/80">{formatBoosterTime(r.left)}</span>
        </span>
      ))}
    </div>
  );
}
