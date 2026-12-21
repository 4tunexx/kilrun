'use client';

import { useEffect, useState } from 'react';

export type CtfMessage = {
  limit: number;
  score: { team_a: number; team_b: number };
  flags: { id: string; team: 'team_a' | 'team_b'; status: 'home' | 'carried' | 'dropped'; x: number; y: number; z: number; carrier: string | null }[];
};
export type CtfEventMessage = { kind: 'pickup' | 'drop' | 'return' | 'capture'; team: 'team_a' | 'team_b'; name: string };

const LABEL = { team_a: 'Team A', team_b: 'Team B' } as const;
const COLOR = { team_a: 'text-sky-300', team_b: 'text-rose-300' } as const;
const STATUS = { home: 'At base', carried: 'Taken', dropped: 'Dropped' } as const;

/** Wording of a flag event; "your flag" is whoever's flag it is, so both teams read it correctly. */
export function ctfEventText(e: CtfEventMessage): string {
  const who = e.name || 'Someone';
  const flag = `${LABEL[e.team]}'s flag`;
  switch (e.kind) {
    case 'pickup': return `${who} took ${flag}`;
    case 'drop': return `${flag} was dropped`;
    case 'return': return `${flag} returned`;
    case 'capture': return `${who} captured ${flag}`;
  }
}

/** Top-centre Capture the Flag scoreboard with each flag's status, plus a short event ticker. */
export function CtfHud({ ctf, event }: { ctf: CtfMessage | null; event: (CtfEventMessage & { token: number }) | null }) {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    if (!event) return;
    setLine(ctfEventText(event));
    const t = window.setTimeout(() => setLine(null), 3500);
    return () => window.clearTimeout(t);
  }, [event]);
  if (!ctf) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-14 z-[60] -translate-x-1/2 text-white">
      <div className="flex items-center gap-3 border border-white/15 bg-black/60 px-3 py-1 text-sm font-black tabular-nums">
        <span className={COLOR.team_a}>A {ctf.score.team_a}</span>
        <span className="text-[10px] font-semibold uppercase tracking-widest text-pink-300">Flags{ctf.limit ? ` · ${ctf.limit}` : ''}</span>
        <span className={COLOR.team_b}>{ctf.score.team_b} B</span>
      </div>
      <div className="mt-1 flex justify-center gap-2">
        {ctf.flags.map((f) => (
          <div key={f.id} className="w-28 border border-white/15 bg-black/60 px-1.5 py-1 text-[9px] font-bold uppercase tracking-wide">
            <span className={COLOR[f.team]}>{LABEL[f.team]} flag</span>{' '}
            <span className={f.status === 'home' ? 'text-white/50' : 'text-amber-300'}>{STATUS[f.status]}</span>
          </div>
        ))}
      </div>
      {line && <div className="mt-1 border border-white/15 bg-black/70 px-2 py-0.5 text-center text-xs font-semibold">{line}</div>}
    </div>
  );
}
