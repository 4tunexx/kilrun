'use client';

import { formatBindKey } from '@shared/key-bindings';

/** "[E] Open case", shown while something in reach can be used. */
export function InteractPrompt({ label, bind }: { label: string | null; bind: string }) {
  if (!label) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-[62%] z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-black/65 px-3 py-1.5 text-sm font-semibold text-white motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95">
      <kbd className="grid h-6 min-w-6 place-items-center rounded border border-white/50 bg-white/15 px-1.5 font-mono text-xs">{formatBindKey(bind)}</kbd>
      {label}
    </div>
  );
}
