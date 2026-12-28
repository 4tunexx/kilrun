'use client';

/**
 * Weapon Skin Maker — Kilrun Engine map editor studio.
 *
 * Design a weapon skin (paint, pattern, holo / foil / chrome / glow finishes,
 * stickers & text), preview it live on any catalog weapon, then publish it to
 * this map's in-match Buy Menu and/or the platform VP store.
 *
 * Rendering is shared with the game (effects/weapon-skin-material.ts), so the
 * preview is exactly what players see in a match.
 */

import { useUnsavedGuard } from './studio-guard';
import { StudioSearch, matchesSearch } from './studio-tools';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { renderInked } from '@/components/game/renderer/cel-shading';
import { createPortal } from 'react-dom';
import {
  Brush,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Dice5,
  Download,
  Eraser,
  Grid3x3,
  ImagePlus,
  Layers,
  MousePointerClick,
  Palette,
  RotateCcw,
  Redo2,
  RotateCw,
  Save,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  Type,
  Undo2,
  Upload,
  Crosshair,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CATALOG_WEAPONS } from '@/lib/weapon-catalog';
import { weaponModelUnitScale } from '@shared/weapon-pack';
import {
  DEFAULT_WEAPON_SKIN_DESIGN,
  FINISH_DEFAULTS,
  MAX_WEAPON_STICKERS,
  WEAPON_SKIN_FINISHES,
  WEAPON_SKIN_LOOKS,
  WEAPON_SKIN_PATTERNS,
  WEAPON_SKIN_PRESETS,
  cloneWeaponSkinDesign,
  sanitizeWeaponSkinDesign,
  type WeaponSkinDecal,
  type WeaponSkinDesign,
  type WeaponSkinFinish,
} from '@/lib/weapon-skin-design';
import { WEAPON_STICKERS } from '@/lib/weapon-stickers';
import {
  applyWeaponSkinDesign,
  removeWeaponSkinDesign,
  weaponSkinDecalPoint,
} from '../effects/weapon-skin-material';
import { captureSkinShot } from './skin-stage';
import { WeaponAddonsPanel } from './weapon-addons-panel';
import { AddonGizmo, type AddonTool } from './weapon-addon-gizmo';
import { loadAnimatedPrefab } from './model-scan';
import { ensureShopSettings, type MapDocument, type MapShopSkin } from './map-document';
import { persistEditorImageFile } from '@/lib/engine/platform-client';
import { defaultAttachment, skinConfigToJson, type PlayerSkinPreset } from '@/lib/player-skins';
import { weaponClassForUrl, weaponSkinSlot } from '@/lib/weapon-skin-slots';

type Tab = 'paint' | 'pattern' | 'finish' | 'stickers' | 'publish' | 'addons';
type ShopMode = 'horde' | 'competitive' | 'deathrun';

const LIBRARY_KEY = 'kilrun.weapon-skin-designs.v1';

type LibraryEntry = {
  id: string;
  name: string;
  design: WeaponSkinDesign;
  weaponId: string;
  thumbnail?: string;
  updatedAt: string;
};

function readLibrary(): LibraryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    const parsed = raw ? (JSON.parse(raw) as LibraryEntry[]) : [];
    return Array.isArray(parsed)
      ? parsed
          .map((e) => ({ ...e, design: sanitizeWeaponSkinDesign(e.design)! }))
          .filter((e) => !!e.design)
      : [];
  } catch {
    return [];
  }
}

function writeLibrary(list: LibraryEntry[]) {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    /* storage full / private mode — library is a convenience only */
  }
}

function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24) || 'skin'
  );
}

function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function randomHex(rnd: () => number) {
  const h = Math.floor(rnd() * 360);
  const s = 55 + rnd() * 40;
  const l = 25 + rnd() * 45;
  const c = new THREE.Color().setHSL(h / 360, s / 100, l / 100);
  return `#${c.getHexString()}`;
}

// ─── Small UI atoms ─────────────────────────────────────────────────────────

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-[10px] text-white/50">
      <span className="w-28 shrink-0 leading-tight">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-2">{children}</div>
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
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
    <Row label={label}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-amber-400"
        aria-label={label}
      />
      <span className="w-14 text-right tabular-nums text-white/70">
        {step >= 1 ? value.toFixed(0) : value.toFixed(2)}
      </span>
    </Row>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  // A code being typed is not a colour yet: keep it here until it is.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Row label={label}>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-10 rounded border border-white/15 bg-transparent cursor-pointer"
        aria-label={label}
      />
      <input
        type="text"
        value={draft ?? value}
        maxLength={7}
        onChange={(e) => {
          const v = e.target.value.trim();
          setDraft(v);
          const code = v.replace(/^#?/, '#');
          if (/^#[0-9a-f]{6}$/i.test(code)) onChange(code);
        }}
        onBlur={() => setDraft(null)}
        className="w-20 rounded bg-black/40 border border-white/10 px-1.5 py-1 text-[10px] font-mono text-white/80"
        aria-label={`${label} hex`}
      />
    </Row>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
        checked
          ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
          : 'border-white/10 bg-white/5 text-white/45 hover:text-white/75'
      }`}
    >
      {label}
    </button>
  );
}

/** Same collapsible section as Weapon Editor / Combat Editor. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-amber-300/80 hover:bg-white/5"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        {title}
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && <div className="px-3 pb-3 space-y-2">{children}</div>}
    </div>
  );
}

const FINISH_LABEL: Record<WeaponSkinFinish, string> = {
  matte: 'Matte',
  gloss: 'Gloss',
  metallic: 'Metallic',
  chrome: 'Chrome',
  foil: 'Foil',
  holo: 'Holo',
  pearl: 'Pearl',
  glow: 'Glow',
  glitter: 'Glitter',
};

const FINISH_SWATCH: Record<WeaponSkinFinish, string> = {
  matte: 'linear-gradient(135deg,#475569,#334155)',
  gloss: 'linear-gradient(135deg,#94a3b8,#1e293b 60%,#e2e8f0)',
  metallic: 'linear-gradient(135deg,#9ca3af,#4b5563,#d1d5db)',
  chrome: 'linear-gradient(135deg,#f8fafc,#64748b 45%,#f1f5f9 55%,#334155)',
  foil: 'linear-gradient(135deg,#fde68a,#f472b6,#60a5fa,#fde68a)',
  holo: 'linear-gradient(135deg,#a78bfa,#22d3ee,#a3e635,#f472b6,#a78bfa)',
  pearl: 'linear-gradient(135deg,#fdf2f8,#c7d2fe,#fbcfe8)',
  glow: 'radial-gradient(circle,#22d3ee,#0e7490 50%,#020617)',
  glitter: 'radial-gradient(circle at 30% 30%,#fff 0 2px,transparent 3px),radial-gradient(circle at 70% 60%,#fff 0 1px,transparent 2px),linear-gradient(135deg,#312e81,#0f172a)',
};

// ─── Preview loader (same sizing path as in-game) ───────────────────────────

async function loadPreviewWeapon(src: string): Promise<THREE.Object3D> {
  const { root } = await loadAnimatedPrefab(src);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const c = box.getCenter(new THREE.Vector3());
    root.position.x -= c.x;
    root.position.z -= c.z;
    root.position.y -= box.min.y;
  }
  const unit = new THREE.Group();
  const s = weaponModelUnitScale(src);
  if (s !== 1) {
    root.position.multiplyScalar(s);
    root.scale.multiplyScalar(s);
  }
  unit.add(root);
  return unit;
}

/**
 * Best default sticker spot: cast a grid of rays at the weapon's side and pick
 * the cell with the most solid neighbours (receiver / slide, not the gaps
 * between magazine, grip and stock).
 */
function suggestDecalSpot(weapon: THREE.Object3D): { x: number; y: number } {
  weapon.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(weapon);
  if (box.isEmpty()) return { x: 0.5, y: 0.5 };
  const COLS = 24;
  const ROWS = 10;
  const hits: Array<THREE.Vector3 | null> = [];
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3(0, 0, -1).transformDirection(weapon.matrixWorld);
  const inv = weapon.matrixWorld.clone().invert();
  const localBox = new THREE.Box3();
  weapon.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    localBox.union(mesh.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(mesh.matrixWorld)));
  });
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const lx = localBox.min.x + ((c + 0.5) / COLS) * (localBox.max.x - localBox.min.x);
      const ly = localBox.min.y + ((r + 0.5) / ROWS) * (localBox.max.y - localBox.min.y);
      const origin = new THREE.Vector3(lx, ly, localBox.max.z + 1).applyMatrix4(weapon.matrixWorld);
      ray.set(origin, dir);
      hits.push(ray.intersectObject(weapon, true)[0]?.point ?? null);
    }
  }
  let best = -1;
  let bestScore = -1;
  for (let r = 1; r < ROWS - 1; r++) {
    for (let c = 1; c < COLS - 1; c++) {
      let score = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -2; dc <= 2; dc++) {
        const cc = c + dc;
        if (cc >= 0 && cc < COLS && hits[(r + dr) * COLS + cc]) score++;
      }
      // Prefer the middle of the gun slightly over the extremes.
      score -= Math.abs(c / COLS - 0.5) * 2;
      if (score > bestScore) {
        bestScore = score;
        best = r * COLS + c;
      }
    }
  }
  const point = best >= 0 ? hits[best] : null;
  return (point && weaponSkinDecalPoint(weapon, point)) || { x: 0.5, y: 0.5 };
}

// ─── Main component ─────────────────────────────────────────────────────────

export function WeaponSkinMaker({
  doc,
  isMobile,
  onClose,
  onSaveSkins,
  onPublishStore,
  toast,
}: {
  doc: MapDocument;
  isMobile?: boolean;
  onClose: () => void;
  /** Persist the map's buy-menu skin list (undoable map edit). */
  onSaveSkins: (skins: MapShopSkin[]) => void;
  /** Publish to the platform VP store (staff only). */
  onPublishStore?: (payload: {
    itemName: string;
    itemSku: string;
    cosmeticSlot: string;
    vpPrice: number;
    imageUrl?: string;
    cosmeticConfig: Record<string, unknown>;
  }) => Promise<void>;
  toast: (opts: { title?: React.ReactNode; description?: React.ReactNode; variant?: 'default' | 'destructive' }) => void;
}) {
  const weapons = useMemo(
    () => CATALOG_WEAPONS.filter((w) => !!w.modelUrl).map((w) => ({ id: w.id, label: w.label, url: w.modelUrl })),
    []
  );
  const [weaponId, setWeaponId] = useState<string>(
    () => weapons.find((w) => w.id === 'pack_ar_4')?.id ?? weapons[0]?.id ?? ''
  );
  const weaponUrl = weapons.find((w) => w.id === weaponId)?.url ?? '';

  const [design, setDesignRaw] = useState<WeaponSkinDesign>(() =>
    cloneWeaponSkinDesign(WEAPON_SKIN_PRESETS[0]!.design)
  );
  const [name, setName] = useState('Holo Prism');
  const [price, setPrice] = useState(150);
  const [vpPrice, setVpPrice] = useState(250);
  const [modes, setModes] = useState<ShopMode[]>(['deathrun', 'horde', 'competitive']);
  const [editingSkinId, setEditingSkinId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('paint');
  const [selectedDecal, setSelectedDecal] = useState<string | null>(null);
  const [selectedAddon, setSelectedAddon] = useState<string | null>(null);
  const [addonTool, setAddonTool] = useState<AddonTool>('translate');
  const [placeMode, setPlaceMode] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [bg, setBg] = useState<'studio' | 'dark' | 'map'>('studio');
  const [busy, setBusy] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibraryEntry[]>(() => readLibrary());
  const [query, setQuery] = useState('');
  const [loadingWeapon, setLoadingWeapon] = useState(false);

  const designKey = JSON.stringify([design, name, price, vpPrice, modes]);
  const savedKey = useRef(designKey);
  useUnsavedGuard('the Skin Maker', designKey !== savedKey.current);
  const [, setSavedTick] = useState(0);
  const markSaved = () => {
    savedKey.current = designKey;
    setSavedTick((n) => n + 1);
  };

  // ── Undo / redo (slider drags coalesce into one step) ─────────────────────
  const undoRef = useRef<WeaponSkinDesign[]>([]);
  const redoRef = useRef<WeaponSkinDesign[]>([]);
  const lastCommitRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const [, forceHistory] = useState(0);

  const setDesign = useCallback(
    (updater: (d: WeaponSkinDesign) => WeaponSkinDesign, coalesceKey = '') => {
      setDesignRaw((prev) => {
        const now = Date.now();
        const last = lastCommitRef.current;
        if (!coalesceKey || last.key !== coalesceKey || now - last.at > 700) {
          undoRef.current.push(prev);
          if (undoRef.current.length > 80) undoRef.current.shift();
          redoRef.current = [];
        }
        lastCommitRef.current = { key: coalesceKey, at: now };
        return updater(cloneWeaponSkinDesign(prev));
      });
      forceHistory((n) => n + 1);
    },
    []
  );

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    setDesignRaw((cur) => {
      redoRef.current.push(cur);
      return prev;
    });
    lastCommitRef.current = { key: '', at: 0 };
    forceHistory((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    setDesignRaw((cur) => {
      undoRef.current.push(cur);
      return next;
    });
    lastCommitRef.current = { key: '', at: 0 };
    forceHistory((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const patchBase = (p: Partial<WeaponSkinDesign['base']>, key = 'base') =>
    setDesign((d) => ({ ...d, base: { ...d.base, ...p } }), key);
  const patchPattern = (p: Partial<WeaponSkinDesign['pattern']>, key = 'pattern') =>
    setDesign((d) => ({ ...d, pattern: { ...d.pattern, ...p } }), key);
  const patchFinish = (p: Partial<WeaponSkinDesign['finish']>, key = 'finish') =>
    setDesign((d) => ({ ...d, finish: { ...d.finish, ...p } }), key);
  const patchDecal = (id: string, p: Partial<WeaponSkinDecal>, key = `decal:${id}`) =>
    setDesign((d) => ({ ...d, decals: d.decals.map((x) => (x.id === id ? { ...x, ...p } : x)) }), key);

  // ── Three.js preview ──────────────────────────────────────────────────────
  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const weaponRef = useRef<THREE.Object3D | null>(null);
  const orbitRef = useRef({ yaw: 0.6, pitch: 0.18, dist: 1.6, dragging: false, moved: 0, x: 0, y: 0 });
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const placeModeRef = useRef(placeMode);
  placeModeRef.current = placeMode;
  const selectedDecalRef = useRef(selectedDecal);
  selectedDecalRef.current = selectedDecal;
  const patchDecalRef = useRef(patchDecal);
  patchDecalRef.current = patchDecal;

  // Drag handles on the piece picked in the Add-ons tab.
  const gizmoRef = useRef<AddonGizmo | null>(null);
  const gizmoWant = useRef<{ id: string | null; tool: AddonTool }>({ id: null, tool: 'translate' });
  gizmoWant.current = { id: tab === 'addons' ? selectedAddon : null, tool: addonTool };
  const syncGizmo = () => gizmoRef.current?.attach(weaponRef.current, gizmoWant.current.id, gizmoWant.current.tool);
  const commitAddonRef = useRef<ConstructorParameters<typeof AddonGizmo>[3]>(() => {});
  commitAddonRef.current = (id, patch) =>
    setDesign((d) => ({ ...d, addons: (d.addons ?? []).map((a) => (a.id === id ? { ...a, ...patch(a) } : a)) }));
  const pickAddonRef = useRef<(id: string) => void>(() => {});
  pickAddonRef.current = (id) => {
    setSelectedAddon(id);
    setTab('addons');
  };
  useEffect(syncGizmo, [tab, selectedAddon, addonTool]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 50);
    cameraRef.current = camera;

    // Lighting mirrors the match renderer (hemi + key + rim), no env map,
    // so finishes read the same as they will in game.
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1c2333, 0.9));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(2.5, 4, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x93c5fd, 1.2);
    rim.position.set(-3, 2, -3);
    scene.add(rim);
    const fill = new THREE.PointLight(0xf0abfc, 0.6, 10);
    fill.position.set(-1.5, -0.5, 2);
    scene.add(fill);

    const pivot = new THREE.Group();
    scene.add(pivot);
    pivotRef.current = pivot;

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const raycaster = new THREE.Raycaster();
    // Effects are clouds of points: only a near miss should count.
    raycaster.params.Points.threshold = 0.012;
    const el = renderer.domElement;
    const gizmo = new AddonGizmo(camera, el, scene, (id, patch) => commitAddonRef.current(id, patch));
    gizmoRef.current = gizmo;
    const aim = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
        camera
      );
    };
    /** The sticker follows the pointer over the gun. False if it missed. */
    const stickAt = (e: PointerEvent) => {
      const weapon = weaponRef.current;
      const decalId = selectedDecalRef.current;
      if (!weapon || !decalId) return false;
      aim(e);
      const hit = raycaster.intersectObject(weapon, true).find((h) => !h.object.userData.addonPart);
      if (!hit) return false;
      const pt = weaponSkinDecalPoint(weapon, hit.point);
      if (!pt) return false;
      // Hits on the far (-Z) side mirror X, same as the shader.
      const nWorld = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);
      const nLocal = nWorld?.clone().transformDirection(weapon.matrixWorld.clone().invert());
      const x = nLocal && nLocal.z < 0 ? 1 - pt.x : pt.x;
      patchDecalRef.current(decalId, { x, y: pt.y }, 'place');
      return true;
    };
    let sticking = false;
    const onDown = (e: PointerEvent) => {
      // A drag handle takes the pointer, not the camera.
      if (gizmo.busy) return;
      if (placeModeRef.current && stickAt(e)) {
        sticking = true;
        el.setPointerCapture(e.pointerId);
        return;
      }
      const o = orbitRef.current;
      o.dragging = true;
      o.moved = 0;
      o.x = e.clientX;
      o.y = e.clientY;
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (sticking) {
        stickAt(e);
        return;
      }
      const o = orbitRef.current;
      if (!o.dragging) return;
      const dx = e.clientX - o.x;
      const dy = e.clientY - o.y;
      o.moved += Math.abs(dx) + Math.abs(dy);
      o.yaw -= dx * 0.01;
      o.pitch = THREE.MathUtils.clamp(o.pitch + dy * 0.008, -1.2, 1.2);
      o.x = e.clientX;
      o.y = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      const o = orbitRef.current;
      if (sticking) {
        sticking = false;
        return;
      }
      const clicked = o.dragging && o.moved <= 6;
      o.dragging = false;
      if (!clicked || placeModeRef.current) return;
      // A click on a fitted piece selects it.
      const weapon = weaponRef.current;
      if (!weapon) return;
      aim(e);
      for (const hit of raycaster.intersectObject(weapon, true)) {
        for (let n: THREE.Object3D | null = hit.object; n && n !== weapon; n = n.parent) {
          if (n.userData.addonId) return pickAddonRef.current(n.userData.addonId as string);
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const o = orbitRef.current;
      o.dist = THREE.MathUtils.clamp(o.dist * (1 + Math.sign(e.deltaY) * 0.08), 0.4, 6);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });

    let raf = 0;
    let last = performance.now();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const o = orbitRef.current;
      // Holding still while a piece is being placed.
      if (autoRotateRef.current && !o.dragging && !gizmoWant.current.id) o.yaw += dt * 0.45;
      camera.position.set(
        Math.sin(o.yaw) * Math.cos(o.pitch) * o.dist,
        Math.sin(o.pitch) * o.dist,
        Math.cos(o.yaw) * Math.cos(o.pitch) * o.dist
      );
      camera.lookAt(0, 0, 0);
      renderInked(renderer, scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('wheel', onWheel);
      gizmo.dispose();
      gizmoRef.current = null;
      if (weaponRef.current) removeWeaponSkinDesign(weaponRef.current);
      renderer.dispose();
      if (el.parentElement === host) host.removeChild(el);
      rendererRef.current = null;
      sceneRef.current = null;
      pivotRef.current = null;
      weaponRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(
      bg === 'studio' ? 0x1b2333 : bg === 'dark' ? 0x05070c : doc.environment?.skyColor ?? 0x6b8fb8
    );
  }, [bg, doc.environment]);

  // Load the preview weapon.
  const applySeqRef = useRef(0);
  const designRef = useRef(design);
  designRef.current = design;
  useEffect(() => {
    if (!weaponUrl) return;
    let cancelled = false;
    setLoadingWeapon(true);
    void loadPreviewWeapon(weaponUrl)
      .then(async (weapon) => {
        if (cancelled) return;
        const pivot = pivotRef.current;
        if (!pivot) return;
        if (weaponRef.current) {
          gizmoRef.current?.detach();
          removeWeaponSkinDesign(weaponRef.current);
          pivot.remove(weaponRef.current);
        }
        // Centre the weapon on the orbit pivot and frame it.
        const box = new THREE.Box3().setFromObject(weapon);
        const c = box.getCenter(new THREE.Vector3());
        weapon.position.sub(c);
        const size = box.getSize(new THREE.Vector3());
        orbitRef.current.dist = Math.max(0.5, Math.max(size.x, size.y, size.z) * 1.6);
        pivot.add(weapon);
        weaponRef.current = weapon;
        await applyWeaponSkinDesign(weapon, designRef.current);
        syncGizmo();
      })
      .catch((err) => {
        console.warn('[skin maker] weapon load failed', err);
        toast({ title: 'Weapon model failed to load', variant: 'destructive' });
      })
      .finally(() => {
        if (!cancelled) setLoadingWeapon(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weaponUrl]);

  // Re-skin on every design change (debounced; stale results dropped).
  useEffect(() => {
    const seq = ++applySeqRef.current;
    const t = window.setTimeout(() => {
      const weapon = weaponRef.current;
      if (!weapon || seq !== applySeqRef.current) return;
      void applyWeaponSkinDesign(weapon, design).then(syncGizmo);
    }, 90);
    return () => window.clearTimeout(t);
  }, [design]);

  // ── Actions ───────────────────────────────────────────────────────────────
  const applyPreset = (id: string) => {
    const look = WEAPON_SKIN_LOOKS.find((x) => x.id === id);
    const p = look ?? WEAPON_SKIN_PRESETS.find((x) => x.id === id);
    if (!p) return;
    // A finished look brings its own pieces; a paint job keeps the ones fitted.
    setDesign((d) => ({ ...cloneWeaponSkinDesign(p.design), addons: look ? structuredClone(look.design.addons) : d.addons }));
    if (look) setSelectedAddon(null);
    setName(p.label);
    setEditingSkinId(null);
  };

  const randomize = () => {
    const rnd = Math.random;
    const patterns = WEAPON_SKIN_PATTERNS.filter((p) => p !== 'none');
    const finish = WEAPON_SKIN_FINISHES[Math.floor(rnd() * WEAPON_SKIN_FINISHES.length)]!;
    setDesign((d) => ({
      ...d,
      base: {
        mode: (['solid', 'gradient', 'radial'] as const)[Math.floor(rnd() * 3)]!,
        colorA: randomHex(rnd),
        colorB: randomHex(rnd),
        angle: Math.round(rnd() * 180),
      },
      pattern: {
        ...d.pattern,
        type: patterns[Math.floor(rnd() * patterns.length)]!,
        color: randomHex(rnd),
        color2: randomHex(rnd),
        opacity: 0.4 + rnd() * 0.6,
        scale: [0.5, 1, 1.5, 2][Math.floor(rnd() * 4)]!,
        rotation: [0, 0, 45, 90][Math.floor(rnd() * 4)]!,
        seed: Math.floor(rnd() * 9999),
        glow: finish === 'glow',
      },
      finish: { ...d.finish, ...FINISH_DEFAULTS[finish], type: finish, glowColor: randomHex(rnd) },
    }));
  };

  const defaultSpot = () => (weaponRef.current ? suggestDecalSpot(weaponRef.current) : { x: 0.5, y: 0.5 });

  const stickersFull = design.decals.length >= MAX_WEAPON_STICKERS;

  const addReadySticker = (url: string) => {
    if (stickersFull) return;
    const id = newId('decal');
    const spot = defaultSpot();
    setDesign((d) => ({
      ...d,
      decals: [...d.decals, { id, imageUrl: url, color: '#ffffff', ...spot, size: 0.18, rotation: 0, opacity: 1, glow: false }],
    }));
    setSelectedDecal(id);
    setPlaceMode(true);
  };

  const addTextDecal = () => {
    if (stickersFull) return;
    const id = newId('decal');
    const spot = defaultSpot();
    setDesign((d) => ({
      ...d,
      decals: [
        ...d.decals,
        { id, text: 'KILRUN', color: '#ffffff', ...spot, size: 0.16, rotation: 0, opacity: 1, glow: false },
      ],
    }));
    setSelectedDecal(id);
  };

  const imageInputRef = useRef<HTMLInputElement>(null);
  const addImageDecal = async (file: File) => {
    setBusy('Uploading sticker…');
    try {
      let url: string;
      try {
        url = await persistEditorImageFile(file, 'weapon-skin');
      } catch {
        // Offline / not linked — keep it local as a data URL (small images only).
        if (file.size > 400_000) throw new Error('Sticker too large to embed — link the live game to upload.');
        url = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(r.error);
          r.readAsDataURL(file);
        });
      }
      const id = newId('decal');
      const spot = defaultSpot();
      setDesign((d) => ({
        ...d,
        decals: [
          ...d.decals,
          { id, imageUrl: url, color: '#ffffff', ...spot, size: 0.12, rotation: 0, opacity: 1, glow: false },
        ],
      }));
      setSelectedDecal(id);
      setPlaceMode(true);
    } catch (err) {
      toast({
        title: 'Sticker upload failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setBusy(null);
    }
  };

  /** Snapshot the preview into a shop thumbnail (uploaded, data-URL fallback). */
  const captureThumbnail = async (): Promise<string | undefined> => {
    const renderer = rendererRef.current;
    if (!renderer) return undefined;
    const src = renderer.domElement;
    const out = document.createElement('canvas');
    out.width = 256;
    out.height = 160;
    const ctx = out.getContext('2d');
    if (!ctx) return undefined;
    const ar = src.width / Math.max(1, src.height);
    const target = out.width / out.height;
    let sw = src.width;
    let sh = src.height;
    if (ar > target) sw = sh * target;
    else sh = sw / target;
    ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) return undefined;
    try {
      return await persistEditorImageFile(
        new File([blob], `${slug(name)}.jpg`, { type: 'image/jpeg' }),
        'weapon-skin'
      );
    } catch {
      return out.toDataURL('image/jpeg', 0.7);
    }
  };

  /** Large, sharp picture of the finished weapon for anything that is sold. */
  const captureShopShot = async (): Promise<string | undefined> => {
    const weapon = weapons.find((w) => w.id === weaponId);
    const shot = weapon
      ? await captureSkinShot(
          [
            {
              ...defaultAttachment('weapon', 'weapon'),
              primitive: undefined,
              customModelUrl: weapon.url,
              weaponSkinDesign: cloneWeaponSkinDesign(design),
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
          'weapon'
        )
      : null;
    return shot ?? undefined;
  };

  /** Uploads the shop picture; the small preview snapshot stands in if that fails. */
  const hostedShopShot = async (): Promise<string | undefined> => {
    const shot = await captureShopShot();
    if (!shot) return captureThumbnail();
    try {
      const blob = await (await fetch(shot)).blob();
      return await persistEditorImageFile(
        new File([blob], `${slug(name)}.png`, { type: 'image/png' }),
        'weapon-skin'
      );
    } catch {
      return captureThumbnail();
    }
  };

  const existingSkins = useMemo(() => ensureShopSettings(doc).skins ?? [], [doc]);

  const publishToBuyMenu = async () => {
    if (!name.trim()) {
      toast({ title: 'Give the skin a name first', variant: 'destructive' });
      return;
    }
    if (!modes.length) {
      toast({ title: 'Pick at least one mode', variant: 'destructive' });
      return;
    }
    setBusy('Publishing to Buy Menu…');
    try {
      const thumb = await hostedShopShot();
      const id = editingSkinId ?? `skin_${slug(name)}_${Math.random().toString(36).slice(2, 6)}`;
      const prior = existingSkins.find((s) => s.id === id);
      const entry: MapShopSkin = {
        id,
        label: name.trim(),
        description: design.paint === false ? 'Weapon add-ons' : `${FINISH_LABEL[design.finish.type]} · Skin Maker`,
        shopPrice: Math.max(0, Math.round(price)),
        textureUrl: thumb ?? prior?.textureUrl ?? '',
        design: cloneWeaponSkinDesign(design),
        previewWeaponId: weaponId,
        enabled: true,
        modes: [...modes],
        sortOrder: prior?.sortOrder ?? existingSkins.length,
      };
      const next = prior
        ? existingSkins.map((s) => (s.id === id ? entry : s))
        : [...existingSkins, entry];
      onSaveSkins(next);
      markSaved();
      setEditingSkinId(id);
      toast({
        title: prior ? 'Skin updated in Buy Menu' : 'Skin added to Buy Menu',
        description: `${entry.label} · ${entry.shopPrice} cr · ${modes.join(', ')}`,
      });
    } finally {
      setBusy(null);
    }
  };

  const publishToStore = async () => {
    if (!onPublishStore) return;
    setBusy('Publishing to VP Store…');
    try {
      // The server turns this data picture into a hosted image.
      const thumb = (await captureShopShot()) ?? (await captureThumbnail());
      const weapon = weapons.find((w) => w.id === weaponId);
      const att = defaultAttachment('weapon', 'weapon');
      const preset: PlayerSkinPreset = {
        id: editingSkinId ?? `wskin_${slug(name)}`,
        name: name.trim() || 'Weapon Skin',
        baseModelKey: 'any',
        primarySlot: 'weapon',
        attachments: [
          {
            ...att,
            primitive: undefined,
            customModelUrl: weapon?.url,
            weaponSkinDesign: cloneWeaponSkinDesign(design),
            // A finish: it paints the player's weapon and carries no stats.
            weapon: undefined,
            attachMode: 'bone',
            bone: 'hand_r',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        shopPrice: vpPrice,
      };
      await onPublishStore({
        itemName: preset.name,
        itemSku: `weapon_skin_${slug(preset.name).slice(0, 40)}_${weaponId}`.slice(0, 80),
        vpPrice: Math.max(0, Math.round(vpPrice)),
        imageUrl: thumb ?? undefined,
        cosmeticSlot: weaponSkinSlot(weaponClassForUrl(weapon?.url) ?? 'rifle'),
        cosmeticConfig: skinConfigToJson(preset),
      });
      // Kept in the library, so a sold skin can be opened and changed again.
      await saveToLibrary();
    } finally {
      setBusy(null);
    }
  };

  const saveToLibrary = async () => {
    const thumb = await captureThumbnail();
    const entry: LibraryEntry = {
      id: newId('lib'),
      name: name.trim() || 'Untitled skin',
      design: cloneWeaponSkinDesign(design),
      weaponId,
      thumbnail: thumb,
      updatedAt: new Date().toISOString(),
    };
    const next = [entry, ...library.filter((e) => e.name !== entry.name)];
    markSaved();
      setLibrary(next);
    writeLibrary(next);
    toast({ title: 'Saved to your skin library', description: entry.name });
  };

  const loadDesign = (d: WeaponSkinDesign, label: string, skinId: string | null, wId?: string) => {
    setDesign(() => cloneWeaponSkinDesign(d));
    setName(label);
    setEditingSkinId(skinId);
    if (wId && weapons.some((w) => w.id === wId)) setWeaponId(wId);
  };

  const exportJson = async () => {
    const text = JSON.stringify({ kind: 'kilrun_weapon_skin', name, design }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Skin JSON copied to clipboard' });
    } catch {
      const blob = new Blob([text], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${slug(name)}.kilrun-skin.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { name?: string; design?: unknown };
      const d = sanitizeWeaponSkinDesign(parsed.design ?? parsed);
      if (!d) throw new Error('Not a Kilrun skin file');
      loadDesign(d, parsed.name || 'Imported skin', null);
      toast({ title: 'Skin imported' });
    } catch (err) {
      toast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      });
    }
  };

  const selDecal = design.decals.find((d) => d.id === selectedDecal) ?? null;

  // ── Render ────────────────────────────────────────────────────────────────
  const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: 'paint', label: 'Paint', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'pattern', label: 'Pattern', icon: <Grid3x3 className="w-3.5 h-3.5" /> },
    { id: 'finish', label: 'Finish', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'stickers', label: 'Stickers', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'addons', label: 'Add-ons', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'publish', label: 'Publish', icon: <ShoppingCart className="w-3.5 h-3.5" /> },
  ];

  const workshop = (
    <div
      className={
        isMobile
          ? 'flex flex-col h-full min-h-0 min-w-0 w-full bg-[#0e1520] text-white overflow-hidden'
          : 'fixed inset-0 z-[10020] grid grid-cols-[minmax(0,1fr)_480px] grid-rows-[auto_auto_minmax(0,1fr)_auto] bg-[#0e1520] text-white overflow-hidden'
      }
    >
      {/* Header — same chrome as Weapon Editor / Combat Editor */}
      <div className="col-span-2 flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#121a24] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Brush className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-sm font-black text-white tracking-tight truncate">Skin Maker</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={!undoRef.current.length}
            className="rounded-lg p-1.5 hover:bg-white/10 text-white/60 disabled:opacity-30"
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!redoRef.current.length}
            className="rounded-lg p-1.5 hover:bg-white/10 text-white/60 disabled:opacity-30"
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-white/10 text-white/60"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="col-start-2 row-start-2 flex flex-wrap gap-1 px-3 py-2 border-b border-l border-white/10 shrink-0" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
              tab === t.id
                ? 'bg-amber-500/30 border border-amber-400/50 text-amber-100'
                : 'text-white/50 hover:text-white/80 hover:bg-white/5'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div className="col-start-2 row-start-3 flex-1 min-h-0 overflow-y-auto border-l border-white/10 px-3 py-3 space-y-3">
        {tab === 'addons' && (
          <WeaponAddonsPanel
            addons={design.addons ?? []}
            selected={selectedAddon}
            onSelect={setSelectedAddon}
            paint={design.paint !== false}
            melee={weaponClassForUrl(weaponUrl) === 'melee'}
            onChange={(addons, key) => setDesign((d) => ({ ...d, addons }), key)}
            onPaint={(paint) => setDesign((d) => ({ ...d, paint }))}
            onKit={(label, addons) => {
              setDesign((d) => ({ ...d, addons }));
              setName(`${label} kit`);
              setEditingSkinId(null);
            }}
            onPublish={() => setTab('publish')}
          />
        )}

        {tab === 'paint' && (
          <Section title="Finished skins (paint, pieces and stickers)">
            <div className="grid grid-cols-3 gap-1.5">
              {WEAPON_SKIN_LOOKS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="rounded-lg border border-white/10 bg-white/5 p-1 text-left hover:border-amber-400/50 hover:bg-white/10"
                >
                  <span
                    className="block h-8 w-full rounded mb-0.5"
                    style={{ background: `linear-gradient(${p.design.base.angle}deg, ${p.design.base.colorA}, ${p.design.base.colorB})` }}
                  />
                  <span className="block text-[11px] font-semibold text-white/85 truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </Section>
        )}

        {tab === 'paint' && (
          <Section title="Starter Looks">
            <StudioSearch value={query} onChange={setQuery} placeholder="Search presets" />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={randomize}
                className="flex flex-col items-center justify-center gap-0.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-1 py-1.5 text-[9px] font-bold text-amber-100 hover:bg-amber-500/25"
                title="Randomize"
              >
                <Dice5 className="w-4 h-4" />
                Random
              </button>
              {WEAPON_SKIN_PRESETS.filter((p) => matchesSearch(query, p.label, p.id)).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="rounded-lg border border-white/10 bg-white/5 p-1 text-left hover:border-amber-400/50 hover:bg-white/10"
                >
                  <span
                    className="block h-5 w-full rounded mb-0.5"
                    style={{
                      background: `linear-gradient(${p.design.base.angle}deg, ${p.design.base.colorA}, ${p.design.base.colorB})`,
                      boxShadow:
                        p.design.finish.glowIntensity > 0 ? `0 0 8px ${p.design.finish.glowColor}` : undefined,
                    }}
                  />
                  <span className="block text-[9px] font-bold text-white/75 truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </Section>
        )}
        {tab === 'paint' && (
          <>
            <Section title="Base coat">
              <div className="flex gap-1.5">
                {(['solid', 'gradient', 'radial'] as const).map((m) => (
                  <Toggle key={m} label={m} checked={design.base.mode === m} onChange={() => patchBase({ mode: m }, '')} />
                ))}
              </div>
              <ColorField label="Color A" value={design.base.colorA} onChange={(v) => patchBase({ colorA: v }, 'colorA')} />
              {design.base.mode !== 'solid' && (
                <ColorField label="Color B" value={design.base.colorB} onChange={(v) => patchBase({ colorB: v }, 'colorB')} />
              )}
              {design.base.mode === 'gradient' && (
                <Slider label="Angle" value={design.base.angle} min={0} max={360} step={1} onChange={(v) => patchBase({ angle: v }, 'angle')} />
              )}
            </Section>
            <Section title="Coverage">
              <Slider
                label="Keep part shading"
                value={design.finish.preserveParts}
                min={0}
                max={1}
                onChange={(v) => patchFinish({ preserveParts: v }, 'preserve')}
              />
              <Slider label="Tile size (m)" value={design.tileSize} min={0.1} max={3} onChange={(v) => setDesign((d) => ({ ...d, tileSize: v }), 'tile')} />
              <Slider label="Battle wear" value={design.finish.wear} min={0} max={1} onChange={(v) => patchFinish({ wear: v }, 'wear')} />
              <p className="text-[9px] text-white/35 leading-snug">
                Keep part shading lets wood, grips and metal parts stay readable under the paint. Wear adds scratches and grime.
              </p>
            </Section>
          </>
        )}

        {tab === 'pattern' && (
          <>
            <Section title="Pattern">
              <div className="grid grid-cols-4 gap-1">
                {WEAPON_SKIN_PATTERNS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => patchPattern({ type: p }, '')}
                    className={`rounded-lg border px-1 py-1.5 text-[9px] font-bold capitalize ${
                      design.pattern.type === p
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                        : 'border-white/10 bg-white/5 text-white/55 hover:text-white/80'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </Section>
            {design.pattern.type !== 'none' && (
              <Section title="Pattern style">
                <ColorField label="Ink" value={design.pattern.color} onChange={(v) => patchPattern({ color: v }, 'pcolor')} />
                <ColorField label="Ink 2" value={design.pattern.color2} onChange={(v) => patchPattern({ color2: v }, 'pcolor2')} />
                <Slider label="Opacity" value={design.pattern.opacity} min={0} max={1} onChange={(v) => patchPattern({ opacity: v }, 'popacity')} />
                <Slider label="Density" value={design.pattern.scale} min={0.25} max={4} step={0.25} onChange={(v) => patchPattern({ scale: v }, 'pscale')} />
                <Slider label="Rotation" value={design.pattern.rotation} min={0} max={180} step={1} onChange={(v) => patchPattern({ rotation: v }, 'prot')} />
                <Row label="Variation">
                  <span className="text-white/70 tabular-nums">#{design.pattern.seed}</span>
                  <button
                    type="button"
                    onClick={() => patchPattern({ seed: Math.floor(Math.random() * 9999) }, '')}
                    className="ml-auto flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[10px] hover:bg-white/10"
                  >
                    <Dice5 className="w-3 h-3" /> Shuffle
                  </button>
                </Row>
                <div className="flex gap-1.5">
                  <Toggle label="Pattern glows" checked={design.pattern.glow} onChange={(v) => patchPattern({ glow: v }, '')} />
                </div>
              </Section>
            )}
          </>
        )}

        {tab === 'finish' && (
          <>
            <Section title="Finish">
              <div className="grid grid-cols-3 gap-1.5">
                {WEAPON_SKIN_FINISHES.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => patchFinish({ ...FINISH_DEFAULTS[f], type: f }, '')}
                    className={`rounded-lg border p-1 text-left ${
                      design.finish.type === f ? 'border-amber-400/70 bg-amber-500/15' : 'border-white/10 bg-white/5'
                    }`}
                  >
                    <span className="block h-6 rounded" style={{ background: FINISH_SWATCH[f] }} />
                    <span className="block mt-0.5 text-[9px] font-bold text-white/80">{FINISH_LABEL[f]}</span>
                  </button>
                ))}
              </div>
            </Section>
            <Section title="Surface">
              <Slider label="Metalness" value={design.finish.metalness} min={0} max={1} onChange={(v) => patchFinish({ metalness: v }, 'metal')} />
              <Slider label="Roughness" value={design.finish.roughness} min={0.02} max={1} onChange={(v) => patchFinish({ roughness: v }, 'rough')} />
              <Slider label="Iridescence (foil)" value={design.finish.iridescence} min={0} max={1} onChange={(v) => patchFinish({ iridescence: v }, 'irid')} />
            </Section>
            <Section title="Holographic">
              <Slider label="Holo strength" value={design.finish.holoStrength} min={0} max={1.5} onChange={(v) => patchFinish({ holoStrength: v }, 'holo')} />
              <Slider label="Holo speed" value={design.finish.holoSpeed} min={0} max={3} onChange={(v) => patchFinish({ holoSpeed: v }, 'holoSpeed')} />
              <Slider label="Holo bands" value={design.finish.holoScale} min={0.2} max={5} onChange={(v) => patchFinish({ holoScale: v }, 'holoScale')} />
              <Slider label="Glitter" value={design.finish.sparkle} min={0} max={1.5} onChange={(v) => patchFinish({ sparkle: v }, 'sparkle')} />
            </Section>
            <Section title="Glow & motion">
              <ColorField label="Glow color" value={design.finish.glowColor} onChange={(v) => patchFinish({ glowColor: v }, 'glowColor')} />
              <Slider label="Glow intensity" value={design.finish.glowIntensity} min={0} max={5} onChange={(v) => patchFinish({ glowIntensity: v }, 'glow')} />
              <Slider label="Pulse speed" value={design.finish.pulse} min={0} max={4} onChange={(v) => patchFinish({ pulse: v }, 'pulse')} />
              <Slider label="Pattern scroll" value={design.finish.scroll} min={-2} max={2} onChange={(v) => patchFinish({ scroll: v }, 'scroll')} />
              <p className="text-[9px] text-white/35 leading-snug">
                Glow lights up patterns and stickers marked as glowing. Turn on “Pattern glows” in the Pattern tab.
              </p>
            </Section>
          </>
        )}

        {tab === 'stickers' && (
          <>
            <Section title={`Add sticker (${design.decals.length}/${MAX_WEAPON_STICKERS})`}>
              <div className="grid grid-cols-8 gap-1">
                {WEAPON_STICKERS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    disabled={stickersFull}
                    onClick={() => addReadySticker(s.url)}
                    className="rounded-lg border border-white/10 bg-black/40 p-1 hover:border-amber-400/60 disabled:opacity-40"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.url} alt={s.label} className="aspect-square w-full" />
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-[11px]" disabled={stickersFull} onClick={addTextDecal}>
                  <Type className="w-3.5 h-3.5" /> Text
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-[11px]"
                  disabled={!!busy || stickersFull}
                  onClick={() => imageInputRef.current?.click()}
                >
                  <ImagePlus className="w-3.5 h-3.5" /> Image
                </Button>
                <Toggle label="Click to place" checked={placeMode} onChange={setPlaceMode} />
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void addImageDecal(f);
                }}
              />
              <p className="text-[9px] text-white/35 leading-snug">
                Stickers sit on both sides of the weapon and read correctly from either side. PNGs with transparency look best.
              </p>
            </Section>
            {design.decals.length > 0 && (
              <Section title={`Stickers (${design.decals.length})`}>
                <div className="space-y-1">
                  {design.decals.map((dc) => (
                    <div
                      key={dc.id}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${
                        dc.id === selectedDecal ? 'border-amber-400/60 bg-amber-500/10' : 'border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDecal(dc.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left text-[11px]"
                      >
                        {dc.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={dc.imageUrl} alt="" className="h-6 w-6 rounded object-contain bg-black/40" />
                        ) : (
                          <Type className="w-4 h-4 text-white/60" />
                        )}
                        <span className="truncate">{dc.text || 'Image sticker'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const id = newId('decal');
                          setDesign((d) => ({ ...d, decals: [...d.decals, { ...dc, id, x: Math.min(1, dc.x + 0.08) }] }));
                          setSelectedDecal(id);
                        }}
                        disabled={stickersFull}
                        className="p-1 rounded hover:bg-white/10 disabled:opacity-30"
                        aria-label="Duplicate sticker"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDesign((d) => ({ ...d, decals: d.decals.filter((x) => x.id !== dc.id) }));
                          if (selectedDecal === dc.id) setSelectedDecal(null);
                        }}
                        className="p-1 rounded hover:bg-white/10 text-rose-300"
                        aria-label="Delete sticker"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {selDecal && (
              <Section title="Selected sticker">
                {selDecal.text !== undefined && !selDecal.imageUrl && (
                  <Row label="Text">
                    <input
                      type="text"
                      value={selDecal.text}
                      maxLength={24}
                      onChange={(e) => patchDecal(selDecal.id, { text: e.target.value })}
                      className="w-full rounded bg-black/40 border border-white/10 px-2 py-1 text-[11px]"
                    />
                  </Row>
                )}
                {!selDecal.imageUrl && (
                  <ColorField label="Color" value={selDecal.color} onChange={(v) => patchDecal(selDecal.id, { color: v })} />
                )}
                <Slider label="Position X" value={selDecal.x} min={0} max={1} onChange={(v) => patchDecal(selDecal.id, { x: v })} />
                <Slider label="Position Y" value={selDecal.y} min={0} max={1} onChange={(v) => patchDecal(selDecal.id, { y: v })} />
                <Slider label="Size" value={selDecal.size} min={0.03} max={1} onChange={(v) => patchDecal(selDecal.id, { size: v })} />
                <Slider label="Rotation" value={selDecal.rotation} min={-180} max={180} step={1} onChange={(v) => patchDecal(selDecal.id, { rotation: v })} />
                <Slider label="Opacity" value={selDecal.opacity} min={0} max={1} onChange={(v) => patchDecal(selDecal.id, { opacity: v })} />
                <div className="flex gap-1.5">
                  <Toggle label="Glows" checked={selDecal.glow} onChange={(v) => patchDecal(selDecal.id, { glow: v }, '')} />
                </div>
              </Section>
            )}
          </>
        )}

        {tab === 'publish' && (
          <>
            <Section title="Skin details">
              <Row label="Name">
                <input
                  type="text"
                  value={name}
                  maxLength={40}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded bg-black/40 border border-white/10 px-2 py-1 text-[11px]"
                />
              </Row>
              {editingSkinId && (
                <p className="text-[9px] text-emerald-300/80">
                  Editing buy-menu skin <span className="font-mono">{editingSkinId}</span> — publishing updates it.{' '}
                  <button type="button" className="underline" onClick={() => setEditingSkinId(null)}>
                    Save as new instead
                  </button>
                </p>
              )}
            </Section>
            {onPublishStore && (
              <Section title="VP Store (shop) — staff">
                <Row label="Price (VP)">
                  <input
                    type="number"
                    min={0}
                    value={vpPrice}
                    onChange={(e) => setVpPrice(Number(e.target.value) || 0)}
                    className="w-24 rounded bg-black/40 border border-white/10 px-2 py-1 text-[11px]"
                  />
                </Row>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full gap-1.5"
                  onClick={() => void publishToStore()}
                  disabled={!!busy}
                >
                  <Store className="w-3.5 h-3.5" />
                  Publish to VP Store
                </Button>
                <p className="text-[9px] text-white/35 leading-snug">
                  Sold as one full skin for the gun you designed it on: paint and add-ons together.
                  Buyers get one skin slot per weapon type.
                </p>
              </Section>
            )}
            <Section title="In-match Buy Menu (credits, this map only)">
              <Row label="Price (cr)">
                <input
                  type="number"
                  min={0}
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value) || 0)}
                  className="w-24 rounded bg-black/40 border border-white/10 px-2 py-1 text-[11px]"
                />
              </Row>
              <Row label="Modes">
                <div className="flex flex-wrap gap-1">
                  {(['deathrun', 'horde', 'competitive'] as const).map((m) => (
                    <Toggle
                      key={m}
                      label={m}
                      checked={modes.includes(m)}
                      onChange={(on) => setModes((cur) => (on ? [...cur, m] : cur.filter((x) => x !== m)))}
                    />
                  ))}
                </div>
              </Row>
              <Button
                size="sm"
                className="w-full gap-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold"
                onClick={() => void publishToBuyMenu()}
                disabled={!!busy}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                {editingSkinId ? 'Update in Buy Menu' : 'Add to Buy Menu'}
              </Button>
              <p className="text-[9px] text-white/35 leading-snug">
                Saved into this map (undoable). Players buy it during the buy phase; it paints whatever weapon they hold.
              </p>
            </Section>
            <Section title="Library & files">
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-[11px]" onClick={() => void saveToLibrary()}>
                  <Save className="w-3.5 h-3.5" /> Save to library
                </Button>
                <Button size="sm" variant="secondary" className="h-7 gap-1 text-[11px]" onClick={() => void exportJson()}>
                  <Download className="w-3.5 h-3.5" /> Export
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-[11px]"
                  onClick={() => jsonInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" /> Import
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-[11px]"
                  onClick={async () => {
                    const url = await captureThumbnail();
                    if (url) window.open(url, '_blank', 'noopener');
                  }}
                >
                  <Camera className="w-3.5 h-3.5" /> Snapshot
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 text-[11px] text-white/60"
                  onClick={() => {
                    setDesign(() => cloneWeaponSkinDesign(DEFAULT_WEAPON_SKIN_DESIGN));
                    setEditingSkinId(null);
                    setName('New skin');
                  }}
                >
                  <Eraser className="w-3.5 h-3.5" /> Reset
                </Button>
              </div>
              <input
                ref={jsonInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void importJson(f);
                }}
              />
            </Section>
            <StudioSearch value={query} onChange={setQuery} placeholder="Search saved skins" />
            {existingSkins.some((s) => s.design) && (
              <Section title="This map's Skin Maker skins">
                <div className="grid grid-cols-2 gap-1.5">
                  {existingSkins
                    .filter((s) => s.design && matchesSearch(query, s.label))
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          loadDesign(s.design!, s.label, s.id, s.previewWeaponId);
                          setPrice(s.shopPrice);
                          setModes(s.modes as ShopMode[]);
                        }}
                        className={`rounded-lg border p-1 text-left ${
                          editingSkinId === s.id ? 'border-emerald-400/60' : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        {s.textureUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={s.textureUrl} alt="" className="h-12 w-full rounded object-cover" />
                        ) : (
                          <span className="block h-12 rounded bg-white/5" />
                        )}
                        <span className="flex items-center gap-1 mt-0.5 text-[10px] font-bold truncate">
                          {editingSkinId === s.id && <Check className="w-3 h-3 text-emerald-300" />}
                          {s.label}
                        </span>
                        <span className="block text-[9px] text-white/45">
                          {s.shopPrice} cr · {s.design!.finish.type}
                        </span>
                      </button>
                    ))}
                </div>
              </Section>
            )}
            {library.length > 0 && (
              <Section title="My library">
                <div className="grid grid-cols-2 gap-1.5">
                  {library.filter((e) => matchesSearch(query, e.name)).map((e) => (
                    <div key={e.id} className="relative rounded-lg border border-white/10 p-1">
                      <button
                        type="button"
                        className="w-full text-left"
                        onClick={() => loadDesign(e.design, e.name, null, e.weaponId)}
                      >
                        {e.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={e.thumbnail} alt="" className="h-12 w-full rounded object-cover" />
                        ) : (
                          <span className="block h-12 rounded bg-white/5" />
                        )}
                        <span className="block mt-0.5 text-[10px] font-bold truncate">{e.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = library.filter((x) => x.id !== e.id);
                          setLibrary(next);
                          writeLibrary(next);
                        }}
                        className="absolute top-1.5 right-1.5 p-0.5 rounded bg-black/60 text-rose-300"
                        aria-label={`Delete ${e.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}
      </div>

      {/* Footer actions — same bar as Weapon Editor (Reset · primary) */}
      <div className="col-start-2 row-start-4 shrink-0 border-t border-l border-white/10 px-3 py-2.5 flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setDesign(() => cloneWeaponSkinDesign(DEFAULT_WEAPON_SKIN_DESIGN));
            setEditingSkinId(null);
            setName('New skin');
          }}
          className="text-white/50 hover:text-white/80 gap-1"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setPlaceMode((v) => !v);
            setTab('stickers');
          }}
          className={`gap-1 ${placeMode ? 'text-amber-200 bg-amber-500/20' : 'text-white/50 hover:text-white/80'}`}
          title="Click the weapon to place the selected sticker"
        >
          <MousePointerClick className="w-3.5 h-3.5" />
          Place
        </Button>
        <Button
          size="sm"
          onClick={() => {
            if (tab !== 'publish') setTab('publish');
            else if (onPublishStore) void publishToStore();
            else void publishToBuyMenu();
          }}
          disabled={!!busy}
          className="flex-1 gap-1 bg-amber-500 hover:bg-amber-400 text-black"
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          {tab === 'publish'
            ? onPublishStore
              ? 'Publish to VP Store'
              : editingSkinId
                ? 'Update Buy Menu'
                : 'Add to Buy Menu'
            : 'Publish…'}
        </Button>
      </div>
      {/* Preview — bottom, like the Weapon Editor's embedded preview */}
      <div
        className={`relative shrink-0 bg-black/40 ${isMobile ? 'h-44 border-t border-white/10' : 'col-start-1 row-start-2 row-span-3 min-h-0'}`}
      >
        <div ref={hostRef} className="absolute inset-0" />
        {(loadingWeapon || busy) && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-[11px] text-white/80 pointer-events-none">
            <span className="animate-pulse">{busy ?? 'Loading weapon…'}</span>
          </div>
        )}
        <div className="absolute top-2 left-2 right-2 flex items-center gap-1.5">
          <select
            value={weaponId}
            onChange={(e) => setWeaponId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg bg-black/70 border border-white/15 px-2 py-1 text-[11px] text-white"
            aria-label="Preview weapon"
          >
            {weapons.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`p-1.5 rounded-lg border ${autoRotate ? 'border-amber-400/60 bg-amber-500/25' : 'border-white/15 bg-black/60'}`}
            aria-label="Auto rotate"
            title="Auto rotate"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setBg((b) => (b === 'studio' ? 'dark' : b === 'dark' ? 'map' : 'studio'))}
            className="p-1.5 rounded-lg border border-white/15 bg-black/60"
            aria-label="Background"
            title={`Background: ${bg}`}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
        </div>
        {tab === 'addons' && selectedAddon && (
          <div className="absolute bottom-7 left-2 flex gap-1.5">
            {(
              [
                ['translate', 'Move'],
                ['rotate', 'Turn'],
                ['scale', 'Stretch'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={addonTool === id}
                onClick={() => setAddonTool(id)}
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold ${
                  addonTool === id ? 'border-amber-400 bg-amber-500 text-black' : 'border-white/15 bg-black/70 text-white/80'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <p className="absolute bottom-1.5 left-2 text-[11px] text-white/55 pointer-events-none">
          {placeMode && selDecal
            ? 'Drag on the gun to move the sticker · drag beside it to turn the view'
            : tab === 'addons'
              ? 'Click a piece on the gun to select it, then drag its handles'
              : 'Drag to orbit · scroll to zoom · same renderer as the match'}
        </p>
      </div>

    </div>
  );
  // Above the map editor’s own bars, which would otherwise cover the workshop.
  return isMobile || typeof document === 'undefined' ? workshop : createPortal(workshop, document.body);
}
