'use client';

export type HillMessage = {
  limit: number;
  score: { team_a: number; team_b: number };
  points: { id: string; owner: 'team_a' | 'team_b' | null; v: number }[];
};

const TEAM = {
  team_a: { label: 'A', bar: 'bg-sky-400', text: 'text-sky-300' },
  team_b: { label: 'B', bar: 'bg-rose-400', text: 'text-rose-300' },
} as const;

/** Top-centre King of the Hill scoreboard: both teams' points and each zone's capture bar. */
export function HillHud({ hill }: { hill: HillMessage | null }) {
  if (!hill || hill.points.length === 0) return null;
  const limit = hill.limit > 0 ? hill.limit : null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-14 z-[60] -translate-x-1/2 text-white">
      <div className="flex items-center gap-3 border border-white/15 bg-black/60 px-3 py-1 text-sm font-black tabular-nums">
        <span className={TEAM.team_a.text}>A {hill.score.team_a}</span>
        <span className="text-[10px] font-semibold uppercase tracking-widest text-yellow-300">
          Hill{limit ? ` · ${limit}` : ''}
        </span>
        <span className={TEAM.team_b.text}>{hill.score.team_b} B</span>
      </div>
      <div className="mt-1 flex justify-center gap-2">
        {hill.points.map((p, i) => {
          const owner = p.owner ? TEAM[p.owner] : null;
          // v runs -1 (Team B) .. +1 (Team A); the bar grows from the centre.
          const pct = Math.abs(p.v) * 50;
          return (
            <div key={p.id} className="w-24 border border-white/15 bg-black/60 px-1.5 py-1">
              <div className="flex justify-between text-[9px] font-bold uppercase tracking-wide">
                <span className="text-white/60">{hill.points.length > 1 ? `Zone ${i + 1}` : 'Zone'}</span>
                <span className={owner ? owner.text : 'text-white/40'}>{owner ? `Team ${owner.label}` : 'Neutral'}</span>
              </div>
              <div className="relative mt-1 h-1.5 bg-white/10">
                <div className="absolute left-1/2 top-0 h-full w-px bg-white/40" />
                <div
                  className={`absolute top-0 h-full ${p.v >= 0 ? TEAM.team_a.bar : TEAM.team_b.bar}`}
                  style={p.v >= 0 ? { left: '50%', width: `${pct}%` } : { right: '50%', width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
