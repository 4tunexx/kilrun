/**
 * Low-poly FBX weapon pack under `/public/game/weapons/Weapons/` — the only
 * weapons in the game. Anything that still names an older weapon (saved maps,
 * owned skins, old database rows, plugins) resolves to a pack weapon through
 * `packWeaponFor`.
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
  /** Carry weight when it differs from the category: speed / jump multipliers,
   * and `aim` = how much of your speed is left while aiming or scoped. */
  weight?: { speed?: number; jump?: number; aim?: number };
  modes: WeaponPackMode[];
};

/**
 * Pack FBX units → metres, sized against the 1.75m player: assault rifle
 * ≈0.93m, pistol ≈0.31m, sniper ≈1.1–1.25m.
 */
export const WEAPON_PACK_UNIT_SCALE = 0.0017;

/**
 * Uniform scale for a weapon model so every tool (live match, Weapon Editor,
 * Skin Maker, Play Test) shows the same real-world size.
 */
export function weaponModelUnitScale(url: string | null | undefined): number {
  if (!isWeaponPackModelUrl(url)) return 1;
  // The knife is modelled 20 cm long, which all but vanishes inside the fist.
  return WEAPON_PACK_UNIT_SCALE * (/Bayonet/i.test(url ?? '') ? 2.2 : 1);
}

export const WEAPON_PACK_DIR = '/game/weapons/Weapons/';

const ALL_MODES: WeaponPackMode[] = ['horde', 'competitive', 'deathrun'];

type Stats = Omit<WeaponPackDef, 'id' | 'label' | 'description' | 'category' | 'file' | 'modes'>;

const PISTOL: Stats = {
  kind: 'hitscan', shopPrice: 0, damage: 24, range: 14, cooldownMs: 320, coneRadians: 0.16,
  fireMode: 'semi', pellets: 1, adsZoomFov: 66, adsConeScale: 0.75, hipfireConeScale: 1.15,
  magSize: 12, reserveAmmo: 48, reloadMs: 1400,
};
const REVOLVER: Stats = {
  ...PISTOL, shopPrice: 200, damage: 45, range: 16, cooldownMs: 650, coneRadians: 0.12,
  magSize: 6, reserveAmmo: 30, reloadMs: 2100,
};
const SMG: Stats = {
  kind: 'hitscan', shopPrice: 150, damage: 13, range: 11, cooldownMs: 100, coneRadians: 0.26,
  fireMode: 'auto', pellets: 1, adsZoomFov: 64, adsConeScale: 0.8, hipfireConeScale: 1.05,
  magSize: 30, reserveAmmo: 120, reloadMs: 1700,
};
const RIFLE: Stats = {
  kind: 'hitscan', shopPrice: 300, damage: 18, range: 18, cooldownMs: 120, coneRadians: 0.18,
  fireMode: 'auto', pellets: 1, adsZoomFov: 64, adsConeScale: 0.55, hipfireConeScale: 1.45,
  magSize: 30, reserveAmmo: 90, reloadMs: 2000,
};
const SHOTGUN: Stats = {
  kind: 'hitscan', shopPrice: 250, damage: 12, range: 7, cooldownMs: 900, coneRadians: 0.42,
  fireMode: 'semi', pellets: 8, adsZoomFov: 68, adsConeScale: 0.9, hipfireConeScale: 1.1,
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
  def('pack_sniper_1', 'Sniper Rifle', 'Bolt-action all-rounder, two zoom levels', 'sniper', 'Sniper Rifle/SniperRifle_1.fbx', SNIPER, {
    weight: { aim: 0.5 },
  }),
  def('pack_sniper_3', 'Marksman', 'Fast follow-up shots, two to kill, one zoom', 'sniper', 'Sniper Rifle/SniperRifle_3.fbx', SNIPER, {
    shopPrice: 400, damage: 60, cooldownMs: 650, adsZoomFov: 38, magSize: 10, reserveAmmo: 30, reloadMs: 2300,
    hipfireConeScale: 2.5, weight: { speed: 0.88, jump: 0.92, aim: 0.6 },
  }),
  def('pack_sniper_4', 'Scout', 'Quick-scope: light, moves and hip-fires well, two to kill', 'sniper', 'Sniper Rifle/SniperRifle_4.fbx', SNIPER, {
    shopPrice: 350, damage: 55, cooldownMs: 850, adsZoomFov: 42, adsConeScale: 0.45, hipfireConeScale: 1.5,
    magSize: 6, reserveAmmo: 24, reloadMs: 2000, weight: { speed: 0.95, jump: 0.97, aim: 0.85 },
  }),
  def('pack_sniper_5', 'Heavy Sniper', 'One shot kills at any range, but slow and nearly rooted while scoped', 'sniper', 'Sniper Rifle/SniperRifle_5.fbx', SNIPER, {
    shopPrice: 550, damage: 100, cooldownMs: 1700, adsZoomFov: 22, adsConeScale: 0.15, hipfireConeScale: 6,
    magSize: 3, reserveAmmo: 12, reloadMs: 3300, range: 30, weight: { speed: 0.72, jump: 0.8, aim: 0.3 },
  }),
  // Melee
  def('pack_bayonet', 'Bayonet', 'Fast melee stab', 'melee', 'Bayonet/Bayonet.fbx', MELEE),
  // Built by scripts/make-melee-weapons.mjs
  def('pack_axe', 'Fire Axe', 'Slow, heavy chop', 'melee', 'Melee/Axe.glb', MELEE, {
    shopPrice: 150, damage: 55, cooldownMs: 700, range: 2.2,
  }),
  def('pack_katana', 'Katana', 'Long reach, quick cuts', 'melee', 'Melee/Katana.glb', MELEE, {
    shopPrice: 250, damage: 42, cooldownMs: 420, range: 2.5,
  }),
  def('pack_bat', 'Baseball Bat', 'Wide swing', 'melee', 'Melee/Bat.glb', MELEE, {
    shopPrice: 50, damage: 36, cooldownMs: 450, range: 2.3, coneRadians: 0.8,
  }),
  def('pack_crowbar', 'Crowbar', 'Solid and dependable', 'melee', 'Melee/Crowbar.glb', MELEE, {
    shopPrice: 75, damage: 38, cooldownMs: 420,
  }),
];

/** Public, URL-encoded model path for a pack weapon. */
export function weaponPackModelUrl(defOrFile: WeaponPackDef | string): string {
  const file = typeof defOrFile === 'string' ? defOrFile : defOrFile.file;
  return WEAPON_PACK_DIR + file.split('/').map(encodeURIComponent).join('/');
}

export function findWeaponPackDef(id: string): WeaponPackDef | undefined {
  return WEAPON_PACK.find((w) => w.id === id);
}

/** True when a model URL points into the weapon pack (needs unit scaling). */
export function isWeaponPackModelUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const path = url.split('?')[0]!;
  return path.includes(WEAPON_PACK_DIR) && /\.(fbx|glb)$/i.test(path);
}

/** Retired weapon ids / model names → the pack weapon that replaced them. */
export const RETIRED_WEAPON_ALIASES: Record<string, string> = {
  pistol_001: 'pack_pistol_1',
  rifle_001: 'pack_ar_4',
  shotgun_001: 'pack_shotgun_2',
  sniper_rifle_001: 'pack_sniper_1',
  knife_001: 'pack_bayonet',
  axe_001: 'pack_bayonet',
  baseball_bat_001: 'pack_bayonet',
  hockey_stick_001: 'pack_bayonet',
  'weapon-sword': 'pack_bayonet',
  'weapon-shield': 'pack_bayonet',
};

/** A weapon id with retired ids swapped for their replacement. */
export function packWeaponId(id: string): string {
  return RETIRED_WEAPON_ALIASES[id] ?? id;
}

const NAME_GUESSES: Array<[RegExp, string]> = [
  [/sniper/, 'pack_sniper_1'],
  [/shotgun/, 'pack_shotgun_2'],
  [/revolver/, 'pack_revolver_1'],
  [/smg|submachine/, 'pack_smg_2'],
  [/pistol|handgun|blaster/, 'pack_pistol_1'],
  [/rifle|bullpup|carbine|musket/, 'pack_ar_4'],
  [/knife|bayonet|dagger|sword|axe|baseball|hockey|hammer|club|blade|melee/, 'pack_bayonet'],
];

/**
 * The pack weapon a model reference stands for: a pack id or URL, a retired id
 * or file, or (for anything else) the closest weapon by file name, then kind.
 */
export function packWeaponFor(ref: string, kind?: string | null): WeaponPackDef {
  const inline = /^(data|blob):/i.test(ref);
  const path = inline ? '' : ref.split('?')[0]!;
  const exact =
    findWeaponPackDef(packWeaponId(ref)) ??
    WEAPON_PACK.find((w) => path.endsWith(weaponPackModelUrl(w)) || path.endsWith(`/Weapons/${w.file}`));
  if (exact) return exact;
  const stem = path.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
  const id =
    RETIRED_WEAPON_ALIASES[stem] ??
    NAME_GUESSES.find(([pattern]) => pattern.test(stem))?.[1] ??
    (kind === 'melee' ? 'pack_bayonet' : 'pack_ar_4');
  return findWeaponPackDef(id)!;
}

/** Model URL to actually load for a weapon reference (keeps a site origin). */
export function packWeaponUrl(ref: string, kind?: string | null): string {
  if (isWeaponPackModelUrl(ref)) return ref;
  const origin = /^(https?:\/\/[^/]+)\/game\//i.exec(ref)?.[1] ?? '';
  return origin + weaponPackModelUrl(packWeaponFor(ref, kind));
}

/** A pack weapon as a buy-menu item. */
export function packShopItem(p: WeaponPackDef) {
  const { id, kind, shopPrice, damage, range, cooldownMs, coneRadians, fireMode, pellets } = p;
  return {
    id,
    kind,
    shopPrice,
    modelUrl: weaponPackModelUrl(p),
    damage,
    range,
    cooldownMs,
    coneRadians,
    fireMode,
    pellets,
    adsZoomFov: p.adsZoomFov,
    adsConeScale: p.adsConeScale,
    hipfireConeScale: p.hipfireConeScale,
    magSize: p.magSize,
    reserveAmmo: p.reserveAmmo,
    reloadMs: p.reloadMs,
  };
}

/** Bare hands: nothing held, attacks are punches. */
export const HANDS_ID = 'hands';
/** Holding aim this long (ms) before letting go makes the punch a heavy one. */
export const HANDS_CHARGE_MS = 250;
export const HANDS_HEAVY_MULT = 2.5;
export const BARE_HANDS_ITEM = {
  id: HANDS_ID,
  kind: 'melee' as const,
  shopPrice: 0,
  modelUrl: '',
  damage: 10,
  range: 1.8,
  cooldownMs: 450,
  coneRadians: 0.6,
  fireMode: 'semi' as const,
  pellets: 1,
  adsZoomFov: 0,
  adsConeScale: 1,
  hipfireConeScale: 1,
  magSize: 0,
  reserveAmmo: 0,
  reloadMs: 0,
};

/**
 * Everything that can be tried in a test play: the whole pack, with the map's
 * own entries (tuned stats, extra weapons) taking its place by id.
 */
export function testShopPool<T extends { id: string }>(mapItems: readonly T[]) {
  const pool = new Map<string, T | ReturnType<typeof packShopItem> | typeof BARE_HANDS_ITEM>(
    WEAPON_PACK.map((p) => [p.id, packShopItem(p)])
  );
  pool.set(HANDS_ID, BARE_HANDS_ITEM);
  for (const item of mapItems) pool.set(item.id, item);
  return [...pool.values()];
}
