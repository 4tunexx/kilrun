'use server';

import { auth } from '@/auth';
import { grantStackableItem, grantCrateToInventory } from '@/lib/case-grants';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@/generated/prisma';
import { processWebsiteAction, grantXp } from '@/lib/progression-actions';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Buys an unopened crate with VP for the shop's Crates section — lands in
 *  inventory instead of opening immediately, same as openCase's vp_purchase
 *  path but without auto-resolving a reward. */
export async function purchaseCrateFromShop(caseId: string) {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) throw new Error('User not found');
  if (user.isBanned) throw new Error('Account banned');

  const def = await prisma.caseDefinition.findUnique({ where: { id: caseId } });
  if (!def || !def.isActive) throw new Error('Case not available');
  if (def.acquireType !== 'vp_purchase') throw new Error('This case is not purchasable');
  if (def.vpPrice <= 0) throw new Error('This case has no price configured');

  const paid = await prisma.user.updateMany({
    where: { id: user.id, vpCurrency: { gte: def.vpPrice } },
    data: { vpCurrency: { decrement: def.vpPrice } },
  });
  if (paid.count === 0) throw new Error('Not enough VP');

  try {
    return await grantCrateToInventory(user.id, caseId, 'vp_purchase');
  } catch (err) {
    // Refund if the inventory grant failed after the VP debit.
    try {
      await prisma.user.update({
        where: { id: user.id },
        data: { vpCurrency: { increment: def.vpPrice } },
      });
    } catch {
      /* ignore refund failure */
    }
    throw err;
  }
}


export type CaseItemPublic = {
  id: string;
  displayName: string;
  displayImage: string;
  cosmeticSlot: string | null;
  bannerConfig: unknown;
  cosmeticConfig: unknown;
  rarity: string;
  dropWeight: number;
  chancePercent: number;
  rewardType: 'cosmetic' | 'currency';
  vpAmount: number;
  xpAmount: number;
};

export type CaseDto = {
  id: string;
  name: string;
  imageUrl: string;
  openImageUrl: string;
  description: string;
  acquireType: string;
  vpPrice: number;
  items: CaseItemPublic[];
  /** Whether the viewer can open it right now (free cooldown elapsed, or can afford it). */
  canOpen: boolean;
  /** ISO timestamp when a free case becomes available again, if on cooldown. */
  nextFreeAt: string | null;
};

export type CaseOpenResultDto = {
  wonItemId: string;
  wonName: string;
  wonImage: string;
  wonCosmeticSlot: string | null;
  wonBannerConfig: unknown;
  wonCosmeticConfig: unknown;
  wonRarity: string;
  wonRewardType: 'cosmetic' | 'currency';
  wonVpAmount: number;
  wonXpAmount: number;
  /** Closed/opened crate artwork, so the unboxing animation doesn't need a second fetch. */
  caseImageUrl: string;
  caseOpenImageUrl: string;
  /** Full reordered item list (with the won item at a fixed index) for the unboxing reel animation. */
  reel: CaseItemPublic[];
  wonIndex: number;
};

async function requireSessionUser() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) throw new Error('User not found');
  if (user.isBanned) throw new Error('Account banned');
  return user;
}

function toItemPublic(item: {
  id: string;
  displayName: string;
  displayImage: string;
  cosmeticSlot?: string | null;
  bannerConfig?: unknown;
  cosmeticConfig?: unknown;
  rarity: string;
  dropWeight: number;
  rewardType: string;
  vpAmount: number;
  xpAmount: number;
}, totalWeight: number): CaseItemPublic {
  return {
    id: item.id,
    displayName: item.displayName,
    displayImage: item.displayImage,
    cosmeticSlot: item.cosmeticSlot ?? null,
    bannerConfig: item.bannerConfig ?? null,
    cosmeticConfig: item.cosmeticConfig ?? null,
    rarity: item.rarity,
    dropWeight: item.dropWeight,
    chancePercent: totalWeight > 0 ? Math.round((item.dropWeight / totalWeight) * 1000) / 10 : 0,
    rewardType: item.rewardType === 'currency' ? 'currency' : 'cosmetic',
    vpAmount: item.vpAmount,
    xpAmount: item.xpAmount,
  };
}

function freeCooldownMs(acquireType: string): number | null {
  if (acquireType === 'free_daily') return DAY_MS;
  if (acquireType === 'free_weekly') return WEEK_MS;
  return null;
}

/**
 * @param scope
 *  - 'cases' (default): the Cases page — free_daily / free_weekly crates
 *    only. VP-purchase crates live in the Shop instead, and admin_grant /
 *    auto_requirement crates never appear in a listing (they land directly
 *    in inventory).
 *  - 'shop': the Store's Crates section — vp_purchase crates only.
 */
export async function getAvailableCases(scope: 'cases' | 'shop' = 'cases'): Promise<CaseDto[]> {
  const user = await requireSessionUser();
  const acquireTypes = scope === 'shop' ? ['vp_purchase'] : ['free_daily', 'free_weekly'];
  const cases = await prisma.caseDefinition.findMany({
    where: { isActive: true, acquireType: { in: acquireTypes } },
    include: { items: true },
    orderBy: { sortOrder: 'asc' },
  });

  const lastFreeMap = (user.lastFreeCaseAt as Record<string, string> | null) ?? {};

  return cases.map((c) => {
    const totalWeight = c.items.reduce((sum, i) => sum + i.dropWeight, 0);
    const items = c.items.map((i) => toItemPublic(i, totalWeight));
    const cooldownMs = freeCooldownMs(c.acquireType);

    let canOpen = true;
    let nextFreeAt: string | null = null;
    if (cooldownMs) {
      const last = lastFreeMap[c.id] ? new Date(lastFreeMap[c.id]).getTime() : 0;
      const readyAt = last + cooldownMs;
      canOpen = Date.now() >= readyAt;
      nextFreeAt = canOpen ? null : new Date(readyAt).toISOString();
    } else if (c.acquireType === 'vp_purchase') {
      canOpen = user.vpCurrency >= c.vpPrice;
    }

    return {
      id: c.id,
      name: c.name,
      imageUrl: c.imageUrl,
      openImageUrl: c.openImageUrl,
      description: c.description,
      acquireType: c.acquireType,
      vpPrice: c.vpPrice,
      items,
      canOpen,
      nextFreeAt,
    };
  });
}

function weightedPick<T extends { dropWeight: number }>(items: T[]): T {
  const total = items.reduce((sum, i) => sum + i.dropWeight, 0);
  if (total <= 0) return items[Math.floor(Math.random() * items.length)];
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= item.dropWeight;
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

type CaseDefWithItems = Prisma.CaseDefinitionGetPayload<{ include: { items: true } }>;

/** Picks the won item, applies its reward, logs the open, and builds the unboxing reel/result. Shared by openCase and openCaseFromInventory. */
async function resolveCaseWin(
  user: { id: string },
  def: CaseDefWithItems
): Promise<CaseOpenResultDto> {
  const won = weightedPick(def.items);

  // Currency reward — credit VP/XP directly, no inventory item.
  if (won.rewardType === 'currency') {
      if (won.vpAmount > 0) {
        await prisma.user.update({
          where: { id: user.id },
          data: { vpCurrency: { increment: won.vpAmount } },
        });
      }
      if (won.xpAmount > 0) {
        await grantXp(user.id, won.xpAmount, `Case: ${def.name}`).catch(() => {});
      }
    }
    // Grant into inventory if it references a StoreItem cosmetic — same
    // snapshot pattern as a normal purchase, so later catalog edits don't
    // retroactively change what the player already won. Re-winning an
    // already-owned item stacks a quantity onto it (up to MAX_STACK_QUANTITY
    // per row, then a fresh row) rather than vanishing; VP is only paid out
    // as a last resort if the inventory is completely full.
  else if (won.storeItemSku) {
    const storeItem = await prisma.storeItem.findUnique({ where: { itemSku: won.storeItemSku } });
    if (storeItem) {
      await grantStackableItem(
        user.id,
        storeItem.itemSku,
        {
          itemName: storeItem.itemName,
          itemCategory: storeItem.itemCategory,
          cosmeticSlot: storeItem.cosmeticSlot ?? null,
          bannerConfig: storeItem.bannerConfig ?? undefined,
          cosmeticConfig: storeItem.cosmeticConfig ?? undefined,
          imageUrl: storeItem.imageUrl ?? null,
          vpValue: storeItem.vpPrice,
        },
        storeItem.vpPrice
      );
    }
  } else if (won.assetId) {
    const asset = await prisma.asset.findUnique({ where: { id: won.assetId } });
    if (asset) {
      await grantStackableItem(
        user.id,
        asset.assetId,
        {
          itemName: asset.displayName,
          itemCategory: asset.category,
          cosmeticSlot: asset.equipSlot,
          imageUrl: asset.thumbnailUrl ?? asset.previewUrl ?? null,
          vpValue: asset.price,
        },
        asset.price
      );
    }
  }

  // The reward itself (VP/XP credit or inventory item, above) is already
  // granted at this point — a failure past this line must NOT bubble up to
  // the caller's catch block, since both openCase() and
  // openCaseFromInventory() treat a thrown error here as "grant the refund /
  // restore the crate", which would double-dip the player (keep the reward
  // AND get the money/crate back). Log/notification are non-critical, so
  // swallow failures instead of throwing.
  await prisma.caseOpenLog.create({
    data: {
      userId: user.id,
      caseId: def.id,
      caseItemId: won.id,
      wonName: won.displayName,
      wonImage: won.displayImage,
      wonRarity: won.rarity,
    },
  }).catch((err) => {
    // Swallowed on purpose (see comment above — must not trigger the
    // caller's refund/restore path), but silent failure here means the
    // carousel's "Crate Opened" feed and the player's own open-history both
    // go quietly empty with zero trace. Log loudly so a real failure is
    // actually visible in server logs instead of looking like "nothing to show."
    console.error(`[resolveCaseWin] caseOpenLog.create failed for user ${user.id}, case ${def.id}`, err);
  });

  await prisma.notification.create({
    data: {
      userId: user.id,
      title: 'Case opened',
      body: `You won ${won.displayName} (${won.rarity}) from ${def.name}.`,
      type: 'case_opened',
    },
  }).catch(() => {});

  await processWebsiteAction(user.id, 'cases_opened').catch(() => {});
  if (won.rarity === 'legendary') {
    await processWebsiteAction(user.id, 'legendary_cases_opened').catch(() => {});
  }

  const totalWeight = def.items.reduce((sum, i) => sum + i.dropWeight, 0);
  const reel = def.items.map((i) => toItemPublic(i, totalWeight));
  const wonIndex = reel.findIndex((i) => i.id === won.id);

  return {
    wonItemId: won.id,
    wonName: won.displayName,
    wonImage: won.displayImage,
    wonCosmeticSlot: won.cosmeticSlot ?? null,
    wonBannerConfig: won.bannerConfig ?? null,
    wonCosmeticConfig: won.cosmeticConfig ?? null,
    wonRarity: won.rarity,
    wonRewardType: won.rewardType === 'currency' ? 'currency' : 'cosmetic',
    wonVpAmount: won.vpAmount,
    wonXpAmount: won.xpAmount,
    caseImageUrl: def.imageUrl,
    caseOpenImageUrl: def.openImageUrl,
    reel,
    wonIndex: wonIndex >= 0 ? wonIndex : 0,
  };
}

/** Opens a free/daily/weekly or VP-purchase case directly (not from inventory). */
/** Marks the free case as taken; returns how to undo that if opening fails. */
async function claimFreeCase(userId: string, caseId: string, cooldownMs: number) {
  const write = (change: (map: Record<string, string>) => void) =>
    // Read and write in one transaction: a second request either sees the new
    // time or hits a write conflict.
    prisma.$transaction(async (tx) => {
      const row = await tx.user.findUnique({
        where: { id: userId },
        select: { lastFreeCaseAt: true },
      });
      const map = { ...((row?.lastFreeCaseAt as Record<string, string> | null) ?? {}) };
      change(map);
      await tx.user.update({ where: { id: userId }, data: { lastFreeCaseAt: map } });
    });

  let previous: string | undefined;
  await write((map) => {
    previous = map[caseId];
    const last = previous ? new Date(previous).getTime() : 0;
    if (Date.now() < last + cooldownMs) throw new Error('This free case is on cooldown');
    map[caseId] = new Date().toISOString();
  });
  return () =>
    write((map) => {
      if (previous) map[caseId] = previous;
      else delete map[caseId];
    });
}

export async function openCase(caseId: string): Promise<CaseOpenResultDto> {
  const user = await requireSessionUser();
  const def = await prisma.caseDefinition.findUnique({
    where: { id: caseId },
    include: { items: true },
  });
  if (!def || !def.isActive) throw new Error('Case not available');
  if (def.acquireType === 'admin_grant') {
    throw new Error('Open this crate from your Inventory');
  }
  if (def.items.length === 0) throw new Error('This case has no items configured');

  const cooldownMs = freeCooldownMs(def.acquireType);
  let releaseFreeCase: (() => Promise<void>) | null = null;

  if (cooldownMs) {
    // Start the cooldown before paying out, so parallel requests get one case.
    releaseFreeCase = await claimFreeCase(user.id, def.id, cooldownMs);
  } else if (def.acquireType === 'vp_purchase' && def.vpPrice > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: user.id, vpCurrency: { gte: def.vpPrice } },
      data: { vpCurrency: { decrement: def.vpPrice } },
    });
    if (paid.count === 0) throw new Error('Not enough VP');
  }

  try {
    return await resolveCaseWin(user, def);
  } catch (err) {
    await releaseFreeCase?.().catch(() => {});
    // Best-effort VP refund if the reward grant/log write fails after debit.
    if (def.acquireType === 'vp_purchase' && def.vpPrice > 0) {
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { vpCurrency: { increment: def.vpPrice } },
        });
      } catch {
        /* ignore refund failure */
      }
    }
    throw err;
  }
}

/** Opens an unopened crate the player already owns in their inventory (admin-awarded, purchased, or earned from a mission/achievement). */
export async function openCaseFromInventory(inventoryItemId: string): Promise<CaseOpenResultDto> {
  const user = await requireSessionUser();
  const invItem = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
  if (!invItem || invItem.userId !== user.id) throw new Error('Crate not found');
  if (invItem.itemCategory !== 'crate' || !invItem.caseDefId) {
    throw new Error('This item is not an unopened crate');
  }

  const def = await prisma.caseDefinition.findUnique({
    where: { id: invItem.caseDefId },
    include: { items: true },
  });
  if (!def) throw new Error('Case not found');
  if (def.items.length === 0) throw new Error('This case has no items configured');

  // Consume exactly one crate up front — if resolveCaseWin fails partway, we
  // don't want the player able to open the same inventory row twice. A
  // stacked row (quantity > 1, shown as an "xN" badge) only loses one unit;
  // deleting the whole row here would silently destroy the rest of the stack
  // for a single open.
  const ownedQty = Math.max(1, invItem.quantity ?? 1);
  if (ownedQty > 1) {
    const claimed = await prisma.inventoryItem.updateMany({
      where: { id: invItem.id, userId: user.id, quantity: invItem.quantity },
      data: { quantity: { decrement: 1 } },
    });
    if (claimed.count === 0) throw new Error('That crate was already opened');
  } else {
    const claimed = await prisma.inventoryItem.deleteMany({
      where: { id: invItem.id, userId: user.id },
    });
    if (claimed.count === 0) throw new Error('That crate was already opened');
  }

  try {
    return await resolveCaseWin(user, def);
  } catch (err) {
    // Restore the consumed crate (or its quantity) if opening failed after it was consumed.
    try {
      if (ownedQty > 1) {
        await prisma.inventoryItem.update({
          where: { id: invItem.id },
          data: { quantity: { increment: 1 } },
        });
      } else {
        await prisma.inventoryItem.create({
          data: {
            userId: user.id,
            itemSku: invItem.itemSku,
            itemName: invItem.itemName,
            itemCategory: 'crate',
            imageUrl: invItem.imageUrl,
            vpValue: invItem.vpValue,
            caseDefId: invItem.caseDefId,
            crateSource: invItem.crateSource,
          },
        });
      }
    } catch {
      /* ignore rollback failure */
    }
    throw err;
  }
}

export async function getCaseOpenHistory(limit = 20) {
  const user = await requireSessionUser();
  const rows = await prisma.caseOpenLog.findMany({
    where: { userId: user.id },
    orderBy: { openedAt: 'desc' },
    take: Math.min(100, Math.max(1, limit)),
  });
  return rows.map((r) => ({
    id: r.id,
    caseId: r.caseId,
    wonName: r.wonName,
    wonImage: r.wonImage,
    wonRarity: r.wonRarity,
    openedAt: r.openedAt.toISOString(),
  }));
}
