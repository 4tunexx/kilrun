'use client';

import { useEffect, useState } from 'react';

type Blob = { left: number; top: number; size: number; delay: number };

/** Spit on the camera after an acid hit: blobs that run down the screen and fade. */
export function AcidSplat({ token }: { token: number }) {
  const [blobs, setBlobs] = useState<Blob[]>([]);
  useEffect(() => {
    if (!token) return;
    setBlobs(
      Array.from({ length: 9 }, () => ({
        left: Math.random() * 92,
        top: Math.random() * 55,
        size: 40 + Math.random() * 130,
        delay: Math.random() * 0.25,
      }))
    );
    const t = window.setTimeout(() => setBlobs([]), 3200);
    return () => window.clearTimeout(t);
  }, [token]);
  if (!blobs.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[55] overflow-hidden" aria-hidden>
      <style>{`@keyframes acid-slide{0%{opacity:0;transform:scale(.4)}8%{opacity:.85;transform:scale(1)}100%{opacity:0;transform:translateY(34vh) scale(.85,1.5)}}`}</style>
      {blobs.map((b, i) => (
        <div
          key={`${token}-${i}`}
          className="absolute"
          style={{ left: `${b.left}%`, top: `${b.top}%`, width: b.size, height: b.size, animation: `acid-slide 2.8s cubic-bezier(.4,0,.8,.6) ${b.delay}s both` }}
        >
          <div className="h-full w-full" style={{ borderRadius: '46% 54% 58% 42% / 44% 42% 58% 56%', background: 'radial-gradient(circle at 38% 32%, rgba(220,255,150,.95), rgba(110,200,20,.75) 55%, rgba(50,110,5,.55))' }} />
          {/* Two thinning runs, each ending in a hanging drop. */}
          {[{ x: 30, w: 0.13, len: 0.9 }, { x: 58, w: 0.08, len: 0.5 }].map((d) => (
            <div key={d.x} className="absolute top-[72%]" style={{ left: `${d.x}%`, width: b.size * d.w, height: b.size * d.len }}>
              <div className="h-full w-full bg-gradient-to-b from-lime-500/75 to-lime-500/25" style={{ clipPath: 'polygon(0 0, 100% 0, 68% 100%, 32% 100%)' }} />
              <div className="absolute -bottom-1 left-1/2 w-full -translate-x-1/2 rounded-full bg-lime-400/70" style={{ height: b.size * d.w * 1.3 }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
