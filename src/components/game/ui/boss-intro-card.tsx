'use client';

import type { BossIntroInfo } from '../entities/boss-intro';

/** Letterbox bars and the boss's name slamming in, comic-book style. */
export function BossIntroCard({ intro, wave }: { intro: BossIntroInfo | null; wave: number }) {
  if (!intro) return null;
  const color = `#${intro.color.toString(16).padStart(6, '0')}`;
  return (
    <div className="pointer-events-none absolute inset-0 z-[160] overflow-hidden" data-testid="boss-intro">
      <style>{`
        /* The fight's HUD steps aside for the introduction. */
        *:has(~ [data-testid=boss-intro]):not(canvas):not(:has(canvas)), [data-testid=boss-intro] ~ *:not(:has(canvas)){visibility:hidden}
        @keyframes bar-top{from{transform:translateY(-100%)}to{transform:translateY(0)}}
        @keyframes bar-bottom{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes name-slam{0%{opacity:0;transform:translateX(-60vw) skewX(-24deg)}70%{opacity:1;transform:translateX(14px) skewX(-8deg)}100%{opacity:1;transform:translateX(0) skewX(-8deg)}}
        @keyframes story-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes strip-wipe{from{transform:scaleX(0)}to{transform:scaleX(1)}}
      `}</style>
      <div className="absolute inset-x-0 top-0 h-[13vh] bg-black" style={{ animation: 'bar-top .35s ease-out both' }} />
      <div className="absolute inset-x-0 bottom-0 h-[13vh] bg-black" style={{ animation: 'bar-bottom .35s ease-out both' }} />
      <div className="absolute bottom-[17vh] left-[5vw]" style={{ animation: 'name-slam .55s .45s cubic-bezier(.2,.8,.2,1) both' }}>
        <div className="inline-block border-2 border-black bg-amber-300 px-3 py-0.5 text-sm font-black uppercase tracking-[0.3em] text-black">
          Wave {wave} boss
        </div>
        <div
          className="mt-1 whitespace-nowrap font-black uppercase leading-none text-white"
          style={{
            fontSize: 'clamp(2.75rem, 8vw, 7rem)',
            WebkitTextStroke: '10px #000',
            paintOrder: 'stroke fill',
            textShadow: `8px 8px 0 ${color}`,
          }}
        >
          {intro.name}
        </div>
        <div
          className="mt-2 inline-block origin-left border-2 border-black px-4 py-1 text-lg font-black uppercase italic text-white"
          style={{ background: color, animation: 'strip-wipe .3s 1s ease-out both' }}
        >
          {intro.title}
        </div>
        <div
          className="mt-2 max-w-[min(640px,80vw)] text-base font-bold text-white [text-shadow:0_2px_6px_#000,0_0_2px_#000]"
          style={{ animation: 'story-in .4s 1.4s ease-out both' }}
        >
          {intro.story}
        </div>
      </div>
    </div>
  );
}
