'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { highestHordeLevel } from '@/lib/horde-progress';

/** How far the signed-in player has got, for checkpoint starts. */
export async function getMyHordeLevel(): Promise<number> {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  const user = steamId ? await prisma.user.findUnique({ where: { steamId }, select: { id: true } }) : null;
  return user ? highestHordeLevel(user.id) : 0;
}
