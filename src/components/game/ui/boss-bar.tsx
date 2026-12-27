'use client';

import { useEffect, useRef, useState } from 'react';
import type { NetObstacleState, NetPlayerState } from '../net/types';

const WARNING: Record<string, string> = {
  slam: 'Ground slam: jump or get clear!',
  charge: 'Charging!',
  summon: 'Calling Runts!',
  storm: 'Fire storm: leave the red circles!',
  acid: 'Spitting acid!',
  fissure: 'The ground is splitting!',
  roar: 'Roaring: it is about to leap!',
  leap: 'Incoming: get out of the circle!',
  enraged: 'Enraged',
};

type Boss = { name: string; hp: number; maxHp: number; power: string; prey: string };

/** Top-of-screen health bar and move warning while a Horde boss is alive. */
export function BossBar({
  obstaclesRef,
  playersRef,
  localSessionIdRef,
}: {
  obstaclesRef: React.MutableRefObject<Map<string, NetObstacleState>>;
  playersRef: React.MutableRefObject<Map<string, NetPlayerState>>;
  localSessionIdRef: React.MutableRefObject<string | null>;
}) {
  const [boss, setBoss] = useState<Boss | null>(null);
  // Big name card when a boss walks in and when it goes down.
  const [card, setCard] = useState<{ name: string; title: string; token: number } | null>(null);
  const last = useRef('');
  useEffect(() => {
    const name = boss?.name ?? '';
    if (name === last.current) return;
    const was = last.current;
    last.current = name;
    // Arrival has its own cinematic; this card is for the kill.
    if (!name) setCard({ name: was, title: 'Boss defeated', token: Date.now() });
  }, [boss?.name]);
  useEffect(() => {
    if (!card) return;
    const t = window.setTimeout(() => setCard(null), 2600);
    return () => window.clearTimeout(t);
  }, [card]);
  useEffect(() => {
    const t = window.setInterval(() => {
      const o = Array.from(obstaclesRef.current.values()).find((m) => m.monsterKind === 'boss');
      setBoss(o ? { name: o.displayName || 'Boss', hp: Math.max(0, o.hp ?? 0), maxHp: o.maxHp || 1, power: o.power ?? '', prey: o.prey ?? '' } : null);
    }, 150);
    return () => window.clearInterval(t);
  }, [obstaclesRef]);
  const banner = card && (
    <div key={card.token} className="pointer-events-none absolute left-1/2 top-[32%] z-[61] -translate-x-1/2 whitespace-nowrap text-center" style={{ animation: 'boss-card 2.6s ease-out both' }}>
      <style>{`@keyframes boss-card{0%{opacity:0;letter-spacing:.6em}12%{opacity:1;letter-spacing:.12em}80%{opacity:1}100%{opacity:0;letter-spacing:.2em}}`}</style>
      <div className="text-xs font-bold uppercase text-amber-300">{card.title}</div>
      <div className="text-5xl font-black uppercase text-white drop-shadow-[0_3px_10px_rgba(0,0,0,.9)]">{card.name}</div>
    </div>
  );
  if (!boss) return banner;
  return (
    <>
    {banner}
    <div className="pointer-events-none absolute left-1/2 top-[150px] z-[60] w-[min(560px,70vw)] -translate-x-1/2 text-center text-white">
      <div className="flex items-end justify-between text-[11px] font-black uppercase tracking-widest">
        <span className="text-violet-300">{boss.name}</span>
        <span className="tabular-nums text-white/70">{Math.ceil(boss.hp)} / {boss.maxHp}</span>
      </div>
      <div className="mt-0.5 h-3 border border-white/20 bg-black/70 p-px">
        <div className="h-full bg-violet-500 transition-[width] duration-200" style={{ width: `${Math.min(100, (boss.hp / boss.maxHp) * 100)}%` }} />
      </div>
      {boss.prey && (
        boss.prey === localSessionIdRef.current ? (
          <div className="mt-1 animate-pulse text-sm font-black uppercase tracking-widest text-red-400">It is hunting you!</div>
        ) : (
          <div className="mt-1 text-[11px] font-bold uppercase tracking-wide text-white/60">Hunting {playersRef.current.get(boss.prey)?.username ?? 'a survivor'}</div>
        )
      )}
      {WARNING[boss.power] && <div className="mt-1 text-xs font-bold text-amber-300">{WARNING[boss.power]}</div>}
    </div>
    </>
  );
}
