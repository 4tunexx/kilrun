import { prisma } from '@/lib/prisma';
import { flattenEquippedSkinsMap, type SkinAttachment } from '@/lib/player-skins';
import { SKIN_TEMPLATES, templateAttachments } from '@/components/game/editor/skin-templates';
import { outfitAttachments, SKIN_OUTFITS } from '@/components/game/editor/skin-outfits';

export interface HordeSkin {
  id: string;
  name: string;
  attachments: SkinAttachment[];
}

/** The built-in monster parts and whole boss looks, wearable without publishing anything first. */
const PARTS: HordeSkin[] = SKIN_TEMPLATES.filter((t) => t.category.startsWith('boss')).map((t) => ({
  id: `tpl_${t.id}`,
  name: t.name,
  attachments: templateAttachments(t),
}));

const BUILT_IN: HordeSkin[] = [
  ...SKIN_OUTFITS.map((o) => ({ id: `tpl_outfit_${o.id}`, name: `Whole look: ${o.name}`, attachments: outfitAttachments(o) })),
  ...PARTS,
];

/** What a boss can wear: built-in monster parts, then shop skins with body parts (not guns or finishes). */
export async function loadHordeSkins(ids?: string[]): Promise<HordeSkin[]> {
  const builtIn = BUILT_IN.filter((s) => !ids || ids.includes(s.id));
  const shopIds = ids?.filter((id) => !id.startsWith('tpl_'));
  const rows = await prisma.storeItem.findMany({
    where: shopIds ? { id: { in: shopIds } } : { cosmeticSlot: { startsWith: 'skin' } },
    select: { id: true, itemName: true, cosmeticSlot: true, cosmeticConfig: true },
    orderBy: { itemName: 'asc' },
  });
  const shop = rows
    .map((r) => ({
      id: r.id,
      name: r.itemName,
      attachments: flattenEquippedSkinsMap({ [r.cosmeticSlot ?? 'skin']: r.cosmeticConfig }).filter(
        (a) => a.slot !== 'weapon' && !a.finishFor
      ),
    }))
    .filter((s) => s.attachments.length > 0);
  return [...builtIn, ...shop];
}
