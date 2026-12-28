'use client';

import React, { useEffect, useState } from 'react';

export type HitMarkerKind = 'player' | 'monster' | 'kill';

const COLOR: Record<HitMarkerKind, string> = {
  player: 'rgba(255,255,255,0.95)',
  monster: 'rgba(255,214,110,0.95)',
  kill: 'rgba(255,70,84,1)',
};

/**
 * Screen-center confirmation when local damage lands. Independent of the
 * aim reticle so hipfire still shows a marker. A kill gets a bigger red one.
 */
export function HitMarker({ token, kind }: { token: number; kind: HitMarkerKind }) {
  const [shown, setShown] = useState(false);
  const kill = kind === 'kill';

  useEffect(() => {
    if (token <= 0) return;
    setShown(true);
    const t = window.setTimeout(() => setShown(false), kill ? 380 : 150);
    return () => window.clearTimeout(t);
  }, [token, kill]);

  if (!shown) return null;

  return (
    <svg
      key={token}
      className="absolute top-1/2 left-1/2 pointer-events-none z-[122]"
      width="44"
      height="44"
      viewBox="0 0 44 44"
      aria-hidden
      style={{ transform: 'translate(-50%, -50%)', overflow: 'visible' }}
    >
      <style>{`
        @keyframes hitMarkPop { from { transform: scale(1.35); } to { transform: scale(1); } }
        @keyframes hitMarkKill { 0% { transform: scale(2.4) rotate(45deg); opacity: 0; } 35% { transform: scale(1.25); opacity: 1; } 70% { opacity: 1; } 100% { transform: scale(1.4); opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .hit-mark { animation: none !important; } }
      `}</style>
      <g
        className="hit-mark"
        fill="none"
        stroke={COLOR[kind]}
        strokeWidth={kill ? 3.6 : 2.2}
        strokeLinecap="square"
        style={{
          transformOrigin: '22px 22px',
          animation: kill ? 'hitMarkKill .38s ease-out both' : 'hitMarkPop .1s ease-out',
          filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.85))',
        }}
      >
        <line x1="8" y1="8" x2="16" y2="16" />
        <line x1="36" y1="8" x2="28" y2="16" />
        <line x1="8" y1="36" x2="16" y2="28" />
        <line x1="36" y1="36" x2="28" y2="28" />
      </g>
    </svg>
  );
}
