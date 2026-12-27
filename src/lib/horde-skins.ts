import { prisma } from '@/lib/prisma';
import { flattenEquippedSkinsMap, type SkinAttachment } from '@/lib/player-skins';

export interface HordeSkin {
  id: string;
  name: string;
  attachments: SkinAttachment[];
}

/** Shop skins a boss can wear: everything with body parts (not guns or finishes). */
export async function loadHordeSkins(ids?: string[]): Promise<HordeSkin[]> {
  const rows = await prisma.storeItem.findMany({
    where: ids ? { id: { in: ids } } : { cosmeticSlot: { startsWith: 'skin' } },
    select: { id: true, itemName: true, cosmeticSlot: true, cosmeticConfig: true },
    orderBy: { itemName: 'asc' },
  });
  return rows
    .map((r) => ({
      id: r.id,
      name: r.itemName,
      attachments: flattenEquippedSkinsMap({ [r.cosmeticSlot ?? 'skin']: r.cosmeticConfig }).filter(
        (a) => a.slot !== 'weapon' && !a.finishFor
      ),
    }))
    .filter((s) => s.attachments.length > 0);
}
