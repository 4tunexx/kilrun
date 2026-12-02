/**
 * Global weapon catalog: the FBX pack in shared/weapon-pack.ts, plus any
 * admin-created variants that reuse a pack model. Feeds the Weapon Editor,
 * Weapon Skin Maker and the in-match shops.
 */

import type { WeaponCombatConfig, WeaponCombatKind } from '@/lib/weapons';
import { defaultCombatForKind } from '@/lib/weapons';
import { absolutizeSiteAssetUrl, publicSiteUrl } from '@/lib/engine/runtime';
import {
  isWeaponPackModelUrl,
  packWeaponId,
  packWeaponUrl,
  RETIRED_WEAPON_ALIASES,
  WEAPON_PACK,
  weaponPackModelUrl,
} from '@shared/weapon-pack';

export type CatalogWeaponDef = {
  /** Stable slug: a pack id, or any alphanumeric/underscore key for
   * admin-created variants. */
  id: string;
  /** Shop / editor label */
  label: string;
  /** Public URL of a pack model */
  modelUrl: string;
  kind: WeaponCombatKind;
  /** Defaults merged into WeaponCombatConfig */
  combat: Partial<WeaponCombatConfig>;
  /** Modes that show this weapon in the buy shop */
  modes: Array<'horde' | 'competitive' | 'deathrun'>;
  /** Hint for grip attach in Weapon Editor */
  gripHint: string;
  /**
   * Optional platform requirement (metric from requirement-types).
   * Player must have metricCount >= unlockAmount to buy in-match.
   */
  unlockMetric?: string;
  unlockAmount?: number;
  /** True for pack weapons — not deletable, only tunable, in the admin API/editor. */
  isCore?: boolean;
  sortOrder?: number;
};

/**
 * The FBX weapon pack: the static fallback used whenever nothing dynamic has
 * loaded yet (SSR without DB access, DB unreachable, pre-migration state).
 * See `applyDynamicWeaponDefinitions` below — mirrors the Powers/skill-tree
 * pattern in shared/power-definitions.ts.
 */
export const STATIC_FALLBACK_WEAPONS: CatalogWeaponDef[] = WEAPON_PACK.map((p, i) => ({
  id: p.id,
  label: p.label,
  modelUrl: weaponPackModelUrl(p),
  kind: p.kind,
  combat: {
    damage: p.damage,
    range: p.range,
    cooldownMs: p.cooldownMs,
    coneRadians: p.coneRadians,
    fireMode: p.fireMode,
    pellets: p.pellets,
    adsZoomFov: p.adsZoomFov,
    adsConeScale: p.adsConeScale,
    hipfireConeScale: p.hipfireConeScale,
    magSize: p.magSize,
    reserveAmmo: p.reserveAmmo,
    reloadMs: p.reloadMs,
    ...(p.kind === 'melee' ? { attackStyle: 'punch' as const } : {}),
  },
  modes: [...p.modes],
  gripHint: p.kind === 'melee' ? 'Right hand — blade forward' : 'Right hand — barrel along +X',
  isCore: true,
  sortOrder: i,
}));

// ---------------------------------------------------------------------------
// Live "active" list — mutated IN PLACE (same array object/reference) by
// `applyDynamicWeaponDefinitions()`, so every existing module that already
// does `import { CATALOG_WEAPONS } from '@/lib/weapon-catalog'` and reads it
// at call time (resolveCatalogCombat, defaultShopItems, the Weapon Editor's
// model picker, etc.) automatically picks up admin-tuned stats the moment
// they're loaded — no call-site changes needed anywhere else in the codebase.
// Starts as a fresh copy of the static fallback so mutating it never
// corrupts STATIC_FALLBACK_WEAPONS itself.
// ---------------------------------------------------------------------------

export const CATALOG_WEAPONS: CatalogWeaponDef[] = STATIC_FALLBACK_WEAPONS.map((w) => ({
  ...w,
  combat: { ...w.combat },
  modes: [...w.modes],
}));

/** Only pack weapons (or variants on a pack model) may enter the catalog. */
export function isAllowedCatalogWeapon(def: Pick<CatalogWeaponDef, 'id' | 'modelUrl'>): boolean {
  return !RETIRED_WEAPON_ALIASES[def.id] && isWeaponPackModelUrl(def.modelUrl);
}

/** Replace the active weapon list (called after loading from Prisma / HTTP).
 * Rows for retired weapons are ignored, and every pack weapon stays present
 * so a bad or partial payload can never brick combat / the in-match shop. */
export function applyDynamicWeaponDefinitions(records: CatalogWeaponDef[]): void {
  if (!Array.isArray(records) || records.length === 0) return;
  const byId = new Map(records.filter(isAllowedCatalogWeapon).map((r) => [r.id, r]));
  for (const fallback of STATIC_FALLBACK_WEAPONS) {
    if (!byId.has(fallback.id)) byId.set(fallback.id, fallback);
  }
  const merged = Array.from(byId.values()).sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
  );
  CATALOG_WEAPONS.length = 0;
  CATALOG_WEAPONS.push(...merged);
}

export function registerCatalogWeapon(def: CatalogWeaponDef): void {
  const next = {
    ...def,
    modelUrl: packWeaponUrl(def.modelUrl, def.kind),
    combat: { ...def.combat },
    modes: [...def.modes],
  };
  const index = CATALOG_WEAPONS.findIndex((row) => row.id === next.id);
  if (index >= 0) CATALOG_WEAPONS[index] = next;
  else CATALOG_WEAPONS.push(next);
}

export function resetToStaticWeaponDefinitions(): void {
  CATALOG_WEAPONS.length = 0;
  CATALOG_WEAPONS.push(
    ...STATIC_FALLBACK_WEAPONS.map((w) => ({ ...w, combat: { ...w.combat }, modes: [...w.modes] }))
  );
}

let weaponCatalogHydrated = false;

/**
 * Client-side bridge: fetch the persisted `WeaponDefinition` rows (public GET,
 * no auth) and hot-swap the active `CATALOG_WEAPONS` singleton. Safe to call
 * from any client component (game boot, map editor) — silently keeps the
 * hardcoded static catalog on any network/DB failure. Idempotent per page
 * load (only hydrates once) so it's cheap to call from multiple mount points.
 */
export async function hydrateWeaponCatalogFromApi(): Promise<void> {
  if (weaponCatalogHydrated) return;
  try {
    const res = await fetch(publicSiteUrl('/api/game/weapon-definitions'), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data?.weapons) && data.weapons.length > 0) {
      applyDynamicWeaponDefinitions(
        (data.weapons as CatalogWeaponDef[]).map((weapon) => ({
          ...weapon,
          modelUrl: absolutizeSiteAssetUrl(weapon.modelUrl) ?? weapon.modelUrl,
        }))
      );
      weaponCatalogHydrated = true;
    }
  } catch {
    // Keep the hardcoded static catalog — never let this break gameplay.
  }
}

export function catalogWeaponUrl(id: string): string | null {
  const wanted = packWeaponId(id);
  return CATALOG_WEAPONS.find((w) => w.id === wanted)?.modelUrl ?? null;
}

export function resolveCatalogCombat(id: string): WeaponCombatConfig {
  const wanted = packWeaponId(id);
  const hit = CATALOG_WEAPONS.find((w) => w.id === wanted);
  if (!hit) return defaultCombatForKind('hitscan');
  return { ...defaultCombatForKind(hit.kind), ...hit.combat, kind: hit.kind };
}

/** Shop preset id → catalog weapon (Horde / Competitive buy phase). */
export const SHOP_PRESET_TO_CATALOG: Record<string, string> = {
  pistol: 'pack_pistol_1',
  smg: 'pack_smg_2',
  shotgun: 'pack_shotgun_2',
  sniper: 'pack_sniper_1',
  sword: 'pack_bayonet',
  fists: 'pack_bayonet',
};

/** Shop / HUD label for an equipped weapon id (catalog slug or shop preset). */
export function catalogWeaponLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  const wanted = packWeaponId(SHOP_PRESET_TO_CATALOG[id] ?? id);
  return CATALOG_WEAPONS.find((w) => w.id === wanted)?.label ?? null;
}
