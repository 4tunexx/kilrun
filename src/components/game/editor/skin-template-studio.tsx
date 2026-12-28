'use client';

/**
 * The Skin Editor's front page: pick a ready-made piece for a body part, colour
 * and fit it, and publish it to the shop. Pieces from several body parts make a
 * set that sells as one item. The design in hand is saved in the browser as you
 * work, so nothing is lost by closing the panel.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, ShoppingBag, SlidersHorizontal, Trash2, X, Plus, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/ask-dialog';
import { defaultAttachment, type PlayerSkinPreset, type SkinAttachment } from '@/lib/player-skins';
import { persistEditorImageFile } from '@/lib/engine/platform-client';
import { useToast } from '@/hooks/use-toast';
import { garmentRef } from './skin-wear';
import { textAspect } from './skin-decal';
import { saveSkinPreset, skinPresetShopPayload } from './skin-library';
import { createSkinStage, type SkinStage } from './skin-stage';
import { renderWornShot, disposeWornShots } from './skin-thumbs';
import {
  DEFAULT_FIT,
  SKIN_TEMPLATES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_FINISHES,
  skinTemplate,
  templateAttachments,
  type ColorRole,
  type SkinTemplate,
  type TemplateCategory,
  type TemplateColors,
  type TemplateFinish,
  type TemplateFit,
} from './skin-templates';
import { SkinFinishPanel } from './skin-finish-panel';
import { outfitAttachments, outfitDesign, SKIN_OUTFITS, type SkinOutfit } from './skin-outfits';

/** A match carries this many parts per player. */
const MAX_PARTS = 16;
const DRAFT_KEY = 'kilrun.skin-designs.draft.v1';
const SAVED_KEY = 'kilrun.skin-designs.v1';

interface Choice {
  id: string;
  colors: TemplateColors;
  finish: TemplateFinish;
  fit: TemplateFit;
}

/** A picture or words on the chest or back. */
interface Emblem {
  kind: 'image' | 'text';
  url?: string;
  text?: string;
  color: string;
  side: 'front' | 'back';
  /** Width over height of the picture. */
  aspect: number;
  width: number;
  x: number;
  y: number;
}

const EMBLEM_PRICE = 50;
const DEFAULT_EMBLEM: Emblem = { kind: 'text', color: '#161a24', side: 'front', aspect: 1, width: 0.3, x: 0, y: 1.08 };

const hasEmblem = (e: Emblem | undefined): e is Emblem =>
  !!e && (e.kind === 'image' ? !!e.url : !!e.text?.trim());

interface Design {
  emblem?: Emblem;
  id: string;
  name: string;
  /** Null: the sum of the pieces' own prices. */
  price: number | null;
  chosen: Partial<Record<TemplateCategory, Choice>>;
  /** Categories in the order picked; the first one decides the shop slot. */
  order: TemplateCategory[];
}

const PALETTES: [string, TemplateColors][] = [
  ['Night', { main: '#23262d', trim: '#3a3f4a', accent: '#4cc3ff' }],
  ['Army', { main: '#4d5537', trim: '#2b2f20', accent: '#d98a2b' }],
  ['Royal', { main: '#2b2f8f', trim: '#d9a520', accent: '#ffffff' }],
  ['Crimson', { main: '#a81f2b', trim: '#1d1a1b', accent: '#e8c060' }],
  ['Snow', { main: '#e8ebf0', trim: '#8d97a5', accent: '#38bdf8' }],
  ['Toxic', { main: '#1f2421', trim: '#8fd62f', accent: '#d6ff5c' }],
  ['Leather', { main: '#5a3b22', trim: '#2b1b10', accent: '#c9a227' }],
  ['Steel', { main: '#8b939e', trim: '#3c424c', accent: '#d9d2c0' }],
];

const newDesign = (): Design => ({
  id: `skin_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
  name: '',
  price: null,
  chosen: {},
  order: [],
});

function read<T>(key: string, fallback: T): T {
  try {
    const raw = typeof window === 'undefined' ? null : localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the design still works until the panel closes.
  }
}

function freshChoice(t: SkinTemplate): Choice {
  return { id: t.id, colors: { ...t.colors }, finish: t.finish, fit: { ...DEFAULT_FIT } };
}

/** The parts of the design, in the order picked. Pieces that no longer exist are skipped. */
export function designAttachments(design: Pick<Design, 'chosen' | 'order' | 'emblem'>): SkinAttachment[] {
  const parts = design.order.flatMap((category) => {
    const choice = design.chosen[category];
    const template = choice && skinTemplate(choice.id);
    return template ? templateAttachments(template, choice.colors, choice.finish, choice.fit) : [];
  });
  const emblem = design.emblem;
  if (!hasEmblem(emblem)) return parts;
  // Lies just above the thickest top in the design, or on the skin without one.
  const top = design.chosen.torso;
  const under = (top && skinTemplate(top.id)?.pieces.map((p) => ('wear' in p ? p.wear.t * top.fit.size : 0))) || [];
  const height = emblem.width / emblem.aspect;
  const first = design.order[0] && skinTemplate(design.chosen[design.order[0]]?.id ?? '');
  const base = defaultAttachment(first ? first.slot : 'torso');
  return [
    ...parts,
    {
      ...base,
      id: 'emblem',
      primitive: undefined,
      shape: undefined,
      model: garmentRef({
        x: [emblem.x - emblem.width / 2, emblem.x + emblem.width / 2],
        y: [emblem.y - height / 2, emblem.y + height / 2],
        t: Math.max(0.002, ...under) + 0.005,
        decal: { side: emblem.side, text: emblem.kind === 'text' ? emblem.text!.trim() : undefined },
      }),
      textureUrl: emblem.kind === 'image' ? emblem.url : undefined,
      feel: 'solid',
      material: { ...base.material!, color: emblem.color, metalness: 0, roughness: 0.8, emissive: '#000000', pattern: 'flat' },
      attachMode: 'body',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
  ];
}

/** Picture or words for the chest or back. */
function EmblemPanel({ emblem, onChange }: { emblem: Emblem | undefined; onChange: (e: Emblem | undefined) => void }) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);
  const value = emblem ?? DEFAULT_EMBLEM;
  const set = (partial: Partial<Emblem>) => onChange({ ...value, ...partial });

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const bitmap = await createImageBitmap(file);
      const aspect = bitmap.width / bitmap.height;
      bitmap.close();
      const url = await persistEditorImageFile(file, 'misc');
      set({ kind: 'image', url, aspect, width: Math.min(value.width, 0.22) });
    } catch (err) {
      toast({ title: 'Image upload failed', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const tab = (kind: Emblem['kind'], label: string) => (
    <button
      type="button"
      aria-pressed={value.kind === kind}
      onClick={() => set({ kind, aspect: kind === 'text' ? textAspect(value.text ?? '') : value.aspect })}
      className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border ${value.kind === kind ? 'border-sky-400/70 bg-sky-500/20 text-sky-100' : 'border-white/10 text-white/60 hover:bg-white/10'}`}
    >
      {label}
    </button>
  );

  return (
    <section className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-white/90">Emblem or writing</h3>
        {emblem && (
          <button type="button" onClick={() => onChange(undefined)} className="text-[11px] text-white/50 hover:text-red-300">
            <Trash2 className="w-3 h-3 inline -mt-0.5" /> Remove
          </button>
        )}
      </div>
      <div className="flex gap-1.5">
        {tab('text', 'Write text')}
        {tab('image', 'Import PNG')}
      </div>
      {value.kind === 'text' ? (
        <div className="flex gap-2">
          <input
            value={value.text ?? ''}
            onChange={(e) => set({ text: e.target.value, aspect: textAspect(e.target.value) })}
            placeholder="Your text"
            maxLength={24}
            aria-label="Emblem text"
            className="flex-1 min-w-0 h-9 rounded-lg bg-black/40 border border-white/15 px-2.5 text-xs"
          />
          <input type="color" value={value.color} onChange={(e) => set({ color: e.target.value })} aria-label="Text colour" className="w-9 h-9 rounded bg-transparent cursor-pointer" />
        </div>
      ) : (
        <label className="block text-center rounded-lg border border-dashed border-white/25 py-2.5 text-[11px] text-white/70 cursor-pointer hover:bg-white/10">
          {uploading ? 'Uploading…' : value.url ? 'Replace image' : 'Choose a PNG (transparent background looks best)'}
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
        </label>
      )}
      {emblem && (
        <>
          <div className="flex gap-1.5">
            {(['front', 'back'] as const).map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={value.side === side}
                onClick={() => set({ side })}
                className={`flex-1 py-1 rounded-lg text-[11px] capitalize border ${value.side === side ? 'border-amber-400/70 bg-amber-500/20 text-amber-100' : 'border-white/10 text-white/60 hover:bg-white/10'}`}
              >
                {side}
              </button>
            ))}
          </div>
          <Range label="Size" min={0.06} max={0.36} step={0.01} value={value.width} onChange={(width) => set({ width })} />
          <Range label="Up / down" min={0.76} max={1.24} step={0.01} value={value.y} onChange={(y) => set({ y })} />
          <Range label="Left / right" min={-0.14} max={0.14} step={0.005} value={value.x} onChange={(x) => set({ x })} />
        </>
      )}
    </section>
  );
}

/** Card pictures, kept while the page lives. */
const thumbs = new Map<string, string>();

function WornThumb({ id, focus, parts }: { id: string; focus: Parameters<typeof renderWornShot>[1]; parts: () => SkinAttachment[] }) {
  const [src, setSrc] = useState(thumbs.get(id));
  const make = useRef(parts);
  useEffect(() => {
    if (thumbs.has(id)) return;
    let live = true;
    renderWornShot(make.current(), focus, 200)
      .then((url) => {
        thumbs.set(id, url);
        if (live) setSrc(url);
      })
      .catch((err) => console.warn('[WornThumb]', err));
    return () => {
      live = false;
    };
  }, [id, focus]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="w-full aspect-square object-cover rounded-lg" />
  ) : (
    <div className="w-full aspect-square rounded-lg bg-white/5 animate-pulse" />
  );
}

function TemplateThumb({ template }: { template: SkinTemplate }) {
  const focus = TEMPLATE_CATEGORIES.find((c) => c.id === template.category)!.focus;
  return <WornThumb id={template.id} focus={focus} parts={() => templateAttachments(template)} />;
}

/** Whole looks to start from. Pictures are only made while the list is open. */
function Outfits({ onPick, wide }: { onPick: (o: SkinOutfit) => void; wide: boolean }) {
  const [kind, setKind] = useState<SkinOutfit['kind'] | null>(null);
  const tabs: [SkinOutfit['kind'], string][] = [['player', 'Whole characters'], ['boss', 'Whole bosses']];
  return (
    <section className="space-y-2" aria-label="Whole looks">
      <div className="flex gap-1.5">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-expanded={kind === id}
            onClick={() => setKind(kind === id ? null : id)}
            className={`flex-1 rounded-lg border py-1.5 text-[11px] font-semibold ${kind === id ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100' : 'border-white/10 text-white/70 hover:bg-white/10'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {kind && (
        <div className={`grid gap-2 ${wide ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {SKIN_OUTFITS.filter((o) => o.kind === kind).map((o) => (
            <button key={o.id} type="button" onClick={() => onPick(o)} className="rounded-xl border border-white/10 p-1 hover:border-emerald-300/60">
              <WornThumb id={`outfit_${o.id}`} focus="full" parts={() => outfitAttachments(o)} />
              <span className="block text-[11px] text-white/80 truncate">{o.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Live turntable of the whole design. */
function Preview({ design, category }: { design: Design; category: TemplateCategory }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<SkinStage | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const shown = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const attachments = useMemo(() => designAttachments(design), [design]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let stage: SkinStage;
    try {
      stage = createSkinStage();
    } catch (err) {
      console.warn('[SkinPreview]', err);
      setFailed(true);
      return;
    }
    stageRef.current = stage;
    Object.assign(stage.canvas.style, { width: '100%', height: '100%', display: 'block', touchAction: 'none' });
    host.appendChild(stage.canvas);
    const resize = () =>
      stage.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), Math.min(window.devicePixelRatio, 2));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    // React owns the wheel as a passive listener, so zoom is bound here.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stage.orbit(0, 0, 1 + Math.sign(e.deltaY) * 0.08);
    };
    stage.canvas.addEventListener('wheel', wheel, { passive: false });
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      stage.render(Math.min(0.05, (now - last) / 1000));
      last = now;
    };
    raf = requestAnimationFrame(tick);
    setReady(true);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      stage.dispose();
      stageRef.current = null;
      shown.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    // Colour pickers fire continuously; rebuild once they settle.
    const timer = window.setTimeout(() => {
      const stage = stageRef.current;
      if (!stage) return;
      stage
        .show(attachments, 'worn', shown.current !== null)
        .then((ok) => {
          if (!ok) return;
          // Turn to whichever side is being worked on.
          const behind = category === 'back' || category === 'tail' || (category === 'torso' && design.emblem?.side === 'back');
          const view = `${category} ${behind}`;
          if (shown.current !== view) stage.face(behind ? Math.PI - 0.4 : 0.4);
          shown.current = view;
        })
        .catch((err) => console.warn('[SkinPreview]', err));
    }, 90);
    return () => window.clearTimeout(timer);
  }, [ready, attachments, category, design.emblem?.side]);

  return (
    <>
      <div
        ref={hostRef}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          stageRef.current?.orbit((e.clientX - drag.current.x) * 0.01, (e.clientY - drag.current.y) * 0.006);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
      />
      {failed && <p className="absolute inset-0 grid place-items-center text-xs text-red-300">3D preview is unavailable</p>}
    </>
  );
}

/** A picture of the piece being edited, so small things like gloves can be seen. */
function CloseUp({ design, category }: { design: Design; category: TemplateCategory }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      // The piece alone, with the print that goes on it.
      const top = category === 'torso';
      const attachments = designAttachments({
        chosen: design.chosen,
        order: design.chosen[category] ? [category] : [],
        emblem: top ? design.emblem : undefined,
      });
      if (!attachments.length) return setSrc(undefined);
      const focus =
        top && design.emblem?.side === 'back' ? 'back' : TEMPLATE_CATEGORIES.find((c) => c.id === category)!.focus;
      renderWornShot(attachments, focus, 220)
        .then((url) => live && setSrc(url))
        .catch((err) => console.warn('[CloseUp]', err));
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [design, category]);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="Close-up" className="absolute bottom-2 right-2 w-32 h-32 rounded-lg border border-white/20 pointer-events-none" />
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-white/70">
      <span className="w-20 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-amber-400"
      />
    </label>
  );
}

export function SkinTemplateStudio({
  onClose,
  onAdvanced,
  onPublishToShop,
}: {
  onClose: () => void;
  onAdvanced: () => void;
  onPublishToShop?: (payload: ReturnType<typeof skinPresetShopPayload>) => void | Promise<void>;
}) {
  const [design, setDesign] = useState<Design>(() => ({ ...newDesign(), ...read<Partial<Design>>(DRAFT_KEY, {}) }));
  const [saved, setSaved] = useState<Design[]>(() => read<Design[]>(SAVED_KEY, []));
  const [category, setCategory] = useState<TemplateCategory>(() => design.order[0] ?? 'head');
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => write(DRAFT_KEY, design), [design]);
  useEffect(() => () => disposeWornShots(), []);

  const choice = design.chosen[category];
  const template = choice ? skinTemplate(choice.id) : undefined;
  const pieces = design.order.map((c) => skinTemplate(design.chosen[c]?.id ?? '')).filter((t): t is SkinTemplate => !!t);
  const emblem = hasEmblem(design.emblem) ? design.emblem : undefined;
  const autoPrice = pieces.reduce((sum, t) => sum + t.price, 0) + (emblem ? EMBLEM_PRICE : 0);
  const empty = !pieces.length && !emblem;
  const price = design.price ?? autoPrice;
  const autoName = pieces.length > 1 ? `${pieces[0]!.name} set` : (pieces[0]?.name ?? (emblem ? 'Emblem' : ''));
  const name = design.name.trim() || autoName;
  const partCount = designAttachments(design).length;

  const pick = (t: SkinTemplate | null) => {
    setDesign((d) => {
      const chosen = { ...d.chosen };
      let order = d.order;
      if (!t) {
        delete chosen[category];
        order = order.filter((c) => c !== category);
      } else {
        // Keep the colours when swapping one piece for another.
        const old = chosen[category];
        chosen[category] = old?.id === t.id ? old : freshChoice(t);
        if (!order.includes(category)) order = [...order, category];
      }
      return { ...d, chosen, order };
    });
  };

  /** Start again from a whole look; what was in hand is kept under My designs. */
  const wearOutfit = (o: SkinOutfit) => {
    if (!empty) keep({ ...design, name, price });
    const next = outfitDesign(o);
    setDesign({ ...newDesign(), ...next, name: o.name });
    if (next.order[0]) setCategory(next.order[0]);
  };

  const patch = (partial: Partial<Choice>) =>
    setDesign((d) => {
      const current = d.chosen[category];
      return current ? { ...d, chosen: { ...d.chosen, [category]: { ...current, ...partial } } } : d;
    });

  const keep = (d: Design) => {
    const next = [d, ...saved.filter((s) => s.id !== d.id)].slice(0, 60);
    setSaved(next);
    write(SAVED_KEY, next);
  };

  const publish = async () => {
    if (!onPublishToShop || empty) return;
    setBusy(true);
    try {
      const attachments = designAttachments(design);
      const only = pieces.length === 1 ? TEMPLATE_CATEGORIES.find((c) => c.id === pieces[0]!.category)!.focus : null;
      // A print on the back has to be pictured from behind.
      const focus = emblem?.side === 'back' && (!pieces.length || only === 'torso') ? ('back' as const) : (only ?? (pieces.length ? 'full' : 'torso'));
      const picture = await renderWornShot(attachments, focus, 640);
      const now = new Date().toISOString();
      const preset: PlayerSkinPreset = saveSkinPreset({
        id: design.id,
        name,
        baseModelKey: 'default-mannequin',
        primarySlot: pieces[0]?.slot ?? 'torso',
        attachments,
        shopPrice: price,
        thumbnail: picture,
        createdAt: now,
        updatedAt: now,
        listedForShop: true,
      });
      await onPublishToShop(skinPresetShopPayload(preset));
      keep({ ...design, name, price });
    } finally {
      setBusy(false);
    }
  };

  const startNew = () => {
    if (!empty) keep({ ...design, name, price });
    setDesign(newDesign());
  };

  const remove = async (d: Design) => {
    if (!(await confirmDialog(`Delete the saved design "${d.name}"? A published shop item stays in the shop.`))) return;
    const next = saved.filter((s) => s.id !== d.id);
    setSaved(next);
    write(SAVED_KEY, next);
  };

  const chip = 'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors';

  return (
    <aside
      className={
        expanded
          ? 'fixed inset-0 z-[200] flex flex-col bg-[#0c121a] text-white'
          : 'flex flex-col h-full min-h-0 w-full bg-[#0c121a] text-white'
      }
      aria-label="Skin Editor"
    >
      <header className="h-11 shrink-0 flex items-center gap-1.5 px-3 border-b border-white/10 bg-[#121a24]">
        <p className="flex-1 min-w-0 truncate text-xs font-bold tracking-wide uppercase text-amber-200">Skin Editor</p>
        <button type="button" onClick={startNew} className={`${chip} border-white/15 text-white/70 hover:bg-white/10`} title="Keep this design and start another" aria-label="New design">
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={onAdvanced} className={`${chip} border-white/15 text-white/70 hover:bg-white/10`} title="Sculpt, upload models, weapon finishes">
          <SlidersHorizontal className="w-3.5 h-3.5 inline -mt-0.5" /> Advanced
        </button>
        <button type="button" onClick={() => setExpanded((v) => !v)} className="w-8 h-8 grid place-items-center rounded-lg text-white/60 hover:bg-white/10" aria-label={expanded ? 'Exit full screen' : 'Full screen'}>
          {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button type="button" onClick={onClose} className="w-8 h-8 grid place-items-center rounded-lg text-white/60 hover:bg-white/10" aria-label="Close">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className={`flex-1 min-h-0 flex ${expanded ? 'flex-row' : 'flex-col'}`}>
        <div className={`relative shrink-0 bg-[#141c28] border-white/10 ${expanded ? 'flex-1 border-r' : 'h-[34vh] min-h-40 max-h-72 border-b'}`}>
          <Preview design={design} category={category} />
          {!expanded && <CloseUp design={design} category={category} />}
          <p className="absolute left-2 bottom-1.5 text-[10px] text-white/40 pointer-events-none">Drag to turn · scroll to zoom</p>
        </div>

        <div className={`flex-1 min-h-0 flex flex-col ${expanded ? 'w-[460px] flex-none' : ''}`}>
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
            <Outfits onPick={wearOutfit} wide={expanded} />
            <nav className="flex flex-wrap gap-1.5" aria-label="Body part">
              {TEMPLATE_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  aria-pressed={c.id === category}
                  className={`${chip} ${c.id === category ? 'border-amber-400/70 bg-amber-500/20 text-amber-100' : 'border-white/10 text-white/60 hover:bg-white/10'}`}
                >
                  {c.label}
                  {design.chosen[c.id] && <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 align-middle" />}
                </button>
              ))}
            </nav>

            <div className={`grid gap-2 ${expanded ? 'grid-cols-4' : 'grid-cols-3'}`}>
              <button
                type="button"
                onClick={() => pick(null)}
                className={`rounded-xl border p-1 ${!choice ? 'border-amber-400' : 'border-white/10 hover:border-white/30'}`}
              >
                <span className="w-full aspect-square grid place-items-center text-white/30">
                  <Ban className="w-7 h-7" />
                </span>
                <span className="block text-[11px] text-white/60 truncate">None</span>
              </button>
              {SKIN_TEMPLATES.filter((t) => t.category === category).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pick(t)}
                  aria-pressed={choice?.id === t.id}
                  className={`rounded-xl border p-1 ${choice?.id === t.id ? 'border-amber-400 bg-amber-500/10' : 'border-white/10 hover:border-white/30'}`}
                >
                  <TemplateThumb template={t} />
                  <span className="block text-[11px] text-white/80 truncate">{t.name}</span>
                </button>
              ))}
            </div>

            {choice && template && (
              <section className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white/90">Adjust {template.name}</h3>
                  <button type="button" onClick={() => patch(freshChoice(template))} className="text-[11px] text-white/50 hover:text-white">
                    <RotateCcw className="w-3 h-3 inline -mt-0.5" /> Reset
                  </button>
                </div>
                <div className="flex flex-wrap gap-3">
                  {(Object.keys(template.labels) as ColorRole[]).map((role) => (
                    <label key={role} className="flex items-center gap-1.5 text-[11px] text-white/70">
                      <input
                        type="color"
                        value={choice.colors[role]}
                        onChange={(e) => patch({ colors: { ...choice.colors, [role]: e.target.value } })}
                        className="w-9 h-8 rounded bg-transparent cursor-pointer"
                      />
                      {template.labels[role]}
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PALETTES.map(([label, colors]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => patch({ colors: { ...colors } })}
                      title={label}
                      aria-label={`${label} colours`}
                      className="flex h-6 w-12 overflow-hidden rounded-md border border-white/20 hover:border-amber-300"
                    >
                      {[colors.main, colors.trim, colors.accent].map((c, i) => (
                        <span key={i} className="flex-1" style={{ background: c }} />
                      ))}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {TEMPLATE_FINISHES.map(({ id: f, label }) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => patch({ finish: f })}
                      aria-pressed={choice.finish === f}
                      className={`${chip} flex-1 capitalize ${choice.finish === f ? 'border-sky-400/70 bg-sky-500/20 text-sky-100' : 'border-white/10 text-white/60 hover:bg-white/10'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Range label="Size" min={0.7} max={1.4} step={0.02} value={choice.fit.size} onChange={(size) => patch({ fit: { ...choice.fit, size } })} />
                {/* Clothing is cut from the body, so only modelled pieces can be moved. */}
                {template.pieces.some((p) => 'kit' in p) && (
                  <>
                    <Range label="Up / down" min={-0.12} max={0.12} step={0.005} value={choice.fit.up} onChange={(up) => patch({ fit: { ...choice.fit, up } })} />
                    <Range label="Front / back" min={-0.12} max={0.12} step={0.005} value={choice.fit.forward} onChange={(forward) => patch({ fit: { ...choice.fit, forward } })} />
                  </>
                )}
              </section>
            )}

            {category === 'torso' && (
              <EmblemPanel emblem={design.emblem} onChange={(next) => setDesign((d) => ({ ...d, emblem: next }))} />
            )}

            <details className="rounded-xl">
              <summary className="cursor-pointer text-xs font-bold text-white/60">Finish of all player skins (matt, silk, shiny…)</summary>
              <div className="mt-2">
                <SkinFinishPanel />
              </div>
            </details>

            {saved.length > 0 && (
              <section className="space-y-1">
                <h3 className="text-xs font-bold text-white/60">My designs</h3>
                {saved.map((d) => (
                  <div key={d.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!empty && d.id !== design.id) keep({ ...design, name, price });
                        setDesign(d);
                        if (d.order[0]) setCategory(d.order[0]);
                      }}
                      className={`flex-1 min-w-0 truncate text-left text-[11px] px-2 py-1.5 rounded-lg ${d.id === design.id ? 'bg-amber-500/15 text-amber-100' : 'text-white/70 hover:bg-white/10'}`}
                    >
                      {d.name} <span className="text-white/35">· {d.price} VP</span>
                    </button>
                    <button type="button" onClick={() => void remove(d)} className="w-7 h-7 grid place-items-center rounded-lg text-white/40 hover:text-red-300 hover:bg-white/10" aria-label={`Delete ${d.name}`}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </section>
            )}
          </div>

          <footer className="shrink-0 border-t border-white/10 bg-[#121a24] p-3 space-y-2">
            <div className="flex flex-wrap gap-1">
              {empty && <p className="text-[11px] text-white/45">Pick a piece above to start.</p>}
              {emblem && (
                <button type="button" onClick={() => setCategory('torso')} className="px-2 py-0.5 rounded-full bg-sky-500/20 text-[10px] text-sky-100">
                  {emblem.kind === 'text' ? `“${emblem.text!.trim()}”` : 'Image emblem'}
                </button>
              )}
              {pieces.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCategory(t.category)}
                  className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-white/80 hover:bg-white/20"
                >
                  {t.name}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={design.name}
                onChange={(e) => setDesign((d) => ({ ...d, name: e.target.value }))}
                placeholder={autoName || 'Item name'}
                maxLength={60}
                aria-label="Item name"
                className="flex-1 min-w-0 h-9 rounded-lg bg-black/40 border border-white/15 px-2.5 text-xs"
              />
              <label className="flex items-center gap-1 text-[11px] text-white/60">
                <input
                  type="number"
                  min={0}
                  value={price}
                  onChange={(e) => setDesign((d) => ({ ...d, price: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) }))}
                  aria-label="Price"
                  className="w-20 h-9 rounded-lg bg-black/40 border border-white/15 px-2 text-xs text-white"
                />
                VP
              </label>
            </div>
            {partCount > MAX_PARTS && (
              <p className="text-[11px] text-red-300">A match shows at most {MAX_PARTS} parts and this set has {partCount}. Remove a piece.</p>
            )}
            {pieces.length > 1 && (
              <p className="text-[10px] text-white/40">Sells as one item in the {pieces[0]!.slot} slot.</p>
            )}
            <Button
              className="w-full h-10 bg-amber-500 text-black hover:bg-amber-400 font-bold"
              disabled={empty || busy || partCount > MAX_PARTS || !onPublishToShop}
              onClick={() => void publish()}
            >
              <ShoppingBag className="w-4 h-4 mr-2" />
              {busy ? 'Publishing…' : 'Publish to shop'}
            </Button>
          </footer>
        </div>
      </div>
    </aside>
  );
}
