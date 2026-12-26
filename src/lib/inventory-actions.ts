'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@/generated/prisma';
import { getLevelFromXp } from '@/lib/progression';
import { getInventorySlotCap } from '@/lib/inventory-slots';
import { MAX_OUTFITS, setPieces } from '@/lib/inventory-organize';
import { equipInventoryItem, unequipCosmeticSlot } from '@/lib/social-actions';
import { isSkinCosmeticSlot } from '@/lib/player-skins';

export type SavedOutfit = { name: string; itemIds: string[] } | null;

async function requireUser() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) throw new Error('User not found');
  return user;
}

export async function toggleFavoriteItem(itemId: string) {
  const user = await requireUser();
  const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item || item.userId !== user.id) throw new Error('Item not found');
  await prisma.inventoryItem.update({ where: { id: item.id }, data: { isFavorite: !item.isFavorite } });
  return { isFavorite: !item.isFavorite };
}

function readOutfits(raw: unknown): SavedOutfit[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: MAX_OUTFITS }, (_, i) => {
    const o = list[i] as { name?: unknown; itemIds?: unknown } | null | undefined;
    if (!o || !Array.isArray(o.itemIds)) return null;
    return {
      name: String(o.name ?? `Outfit ${i + 1}`),
      itemIds: o.itemIds.filter((id): id is string => typeof id === 'string'),
    };
  });
}

export async function getMyOutfits(): Promise<SavedOutfit[]> {
  const user = await requireUser();
  return readOutfits(user.savedOutfits);
}

/** Remembers the skins worn right now in one of the outfit slots. */
export async function saveOutfit(index: number): Promise<SavedOutfit[]> {
  const user = await requireUser();
  if (!Number.isInteger(index) || index < 0 || index >= MAX_OUTFITS) throw new Error('No such outfit');
  const worn = await prisma.inventoryItem.findMany({
    where: { userId: user.id, isEquipped: true, cosmeticSlot: { startsWith: 'skin_' } },
    select: { id: true },
  });
  if (!worn.length) throw new Error('Equip some skins first, then save them as an outfit');
  const outfits = readOutfits(user.savedOutfits);
  outfits[index] = { name: `Outfit ${index + 1}`, itemIds: worn.map((i) => i.id) };
  await prisma.user.update({
    where: { id: user.id },
    data: { savedOutfits: outfits as unknown as Prisma.InputJsonValue },
  });
  return outfits;
}

/** Puts on a saved outfit. Items sold since it was saved are skipped. */
export async function wearOutfit(index: number) {
  const user = await requireUser();
  const outfit = readOutfits(user.savedOutfits)[index];
  if (!outfit) throw new Error('That outfit is empty');
  const owned = await prisma.inventoryItem.findMany({
    where: { userId: user.id, id: { in: outfit.itemIds } },
    select: { id: true },
  });
  if (!owned.length) throw new Error('You no longer own anything in that outfit');
  const worn = await prisma.inventoryItem.findMany({
    where: { userId: user.id, isEquipped: true, cosmeticSlot: { startsWith: 'skin_' } },
    select: { cosmeticSlot: true },
  });
  for (const slot of new Set(worn.map((i) => i.cosmeticSlot))) {
    if (slot && isSkinCosmeticSlot(slot)) await unequipCosmeticSlot(slot);
  }
  for (const item of owned) await equipInventoryItem(item.id, { confirmClearClashes: true });
  return { worn: owned.length, missing: outfit.itemIds.length - owned.length };
}

/** Turns a set into its separate pieces so they can be mixed with other skins. */
export async function splitInventorySet(itemId: string) {
  const user = await requireUser();
  const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item || item.userId !== user.id) throw new Error('Item not found');
  if (item.isEquipped) throw new Error('Unequip the set first');
  if ((item.quantity ?? 1) > 1) throw new Error('Sell the extra copies first');
  const pieces = setPieces(item.cosmeticConfig);
  if (!pieces.length) throw new Error('This item is a single piece');

  const used = await prisma.inventoryItem.count({ where: { userId: user.id, isEquipped: false } });
  const cap = getInventorySlotCap(getLevelFromXp(user.xpProgress), user.extraInventorySlots);
  if (used - 1 + pieces.length > cap) {
    throw new Error(`You need ${pieces.length - 1} more free inventory slots`);
  }

  // The pieces together are worth what the set was, so splitting earns nothing.
  const share = Math.floor(item.vpValue / pieces.length);
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.inventoryItem.deleteMany({
      where: { id: item.id, userId: user.id, isEquipped: false, quantity: item.quantity },
    });
    if (claimed.count !== 1) throw new Error('That item just changed. Please try again.');
    for (const piece of pieces) {
      await tx.inventoryItem.create({
        data: {
          userId: user.id,
          itemSku: `${item.itemSku}__${piece.slot}`,
          itemName: `${item.itemName} — ${piece.label}`,
          itemCategory: item.itemCategory,
          cosmeticSlot: piece.slot,
          cosmeticConfig: piece.config as Prisma.InputJsonValue,
          imageUrl: item.imageUrl,
          vpValue: share,
          isFavorite: item.isFavorite,
          acquiredAt: item.acquiredAt,
        },
      });
    }
  });
  return { pieces: pieces.length };
}
