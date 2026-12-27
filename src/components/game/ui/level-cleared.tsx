'use client';

import React, { useEffect } from 'react';

export interface LevelClearedMessage {
  level: number;
  place: string;
  /** Set when the squad moves on to somewhere new. */
  nextPlace: string;
  dark: boolean;
  seconds: number;
}

/** How long the message covers the screen; a change of place happens underneath it. */
const SHOWN_MS = 4500;

/** A level is done: what was cleared and where next, before the shop takes over. */
export const LevelCleared: React.FC<{ msg: LevelClearedMessage; onDone: () => void }> = ({ msg, onDone }) => {
  useEffect(() => {
    const timer = setTimeout(onDone, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [msg, onDone]);

  return (
    <div className="pointer-events-none absolute inset-0 z-[200] flex flex-col items-center justify-center gap-3 bg-black/85 px-4 text-center animate-in fade-in duration-300">
      <span className="text-xs font-bold uppercase tracking-[0.4em] text-white/70">{msg.place}</span>
      <h2 className="text-5xl sm:text-7xl font-black uppercase tracking-tight text-white">Level {msg.level} cleared</h2>
      <div className="h-1 w-40 rounded-full bg-rose-500" />
      {(msg.nextPlace || msg.dark) && (
        <span className="text-xl font-bold text-amber-300">{msg.nextPlace ? `Moving to: ${msg.nextPlace}` : 'The lights go out next level'}</span>
      )}
      <span className="text-sm font-semibold text-white/85">
        Healed and revived. Shop, then level {msg.level + 1} starts.
      </span>
    </div>
  );
};
