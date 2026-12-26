/**
 * Server-only case/inventory grant helpers. Deliberately NOT a 'use server'
 * module: every export of one of those can be called by any browser, and these
 * trust their userId argument.
 */
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@/generated/prisma';
import { metricCountPublic } from '@/lib/progression-actions';
import { getLevelFromXp } from '@/lib/progression';
import { getInventorySlotCap, MAX_STACK_QUANTITY } from '@/lib/inventory-slots';

/**
 * Weighted expected VP value of a case's contents — used as the crate's
 * `vpValue` in the inventory so resale reflects "value of items inside" via
 * the normal inventory resellRate fee, rather than a flat admin-set number.
 * Currency items use their VP amount (XP is not converted); cosmetic items
 * use the referenced StoreItem/Asset price.
 */
export async function computeCaseExpectedValue(
  items: {
    rewardType: string;
    vpAmount: number;
    storeItemSku: string | null;
    assetId: string | null;
    dropWeight: number;
  }[]
): Promise<number> {
  if (items.length === 0) return 0;
  const totalWeight = items.reduce((sum, i) => sum + i.dropWeight, 0) || 1;

  const storeSkus = items.filter((i) => i.storeItemSku).map((i) => i.storeItemSku!);
  const assetIds = items.filter((i) => i.assetId).map((i) => i.assetId!);
  const [storeItems, assets] = await Promise.all([
    storeSkus.length
      ? prisma.storeItem.findMany({ where: { itemSku: { in: storeSkus } } })
      : Promise.resolve([]),
    assetIds.length
      ? prisma.asset.findMany({ where: { id: { in: assetIds } } })
      : Promise.resolve([]),
  ]);
  const storeMap = new Map(storeItems.map((s) => [s.itemSku, s.vpPrice]));
  const assetMap = new Map(assets.map((a) => [a.id, a.price]));

  let expected = 0;
  for (const item of items) {
    let value = 0;
    if (item.rewardType === 'currency') {
      value = item.vpAmount;
    } else if (item.storeItemSku) {
      value = storeMap.get(item.storeItemSku) ?? 0;
    } else if (item.assetId) {
      value = assetMap.get(item.assetId) ?? 0;
    }
    expected += value * (item.dropWeight / totalWeight);
  }
  return Math.round(expected);
}

/** Throws if the player has no free inventory row for one more distinct
 *  item (crates, and non-stacking cosmetic wins, each cost one row). */
export async function assertSlotAvailable(userId: string) {
  const [user, rowCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { xpProgress: true, extraInventorySlots: true },
    }),
    prisma.inventoryItem.count({ where: { userId, isEquipped: false } }),
  ]);
  if (!user) throw new Error('User not found');
  const level = getLevelFromXp(user.xpProgress);
  const cap = getInventorySlotCap(level, user.extraInventorySlots);
  if (rowCount >= cap) {
    throw new Error(
      `Inventory full (${rowCount}/${cap} slots). Sell/delete items, level up, or buy more slots.`
    );
  }
}

/**
 * Adds one unit of an item to a user's inventory, stacking onto an existing
 * row with room (quantity below MAX_STACK_QUANTITY) instead of always creating a
 * new row. Once every row of that item is full, a new row is created if a
 * slot is free; if the inventory is completely full, `payoutVpOnFull` (when
 * given) is credited instead so the duplicate is never silently discarded.
 * Returns the row that was updated or created.
 */
export async function grantStackableItem(
  userId: string,
  itemSku: string,
  rowData: Omit<Prisma.InventoryItemUncheckedCreateInput, 'userId' | 'itemSku' | 'quantity'>,
  payoutVpOnFull?: number
) {
  const rows = await prisma.inventoryItem.findMany({
    where: { userId, itemSku },
    orderBy: { acquiredAt: 'asc' },
  });
  const target = rows.find((r) => r.quantity < MAX_STACK_QUANTITY);
  if (target) {
    return prisma.inventoryItem.update({
      where: { id: target.id },
      data: { quantity: { increment: 1 } },
    });
  }

  try {
    await assertSlotAvailable(userId);
  } catch (err) {
    if (payoutVpOnFull && payoutVpOnFull > 0) {
      return prisma.user.update({
        where: { id: userId },
        data: { vpCurrency: { increment: payoutVpOnFull } },
      });
    }
    throw err;
  }

  return prisma.inventoryItem.create({
    data: { userId, itemSku, quantity: 1, ...rowData },
  });
}

/** Grants an unopened crate into a player's inventory (admin award, shop purchase, or mission/achievement reward). */
export async function grantCrateToInventory(
  userId: string,
  caseId: string,
  source: 'admin_grant' | 'vp_purchase' | 'mission' | 'achievement'
) {
  const def = await prisma.caseDefinition.findUnique({
    where: { id: caseId },
    include: { items: true },
  });
  if (!def) throw new Error('Case not found');

  const vpValue = await computeCaseExpectedValue(def.items);

  // Unopened crates of the same case stack into one row (up to
  // MAX_STACK_QUANTITY) rather than costing a fresh slot each time — no VP
  // fallback here since a crate has no standalone sell price to pay out.
  const created = await grantStackableItem(userId, `crate:${def.id}`, {
    itemName: def.name,
    itemCategory: 'crate',
    imageUrl: def.imageUrl || null,
    vpValue,
    caseDefId: def.id,
    crateSource: source,
  });

  await prisma.notification.create({
    data: {
      userId,
      title: source === 'admin_grant' ? 'You were awarded a crate' : 'You received a crate',
      body: `${def.name} — head to your Inventory to open it.`,
      type: 'case_granted',
    },
  }).catch(() => {});

  return created;
}

/**
 * Checks all active "auto_requirement" CaseDefinitions against a player's
 * current metric counts and grants any newly-crossed ones exactly once
 * (tracked in UserCaseAutoGrant). Called from processWebsiteAction so it
 * piggybacks on the same event hooks missions/achievements already use —
 * pass the metric that just changed to avoid scanning every case on every
 * action; cases whose requirementMetric doesn't match are skipped cheaply.
 */
export async function tryAutoGrantCases(userId: string, metric: string) {
  try {
    const candidates = await prisma.caseDefinition.findMany({
      where: { isActive: true, acquireType: 'auto_requirement', requirementMetric: metric },
    });
    if (candidates.length === 0) return;

    for (const def of candidates) {
      if (!def.requirementTarget || def.requirementTarget <= 0) continue;
      const already = await prisma.userCaseAutoGrant.findUnique({
        where: { userId_caseId: { userId, caseId: def.id } },
      });
      if (already) continue;

      const count = await metricCountPublic(userId, metric);
      if (count < def.requirementTarget) continue;

      try {
        // Record first: the unique (user, case) row lets only one request grant.
        await prisma.userCaseAutoGrant.create({ data: { userId, caseId: def.id } });
      } catch {
        continue;
      }
      try {
        await grantCrateToInventory(userId, def.id, 'mission');
      } catch {
        // Slot full / grant failed — forget the record so a later event retries.
        await prisma.userCaseAutoGrant.deleteMany({ where: { userId, caseId: def.id } });
      }
    }
  } catch {
    /* best-effort — never block the underlying action on this */
  }
}
