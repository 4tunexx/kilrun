'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { type ComboTracker, HIT_WINDOW_MS, KILL_WINDOW_MS } from '../effects/combo-tracker';
import { comboTier } from '../effects/kill-streak-tiers';
import { survivalLabel } from './mvp-show';

const FONT = 'var(--font-space-grotesk), "Oswald", Impact, sans-serif';
const SINGLE_KILL_MS = 1500;

/** True until `ms` after `token` last changed. */
function useAlive(token: number, ms: number): boolean {
  const [ended, setEnded] = useState(0);
  useEffect(() => {
    if (!token) return;
    const t = window.setTimeout(() => setEnded(token), ms);
    return () => window.clearTimeout(t);
  }, [token, ms]);
  return token > 0 && ended !== token;
}

const CSS = `
@keyframes comboLetter {
  0% { transform: translateY(-14px) scale(2.6) rotate(var(--tilt)); opacity: 0; filter: blur(6px); }
  55% { transform: translateY(0) scale(.92) rotate(0); opacity: 1; filter: blur(0); }
  75% { transform: scale(1.08); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes comboRing { from { transform: translate(-50%,-50%) scale(.3); opacity: .9; } to { transform: translate(-50%,-50%) scale(1.5); opacity: 0; } }
@keyframes comboStreaks { from { transform: scaleX(.1); opacity: 1; } to { transform: scaleX(1); opacity: 0; } }
@keyframes comboEdge { 0% { opacity: 0; } 15% { opacity: 1; } 100% { opacity: 0; } }
@keyframes comboTimer { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@keyframes comboPop { 0% { transform: scale(1.7); } 100% { transform: scale(1); } }
@keyframes comboRise { from { transform: translateY(10px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
@keyframes comboLeave { 0%, 82% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .combo-fx, .combo-fx * { animation-duration: .01ms !important; animation-delay: 0s !important; }
  .combo-burst { display: none !important; }
  .combo-fx .combo-timer { animation-duration: var(--window) !important; }
  .combo-fx.combo-leave { animation: none !important; }
}`;

/** Kill combo banner over the action, and the running hit counter beside the crosshair. */
export const ComboHud: React.FC<{ tracker: ComboTracker }> = ({ tracker }) => {
  const s = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
  const tier = comboTier(s.combo);
  const killMs = tier ? KILL_WINDOW_MS : SINGLE_KILL_MS;
  const killAlive = useAlive(s.killToken, killMs) && s.combo > 0;
  const hitAlive = useAlive(s.hitToken, HIT_WINDOW_MS);

  return (
    <>
      <style>{CSS}</style>
      {killAlive && <KillBanner key={s.killToken} {...s} label={tier?.label} color={tier?.color} ms={killMs} />}
      {hitAlive && s.hits >= 2 && (
        <div
          className="combo-fx pointer-events-none absolute left-[calc(50%+84px)] top-[calc(50%+34px)] z-[123] select-none"
          style={{ fontFamily: FONT, textShadow: '0 2px 4px rgba(0,0,0,.9)' }}
        >
          <div key={s.hitToken} className="flex origin-left items-baseline gap-1.5" style={{ animation: 'comboPop .16s ease-out' }}>
            <span
              className="inline-block font-black italic leading-none"
              style={{ color: hitColor(s.hits), fontSize: Math.min(58, 28 + s.hits * 1.6), rotate: `${(s.hits % 2 ? -1 : 1) * Math.min(9, s.hits * 0.7)}deg`, WebkitTextStroke: '1px #0b0a10' }}
            >
              {s.hits}
            </span>
            <span className="text-xs font-black uppercase italic tracking-wider text-white">Hits</span>
          </div>
          {hitWord(s.hits) && (
            <div className="text-sm font-black italic leading-none" style={{ color: hitColor(s.hits) }}>{hitWord(s.hits)}</div>
          )}
          <div className="mt-0.5 text-[11px] font-bold tabular-nums text-white/75">{s.damage} dmg</div>
          <TimerBar key={`t${s.hitToken}`} color={hitColor(s.hits)} ms={HIT_WINDOW_MS} className="mt-1 w-16" />
        </div>
      )}
    </>
  );
};

/** This match so far: damage done, best combos and time alive since the last death. */
export function MatchTally({ tracker, alive }: { tracker: ComboTracker; alive: boolean }) {
  useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, tracker.getSnapshot);
  const [since, setSince] = useState(() => Date.now());
  const [, tick] = useState(0);
  useEffect(() => {
    if (!alive) return;
    setSince(Date.now());
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [alive]);
  const best = tracker.getBests();
  const rows: [string, string][] = [
    ['Damage', String(best.damage)],
    ['Best hits', `×${best.hits}`],
    ['Best kills', `×${best.combo}`],
    ['Alive', alive ? survivalLabel(Date.now() - since) : '–'],
  ];
  return (
    <dl className="grid w-max grid-cols-[auto_auto] gap-x-3 rounded border border-white/10 bg-black/45 px-2 py-1 text-[11px] font-bold leading-snug">
      {rows.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="text-white/65">{label}</dt>
          <dd className="text-right tabular-nums text-white">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function hitColor(hits: number): string {
  return hits >= 20 ? '#ff4d5e' : hits >= 12 ? '#ff9a3d' : hits >= 6 ? '#ffe066' : '#ffffff';
}

function hitWord(hits: number): string {
  return hits >= 30 ? 'Untouchable!' : hits >= 20 ? 'Brutal!' : hits >= 12 ? 'Savage!' : hits >= 6 ? 'Nice!' : '';
}

function TimerBar({ color, ms, className }: { color: string; ms: number; className: string }) {
  return (
    <div className={`h-[3px] overflow-hidden rounded-full bg-black/50 ${className}`}>
      <div
        className="combo-timer h-full origin-left rounded-full"
        style={{ background: color, animation: `comboTimer ${ms}ms linear forwards`, '--window': `${ms}ms` } as React.CSSProperties}
      />
    </div>
  );
}

function KillBanner({
  label, color = '#ffffff', combo, victim, milestone, ms,
}: {
  label?: string;
  color?: string;
  combo: number;
  victim: string;
  milestone: { label: string; color: string } | null;
  ms: number;
}) {
  const power = Math.min(5, combo - 1);
  return (
    <>
      {label && (
        <div
          className="combo-burst pointer-events-none absolute inset-0 z-[120]"
          style={{ boxShadow: `inset 0 0 ${70 + power * 26}px ${color}66`, animation: 'comboEdge .6s ease-out forwards' }}
        />
      )}
      <div
        className="combo-fx combo-leave pointer-events-none absolute left-1/2 top-[19%] z-[160] flex -translate-x-1/2 select-none flex-col items-center"
        style={{ fontFamily: FONT, animation: `comboLeave ${ms}ms linear forwards` }}
      >
        {label && (
          <div className="relative">
            <span
              className="combo-burst absolute left-1/2 top-1/2 h-44 w-44 rounded-full border-4"
              style={{ borderColor: color, animation: 'comboRing .5s ease-out forwards' }}
            />
            <span
              className="combo-burst absolute -inset-x-24 top-1/2 h-[3px]"
              style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)`, animation: 'comboStreaks .45s ease-out forwards' }}
            />
            <p
              aria-label={label}
              className="relative flex whitespace-nowrap font-black uppercase italic leading-none tracking-wide"
              style={{ fontSize: `clamp(26px, ${3 + power * 0.35}vw, ${46 + power * 6}px)`, color, textShadow: `0 3px 6px rgba(0,0,0,.9), 0 0 22px ${color}99` }}
            >
              {Array.from(label).map((ch, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="inline-block whitespace-pre"
                  style={{ '--tilt': `${i % 2 ? 14 : -14}deg`, animation: `comboLetter .3s ${i * 18}ms cubic-bezier(.2,.9,.3,1.2) both` } as React.CSSProperties}
                >
                  {ch}
                </span>
              ))}
              <span className="ml-3 inline-block text-white" style={{ animation: 'comboLetter .3s .22s both' }}>
                ×{combo}
              </span>
            </p>
          </div>
        )}
        {label && <TimerBar color={color} ms={ms} className="mt-2 w-44" />}
        {milestone && (
          <p
            className="mt-2 text-lg font-black uppercase tracking-[0.2em]"
            style={{ color: milestone.color, textShadow: `0 2px 4px rgba(0,0,0,.9), 0 0 14px ${milestone.color}88`, animation: 'comboRise .25s .1s ease-out both' }}
          >
            {milestone.label}
          </p>
        )}
        <p className="mt-1.5 text-sm font-bold text-white" style={{ textShadow: '0 1px 3px rgba(0,0,0,.95)', animation: 'comboRise .2s ease-out both' }}>
          <span className="text-white/60">Eliminated</span> {victim}
        </p>
      </div>
    </>
  );
}
