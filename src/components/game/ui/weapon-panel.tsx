'use client';

import React from 'react';
import { Hand } from 'lucide-react';
import { WeaponIcon } from './weapon-icon';

/** Bottom-right readout of what is in hand: picture, name and bullets. */
export const WeaponPanel: React.FC<{
  name: string;
  modelUrl: string;
  textureUrl?: string;
  /** "12 / 48", "RELOADING…", or empty for a blade. */
  ammo: string;
  hint?: string;
  className?: string;
  onClick?: () => void;
}> = ({ name, modelUrl, textureUrl, ammo, hint, className = '', onClick }) => {
  const [mag, reserve] = ammo.split(' / ');
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      className={`w-56 rounded-2xl border border-white/10 bg-slate-950/45 px-3 py-2 text-right backdrop-blur-[2px] ${
        onClick ? 'cursor-pointer hover:border-amber-400/50' : 'pointer-events-none'
      } ${className}`}
    >
      {modelUrl ? (
        <WeaponIcon
          modelUrl={modelUrl}
          textureUrl={textureUrl}
          className="h-16 w-full object-contain opacity-80 brightness-[2.4] drop-shadow-[0_0_6px_rgba(255,255,255,0.25)]"
        />
      ) : (
        <Hand className="mb-1 ml-auto h-12 w-12 text-white/70" aria-hidden />
      )}
      <p className="truncate text-[10px] font-bold uppercase tracking-[0.18em] text-sky-100/70">{name}</p>
      {mag && reserve !== undefined ? (
        <p className="tabular-nums leading-none">
          <span className="text-3xl font-black text-amber-200">{mag}</span>
          <span className="ml-1 text-sm font-bold text-white/50">/ {reserve}</span>
        </p>
      ) : (
        <p className="text-sm font-black text-amber-200">{ammo || 'READY'}</p>
      )}
      {hint && <p className="mt-1 text-[9px] font-medium text-white/45">{hint}</p>}
    </div>
  );
};
