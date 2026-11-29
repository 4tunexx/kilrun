/**
 * Low-poly FBX weapon pack under `/public/game/weapons/Weapons/`.
 *
 * Shared by the web client (catalog + buy menu) and the Colyseus server
 * (authoritative price / combat lookup for `buyWeapon`), so the shop the
 * player sees and the stats the server applies can never drift apart.
 *
 * Models are authored in large FBX units, barrel along +X, up +Y — same
 * orientation as the GLBs. Every tool sizes weapons through
 * `weaponModelUnitScale()` so they match the player in all of them.
 *
 * Attachment-only meshes in the pack (Bipod, Scope, Tripod) are intentionally
 * not listed — they are not holdable weapons.
 */

export type WeaponPackMode = 'horde' | 'competitive' | 'deathrun';
export type WeaponPackCategory = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'melee';

export type WeaponPackDef = {
  id: string;
  label: string;
  description: string;
  category: WeaponPackCategory;
  /** Folder + file under /game/weapons/Weapons (unencoded). */
  file: string;
  kind: 'hitscan' | 'melee';
  shopPrice: number;
  damage: number;
  range: number;
  cooldownMs: number;
  coneRadians: number;
  fireMode: 'auto' | 'semi' | 'bolt';
  pellets: number;
  adsZoomFov: number;
  adsConeScale: number;
  hipfireConeScale: number;
  magSize: number;
  reserveAmmo: number;
  reloadMs: number;
  modes: WeaponPackMode[];
};

/**
 * Pack FBX units → metres, sized against the 1.75m player: assault rifle
 * ≈0.93m, pistol ≈0.31m, sniper ≈1.1–1.25m.
 */
export const WEAPON_PACK_UNIT_SCALE = 0.0017;

/**
 * The original catalog GLBs (/game/weapons/*.glb) were modelled ~2x real size
 * (rifle 1.76m, pistol 0.58m — as long as the player is tall).
 */
export const CATALOG_GLB_WEAPON_SCALE = 0.6;

/**
 * Uniform scale for a weapon model so every tool (live match, Weapon Editor,
 * Skin Maker, Play Test) shows the same real-world size. Custom uploads are
 * left at their authored scale.
 */
export function weaponModelUnitScale(url: string | null | undefined): number {
  if (!url) return 1;
  if (isWeaponPackModelUrl(url)) return WEAPON_PACK_UNIT_SCALE;
  if (/\/game\/weapons\/[^/]+\.glb(\?|$)/i.test(url)) return CATALOG_GLB_WEAPON_SCALE;
  return 1;
}

export const WEAPON_PACK_DIR = '/game/weapons/Weapons/';

const ALL_MODES: WeaponPackMode[] = ['horde', 'competitive', 'deathrun'];

type Stats = Omit<WeaponPackDef, 'id' | 'label' | 'description' | 'category' | 'file' | 'modes'>;

const PISTOL: Stats = {
  kind: 'hitscan', shopPrice: 0, damage: 24, range: 14, cooldownMs: 320, coneRadians: 0.16,
  fireMode: 'semi', pellets: 1, adsZoomFov: 58, adsConeScale: 0.75, hipfireConeScale: 1.15,
  magSize: 12, reserveAmmo: 48, reloadMs: 1400,
};
const REVOLVER: Stats = {
  ...PISTOL, shopPrice: 200, damage: 45, range: 16, cooldownMs: 650, coneRadians: 0.12,
  magSize: 6, reserveAmmo: 30, reloadMs: 2100,
};
const SMG: Stats = {
  kind: 'hitscan', shopPrice: 150, damage: 13, range: 11, cooldownMs: 100, coneRadians: 0.26,
  fireMode: 'auto', pellets: 1, adsZoomFov: 56, adsConeScale: 0.7, hipfireConeScale: 1.3,
  magSize: 30, reserveAmmo: 120, reloadMs: 1700,
};
const RIFLE: Stats = {
  kind: 'hitscan', shopPrice: 300, damage: 18, range: 18, cooldownMs: 120, coneRadians: 0.18,
  fireMode: 'auto', pellets: 1, adsZoomFov: 50, adsConeScale: 0.6, hipfireConeScale: 1.3,
  magSize: 30, reserveAmmo: 90, reloadMs: 2000,
};
const SHOTGUN: Stats = {
  kind: 'hitscan', shopPrice: 250, damage: 12, range: 7, cooldownMs: 900, coneRadians: 0.42,
  fireMode: 'semi', pellets: 8, adsZoomFov: 62, adsConeScale: 0.9, hipfireConeScale: 1.1,
  magSize: 6, reserveAmmo: 24, reloadMs: 2300,
};
const SNIPER: Stats = {
  kind: 'hitscan', shopPrice: 450, damage: 85, range: 26, cooldownMs: 1300, coneRadians: 0.05,
  fireMode: 'bolt', pellets: 1, adsZoomFov: 26, adsConeScale: 0.3, hipfireConeScale: 3.5,
  magSize: 5, reserveAmmo: 20, reloadMs: 2500,
};
const MELEE: Stats = {
  kind: 'melee', shopPrice: 0, damage: 32, range: 2, cooldownMs: 300, coneRadians: 0.6,
  fireMode: 'semi', pellets: 1, adsZoomFov: 0, adsConeScale: 1, hipfireConeScale: 1,
  magSize: 0, reserveAmmo: 0, reloadMs: 0,
};

function def(
  id: string,
  label: string,
  description: string,
  category: WeaponPackCategory,
  file: string,
  base: Stats,
  overrides: Partial<Stats> = {}
): WeaponPackDef {
  return { id, label, description, category, file, ...base, ...overrides, modes: [...ALL_MODES] };
}

export const WEAPON_PACK: WeaponPackDef[] = [
  // Pistols
  def('pack_pistol_1', 'Service Pistol', 'Reliable semi-auto sidearm', 'pistol', 'Pistol/Pistol_1.fbx', PISTOL),
  def('pack_pistol_3', 'Classic Pistol', 'Wood grip, steady aim', 'pistol', 'Pistol/Pistol_3.fbx', PISTOL, {
    shopPrice: 50, damage: 26, coneRadians: 0.14,
  }),
  def('pack_pistol_5', 'Compact Pistol', 'Light and fast', 'pistol', 'Pistol/Pistol_5.fbx', PISTOL, {
    shopPrice: 75, damage: 20, cooldownMs: 240, magSize: 15, reserveAmmo: 60,
  }),
  def('pack_pistol_6', 'Long Slide', 'Extended barrel, more range', 'pistol', 'Pistol/Pistol_6.fbx', PISTOL, {
    shopPrice: 100, damage: 28, range: 17, coneRadians: 0.12,
  }),
  def('pack_revolver_1', 'Revolver', 'Six heavy rounds', 'pistol', 'Revolver/Revolver_1.fbx', REVOLVER),
  def('pack_revolver_3', 'Ranger Revolver', 'Dark wood, harder hit', 'pistol', 'Revolver/Revolver_3.fbx', REVOLVER, {
    shopPrice: 250, damage: 50,
  }),
  def('pack_revolver_5', 'Snub Revolver', 'Short barrel, quick draw', 'pistol', 'Revolver/Revolver_5.fbx', REVOLVER, {
    shopPrice: 175, damage: 40, cooldownMs: 520, range: 13,
  }),
  // SMGs
  def('pack_smg_2', 'SMG', 'Full-auto spray', 'smg', 'Submachine Gun/SubmachineGun_2.fbx', SMG),
  def('pack_smg_3', 'Tactical SMG', 'Tighter spread', 'smg', 'Submachine Gun/SubmachineGun_3.fbx', SMG, {
    shopPrice: 200, coneRadians: 0.22, damage: 14,
  }),
  // Rifles
  def('pack_ar_4', 'Assault Rifle', 'Full-auto all-rounder', 'rifle', 'Assault Rifle/AssaultRifle_4.fbx', RIFLE),
  def('pack_ar_2', 'Wood Rifle', 'Classic full-auto rifle', 'rifle', 'Assault Rifle-K2lXTYFSLC/AssaultRifle_2.fbx', RIFLE, {
    shopPrice: 275, damage: 19, cooldownMs: 130,
  }),
  def('pack_ar2_1', 'Carbine', 'Modern tactical rifle', 'rifle', 'Assault Rifle-Bgvuu4CUMV/AssaultRifle2_1.fbx', RIFLE, {
    shopPrice: 325, coneRadians: 0.15,
  }),
  def('pack_bullpup_1', 'Bullpup', 'Compact, accurate burst-fire feel', 'rifle', 'Bullpup/Bullpup_1.fbx', RIFLE, {
    shopPrice: 350, damage: 20, cooldownMs: 140, coneRadians: 0.14, range: 20,
  }),
  // Shotguns
  def('pack_shotgun_2', 'Pump Shotgun', '8 pellets, close range', 'shotgun', 'Shotgun/Shotgun_2.fbx', SHOTGUN),
  def('pack_shotgun_3', 'Hunter Shotgun', 'Wood stock, longer reach', 'shotgun', 'Shotgun/Shotgun_3.fbx', SHOTGUN, {
    shopPrice: 275, range: 8, coneRadians: 0.38,
  }),
  def('pack_shotgun_sawed', 'Sawed-Off', 'Huge spread, brutal up close', 'shotgun', 'Shotgun Sawed Off/Shotgun_SawedOff.fbx', SHOTGUN, {
    shopPrice: 200, range: 5, coneRadians: 0.55, pellets: 10, magSize: 2, reserveAmmo: 20, cooldownMs: 650, reloadMs: 1800,
  }),
  def('pack_shotgun_short', 'Short Stock', 'Handy pump shotgun', 'shotgun', 'Shotgun Short Stock/Shotgun_ShortStock.fbx', SHOTGUN, {
    shopPrice: 225, cooldownMs: 800,
  }),
  // Snipers
  def('pack_sniper_1', 'Sniper Rifle', 'Bolt-action · ADS zoom', 'sniper', 'Sniper Rifle/SniperRifle_1.fbx', SNIPER),
  def('pack_sniper_3', 'Marksman', 'Faster bolt, less damage', 'sniper', 'Sniper Rifle/SniperRifle_3.fbx', SNIPER, {
    shopPrice: 400, damage: 70, cooldownMs: 1000,
  }),
  def('pack_sniper_4', 'Scout', 'Light sniper, quick handling', 'sniper', 'Sniper Rifle/SniperRifle_4.fbx', SNIPER, {
    shopPrice: 350, damage: 65, cooldownMs: 900, adsZoomFov: 32,
  }),
  def('pack_sniper_5', 'Heavy Sniper', 'Bipod-mounted, max damage', 'sniper', 'Sniper Rifle/SniperRifle_5.fbx', SNIPER, {
    shopPrice: 550, damage: 100, cooldownMs: 1600, reloadMs: 2900,
  }),
  // Melee
  def('pack_bayonet', 'Bayonet', 'Fast melee stab', 'melee', 'Bayonet/Bayonet.fbx', MELEE),
];

/** Public, URL-encoded model path for a pack weapon. */
export function weaponPackModelUrl(defOrFile: WeaponPackDef | string): string {
  const file = typeof defOrFile === 'string' ? defOrFile : defOrFile.file;
  return WEAPON_PACK_DIR + file.split('/').map(encodeURIComponent).join('/');
}

export function findWeaponPackDef(id: string): WeaponPackDef | undefined {
  return WEAPON_PACK.find((w) => w.id === id);
}

/** True when a model URL points into the FBX pack (needs unit scaling). */
export function isWeaponPackModelUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const path = url.split('?')[0]!;
  return path.includes(WEAPON_PACK_DIR) && /\.fbx$/i.test(path);
}
