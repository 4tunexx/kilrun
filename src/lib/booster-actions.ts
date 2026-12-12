'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { isAdminRole } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { Prisma } from '@/generated/prisma';
import { loadActiveBoosters, loadHighlights } from '@/lib/booster-core';
import {
  BOOSTER_KIND_META,
  STARTER_ITEMS,
  describeBooster,
  emoteSkusIn,
  sanitizeBoosterConfig,
  sanitizeEmoteConfig,
  type BoosterConfig,
  type EmoteConfig,
  type HighlightStyle,
} from '@/lib/boosters';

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

// ── Players ──

export interface MyBoosterRow {
  id: string;
  kind: string;
  itemName: string;
  expiresAt: string;
  msLeft: number;
  summary: string;
}

/** Boosters running right now for the signed-in player. */
export async function getMyActiveBoosters(): Promise<MyBoosterRow[]> {
  const user = await sessionUser();
  const rows = await prisma.activeBooster.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: 'asc' },
  });
  const now = Date.now();
  return rows.map((r) => {
    const cfg = sanitizeBoosterConfig(r.config);
    return {
      id: r.id,
      kind: r.kind,
      itemName: r.itemName,
      expiresAt: r.expiresAt.toISOString(),
      msLeft: Math.max(0, r.expiresAt.getTime() - now),
      summary: cfg ? describeBooster(cfg) : r.itemName,
    };
  });
}

/**
 * Use a booster from the inventory. One copy is spent. Using the same kind
 * again while it runs adds the new time on top and keeps the stronger boost.
 */
export async function activateBooster(inventoryItemId: string) {
  const user = await sessionUser();
  const item = await prisma.inventoryItem.findFirst({ where: { id: inventoryItemId, userId: user.id } });
  if (!item) return { ok: false as const, error: 'Item not found' };
  const cfg = sanitizeBoosterConfig(item.cosmeticConfig);
  if (!cfg) return { ok: false as const, error: 'This item is not a booster' };

  // Spend one copy first; if nothing was spent, nothing is granted.
  if (item.quantity > 1) {
    const r = await prisma.inventoryItem.updateMany({
      where: { id: item.id, quantity: { gt: 1 } },
      data: { quantity: { decrement: 1 } },
    });
    if (r.count !== 1) return { ok: false as const, error: 'Already used' };
  } else {
    const r = await prisma.inventoryItem.deleteMany({ where: { id: item.id, quantity: 1 } });
    if (r.count !== 1) return { ok: false as const, error: 'Already used' };
  }

  const now = Date.now();
  const existing = await prisma.activeBooster.findFirst({
    where: { userId: user.id, kind: cfg.kind, expiresAt: { gt: new Date(now) } },
    orderBy: { expiresAt: 'desc' },
  });
  const addMs = cfg.durationMinutes * 60_000;
  let expiresAt: Date;
  if (existing) {
    const old = sanitizeBoosterConfig(existing.config);
    const keep: BoosterConfig = old && old.multiplier > cfg.multiplier ? old : cfg;
    expiresAt = new Date(existing.expiresAt.getTime() + addMs);
    await prisma.activeBooster.update({
      where: { id: existing.id },
      data: {
        expiresAt,
        itemName: item.itemName,
        config: keep as unknown as Prisma.InputJsonValue,
      },
    });
  } else {
    expiresAt = new Date(now + addMs);
    await prisma.activeBooster.create({
      data: {
        userId: user.id,
        kind: cfg.kind,
        itemName: item.itemName,
        config: cfg as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
    });
  }
  await prisma.notification
    .create({
      data: {
        userId: user.id,
        title: 'Booster on',
        body: `${describeBooster(cfg)} is running.`,
        type: 'store',
      },
    })
    .catch(() => undefined);
  return { ok: true as const, kind: cfg.kind, expiresAt: expiresAt.toISOString() };
}

export interface UserFlair {
  emote: (EmoteConfig & { name: string }) | null;
  spotlight: HighlightStyle | null;
}

/** What to show next to a player on a profile or hover card. */
export async function getUserFlair(userId: string): Promise<UserFlair> {
  const [row, spot] = await Promise.all([
    prisma.user
      .findUnique({ where: { id: userId }, select: { equippedEmoteItemName: true, equippedEmoteConfig: true } })
      .catch(() => null),
    loadHighlights([userId], 'spotlight'),
  ]);
  const cfg = sanitizeEmoteConfig(row?.equippedEmoteConfig);
  return {
    emote: cfg ? { ...cfg, name: row?.equippedEmoteItemName ?? '' } : null,
    spotlight: spot.get(userId) ?? null,
  };
}

/** Chat highlight styles for the authors on screen, by user id. */
export async function getChatStyles(userIds: string[]): Promise<Record<string, HighlightStyle>> {
  const ids = [...new Set(userIds)].slice(0, 200);
  const map = await loadHighlights(ids, 'chat_highlight');
  return Object.fromEntries(map);
}

export interface EmoteInfo extends EmoteConfig {
  sku: string;
  name: string;
}

/** Look emotes up by shortcode so chat can draw them. */
export async function getEmotesBySku(skus: string[]): Promise<Record<string, EmoteInfo>> {
  const list = [...new Set(skus)].slice(0, 60);
  if (!list.length) return {};
  const rows = await prisma.storeItem.findMany({
    where: { itemSku: { in: list }, cosmeticSlot: 'emote' },
    select: { itemSku: true, itemName: true, cosmeticConfig: true, imageUrl: true },
  });
  const out: Record<string, EmoteInfo> = {};
  for (const r of rows) {
    const raw = (r.cosmeticConfig && typeof r.cosmeticConfig === 'object' ? r.cosmeticConfig : {}) as Record<string, unknown>;
    const cfg = sanitizeEmoteConfig({ ...raw, imageUrl: raw.imageUrl || r.imageUrl || '' });
    if (cfg) out[r.itemSku] = { ...cfg, sku: r.itemSku, name: r.itemName };
  }
  return out;
}

/** Emotes the player owns, for the chat picker. */
export async function getMyEmotes(): Promise<EmoteInfo[]> {
  const user = await sessionUser();
  const items = await prisma.inventoryItem.findMany({ where: { userId: user.id, cosmeticSlot: 'emote' } });
  const fresh = await getEmotesBySku(items.map((i) => i.itemSku));
  return items
    .map((i) => {
      const live = fresh[i.itemSku];
      if (live) return live;
      const cfg = sanitizeEmoteConfig(i.cosmeticConfig);
      return cfg ? { ...cfg, sku: i.itemSku, name: i.itemName } : null;
    })
    .filter((e): e is EmoteInfo => !!e);
}

/** Names of the emotes in a message that the sender does not own. */
export async function missingEmotes(userId: string, body: string): Promise<string[]> {
  const skus = emoteSkusIn(body);
  if (!skus.length) return [];
  const known = await prisma.storeItem.findMany({
    where: { itemSku: { in: skus }, cosmeticSlot: 'emote' },
    select: { itemSku: true },
  });
  const real = known.map((k) => k.itemSku);
  if (!real.length) return [];
  const owned = await prisma.inventoryItem.findMany({
    where: { userId, itemSku: { in: real } },
    select: { itemSku: true },
  });
  const have = new Set(owned.map((o) => o.itemSku));
  return real.filter((s) => !have.has(s));
}

// ── Admin ──

export interface AdminBoosterEmoteRow {
  id: string;
  kind: 'booster' | 'emote';
  sku: string;
  name: string;
  vpPrice: number;
  imageUrl: string | null;
  isAvailable: boolean;
  caseOnly: boolean;
  purchaseCount: number;
  config: BoosterConfig | EmoteConfig;
}

function rowKind(r: { cosmeticSlot: string | null; itemCategory: string }): 'booster' | 'emote' | null {
  if (r.cosmeticSlot === 'emote' || r.itemCategory.toLowerCase().includes('emote')) return 'emote';
  if (r.itemCategory.toLowerCase().includes('boost')) return 'booster';
  return null;
}

export async function adminListBoosterEmoteItems(): Promise<AdminBoosterEmoteRow[]> {
  await staffUser();
  const rows = await prisma.storeItem.findMany({ orderBy: { createdAt: 'asc' } });
  const out: AdminBoosterEmoteRow[] = [];
  for (const r of rows) {
    const kind = rowKind(r);
    if (!kind) continue;
    const config =
      kind === 'booster'
        ? sanitizeBoosterConfig(r.cosmeticConfig)
        : sanitizeEmoteConfig({ ...((r.cosmeticConfig as object) ?? {}), imageUrl: (r.cosmeticConfig as { imageUrl?: string } | null)?.imageUrl || r.imageUrl || '' });
    if (!config) continue;
    out.push({
      id: r.id,
      kind,
      sku: r.itemSku,
      name: r.itemName,
      vpPrice: r.vpPrice,
      imageUrl: r.imageUrl,
      isAvailable: r.isAvailable,
      caseOnly: r.caseOnly,
      purchaseCount: r.purchaseCount,
      config,
    });
  }
  return out;
}

function skuFrom(name: string, prefix: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `${prefix}_${slug || Date.now().toString(36)}`;
}

export interface SaveBoosterEmoteInput {
  id?: string;
  kind: 'booster' | 'emote';
  name: string;
  /** Emotes: shortcode (a-z, 0-9, _). Left alone for existing items. */
  sku?: string;
  vpPrice: number;
  imageUrl?: string | null;
  isAvailable: boolean;
  config: unknown;
}

/** Create or update a booster / emote shop item. */
export async function adminSaveBoosterEmoteItem(input: SaveBoosterEmoteInput) {
  await staffUser();
  const name = input.name.trim().slice(0, 60);
  if (!name) return { ok: false as const, error: 'Give it a name' };
  const price = Math.max(0, Math.min(1_000_000, Math.round(input.vpPrice || 0)));
  let config: BoosterConfig | EmoteConfig | null;
  if (input.kind === 'booster') {
    config = sanitizeBoosterConfig(input.config);
    if (!config) return { ok: false as const, error: 'Pick a booster type' };
  } else {
    config = sanitizeEmoteConfig(input.config);
    if (!config) return { ok: false as const, error: 'An emote needs an emoji or an image' };
  }
  const imageUrl = typeof input.imageUrl === 'string' && input.imageUrl.trim() ? input.imageUrl.trim().slice(0, 500) : null;
  const common = {
    itemName: name,
    vpPrice: price,
    imageUrl,
    isAvailable: input.isAvailable,
    cosmeticConfig: config as unknown as Prisma.InputJsonValue,
  };

  if (input.id) {
    const existing = await prisma.storeItem.findUnique({ where: { id: input.id } });
    if (!existing || !rowKind(existing)) return { ok: false as const, error: 'Item not found' };
    const item = await prisma.storeItem.update({ where: { id: input.id }, data: common });
    await writeAuditLog({
      action: 'booster_item_update',
      targetUsername: item.itemSku,
      detail: `${input.kind} ${item.itemName}`,
    }).catch(() => undefined);
    return { ok: true as const, id: item.id };
  }

  const wanted =
    input.kind === 'emote' && input.sku && /^[a-z0-9_]{2,40}$/.test(input.sku.trim())
      ? input.sku.trim()
      : skuFrom(name, input.kind === 'emote' ? 'emote' : 'booster');
  const taken = await prisma.storeItem.findUnique({ where: { itemSku: wanted } });
  if (taken) return { ok: false as const, error: `Shortcode ${wanted} is already used` };
  const item = await prisma.storeItem.create({
    data: {
      ...common,
      itemSku: wanted,
      itemCategory: input.kind === 'emote' ? 'Emotes' : 'Boosts',
      cosmeticSlot: input.kind === 'emote' ? 'emote' : null,
    },
  });
  await writeAuditLog({
    action: 'booster_item_create',
    targetUsername: item.itemSku,
    detail: `${input.kind} ${item.itemName}`,
  }).catch(() => undefined);
  return { ok: true as const, id: item.id };
}

export async function adminDeleteBoosterEmoteItem(id: string) {
  await staffUser();
  const existing = await prisma.storeItem.findUnique({ where: { id } });
  if (!existing || !rowKind(existing)) return { ok: false as const, error: 'Item not found' };
  await prisma.storeItem.delete({ where: { id } });
  return { ok: true as const };
}

/** Add the starter boosters and emotes that are not in the shop yet. Safe to run twice. */
export async function adminAddStarterBoostersEmotes() {
  await staffUser();
  let added = 0;
  for (const s of STARTER_ITEMS) {
    const there = await prisma.storeItem.findUnique({ where: { itemSku: s.sku } });
    if (there) continue;
    await prisma.storeItem.create({
      data: {
        itemSku: s.sku,
        itemName: s.name,
        itemCategory: s.category,
        vpPrice: s.vpPrice,
        cosmeticSlot: s.cosmeticSlot ?? null,
        cosmeticConfig: s.config as unknown as Prisma.InputJsonValue,
        isAvailable: s.available ?? false,
      },
    });
    added += 1;
  }
  return { ok: true as const, added };
}

/** Give a booster or emote to one player (support / rewards). */
export async function adminGrantBoosterEmote(usernameOrId: string, itemId: string) {
  await staffUser();
  const item = await prisma.storeItem.findUnique({ where: { id: itemId } });
  if (!item || !rowKind(item)) return { ok: false as const, error: 'Item not found' };
  const q = usernameOrId.trim();
  const target = await prisma.user.findFirst({
    where: { OR: [{ username: { equals: q, mode: 'insensitive' } }, ...(/^[a-f0-9]{24}$/i.test(q) ? [{ id: q }] : [])] },
  });
  if (!target) return { ok: false as const, error: 'Player not found' };
  const existing = await prisma.inventoryItem.findFirst({ where: { userId: target.id, itemSku: item.itemSku } });
  if (existing) {
    await prisma.inventoryItem.update({ where: { id: existing.id }, data: { quantity: { increment: 1 } } });
  } else {
    await prisma.inventoryItem.create({
      data: {
        userId: target.id,
        itemSku: item.itemSku,
        itemName: item.itemName,
        itemCategory: item.itemCategory,
        cosmeticSlot: item.cosmeticSlot ?? null,
        cosmeticConfig: item.cosmeticConfig ?? undefined,
        imageUrl: item.imageUrl ?? null,
        vpValue: 0,
      },
    });
  }
  await writeAuditLog({
    action: 'booster_item_grant',
    targetUsername: target.username,
    detail: item.itemName,
  }).catch(() => undefined);
  return { ok: true as const, username: target.username };
}

export async function getBoosterKindLabels() {
  return Object.values(BOOSTER_KIND_META).map((m) => ({ kind: m.kind, label: m.label }));
}

export async function activeBoostersFor(userId: string) {
  return loadActiveBoosters(userId);
}
