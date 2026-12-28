'use client';

import React, { useEffect, useRef } from 'react';
import { EMOTES, MVP_SHOW_MS, type MvpRow } from '@shared/mvp';

export interface MatchBests {
  hits: number;
  combo: number;
  damage: number;
}

const FONT = 'var(--font-space-grotesk), "Oswald", Impact, sans-serif';
const CSS = `
@keyframes mvpSlam { 0% { transform: scale(3) rotate(-14deg); opacity: 0; } 60% { transform: scale(.92) rotate(-4deg); opacity: 1; } 100% { transform: scale(1) rotate(-4deg); } }
@keyframes mvpUp { from { transform: translateY(26px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes mvpBar { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) { .mvp-show * { animation-duration: .01ms !important; animation-delay: 0s !important; } .mvp-show .mvp-bar { animation-duration: ${MVP_SHOW_MS}ms !important; } }`;

export function survivalLabel(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Names, numbers and the emote bar over the MVP stage. Moves on by itself. */
export function MvpShow({ rows, headline, bests, localId, onEmote, onDone }: {
  rows: MvpRow[];
  headline: string;
  bests: MatchBests;
  localId: string | null;
  onEmote: (emote: string) => void;
  onDone: () => void;
}) {
  const done = useRef(onDone);
  done.current = onDone;
  const send = useRef(onEmote);
  send.current = onEmote;
  useEffect(() => {
    const t = window.setTimeout(() => done.current(), MVP_SHOW_MS);
    const key = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const emote = /^Digit[1-8]$/.test(e.code) ? EMOTES[Number(e.code.slice(5)) - 1] : undefined;
      if (emote) send.current(emote);
    };
    window.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', key);
    };
  }, []);
  const star = rows[0];
  if (!star) return null;
  const stats: [string, string | number][] = [
    ['Kills', star.kills],
    ['Damage', star.damage],
    ['Deaths', star.deaths],
    ['Survived', survivalLabel(star.survivedMs)],
  ];
  const mine: [string, string | number][] = [
    ['Best hit combo', bests.hits],
    ['Best kill combo', bests.combo],
    ['Your damage', bests.damage],
  ];
  return (
    <div className="mvp-show pointer-events-none absolute inset-0 z-[290] select-none" style={{ fontFamily: FONT }} data-testid="mvp-show">
      <style>{CSS}</style>
      <div className="absolute left-[5%] top-[11%] max-w-[40vw]">
        <p className="mb-2 text-lg font-bold text-white [text-shadow:0_2px_4px_#000]">{headline}</p>
        <p
          className="text-[clamp(44px,8vw,120px)] font-black italic leading-none text-[#ffd23f]"
          style={{ animation: 'mvpSlam .45s .15s cubic-bezier(.2,.9,.3,1.2) both', WebkitTextStroke: '2px #0b0a10', paintOrder: 'stroke fill', textShadow: '5px 6px 0 #0b0a10' }}
        >
          MVP
        </p>
        <p className="mt-3 truncate text-[clamp(20px,2.6vw,38px)] font-black text-white [text-shadow:2px_3px_0_#0b0a10]" style={{ animation: 'mvpUp .35s .5s both' }}>
          {star.name}
          {star.id === localId ? ' (you!)' : ''}
        </p>
        <div className="mt-3 grid w-max grid-cols-2 gap-x-6 gap-y-1.5" style={{ animation: 'mvpUp .35s .7s both' }}>
          {stats.map(([label, value]) => (
            <Stat key={label} label={label} value={value} />
          ))}
        </div>
      </div>
      <div className="absolute right-[5%] top-[15%] text-right" style={{ animation: 'mvpUp .35s .9s both' }}>
        {mine.map(([label, value]) => (
          <div key={label} className="mb-2">
            <Stat label={label} value={value} />
          </div>
        ))}
      </div>
      <div className="pointer-events-auto absolute inset-x-0 bottom-[4%] flex flex-col items-center gap-3" style={{ animation: 'mvpUp .35s 1.1s both' }}>
        <div className="flex gap-1.5 rounded-xl border-2 border-black bg-black/60 p-1.5">
          {EMOTES.map((e, i) => (
            <button
              key={e}
              type="button"
              aria-label={`Send ${e}`}
              title={`Press ${i + 1}`}
              onClick={() => onEmote(e)}
              className="grid h-11 w-11 place-items-center rounded-lg text-2xl transition hover:-translate-y-1 hover:bg-white/15 active:scale-90"
            >
              {e}
            </button>
          ))}
        </div>
        <button type="button" onClick={onDone} className="relative overflow-hidden rounded-lg border-2 border-black bg-[#ffd23f] px-8 py-2 text-base font-black text-black hover:brightness-110">
          See results
          <span className="mvp-bar absolute inset-x-0 bottom-0 h-1 origin-left bg-black/50" style={{ animation: `mvpBar ${MVP_SHOW_MS}ms linear forwards` }} />
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-2xl font-black leading-none tabular-nums text-white [text-shadow:2px_2px_0_#0b0a10]">{value}</p>
      <p className="text-xs font-bold text-white/75 [text-shadow:0_1px_2px_#000]">{label}</p>
    </div>
  );
}
