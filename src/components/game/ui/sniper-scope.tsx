'use client';

import React from 'react';

/** The view down a sniper scope: black surround, fine cross, zoom step. */
export const SniperScope: React.FC<{ level: number }> = ({ level }) => (
  <div className="pointer-events-none absolute inset-0 z-[65] overflow-hidden" aria-hidden>
    <div
      className="absolute left-1/2 top-1/2 h-[94vmin] w-[94vmin] max-h-[94%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black"
      style={{ boxShadow: '0 0 0 200vmax #000, inset 0 0 60px 24px rgba(0,0,0,0.75)' }}
    />
    <div className="absolute left-0 right-0 top-1/2 h-px bg-black" />
    <div className="absolute bottom-0 top-0 left-1/2 w-px bg-black" />
    <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
    <span className="absolute left-1/2 top-[62%] translate-x-6 text-[11px] font-bold text-white/70">
      ZOOM {level}
    </span>
  </div>
);
