'use client';

import { useState } from 'react';
import { ChevronDown, CloudLightning, MapPin, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { MapEditorBrains, MapEditorPlugin } from '../engine/types';
import { ColorField, Slider } from '../look-controls';
import {
  MAX_SMOKE_SPOTS,
  smokeSpots,
  WEATHER_EFFECTS,
  WEATHER_KINDS,
  WEATHER_PRESETS,
  weatherDaylight,
  weatherEffect,
  type WeatherField,
  type WeatherKind,
  type WeatherSettings,
} from '../weather';

function WeatherPanel({ brains }: { brains: MapEditorBrains }) {
  const { env, patchEnv, selected, apiRef } = brains;
  const weather: WeatherSettings = env.weather ?? {};
  const [open, setOpen] = useState<WeatherKind | null>(null);
  const patch = (next: Partial<WeatherSettings>) => patchEnv({ weather: { ...weather, ...next } });
  const setEffect = (kind: WeatherKind, next: Record<string, number | string | boolean>) =>
    patch({ [kind]: { ...weatherEffect(weather, kind), ...next } } as Partial<WeatherSettings>);
  const spots = smokeSpots(weather);

  const addSpot = () => {
    const at = selected?.position ?? apiRef.current?.getViewTarget() ?? [0, 0, 0];
    const spot = [...at.map((v) => Math.round(v * 100) / 100), 1] as [number, number, number, number];
    patch({ spots: [...spots, spot], smoke: { ...weatherEffect(weather, 'smoke'), on: true } });
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-sm">
      <p className="text-[10px] tracking-widest text-white/50 uppercase">Ready-made weather</p>
      <div className="flex flex-wrap gap-1">
        {WEATHER_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="text-[10px] px-2 py-1 rounded border border-white/15 hover:border-cyan-400/50 hover:bg-cyan-500/10"
            onClick={() => patchEnv({ weather: p.id === 'none' ? undefined : { ...p.weather, where: weather.where, spots: weather.spots } })}
          >
            {p.label}
          </button>
        ))}
      </div>
      <label className="block text-xs text-white/60">
        Show the weather in
        <select
          className="mt-1 w-full bg-black/40 border border-white/10 rounded px-2 py-1.5"
          value={weather.where ?? 'both'}
          onChange={(e) => patch({ where: e.target.value as WeatherSettings['where'] })}
        >
          <option value="both">The game and this editor</option>
          <option value="play">The game only (Play Test and matches)</option>
          <option value="editor">This editor only (try things out)</option>
        </select>
      </label>
      <Slider label="Daylight" min={0} max={2} step={0.05} value={weatherDaylight(weather)} onChange={(v) => patch({ daylight: v })} />

      {WEATHER_KINDS.map((kind) => {
        const def = WEATHER_EFFECTS[kind];
        const now = weatherEffect(weather, kind);
        const shown = open === kind;
        return (
          <div key={kind} className={`rounded-lg border ${now.on ? 'border-cyan-400/40 bg-cyan-500/5' : 'border-white/10 bg-black/20'}`}>
            <div className="flex items-center justify-between gap-2 px-2.5 py-2">
              <button type="button" className="flex flex-1 items-center gap-1.5 text-left text-xs font-semibold text-white/90" aria-expanded={shown} onClick={() => setOpen(shown ? null : kind)}>
                <ChevronDown className={`w-3.5 h-3.5 text-white/40 transition-transform ${shown ? 'rotate-180' : ''}`} />
                {def.label}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={now.on}
                aria-label={`${def.label} on`}
                className={`px-2.5 py-0.5 rounded-full text-[11px] ${now.on ? 'bg-cyan-500 text-black' : 'bg-white/10 text-white/50 hover:bg-white/15'}`}
                onClick={() => {
                  setEffect(kind, { on: !now.on });
                  if (!now.on) setOpen(kind);
                }}
              >
                {now.on ? 'On' : 'Off'}
              </button>
            </div>
            {shown && (
              <div className="space-y-2 border-t border-white/10 px-2.5 py-2">
                <p className="text-[10px] text-white/40 leading-snug">{def.hint}</p>
                {(def.fields as readonly WeatherField[]).map((f) =>
                  f.type === 'range' ? (
                    <Slider key={f.key} label={f.label} min={f.min} max={f.max} step={f.step} unit={f.unit} value={now[f.key] as number} onChange={(v) => setEffect(kind, { [f.key]: v, on: true })} />
                  ) : f.type === 'color' ? (
                    <ColorField key={f.key} label={f.label} value={now[f.key] as string} onChange={(v) => setEffect(kind, { [f.key]: v, on: true })} />
                  ) : (
                    <label key={f.key} className="flex items-center justify-between text-xs text-white/60">
                      {f.label}
                      <input type="checkbox" className="h-4 w-4 accent-primary" checked={now[f.key] as boolean} onChange={(e) => setEffect(kind, { [f.key]: e.target.checked })} />
                    </label>
                  )
                )}
                {kind === 'smoke' && (
                  <div className="space-y-1.5 pt-1">
                    <Button size="sm" variant="secondary" className="w-full" disabled={spots.length >= MAX_SMOKE_SPOTS} onClick={addSpot}>
                      <MapPin className="w-4 h-4 mr-1" /> {selected ? 'Release smoke at the selected object' : 'Release smoke where I am looking'}
                    </Button>
                    {spots.map((spot, i) => (
                      <div key={i} className="rounded border border-white/10 p-1.5 space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-white/50 font-mono">
                          <span>
                            {i + 1}: {spot.slice(0, 3).map((v) => v.toFixed(1)).join(', ')}
                          </span>
                          <button type="button" aria-label={`Remove smoke ${i + 1}`} className="text-red-300 hover:text-red-200" onClick={() => patch({ spots: spots.filter((_, j) => j !== i) })}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <Slider
                          label="Size of this one" min={0.2} max={6} step={0.1} unit="x" value={spot[3]}
                          onChange={(v) => patch({ spots: spots.map((s, j) => (j === i ? [s[0], s[1], s[2], v] : s)) })}
                        />
                      </div>
                    ))}
                  </div>
                )}
                {weather[kind] && (
                  <button type="button" className="text-[11px] text-white/50 underline hover:text-white" onClick={() => patch({ [kind]: { on: now.on } } as Partial<WeatherSettings>)}>
                    Back to normal values
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <p className="text-[10px] text-white/35 leading-snug">
        Rain, wind and thunder can be heard in Play Test and matches. Change the clips in the Sound Studio. If a heavy map gets slow while editing, turn on Hide weather in the World tab.
      </p>
    </div>
  );
}

export const weatherPlugin: MapEditorPlugin = {
  id: 'weather',
  slot: 'sidebar',
  label: 'Weather',
  icon: CloudLightning,
  order: 51,
  render: (brains) => <WeatherPanel brains={brains} />,
};
