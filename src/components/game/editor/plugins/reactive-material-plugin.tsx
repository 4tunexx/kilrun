'use client';

import { Flame } from 'lucide-react';
import { ensureReactive, entityShowsReactive } from '../map-document';
import {
  REACTIVE_KINDS,
  REACTIVE_KIND_ORDER,
  reactiveKindDefaults,
  type ReactiveConfig,
  type ReactiveKind,
} from '@shared/reactive-material';
import type { MapEditorBrains, MapEditorPlugin } from '../engine/types';

interface Field {
  label: string;
  min: number;
  max: number;
  step: number;
  suffix?: string;
}

const FIELDS: Partial<Record<keyof ReactiveConfig, Field>> = {
  health: { label: 'Health', min: 5, max: 500, step: 5 },
  debris: { label: 'Debris pieces', min: 0, max: 40, step: 1 },
  respawnMs: { label: 'Comes back after (0 = never)', min: 0, max: 30000, step: 500, suffix: 'ms' },
  blastRadius: { label: 'Blast radius', min: 1, max: 20, step: 0.5, suffix: 'm' },
  blastDamage: { label: 'Blast damage', min: 0, max: 300, step: 5 },
  blastForce: { label: 'Blast shove', min: 0, max: 40, step: 1 },
  burnMs: { label: 'Burns for', min: 500, max: 20000, step: 250, suffix: 'ms' },
  burnDamage: { label: 'Fire damage / sec', min: 0, max: 60, step: 1 },
  pushForce: { label: 'Shove per hit', min: 0.5, max: 20, step: 0.5 },
  friction: { label: 'Friction (higher stops sooner)', min: 0.5, max: 12, step: 0.5 },
  crumbleDelayMs: { label: 'Falls after', min: 100, max: 4000, step: 50, suffix: 'ms' },
  wobble: { label: 'Wobble', min: 0, max: 1, step: 0.05 },
  shockRadius: { label: 'Zap reach', min: 1, max: 12, step: 0.5, suffix: 'm' },
  shockDamage: { label: 'Zap damage', min: 0, max: 100, step: 1 },
  shockIntervalMs: { label: 'Pause between zaps', min: 300, max: 5000, step: 100, suffix: 'ms' },
  cloudRadius: { label: 'Cloud radius', min: 1, max: 12, step: 0.5, suffix: 'm' },
  cloudDamage: { label: 'Poison damage / sec', min: 0, max: 60, step: 1 },
  cloudMs: { label: 'Cloud lasts', min: 1000, max: 20000, step: 500, suffix: 'ms' },
};

function Slider({ field, value, onChange }: { field: Field; value: number; onChange: (n: number) => void }) {
  return (
    <label className="block text-xs text-white/60">
      {field.label} ({value}
      {field.suffix ?? ''})
      <input
        type="range"
        className="w-full"
        min={field.min}
        max={field.max}
        step={field.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function ReactiveMaterialPanel({ brains }: { brains: MapEditorBrains }) {
  const { selected, patchSelected } = brains;
  if (!selected || !entityShowsReactive(selected)) {
    return (
      <p className="text-[11px] leading-snug text-white/45">
        Select a solid prop to give it a reaction material (breaks, explodes, burns, moves…).
      </p>
    );
  }
  const cfg = ensureReactive(selected);
  const on = !!selected.reactive?.enabled;
  const set = (partial: Partial<ReactiveConfig>) => patchSelected({ reactive: { ...cfg, ...partial } });
  const def = REACTIVE_KINDS[cfg.kind];

  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center gap-2 text-xs text-white/80">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => patchSelected({ reactive: { ...cfg, enabled: e.target.checked } })}
        />
        Reacts when shot or touched
      </label>

      <div className="grid grid-cols-2 gap-1">
        {REACTIVE_KIND_ORDER.map((k: ReactiveKind) => (
          <button
            key={k}
            type="button"
            className={`rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
              cfg.kind === k
                ? 'border-orange-400/60 bg-orange-500/20 text-orange-100'
                : 'border-white/10 bg-white/5 text-white/80 hover:bg-white/10'
            }`}
            onClick={() =>
              patchSelected({
                reactive: { ...reactiveKindDefaults(k), color: cfg.color, intensity: cfg.intensity, enabled: true },
              })
            }
          >
            {REACTIVE_KINDS[k].label}
          </button>
        ))}
      </div>

      <p className="text-[11px] leading-snug text-white/50">{def.blurb}</p>

      {!on ? (
        <p className="text-[11px] leading-snug text-white/40">
          Off — this prop stays a plain solid. Pick a material above to switch it on.
        </p>
      ) : (
        <>
          {def.fields.map((key) => {
            if (key === 'chain') {
              return (
                <label key={key} className="flex items-center gap-2 text-xs text-white/70">
                  <input type="checkbox" checked={cfg.chain} onChange={(e) => set({ chain: e.target.checked })} />
                  Sets off neighbouring props
                </label>
              );
            }
            if (key === 'igniteOnHit') {
              return (
                <label key={key} className="flex items-center gap-2 text-xs text-white/70">
                  <input
                    type="checkbox"
                    checked={cfg.igniteOnHit}
                    onChange={(e) => set({ igniteOnHit: e.target.checked })}
                  />
                  A bullet sets it alight
                </label>
              );
            }
            const field = FIELDS[key];
            if (!field) return null;
            return (
              <Slider
                key={key}
                field={field}
                value={cfg[key] as number}
                onChange={(n) => set({ [key]: n } as Partial<ReactiveConfig>)}
              />
            );
          })}

          <div className="space-y-1 border-t border-white/10 pt-2">
            <p className="text-[10px] uppercase tracking-widest text-white/40">Effects</p>
            <div className="flex items-center gap-2 text-xs text-white/60">
              <span>Tint</span>
              <input
                type="color"
                value={cfg.color || '#ff9a2e'}
                onChange={(e) => set({ color: e.target.value })}
              />
              <button
                type="button"
                className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-white/60 hover:bg-white/10"
                onClick={() => set({ color: '' })}
              >
                stock colour
              </button>
            </div>
            <Slider
              field={{ label: 'Effect strength', min: 0, max: 2.5, step: 0.1 }}
              value={Number(cfg.intensity.toFixed(1))}
              onChange={(intensity) => set({ intensity })}
            />
          </div>
          <button
            type="button"
            className="w-full rounded-lg border border-orange-400/30 bg-orange-500/15 px-2 py-1.5 text-xs font-semibold text-orange-100 hover:bg-orange-500/25"
            onClick={() => brains.apiRef.current?.previewReactive?.()}
          >
            Preview reaction
          </button>
          <p className="text-[10px] leading-snug text-white/40">
            Preview plays it here and puts the prop back. Reactions also run in Play Test and live matches. Shoot it, hit it with a melee weapon, stand on it or blow up a neighbour
            to see it go.
          </p>
        </>
      )}
    </div>
  );
}

export const reactiveMaterialPlugin: MapEditorPlugin = {
  id: 'reactive-material',
  slot: 'inspector',
  label: 'Reaction Material',
  icon: Flame,
  order: 41,
  showWhen: (entity) => entityShowsReactive(entity),
  render: (brains) => <ReactiveMaterialPanel brains={brains} />,
};
