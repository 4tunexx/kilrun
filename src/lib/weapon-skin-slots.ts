/**
 * Owned weapon skins are equipped per weapon type (pistol, SMG, rifle,
 * shotgun, sniper, knife & melee). A "finish" is a Skin Maker paint job: it is
 * applied to whatever weapon of that type the player holds, and never gives a
 * weapon or changes its stats. Shop, inventory, equip and the match all
 * classify items here, including ones published before the per-type slots.
 */
import type { SkinAttachment } from '@/lib/player-skins';
import { WEAPON_PACK, weaponPackModelUrl } from '@shared/weapon-pack';

export type WeaponSkinClass = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'melee';

export const WEAPON_SKIN_CLASSES: { id: WeaponSkinClass; label: string }[] = [
  { id: 'pistol', label: 'Pistol' },
  { id: 'smg', label: 'SMG' },
  { id: 'rifle', label: 'Rifle' },
  { id: 'shotgun', label: 'Shotgun' },
  { id: 'sniper', label: 'Sniper' },
  { id: 'melee', label: 'Knife & Melee' },
];

const SLOT_PREFIX = 'skin_weapon_';

export function weaponSkinSlot(weaponClass: WeaponSkinClass): string {
  return `${SLOT_PREFIX}${weaponClass}`;
}

export function weaponClassFromSlot(slot: string | null | undefined): WeaponSkinClass | null {
  if (!slot?.startsWith(SLOT_PREFIX)) return null;
  const id = slot.slice(SLOT_PREFIX.length);
  return WEAPON_SKIN_CLASSES.find((c) => c.id === id)?.id ?? null;
}

export function weaponSkinClassLabel(weaponClass: WeaponSkinClass): string {
  return WEAPON_SKIN_CLASSES.find((c) => c.id === weaponClass)!.label;
}

/** Weapon type of a model URL or catalog id; null when it can't be told. */
export function weaponClassForUrl(url: string | null | undefined): WeaponSkinClass | null {
  const path = (url ?? '').split('?')[0]!;
  if (!path) return null;
  const pack = WEAPON_PACK.find((w) => path.endsWith(weaponPackModelUrl(w)));
  if (pack) return pack.category;
  const file = path.split('/').pop()!.toLowerCase();
  if (/smg|submachine/.test(file)) return 'smg';
  if (/pistol|revolver|handgun/.test(file)) return 'pistol';
  if (/shotgun/.test(file)) return 'shotgun';
  if (/sniper/.test(file)) return 'sniper';
  if (/rifle|bullpup|carbine|musket/.test(file)) return 'rifle';
  if (/knife|bayonet|dagger|sword|axe|bat[_.-]|baseball|hockey|stick|hammer|club|blade/.test(file)) {
    return 'melee';
  }
  return null;
}

/** Weapon type a finish attachment paints; null for anything else. */
export function finishClassOfAttachment(
  att: Partial<SkinAttachment> | null | undefined
): WeaponSkinClass | null {
  if (!att) return null;
  if (att.finishFor) return att.finishFor;
  if (att.slot !== 'weapon' || !att.weaponSkinDesign) return null;
  return weaponClassForUrl(att.customModelUrl ?? att.model) ?? 'rifle';
}

export interface WeaponItemRef {
  cosmeticSlot?: string | null;
  cosmeticConfig?: unknown;
}

function weaponAttachmentOf(config: unknown): Partial<SkinAttachment> | null {
  if (!config || typeof config !== 'object') return null;
  const list = (config as { attachments?: unknown }).attachments;
  if (!Array.isArray(list)) return null;
  return (list as Partial<SkinAttachment>[]).find((a) => a?.slot === 'weapon') ?? null;
}

export function isWeaponItem(item: WeaponItemRef): boolean {
  if (item.cosmeticSlot?.startsWith('skin_weapon')) return true;
  const primary = (item.cosmeticConfig as { primarySlot?: unknown } | null | undefined)
    ?.primarySlot;
  return primary === 'weapon';
}

/** Set when the item is a finish, i.e. equips into a per-type slot. */
export function finishClassOfItem(item: WeaponItemRef): WeaponSkinClass | null {
  if (!isWeaponItem(item)) return null;
  const att = weaponAttachmentOf(item.cosmeticConfig);
  return finishClassOfAttachment(att) ?? weaponClassFromSlot(item.cosmeticSlot);
}

/** Weapon type for browsing: finishes and custom held weapons alike. */
export function weaponClassOfItem(item: WeaponItemRef): WeaponSkinClass | null {
  if (!isWeaponItem(item)) return null;
  const finish = finishClassOfItem(item);
  if (finish) return finish;
  const att = weaponAttachmentOf(item.cosmeticConfig);
  return weaponClassForUrl(att?.customModelUrl ?? att?.model);
}

/**
 * A weapon skin is a whole gun: paint and add-ons on the model it was made on.
 * With it equipped, every weapon of that type looks like that gun. Looks only:
 * damage and the rest stay those of the weapon actually held.
 */
export function heldWeaponLook(
  finish: Partial<SkinAttachment> | null | undefined,
  weaponUrl: string
): string {
  const skinned = finish?.customModelUrl;
  if (!skinned || !WEAPON_PACK.some((w) => skinned.endsWith(weaponPackModelUrl(w)))) return weaponUrl;
  return weaponClassForUrl(skinned) === weaponClassForUrl(weaponUrl) ? skinned : weaponUrl;
}

/** Name of the gun a skin was made on, for the shop and inventory. */
export function skinnedWeaponLabel(item: WeaponItemRef): string | null {
  const url = weaponAttachmentOf(item.cosmeticConfig)?.customModelUrl;
  if (!url) return null;
  return WEAPON_PACK.find((w) => url.endsWith(weaponPackModelUrl(w)))?.label ?? null;
}

/** The player's equipped finish for the weapon they are holding. */
export function findWeaponFinish(
  attachments: SkinAttachment[] | null | undefined,
  weaponUrl: string | null | undefined
): SkinAttachment | undefined {
  const weaponClass = weaponClassForUrl(weaponUrl);
  if (!weaponClass) return undefined;
  return attachments?.find((a) => a.finishFor === weaponClass);
}
