'use client';

import { useEffect, useRef, useState } from 'react';
import type { GameConnection } from '../../net/connection';
import type { NetPlayerState } from '../../net/types';

type Snapshot = NonNullable<ReturnType<GameConnection['getBattleRoyaleSnapshot']>>;
type Contract = { id: string; label: string; reward: number; done: boolean };
type Toast = { id: number; text: string; tone: 'loot' | 'contract' };


function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Battle Royale overlay: the zone timer, loot messages and the per-player contract
 * list. The zone itself and the crates are drawn on the minimap (ui/minimap.tsx).
 */
export function BattleRoyaleHud({
  connectionRef,
  playersRef,
  localSessionIdRef,
}: {
  connectionRef: React.MutableRefObject<GameConnection | null>;
  playersRef: React.MutableRefObject<Map<string, NetPlayerState>>;
  localSessionIdRef: React.MutableRefObject<string | null>;
}) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [outside, setOutside] = useState(false);
  const wiredRef = useRef<GameConnection | null>(null);
  const toastSeq = useRef(0);

  const pushToast = (text: string, tone: Toast['tone']) => {
    const id = (toastSeq.current += 1);
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      const conn = connectionRef.current;
      if (!conn) return;
      if (wiredRef.current !== conn) {
        wiredRef.current = conn;
        conn.onRoomMessage('contracts', (p) => Array.isArray(p) && setContracts(p as Contract[]));
        conn.onRoomMessage('contractDone', (p) => {
          const c = p as { label?: string; reward?: number };
          pushToast(`Contract complete: ${c.label ?? ''} (+${c.reward ?? 0} credits)`, 'contract');
        });
        conn.onRoomMessage('lootPicked', (p) => {
          const c = p as { kind?: string; amount?: number };
          pushToast(
            c.kind === 'credits' ? `+${c.amount} credits` : c.kind === 'armor' ? `+${c.amount} armor` : `+${c.amount} health`,
            'loot'
          );
        });
      }
      const next = conn.getBattleRoyaleSnapshot();
      if (next) setSnap(next);
    }, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionRef]);

  useEffect(() => {
    if (!snap) return;
    const me = localSessionIdRef.current ? playersRef.current.get(localSessionIdRef.current) : undefined;
    const z = snap.zone;
    if (me) {
      const dx = me.x - z.x;
      const dy = me.y - z.y;
      setOutside(dx * dx + dy * dy > z.radius * z.radius && z.radius > 0);
    }
  }, [snap, playersRef, localSessionIdRef]);

  if (!snap || snap.zone.radius <= 0) return null;
  const z = snap.zone;
  const label =
    z.phase === 0
      ? 'ZONE CLOSES IN'
      : z.shrinking
        ? `ZONE ${z.phase} CLOSING`
        : `ZONE ${z.phase + 1} IN`;

  return (
    <>
      {outside && (
        <div className="pointer-events-none absolute inset-0 z-[110] shadow-[inset_0_0_160px_rgba(220,38,38,0.55)] animate-pulse" />
      )}
      <div className="pointer-events-none absolute left-1/2 top-[152px] z-[115] -translate-x-1/2">
        <div className="rounded-md bg-black/60 px-3 py-1 text-[11px] font-bold tracking-wider text-white/80">
          {label} <span className="tabular-nums text-white">{fmt(z.timerMs)}</span>
        </div>
      </div>
      <div className="pointer-events-none absolute left-3 top-[260px] z-[120] w-[190px] space-y-2">
        {outside && (
          <div className="rounded-lg border border-red-500/50 bg-black/70 px-3 py-1.5 text-center text-[11px] font-black text-red-400 backdrop-blur">
            OUTSIDE ZONE — {z.dps}/s
          </div>
        )}
        {contracts.length > 0 && (
          <div className="rounded-lg border border-amber-400/30 bg-black/70 px-3 py-2 backdrop-blur">
            <p className="mb-1 text-[9px] font-bold tracking-[0.2em] text-amber-300">CONTRACTS</p>
            {contracts.map((c) => (
              <p key={c.id} className={`text-[11px] leading-tight ${c.done ? 'text-emerald-300 line-through' : 'text-white/85'}`}>
                {c.done ? '✓' : '◇'} {c.label} <span className="text-amber-300">+{c.reward}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-40 left-1/2 z-[130] -translate-x-1/2 space-y-1.5">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-md px-3 py-1 text-center text-xs font-black shadow-lg ${
              t.tone === 'contract' ? 'bg-amber-500 text-black' : 'bg-black/75 text-emerald-300'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
