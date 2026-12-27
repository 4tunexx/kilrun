'use client';

import React from 'react';
import { Loader2, Play, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const HordeLobbyOverlay: React.FC<{
  playerCount: number;
  /** Survivors this match is looking for. */
  squadSize?: number;
  /** Time left before it starts with whoever is in. */
  searchMs?: number;
  testPlay?: boolean;
  onStartNow?: () => void;
}> = ({ playerCount, squadSize, searchMs = 0, testPlay = false, onStartNow }) => {
  const size = squadSize || 4;
  const connecting = playerCount === 0;
  const waiting = !testPlay && !connecting && playerCount < size;
  const seconds = Math.ceil(searchMs / 1000);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm z-[130]">
      <div className="bg-slate-900/90 border border-rose-700/40 rounded-3xl p-8 sm:p-10 flex flex-col items-center gap-4 shadow-2xl mx-4 max-w-md w-full">
        <Loader2 className="w-12 h-12 text-rose-400 animate-spin" />
        <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight text-center">
          {connecting ? 'Connecting…' : waiting ? 'Finding squad…' : 'Starting…'}
        </h3>
        {!testPlay && !connecting && (
          <div className="flex items-center gap-2 text-slate-300 font-bold">
            <Users className="w-5 h-5" />
            <span className="tabular-nums">
              {playerCount} / {size}
            </span>
          </div>
        )}
        {waiting && seconds > 0 && (
          <p className="text-slate-400 text-sm text-center max-w-xs">
            Starts with whoever is here in <span className="tabular-nums font-bold text-white">{seconds}s</span>.
          </p>
        )}
        {waiting && onStartNow && (
          <Button size="sm" className="font-semibold" onClick={onStartNow}>
            <Play className="w-3.5 h-3.5 mr-1.5" />
            {playerCount === 1 ? 'Play solo now' : 'Start now'}
          </Button>
        )}
        <p className="text-slate-500 text-xs text-center max-w-xs">
          Clear escalating waves. Health floors heal you, revive pads bring teammates back, red zones
          hurt.
        </p>
      </div>
    </div>
  );
};
