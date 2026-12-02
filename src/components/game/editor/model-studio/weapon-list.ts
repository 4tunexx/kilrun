/** Weapon models Model Studio can put in the avatar's hand. */
import { CATALOG_WEAPONS } from '@/lib/weapon-catalog';
import {
  isWeaponPackModelUrl,
  packWeaponUrl,
  WEAPON_PACK,
  weaponPackModelUrl,
} from '@shared/weapon-pack';
import type { WeaponStance, WeaponStanceSetting } from '@shared/weapon-stance';
import type { SkinAttachment } from '@/lib/player-skins';
import type { MapDocument } from '../map-document';
import { resolveModelSrc } from '../model-scan';
import { stanceForWeapon, weaponGripKey } from '../../entities/weapon-grip';

export interface StudioWeapon {
  url: string;
  label: string;
  group: string;
  kind: string;
  stance: WeaponStance;
}

export function weaponFor(
  url: string,
  label: string,
  group: string,
  kind = 'hitscan',
  override?: WeaponStanceSetting
): StudioWeapon {
  return { url, label, group, kind, stance: stanceForWeapon({ modelUrl: url, kind, override }) };
}

export function studioWeapons(doc: MapDocument): StudioWeapon[] {
  const own = mapWeaponUrl(doc);
  const list = [
    ...(own
      ? [weaponFor(own, doc.weaponDef?.name || 'Map weapon', 'This map', doc.weaponDef?.kind, doc.weaponDef?.stance)]
      : []),
    ...WEAPON_PACK.map((w) => weaponFor(weaponPackModelUrl(w), w.label, w.category, w.kind)),
    // Admin-created variants of a pack weapon (de-duplicated by model below).
    ...CATALOG_WEAPONS.map((w) => weaponFor(w.modelUrl, w.label, 'Catalog', w.kind)),
  ];
  const seen = new Set<string>();
  return list.filter((w) => {
    const key = weaponGripKey(w.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mapWeaponUrl(doc: MapDocument): string | null {
  const ref = resolveModelSrc(doc.weaponDef?.model, doc.weaponDef?.customModelUrl);
  return ref && packWeaponUrl(ref, doc.weaponDef?.kind);
}

/** The attachment the match builds for this weapon before any Model Studio grip. */
export function weaponAttachment(doc: MapDocument, weapon: StudioWeapon): SkinAttachment {
  const def = doc.weaponDef;
  const own = mapWeaponUrl(doc);
  const mine = own && weaponGripKey(own) === weaponGripKey(weapon.url) ? def : undefined;
  const gunLike = weapon.kind !== 'melee' || isWeaponPackModelUrl(weapon.url);
  return {
    id: `studio-weapon-${weaponGripKey(weapon.url)}`,
    slot: 'weapon',
    customModelUrl: weapon.url,
    attachMode: 'bone',
    bone: 'hand_r',
    gripAtBone: true,
    position: mine?.holdPosition ?? [0, 0, 0],
    rotation: mine?.holdRotation ?? (gunLike ? [0, -90, 0] : [0, 0, 0]),
    scale: mine?.holdScale ?? [1, 1, 1],
    weapon: {
      kind: weapon.kind === 'melee' ? 'melee' : 'hitscan',
      damage: 25,
      range: 14,
      cooldownMs: 350,
      coneRadians: 0.18,
    },
  };
}
