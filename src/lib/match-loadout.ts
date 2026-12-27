/**
 * Client-side helpers to pack equipped skins + weapon for match join.
 */
import type { SkinAttachment } from '@/lib/player-skins';
import {
  findWeaponAttachment,
  resolveWeaponCombat,
  type WeaponCombatConfig,
} from '@/lib/weapons';
import { stickerRef } from '@/lib/weapon-stickers';

/** Join-options budget for equipped skins. Must stay well under the
 * Colyseus WebSocket `maxPayload` (8 MiB on the game server) — this is
 * the per-player cosmetics cap, not the map-push cap. */
const MAX_SKIN_JSON_CHARS = 48_000;

/** Strip huge data URLs before sending skins over the wire.
 * NOTE: Full-body costumes layer OVER the default pack body — keep their
 * customModelUrl so they render as overlays. Only demote if a data URL would
 * blow the join payload budget.
 */
export function compactSkinsForMatch(attachments: SkinAttachment[]): SkinAttachment[] {
  return attachments.slice(0, 16).map((att) => {
    const next: SkinAttachment = { ...att };
    const isFullbody = next.slot === 'fullbody';

    // Preserve model URLs for fullbody overlays so live matches still show them.
    if (!isFullbody && next.customModelUrl?.startsWith('data:')) {
      delete next.customModelUrl;
    } else if (
      isFullbody &&
      next.customModelUrl?.startsWith('data:') &&
      next.customModelUrl.length > 32_000
    ) {
      // Data FBX too large for network — drop overlay rather than break join.
      delete next.customModelUrl;
    }

    if (next.textureUrl?.startsWith('data:')) {
      // Data URLs can't be sent over the network; fall back to shared pack atlas
      // so live matches render textured skins instead of black.
      next.textureUrl = '/game/skins/Textures.png';
    }
    if (next.weaponSkinDesign?.decals?.some((d) => d.imageUrl?.startsWith('data:'))) {
      // Inline sticker images would blow the join budget and empty every skin.
      next.weaponSkinDesign = {
        ...next.weaponSkinDesign,
        decals: next.weaponSkinDesign.decals.map((d) =>
          d.imageUrl?.startsWith('data:')
            ? { ...d, imageUrl: stickerRef(d.imageUrl) ?? undefined }
            : d
        ),
      };
    }
    if (next.sculpt && next.sculpt.positions.length > 24_000) delete next.sculpt;
    if (next.bonded?.length) {
      next.bonded = next.bonded.slice(0, 12).map((b) => {
        const part = { ...b };
        if (part.sculpt && part.sculpt.positions.length > 24_000) delete part.sculpt;
        return part;
      });
    }
    return next;
  });
}

export function packMatchLoadout(attachments: SkinAttachment[]): {
  equippedSkinsJson: string;
  weaponCombat: WeaponCombatConfig;
} {
  const compact = compactSkinsForMatch(attachments);
  let equippedSkinsJson = JSON.stringify(compact);
  if (equippedSkinsJson.length > MAX_SKIN_JSON_CHARS) {
    equippedSkinsJson = JSON.stringify(
      compact.map((a) => {
        const { sculpt: _s, bonded, ...rest } = a;
        return {
          ...rest,
          bonded: bonded?.map(({ sculpt: _bs, ...b }) => b),
        };
      })
    );
  }
  if (equippedSkinsJson.length > MAX_SKIN_JSON_CHARS) {
    equippedSkinsJson = '[]';
  }
  const weaponCombat = resolveWeaponCombat(findWeaponAttachment(attachments));
  return { equippedSkinsJson, weaponCombat };
}

export function parseEquippedSkinsJson(raw: string | undefined | null): SkinAttachment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SkinAttachment[]) : [];
  } catch {
    return [];
  }
}
