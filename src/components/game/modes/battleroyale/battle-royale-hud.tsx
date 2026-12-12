'use client';

import { useEffect, useRef, useState } from 'react';
import type { GameConnection } from '../../net/connection';
import type { NetPlayerState } from '../../net/types';

type Snapshot = NonNullable<ReturnType<GameConnection['getBattleRoyaleSnapshot']>>;
type Contract = { id: string; label: string; reward: number; done: boolean };
type Toast = { id: number; text: string; tone: 'loot' | 'contract' };

const LOOT_COLOR: Record<string, string> = { credits: '#fbbf24', armor: '#60a5fa', heal: '#4ade80' };
const MAP_W = 280;
const MAP_H = 104;
/** Enemies appear on the minimap when this close to you or a living teammate. */
const SPOT_RANGE = 26;

function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Warzone-style Battle Royale overlay: circular minimap showing the closing death
 * zone, loot crates, teammates and enemies; a zone timer; and the per-player contract list.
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
    const cv = canvasRef.current;
    if (!cv || !snap) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const me = localSessionIdRef.current ? playersRef.current.get(localSessionIdRef.current) : undefined;
    const z = snap.zone;
    // Window of ~70 world units across, centred on you.
    const scale = MAP_W / 70;
    const toPx = (wx: number, wy: number): [number, number] => [
      MAP_W / 2 + (wx - (me?.x ?? z.x)) * scale,
      MAP_H / 2 - (wy - (me?.y ?? z.y)) * scale,
    ];
    ctx.clearRect(0, 0, MAP_W, MAP_H);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(1, 1, MAP_W - 2, MAP_H - 2, 14);
    ctx.clip();
    // Transparent: only the danger area outside the zone is tinted, the safe circle is a faint glow.
    ctx.fillStyle = 'rgba(220,38,38,0.16)';
    ctx.fillRect(0, 0, MAP_W, MAP_H);
    const [zx, zy] = toPx(z.x, z.y);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(zx, zy, z.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.arc(zx, zy, z.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (z.shrinking || z.target < z.radius) {
      ctx.strokeStyle = 'rgba(250,204,21,0.85)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(zx, zy, z.target * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const c of snap.loot) {
      const [px, py] = toPx(c.x, c.y);
      ctx.fillStyle = LOOT_COLOR[c.kind] ?? '#fbbf24';
      ctx.fillRect(px - 2, py - 2, 4, 4);
    }
    const all = Array.from(playersRef.current.values()).filter((p) => p.isAlive !== false);
    const friends = all.filter((p) => me && p.role === me.role);
    for (const p of all) {
      const isMe = p.sessionId === localSessionIdRef.current;
      const friendly = !!me && p.role === me.role;
      // Enemies only show while spotted: close to you or a living teammate.
      if (!friendly) {
        const spotted = friends.some((f) => (f.x - p.x) ** 2 + (f.y - p.y) ** 2 <= SPOT_RANGE * SPOT_RANGE);
        if (!spotted) continue;
      }
      const [px, py] = toPx(p.x, p.y);
      if (px < -6 || px > MAP_W + 6 || py < -6 || py > MAP_H + 6) continue;
      ctx.fillStyle = friendly ? (isMe ? '#ffffff' : '#38bdf8') : '#ef4444';
      ctx.beginPath();
      ctx.arc(px, py, isMe ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = friendly ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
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
      <div className="pointer-events-none absolute left-1/2 top-[100px] z-[115] -translate-x-1/2 sm:top-[104px]">
        <div className="rounded-2xl border border-white/25 p-0.5 shadow-lg backdrop-blur-[1px]" style={{ width: MAP_W + 6 }}>
          <canvas ref={canvasRef} width={MAP_W} height={MAP_H} className="block rounded-2xl" />
          <div className="mt-0.5 flex items-center justify-between px-2 pb-0.5 text-[9px] font-bold tracking-wider text-white/80">
            <span>{label} <span className="text-white tabular-nums">{fmt(z.timerMs)}</span></span>
            <span className="flex items-center gap-2"><span className="text-sky-300">● Team</span><span className="text-red-400">● Enemy</span></span>
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-[120] w-[190px] space-y-2">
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
