'use client';

import { useRef, useState } from 'react';
import { FPS, keyTimes, snapTime, type EditClip } from './anim-doc';
import { shortBoneName } from './bone-groups';

/** Scrubber plus a dope sheet: one row for all keys, one per selected bone. */
export function Timeline({
  clip,
  time,
  selection,
  onSeek,
  onMoveKey,
}: {
  clip: EditClip;
  time: number;
  selection: string[];
  onSeek: (t: number) => void;
  onMoveKey: (from: number, to: number, bones?: string[]) => void;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ row: string; from: number; to: number } | null>(null);
  const rows = [
    { id: 'all', label: 'All keys', bones: undefined as string[] | undefined },
    ...selection
      .slice(-6)
      .reverse()
      .map((b) => ({ id: b, label: shortBoneName(b), bones: [b] })),
  ];
  const at = (clientX: number) => {
    const rect = areaRef.current!.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return snapTime(k * clip.duration);
  };
  const left = (t: number) => `${(Math.min(t, clip.duration) / clip.duration) * 100}%`;

  return (
    <div className="flex text-[10px] text-white/60 select-none">
      <div className="w-24 shrink-0 pr-1">
        <div className="h-5 text-white/40">{Math.round(time * FPS)}f</div>
        {rows.map((r) => (
          <div key={r.id} className="h-5 truncate leading-5">
            {r.label}
          </div>
        ))}
      </div>
      <div className="flex-1 px-2">
        <div
          ref={areaRef}
          className="relative cursor-ew-resize touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onSeek(at(e.clientX));
          }}
          onPointerMove={(e) => {
            if (!e.buttons) return;
            if (drag) setDrag({ ...drag, to: at(e.clientX) });
            else onSeek(at(e.clientX));
          }}
          onPointerUp={() => {
            if (!drag) return;
            const row = rows.find((r) => r.id === drag.row);
            if (drag.to !== drag.from) onMoveKey(drag.from, drag.to, row?.bones);
            onSeek(drag.to);
            setDrag(null);
          }}
        >
          <div className="relative h-5 border-b border-white/15">
            {Array.from({ length: 11 }, (_, i) => (
              <span key={i} className="absolute top-0 -translate-x-1/2 text-white/35" style={{ left: `${i * 10}%` }}>
                {((clip.duration * i) / 10).toFixed(clip.duration < 3 ? 2 : 1)}
              </span>
            ))}
          </div>
          {rows.map((r) => (
            <div key={r.id} className="relative h-5 border-b border-white/5">
              {keyTimes(clip, r.bones).map((t) => {
                const shown = drag && drag.row === r.id && drag.from === t ? drag.to : t;
                return (
                  <span
                    key={t}
                    title={`${t.toFixed(2)}s · drag to retime`}
                    className={`absolute top-1.5 h-2 w-2 -translate-x-1/2 rotate-45 cursor-grab ${
                      Math.abs(t - time) < 0.02 ? 'bg-amber-300' : 'bg-sky-300/80'
                    }`}
                    style={{ left: left(shown) }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      areaRef.current!.setPointerCapture(e.pointerId);
                      setDrag({ row: r.id, from: t, to: t });
                    }}
                  />
                );
              })}
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 w-px bg-red-400" style={{ left: left(time) }} />
        </div>
      </div>
    </div>
  );
}
