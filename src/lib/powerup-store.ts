/**
 * Database side of the shop power-ups (see shared/powerups.ts). Plain module,
 * not a server-action file, so API routes and server actions share it.
 */
import { prisma } from '@/lib/prisma';
import {
  DEFAULT_POWERUPS,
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
import { afterUse, checkPurchase, planEquip, stackCapFor, type OwnedEntry } from '@/lib/powerup-rules';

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
  owned: Array<OwnedEntry & { acquiredAt: string }>;
  active: Array<{ slug: string; startedAt: string; expiresAt: string }>;
}

export async function getPowerupInventory(userId: string): Promise<PowerupInventory> {
  const now = new Date();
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
  const [user, row] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { vpCurrency: true } }),
    prisma.userPowerup.findUnique({ where: { userId_slug: { userId, slug } } }),
  ]);
  if (!user) return { ok: false as const, error: 'User not found' };
  const check = checkPurchase({ def, owned: row?.quantity ?? 0, qty, vp: user.vpCurrency });
  if (!check.ok || !def) return { ok: false as const, error: check.ok ? 'Unavailable' : check.error };

  if (check.total > 0) {
    const paid = await prisma.user.updateMany({
      where: { id: userId, vpCurrency: { gte: check.total } },
      data: { vpCurrency: { decrement: check.total } },
    });
    if (paid.count === 0) return { ok: false as const, error: 'Not enough VP' };
  }

  const cap = stackCapFor(def);
  try {
    const saved = await prisma.userPowerup.upsert({
      where: { userId_slug: { userId, slug } },
      create: { userId, slug, quantity: check.qty },
      update: { quantity: { increment: check.qty } },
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
