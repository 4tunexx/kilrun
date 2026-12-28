/**
 * One surface finish for every player skin: matt, silk, shiny and so on. An admin sets it once for
 * the whole game. The numbers sit in uniforms that all skins share, so nothing is rebuilt when they change.
 */
import * as THREE from 'three';

export const SKIN_FINISHES = [
  { id: 'own', label: "Each skin's own", hint: 'Every skin looks the way it was made' },
  { id: 'matte', label: 'Matt', hint: 'Flat paint, no highlights', roughness: 0.95, metalness: 0, silk: 0, pearl: 0, shine: 0 },
  { id: 'cloth', label: 'Cloth', hint: 'Soft, with a faint light edge', roughness: 0.9, metalness: 0, silk: 0.3, pearl: 0, shine: 0.1 },
  { id: 'silk', label: 'Silk', hint: 'Smooth cloth that glows at the edges', roughness: 0.45, metalness: 0, silk: 1, pearl: 0, shine: 0.6 },
  { id: 'satin', label: 'Satin', hint: 'Half shiny, wide soft highlight', roughness: 0.42, metalness: 0.05, silk: 0.45, pearl: 0, shine: 0.9 },
  { id: 'shiny', label: 'Shiny', hint: 'Toy plastic with clear highlights', roughness: 0.24, metalness: 0, silk: 0, pearl: 0, shine: 1.5 },
  { id: 'wet', label: 'Wet', hint: 'Small, very bright highlights', roughness: 0.12, metalness: 0.05, silk: 0.2, pearl: 0, shine: 2.4 },
  { id: 'metal', label: 'Metallic', hint: 'Car paint', roughness: 0.32, metalness: 0.6, silk: 0.15, pearl: 0, shine: 1.6 },
  { id: 'pearl', label: 'Pearl', hint: 'Edges shift in colour', roughness: 0.3, metalness: 0.1, silk: 0.6, pearl: 1, shine: 1.2 },
] as const satisfies readonly { id: string; label: string; hint: string; roughness?: number; metalness?: number; silk?: number; pearl?: number; shine?: number }[];

export type SkinFinishId = (typeof SKIN_FINISHES)[number]['id'];

export interface SkinFinish {
  finish: SkinFinishId;
  /** How far skins move from their own surface to this one, 0–1. */
  strength: number;
  /** Highlights on top of the finish, 0–2. Works with "own" too. */
  shine: number;
  /** Light along the edges of the body, 0–1. */
  edge: number;
  /** Metal parts (armour, blades) stay metal. */
  keepMetal: boolean;
}

export const DEFAULT_SKIN_FINISH: SkinFinish = { finish: 'own', strength: 1, shine: 1, edge: 0, keepMetal: true };

const within = (v: unknown, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : fallback;

export function cleanSkinFinish(raw: unknown): SkinFinish {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SkinFinish>;
  return {
    finish: SKIN_FINISHES.some((f) => f.id === r.finish) ? r.finish! : DEFAULT_SKIN_FINISH.finish,
    strength: within(r.strength, 1, DEFAULT_SKIN_FINISH.strength),
    shine: within(r.shine, 2, DEFAULT_SKIN_FINISH.shine),
    edge: within(r.edge, 1, DEFAULT_SKIN_FINISH.edge),
    keepMetal: typeof r.keepMetal === 'boolean' ? r.keepMetal : DEFAULT_SKIN_FINISH.keepMetal,
  };
}

/** roughness, metalness, strength, keep metal. */
export const FINISH_SURFACE = new Float32Array([0.5, 0, 0, 1]);
/** shine, silk, pearl, edge light. */
export const FINISH_LIGHT = new Float32Array([1, 0, 0, 0]);

let current = DEFAULT_SKIN_FINISH;
export const getSkinFinish = (): SkinFinish => current;

/** Change the finish of every player skin on screen, and of those still to come. */
export function setSkinFinish(raw: unknown): void {
  current = cleanSkinFinish(raw);
  const preset = SKIN_FINISHES.find((f) => f.id === current.finish)!;
  const amount = 'roughness' in preset ? current.strength : 0;
  const p = 'roughness' in preset ? preset : { roughness: 0.5, metalness: 0, silk: 0, pearl: 0, shine: 1 };
  FINISH_SURFACE.set([p.roughness, p.metalness, amount, current.keepMetal ? 1 : 0]);
  FINISH_LIGHT.set([(1 + (p.shine - 1) * amount) * current.shine, p.silk * amount, p.pearl * amount, current.edge]);
}

/** Mark a player's body and clothes. Weapons keep the finish of their own skin. */
export function markPlayerSkin(root: THREE.Object3D): void {
  if (root.userData?.isWeaponSkin) return;
  const mesh = root as THREE.Mesh;
  if (mesh.isMesh) {
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshLambertMaterial)) continue;
      if (m.defines && 'CEL_SKIN' in m.defines) continue;
      m.defines = { ...m.defines, CEL_SKIN: '' };
      m.needsUpdate = true;
    }
  }
  for (const child of root.children) markPlayerSkin(child);
}
