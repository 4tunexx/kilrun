'use client';

import { memo } from 'react';

export type ImpactKind = 'heavy' | 'kill' | 'hurt';

const COLORS: Record<ImpactKind, [string, string]> = {
  heavy: ['#ffffff', '#0b0a10'],
  kill: ['#ffffff', '#0b0a10'],
  hurt: ['#ff2442', '#1a0308'],
};

/** Thin wedges pointing at the middle, like the focus lines round a manga blow. */
function wedges(count: number, seed: number, reach: number): string[] {
  const noise = (n: number) => Math.abs((Math.sin((n + seed) * 78.233) * 43758.5453) % 1);
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + noise(i) * 0.9) / count) * Math.PI * 2;
    const half = 0.008 + noise(i + 50) * 0.022;
    const tip = reach + noise(i + 100) * 22;
    const at = (angle: number, r: number) => `${(50 + Math.cos(angle) * r).toFixed(2)},${(50 + Math.sin(angle) * r).toFixed(2)}`;
    return `${at(a - half, 85)} ${at(a + half, 85)} ${at(a, tip)}`;
  });
}

// Two drawings swapped back and forth: the hand-drawn shimmer.
const SETS: Record<ImpactKind, [string[], string[]]> = {
  heavy: [wedges(30, 1, 40), wedges(30, 9, 40)],
  kill: [wedges(46, 3, 33), wedges(46, 17, 33)],
  hurt: [wedges(34, 5, 38), wedges(34, 23, 38)],
};

/** Speed lines round the edge of the screen for a heavy hit, a kill, or being hurt. The middle stays clear. */
export const ImpactLines = memo(function ImpactLines({ token, kind, strength = 1 }: { token: number; kind: ImpactKind; strength?: number }) {
  if (token <= 0) return null;
  const ms = kind === 'kill' ? 340 : 230;
  return (
    <svg
      key={token}
      className="impact-lines pointer-events-none absolute inset-0 z-[52] h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
      data-testid="impact-lines"
      style={{ ['--impact' as string]: Math.min(1, strength), animation: `impactFade ${ms}ms ease-out both` }}
    >
      <style>{`
        @keyframes impactFade { 0% { opacity: var(--impact); transform: scale(1.18); } 25% { transform: scale(1); } 60% { opacity: var(--impact); } 100% { opacity: 0; transform: scale(1.06); } }
        @keyframes impactSwap { 0%, 49% { visibility: visible; } 50%, 100% { visibility: hidden; } }
        .impact-lines { transform-origin: 50% 50%; }
        @media (prefers-reduced-motion: reduce) { .impact-lines { display: none; } }
      `}</style>
      {SETS[kind].map((set, n) => (
        <g key={n} style={{ animation: `impactSwap 120ms steps(1) ${n ? -60 : 0}ms infinite` }}>
          {set.map((points, i) => (
            <polygon key={i} points={points} fill={COLORS[kind][i % 3 === 0 ? 1 : 0]} />
          ))}
        </g>
      ))}
    </svg>
  );
});
