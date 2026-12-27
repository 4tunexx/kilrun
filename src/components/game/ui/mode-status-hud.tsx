'use client';

import React from 'react';
import type { NetRoomState } from '../net/types';
import type { KilrunMode } from '@/lib/game-modes';
import { levelLabel } from '@shared/horde-levels';

/** Compact in-match status for Horde waves / Competitive score. */
export const ModeStatusHud: React.FC<{ mode: KilrunMode; room: NetRoomState }> = ({
  mode,
  room,
}) => {
  if (mode === 'horde') {
    return (
      <div className="absolute top-[88px] left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
        <div className="rounded-xl border border-rose-500/40 bg-black/70 px-4 py-2 text-center backdrop-blur">
          <p className="text-[10px] uppercase tracking-widest text-rose-300/80 font-bold">
            Horde
          </p>
          <p className="text-lg font-black text-white tabular-nums">
            {levelLabel(room.wave ?? 0, room.wavesPerLevel || undefined)}
            <span className="text-sm font-bold text-slate-400 ml-2">
              · {room.monstersAlive ?? 0} left · {room.teamKills ?? 0} kills
            </span>
          </p>
        </div>
      </div>
    );
  }
  if (mode === 'battleroyale') {
    return (
      <div className="absolute top-[88px] left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
        <div className="rounded-xl border border-emerald-500/40 bg-black/70 px-4 py-2 text-center backdrop-blur">
          <p className="text-[10px] uppercase tracking-widest text-emerald-300/80 font-bold">Battle Royale</p>
          <p className="text-lg font-black text-white tabular-nums">
            {room.teamsAlive ?? 3}
            <span className="text-sm font-bold text-slate-400 ml-2">teams left</span>
          </p>
        </div>
      </div>
    );
  }
  if (mode === 'competitive') {
    return (
      <div className="absolute top-[88px] left-1/2 -translate-x-1/2 z-[120] pointer-events-none">
        <div className="rounded-xl border border-sky-500/40 bg-black/70 px-4 py-2 text-center backdrop-blur">
          <p className="text-[10px] uppercase tracking-widest text-sky-300/80 font-bold">
            Round {room.roundIndex ?? 0}{room.roundCount ? ` / ${room.roundCount}` : ''}
          </p>
          <p className="text-lg font-black text-white tabular-nums">
            <span className="text-sky-400">{room.scoreA ?? 0}</span>
            <span className="text-slate-500 mx-2">–</span>
            <span className="text-orange-400">{room.scoreB ?? 0}</span>
          </p>
        </div>
      </div>
    );
  }
  return null;
};
