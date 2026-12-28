/**
 * Build / attach skin meshes onto a player avatar
 * (primitives with materials/textures, or catalog / uploaded GLBs).
 * Positions are character-local (feet at y=0) so editor "On body" matches gameplay.
 */
import { packWeaponAttachment, sanitizeShell } from '@/lib/player-skins';
import { attachBodyShell } from './body-shell';
import { buildKitModel, KIT_PREFIX } from './skin-kit';
import { attachGarment, parseGarment } from './skin-wear';
import { textTexture } from './skin-decal';
import * as THREE from 'three';
import { markPlayerSkin } from '../renderer/skin-finish';
import { loadSkinFinish } from '@/lib/skin-finish-client';
import { renderInked } from '@/components/game/renderer/cel-shading';
import type {
  SkinAttachment,
  SkinBondedPart,
  SkinMaterial,
  SkinMaterialFeel,
  SkinPrimitive,
  SkinShapeParams,
} from '@/lib/player-skins';
import {
  DEFAULT_SKIN_MATERIAL,
  SKIN_ATTACH_SLOTS,
  attachmentKey,
  materialForFeel,
  mirrorAttachmentX,
  skinSlotMeta,
} from '@/lib/player-skins';
import { loadAnimatedPrefab, resolveModelSrc } from './model-scan';
import { disposeClonedMaterials } from './editor-mesh';
import { applySculptDataToGeometry } from './skin-sculpt';
import { isPackPreviewIconUrl } from '@/lib/asset-registry';
import { isWeaponPackModelUrl, weaponModelUnitScale } from '@shared/weapon-pack';
import { sanitizeWeaponSkinDesign } from '@/lib/weapon-skin-design';
import { applyWeaponSkinDesign } from '../effects/weapon-skin-material';

/** Food/prop fullbodies authored outside Characters_7 — their FBX points at a
 *  missing pack atlas, so we tint materials instead of sampling the wrong sheet. */
const PACK_SOLID_COLOR_HINTS: { test: RegExp; color: string }[] = [
  { test: /banana/i, color: '#f2c84b' },
  { test: /eggplant/i, color: '#6b3d9a' },
  { test: /hot[_-]?dog/i, color: '#e39a5c' },
  { test: /sausage/i, color: '#c45c3e' },
  { test: /mushroom/i, color: '#d4a574' },
  { test: /sushi/i, color: '#f5efe4' },
  { test: /shark/i, color: '#5b7c99' },
  { test: /snake/i, color: '#4f8f3e' },
  { test: /ghost/i, color: '#e8eef7' },
  { test: /snowman/i, color: '#f4f7fb' },
  { test: /tooth/i, color: '#fff8ef' },
  { test: /palm/i, color: '#3f8f4a' },
  { test: /flower/i, color: '#e85d8a' },
  { test: /ostrich/i, color: '#c4a574' },
  { test: /crayfish/i, color: '#d4543a' },
  { test: /trash/i, color: '#6b7280' },
  { test: /gift/i, color: '#d64545' },
  { test: /ufo/i, color: '#8be9a0' },
  { test: /nightstand/i, color: '#8b6914' },
  { test: /action[_-]?figure/i, color: '#c45c26' },
  { test: /alien/i, color: '#7dcf6a' },
  { test: /astronaut/i, color: '#dfe7f2' },
  { test: /demon/i, color: '#a11f2c' },
  { test: /lego/i, color: '#e23d28' },
  { test: /red[_-]?guy/i, color: '#e11d48' },
];

/** Characters_7 fullbodies that correctly share Textures.png UVs. */
const PACK_ATLAS_FULLBODY =
  /action[_-]?figure|alien|astronaut|demon|lego|red[_-]?guy/i;

function solidColorHintForSrc(src: string, att: SkinAttachment): string | null {
  if (att.material?.color || att.color) return null;
  const hay = `${src} ${att.id || ''} ${att.slot || ''}`;
  // Atlas-backed Characters_7 costumes keep their map (no solid override).
  if (/\/fullbody\//i.test(src) && PACK_ATLAS_FULLBODY.test(hay)) return null;
  for (const row of PACK_SOLID_COLOR_HINTS) {
    if (row.test.test(hay)) return row.color;
  }
  // Any other /fullbody/ food-or-prop costume: warm neutral so it never stays chrome-grey.
  if (/\/fullbody\//i.test(src)) return '#c4a882';
  return null;
}

function siblingPackAtlasUrl(modelSrc: string): string | null {
  if (!/\/game\/skins\//i.test(modelSrc) || !/\.fbx(\?|$)/i.test(modelSrc)) return null;
  const dir = modelSrc.replace(/\\/g, '/').replace(/[^/]+$/, '');
  return `${dir}Textures.png`;
}

async function ensurePackAtlasMap(root: THREE.Object3D, modelSrc: string): Promise<void> {
  const atlasUrl = siblingPackAtlasUrl(modelSrc);
  if (!atlasUrl) return;
  let needsAtlas = false;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('map' in std)) continue;
      const tex = std.map;
      if (!tex) {
        needsAtlas = true;
        continue;
      }
      const img = tex.image as HTMLImageElement | undefined;
      if (img && typeof img.complete === 'boolean' && img.complete && !img.naturalWidth) {
        needsAtlas = true;
      }
    }
  });
  if (!needsAtlas) {
    // Still wait briefly so decoding finishes before first paint.
    await waitForRootTextures(root, 2500);
    return;
  }
  try {
    const tex = await loadTexture(atlasUrl);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !('map' in std)) continue;
        const img = std.map?.image as HTMLImageElement | undefined;
        const broken =
          !std.map ||
          (img && typeof img.complete === 'boolean' && img.complete && !img.naturalWidth);
        if (broken) {
          std.map = tex;
          if (std.color) std.color.setRGB(1, 1, 1);
          std.needsUpdate = true;
        }
      }
    });
  } catch {
    /* keep existing mats */
  }
  await waitForRootTextures(root, 2500);
}

/**
 * Universal safety net: whatever the source (built-in pack, custom upload,
 * any slot), if a material's texture actually 404'd (image finished loading
 * but decoded to zero size), leave the mesh flat black instead of a graceful
 * neutral tint is worse than no texture at all — this is what previously
 * only /fullbody/ costumes got via `solidColorHintForSrc`'s beige fallback.
 * Non-fullbody accessories (hats, glasses, custom props) had no equivalent,
 * so a broken texture on those just rendered pure black with no fallback.
 */
async function applyBrokenTextureFallback(
  root: THREE.Object3D,
  fallbackColor = '#c4a882'
): Promise<void> {
  await waitForRootTextures(root, 2000);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || !('map' in std) || !std.map) continue;
      const img = std.map.image as HTMLImageElement | undefined;
      const broken =
        img && typeof img.complete === 'boolean' && img.complete && !img.naturalWidth;
      if (broken) {
        std.map = null;
        std.color?.set(fallbackColor);
        std.needsUpdate = true;
      }
    }
  });
}

function waitForRootTextures(root: THREE.Object3D, timeoutMs: number): Promise<void> {
  const textures: THREE.Texture[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (std?.map) textures.push(std.map);
      if (std?.emissiveMap) textures.push(std.emissiveMap);
    }
  });
  if (!textures.length) return Promise.resolve();
  const start = performance.now();
  return new Promise((resolve) => {
    const tick = () => {
      const ready = textures.every((tex) => {
        const img = tex.image as HTMLImageElement | ImageBitmap | { width?: number } | undefined;
        if (!img) return false;
        if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
          return img.complete && img.naturalWidth > 0;
        }
        if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) return true;
        return Boolean((img as { width?: number }).width);
      });
      if (ready || performance.now() - start > timeoutMs) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}

const ATTACH_ROOT_NAME = '__skin_attachments';
const textureCache = new Map<string, THREE.Texture>();
const attachmentGeneration = new WeakMap<THREE.Object3D, number>();

/**
 * FBX pack skins often arrive with high specular/metalness; under a PMREM
 * environment they read as chrome grey. Keep albedo maps, flatten metal.
 */
export function sanitizePackSkinMaterials(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material || mesh.userData.keepFinish) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std || typeof std !== 'object') continue;
      if ('metalness' in std && typeof std.metalness === 'number') {
        std.metalness = Math.min(std.metalness, 0.08);
      }
      if ('roughness' in std && typeof std.roughness === 'number') {
        std.roughness = Math.max(std.roughness, 0.45);
      }
      if ('specular' in std && (std as unknown as { specular?: THREE.Color }).specular) {
        (std as unknown as { specular: THREE.Color }).specular.setRGB(0.08, 0.08, 0.08);
      }
      if (std.map && std.map.colorSpace !== THREE.SRGBColorSpace) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        std.map.needsUpdate = true;
      }
      if (std.emissiveMap && std.emissiveMap.colorSpace !== THREE.SRGBColorSpace) {
        std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        std.emissiveMap.needsUpdate = true;
      }
      std.needsUpdate = true;
    }
  });
}

export function clearSkinAttachments(avatarRoot: THREE.Object3D) {
  attachmentGeneration.set(avatarRoot, (attachmentGeneration.get(avatarRoot) ?? 0) + 1);
  // buildSkinPartMesh mixes uniquely-created primitive geometry (makeGeometry
  // — safe to fully dispose) with cache-derived GLB parts whose geometry is
  // shared with loadAnimatedPrefab's module-level cache (NOT safe to dispose,
  // see disposeClonedMaterials's doc comment). Dispose only the per-instance
  // material clones here, which is safe for both cases — this was previously
  // skipped entirely, leaking a full material+texture set on every rebuild
  // (color/rotation edits call applySkinAttachments on essentially every tick).
  const existing = avatarRoot.getObjectByName(ATTACH_ROOT_NAME);
  if (existing) {
    disposeClonedMaterials(existing);
    existing.removeFromParent();
  }
  // Bone-mode holders parent onto bones (not under __skin_attachments) — remove those too
  const orphaned: THREE.Object3D[] = [];
  avatarRoot.traverse((o) => {
    if (o !== avatarRoot && typeof o.name === 'string' && o.name.startsWith('skin_')) {
      orphaned.push(o);
    }
  });
  for (const o of orphaned) {
    disposeClonedMaterials(o);
    // Shells own the geometry they were built with.
    if (o.userData?.ownGeometry) (o as THREE.Mesh).geometry?.dispose();
    o.removeFromParent();
  }
  // A full-body preview hides the base skinned body. Restore it when the
  // attachment set changes or is cleared.
  avatarRoot.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && !mesh.userData.reboundToPlayer) mesh.visible = true;
  });
}

/**
 * Semantic hint → Rigify bone suffixes. The Characters_7 pack body (the
 * default player) uses a Rigify DEF- rig with no "head"/"chest" bones —
 * spine.006 is the head, spine.004 the neck, spine.003 the chest.
 */
const RIGIFY_BONE_ALIASES: Record<string, string[]> = {
  head: ['spine006'],
  skull: ['spine006'],
  hat: ['spine006'],
  face: ['spine006'],
  jaw: ['spine006'],
  neck: ['spine004'],
  chest: ['spine003'],
  torso: ['spine002'],
  back: ['spine003'],
  pelvis: ['defspine'],
  hips: ['defspine'],
};

function normalizeBoneToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Exported for tests. Picks a bone for a slot's hints, in hint priority order. */
export function findBone(root: THREE.Object3D, hints: string[]): THREE.Object3D | null {
  const named: Array<{ o: THREE.Object3D; norm: string; lower: string }> = [];
  root.traverse((o) => {
    if (!o.name) return;
    // Never match our own attachment holders (e.g. "skin_weapon").
    if (o.name.startsWith('skin_') || o.name === ATTACH_ROOT_NAME) return;
    named.push({ o, norm: normalizeBoneToken(o.name), lower: o.name.toLowerCase() });
  });
  const shortest = (list: typeof named) =>
    list.reduce<(typeof named)[number] | null>((a, b) => (!a || b.norm.length < a.norm.length ? b : a), null)?.o ??
    null;

  // 1) Punctuation-insensitive SUFFIX match, in hint priority order.
  //    "hand_r" / "hand.r" → "handr" matches Rigify "DEF-handR" (three strips
  //    the dot on import), but not Mixamo "RightHandRing1".
  for (const hint of hints) {
    const h = normalizeBoneToken(hint);
    if (!h) continue;
    const hit = shortest(named.filter((n) => n.norm.endsWith(h)));
    if (hit) return hit;
    for (const alias of RIGIFY_BONE_ALIASES[h] ?? []) {
      const a = shortest(named.filter((n) => n.norm.endsWith(alias)));
      if (a) return a;
    }
  }
  // 2) Legacy behaviour: any hint as a raw substring, shortest name wins.
  const lowerHints = hints.map((h) => h.toLowerCase());
  return shortest(named.filter((n) => lowerHints.some((h) => n.lower.includes(h))));
}

/**
 * Left/right aware: if `bone` is one of a mirrored pair (DEF-handL/DEF-handR,
 * DEF-footL/R …), return whichever twin sits closer to where the part was
 * authored (character-local `charLocal`). Keeps a left glove on the left hand
 * even though the slot's hints name the right one.
 */
function nearestSideBone(
  avatarRoot: THREE.Object3D,
  bone: THREE.Object3D,
  charLocal: THREE.Vector3
): THREE.Object3D {
  const norm = normalizeBoneToken(bone.name);
  const side = norm.slice(-1);
  if (side !== 'l' && side !== 'r') return bone;
  const twinNorm = norm.slice(0, -1) + (side === 'l' ? 'r' : 'l');
  let twin: THREE.Object3D | null = null;
  avatarRoot.traverse((o) => {
    if (!twin && o !== bone && o.name && normalizeBoneToken(o.name) === twinNorm) twin = o;
  });
  if (!twin) return bone;
  const target = avatarRoot.localToWorld(charLocal.clone());
  const pos = (b: THREE.Object3D) =>
    new THREE.Vector3().setFromMatrixPosition(boneBindWorldMatrix(avatarRoot, b));
  return pos(twin).distanceToSquared(target) < pos(bone).distanceToSquared(target) ? twin : bone;
}

/**
 * World matrix of `bone` at the skeleton's BIND pose (not whatever frame the
 * mixer is on), so attachments captured mid-animation still sit where they
 * were authored. Falls back to the live matrix for non-skinned rigs.
 */
function boneBindWorldMatrix(avatarRoot: THREE.Object3D, bone: THREE.Object3D): THREE.Matrix4 {
  let out: THREE.Matrix4 | null = null;
  avatarRoot.traverse((o) => {
    if (out) return;
    const sm = o as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton) return;
    const idx = sm.skeleton.bones.indexOf(bone as THREE.Bone);
    if (idx < 0) return;
    const inv = sm.skeleton.boneInverses[idx];
    if (!inv) return;
    // boneInverse = inverse(bone world @ bind), with bindMatrix = mesh world @ bind.
    const boneInMesh = sm.bindMatrixInverse.clone().multiply(inv.clone().invert());
    out = sm.matrixWorld.clone().multiply(boneInMesh);
  });
  return out ?? bone.matrixWorld.clone();
}

function plantLocal(mesh: THREE.Object3D) {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  if (box.isEmpty()) return;
  const center = new THREE.Vector3();
  box.getCenter(center);
  mesh.position.x -= center.x;
  mesh.position.z -= center.z;
  mesh.position.y -= box.min.y;
}

export function makeGeometry(kind: SkinPrimitive, shape: SkinShapeParams = {}): THREE.BufferGeometry {
  const w = shape.width ?? 0.4;
  const h = shape.height ?? 0.4;
  const d = shape.depth ?? 0.4;
  const r = shape.radius ?? 0.25;
  // Dense enough for blob sculpt (ZBrush-lite)
  const rs = Math.max(16, Math.round(shape.radialSegments ?? 32));
  const hs = Math.max(12, Math.round(shape.heightSegments ?? 24));
  const boxSeg = Math.max(8, Math.round(shape.radialSegments ?? 12));
  switch (kind) {
    case 'box':
      return new THREE.BoxGeometry(w, h, d, boxSeg, boxSeg, boxSeg);
    case 'sphere':
      return new THREE.SphereGeometry(r, rs, hs);
    case 'cylinder':
      return new THREE.CylinderGeometry(
        shape.radiusTop ?? r,
        shape.radiusBottom ?? r,
        h,
        rs,
        Math.max(4, Math.round(hs / 3))
      );
    case 'capsule':
      return new THREE.CapsuleGeometry(
        r,
        Math.max(0.01, h),
        Math.max(12, Math.round(hs / 2)),
        Math.max(20, rs)
      );
    case 'cone':
      return new THREE.ConeGeometry(r, h, rs, Math.max(4, Math.round(hs / 3)));
    case 'torus':
      return new THREE.TorusGeometry(
        r,
        shape.tube ?? r * 0.35,
        Math.max(12, hs),
        shape.tubularSegments ?? 48
      );
    case 'plane':
      return new THREE.PlaneGeometry(w, h, boxSeg, boxSeg);
    default:
      return new THREE.BoxGeometry(w, h, d, boxSeg, boxSeg, boxSeg);
  }
}

function makeProceduralTexture(mat: SkinMaterial): THREE.CanvasTexture | null {
  const pattern = mat.pattern ?? 'flat';
  if (pattern === 'flat') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const a = mat.color || '#c4a574';
  const b = mat.patternColor || '#8b6914';
  if (pattern === 'stripes') {
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = b;
    for (let i = 0; i < 128; i += 16) ctx.fillRect(i, 0, 8, 128);
  } else if (pattern === 'checker') {
    const s = 16;
    for (let y = 0; y < 128; y += s) {
      for (let x = 0; x < 128; x += s) {
        ctx.fillStyle = (x / s + y / s) % 2 === 0 ? a : b;
        ctx.fillRect(x, y, s, s);
      }
    }
  } else if (pattern === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function loadTexture(url: string): Promise<THREE.Texture> {
  const cached = textureCache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        textureCache.set(url, tex);
        resolve(tex);
      },
      undefined,
      reject
    );
  });
}

function resolveFeel(att: SkinAttachment): SkinMaterialFeel {
  if (att.feel) return att.feel;
  try {
    return skinSlotMeta(att.slot).defaultFeel;
  } catch {
    return 'solid';
  }
}

async function buildMaterial(att: SkinAttachment): Promise<THREE.MeshStandardMaterial> {
  const feel = resolveFeel(att);
  const felt = materialForFeel(feel, {
    ...DEFAULT_SKIN_MATERIAL,
    ...att.material,
    color: att.material?.color || att.color || DEFAULT_SKIN_MATERIAL.color,
  });
  const mat = new THREE.MeshStandardMaterial({
    color: felt.color,
    metalness: felt.metalness ?? 0.15,
    roughness: felt.roughness ?? 0.65,
    transparent: (felt.opacity ?? 1) < 0.999,
    opacity: felt.opacity ?? 1,
    emissive: new THREE.Color(felt.emissive || '#000000'),
    emissiveIntensity: felt.emissiveIntensity ?? 0,
    side: THREE.DoubleSide,
  });
  if (att.textureUrl) {
    try {
      mat.map = await loadTexture(att.textureUrl);
      mat.needsUpdate = true;
    } catch {
      /* ignore bad texture */
    }
  } else {
    const proc = typeof document !== 'undefined' ? makeProceduralTexture(felt) : null;
    if (proc) {
      mat.map = proc;
      mat.needsUpdate = true;
    }
  }
  return mat;
}

/** Build a standalone Object3D for one attachment (for preview / thumbnail). */
export async function buildSkinPartMesh(att: SkinAttachment): Promise<THREE.Object3D> {
  // A body shell has no mesh of its own; it is grown over the avatar.
  if (att.shell || parseGarment(att.model)) return new THREE.Group();
  const bonded = att.bonded?.length ? att.bonded : [];

  const buildPrim = async (
    primitive: SkinPrimitive,
    shape: SkinShapeParams | undefined,
    matSrc: SkinAttachment | SkinBondedPart,
    name: string,
    sculpt?: SkinAttachment['sculpt']
  ) => {
    const geo = makeGeometry(primitive, shape ?? {});
    applySculptDataToGeometry(geo, sculpt);
    const mat = await buildMaterial({
      ...att,
      material: matSrc.material ?? att.material,
      color: matSrc.material?.color || att.color,
      textureUrl: 'textureUrl' in matSrc ? undefined : att.textureUrl,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = name;
    mesh.userData.sculptable = true;
    mesh.userData.bondId = 'id' in matSrc && name.startsWith('bond_') ? matSrc.id : undefined;
    return mesh;
  };

  let primary: THREE.Object3D;
  const kit = att.model?.startsWith(KIT_PREFIX) ? buildKitModel(att.model, att.material) : null;
  if (kit) {
    primary = kit;
  } else if (att.primitive && !att.model && !att.customModelUrl) {
    primary = await buildPrim(
      att.primitive,
      att.shape,
      att,
      `prim_${attachmentKey(att)}`,
      att.sculpt
    );
  } else {
    const shown = packWeaponAttachment(att);
    const src = resolveModelSrc(shown.model, shown.customModelUrl);
    if (!src) {
      primary = await buildPrim('box', { width: 0.3, height: 0.3, depth: 0.3 }, att, `prim_${attachmentKey(att)}`);
    } else {
      const { root, clips } = await loadAnimatedPrefab(src);
      if (clips.length) {
        root.userData.gltfClips = clips;
      }
      let hasSkinnedMesh = false;
      root.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) hasSkinnedMesh = true;
      });
      // Characters_7 clothing/full-body FBXs are authored in the same space as
      // Body_Blue_001. Planting them independently shifts the garment away from
      // the body; rigid props still need thumbnail-style planting.
      if (!hasSkinnedMesh) plantLocal(root);
      root.userData.packSkinnedAsset = hasSkinnedMesh;
      const solidHint = solidColorHintForSrc(src, att);
      // Characters_7 clothing / atlas fullbodies: make sure Textures.png is bound
      // and decoded before first paint (avoids grey chrome flash).
      if (!solidHint && /\/game\/skins\//i.test(src)) {
        await ensurePackAtlasMap(root, src);
      }
      const color = att.material?.color || att.color || solidHint || undefined;
      const matOverrides = att.material;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.userData.sculptable = true;
        const apply = (m: THREE.Material) => {
          const std = m as THREE.MeshStandardMaterial;
          // Food/prop costumes: drop the wrong Characters_7 atlas so the tint reads clean.
          if (solidHint && 'map' in std && std.map) {
            std.map = null;
          }
          if (color && 'color' in std) std.color?.set(color);
          if (matOverrides) {
            if (typeof matOverrides.metalness === 'number' && 'metalness' in std) {
              std.metalness = matOverrides.metalness;
            }
            if (typeof matOverrides.roughness === 'number' && 'roughness' in std) {
              std.roughness = matOverrides.roughness;
            }
            if (typeof matOverrides.opacity === 'number') {
              std.opacity = matOverrides.opacity;
              std.transparent = matOverrides.opacity < 0.999;
            }
          }
        };
        if (Array.isArray(mesh.material)) mesh.material.forEach(apply);
        else if (mesh.material) apply(mesh.material);
      });
      // Pack preview icons (128px FullBody_*.png etc.) are NOT UV atlases — applying
      // them as diffuse maps is what made inventory skins look flat grey/metal.
      if (att.textureUrl && !att.weaponSkinDesign && !isPackPreviewIconUrl(att.textureUrl)) {
        try {
          const tex = await loadTexture(att.textureUrl);
          root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const apply = (m: THREE.Material) => {
              const std = m as THREE.MeshStandardMaterial;
              if ('map' in std) {
                std.map = tex;
                std.needsUpdate = true;
              }
            };
            if (Array.isArray(mesh.material)) mesh.material.forEach(apply);
            else if (mesh.material) apply(mesh.material);
          });
        } catch {
          /* ignore */
        }
      }
      sanitizePackSkinMaterials(root);
      if (!solidHint) {
        // Reactive, name-independent: catches broken textures on ANY slot
        // (hats/glasses/custom uploads), not just the /fullbody/ category.
        await applyBrokenTextureFallback(root);
      }
      if (isWeaponPackModelUrl(src) || (att.slot === 'weapon' && !hasSkinnedMesh)) {
        // Weapons pivot on their planted centre: wrap so attachOne's
        // att.rotation / carry-pose rotation spin the mesh around the grip
        // area, not the model file's arbitrary origin (GLB guns used to swing
        // ~20cm off the hand, and differ from the Weapon Editor preview,
        // which already rotates around the planted centre).
        // The FBX pack is also authored ~316x larger than the GLB weapons, so
        // its mesh is scaled inside the wrapper (attachOne overwrites the
        // wrapper's scale with att.scale).
        const unit = new THREE.Group();
        unit.name = `weaponpack_${attachmentKey(att)}`;
        const unitScale = weaponModelUnitScale(src);
        if (unitScale !== 1) {
          root.position.multiplyScalar(unitScale);
          root.scale.multiplyScalar(unitScale);
        }
        unit.add(root);
        primary = unit;
      } else {
        primary = root;
      }
      // The knife ships near-black and disappears on dark maps; unskinned, it gets steel.
      if (/Bayonet/i.test(src) && !att.textureUrl && !att.weaponSkinDesign) {
        primary.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const steel = (m: THREE.Material) => {
            const copy = m.clone() as THREE.MeshStandardMaterial;
            copy.color?.lerp(new THREE.Color(0xc8d2de), 0.7);
            copy.emissive?.set(0x1c2430);
            return copy;
          };
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(steel) : steel(mesh.material);
        });
      }
      const design = att.weaponSkinDesign ? sanitizeWeaponSkinDesign(att.weaponSkinDesign) : null;
      if (design) {
        try {
          await applyWeaponSkinDesign(primary, design);
        } catch (err) {
          console.warn('[skin] weapon skin design failed', err);
        }
      }
    }
  }

  if (!bonded.length) return primary;

  // Compound skin: primary + bonded shapes in one group (editor + gameplay).
  const group = new THREE.Group();
  group.name = `compound_${attachmentKey(att)}`;
  group.add(primary);
  for (const part of bonded) {
    const mesh = await buildPrim(
      part.primitive,
      part.shape,
      part,
      `bond_${part.id}`,
      part.sculpt
    );
    mesh.position.set(...part.position);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(part.rotation[0]),
      THREE.MathUtils.degToRad(part.rotation[1]),
      THREE.MathUtils.degToRad(part.rotation[2])
    );
    mesh.scale.set(...part.scale);
    group.add(mesh);
  }
  return group;
}

function expandAttachments(attachments: SkinAttachment[]): SkinAttachment[] {
  const out: SkinAttachment[] = [];
  for (const att of attachments) {
    out.push(att);
    const meta = SKIN_ATTACH_SLOTS.find((s) => s.id === att.slot);
    if (att.pairMirror && meta?.canPairMirror) {
      out.push(mirrorAttachmentX(att));
    }
  }
  return out;
}

function normalizedBoneName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Rebind an imported Characters_7 garment to the avatar's live skeleton.
 * The garment's skin indices retain their original ordering; a new Skeleton
 * supplies the matching animated avatar bones in that same ordering.
 */
function rebindSkinnedAsset(
  avatarRoot: THREE.Object3D,
  importedRoot: THREE.Object3D
): boolean {
  const targetBones = new Map<string, THREE.Bone>();
  avatarRoot.traverse((o) => {
    if ((o as THREE.Bone).isBone || o.type === 'Bone') {
      targetBones.set(normalizedBoneName(o.name), o as THREE.Bone);
    }
  });

  const meshes: THREE.SkinnedMesh[] = [];
  importedRoot.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  if (!meshes.length || !targetBones.size) return false;

  // Validate every mesh before changing any of them. Falling back to the old
  // rigid attachment is safer than leaving a garment half rebound.
  const mappings = meshes.map((mesh) =>
    mesh.skeleton.bones.map((bone) => targetBones.get(normalizedBoneName(bone.name)) ?? null)
  );
  if (mappings.some((bones) => bones.some((bone) => !bone))) {
    console.warn('[skin] incompatible skinned asset; not all bones match the player rig');
    return false;
  }

  meshes.forEach((mesh, index) => {
    const source = mesh.skeleton;
    const skeleton = new THREE.Skeleton(
      mappings[index] as THREE.Bone[],
      source.boneInverses.map((inverse) => inverse.clone())
    );
    mesh.skeleton = skeleton;
    mesh.normalizeSkinWeights();
    mesh.frustumCulled = false;
    mesh.userData.reboundToPlayer = true;
  });

  // Remove the garment's duplicate rig. Duplicate DEF-* names can steal
  // AnimationMixer property bindings from the real player bones.
  const hasMesh = (root: THREE.Object3D) => {
    let found = false;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) found = true;
    });
    return found;
  };
  const hasBone = (root: THREE.Object3D) => {
    let found = false;
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone || o.type === 'Bone') found = true;
    });
    return found;
  };
  for (const child of [...importedRoot.children]) {
    if (hasBone(child) && !hasMesh(child)) child.removeFromParent();
  }
  return true;
}

/**
 * Place holder so `att.position` (character-local, feet y=0) matches
 * the Model Editor "On body" preview exactly in gameplay.
 */
function placeHolder(
  avatarRoot: THREE.Object3D,
  group: THREE.Group,
  att: SkinAttachment,
  holder: THREE.Object3D
) {
  const meta = SKIN_ATTACH_SLOTS.find((s) => s.id === att.slot);
  const mode = att.attachMode ?? meta?.defaultAttachMode ?? 'body';
  const charLocal = new THREE.Vector3(...att.position);

  avatarRoot.updateMatrixWorld(true);

  if (mode === 'body') {
    holder.position.copy(charLocal);
    group.add(holder);
    return;
  }

  // Bone mode: convert character-local → bone-local at current bind pose
  let bone: THREE.Object3D | null = null;
  if (att.bone) bone = avatarRoot.getObjectByName(att.bone) ?? null;
  if (!bone && meta) bone = findBone(avatarRoot, meta.boneHints);

  if (!bone) {
    holder.position.copy(charLocal);
    group.add(holder);
    return;
  }
  if (!att.gripAtBone) bone = nearestSideBone(avatarRoot, bone, charLocal);

  // Follow the bone through a character-aligned wrapper: at the bind pose the
  // wrapper's space == avatar space, so `att.position/rotation` keep their
  // authored character-local meaning (Model Editor / Weapon Editor), while
  // the part now moves with the animated bone. Previously the holder was
  // dropped into raw bone space with identity rotation, so its orientation
  // depended on the rig's bone axes (and on the default pack rig no hand /
  // head bone was even found, so parts never followed the animation).
  const bindWorld = boneBindWorldMatrix(avatarRoot, bone);
  const align = new THREE.Group();
  align.name = `skin_align_${attachmentKey(att)}`;
  bindWorld
    .clone()
    .invert()
    .multiply(avatarRoot.matrixWorld)
    .decompose(align.position, align.quaternion, align.scale);
  if (att.gripAtBone) {
    // Weapon with no authored hold pose: grip sits exactly on the hand.
    const bonePosInAvatar = new THREE.Vector3().setFromMatrixPosition(
      avatarRoot.matrixWorld.clone().invert().multiply(bindWorld)
    );
    holder.position.copy(bonePosInAvatar).add(charLocal);
  } else {
    holder.position.copy(charLocal);
  }
  align.add(holder);
  bone.add(align);
}

async function attachOne(
  avatarRoot: THREE.Object3D,
  group: THREE.Group,
  att: SkinAttachment,
  isCurrent: () => boolean
) {
  const root = await buildSkinPartMesh(att);
  if (!isCurrent()) return;
  const followsPlayerSkeleton =
    root.userData.packSkinnedAsset === true && rebindSkinnedAsset(avatarRoot, root);
  root.scale.set(...att.scale);
  root.rotation.set(
    THREE.MathUtils.degToRad(att.rotation[0]),
    THREE.MathUtils.degToRad(att.rotation[1]),
    THREE.MathUtils.degToRad(att.rotation[2])
  );

  const holder = new THREE.Group();
  holder.name = `skin_${attachmentKey(att)}`;
  if (att.slot === 'weapon') {
    holder.userData.isWeaponSkin = true;
    // Bubble clips up so ThreeCharacter can drive a weapon mixer.
    if (Array.isArray(root.userData.gltfClips)) {
      holder.userData.gltfClips = root.userData.gltfClips;
    }
  }
  const feel = resolveFeel(att);
  holder.userData.skinFeel = feel;
  holder.userData.skinSway =
    feel === 'cape' ? 1 : feel === 'cloth' ? 0.45 : 0;
  holder.userData.baseRotZ = holder.rotation.z;
  holder.userData.baseRotX = holder.rotation.x;
  if (att.gripAtBone) {
    // Hand closes ~30% up the weapon (grip / magazine well), not on the very
    // bottom of the magazine — measured after the hold rotation is applied.
    root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root);
    if (!b.isEmpty()) {
      root.position.y -= b.min.y + (b.max.y - b.min.y) * (att.gripUp ?? 0.3);
      // With a known grip the length is measured from the rear end itself.
      root.position.z -= att.gripUp === undefined ? -(b.max.z - b.min.z) * (att.gripAlong ?? 0) : b.min.z + (b.max.z - b.min.z) * (att.gripAlong ?? 0);
      if (att.gripShift) root.position.add(new THREE.Vector3(...att.gripShift));
    }
  }
  holder.add(root);
  if (followsPlayerSkeleton) {
    // Skinned pack clothes are already authored around the character origin.
    // Never parent their whole rig to one hand/head/foot bone.
    holder.position.set(...att.position);
    group.add(holder);
  } else {
    placeHolder(avatarRoot, group, att, holder);
  }
}

export async function applySkinAttachments(
  avatarRoot: THREE.Object3D,
  allAttachments: SkinAttachment[],
  /** False for bodies that are not players: the game-wide skin finish leaves them alone. */
  isPlayer = true
): Promise<void> {
  if (isPlayer) void loadSkinFinish();
  await attachAll(avatarRoot, allAttachments);
  if (isPlayer) markPlayerSkin(avatarRoot);
}

async function attachAll(avatarRoot: THREE.Object3D, allAttachments: SkinAttachment[]): Promise<void> {
  // Weapon finishes paint whatever is held; they add nothing to the body.
  const attachments = allAttachments.filter((a) => !a.finishFor);
  clearSkinAttachments(avatarRoot);
  const generation = attachmentGeneration.get(avatarRoot) ?? 0;
  const isCurrent = () => attachmentGeneration.get(avatarRoot) === generation;
  avatarRoot.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) mesh.visible = true;
  });
  if (!attachments.length) return;

  const group = new THREE.Group();
  group.name = ATTACH_ROOT_NAME;
  avatarRoot.add(group);

  const expanded = expandAttachments(attachments);
  const shells = expanded.filter((att) => att.shell);
  const garments = expanded.filter((att) => parseGarment(att.model));

  // Body-slot meshes (Body_Blue_002 etc.) are alternate body meshes — after a
  // successful rebind we hide the default pack body so only one body shows.
  // Fullbody costumes intentionally stay OVER the default player model and
  // must never replace / hide it (live match + inventory + play test).
  const bodyAtts = expanded.filter((att) => att.slot === 'body');
  const loadableBodies = bodyAtts.filter(
    (att) => !!resolveModelSrc(att.model, att.customModelUrl)
  );
  const bodySwapPending = loadableBodies.length > 0;
  let bodySwapLoaded = false;

  for (const att of expanded) {
    if (att.shell || parseGarment(att.model)) continue;
    try {
      const before = new Set<THREE.Object3D>();
      avatarRoot.traverse((o) => before.add(o));
      await attachOne(avatarRoot, group, att, isCurrent);
      // A bought body replaces the default one, team colour included.
      if (att.slot === 'body') {
        avatarRoot.traverse((o) => {
          if (!before.has(o) && (o as THREE.Mesh).isMesh) o.userData.bodyMesh = true;
        });
      }
      if (att.slot === 'body' && resolveModelSrc(att.model, att.customModelUrl)) {
        bodySwapLoaded = true;
      }
      if (!isCurrent()) return;
    } catch (err) {
      console.warn('[applySkinAttachments]', att.slot, err);
    }
  }

  if (bodySwapPending && bodySwapLoaded) {
    avatarRoot.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && !mesh.userData.reboundToPlayer) {
        mesh.visible = false;
      }
    });
  }

  // Garments and shells go last, over whichever body is showing.
  for (const att of garments) {
    try {
      const material = await buildMaterial({ ...att, material: { ...att.material!, emissive: '#000000' } });
      material.polygonOffset = true;
      material.polygonOffsetFactor = -1;
      const decal = parseGarment(att.model)!.decal;
      if (decal) {
        if (decal.text) material.map = textTexture(decal.text, att.material?.color || '#ffffff');
        // A picture that did not load would show as a plain patch.
        else if (!att.textureUrl || !material.map) continue;
        material.color.set('#ffffff');
        material.transparent = true;
        material.alphaTest = 0.05;
        material.side = THREE.FrontSide;
        material.polygonOffsetFactor = -2;
        material.needsUpdate = true;
      }
      const studs = material.clone();
      studs.color = new THREE.Color(att.material?.emissive || att.material?.color || '#d9d2c0');
      if (!isCurrent()) return;
      attachGarment(avatarRoot, attachmentKey(att), parseGarment(att.model)!, material, studs);
    } catch (err) {
      console.warn('[applySkinAttachments] garment', err);
    }
  }

  for (const att of shells) {
    try {
      const shell = sanitizeShell(att.shell);
      if (!shell || !isCurrent()) continue;
      const material = await buildMaterial(att);
      material.polygonOffset = true;
      material.polygonOffsetFactor = -1;
      const spikeMaterial = material.clone();
      if (shell.spikes?.color) spikeMaterial.color = new THREE.Color(shell.spikes.color);
      if (!isCurrent()) return;
      attachBodyShell(avatarRoot, attachmentKey(att), shell, material, spikeMaterial);
    } catch (err) {
      console.warn('[applySkinAttachments] shell', err);
    }
  }
}

export interface WeaponSwayOpts {
  enabled: boolean;
  /** Idle sway amplitude (degrees). */
  amplitudeDeg: number;
  /** Idle sway speed (Hz). */
  speedHz: number;
  /** Extra amplitude multiplier while the player is moving. */
  moveMult: number;
  /** Whether the player is currently moving (extra sway kicks in). */
  moving: boolean;
}

/** Idle weapon sway rotation (radians) at time `t`; null when disabled. */
export function weaponSwayAngles(t: number, sway: WeaponSwayOpts): { x: number; z: number } | null {
  if (!sway.enabled) return null;
  const amp =
    THREE.MathUtils.degToRad(Math.max(0, sway.amplitudeDeg)) *
    (sway.moving ? Math.max(1, sway.moveMult) : 1);
  const freq = Math.max(0.05, sway.speedHz) * Math.PI * 2;
  return { x: Math.sin(t * freq) * amp, z: Math.sin(t * freq * 0.6 + 1.3) * amp * 0.6 };
}

/**
 * Soft sway for cloth / cape parts, plus idle weapon sway (CombatSettings
 * swayEnabled/swayAmplitudeDeg/swaySpeedHz/swayMoveMult) — call each frame
 * from character update. Weapon sway targets the holder group tagged
 * `userData.isWeaponSkin` by attachOne() in this file.
 */
export function tickSkinAttachments(
  avatarRoot: THREE.Object3D,
  dt: number,
  timeSec?: number,
  weaponSway?: WeaponSwayOpts
) {
  const t = timeSec ?? performance.now() * 0.001;
  // Walk whole avatar — bone-parented skins live outside __skin_attachments
  avatarRoot.traverse((o) => {
    const sway = o.userData?.skinSway;
    if (sway && typeof sway === 'number' && sway > 0) {
      const amp = 0.045 * sway;
      const baseZ = typeof o.userData.baseRotZ === 'number' ? o.userData.baseRotZ : 0;
      const baseX = typeof o.userData.baseRotX === 'number' ? o.userData.baseRotX : 0;
      o.rotation.z = baseZ + Math.sin(t * 2.2 + o.id) * amp;
      o.rotation.x = baseX + Math.sin(t * 1.6 + o.id * 0.7) * amp * 0.55;
    }
    if (weaponSway?.enabled && o.userData?.isWeaponSkin) {
      const angles = weaponSwayAngles(t, weaponSway)!;
      const baseZ = typeof o.userData.baseRotZ === 'number' ? o.userData.baseRotZ : 0;
      const baseX = typeof o.userData.baseRotX === 'number' ? o.userData.baseRotX : 0;
      o.rotation.x = baseX + angles.x;
      o.rotation.z = baseZ + angles.z;
    }
  });
  void dt;
}

/**
 * Render a skin part alone (no full avatar) for shop thumbnails.
 * Returns a JPEG data URL or null.
 */
export async function captureSkinPartThumbnail(
  att: SkinAttachment,
  size = 256
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0e1620');
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const sun = new THREE.DirectionalLight(0xfff0dd, 1.1);
    sun.position.set(2, 3, 4);
    scene.add(sun);

    const part = await buildSkinPartMesh(att);
    part.scale.set(...att.scale);
    part.rotation.set(
      THREE.MathUtils.degToRad(att.rotation[0]),
      THREE.MathUtils.degToRad(att.rotation[1] + 25),
      THREE.MathUtils.degToRad(att.rotation[2])
    );
    scene.add(part);

    part.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(part);
    const center = new THREE.Vector3();
    const sizeV = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(sizeV);
    const maxDim = Math.max(sizeV.x, sizeV.y, sizeV.z, 0.2);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
    const dist = maxDim * 2.4;
    camera.position.set(center.x + dist * 0.55, center.y + dist * 0.25, center.z + dist);
    camera.lookAt(center);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderInked(renderer, scene, camera);
    const url = renderer.domElement.toDataURL('image/jpeg', 0.82);
    // part's material is always this call's own clone (buildSkinPartMesh);
    // its geometry may be cache-shared for GLB-backed parts, so only the
    // material is safe to dispose here (see disposeClonedMaterials).
    disposeClonedMaterials(part);
    renderer.dispose();
    return url;
  } catch (err) {
    console.warn('[captureSkinPartThumbnail]', err);
    return null;
  }
}
