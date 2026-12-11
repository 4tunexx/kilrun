'use client';

import React, { useEffect, useState } from 'react';
import type { WeaponCombatKind } from '@/lib/weapons';

/** The live game's HUD building blocks, shared with the HUD editor and Play Test. */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function weaponLabel(kind?: WeaponCombatKind | null): string {
  if (kind === 'hitscan') return 'HITSCAN';
  if (kind === 'cosmetic') return 'UNARMED';
  if (kind === 'melee') return 'MELEE';
  return 'MELEE';
}

export function useSmooth(target: number, speed = 8) {
  const [v, setV] = useState(target);
  useEffect(() => {
    let raf = 0;
    let cur = v;
    const tick = () => {
      cur += (target - cur) * Math.min(1, speed * 0.016);
      if (Math.abs(target - cur) < 0.05) cur = target;
      setV(cur);
      if (cur !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, speed]);
  return v;
}

export function DockedAvatar({
  avatarUrl,
  username,
  progress,
  level,
}: {
  avatarUrl?: string;
  username: string;
  progress: number;
  level: number;
}) {
  const size = 92;
  const stroke = 7;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const smooth = useSmooth(Math.max(0, Math.min(1, progress)), 4);
  const offset = c * (1 - smooth);

  return (
    <div
      className="absolute z-20"
      style={{ left: 6, top: 10, width: size, height: size, transform: 'rotate(-7deg)' }}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90 overflow-visible">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(28,32,42,0.95)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(230,45,45,0.98)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.35s ease-out' }}
        />
        {/* Leading charge tip */}
        <circle
          cx={size / 2 + r * Math.cos(2 * Math.PI * smooth - Math.PI / 2)}
          cy={size / 2 + r * Math.sin(2 * Math.PI * smooth - Math.PI / 2)}
          r={3.2}
          fill="#fff"
          className="animate-pulse"
        />
      </svg>
      <div
        className="absolute overflow-hidden rounded-full"
        style={{
          inset: 12,
          background:
            'radial-gradient(circle at 40% 35%, #f5e6a8 0%, #c9a227 35%, #1a1a1a 70%, #0a0a0a 100%)',
          boxShadow: 'inset 0 0 0 2px rgba(0,0,0,0.45)',
        }}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt={username} className="w-full h-full object-cover" />
        ) : (
          <svg viewBox="0 0 64 64" className="w-full h-full p-2">
            <ellipse cx="32" cy="32" rx="22" ry="14" fill="#f0d45a" stroke="#1a1a1a" strokeWidth="3" />
            <circle cx="32" cy="32" r="8" fill="#111" />
            <circle cx="35" cy="29" r="2.5" fill="#f5e6a8" />
            <path d="M18 24 Q32 10 46 24" fill="none" stroke="#1a1a1a" strokeWidth="3" />
          </svg>
        )}
      </div>
      <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-black border-2 border-red-500 text-[12px] font-black text-red-400 flex items-center justify-center tabular-nums z-30">
        {level}
      </span>
    </div>
  );
}

export function ChargeBar({
  left,
  top,
  width,
  height,
  value,
  max = 100,
  fill,
  zIndex = 10,
}: {
  left: number;
  top: number;
  width: number;
  height: number;
  value: number;
  max?: number;
  fill: string;
  zIndex?: number;
}) {
  const pct = useSmooth(Math.max(0, Math.min(100, (value / max) * 100)), 10);
  return (
    <div
      className="absolute overflow-hidden"
      style={{
        left,
        top,
        width,
        height,
        transform: 'skewX(-14deg)',
        background: 'rgba(32,44,60,0.55)',
        zIndex,
      }}
    >
      <div
        className="h-full relative"
        style={{
          width: `${pct}%`,
          background: fill,
          transition: 'width 0.12s linear',
        }}
      >
        {/* Shine sweep */}
        <div
          className="absolute inset-y-0 w-8 opacity-40"
          style={{
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent)',
            animation: 'hudShine 2.4s ease-in-out infinite',
          }}
        />
      </div>
    </div>
  );
}

