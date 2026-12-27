'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { isAdminRole } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { loadHordeSkins, type HordeSkin } from '@/lib/horde-skins';
import { parseHordeConfig, type HordeConfig } from '@shared/horde-config';

async function requireAdmin() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned || !isAdminRole(user.role)) throw new Error('Admin only');
  return user;
}

export async function getHordeConfig(): Promise<HordeConfig> {
  const row = await prisma.siteSettings.findUnique({
    where: { singletonKey: 'default' },
    select: { hordeConfigJson: true },
  });
  return parseHordeConfig(row?.hordeConfigJson);
}

export async function listHordeSkins(): Promise<HordeSkin[]> {
  await requireAdmin();
  return loadHordeSkins();
}

export async function saveHordeConfig(config: HordeConfig): Promise<HordeConfig> {
  const admin = await requireAdmin();
  const clean = parseHordeConfig(config);
  const hordeConfigJson = JSON.stringify(clean);
  await prisma.siteSettings.upsert({
    where: { singletonKey: 'default' },
    create: { singletonKey: 'default', hordeConfigJson },
    update: { hordeConfigJson },
  });
  await writeAuditLog({
    actorId: admin.id,
    actorUsername: admin.username,
    action: 'horde.config.save',
    detail: 'Horde Mode settings',
  });
  return clean;
}
