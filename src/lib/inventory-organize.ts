/** Pure rules for browsing the inventory: search, favourites, new items, body parts and sets. */
import { parseSkinConfig, skinConfigToJson, type SkinAttachment } from '@/lib/player-skins';

const NEW_FOR_MS = 72 * 60 * 60 * 1000;
export const MAX_OUTFITS = 3;

export function isNewItem(acquiredAt: Date | string, now = Date.now()): boolean {
  return now - new Date(acquiredAt).getTime() < NEW_FOR_MS;
}

export function matchesInventorySearch(
  item: { itemName: string; itemCategory?: string | null; cosmeticSlot?: string | null },
  query: string,
  extra = ''
): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${item.itemName} ${item.itemCategory ?? ''} ${item.cosmeticSlot ?? ''} ${extra}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

export type BodyPart = 'head' | 'torso' | 'legs' | 'feet' | 'hands' | 'back' | 'tail' | 'fullbody';

export const BODY_PARTS: { id: BodyPart; label: string; slots: string[] }[] = [
  { id: 'head', label: 'Head', slots: ['skin_hat', 'skin_hair', 'skin_face', 'skin_glasses', 'skin_eyebrow', 'skin_mustache', 'skin_horn'] },
  { id: 'torso', label: 'Torso', slots: ['skin_torso'] },
  { id: 'hands', label: 'Hands', slots: ['skin_gloves'] },
  { id: 'legs', label: 'Legs', slots: ['skin_pants'] },
  { id: 'feet', label: 'Feet', slots: ['skin_boots'] },
  { id: 'back', label: 'Back', slots: ['skin_back'] },
  { id: 'tail', label: 'Tail & extras', slots: ['skin_tail', 'skin_addon'] },
  { id: 'fullbody', label: 'Full body', slots: ['skin_fullbody', 'skin_body'] },
];

export function bodyPartOfSlot(slot: string | null | undefined): BodyPart | null {
  return BODY_PARTS.find((p) => p.slots.includes(slot ?? ''))?.id ?? null;
}

export interface SetPiece {
  slot: string;
  label: string;
  config: Record<string, unknown>;
}

/**
 * The separate pieces a set is made of, one per equip slot. Empty when the item
 * is a single piece, or a full costume that only works whole.
 */
export function setPieces(cosmeticConfig: unknown): SetPiece[] {
  const preset = parseSkinConfig(cosmeticConfig);
  if (!preset || preset.attachments.length < 2) return [];
  const groups = new Map<string, SkinAttachment[]>();
  for (const att of preset.attachments) {
    if (att.slot === 'fullbody' || att.slot === 'body' || att.slot === 'weapon') return [];
    // Extras have no slot of their own, so they stay together.
    const key = att.slot;
    groups.set(key, [...(groups.get(key) ?? []), att]);
  }
  if (groups.size < 2) return [];
  return [...groups].map(([slot, attachments]) => {
    const label = slot.charAt(0).toUpperCase() + slot.slice(1);
    return {
      slot: `skin_${slot}`,
      label,
      config: skinConfigToJson({
        ...preset,
        id: `${preset.id}_${slot}`,
        name: `${preset.name} — ${label}`,
        primarySlot: slot as SkinAttachment['slot'],
        attachments,
      }),
    };
  });
}
