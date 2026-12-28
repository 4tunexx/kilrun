import * as THREE from 'three';
import { slabGeometry } from './slab-geometry';
import { createAmbientParticles } from './ambient-fx';
import { setCelLook, setObjectInk, type ObjectInk } from '../renderer/cel-shading';
import { weatherDaylight, weatherEffect, weatherFor, weatherLight, type WeatherSettings } from './weather';
import { createLensFeed, createWeatherFx, type WeatherFx } from './weather-fx';
import type { EditorEntity, MapEnvironment, EntityGlow } from './map-document';
import { ensureTriggerZone, ensureCtfFlag, ensureControlPoint, ensureLight, ensurePushRail, ensureSpinHazard } from './map-document';

/** Sky preset hex colors — shared by editor, Play Test, and live match. */
export const MAP_SKY_COLORS: Record<string, string> = {
  cavern: '#0a1220',
  dusk: '#1a1530',
  bright: '#87b5e0',
  void: '#050508',
  custom: '#0a1220',
};

export function resolveSkyColor(env: MapEnvironment): string {
  if (env.sky === 'custom') return env.skyColor || '#0a1220';
  return MAP_SKY_COLORS[env.sky] ?? env.skyColor ?? '#0a1220';
}

export function resolveFogColor(env: MapEnvironment): string {
  return env.fogColor || env.horizonColor || resolveSkyColor(env);
}

const GLOW_HALO_NAME = '__glow_halo__';
const GLOW_LIGHT_NAME = '__glow_point_light__';
const GLOW_BASELINE_SAVED = '__glowBaselineSaved';

/** THREE.Color.toJSON() is a hex number — Material.clone() JSON-round-trips userData. */
function colorFromStored(value: unknown): THREE.Color | null {
  if (value instanceof THREE.Color) return value;
  if (value && typeof value === 'object' && (value as THREE.Color).isColor) {
    return value as THREE.Color;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new THREE.Color().setHex(value);
  }
  if (typeof value === 'string' && value.length > 0) {
    try {
      return new THREE.Color(value);
    } catch {
      return null;
    }
  }
  return null;
}

function origAlbedo(mat: THREE.MeshStandardMaterial): THREE.Color | null {
  return colorFromStored(mat.userData.__origColorHex) ?? colorFromStored(mat.userData.__origColor);
}

function origEmissive(mat: THREE.MeshStandardMaterial): THREE.Color | null {
  return (
    colorFromStored(mat.userData.__origEmissiveHex) ?? colorFromStored(mat.userData.__origEmissive)
  );
}

function snapshotGlowBaseline(mat: THREE.MeshStandardMaterial) {
  if (mat.userData[GLOW_BASELINE_SAVED] === true) return;
  const em = mat.emissive?.clone?.() ?? new THREE.Color(0, 0, 0);
  mat.userData.__origEmissiveHex = em.getHex();
  mat.userData.__origEmissiveIntensity = mat.emissiveIntensity;
  if ('color' in mat && mat.color) {
    const albedoHex = mat.color.getHex();
    mat.userData.__meshAlbedoHex = albedoHex;
    mat.userData.__origColorHex = albedoHex;
  }
  if ('roughness' in mat) mat.userData.__origRoughness = mat.roughness;
  mat.userData.__origToneMapped = mat.toneMapped;
  mat.userData[GLOW_BASELINE_SAVED] = true;
}

function nativeAlbedo(mat: THREE.MeshStandardMaterial): THREE.Color | null {
  return colorFromStored(mat.userData.__meshAlbedoHex) ?? origAlbedo(mat);
}

/** Apply authored opacity to all mesh materials under a root. */
export function applyEntityOpacity(root: THREE.Object3D, opacity: number | undefined | null) {
  const hasAuthored = typeof opacity === 'number' && Number.isFinite(opacity);
  const authored = hasAuthored ? Math.min(1, Math.max(0, opacity as number)) : null;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.material) return;
    if (child.name === GLOW_HALO_NAME) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m || !('opacity' in m)) continue;
      const mat = m as THREE.MeshStandardMaterial;
      if (typeof mat.userData.__origOpacity !== 'number') {
        mat.userData.__origOpacity = typeof mat.opacity === 'number' ? mat.opacity : 1;
      }
      const o = authored ?? mat.userData.__origOpacity;
      mat.transparent = o < 0.999;
      mat.opacity = o;
      mat.needsUpdate = true;
    }
  });
}

/**
 * Tint mesh albedo from Properties → Color. Native GLB albedo is snapshotted
 * once; clearing `color` restores it. Glow lerps from the authored tint (or
 * native albedo when color is cleared).
 */
const ORIG_MAPS = new WeakMap<THREE.Material, THREE.Texture | null>();

export function applyEntityColor(root: THREE.Object3D, color?: string, flat?: boolean) {
  const tint = color ? new THREE.Color(color) : flat ? new THREE.Color('#c8c8c8') : null;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.material) return;
    if (child.name === GLOW_HALO_NAME) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m || !('color' in m) || !(m as THREE.MeshStandardMaterial).color) continue;
      const mat = m as THREE.MeshStandardMaterial;
      snapshotGlowBaseline(mat);
      // WeakMap, not userData: Material.clone() JSON-serialises userData and would mangle a Texture.
      if (!ORIG_MAPS.has(mat)) ORIG_MAPS.set(mat, mat.map ?? null);
      const wantMap = flat ? null : (ORIG_MAPS.get(mat) ?? null);
      if (mat.map !== wantMap) {
        mat.map = wantMap;
        mat.needsUpdate = true;
      }
      if (tint) {
        mat.color.copy(tint);
        mat.userData.__origColorHex = tint.getHex();
      } else {
        const native = nativeAlbedo(mat);
        if (native) {
          mat.color.copy(native);
          mat.userData.__origColorHex = native.getHex();
        }
      }
      mat.needsUpdate = true;
    }
  });
}

/** Re-apply opacity, albedo, and glow after an async material clone. */
export function applyEntitySurfaceStyle(
  root: THREE.Object3D,
  ent: { opacity?: number; color?: string; flatColor?: boolean; glow?: EntityGlow; ink?: Partial<ObjectInk> }
) {
  applyEntityOpacity(root, ent.opacity);
  applyEntityColor(root, ent.color, ent.flatColor);
  applyEntityGlow(root, ent.glow, ent.color);
  setObjectInk(root, ent.ink);
}

function clampGlow(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n));
}

/** Surface emissive from Brightness slider. Linear — no cliff past 1.0. */
export function glowSurfaceEmissive(brightness?: number): number {
  const v = typeof brightness === 'number' && Number.isFinite(brightness) ? brightness : 1;
  return clampGlow(v, 0.05, 3) * 0.42;
}

/** Halo amount from Glow Intensity slider (0 = mesh only, 1 = full bloom). */
export function glowBloomAmount(bloom?: number): number {
  const v = typeof bloom === 'number' && Number.isFinite(bloom) ? bloom : 0.35;
  return clampGlow(v, 0, 1);
}

function stripGlowHalos(root: THREE.Object3D) {
  const remove: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child.name === GLOW_HALO_NAME) remove.push(child);
  });
  for (const halo of remove) {
    halo.removeFromParent();
    if (halo instanceof THREE.Mesh) {
      halo.geometry.dispose();
      const mat = halo.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  }
}

/**
 * Make a surface self-lit (emissive). Soft bleed comes from the bloom pass
 * in the editor / Play Test / live renderer — extra mesh copies always look
 * like glass boxes on doorways.
 */
export function applyEntityGlow(
  root: THREE.Object3D,
  glow: EntityGlow | undefined,
  fallbackColor?: string
) {
  const isGlowing = glow?.enabled === true;
  const glowHex = glow?.color || fallbackColor || '#00f0ff';
  const glowColor = new THREE.Color(glowHex);
  const surface = glowSurfaceEmissive(glow?.intensity);
  const bloomAmt = isGlowing ? glowBloomAmount(glow?.bloom) : 0;

  stripGlowHalos(root);

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.material) return;
    if (child.name === GLOW_HALO_NAME) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m || !('emissive' in m)) continue;
      const mat = m as THREE.MeshStandardMaterial;
      snapshotGlowBaseline(mat);
      if (isGlowing) {
        child.userData.bloom = bloomAmt > 0.01;
        child.userData.bloomStrength = bloomAmt;
        child.userData.bloomColor = glowHex;
        mat.emissive.copy(glowColor);
        mat.emissiveIntensity = surface;
        mat.toneMapped = true;
        if ('color' in mat && mat.color) {
          const orig = origAlbedo(mat);
          if (orig) mat.color.copy(orig).lerp(glowColor, 0.28);
          else mat.color.copy(glowColor).multiplyScalar(0.65);
        }
        if ('roughness' in mat) mat.roughness = Math.min(mat.roughness, 0.45);
      } else {
        child.userData.bloom = false;
        child.userData.bloomStrength = 0;
        child.userData.bloomColor = undefined;
        const em = origEmissive(mat);
        if (em) {
          mat.emissive.copy(em);
          mat.emissiveIntensity = mat.userData.__origEmissiveIntensity ?? 0;
        } else {
          mat.emissive.set(0x000000);
          mat.emissiveIntensity = 0;
        }
        const albedo = origAlbedo(mat);
        if (albedo) mat.color.copy(albedo);
        if (typeof mat.userData.__origRoughness === 'number') {
          mat.roughness = mat.userData.__origRoughness;
        }
        if (typeof mat.userData.__origToneMapped === 'boolean') {
          mat.toneMapped = mat.userData.__origToneMapped;
        } else {
          mat.toneMapped = true;
        }
      }
      mat.needsUpdate = true;
    }
  });

  const existingLight = root.getObjectByName(GLOW_LIGHT_NAME) as THREE.PointLight | null;
  if (isGlowing && glow?.castLight) {
    const lightDist = glow.lightDistance ?? 6;
    const lightInt = glow.lightIntensity ?? 1.0;
    if (existingLight) {
      existingLight.color.copy(glowColor);
      existingLight.distance = lightDist;
      existingLight.intensity = lightInt;
    } else {
      const pLight = new THREE.PointLight(glowColor, lightInt, lightDist);
      pLight.name = GLOW_LIGHT_NAME;
      pLight.position.set(0, 0.5, 0);
      root.add(pLight);
    }
  } else if (existingLight) {
    existingLight.removeFromParent();
    existingLight.dispose();
  }
}

/**
 * Animate dynamic glow pulse / breathe / flicker / flash each frame.
 */
export function tickEntityGlow(
  root: THREE.Object3D,
  glow: EntityGlow | undefined,
  elapsedMs: number
) {
  if (!glow?.enabled || !glow.pulse || glow.pulse === 'none') return;
  const minFactor = Math.max(0, Math.min(1, glow.pulseMin ?? 0.25));
  const hz = Math.max(0.1, glow.pulseSpeed ?? 1.0);
  const t = ((elapsedMs / 1000) * hz + (glow.pulsePhase ?? 0)) * Math.PI * 2;

  let factor = 1.0;
  switch (glow.pulse) {
    case 'breathe': {
      // Smooth sinusoidal glow
      factor = minFactor + (1 - minFactor) * (0.5 + 0.5 * Math.sin(t));
      break;
    }
    case 'pulse': {
      // Sharp heartbeat pulse
      const s = Math.sin(t);
      factor = minFactor + (1 - minFactor) * Math.pow(Math.max(0, s), 3);
      break;
    }
    case 'flicker': {
      // Neon sign electric buzzing flicker
      const noise =
        Math.sin(t * 1.7) * 0.25 +
        Math.sin(t * 3.3) * 0.2 +
        Math.sin(t * 7.1) * 0.15;
      const glitch = Math.sin(t * 11) > 0.82 ? -0.4 : 0.05;
      factor = Math.max(minFactor, Math.min(1.2, 0.75 + noise + glitch));
      break;
    }
    case 'flash': {
      // Strobe / warning flash
      factor = Math.sin(t) > 0.2 ? 1.0 : minFactor;
      break;
    }
  }

  const currentIntensity = glowSurfaceEmissive(glow.intensity) * factor;
  const bloomAmt = glowBloomAmount(glow.bloom) * factor;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.material) return;
    if (child.name === GLOW_HALO_NAME) return;
    child.userData.bloom = bloomAmt > 0.01;
    child.userData.bloomStrength = bloomAmt;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) {
      if (!m || !('emissiveIntensity' in m)) continue;
      (m as THREE.MeshStandardMaterial).emissiveIntensity = currentIntensity;
    }
  });

  const pLight = root.getObjectByName(GLOW_LIGHT_NAME) as THREE.PointLight | null;
  if (pLight) {
    pLight.intensity = (glow.lightIntensity ?? 1.0) * factor;
  }
}

export type AuthoredEnvLights = {
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
};

export type ApplyAuthoredEnvironmentOpts = {
  lights?: AuthoredEnvLights;
  /** Optional ground mesh whose visibility/color/texture follow env.floor. */
  floorMesh?: THREE.Mesh;
  /** Optional grid helper shown when floor === 'grid'. */
  grid?: THREE.Object3D;
  /** Cap fog density (Play Test uses a lower cap for readability). */
  maxFogDensity?: number;
  /** Where the sun light stands without weather; left where it is when unset. */
  sunHome?: readonly [number, number, number];
  /** Rain, wind and thunder are heard. */
  sound?: boolean;
  /** When false, skip equirect sky texture (faster preview). Default true. */
  loadSkyTexture?: boolean;
};

/**
 * Dims or tints the lights for the weather, and turns the sun light to where the sun or moon stands.
 * `home` is where the sun light is without weather.
 */
export function applyWeatherLights(lights: AuthoredEnvLights, weather: WeatherSettings | undefined, home: readonly [number, number, number]) {
  const { ambient, sun, hemi } = lights;
  const day = weatherDaylight(weather);
  const body = weatherLight(weather);
  ambient.intensity *= day;
  hemi.intensity *= day;
  sun.intensity *= day * (body?.light ?? 1);
  if (body) sun.color.set(body.color);
  const far = Math.hypot(...home);
  sun.position.set(...(body ? (body.direction.map((v) => v * far) as [number, number, number]) : home));
}

/** Where the sun light stands in Play Test and matches when the weather does not say. */
export const SUN_HOME = [10, 22, 8] as const;

/** The map's fog, or the weather's in its place. */
export function weatherFog(weather: WeatherSettings | undefined): { color: string; density: number } | null {
  const fog = weatherEffect(weather, 'fog');
  return fog.on ? { color: fog.color as string, density: fog.density as number } : null;
}

/** Radial gradient used by the void shadow halo planes. */
function makeVoidShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const ctx = cvs.getContext('2d')!;
  const grd = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.02,
    size / 2,
    size / 2,
    size * 0.5
  );
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The abyss under a deep void map: stacked dark mist over a near-black floor, so a drop reads as
 * depth and whatever reaches down into it fades out. Null unless the map sets a void depth.
 */
export function createVoidAbyss(env: MapEnvironment): { group: THREE.Group; dispose: () => void } | null {
  const depth = env.floor === 'void' ? Math.min(80, Math.max(0, env.voidDepth ?? 0)) : 0;
  if (!(depth > 0)) return null;
  const base = new THREE.Color(env.voidColor ?? env.voidFogColor ?? '#050810');
  const geometry = new THREE.PlaneGeometry(1600, 1600);
  const materials: THREE.Material[] = [];
  const group = new THREE.Group();
  group.name = '__void_abyss';
  group.userData.skipBloom = true;
  // [fraction of the depth, brightness of the mist, opacity]
  const layers = [
    [0.16, 0.7, 0.28],
    [0.32, 0.5, 0.38],
    [0.52, 0.34, 0.5],
    [0.74, 0.2, 0.62],
    [1, 0.06, 1],
  ];
  layers.forEach(([at, shade, opacity], i) => {
    const material = new THREE.MeshBasicMaterial({
      color: base.clone().multiplyScalar(shade),
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -depth * at;
    // Deepest first, so each layer of mist is laid over the ones under it.
    mesh.renderOrder = -20 + (layers.length - i);
    mesh.raycast = () => {};
    group.add(mesh);
  });
  return {
    group,
    dispose: () => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Apply map document environment (sky / fog / lights / floor) so Play Test
 * and live match match the editor viewport look. Includes the void preset
 * overrides (void fog / sky tint / floor tint / glowing shadow halo) so
 * World-tab void settings behave identically in every mode.
 */
export function applyAuthoredEnvironment(
  scene: THREE.Scene,
  env: MapEnvironment,
  opts: ApplyAuthoredEnvironmentOpts = {}
): { tick: WeatherFx['tick']; lens: ReturnType<typeof createLensFeed>; dispose: () => void } {
  const weather = weatherFor(env.weather, 'play');
  setCelLook(env.look);
  const isVoid = env.floor === 'void';
  const skyHex = resolveSkyColor(env);
  // Void maps: void-specific fog override (density & color) so the abyss keeps
  // its authored glow. Falls back to global fog settings when unset.
  const fogHex = isVoid && env.voidFogColor ? env.voidFogColor : resolveFogColor(env);
  const fogDensity = Math.min(
    isVoid && env.voidFogDensity != null ? env.voidFogDensity : env.fogDensity ?? 0.022,
    opts.maxFogDensity ?? Number.POSITIVE_INFINITY
  );
  const safeFogDensity = Number.isFinite(fogDensity)
    ? Math.max(0, Math.min(0.2, fogDensity))
    : 0.022;
  // Void maps tint the solid sky towards the void color so the horizon matches
  // the abyss below (never overrides an authored sky texture).
  const solidSkyHex = isVoid && env.voidColor && !env.skyTextureUrl ? env.voidColor : skyHex;

  let skyTexture: THREE.Texture | null = null;
  let cancelled = false;
  const disposables: Array<{ dispose: () => void }> = [];
  const spawnedMeshes: THREE.Object3D[] = [];

  const setSolidSky = () => {
    scene.background = new THREE.Color(solidSkyHex);
    scene.environment = null;
  };

  if (opts.loadSkyTexture !== false && env.skyTextureUrl) {
    new THREE.TextureLoader().load(
      env.skyTextureUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        skyTexture = tex;
        scene.background = tex;
        scene.environment = tex;
      },
      undefined,
      () => {
        if (!cancelled) setSolidSky();
      }
    );
  } else {
    setSolidSky();
  }

  // Weather fog was asked for by name, so it is not thinned like the World tab's.
  const thick = weatherFog(weather);
  scene.fog = new THREE.FogExp2(thick?.color ?? fogHex, thick?.density ?? safeFogDensity);

  if (opts.lights) {
    const { ambient, sun, hemi } = opts.lights;
    ambient.intensity = env.ambientIntensity ?? 0.55;
    sun.intensity = env.sunIntensity ?? 1.15;
    if (env.sunColor) sun.color.set(env.sunColor);
    else sun.color.set(0xfff2d6);
    hemi.intensity = Math.max(0.2, (env.ambientIntensity ?? 0.55) * 0.85);
    if (env.horizonColor) hemi.groundColor.set(env.horizonColor);
    applyWeatherLights(opts.lights, weather, opts.sunHome ?? opts.lights.sun.position.toArray());
  }

  if (opts.grid) {
    opts.grid.visible = env.floor === 'grid';
  }

  if (opts.floorMesh) {
    const floor = opts.floorMesh;
    // Void floor tint: when authored, render the floor plane as a translucent
    // colored disc instead of hiding it entirely (matches editor viewport).
    const legacyVoidTint = Boolean(env.voidColor);
    const voidFloorColor = env.voidFloorColor ?? env.voidColor ?? '#050810';
    const voidFloorOpacity = env.voidFloorOpacity ?? (legacyVoidTint ? 0.92 : 1);
    const showVoidFloor =
      isVoid &&
      (env.voidFloorColor != null || env.voidColor != null || voidFloorOpacity > 0.01);
    floor.visible = !isVoid || showVoidFloor;
    const mat = floor.material as THREE.MeshStandardMaterial;
    if (env.floor === 'water') {
      mat.color.set('#0e4a6e');
      mat.transparent = true;
      mat.opacity = 0.75;
      mat.metalness = 0.4;
      mat.roughness = 0.2;
    } else if (isVoid && showVoidFloor) {
      mat.color.set(voidFloorColor);
      mat.transparent = voidFloorOpacity < 0.999;
      mat.opacity = Math.max(0, Math.min(1, voidFloorOpacity));
      mat.metalness = 0.08;
      mat.roughness = 0.95;
    } else if (isVoid) {
      mat.color.set('#000000');
      mat.transparent = true;
      mat.opacity = 0;
      mat.metalness = 0;
      mat.roughness = 1;
    } else {
      mat.color.set(env.floorColor || '#1a2740');
      mat.transparent = false;
      mat.opacity = 1;
      mat.metalness = 0;
      mat.roughness = 1;
    }
    const tile = Math.max(1, env.floorTextureScale ?? 40);
    if (!isVoid && env.defaultTextureUrl) {
      new THREE.TextureLoader().load(env.defaultTextureUrl, (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(tile, tile);
        if (mat.map && mat.map !== tex) mat.map.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
      });
    } else if (mat.map) {
      mat.map.dispose();
      mat.map = null;
      mat.needsUpdate = true;
    }
  }

  const abyss = createVoidAbyss(env);
  if (abyss) {
    scene.add(abyss.group);
    spawnedMeshes.push(abyss.group);
    disposables.push(abyss);
  }

  const particles = createAmbientParticles(env);
  if (particles) {
    scene.add(particles.points);
    spawnedMeshes.push(particles.points);
    disposables.push(particles);
  }

  const weatherFx = weather ? createWeatherFx(weather, { hemi: opts.lights?.hemi, sound: opts.sound }) : null;
  if (weatherFx) {
    scene.add(weatherFx.group);
    disposables.push(weatherFx);
  }

  // Void shadow / glowing fog halo under the platforms (two-stage additive
  // radial glow) — same construction as the editor viewport.
  const shadowIntensity = isVoid ? Math.max(0, Math.min(2, env.voidShadowIntensity ?? 0)) : 0;
  if (shadowIntensity > 0) {
    const voidFloorColorForShadow = env.voidFloorColor ?? env.voidColor ?? '#050810';
    const shadowColor = env.voidShadowColor ?? env.voidFogColor ?? voidFloorColorForShadow;
    const voidShadowTex = makeVoidShadowTexture();
    disposables.push(voidShadowTex);

    const voidShadowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(shadowColor),
      transparent: true,
      opacity: 0.9 * shadowIntensity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: voidShadowTex,
    });
    disposables.push(voidShadowMat);
    const voidShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), voidShadowMat);
    disposables.push(voidShadowMesh.geometry);
    voidShadowMesh.rotation.x = -Math.PI / 2;
    voidShadowMesh.position.y = -0.012;
    voidShadowMesh.renderOrder = 1;
    scene.add(voidShadowMesh);
    spawnedMeshes.push(voidShadowMesh);

    // Inner halo uses a slightly brighter shade — feels more volumetric right
    // under the platforms.
    const brighter = new THREE.Color(shadowColor).offsetHSL(0, 0, 0.06);
    const voidShadowInnerMat = new THREE.MeshBasicMaterial({
      color: brighter,
      transparent: true,
      opacity: 0.55 * shadowIntensity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: voidShadowTex,
    });
    disposables.push(voidShadowInnerMat);
    const voidShadowInner = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), voidShadowInnerMat);
    disposables.push(voidShadowInner.geometry);
    voidShadowInner.rotation.x = -Math.PI / 2;
    voidShadowInner.position.y = -0.008;
    voidShadowInner.renderOrder = 2;
    scene.add(voidShadowInner);
    spawnedMeshes.push(voidShadowInner);

    // Expand shadow halo radius for denser void fog (bigger perceived abyss).
    const scale = 0.85 + Math.min(1.6, safeFogDensity * 18);
    voidShadowMesh.scale.setScalar(scale);
    voidShadowInner.scale.setScalar(scale);
  }

  return {
    lens: createLensFeed(weather),
    tick: (renderer, from, camera, dt) => {
      // Every frame: the look is shared, and a studio or another view may have changed it.
      setCelLook(env.look);
      weatherFx?.tick(renderer, from, camera, dt);
    },
    dispose: () => {
      cancelled = true;
      setCelLook();
      if (skyTexture) {
        skyTexture.dispose();
        skyTexture = null;
      }
      for (const mesh of spawnedMeshes) scene.remove(mesh);
      for (const d of disposables) d.dispose();
    },
  };
}

/** Authored map light — point / spot / flashlight / beam. */
export function makeAuthoredLight(ent: EditorEntity): THREE.Group {
  const cfg = ensureLight(ent);
  const group = new THREE.Group();
  group.name = 'map-light';
  const type = cfg.type ?? 'point';
  // Off by default: a light is meant to illuminate, not appear as a visible
  // prop. Only add the fixture mesh when the author explicitly opts in.
  const bulb = cfg.showFixture
    ? new THREE.Mesh(
        type === 'beam'
          ? new THREE.CylinderGeometry(0.07, 0.12, 0.3, 10)
          : new THREE.SphereGeometry(0.16, 14, 10),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(cfg.color),
          emissive: new THREE.Color(cfg.color),
          emissiveIntensity: 1.1,
        })
      )
    : null;
  if (type === 'spot' || type === 'flashlight' || type === 'beam') {
    const angle = THREE.MathUtils.degToRad(cfg.angleDeg ?? (type === 'beam' ? 12 : 40));
    const spot = new THREE.SpotLight(
      new THREE.Color(cfg.color),
      cfg.intensity,
      cfg.beamLength ?? cfg.distance,
      angle,
      cfg.penumbra ?? 0.35,
      1.5
    );
    spot.castShadow = !!cfg.castShadow;
    const target = new THREE.Object3D();
    const pitch = THREE.MathUtils.degToRad(cfg.pitchDeg ?? (type === 'flashlight' ? -8 : -25));
    target.position.set(0, Math.sin(pitch) * 4, Math.cos(pitch) * 4);
    group.add(target);
    spot.target = target;
    if (bulb) group.add(bulb);
    group.add(spot);
  } else {
    const point = new THREE.PointLight(new THREE.Color(cfg.color), cfg.intensity, cfg.distance, 2);
    point.castShadow = !!cfg.castShadow;
    if (bulb) group.add(bulb);
    group.add(point);
  }
  group.position.set(...ent.position);
  group.userData.entityId = ent.id;
  return group;
}

/** Gameplay placeholder when a marker has no GLB (Play Test + live overlay). */
export function makeGameplayFallback(ent: EditorEntity): THREE.Object3D | null {
  if (ent.kind === 'button') {
    // A console you walk up to: a leaning stand with a lit button on top.
    const light = new THREE.Color(ent.color || '#ffd257');
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a4352, roughness: 0.6, metalness: 0.2, flatShading: true });
    const lit = new THREE.MeshStandardMaterial({ color: light, emissive: light, emissiveIntensity: 0.8 });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.14, 6), steel);
    foot.position.y = 0.07;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.8, 6), steel);
    stand.position.y = 0.52;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.16, 6), steel);
    head.position.y = 0.98;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.12, 8), lit);
    cap.position.y = 1.1;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 6), lit);
    ring.position.y = 0.88;
    const console = new THREE.Group();
    console.add(foot, stand, head, cap, ring);
    return console;
  }
  if (ent.kind === 'hazard' || ent.kind === 'trap' || ent.kind === 'red_zone') {
    const hazard = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.12, 1.5),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
        emissive: 0xaa0000,
        emissiveIntensity: 0.35,
      })
    );
    hazard.position.y = 0.06;
    return hazard;
  }
  if (ent.kind === 'finish') {
    const finish = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.12, 1.6),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
      })
    );
    finish.position.y = 0.06;
    return finish;
  }
  if (ent.kind === 'jump_pad' || ent.jumpPad?.enabled) {
    const jump = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.12, 1.4),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.45,
      })
    );
    jump.position.y = 0.06;
    return jump;
  }
  if (ent.kind === 'health_floor') {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.12, 1.6),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.4,
      })
    );
    pad.position.y = 0.06;
    return pad;
  }
  if (ent.kind === 'revive_pad') {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.12, 1.6),
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: 0x2563eb,
        emissiveIntensity: 0.4,
      })
    );
    pad.position.y = 0.06;
    return pad;
  }
  if (ent.kind === 'door') {
    return new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 2.2, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xa78bfa })
    );
  }
  if (ent.kind === 'spinner') {
    const spin = ensureSpinHazard(ent);
    const [w, h, d] = spin.size;
    if (spin.shape === 'disc') return makeSawMesh(spin.axis, spin.size, ent.color);
    if (spin.shape === 'blade' && spin.axis === 'y') return makeSweeperMesh(spin.size, ent.color);
    let geo: THREE.BufferGeometry;
    switch (spin.shape) {
      case 'cross': {
        const g = new THREE.BoxGeometry(w, h, d * 0.35);
        return (() => {
          const group = new THREE.Group();
          const a = new THREE.Mesh(
            g,
            new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.4, roughness: 0.35 })
          );
          const b = new THREE.Mesh(
            new THREE.BoxGeometry(d * 0.35, h, w),
            new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.4, roughness: 0.35 })
          );
          a.position.y = h * 0.5;
          b.position.y = h * 0.5;
          group.add(a, b);
          group.userData.spinHazard = true;
          return group;
        })();
      }
      case 'bar':
        geo = new THREE.BoxGeometry(w, h, d);
        break;
      case 'box':
        geo = new THREE.BoxGeometry(w, h, d);
        break;
      case 'blade':
      default:
        geo = new THREE.BoxGeometry(w, h, d);
        break;
    }
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.45, roughness: 0.3 })
    );
    mesh.position.y = h * 0.5;
    mesh.userData.spinHazard = true;
    return mesh;
  }
  if (ent.kind === 'push_rail') {
    const rail = ensurePushRail(ent);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(rail.width, 0.08, rail.length),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        emissive: 0x0284c7,
        emissiveIntensity: 0.3,
      })
    );
    mesh.position.y = 0.04;
    return mesh;
  }
  if (ent.kind === 'trigger_zone') {
    const z = ensureTriggerZone(ent);
    const color = ZONE_COLORS[z.effect];
    const g = new THREE.Group();
    const box = new THREE.BoxGeometry(z.width, z.height, z.depth);
    const fill = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false }));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color }));
    fill.position.y = z.height / 2;
    edges.position.y = z.height / 2;
    g.add(fill, edges);
    return g;
  }
  if (ent.kind === 'ctf_flag') {
    return makeCtfFlagMesh(ensureCtfFlag(ent).team);
  }
  if (ent.kind === 'control_point') {
    const radius = ensureControlPoint(ent).radius;
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.94, radius, 48),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.94, 48),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.04;
    group.add(ring, disc);
    return group;
  }
  if (ent.kind === 'push_block') {
    return new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.4, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.2, roughness: 0.55 })
    );
  }
  return null;
}

export function shouldUseGameplayFallback(
  ent: EditorEntity,
  reason: 'missing-model' | 'load-failed'
): boolean {
  if (ent.kind === 'button' || ent.kind === 'hazard' || ent.kind === 'finish') return true;
  if (ent.kind === 'jump_pad' || ent.jumpPad?.enabled) return true;
  if (ent.kind === 'red_zone' || ent.kind === 'revive_pad' || ent.kind === 'health_floor') {
    return true;
  }
  if (ent.kind === 'door' || ent.kind === 'spinner' || ent.kind === 'push_rail' || ent.kind === 'push_block' || ent.kind === 'control_point' || ent.kind === 'ctf_flag' || ent.kind === 'trigger_zone') {
    return true;
  }
  // An entity authored as solid collision must NEVER end up invisible,
  // regardless of kind or why its mesh didn't render (missing model field vs.
  // a GLB fetch that 404'd). entityExportsAsPlatform / mapDocToSimPlatforms
  // don't require a model to produce a real collider, so a modelless "solid"
  // prop was previously falling through to `return false` here — invisible
  // AND fully solid, i.e. exactly the "stuck on an invisible block" bug.
  if (ent.collideMaterial === 'solid' || ent.solid === true) return true;
  if (reason === 'load-failed') {
    return ent.kind === 'prop' || ent.kind === 'trap';
  }
  return false;
}

/** Rotate a spinner (or prop with spinHazard) around its authored axis. */
export function tickSpinHazardVisual(root: THREE.Object3D, ent: EditorEntity, dt: number) {
  if (ent.kind !== 'spinner' && !ent.spinHazard?.enabled) return;
  const spin = ensureSpinHazard(ent);
  if (spin.enabled === false || Math.abs(spin.speed) < 1e-6) return;
  let target: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!target && o.userData?.spinHazard) target = o;
  });
  const obj = target ?? root.children[0] ?? root;
  const rad = spin.speed * Math.PI * 2 * dt;
  if (spin.axis === 'x') obj.rotateX(rad);
  else if (spin.axis === 'z') obj.rotateZ(rad);
  else obj.rotateY(rad);
}

/** A toothed saw with a glowing rim. Upright when it turns about x or z; half sunk in the floor it reads as a slot saw. */
function makeSawMesh(axis: 'x' | 'y' | 'z', size: [number, number, number], color?: string): THREE.Group {
  const upright = axis !== 'y';
  const across = axis === 'x' ? Math.max(size[1], size[2]) : axis === 'z' ? Math.max(size[0], size[1]) : Math.max(size[0], size[2]);
  const r = across / 2;
  const thick = Math.max(0.08, Math.min(...size));
  const teeth = Math.max(12, Math.round(r * 14));
  const outline = new THREE.Shape();
  for (let i = 0; i < teeth; i += 1) {
    const a = (i / teeth) * Math.PI * 2;
    const tip = a + (Math.PI * 2 * 0.25) / teeth;
    if (i) outline.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    else outline.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    outline.lineTo(Math.cos(tip) * r, Math.sin(tip) * r);
  }
  outline.closePath();
  const light = new THREE.Color(color ?? '#6fd8ff');
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4352, metalness: 0.5, roughness: 0.4, flatShading: true });
  const edge = new THREE.MeshStandardMaterial({ color: light, emissive: light, emissiveIntensity: 0.9, roughness: 0.5 });
  const disc = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: thick * 0.5, bevelEnabled: false }).translate(0, 0, -thick * 0.25), edge);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, thick * 0.8, 18).rotateX(Math.PI / 2), steel);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.26, thick * 1.8, 6).rotateX(Math.PI / 2), steel);
  const eye = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.09, r * 0.09, thick * 2, 6).rotateX(Math.PI / 2), edge);
  // Slots cut the plain face up, so the turning can be seen.
  for (let i = 0; i < 3; i += 1) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(r * 0.34, r * 0.08, thick * 0.9), edge);
    const a = (i * Math.PI * 2) / 3;
    slot.position.set(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 0);
    slot.rotation.z = a;
    disc.add(slot);
  }
  disc.add(blade, face, hub, eye);
  // The parts are drawn facing z; the turning group must spin about the authored axis.
  const turner = new THREE.Group();
  disc.rotation.set(axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0);
  turner.add(disc);
  turner.position.y = upright ? r : thick;
  turner.userData.spinHazard = true;
  const root = new THREE.Group();
  root.add(turner);
  return root;
}

/** The sweeping arm: a chipped bar on a post, its edges alight. */
function makeSweeperMesh([w, h, d]: [number, number, number], color?: string): THREE.Group {
  const light = new THREE.Color(color ?? '#ff4b3e');
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4352, metalness: 0.4, roughness: 0.5 });
  const edge = new THREE.MeshStandardMaterial({ color: light, emissive: light, emissiveIntensity: 0.9 });
  const arm = new THREE.Group();
  arm.add(new THREE.Mesh(slabGeometry(w, h, d * 0.8), steel));
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.22, 0.06), edge);
    strip.position.z = s * d * 0.41;
    arm.add(strip);
  }
  arm.position.y = h / 2;
  arm.userData.spinHazard = true;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.7, d * 0.95, h * 2.4, 6), steel);
  post.position.y = h * 0.2;
  const root = new THREE.Group();
  root.add(arm, post);
  return root;
}

/** A team-coloured flag on a pole over a ring marking the home base. Shared by the editor and the live game. */
export function makeCtfFlagMesh(team: 'team_a' | 'team_b'): THREE.Group {
  const color = team === 'team_a' ? 0x38bdf8 : 0xfb7185;
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.7, 10), steel);
  pole.position.y = 0.85;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 10), steel);
  tip.position.y = 1.77;
  // A swallow-tailed pennant with a fold in it, about as big as a player's chest.
  const cloth = new THREE.PlaneGeometry(0.62, 0.38, 12, 4);
  const at = cloth.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i += 1) {
    const u = at.getX(i) / 0.62 + 0.5;
    const v = at.getY(i) / 0.19;
    at.setX(i, at.getX(i) - Math.max(0, u - 0.7) * (1 - Math.abs(v)) * 0.55);
    at.setZ(i, Math.sin(u * Math.PI * 2) * 0.05 * u);
  }
  cloth.computeVertexNormals();
  const flag = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.18, roughness: 0.85, side: THREE.DoubleSide }));
  flag.name = 'flag-cloth';
  flag.position.set(0.33, 1.44, 0);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.6 }));
  foot.name = 'flag-base';
  foot.position.y = 0.04;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  ring.name = 'flag-base';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(pole, tip, flag, foot, ring);
  return g;
}

const ZONE_COLORS: Record<string, number> = {
  heal: 0x34d399,
  damage: 0xef4444,
  shield: 0x60a5fa,
  energy: 0xfacc15,
  speed: 0x22d3ee,
  jump: 0xa3e635,
  message: 0xa78bfa,
};
