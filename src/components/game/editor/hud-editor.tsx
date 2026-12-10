'use client';

/** HUD editor: build the in-game screen by dragging widgets on a preview. */
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Save, Trash2, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { uploadSiteImageFile } from '@/lib/engine/platform-client';
import { packWeaponUrl } from '@shared/weapon-pack';
import { HudItem, HudStyles, hudBox, useHudScale, type CustomHudData } from '../ui/custom-hud';
import {
  HUD_ANIMS,
  HUD_KINDS,
  HUD_PRESETS,
  HUD_STYLES,
  hudElement,
  sanitizeHudSettings,
  type HudElement,
  type HudSettings,
} from '../ui/hud-settings';

/** Pictures kept inside the map file when the upload service is unavailable. */
const INLINE_LIMIT = 200 * 1024;

const field = 'w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white';

export function HudEditor({
  initial,
  onSave,
  onClose,
  toast,
}: {
  initial: unknown;
  onSave: (settings: HudSettings) => void;
  onClose: () => void;
  toast: (options: { title: string; description?: string; variant?: 'destructive' }) => void;
}) {
  const [hud, setHud] = useState<HudSettings>(() => {
    const read = sanitizeHudSettings(initial);
    return read.elements.length ? read : { enabled: true, elements: HUD_PRESETS[0]!.build() };
  });
  const [selectedId, setSelectedId] = useState(hud.elements[0]?.id ?? '');
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(72);
  const stage = useRef<HTMLDivElement>(null);
  const scale = useHudScale(stage);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const selected = hud.elements.find((e) => e.id === selectedId);

  const change = (next: HudSettings) => {
    setHud(next);
    setDirty(true);
  };
  const patch = (id: string, values: Partial<HudElement>) => {
    setHud((h) => ({ ...h, elements: h.elements.map((e) => (e.id === id ? { ...e, ...values } : e)) }));
    setDirty(true);
  };

  const percent = (e: React.PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 };
  };

  const upload = async (id: string, file: File, key: 'image' | 'fillImage') => {
    try {
      patch(id, { [key]: await uploadSiteImageFile(file, 'hud') });
    } catch (error) {
      if (file.size > INLINE_LIMIT) {
        toast({
          title: 'Upload failed',
          description: `${error instanceof Error ? error.message : 'No upload service'}. Pictures under 200 KB can be kept inside the map instead.`,
          variant: 'destructive',
        });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        patch(id, { [key]: String(reader.result) });
        toast({ title: 'Picture stored inside the map' });
      };
      reader.readAsDataURL(file);
    }
  };

  const data: CustomHudData = {
    hp: preview,
    energy: preview,
    weapon: { name: 'Assault Rifle', modelUrl: packWeaponUrl('pack_ar_4', 'hitscan') ?? '', ammo: '30 / 90' },
  };

  const slider = (
    label: string,
    key: 'width' | 'height' | 'x' | 'y' | 'opacity' | 'lowAt',
    min: number,
    max: number,
    step = 1
  ) =>
    selected && (
      <label className="block text-[11px] text-white/70">
        {label}: {Math.round(selected[key] * 100) / 100}
        <input
          type="range"
          className="w-full"
          min={min}
          max={max}
          step={step}
          value={selected[key]}
          onChange={(e) => patch(selected.id, { [key]: Number(e.target.value) })}
        />
      </label>
    );

  const picture = (label: string, key: 'image' | 'fillImage') =>
    selected && (
      <div className="space-y-1">
        <p className="text-[11px] text-white/70">{label}</p>
        <label className="flex cursor-pointer items-center justify-center gap-1 rounded border border-white/15 py-1 text-xs hover:bg-white/10">
          <Upload className="h-3 w-3" /> Upload PNG / JPG / GIF
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(selected.id, file, key);
              e.target.value = '';
            }}
          />
        </label>
        {selected[key] && (
          <button type="button" className="text-[11px] text-rose-300" onClick={() => patch(selected.id, { [key]: '' })}>
            Remove picture
          </button>
        )}
      </div>
    );

  const stat = selected?.kind === 'health' || selected?.kind === 'energy';

  // On the page root, above every viewport toolbar.
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[10050] flex flex-col bg-slate-950 text-white">
      <HudStyles />
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h2 className="text-sm font-black uppercase tracking-widest">HUD Editor</h2>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={hud.enabled} onChange={(e) => change({ ...hud, enabled: e.target.checked })} />
          Use this HUD on the map
        </label>
        <select
          className={`${field} !w-44`}
          value=""
          aria-label="Start from a design"
          onChange={(e) => {
            const preset = HUD_PRESETS.find((p) => p.id === e.target.value);
            if (!preset) return;
            const elements = preset.build();
            change({ enabled: true, elements });
            setSelectedId(elements[0]!.id);
          }}
        >
          <option value="">Start from a design…</option>
          {HUD_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <div className="ml-auto flex gap-2">
          <Button
            size="sm"
            disabled={!dirty}
            onClick={() => {
              onSave(hud);
              setDirty(false);
              toast({ title: 'HUD saved to the map' });
            }}
          >
            <Save className="mr-1 h-3 w-3" /> Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Close HUD editor"
            onClick={() => {
              if (!dirty || window.confirm('Close without saving the HUD?')) onClose();
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <aside className="w-full shrink-0 space-y-1 border-white/10 p-2 md:w-40 md:overflow-y-auto md:border-r">
          <p className="text-[10px] font-bold uppercase text-white/50">Add</p>
          {HUD_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-xs hover:bg-white/10"
              onClick={() => {
                const element = hudElement(k.id);
                change({ ...hud, elements: [...hud.elements, element] });
                setSelectedId(element.id);
              }}
            >
              <Plus className="h-3 w-3" /> {k.label}
            </button>
          ))}
          <p className="pt-2 text-[10px] font-bold uppercase text-white/50">On screen</p>
          {hud.elements.map((e) => (
            <button
              key={e.id}
              type="button"
              className={`block w-full truncate rounded px-2 py-1 text-left text-xs ${e.id === selectedId ? 'bg-amber-500/25' : 'hover:bg-white/10'}`}
              onClick={() => setSelectedId(e.id)}
            >
              {HUD_KINDS.find((k) => k.id === e.kind)?.label} {e.kind === 'text' ? `“${e.text}”` : ''}
            </button>
          ))}
        </aside>

        <main className="min-w-0 flex-1 space-y-2 p-3">
          <div
            ref={stage}
            className="relative aspect-video w-full select-none overflow-hidden rounded-lg border border-white/10 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950"
          >
            {hud.elements.map((el) => (
              <div
                key={el.id}
                style={{ ...hudBox(el, scale), cursor: 'move', touchAction: 'none' }}
                className={el.id === selectedId ? 'outline outline-1 outline-amber-300' : ''}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const at = percent(e);
                  drag.current = { id: el.id, dx: el.x - at.x, dy: el.y - at.y };
                  setSelectedId(el.id);
                }}
                onPointerMove={(e) => {
                  if (drag.current?.id !== el.id) return;
                  const at = percent(e);
                  const snap = (v: number) => Math.min(100, Math.max(0, Math.round(v * 2) / 2));
                  patch(el.id, { x: snap(at.x + drag.current.dx), y: snap(at.y + drag.current.dy) });
                }}
                onPointerUp={() => (drag.current = null)}
              >
                <HudItem el={el} data={data} />
              </div>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-white/70">
            Try values
            <input
              type="range"
              min={0}
              max={100}
              value={preview}
              onChange={(e) => setPreview(Number(e.target.value))}
              className="flex-1"
            />
            {preview}
          </label>
          <p className="text-[11px] text-white/45">Drag widgets on the screen. Save, then Play Test to see it in game.</p>
        </main>

        <aside className="w-full shrink-0 space-y-2 border-white/10 p-3 md:w-56 md:overflow-y-auto md:border-l">
          {!selected && <p className="text-xs text-white/50">Pick a widget.</p>}
          {selected && (
            <>
              {stat && (
                <label className="block text-[11px] text-white/70">
                  Look
                  <select
                    className={field}
                    value={selected.style}
                    onChange={(e) => patch(selected.id, { style: e.target.value as HudElement['style'] })}
                  >
                    {HUD_STYLES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-[11px] text-white/70">
                Animation
                <select
                  className={field}
                  value={selected.anim}
                  onChange={(e) => patch(selected.id, { anim: e.target.value as HudElement['anim'] })}
                >
                  {HUD_ANIMS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
              {(stat || selected.kind === 'text') && (
                <label className="block text-[11px] text-white/70">
                  {stat ? 'Label' : 'Text'}
                  <input className={field} value={selected.text} onChange={(e) => patch(selected.id, { text: e.target.value })} />
                </label>
              )}
              {selected.kind !== 'image' && (
                <div className="flex gap-2 text-[11px] text-white/70">
                  {(
                    [
                      ['Colour', 'color'],
                      ['Colour 2', 'color2'],
                      ['Text', 'textColor'],
                    ] as const
                  ).map(([label, key]) => (
                    <label key={key} className="flex-1">
                      {label}
                      <input
                        type="color"
                        className="h-7 w-full bg-transparent"
                        value={selected[key]}
                        onChange={(e) => patch(selected.id, { [key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
              )}
              {slider('Width', 'width', 20, 800)}
              {slider('Height', 'height', 8, 400)}
              {slider('Across %', 'x', 0, 100, 0.5)}
              {slider('Down %', 'y', 0, 100, 0.5)}
              {slider('Opacity', 'opacity', 0.05, 1, 0.05)}
              {stat && (
                <>
                  <label className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={selected.showValue}
                      onChange={(e) => patch(selected.id, { showValue: e.target.checked })}
                    />
                    Show number
                  </label>
                  {slider('Flash below %', 'lowAt', 0, 100)}
                  {picture('Frame picture (drawn on top)', 'image')}
                  {picture('Fill picture', 'fillImage')}
                </>
              )}
              {selected.kind === 'image' && picture('Picture', 'image')}
              <Button
                size="sm"
                variant="destructive"
                className="w-full"
                onClick={() => {
                  change({ ...hud, elements: hud.elements.filter((e) => e.id !== selected.id) });
                  setSelectedId('');
                }}
              >
                <Trash2 className="mr-1 h-3 w-3" /> Remove widget
              </Button>
            </>
          )}
        </aside>
      </div>
    </div>,
    document.body
  );
}
