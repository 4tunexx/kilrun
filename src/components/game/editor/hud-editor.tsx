'use client';

/** HUD editor: build the in-game screen by dragging widgets on a preview. */
import { confirmDialog } from '@/components/ui/ask-dialog';
import React, { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Grid3x3,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { uploadSiteImageFile } from '@/lib/engine/platform-client';
import { packWeaponUrl } from '@shared/weapon-pack';
import { HudItem, HudStyles, defaultHudHints, hudBox, useHudScale } from '../ui/custom-hud';
import {
  HUD_ANIMS,
  HUD_FONTS,
  HUD_ICONS,
  HUD_KINDS,
  HUD_PRESETS,
  HUD_STYLES,
  hudElement,
  sanitizeHudSettings,
  type CustomHudData,
  type HudElement,
  type HudElementKind,
  type HudSettings,
} from '../ui/hud-settings';

/** Pictures kept inside the map file when the upload service is unavailable. */
const INLINE_LIMIT = 200 * 1024;
const HISTORY_LIMIT = 80;

const field = 'w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white';

const PREVIEW_WEAPONS: { label: string; id: string; kind: 'hitscan' | 'melee'; ammo: string }[] = [
  { label: 'Assault rifle', id: 'pack_ar_4', kind: 'hitscan', ammo: '30 / 90' },
  { label: 'Pistol', id: 'pack_pistol_3', kind: 'hitscan', ammo: '12 / 48' },
  { label: 'Sniper', id: 'pack_sniper_5', kind: 'hitscan', ammo: '5 / 20' },
  { label: 'Revolver', id: 'pack_revolver_1', kind: 'hitscan', ammo: '6 / 36' },
  { label: 'Hands', id: '', kind: 'melee', ammo: '' },
];

const ASPECTS = [
  { label: '16:9', ratio: 16 / 9 },
  { label: '21:9', ratio: 21 / 9 },
  { label: '16:10', ratio: 16 / 10 },
  { label: '4:3', ratio: 4 / 3 },
];

const kindLabel = (el: HudElement) => {
  const base = HUD_KINDS.find((k) => k.id === el.kind)?.label ?? el.kind;
  return el.kind === 'text' ? `${base} “${el.text}”` : base;
};

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-[11px] text-white/70">
      {label}: {Math.round(value * 100) / 100}
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1 text-xs">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="block text-[11px] text-white/70">
      {label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <p className="border-t border-white/10 pt-2 text-[10px] font-bold uppercase tracking-wider text-white/45">{children}</p>
);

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
  const [hp, setHp] = useState(72);
  const [energy, setEnergy] = useState(64);
  const [weaponIndex, setWeaponIndex] = useState(0);
  const [grid, setGrid] = useState(true);
  const [guides, setGuides] = useState(true);
  const [aspect, setAspect] = useState(0);
  const [io, setIo] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scale = useHudScale(stage);
  const drag = useRef<
    | { mode: 'move'; id: string; dx: number; dy: number }
    | { mode: 'size'; id: string; px: number; py: number; w: number; h: number }
    | null
  >(null);
  const past = useRef<HudSettings[]>([]);
  const future = useRef<HudSettings[]>([]);
  const lastKey = useRef({ key: '', at: 0 });
  const live = useRef(hud);
  live.current = hud;
  const selected = hud.elements.find((e) => e.id === selectedId);

  /** Every change goes through here so it can be undone; a drag or a slider counts as one. */
  const commit = useCallback((next: HudSettings, key = '') => {
    const now = Date.now();
    const joined = key && lastKey.current.key === key && now - lastKey.current.at < 700;
    if (!joined) {
      past.current.push(live.current);
      if (past.current.length > HISTORY_LIMIT) past.current.shift();
      future.current = [];
    }
    lastKey.current = { key, at: now };
    live.current = next;
    setHud(next);
    setDirty(true);
  }, []);

  const patch = (id: string, values: Partial<HudElement>) =>
    commit(
      { ...live.current, elements: live.current.elements.map((e) => (e.id === id ? { ...e, ...values } : e)) },
      `${id}:${Object.keys(values).join(',')}`
    );

  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(live.current);
    live.current = prev;
    setHud(prev);
    setDirty(true);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(live.current);
    live.current = next;
    setHud(next);
    setDirty(true);
  };

  const add = (kind: HudElementKind) => {
    const element = hudElement(kind);
    commit({ ...live.current, elements: [...live.current.elements, element] });
    setSelectedId(element.id);
  };
  const remove = (id: string) => {
    commit({ ...live.current, elements: live.current.elements.filter((e) => e.id !== id) });
    if (selectedId === id) setSelectedId('');
  };
  const duplicate = (id: string) => {
    const source = live.current.elements.find((e) => e.id === id);
    if (!source) return;
    const copy = { ...hudElement(source.kind), ...source, id: hudElement(source.kind).id, x: Math.min(100, source.x + 2), y: Math.min(100, source.y + 2) };
    commit({ ...live.current, elements: [...live.current.elements, copy] });
    setSelectedId(copy.id);
  };
  const reorder = (id: string, by: number) => {
    const list = [...live.current.elements];
    const from = list.findIndex((e) => e.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to]!, list[from]!];
    commit({ ...live.current, elements: list });
  };

  const percent = (e: React.PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 };
  };
  const step = grid ? 2.5 : 0.5;
  const snap = (v: number) => Math.min(100, Math.max(0, Math.round(v / step) * step));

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

  const sampleWeapon = PREVIEW_WEAPONS[weaponIndex]!;
  const data: CustomHudData = {
    hp,
    energy,
    level: 3,
    levelPercent: 72,
    username: 'You',
    roleLabel: 'RUNNER',
    timeLabel: '2:33',
    aliveLabel: 'RUNNERS LEFT: 1',
    credits: 250,
    course: 38,
    hints: defaultHudHints(),
    weapon: {
      name: sampleWeapon.id ? sampleWeapon.label : 'Hands',
      modelUrl: sampleWeapon.id ? packWeaponUrl(sampleWeapon.id, sampleWeapon.kind) : '',
      ammo: sampleWeapon.ammo,
      reloadKey: 'R',
    },
  };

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

  const colourInput = (label: string, key: 'color' | 'color2' | 'textColor' | 'borderColor' | 'bg') =>
    selected && (
      <label className="flex-1 text-[11px] text-white/70">
        {label}
        <input
          type="color"
          className="h-7 w-full bg-transparent"
          value={selected[key] || '#000000'}
          onChange={(e) => patch(selected.id, { [key]: e.target.value })}
        />
      </label>
    );

  const kind = selected?.kind;
  const stat = kind === 'health' || kind === 'energy';
  const hasText = kind === 'text' || kind === 'level' || kind === 'hints' || kind === 'weapon' || kind === 'timer';

  // On the page root, above every viewport toolbar.
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[10050] flex flex-col bg-slate-950 text-white">
      <HudStyles />
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <h2 className="text-sm font-black uppercase tracking-widest">HUD Editor</h2>
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={hud.enabled}
            onChange={(e) => commit({ ...live.current, enabled: e.target.checked })}
          />
          Use this HUD on the map
        </label>
        <select
          className={`${field} !w-52`}
          value=""
          aria-label="Start from a design"
          onChange={(e) => {
            const preset = HUD_PRESETS.find((p) => p.id === e.target.value);
            if (!preset) return;
            const elements = preset.build();
            commit({ enabled: true, elements });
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
        <Button size="sm" variant="ghost" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo}>
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="ghost" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={redo}>
          <Redo2 className="h-4 w-4" />
        </Button>
        <Button
          size="sm"
          variant={grid ? 'secondary' : 'ghost'}
          title="Snap to a grid"
          aria-label="Grid"
          onClick={() => setGrid((g) => !g)}
        >
          <Grid3x3 className="h-4 w-4" />
        </Button>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
          Guides
        </label>
        <select
          className={`${field} !w-20`}
          value={aspect}
          aria-label="Screen shape"
          onChange={(e) => setAspect(Number(e.target.value))}
        >
          {ASPECTS.map((a, i) => (
            <option key={a.label} value={i}>
              {a.label}
            </option>
          ))}
        </select>
        <Button size="sm" variant="ghost" onClick={() => setIo(JSON.stringify(live.current, null, 2))}>
          <Download className="mr-1 h-3 w-3" /> Import / export
        </Button>
        <div className="ml-auto flex gap-2">
          <Button
            size="sm"
            disabled={!dirty}
            onClick={() => {
              onSave(live.current);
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
            onClick={async () => {
              if (!dirty || (await confirmDialog('Close without saving the HUD?'))) onClose();
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <aside className="w-full shrink-0 space-y-1 border-white/10 p-2 md:w-52 md:overflow-y-auto md:border-r">
          <p className="text-[10px] font-bold uppercase text-white/50">Add</p>
          {HUD_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-xs hover:bg-white/10"
              onClick={() => add(k.id)}
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>
                {k.label}
                <span className="block text-[10px] text-white/40">{k.note}</span>
              </span>
            </button>
          ))}
          <p className="pt-2 text-[10px] font-bold uppercase text-white/50">Layers (top is in front)</p>
          {[...hud.elements].reverse().map((e) => (
            <div
              key={e.id}
              className={`flex items-center gap-0.5 rounded pr-1 ${e.id === selectedId ? 'bg-amber-500/25' : 'hover:bg-white/10'}`}
            >
              <button
                type="button"
                className="p-1 text-white/60 hover:text-white"
                aria-label={e.hidden ? 'Show widget' : 'Hide widget'}
                onClick={() => patch(e.id, { hidden: !e.hidden })}
              >
                {e.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              </button>
              <button
                type="button"
                className={`min-w-0 flex-1 truncate py-1 text-left text-xs ${e.hidden ? 'opacity-40' : ''}`}
                onClick={() => setSelectedId(e.id)}
              >
                {kindLabel(e)}
              </button>
              <button type="button" className="p-0.5 text-white/50 hover:text-white" aria-label="Bring forward" onClick={() => reorder(e.id, 1)}>
                <ArrowUp className="h-3 w-3" />
              </button>
              <button type="button" className="p-0.5 text-white/50 hover:text-white" aria-label="Send back" onClick={() => reorder(e.id, -1)}>
                <ArrowDown className="h-3 w-3" />
              </button>
              <button type="button" className="p-0.5 text-white/50 hover:text-white" aria-label="Duplicate" onClick={() => duplicate(e.id)}>
                <Copy className="h-3 w-3" />
              </button>
            </div>
          ))}
        </aside>

        <main className="min-w-0 flex-1 space-y-2 p-3">
          <div
            ref={stage}
            tabIndex={0}
            className="relative w-full select-none overflow-hidden rounded-lg border border-white/10 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 outline-none focus:border-amber-300/50"
            style={{
              aspectRatio: String(ASPECTS[aspect]!.ratio),
              backgroundImage: grid
                ? 'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)'
                : undefined,
              backgroundSize: grid ? '2.5% 2.5%' : undefined,
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
                return;
              }
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                redo();
                return;
              }
              if (!selected) return;
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                duplicate(selected.id);
                return;
              }
              if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                remove(selected.id);
                return;
              }
              const nudge = e.shiftKey ? 2 : 0.5;
              const move: Record<string, [number, number]> = {
                ArrowLeft: [-nudge, 0],
                ArrowRight: [nudge, 0],
                ArrowUp: [0, -nudge],
                ArrowDown: [0, nudge],
              };
              const m = move[e.key];
              if (m) {
                e.preventDefault();
                patch(selected.id, {
                  x: Math.min(100, Math.max(0, selected.x + m[0])),
                  y: Math.min(100, Math.max(0, selected.y + m[1])),
                });
              }
            }}
          >
            {guides && (
              <>
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-cyan-400/25" />
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-cyan-400/25" />
                <div className="pointer-events-none absolute inset-[4%] rounded border border-dashed border-white/15" />
              </>
            )}
            {hud.elements.map((el) => (
              <div
                key={el.id}
                style={{ ...hudBox(el, scale), cursor: 'move', touchAction: 'none', opacity: el.hidden ? 0.2 : 1 }}
                className={el.id === selectedId ? 'outline outline-1 outline-amber-300' : ''}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  stage.current?.focus({ preventScroll: true });
                  const at = percent(e);
                  drag.current = { mode: 'move', id: el.id, dx: el.x - at.x, dy: el.y - at.y };
                  setSelectedId(el.id);
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || d.id !== el.id) return;
                  if (d.mode === 'move') {
                    const at = percent(e);
                    patch(el.id, { x: snap(at.x + d.dx), y: snap(at.y + d.dy) });
                  } else {
                    const k = scale * el.scale || 1;
                    patch(el.id, {
                      width: Math.max(8, Math.round(d.w + (e.clientX - d.px) / k)),
                      height: Math.max(4, Math.round(d.h + (e.clientY - d.py) / k)),
                    });
                  }
                }}
                onPointerUp={() => (drag.current = null)}
              >
                <HudItem el={el} data={data} />
                {el.id === selectedId && (
                  <div
                    className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-sm border border-slate-900 bg-amber-300"
                    style={{ transform: `scale(${1 / ((scale * el.scale) || 1)})`, transformOrigin: 'center', touchAction: 'none' }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = { mode: 'size', id: el.id, px: e.clientX, py: e.clientY, w: el.width, h: el.height };
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (!d || d.mode !== 'size' || d.id !== el.id) return;
                      e.stopPropagation();
                      const k = scale * el.scale || 1;
                      patch(el.id, {
                        width: Math.max(8, Math.round(d.w + (e.clientX - d.px) / k)),
                        height: Math.max(4, Math.round(d.h + (e.clientY - d.py) / k)),
                      });
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      drag.current = null;
                    }}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="grid gap-2 text-xs text-white/70 sm:grid-cols-3">
            <label>
              Try health: {hp}
              <input type="range" min={0} max={100} value={hp} onChange={(e) => setHp(Number(e.target.value))} className="w-full" />
            </label>
            <label>
              Try energy: {energy}
              <input type="range" min={0} max={100} value={energy} onChange={(e) => setEnergy(Number(e.target.value))} className="w-full" />
            </label>
            <label>
              Try weapon
              <select className={field} value={weaponIndex} onChange={(e) => setWeaponIndex(Number(e.target.value))}>
                {PREVIEW_WEAPONS.map((w, i) => (
                  <option key={w.label} value={i}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-[11px] text-white/45">
            Drag widgets; the yellow corner resizes. Arrow keys nudge (Shift for more), Delete removes, Ctrl+D copies,
            Ctrl+Z undoes. Save, then Play Test to see it in game.
          </p>
        </main>

        <aside className="w-full shrink-0 space-y-2 border-white/10 p-3 md:w-64 md:overflow-y-auto md:border-l">
          {!selected && <p className="text-xs text-white/50">Pick a widget.</p>}
          {selected && (
            <>
              <p className="text-xs font-bold">{kindLabel(selected)}</p>
              {stat && (
                <>
                  <Pick label="Look" value={selected.style} options={HUD_STYLES} onChange={(v) => patch(selected.id, { style: v })} />
                  <Pick
                    label="Icon"
                    value={selected.icon}
                    options={HUD_ICONS.map((i) => ({ id: i, label: i }))}
                    onChange={(v) => patch(selected.id, { icon: v })}
                  />
                </>
              )}
              <Pick label="Animation" value={selected.anim} options={HUD_ANIMS} onChange={(v) => patch(selected.id, { anim: v })} />
              {(stat || kind === 'text') && (
                <label className="block text-[11px] text-white/70">
                  {stat ? 'Label' : 'Text'}
                  <input className={field} value={selected.text} onChange={(e) => patch(selected.id, { text: e.target.value })} />
                </label>
              )}

              {kind !== 'image' && (
                <>
                  <Heading>Colours</Heading>
                  <div className="flex gap-2">
                    {colourInput(kind === 'vitals' ? 'Health' : kind === 'weapon' ? 'Icon' : 'Colour', 'color')}
                    {colourInput(kind === 'vitals' ? 'Energy' : kind === 'weapon' ? 'Ammo' : 'Colour 2', 'color2')}
                    {colourInput('Text', 'textColor')}
                  </div>
                </>
              )}

              {kind === 'weapon' && (
                <>
                  <Heading>Show</Heading>
                  <div className="flex flex-wrap gap-x-3">
                    <Toggle label="Silhouette" value={selected.showIcon} onChange={(v) => patch(selected.id, { showIcon: v })} />
                    <Toggle label="Name" value={selected.showName} onChange={(v) => patch(selected.id, { showName: v })} />
                    <Toggle label="Ammo" value={selected.showAmmo} onChange={(v) => patch(selected.id, { showAmmo: v })} />
                  </div>
                </>
              )}
              {hasText && (
                <>
                  <Pick
                    label="Text side"
                    value={selected.align}
                    options={[
                      { id: 'left', label: 'Left' },
                      { id: 'center', label: 'Centre' },
                      { id: 'right', label: 'Right' },
                    ]}
                    onChange={(v) => patch(selected.id, { align: v })}
                  />
                  <Slider label="Text size (0 = auto)" value={selected.fontSize} min={0} max={80} onChange={(v) => patch(selected.id, { fontSize: v })} />
                </>
              )}
              <Pick label="Font" value={selected.font} options={HUD_FONTS} onChange={(v) => patch(selected.id, { font: v })} />

              <Heading>Place and size</Heading>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" className="flex-1" title="Centre across" onClick={() => patch(selected.id, { x: 50 })}>
                  <AlignCenterVertical className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="outline" className="flex-1" title="Centre down" onClick={() => patch(selected.id, { y: 50 })}>
                  <AlignCenterHorizontal className="h-3 w-3" />
                </Button>
              </div>
              <Slider label="Across %" value={selected.x} min={0} max={100} step={0.5} onChange={(v) => patch(selected.id, { x: v })} />
              <Slider label="Down %" value={selected.y} min={0} max={100} step={0.5} onChange={(v) => patch(selected.id, { y: v })} />
              <Slider label="Width" value={selected.width} min={20} max={1200} onChange={(v) => patch(selected.id, { width: v })} />
              <Slider label="Height" value={selected.height} min={8} max={700} onChange={(v) => patch(selected.id, { height: v })} />
              <Slider label="Scale" value={selected.scale} min={0.3} max={3} step={0.05} onChange={(v) => patch(selected.id, { scale: v })} />
              <Slider label="Tilt (degrees)" value={selected.rotate} min={-45} max={45} onChange={(v) => patch(selected.id, { rotate: v })} />
              <Slider label="Opacity" value={selected.opacity} min={0.05} max={1} step={0.05} onChange={(v) => patch(selected.id, { opacity: v })} />

              <Heading>Panel and light</Heading>
              <Toggle
                label="Panel behind it"
                value={!!selected.bg}
                onChange={(v) => patch(selected.id, { bg: v ? '#0f172a' : '' })}
              />
              {selected.bg && (
                <div className="space-y-1">
                  <div className="flex gap-2">{colourInput('Panel colour', 'bg')}</div>
                  <Slider label="Panel opacity" value={selected.bgOpacity} min={0} max={1} step={0.05} onChange={(v) => patch(selected.id, { bgOpacity: v })} />
                </div>
              )}
              <Slider label="Border" value={selected.border} min={0} max={8} onChange={(v) => patch(selected.id, { border: v })} />
              {selected.border > 0 && <div className="flex gap-2">{colourInput('Border colour', 'borderColor')}</div>}
              <Slider label="Glow" value={selected.glow} min={0} max={40} onChange={(v) => patch(selected.id, { glow: v })} />

              {stat && (
                <>
                  <Heading>Number and warning</Heading>
                  <Toggle label="Show number" value={selected.showValue} onChange={(v) => patch(selected.id, { showValue: v })} />
                  <Slider label="Flash below %" value={selected.lowAt} min={0} max={100} onChange={(v) => patch(selected.id, { lowAt: v })} />
                  <Heading>Pictures</Heading>
                  {picture('Frame picture (drawn on top)', 'image')}
                  {picture('Fill picture', 'fillImage')}
                </>
              )}
              {kind === 'image' && picture('Picture (PNG, JPG, GIF)', 'image')}

              <Heading>Widget</Heading>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" className="flex-1" onClick={() => duplicate(selected.id)}>
                  <Copy className="mr-1 h-3 w-3" /> Copy
                </Button>
                <Button size="sm" variant="destructive" className="flex-1" onClick={() => remove(selected.id)}>
                  <Trash2 className="mr-1 h-3 w-3" /> Remove
                </Button>
              </div>
            </>
          )}
        </aside>
      </div>

      {io !== null && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4">
          <div className="flex h-[70vh] w-full max-w-2xl flex-col gap-2 rounded-lg border border-white/15 bg-slate-900 p-3">
            <p className="text-sm font-bold">Import / export</p>
            <p className="text-[11px] text-white/60">
              Copy this text to keep or share your design. Paste someone else’s here and press Use this.
            </p>
            <textarea
              className={`${field} flex-1 font-mono`}
              value={io}
              onChange={(e) => setIo(e.target.value)}
              spellCheck={false}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard?.writeText(io)}>
                Copy
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  try {
                    const read = sanitizeHudSettings(JSON.parse(io));
                    if (!read.elements.length) throw new Error('No widgets found');
                    commit({ ...read, enabled: true });
                    setSelectedId(read.elements[0]!.id);
                    setIo(null);
                  } catch (error) {
                    toast({ title: 'Could not read that', description: error instanceof Error ? error.message : undefined, variant: 'destructive' });
                  }
                }}
              >
                Use this
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setIo(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
