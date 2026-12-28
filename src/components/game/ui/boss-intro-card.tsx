'use client';

import { useEffect } from 'react';
import { BARS_AT, LAND_AT, SLIDE_AT, type BossIntroInfo } from '../entities/boss-intro';
import { playSound } from '../effects/soundboard';

/** Bars close, the boss lands, its name is slammed onto the poster letter by letter, then it all rewinds. */
export function BossIntroCard({ intro, wave }: { intro: BossIntroInfo | null; wave: number }) {
  useEffect(() => {
    if (!intro) return;
    const timers = [
      setTimeout(() => playSound('boss_land'), LAND_AT * 1000),
      setTimeout(() => playSound('boss_roar'), SLIDE_AT * 1000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [intro]);
  if (!intro) return null;
  const color = `#${intro.color.toString(16).padStart(6, '0')}`;
  const out = intro.seconds - 1.2;
  const letters = [...intro.name];
  const nameAt = SLIDE_AT + 0.25;
  const inOut = (name: string, at: number, leaveAt: number, length = 0.4) =>
    `${name}-in ${length}s ${at}s cubic-bezier(.2,.9,.25,1.25) both, ${name}-out .3s ${leaveAt}s ease-in forwards`;
  return (
    <div className="pointer-events-none absolute inset-0 z-[160] overflow-hidden" data-testid="boss-intro">
      <style>{`
        /* The fight's HUD steps aside for the introduction. */
        *:has(~ [data-testid=boss-intro]):not(canvas):not(:has(canvas)), [data-testid=boss-intro] ~ *, [data-testid=boss-intro] ~ * *{visibility:hidden!important}
        @keyframes top-in{from{transform:translateY(-100%)}to{transform:none}}
        @keyframes top-out{to{transform:translateY(-100%)}}
        @keyframes bottom-in{from{transform:translateY(100%)}to{transform:none}}
        @keyframes bottom-out{to{transform:translateY(100%)}}
        @keyframes tag-in{from{opacity:0;transform:translateX(-50vw)}to{opacity:1;transform:none}}
        @keyframes tag-out{to{opacity:0;transform:translateX(-50vw)}}
        @keyframes letter-in{from{opacity:0;transform:rotate(-12deg) scale(3)}to{opacity:1;transform:none}}
        @keyframes flash-in{from{opacity:.9}to{opacity:0}}
        @keyframes letter-out{to{opacity:0;transform:translateY(90px) rotate(-10deg) scale(.6)}}
        @keyframes alert-in{0%{opacity:0;transform:scale(2.4)}25%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0;transform:scale(.9)}}
      `}</style>
      {/* The first beat: it has arrived. */}
      <div
        className="absolute inset-x-0 top-[16vh] text-center text-5xl font-black uppercase italic text-white"
        style={{ animation: `alert-in ${SLIDE_AT}s ease-out both`, WebkitTextStroke: '8px #000', paintOrder: 'stroke fill', textShadow: `0 0 30px ${color}` }}
      >
        It&rsquo;s here!
      </div>
      {/* The hit of the freeze frame. */}
      <div className="absolute inset-0 bg-white" style={{ animation: `flash-in .35s ${SLIDE_AT}s ease-out`, opacity: 0 }} />
      <div className="absolute inset-x-0 top-0 h-[7vh] bg-black" style={{ animation: inOut('top', BARS_AT, out + 0.55, 0.3) }} />
      <div className="absolute inset-x-0 bottom-0 h-[7vh] bg-black" style={{ animation: inOut('bottom', BARS_AT, out + 0.55, 0.3) }} />
      <div className="absolute left-[5vw] top-[34vh] origin-left -rotate-[4deg]">
        <div style={{ animation: inOut('tag', SLIDE_AT, out + 0.25) }}>
          <span className="inline-block -skew-x-6 border-2 border-black bg-amber-300 px-3 py-0.5 text-sm font-black uppercase tracking-[0.3em] text-black">
            Wave {wave} boss
          </span>
        </div>
        <div
          className="mt-1 -skew-x-6 whitespace-nowrap font-black uppercase leading-none text-white"
          style={{ fontSize: `min(7rem, ${Math.min(8, 80 / Math.max(1, letters.length))}vw)` }}
          aria-label={intro.name}
        >
          {letters.map((letter, i) => (
            <span
              key={i}
              className="inline-block"
              style={{
                WebkitTextStroke: '10px #000',
                paintOrder: 'stroke fill',
                textShadow: `8px 8px 0 ${color}`,
                // Out in reverse order: last letter leaves first.
                animation: inOut('letter', nameAt + i * 0.055, out + (letters.length - 1 - i) * 0.02),
              }}
            >
              {letter === ' ' ? '\u00a0' : letter}
            </span>
          ))}
        </div>
        <div style={{ animation: inOut('tag', nameAt + 0.6, out + 0.1) }}>
          <span className="mt-2 inline-block -skew-x-6 border-2 border-black px-4 py-1 text-lg font-black uppercase italic text-white" style={{ background: color }}>
            {intro.title}
          </span>
        </div>
        <div
          className="mt-2 max-w-[min(640px,80vw)] text-base font-bold text-white [text-shadow:0_2px_6px_#000,0_0_2px_#000]"
          style={{ animation: inOut('tag', nameAt + 0.9, out) }}
        >
          {intro.story}
        </div>
      </div>
    </div>
  );
}
