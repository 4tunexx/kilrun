'use client';

/** The Skin Maker's Add-ons tab: ready-made sets and single pieces to fit on a gun. */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  newAddon,
  toggleAddon,
  weaponAddonDef,
  WEAPON_ADDON_KITS,
  WEAPON_ADDONS,
  type WeaponAddon,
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
    const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(12));
    camera.position.set(centre.x + distance * 0.62, centre.y + distance * 0.3, centre.z + distance * 0.72);
    camera.lookAt(centre);
    renderer.render(scene, camera);
    pictures.set(def.type, renderer.domElement.toDataURL('image/png'));
    removeAddonModels(holder);
    piece.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
    scene.remove(holder);
  }
  env.texture.dispose();
  pmrem.dispose();
  disposeRendererHard(renderer);
}

export function WeaponAddonsPanel({
  addons,
  paint,
  melee,
  onChange,
  onPaint,
  onKit,
  onPublish,
}: {
  addons: WeaponAddon[];
  paint: boolean;
  /** The previewed weapon is a knife, bat or axe. */
  melee: boolean;
  onChange: (addons: WeaponAddon[], coalesce?: string) => void;
  onPaint: (paint: boolean) => void;
  onKit: (label: string, addons: WeaponAddon[]) => void;
  onPublish: () => void;
}) {
  const [selected, setSelected] = useState<WeaponAddonType | null>(addons[0]?.type ?? null);
  const [, setDrawn] = useState(pictures.size);
  useEffect(() => {
    try {
      drawPictures();
      setDrawn(pictures.size);
    } catch (err) {
      console.warn('[addon pictures]', err);
    }
  }, []);

  const current = addons.find((a) => a.type === selected) ?? addons[addons.length - 1];
  const patch = (partial: Partial<WeaponAddon>, key: string) =>
    current && onChange(addons.map((a) => (a.type === current.type ? { ...a, ...partial } : a)), `addon:${current.type}:${key}`);

  const shown = WEAPON_ADDONS.filter((d) => !melee || d.melee);
  const groups = [...new Set(shown.map((d) => d.group))];

  const range = (label: string, key: 'size' | 'along' | 'lift', min: number, max: number, step: number) => (
    <label className="flex items-center gap-2 text-[11px] text-white/70">
      <span className="w-24 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={current![key]}
        onChange={(e) => patch({ [key]: Number(e.target.value) }, key)}
        className="flex-1 accent-amber-400"
      />
    </label>
  );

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
                onKit(kit.label, kit.types.map(newAddon));
                setSelected(kit.types[0]!);
              }}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold hover:border-amber-400/60 hover:bg-amber-500/15"
            >
              {kit.label}
            </button>
          ))}
          {addons.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="rounded-lg px-2.5 py-1.5 text-[11px] text-white/50 hover:text-red-300">
              Clear all
            </button>
          )}
        </div>
      </section>

      {groups.map((group) => (
        <section key={group} className="space-y-1.5">
          <h3 className="text-[11px] font-bold uppercase text-white/60">{group}</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {shown
              .filter((d) => d.group === group)
              .map((d) => {
                const on = addons.some((a) => a.type === d.type);
                return (
                  <button
                    key={d.type}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      onChange(toggleAddon(addons, d.type));
                      setSelected(on ? null : d.type);
                    }}
                    className={`rounded-xl border p-1 ${on ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 bg-white/[0.03] hover:border-white/30'}`}
                  >
                    {pictures.get(d.type) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pictures.get(d.type)} alt="" className="w-full aspect-square" />
                    ) : (
                      <span className="block w-full aspect-square" />
                    )}
                    <span className="block text-[10px] text-white/80 truncate">{d.label}</span>
                  </button>
                );
              })}
          </div>
        </section>
      ))}

      {current && (
        <section className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap gap-1.5">
            {addons.map((a) => (
              <button
                key={a.type}
                type="button"
                onClick={() => setSelected(a.type)}
                className={`rounded-full px-2 py-0.5 text-[10px] ${a.type === current.type ? 'bg-amber-500/30 text-amber-100' : 'bg-white/10 text-white/70'}`}
              >
                {weaponAddonDef(a.type).label}
              </button>
            ))}
          </div>
          <div className="flex gap-4">
            {(['color', 'accent'] as const).map((key) => (
              <label key={key} className="flex items-center gap-1.5 text-[11px] text-white/70">
                <input type="color" value={current[key]} onChange={(e) => patch({ [key]: e.target.value }, key)} className="w-9 h-8 rounded bg-transparent cursor-pointer" />
                {key === 'color' ? 'Body' : 'Trim & light'}
              </label>
            ))}
          </div>
          {range('Size', 'size', 0.6, 1.6, 0.05)}
          {range('Back / forward', 'along', -0.3, 0.3, 0.005)}
          {range('Closer / further', 'lift', -0.08, 0.08, 0.002)}
        </section>
      )}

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
