'use client';

/** The Skin Maker's Add-ons tab: ready-made sets and single pieces to fit on a gun. */
import { useEffect, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  addAddon,
  copyAddon,
  kitAddons,
  MAX_WEAPON_ADDONS,
  newAddon,
  weaponAddonDef,
  WEAPON_ADDON_ANIMS,
  WEAPON_ADDON_KITS,
  WEAPON_ADDONS,
  type WeaponAddon,
  type WeaponAddonAnim,
  type WeaponAddonType,
} from '@/lib/weapon-addons';
import { buildAddonModel, removeAddonModels } from '../effects/weapon-addon-models';
import { disposeRendererHard } from '../renderer/dispose-renderer';

const pictures = new Map<WeaponAddonType, string>();

/** One picture per piece, all drawn by a single short-lived renderer. */
function drawPictures() {
  if (pictures.size) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(160, 160, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  const light = new THREE.DirectionalLight(0xffffff, 1.6);
  light.position.set(2, 3, 4);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 10);
  for (const def of WEAPON_ADDONS) {
    const piece = buildAddonModel(newAddon(def.type));
    const holder = new THREE.Group();
    holder.add(piece);
    scene.add(holder);
    const bounds = new THREE.Box3().setFromObject(piece);
    const centre = bounds.getCenter(new THREE.Vector3());
    let radius = bounds.getSize(new THREE.Vector3()).length() / 2;
    // An effect's points only spread out once they are drawn.
    if (def.group === 'Effects') {
      centre.set(0, def.type === 'drip' || def.type === 'frost' ? -0.02 : 0.03, 0);
      radius = def.type === 'aura' || def.type === 'frost' ? 0.22 : 0.13;
    }
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(12));
    camera.position.set(centre.x + distance * 0.62, centre.y + distance * 0.3, centre.z + distance * 0.72);
    camera.lookAt(centre);
    renderInked(renderer, scene, camera);
    pictures.set(def.type, renderer.domElement.toDataURL('image/png'));
    removeAddonModels(holder);
    piece.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh && !(o as THREE.Points).isPoints) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    scene.remove(holder);
  }
  env.texture.dispose();
  pmrem.dispose();
  disposeRendererHard(renderer);
}

const ANIM_LABEL: Record<WeaponAddonAnim, string> = {
  none: 'Still',
  spin: 'Spin',
  pulse: 'Pulse',
  float: 'Float',
  swing: 'Swing',
  rainbow: 'Rainbow',
};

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
      <span className="w-28 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-amber-400" aria-label={label} />
      <span className="w-12 text-right tabular-nums text-white/55">{Number(value.toFixed(3))}</span>
    </label>
  );
}

export function WeaponAddonsPanel({
  addons,
  paint,
  melee,
  selected,
  onSelect,
  onChange,
  onPaint,
  onKit,
  onPublish,
}: {
  addons: WeaponAddon[];
  paint: boolean;
  /** The previewed weapon is a knife, bat or axe. */
  melee: boolean;
  /** Id of the piece being edited, shared with the drag handles on the gun. */
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (addons: WeaponAddon[], coalesce?: string) => void;
  onPaint: (paint: boolean) => void;
  onKit: (label: string, addons: WeaponAddon[]) => void;
  onPublish: () => void;
}) {
  const [, setDrawn] = useState(pictures.size);
  useEffect(() => {
    try {
      drawPictures();
      setDrawn(pictures.size);
    } catch (err) {
      console.warn('[addon pictures]', err);
    }
  }, []);

  const current = addons.find((a) => a.id === selected) ?? null;
  const patch = (partial: Partial<WeaponAddon>, key: string) =>
    current && onChange(addons.map((a) => (a.id === current.id ? { ...a, ...partial } : a)), `addon:${current.id}:${key}`);
  const axis = (key: 'move' | 'turn' | 'stretch', index: number, value: number) => {
    const next = [...current![key]] as [number, number, number];
    next[index] = value;
    patch({ [key]: next }, `${key}${index}`);
  };
  /** "Dice 2" when the same piece is on twice. */
  const nameOf = (a: WeaponAddon) => {
    const same = addons.filter((b) => b.type === a.type);
    return weaponAddonDef(a.type).label + (same.length > 1 ? ` ${same.indexOf(a) + 1}` : '');
  };

  const shown = WEAPON_ADDONS.filter((d) => !melee || d.melee);
  const groups = [...new Set(shown.map((d) => d.group))];
  const full = addons.length >= MAX_WEAPON_ADDONS;

  return (
    <div className="space-y-3">
      <section className="space-y-1.5">
        <h3 className="text-[11px] font-bold uppercase text-white/60">Ready-made sets</h3>
        <div className="flex flex-wrap gap-1.5">
          {WEAPON_ADDON_KITS.filter((k) => !!k.melee === melee).map((kit) => (
            <button
              key={kit.id}
              type="button"
              onClick={() => {
                const set = kitAddons(kit.types);
                onKit(kit.label, set);
                onSelect(set[0]!.id);
              }}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold hover:border-amber-400/60 hover:bg-amber-500/15"
            >
              {kit.label}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase text-amber-300/80">
            On this gun ({addons.length}/{MAX_WEAPON_ADDONS})
          </h3>
          {addons.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="text-[10px] text-white/50 hover:text-red-300">
              Remove all
            </button>
          )}
        </div>
        {!addons.length && <p className="text-[11px] text-white/45">Add pieces from the pictures below. Each can be fitted as many times as you like.</p>}
        <div className="flex flex-wrap gap-1.5">
          {addons.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={a.id === selected}
              onClick={() => onSelect(a.id === selected ? null : a.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] ${a.id === selected ? 'bg-amber-500 font-bold text-black' : 'bg-white/10 text-white/75 hover:bg-white/20'}`}
            >
              {nameOf(a)}
            </button>
          ))}
        </div>
      </section>

      {current && (
        <section className="space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/[0.06] p-3">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-[12px] font-bold text-amber-100">{nameOf(current)}</h3>
            <button
              type="button"
              disabled={full}
              onClick={() => {
                const next = copyAddon(addons, current.id);
                onChange(next);
                onSelect(next[next.length - 1]!.id);
              }}
              className="flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[10px] hover:bg-white/10 disabled:opacity-40"
            >
              <Copy className="h-3 w-3" /> Copy
            </button>
            <button
              type="button"
              onClick={() => patch({ ...newAddon(current.type), id: current.id, color: current.color, accent: current.accent }, 'reset')}
              className="rounded-lg border border-white/15 px-2 py-1 text-[10px] hover:bg-white/10"
            >
              Put back
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(addons.filter((a) => a.id !== current.id));
                onSelect(null);
              }}
              className="flex items-center gap-1 rounded-lg border border-red-400/40 px-2 py-1 text-[10px] text-red-200 hover:bg-red-500/20"
            >
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {(['color', 'accent'] as const).map((key) => (
              <label key={key} className="flex items-center gap-1.5 text-[11px] text-white/70">
                <input type="color" value={current[key]} onChange={(e) => patch({ [key]: e.target.value }, key)} className="h-8 w-9 cursor-pointer rounded bg-transparent" />
                {key === 'color' ? 'Main colour' : 'Trim & light'}
              </label>
            ))}
            <label className="flex items-center gap-1.5 text-[11px] text-white/70">
              <input type="checkbox" checked={current.mirror} onChange={(e) => patch({ mirror: e.target.checked }, 'mirror')} className="accent-amber-400" />
              Both sides
            </label>
          </div>

          <Range label="Glow" value={current.glow} min={0} max={4} step={0.1} onChange={(v) => patch({ glow: v }, 'glow')} />
          {weaponAddonDef(current.type).group !== 'Effects' && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="w-28 text-[11px] text-white/70">Movement</span>
              {WEAPON_ADDON_ANIMS.map((anim) => (
                <button
                  key={anim}
                  type="button"
                  aria-pressed={current.anim === anim}
                  onClick={() => patch({ anim }, 'anim')}
                  className={`rounded-full px-2 py-0.5 text-[10px] ${current.anim === anim ? 'bg-amber-500 font-bold text-black' : 'bg-white/10 text-white/70'}`}
                >
                  {ANIM_LABEL[anim]}
                </button>
              ))}
            </div>
          )}
          <Range label="Speed" value={current.speed} min={0.2} max={4} step={0.1} onChange={(v) => patch({ speed: v }, 'speed')} />
          <Range label="Size" value={current.size} min={0.2} max={4} step={0.05} onChange={(v) => patch({ size: v }, 'size')} />

          <p className="pt-1 text-[10px] uppercase text-white/45">Position (m)</p>
          <Range label="Back / forward" value={current.along} min={-1} max={1} step={0.005} onChange={(v) => patch({ along: v }, 'along')} />
          <Range label="Down / up" value={current.move[1]} min={-0.4} max={0.4} step={0.002} onChange={(v) => axis('move', 1, v)} />
          <Range label="Far / near side" value={current.move[2]} min={-0.4} max={0.4} step={0.002} onChange={(v) => axis('move', 2, v)} />
          <Range label="Off the surface" value={current.lift} min={-0.2} max={0.3} step={0.002} onChange={(v) => patch({ lift: v }, 'lift')} />

          <p className="pt-1 text-[10px] uppercase text-white/45">Turn (°)</p>
          {(['Tip', 'Swivel', 'Pitch'] as const).map((label, i) => (
            <Range key={label} label={label} value={current.turn[i]!} min={-180} max={180} step={5} onChange={(v) => axis('turn', i, v)} />
          ))}

          <p className="pt-1 text-[10px] uppercase text-white/45">Stretch</p>
          {(['Length', 'Height', 'Width'] as const).map((label, i) => (
            <Range key={label} label={label} value={current.stretch[i]!} min={0.2} max={4} step={0.05} onChange={(v) => axis('stretch', i, v)} />
          ))}
        </section>
      )}

      {groups.map((group) => (
        <section key={group} className="space-y-1.5">
          <h3 className="text-[11px] font-bold uppercase text-white/60">{group}</h3>
          <div className="grid grid-cols-4 gap-1.5">
            {shown
              .filter((d) => d.group === group)
              .map((d) => {
                const count = addons.filter((a) => a.type === d.type).length;
                return (
                  <button
                    key={d.type}
                    type="button"
                    disabled={full}
                    title={`Add ${d.label}`}
                    onClick={() => {
                      const next = addAddon(addons, d.type);
                      onChange(next);
                      onSelect(next[next.length - 1]!.id);
                    }}
                    className={`relative rounded-xl border p-1 disabled:opacity-40 ${count ? 'border-amber-400/70 bg-amber-500/15' : 'border-white/10 bg-white/[0.03] hover:border-white/30'}`}
                  >
                    {pictures.get(d.type) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pictures.get(d.type)} alt="" className="aspect-square w-full" />
                    ) : (
                      <span className="block aspect-square w-full" />
                    )}
                    <span className="block truncate text-[10px] text-white/80">{d.label}</span>
                    {count > 0 && <span className="absolute right-1 top-1 rounded-full bg-amber-500 px-1.5 text-[9px] font-bold text-black">{count}</span>}
                  </button>
                );
              })}
          </div>
        </section>
      ))}

      <label className="flex items-center gap-2 text-[11px] text-white/80">
        <input type="checkbox" checked={!paint} onChange={(e) => onPaint(!e.target.checked)} className="accent-amber-400" />
        Keep the gun&apos;s own colours (sell the add-ons without paint)
      </label>
      <button
        type="button"
        disabled={!addons.length}
        onClick={onPublish}
        className="w-full rounded-lg bg-amber-500 py-2 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-40"
      >
        Name it, price it and publish
      </button>
      <p className="text-[10px] text-white/35">Add-ons are looks only: they do not zoom, silence or change any weapon stat.</p>
    </div>
  );
}
