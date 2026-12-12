/**
 * VIP perks: shop items / emotes with unlockType 'vip_perk' and powers / trails with
 * availability 'vip_perk' are granted automatically to every active VIP and withdrawn when
 * VIP ends. Syncing is idempotent and runs lazily (inventory reads) plus on VIP purchase, so
 * VIP granted by staff or added perks are picked up without a cron.
 */

import { prisma } from '@/lib/prisma';
import { isVipActive } from '@/lib/vip';

export const VIP_PERK_UNLOCK = 'vip_perk';

type VipUser = { isVip: boolean | null; role: string | null; vipExpiresAt: Date | null };

/** Grant missing perk items (InventoryItem) to an active VIP. Returns how many were added. */
export async function syncVipPerkItems(userId: string, user: VipUser): Promise<number> {
  if (!isVipActive(user)) return 0;
  const perks = await prisma.storeItem.findMany({
    where: { unlockType: VIP_PERK_UNLOCK, isAvailable: true },
  });
  if (!perks.length) return 0;
  const owned = await prisma.inventoryItem.findMany({
    where: { userId, itemSku: { in: perks.map((p) => p.itemSku) } },
    select: { itemSku: true },
  });
  const have = new Set(owned.map((o) => o.itemSku));
  let added = 0;
  for (const item of perks) {
    if (have.has(item.itemSku)) continue;
    await prisma.inventoryItem.create({
      data: {
        userId,
        itemName: item.itemName,
        itemCategory: item.itemCategory,
        itemSku: item.itemSku,
        imageUrl: item.imageUrl ?? null,
        cosmeticSlot: item.cosmeticSlot ?? null,
        cosmeticConfig: item.cosmeticConfig ?? undefined,
        bannerConfig: item.bannerConfig ?? undefined,
        vpValue: 0,
        isEquipped: false,
      },
    });
    added += 1;
  }
  return added;
}

/** Remove perk items once VIP is over (called by the expiry job). */
export async function revokeVipPerkItems(userId: string): Promise<number> {
  const perks = await prisma.storeItem.findMany({
    where: { unlockType: VIP_PERK_UNLOCK },
    select: { itemSku: true },
  });
  if (!perks.length) return 0;
  const res = await prisma.inventoryItem.deleteMany({
    where: { userId, itemSku: { in: perks.map((p) => p.itemSku) } },
  });
  return res.count;
}

/**
 * Grant vip_perk powers/trails. Each copy expires with the VIP (null = permanent VIP), so the
 * existing purgeExpired() on every read withdraws them without extra bookkeeping.
 */
export async function syncVipPerkPowerups(
  userId: string,
  user: VipUser,
  defs: Array<{ slug: string; availability: string }>
): Promise<void> {
  const perkSlugs = defs.filter((d) => d.availability === 'vip_perk').map((d) => d.slug);
  if (!perkSlugs.length) return;
  if (!isVipActive(user)) {
    // No longer VIP: drop copies that came from the perk grant.
    await prisma.userPowerup.deleteMany({
      where: { userId, slug: { in: perkSlugs }, source: 'vip_perk' },
    });
    return;
  }
  const expiresAt = user.vipExpiresAt ?? null;
  for (const slug of perkSlugs) {
    await prisma.userPowerup.upsert({
      where: { userId_slug: { userId, slug } },
      create: { userId, slug, quantity: 1, expiresAt, source: 'vip_perk' },
      // Only refresh the expiry of copies that came from the perk; never touch bought stock.
      update: {},
    });
    await prisma.userPowerup.updateMany({
      where: { userId, slug, source: 'vip_perk' },
      data: { expiresAt },
    });
  }
}
