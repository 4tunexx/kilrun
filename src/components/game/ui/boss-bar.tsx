'use client';

import { useEffect, useState } from 'react';
import type { NetObstacleState } from '../net/types';

const WARNING: Record<string, string> = {
  slam: 'Ground slam: jump or get clear!',
  charge: 'Charging!',
  summon: 'Calling Runts!',
  storm: 'Fire storm: leave the red circles!',
  acid: 'Spitting acid!',
  fissure: 'The ground is splitting!',
  enraged: 'Enraged',
};

type Boss = { name: string; hp: number; maxHp: number; power: string };

/** Top-of-screen health bar and move warning while a Horde boss is alive. */
export function BossBar({ obstaclesRef }: { obstaclesRef: React.MutableRefObject<Map<string, NetObstacleState>> }) {
  const [boss, setBoss] = useState<Boss | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => {
      const o = Array.from(obstaclesRef.current.values()).find((m) => m.monsterKind === 'boss');
      setBoss(o ? { name: o.displayName || 'Boss', hp: Math.max(0, o.hp ?? 0), maxHp: o.maxHp || 1, power: o.power ?? '' } : null);
    }, 150);
    return () => window.clearInterval(t);
  }, [obstaclesRef]);
  if (!boss) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[150px] z-[60] w-[min(560px,70vw)] -translate-x-1/2 text-center text-white">
      <div className="flex items-end justify-between text-[11px] font-black uppercase tracking-widest">
        <span className="text-violet-300">{boss.name}</span>
        <span className="tabular-nums text-white/70">{Math.ceil(boss.hp)} / {boss.maxHp}</span>
      </div>
      <div className="mt-0.5 h-3 border border-white/20 bg-black/70 p-px">
        <div className="h-full bg-violet-500 transition-[width] duration-200" style={{ width: `${Math.min(100, (boss.hp / boss.maxHp) * 100)}%` }} />
      </div>
      {WARNING[boss.power] && <div className="mt-1 text-xs font-bold text-amber-300">{WARNING[boss.power]}</div>}
    </div>
  );
}
