'use client';

import { useState } from 'react';
import { ChevronDown, PenTool } from 'lucide-react';
import { cleanCelLook, DEFAULT_CEL_LOOK, type CelLook, type ObjectInk } from '../renderer/cel-shading';

export function Slider({ label, value, min, max, step, unit = '', onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return (
    <label className="block text-xs text-white/60">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="font-mono text-cyan-300">
          {value.toFixed(digits)}
          {unit}
        </span>
      </span>
      <input type="range" aria-label={label} className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-white/60">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-cyan-300">{value}</span>
        <input type="color" aria-label={label} className="h-7 w-12 bg-transparent" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  );
}

const percent = (v: number) => Math.round(v * 100);

const LOOK_PRESETS: { label: string; look: Partial<CelLook> | undefined }[] = [
  { label: 'House style', look: undefined },
  { label: 'Bold comic', look: { outline: 1.8, folds: 1.4, ticks: 1.3 } },
  { label: 'Fine lines', look: { outline: 0.6, outlineOpacity: 0.8, folds: 0.6, ticks: 0.6 } },
  { label: 'Clean toon', look: { folds: 0, ticks: 0 } },
  { label: 'No ink', look: { outline: 0, folds: 0, ticks: 0 } },
];

/** World tab: outlines and shine of the whole map. */
export function MapLookControls({ look, onChange }: { look?: Partial<CelLook>; onChange: (look: Partial<CelLook> | undefined) => void }) {
  const now = cleanCelLook(look);
  const set = (key: keyof CelLook, v: number) => onChange({ ...now, [key]: v });
  return (
    <div className="space-y-2">
      <p className="text-[10px] tracking-widest text-white/50 uppercase pt-1">Cartoon look (whole map)</p>
      <div className="flex flex-wrap gap-1">
        {LOOK_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="text-[10px] px-2 py-1 rounded border border-white/15 hover:border-cyan-400/50 hover:bg-cyan-500/10"
            onClick={() => onChange(p.look)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Slider label="Outline thickness" min={0} max={3} step={0.05} value={now.outline} onChange={(v) => set('outline', v)} />
      <Slider label="Outline visibility" min={0} max={100} step={1} unit="%" value={percent(now.outlineOpacity)} onChange={(v) => set('outlineOpacity', v / 100)} />
      <Slider label="Lines along folds" min={0} max={2} step={0.05} value={now.folds} onChange={(v) => set('folds', v)} />
      <Slider label="Pen ticks in the shade" min={0} max={2} step={0.05} value={now.ticks} onChange={(v) => set('ticks', v)} />
      <Slider label="Shine" min={0} max={3} step={0.05} value={now.shine} onChange={(v) => set('shine', v)} />
      <p className="text-[10px] text-white/35 leading-snug">
        Used in the editor, Play Test and matches. One object can differ: select it and open Outline &amp; shine.
      </p>
    </div>
  );
}

/** Inspector: the selected object's own outline and shine, on top of the map's. */
export function ObjectInkControls({ ink, onChange }: { ink?: Partial<ObjectInk>; onChange: (ink: Partial<ObjectInk> | undefined) => void }) {
  const [open, setOpen] = useState(!!ink);
  const now = cleanCelLook(ink);
  const set = (key: keyof ObjectInk, v: number) => {
    const next = { outline: now.outline, outlineOpacity: now.outlineOpacity, shine: now.shine, [key]: v };
    const plain = (Object.keys(next) as (keyof ObjectInk)[]).every((k) => next[k] === DEFAULT_CEL_LOOK[k]);
    onChange(plain ? undefined : next);
  };
  return (
    <div className="rounded-xl border border-amber-500/25 bg-black/30 p-3 space-y-2">
      <button type="button" className="flex w-full items-center justify-between" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
          <PenTool className={`w-4 h-4 ${ink ? 'text-amber-300' : 'text-white/40'}`} /> Outline &amp; shine
        </span>
        <span className="flex items-center gap-1 text-[10px] text-white/50">
          {ink ? 'Own style' : 'Same as map'}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {open && (
        <>
          <Slider label="Outline thickness" min={0} max={3} step={0.25} unit="x" value={now.outline} onChange={(v) => set('outline', v)} />
          <Slider label="Outline visibility" min={0} max={100} step={5} unit="%" value={percent(now.outlineOpacity)} onChange={(v) => set('outlineOpacity', v / 100)} />
          <Slider label="Shine" min={0} max={3} step={0.05} unit="x" value={now.shine} onChange={(v) => set('shine', v)} />
          {ink && (
            <button type="button" className="text-[11px] text-amber-200 underline" onClick={() => onChange(undefined)}>
              Use the map&apos;s look again
            </button>
          )}
          <p className="text-[10px] text-white/35 leading-snug">1x is the map&apos;s look, set in the World tab. See-through objects have no outline of their own.</p>
        </>
      )}
    </div>
  );
}
