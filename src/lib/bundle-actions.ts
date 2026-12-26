'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { isAdminRole } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { getLevelFromXp } from '@/lib/progression';
import { getInventorySlotCap } from '@/lib/inventory-slots';
import { getEffectiveVpPrice } from '@/lib/shop-catalog';
import { awardPowerup } from '@/lib/powerup-store';
import { loadAllPowerupDefs } from '@/lib/powerup-store';
import { bundleListed, checkBundleInput, type BundleInput } from '@/lib/bundles';

async function sessionUser() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user) throw new Error('User not found');
  if (user.isBanned) throw new Error('Account banned');
  return user;
}

async function staffUser() {
  const user = await sessionUser();
  if (!isAdminRole(user.role)) throw new Error('Forbidden');
  return user;
}

export interface BundlePart {
  kind: 'item' | 'power';
  key: string;
  name: string;
  imageUrl: string | null;
  vpPrice: number;
  category: string;
}

export interface BundleDto {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  vpPrice: number;
  isAvailable: boolean;
  sortOrder: number;
  listFrom: string | null;
  listUntil: string | null;
  purchaseCount: number;
  parts: BundlePart[];
  /** Sum of the parts' prices. */
  value: number;
  /** Parts the signed-in player already owns (shop only). */
  owned: string[];
}

async function resolveParts(itemIds: string[], slugs: string[]): Promise<BundlePart[]> {
  const [items, defs] = await Promise.all([
    itemIds.length ? prisma.storeItem.findMany({ where: { id: { in: itemIds } } }) : Promise.resolve([]),
    slugs.length ? loadAllPowerupDefs() : Promise.resolve([]),
  ]);
  const parts: BundlePart[] = [];
  for (const id of itemIds) {
    const it = items.find((x) => x.id === id);
    if (it) {
      parts.push({
        kind: 'item',
        key: it.id,
        name: it.itemName,
        imageUrl: it.imageUrl,
        vpPrice: getEffectiveVpPrice(it),
        category: it.itemCategory,
      });
    }
  }
  for (const slug of slugs) {
    const d = defs.find((x) => x.slug === slug);
    if (d) {
      parts.push({
        kind: 'power',
        key: d.slug,
        name: d.name,
        imageUrl: /^(\/|https:)/.test(d.icon) ? d.icon : null,
        vpPrice: d.vpPrice,
        category: d.effect.startsWith('trail') ? 'Trail' : 'Power-Up',
      });
    }
  }
  return parts;
}

type BundleRow = Awaited<ReturnType<typeof prisma.storeBundle.findFirst>> & object;

async function toDto(row: BundleRow, ownedKeys: Set<string> = new Set()): Promise<BundleDto> {
  const parts = await resolveParts(row.itemIds, row.powerupSlugs);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    imageUrl: row.imageUrl,
    vpPrice: row.vpPrice,
    isAvailable: row.isAvailable,
    sortOrder: row.sortOrder,
    listFrom: row.listFrom?.toISOString() ?? null,
    listUntil: row.listUntil?.toISOString() ?? null,
    purchaseCount: row.purchaseCount,
    parts,
    value: parts.reduce((s, p) => s + p.vpPrice, 0),
    owned: parts.filter((p) => ownedKeys.has(p.key)).map((p) => p.key),
  };
}

/** Bundles on sale now, for the shop. */
export async function getShopBundles(): Promise<BundleDto[]> {
  const rows = await prisma.storeBundle.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }] });
  const live = rows.filter((r) => bundleListed(r));
  let ownedKeys = new Set<string>();
  try {
    const user = await sessionUser();
    const [inv, pw] = await Promise.all([
      prisma.inventoryItem.findMany({ where: { userId: user.id }, select: { itemSku: true } }),
      prisma.userPowerup.findMany({ where: { userId: user.id }, select: { slug: true } }),
    ]);
    const skus = new Set(inv.map((i) => i.itemSku));
    const items = await prisma.storeItem.findMany({
      where: { id: { in: live.flatMap((b) => b.itemIds) } },
      select: { id: true, itemSku: true },
    });
    ownedKeys = new Set([
      ...items.filter((i) => skus.has(i.itemSku)).map((i) => i.id),
      ...pw.map((p) => p.slug),
    ]);
  } catch {
    /* signed out: nothing owned */
  }
  return Promise.all(live.map((r) => toDto(r, ownedKeys)));
}

function stackable(item: { cosmeticSlot: string | null; bannerConfig: unknown; cosmeticConfig: unknown }) {
  const cfg = item.cosmeticConfig as { kind?: unknown } | null;
  if (!item.cosmeticSlot && !item.bannerConfig && cfg && typeof cfg.kind === 'string') return true;
  return !item.cosmeticSlot && !item.bannerConfig && !item.cosmeticConfig;
}

/** Buy a bundle: one payment, everything in it lands in the inventory. */
export async function purchaseBundle(bundleId: string) {
  const user = await sessionUser();
  const bundle = await prisma.storeBundle.findUnique({ where: { id: bundleId } });
  if (!bundle || !bundleListed(bundle)) return { ok: false as const, error: 'This bundle is not on sale' };

  const items = await prisma.storeItem.findMany({ where: { id: { in: bundle.itemIds } } });
  const owned = await prisma.inventoryItem.findMany({
    where: { userId: user.id, itemSku: { in: items.map((i) => i.itemSku) } },
  });
  const ownedBySku = new Map(owned.map((o) => [o.itemSku, o]));
  const toCreate = items.filter((i) => !ownedBySku.has(i.itemSku));
  const toStack = items.filter((i) => ownedBySku.has(i.itemSku) && stackable(i));

  if (!toCreate.length && !toStack.length && !bundle.powerupSlugs.length) {
    return { ok: false as const, error: 'You already own everything in this bundle' };
  }

  if (toCreate.length) {
    const [fresh, rows] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.id }, select: { xpProgress: true, extraInventorySlots: true } }),
      prisma.inventoryItem.count({ where: { userId: user.id, isEquipped: false } }),
    ]);
    const cap = getInventorySlotCap(
      getLevelFromXp(fresh?.xpProgress ?? user.xpProgress),
      fresh?.extraInventorySlots ?? user.extraInventorySlots
    );
    if (rows + toCreate.length > cap) {
      return {
        ok: false as const,
        error: `Not enough inventory room: this bundle adds ${toCreate.length} item${toCreate.length === 1 ? '' : 's'} and you have ${Math.max(0, cap - rows)} free slot${cap - rows === 1 ? '' : 's'}.`,
      };
    }
  }

  const price = bundle.vpPrice;
  const paid = await prisma.user.updateMany({
    where: { id: user.id, vpCurrency: { gte: price } },
    data: { vpCurrency: { decrement: price } },
  });
  if (paid.count === 0) return { ok: false as const, error: 'Not enough VP' };

  try {
    const share = items.length ? Math.floor(price / (items.length + bundle.powerupSlugs.length)) : 0;
    for (const item of toCreate) {
      await prisma.inventoryItem.create({
        data: {
          userId: user.id,
          itemSku: item.itemSku,
          itemName: item.itemName,
          itemCategory: item.itemCategory,
          cosmeticSlot: item.cosmeticSlot ?? null,
          bannerConfig: item.bannerConfig ?? undefined,
          cosmeticConfig: item.cosmeticConfig ?? undefined,
          imageUrl: item.imageUrl ?? null,
          vpValue: share,
        },
      });
    }
    for (const item of toStack) {
      await prisma.inventoryItem.update({
        where: { id: ownedBySku.get(item.itemSku)!.id },
        data: { quantity: { increment: 1 } },
      });
    }
    for (const slug of bundle.powerupSlugs) {
      await awardPowerup(slug, { kind: 'user', query: user.id });
    }
    await prisma.purchase.create({
      data: { userId: user.id, itemSku: `bundle_${bundle.id}`, itemName: bundle.name, vpSpent: price },
    });
    await prisma.storeBundle.update({ where: { id: bundle.id }, data: { purchaseCount: { increment: 1 } } });
  } catch (err) {
    await prisma.user
      .update({ where: { id: user.id }, data: { vpCurrency: { increment: price } } })
      .catch(() => undefined);
    throw err;
  }
  return { ok: true as const, price, name: bundle.name };
}

// ── Admin ──

export async function adminListBundles(): Promise<BundleDto[]> {
  await staffUser();
  const rows = await prisma.storeBundle.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }] });
  return Promise.all(rows.map((r) => toDto(r)));
}

export interface BundlePickRow {
  kind: 'item' | 'power';
  key: string;
  name: string;
  category: string;
  vpPrice: number;
  imageUrl: string | null;
}

/** Everything an admin can put in a bundle. */
export async function adminBundlePickList(): Promise<BundlePickRow[]> {
  await staffUser();
  const [items, defs] = await Promise.all([
    prisma.storeItem.findMany({ orderBy: { itemName: 'asc' } }),
    loadAllPowerupDefs(),
  ]);
  return [
    ...items
      .filter((i) => i.itemCategory !== 'slot_pack')
      .map<BundlePickRow>((i) => ({
        kind: 'item',
        key: i.id,
        name: i.itemName,
        category: i.itemCategory,
        vpPrice: getEffectiveVpPrice(i),
        imageUrl: i.imageUrl,
      })),
    ...defs.map<BundlePickRow>((d) => ({
      kind: 'power',
      key: d.slug,
      name: d.name,
      category: d.effect.startsWith('trail') ? 'Trail' : 'Power-Up',
      vpPrice: d.vpPrice,
      imageUrl: /^(\/|https:)/.test(d.icon) ? d.icon : null,
    })),
  ];
}

export async function adminSaveBundle(id: string | null, input: BundleInput) {
  await staffUser();
  const check = checkBundleInput(input);
  if (!check.ok) return { ok: false as const, error: check.error };
  const v = check.value;
  const data = {
    name: v.name,
    description: v.description,
    imageUrl: v.imageUrl,
    vpPrice: v.vpPrice,
    itemIds: v.itemIds,
    powerupSlugs: v.powerupSlugs,
    isAvailable: v.isAvailable,
    sortOrder: v.sortOrder,
    listFrom: v.listFrom,
    listUntil: v.listUntil,
  };
  const row = id
    ? await prisma.storeBundle.update({ where: { id }, data })
    : await prisma.storeBundle.create({ data });
  await writeAuditLog({
    action: id ? 'bundle_update' : 'bundle_create',
    detail: `${row.name} · ${row.vpPrice} VP`,
  }).catch(() => undefined);
  return { ok: true as const, id: row.id };
}

export async function adminDeleteBundle(id: string) {
  await staffUser();
  const row = await prisma.storeBundle.delete({ where: { id } }).catch(() => null);
  if (row) await writeAuditLog({ action: 'bundle_delete', detail: row.name }).catch(() => undefined);
  return { ok: !!row };
}
