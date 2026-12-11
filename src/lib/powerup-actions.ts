'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { isAdminRole } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { isListedInShop, type PowerupDef } from '@shared/powerups';
import {
  deletePowerupDef,
  equipPowerupForUser,
  getPowerupInventory,
  loadAllPowerupDefs,
  purchasePowerupForUser,
  unequipPowerupForUser,
  upsertPowerupDef,
  type PowerupInventory,
} from '@/lib/powerup-store';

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

/** Powers currently on sale, for the shop grid. */
export async function getShopPowerups(): Promise<PowerupDef[]> {
  const defs = await loadAllPowerupDefs();
  return defs.filter((d) => isListedInShop(d));
}

/** Every definition (for the inventory to label what players own, even if unlisted). */
export async function getAllPowerupDefsPublic(): Promise<PowerupDef[]> {
  return loadAllPowerupDefs();
}

export async function getMyPowerups(): Promise<{ defs: PowerupDef[]; inventory: PowerupInventory }> {
  const user = await sessionUser();
  const [defs, inventory] = await Promise.all([loadAllPowerupDefs(), getPowerupInventory(user.id)]);
  return { defs, inventory };
}

export async function buyPowerup(slug: string, qty = 1) {
  const user = await sessionUser();
  return purchasePowerupForUser(user.id, String(slug), Number(qty));
}

export async function equipPowerup(slug: string, slot: number | null) {
  const user = await sessionUser();
  return equipPowerupForUser(user.id, String(slug), slot);
}

export async function unequipPowerup(slug: string) {
  const user = await sessionUser();
  return unequipPowerupForUser(user.id, String(slug));
}

// ---- admin ----------------------------------------------------------------

export async function adminListPowerups(): Promise<PowerupDef[]> {
  await staffUser();
  return loadAllPowerupDefs();
}

export async function adminSavePowerup(def: PowerupDef): Promise<PowerupDef> {
  const staff = await staffUser();
  const saved = await upsertPowerupDef(def);
  await writeAuditLog({
    actorId: staff.id,
    actorUsername: staff.username,
    action: 'powerup_save',
    detail: `${saved.slug} · ${saved.effect} · ${saved.vpPrice} VP · ${saved.listedInShop ? 'listed' : 'unlisted'}`,
  }).catch(() => undefined);
  return saved;
}

export async function adminDeletePowerup(slug: string) {
  const staff = await staffUser();
  const res = await deletePowerupDef(String(slug));
  if (res.ok) {
    await writeAuditLog({
      actorId: staff.id,
      actorUsername: staff.username,
      action: 'powerup_delete',
      detail: slug,
    }).catch(() => undefined);
  }
  return res;
}
