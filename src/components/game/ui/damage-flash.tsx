'use client';

import { useEffect, useRef, useState } from 'react';

/** Red edges when health drops; they stay faintly while badly hurt. */
export function DamageFlash({ health }: { health: number }) {
  const before = useRef(health);
  const [hit, setHit] = useState({ token: 0, strength: 0 });
  useEffect(() => {
    const lost = before.current - health;
    before.current = health;
    if (lost > 0) setHit((h) => ({ token: h.token + 1, strength: Math.min(1, 0.35 + lost / 50) }));
  }, [health]);
  const edges = 'radial-gradient(ellipse at center, transparent 52%, rgba(190,12,24,.75) 100%)';
  return (
    <>
      <style>{`@keyframes hurt-fade{from{opacity:var(--hurt)}to{opacity:0}}`}</style>
      {hit.token > 0 && (
        <div
          key={hit.token}
          className="pointer-events-none absolute inset-0 z-[54] opacity-0"
          style={{ background: edges, ['--hurt' as string]: hit.strength, animation: 'hurt-fade .7s ease-out' }}
          aria-hidden
        />
      )}
      {health > 0 && health <= 25 && (
        <div className="pointer-events-none absolute inset-0 z-[53] animate-pulse opacity-60" style={{ background: edges }} aria-hidden />
      )}
    </>
  );
}
