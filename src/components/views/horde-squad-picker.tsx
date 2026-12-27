'use client';

import React from 'react';
import { ArrowLeft, User, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { checkpoints, placeOfLevel } from '@shared/horde-levels';

const SIZES = [
  { size: 1, label: 'Solo', note: 'Just you' },
  { size: 2, label: 'Duo', note: '2 survivors' },
  { size: 3, label: 'Trio', note: '3 survivors' },
  { size: 4, label: 'Squad', note: '4 survivors' },
];

/** Asked before a Horde match: how many survivors to play with. */
export const HordeSquadPicker: React.FC<{
  partySize: number;
  highestLevel: number;
  startLevel: number;
  onStartLevel: (level: number) => void;
  onPick: (size: number) => void;
  onCancel: () => void;
}> = ({ partySize, highestLevel, startLevel, onStartLevel, onPick, onCancel }) => (
  <div className="fixed inset-0 z-[200] bg-[#0a1220] flex items-center justify-center p-4">
    <div className="w-full max-w-lg bg-slate-900/90 border border-white/10 rounded-3xl p-6 sm:p-8 flex flex-col items-center gap-5">
      <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight">Choose your squad</h3>
      {checkpoints(highestLevel).length > 1 && (
        <div className="flex flex-col items-center gap-2 w-full">
          <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Start from</span>
          <div className="flex flex-wrap justify-center gap-2">
            {checkpoints(highestLevel).map((level) => (
              <Button key={level} size="sm" variant={level === startLevel ? 'default' : 'outline'} onClick={() => onStartLevel(level)}>
                Level {level} · {placeOfLevel(level).name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
        {SIZES.map(({ size, label, note }) => {
          const Icon = size === 1 ? User : Users;
          return (
            <button
              key={size}
              type="button"
              disabled={size < partySize}
              onClick={() => onPick(size)}
              className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-slate-800/60 p-4 text-white transition hover:border-rose-500 hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Icon className="w-7 h-7 text-rose-400" />
              <span className="font-black uppercase">{label}</span>
              <span className="text-[11px] text-slate-400">{note}</span>
            </button>
          );
        })}
      </div>
      <p className="text-slate-400 text-sm text-center">
        {partySize > 1
          ? `Your party of ${partySize} joins you. Empty places are filled by other players.`
          : 'Invite friends from the Party panel first, or we find other players.'}{' '}
        Bigger squads face tougher enemies and bosses.
      </p>
      <Button variant="ghost" size="sm" onClick={onCancel}>
        <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
        Back
      </Button>
    </div>
  </div>
);
