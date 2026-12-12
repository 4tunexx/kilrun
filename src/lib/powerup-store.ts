/**
 * Database side of the shop power-ups (see shared/powerups.ts). Plain module,
 * not a server-action file, so API routes and server actions share it.
 */
import { prisma } from '@/lib/prisma';
import { isVipActive } from '@/lib/vip';
import { syncVipPerkPowerups } from '@/lib/vip-perks';
import {
  DEFAULT_POWERUPS,
  computeGrantExpiry,
  grantAlreadyExpired,
  isExpired,
  POWERUP_TRAIL_SLOT,
  clampPowerupDef,
  getPowerupDef,
  powerupKind,
  setPowerupDefs,
  type ActivePowerup,
  type PowerupDef,
  type PowerupEffect,
  type PowerupParams,
} from '@shared/powerups';
import {
  afterUse,
  checkPurchase,
  effectiveExpiry,
  planEquip,
  stackCapFor,
  type OwnedEntry,
} from '@/lib/powerup-rules';

type DefRow = {
  slug: string;
  name: string;
  icon: string;
  description: string;
  effect: string;
  params: unknown;
  durationMs: number;
  cooldownMs: number;
  vpPrice: number;
  stackLimit: number;
  rarity: string;
  activation: string;
  listedInShop: boolean;
  listFrom: Date | null;
  listUntil: Date | null;
  sortOrder: number;
  availability: string | null;
  grantDays: number | null;
  fixedExpiry: Date | null;
};

export function rowToDef(row: DefRow): PowerupDef {
  return clampPowerupDef({
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    description: row.description,
    effect: row.effect as PowerupEffect,
    params: (row.params ?? {}) as PowerupParams,
    durationMs: row.durationMs,
    cooldownMs: row.cooldownMs,
    vpPrice: row.vpPrice,
    stackLimit: row.stackLimit,
    rarity: row.rarity as PowerupDef['rarity'],
    activation: row.activation as PowerupDef['activation'],
    listedInShop: row.listedInShop,
    listFrom: row.listFrom ? row.listFrom.toISOString() : null,
    listUntil: row.listUntil ? row.listUntil.toISOString() : null,
    sortOrder: row.sortOrder,
    availability: (row.availability ?? 'shop') as PowerupDef['availability'],
    grantDays: row.grantDays ?? 0,
    fixedExpiry: row.fixedExpiry ? row.fixedExpiry.toISOString() : null,
  });
}

function defToData(def: PowerupDef) {
  return {
    name: def.name,
    icon: def.icon,
    description: def.description,
    effect: def.effect,
    params: def.params as object,
    durationMs: def.durationMs,
    cooldownMs: def.cooldownMs,
    vpPrice: def.vpPrice,
    stackLimit: def.stackLimit,
    rarity: def.rarity,
    activation: def.activation,
    listedInShop: def.listedInShop,
    listFrom: def.listFrom ? new Date(def.listFrom) : null,
    listUntil: def.listUntil ? new Date(def.listUntil) : null,
    sortOrder: def.sortOrder,
    availability: def.availability,
    grantDays: def.grantDays,
    fixedExpiry: def.fixedExpiry ? new Date(def.fixedExpiry) : null,
  };
}

let seeding: Promise<void> | null = null;

/** First read on an empty collection plants the launch roster. */
async function ensureSeeded(): Promise<void> {
  if (!seeding) {
    seeding = (async () => {
      if ((await prisma.powerupDef.count()) > 0) return;
      for (const def of DEFAULT_POWERUPS) {
        // A parallel first read may have planted it already (unique slug).
        await prisma.powerupDef.create({ data: { slug: def.slug, ...defToData(def) } }).catch(() => undefined);
      }
    })().catch((err) => {
      seeding = null;
      throw err;
    });
  }
  return seeding;
}

/** Every definition (listed or not), ordered. Also refreshes the shared registry. */
export async function loadAllPowerupDefs(): Promise<PowerupDef[]> {
  await ensureSeeded();
  const rows = await prisma.powerupDef.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  const defs = rows.map(rowToDef);
  setPowerupDefs(defs);
  return defs;
}

export async function loadPowerupDef(slug: string): Promise<PowerupDef | undefined> {
  const row = await prisma.powerupDef.findUnique({ where: { slug } });
  return row ? rowToDef(row) : undefined;
}

export interface PowerupInventory {
  owned: Array<OwnedEntry & { acquiredAt: string; expiresAt: number | null; source: string }>;
  active: Array<{ slug: string; startedAt: string; expiresAt: string }>;
}

/**
 * Drop this player's expired copies (and with them their slots). Expiry is a
 * server timestamp, so the client never decides it; a definition whose fixed
 * date was moved earlier also ends the copies that were granted before.
 */
async function purgeExpired(userId: string, nowMs: number): Promise<void> {
  await prisma.userPowerup.deleteMany({ where: { userId, expiresAt: { lte: new Date(nowMs) } } });
  const rows = await prisma.userPowerup.findMany({ where: { userId }, select: { id: true, slug: true } });
  if (!rows.length) return;
  const defs = new Map((await loadAllPowerupDefs()).map((d) => [d.slug, d]));
  const dead = rows
    .filter((r) => {
      const fixed = defs.get(r.slug)?.fixedExpiry;
      return fixed != null && Date.parse(fixed) <= nowMs;
    })
    .map((r) => r.id);
  if (dead.length) await prisma.userPowerup.deleteMany({ where: { id: { in: dead } } });
}

export async function getPowerupInventory(userId: string, nowMs = Date.now()): Promise<PowerupInventory> {
  const now = new Date(nowMs);
  await purgeExpired(userId, nowMs);
  try {
    const vu = await prisma.user.findUnique({ where: { id: userId }, select: { isVip: true, role: true, vipExpiresAt: true } });
    if (vu) await syncVipPerkPowerups(userId, vu, await loadAllPowerupDefs());
  } catch {
    /* perk sync is best-effort; never block the inventory */
  }
  const [owned, active] = await Promise.all([
    prisma.userPowerup.findMany({ where: { userId }, orderBy: { acquiredAt: 'asc' } }),
    prisma.activePowerup.findMany({ where: { userId, expiresAt: { gt: now } } }),
  ]);
  return {
    owned: owned.map((o) => ({
      slug: o.slug,
      quantity: o.quantity,
      slot: o.slot,
      acquiredAt: o.acquiredAt.toISOString(),
      expiresAt: o.expiresAt ? o.expiresAt.getTime() : null,
      source: o.source ?? 'shop',
    })),
    active: active.map((a) => ({
      slug: a.slug,
      startedAt: a.startedAt.toISOString(),
      expiresAt: a.expiresAt.toISOString(),
    })),
  };
}

export async function purchasePowerupForUser(userId: string, slug: string, qty: number) {
  const defs = await loadAllPowerupDefs();
  const def = defs.find((d) => d.slug === slug);
  const nowMs = Date.now();
  await purgeExpired(userId, nowMs);
  const [user, row] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { vpCurrency: true, isVip: true, role: true, vipExpiresAt: true },
    }),
    prisma.userPowerup.findUnique({ where: { userId_slug: { userId, slug } } }),
  ]);
  if (!user) return { ok: false as const, error: 'User not found' };
  const check = checkPurchase({
    def,
    owned: row?.quantity ?? 0,
    qty,
    vp: user.vpCurrency,
    isVip: isVipActive(user, nowMs),
    now: nowMs,
  });
  if (!check.ok || !def) return { ok: false as const, error: check.ok ? 'Unavailable' : check.error };

  if (check.total > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: userId, vpCurrency: { gte: check.total } },
      data: { vpCurrency: { decrement: check.total } },
    });
    if (paid.count === 0) return { ok: false as const, error: 'Not enough VP' };
  }

  const cap = stackCapFor(def);
  const expMs = computeGrantExpiry(def, nowMs);
  const expiresAt = expMs == null ? null : new Date(expMs);
  try {
    const saved = await prisma.userPowerup.upsert({
      where: { userId_slug: { userId, slug } },
      create: { userId, slug, quantity: check.qty, expiresAt, source: 'shop' },
      update: { quantity: { increment: check.qty }, expiresAt },
    });
    if (saved.quantity > cap) {
      // A parallel purchase slipped past the check: undo this one.
      await prisma.userPowerup.update({ where: { id: saved.id }, data: { quantity: { decrement: check.qty } } });
      throw new Error(`You can only hold x${cap}`);
    }
    await prisma.purchase.create({
      data: { userId, itemSku: `powerup:${slug}`, itemName: def.name, vpSpent: check.total },
    });
    return { ok: true as const, quantity: saved.quantity, spent: check.total };
  } catch (err) {
    if (check.total > 0) {
      await prisma.user
        .update({ where: { id: userId }, data: { vpCurrency: { increment: check.total } } })
        .catch(() => undefined);
    }
    return { ok: false as const, error: err instanceof Error ? err.message : 'Purchase failed' };
  }
}

export async function equipPowerupForUser(userId: string, slug: string, slot: number | null) {
  const defs = await loadAllPowerupDefs();
  const def = defs.find((d) => d.slug === slug);
  await purgeExpired(userId, Date.now());
  const owned = await prisma.userPowerup.findMany({ where: { userId } });
  const plan = planEquip(
    owned.map((o) => ({ slug: o.slug, quantity: o.quantity, slot: o.slot })),
    def,
    slot
  );
  if (!plan.ok) return plan;
  if (plan.displaced) {
    await prisma.userPowerup.updateMany({ where: { userId, slug: plan.displaced }, data: { slot: null } });
  }
  await prisma.userPowerup.updateMany({ where: { userId, slug }, data: { slot: plan.slot } });
  return { ok: true as const, slot: plan.slot };
}

export async function unequipPowerupForUser(userId: string, slug: string) {
  await prisma.userPowerup.updateMany({ where: { userId, slug }, data: { slot: null } });
  return { ok: true as const };
}

export interface UseResult {
  ok: boolean;
  error?: string;
  slug?: string;
  remaining?: number;
  /** Timed buffs: epoch ms the buff ends (wall clock). */
  expiresAt?: number;
}

/**
 * Spend one equipped copy. Instants just consume; timed buffs also start (or
 * refuse, if already running) their wall-clock timer. Trails are never used.
 */
export async function spendPowerupForUser(userId: string, slug: string, now = Date.now()): Promise<UseResult> {
  const def = getPowerupDef(slug) ?? (await loadPowerupDef(slug));
  if (!def) return { ok: false, error: 'Unknown power' };
  if (powerupKind(def) === 'cosmetic') return { ok: false, error: 'Trails are not consumed' };
  const row = await prisma.userPowerup.findUnique({ where: { userId_slug: { userId, slug } } });
  if (!row || row.quantity < 1 || row.slot == null || row.slot >= POWERUP_TRAIL_SLOT) {
    return { ok: false, error: 'Not equipped' };
  }
  if (isExpired(effectiveExpiry(row.expiresAt ? row.expiresAt.getTime() : null, def), now)) {
    await prisma.userPowerup.deleteMany({ where: { id: row.id } });
    return { ok: false, error: 'This power has expired' };
  }
  const kind = powerupKind(def);
  if (kind === 'timed') {
    const running = await prisma.activePowerup.findUnique({ where: { userId_slug: { userId, slug } } });
    if (running && running.expiresAt.getTime() > now) return { ok: false, error: 'Already active' };
  }

  // Claim the copy; the where-clause makes a double press spend only one.
  const claimed = await prisma.userPowerup.updateMany({
    where: { id: row.id, quantity: row.quantity },
    data: { quantity: afterUse(row.quantity) },
  });
  if (claimed.count === 0) return { ok: false, error: 'Try again' };
  const remaining = afterUse(row.quantity);
  if (remaining === 0) await prisma.userPowerup.deleteMany({ where: { id: row.id, quantity: 0 } });

  let expiresAt: number | undefined;
  if (kind === 'timed') {
    expiresAt = now + def.durationMs;
    await prisma.activePowerup.upsert({
      where: { userId_slug: { userId, slug } },
      create: { userId, slug, startedAt: new Date(now), expiresAt: new Date(expiresAt) },
      update: { startedAt: new Date(now), expiresAt: new Date(expiresAt) },
    });
  }
  return { ok: true, slug, remaining, expiresAt };
}

export async function getActivePowerups(userId: string, now = Date.now()): Promise<ActivePowerup[]> {
  const rows = await prisma.activePowerup.findMany({ where: { userId, expiresAt: { gt: new Date(now) } } });
  return rows.map((r) => ({ slug: r.slug, expiresAt: r.expiresAt.getTime() }));
}

// ---- admin -----------------------------------------------------------------

export async function upsertPowerupDef(input: PowerupDef): Promise<PowerupDef> {
  const def = clampPowerupDef(input);
  if (!def.slug) throw new Error('Slug is required');
  if (!def.name) throw new Error('Name is required');
  await ensureSeeded();
  const row = await prisma.powerupDef.upsert({
    where: { slug: def.slug },
    create: { slug: def.slug, ...defToData(def) },
    update: defToData(def),
  });
  return rowToDef(row);
}

export async function deletePowerupDef(slug: string): Promise<{ ok: boolean; error?: string }> {
  const owners = await prisma.userPowerup.count({ where: { slug } });
  if (owners > 0) {
    return { ok: false, error: `${owners} players own this — unlist it instead of deleting` };
  }
  await prisma.powerupDef.deleteMany({ where: { slug } });
  await prisma.activePowerup.deleteMany({ where: { slug } });
  return { ok: true };
}

// ---- awards ----------------------------------------------------------------

export interface AwardResult {
  ok: boolean;
  error?: string;
  /** Players who received the power. */
  granted: number;
  /** Players who already held the maximum (their expiry was refreshed instead). */
  alreadyHeld: number;
  /** Total players matched. */
  matched: number;
}

export type AwardTarget = { kind: 'user'; query: string } | { kind: 'allVips' };

async function findAwardUsers(target: AwardTarget, nowMs: number): Promise<Array<{ id: string }>> {
  if (target.kind === 'allVips') {
    const vips = await prisma.user.findMany({
      where: { isBanned: false, OR: [{ isVip: true }, { role: 'vip' }] },
      select: { id: true, isVip: true, role: true, vipExpiresAt: true },
    });
    return vips.filter((u) => isVipActive(u, nowMs)).map((u) => ({ id: u.id }));
  }
  const q = target.query.trim();
  if (!q) return [];
  const byId = /^[0-9a-f]{24}$/i.test(q) ? [{ id: q }] : [];
  const user = await prisma.user.findFirst({
    where: { OR: [...byId, { steamId: q }, { username: { equals: q, mode: 'insensitive' } }] },
    select: { id: true },
  });
  return user ? [{ id: user.id }] : [];
}

/**
 * Staff award: gives one copy of a power or trail to a player, or to every
 * active VIP. `days` overrides the definition's own duration; the fixed date
 * on the definition still caps it. A player already at the stack cap keeps
 * their copies and only has the expiry refreshed.
 */
export async function awardPowerup(
  slug: string,
  target: AwardTarget,
  days?: number | null,
  nowMs = Date.now()
): Promise<AwardResult> {
  const fail = (error: string): AwardResult => ({ ok: false, error, granted: 0, alreadyHeld: 0, matched: 0 });
  const defs = await loadAllPowerupDefs();
  const def = defs.find((d) => d.slug === slug);
  if (!def) return fail('Unknown power');
  const safeDays = days != null && Number.isFinite(days) ? Math.min(3650, Math.max(0, Math.round(days))) : null;
  if (grantAlreadyExpired(def, nowMs, safeDays)) return fail('Its fixed expiry date has already passed');
  const users = await findAwardUsers(target, nowMs);
  if (!users.length) return fail(target.kind === 'allVips' ? 'No active VIPs found' : 'Player not found');

  const expMs = computeGrantExpiry(def, nowMs, safeDays);
  const expiresAt = expMs == null ? null : new Date(expMs);
  const cap = stackCapFor(def);
  let granted = 0;
  let alreadyHeld = 0;
  for (const u of users) {
    const row = await prisma.userPowerup.findUnique({ where: { userId_slug: { userId: u.id, slug } } });
    if (row && row.quantity >= cap) {
      await prisma.userPowerup.update({ where: { id: row.id }, data: { expiresAt } });
      alreadyHeld += 1;
      continue;
    }
    await prisma.userPowerup.upsert({
      where: { userId_slug: { userId: u.id, slug } },
      create: { userId: u.id, slug, quantity: 1, expiresAt, source: 'award' },
      update: { quantity: { increment: 1 }, expiresAt },
    });
    granted += 1;
  }
  return { ok: true, granted, alreadyHeld, matched: users.length };
}
