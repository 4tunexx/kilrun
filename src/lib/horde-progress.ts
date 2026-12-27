import { prisma } from '@/lib/prisma';
import { hordeRecord, hordeRecordValue } from '@/lib/horde-record';

/** The highest Horde level (boss) this player has cleared. */
export async function highestHordeLevel(userId: string): Promise<number> {
  const rows = await prisma.matchResult.findMany({ where: { userId, mode: 'horde' }, select: { stats: true } });
  return hordeRecordValue(hordeRecord(rows.map((r) => r.stats)), 'boss_highest');
}
