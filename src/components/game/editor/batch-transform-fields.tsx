'use client';

import { sharedValue, type Axis, type TransformKey } from './batch-edit';
import type { EditorEntity } from './map-document';

const AXES: [Axis, string][] = [
  [0, 'X'],
  [1, 'Y'],
  [2, 'Z'],
];

/** Position / rotation / scale of the whole selection; Enter applies. */
export function BatchTransformFields({
  entities,
  onApply,
}: {
  entities: EditorEntity[];
  onApply: (key: TransformKey, axis: Axis, text: string) => void;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-cyan-200/80">
        All {entities.length} selected
      </p>
      {(['position', 'rotation', 'scale'] as const).map((key) => (
        <div key={key}>
          <p className="mb-0.5 text-[10px] uppercase text-white/50">{key}</p>
          <div className="grid grid-cols-3 gap-1">
            {AXES.map(([axis, name]) => {
              const shared = sharedValue(entities, key, axis);
              const shown = shared === null ? '' : String(Number(shared.toFixed(2)));
              return (
                <input
                  // Remounts with the new value after every change.
                  key={`${name}:${shown}:${entities.map((e) => e[key][axis]).join()}`}
                  aria-label={`${key} ${name} for all selected`}
                  inputMode="decimal"
                  defaultValue={shown}
                  placeholder={`${name} mixed`}
                  className="min-w-0 rounded border border-white/10 bg-black/40 px-1 py-0.5 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      e.currentTarget.value = shown;
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={(e) => {
                    const text = e.currentTarget.value.trim();
                    if (!text || text === shown) return;
                    e.currentTarget.value = shown;
                    onApply(key, axis, text);
                  }}
                />
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-[10px] leading-snug text-white/45">
        Type a number to set it on all, or +=2, -=2, *=2, /=2 to change each one.
      </p>
    </div>
  );
}
