import { prisma } from '@/lib/prisma';
import { parseRankConfig, type RankTierDef } from '@/lib/rank-config';

/** Rank tiers as edited in Admin → Ranks (built-in defaults when unset). Server only. */
export async function loadRankTiers(): Promise<RankTierDef[]> {
  try {
    const settings = await prisma.siteSettings.findUnique({
      where: { singletonKey: 'default' },
    });
    return parseRankConfig((settings as { rankConfigJson?: string } | null)?.rankConfigJson ?? '{}').tiers;
  } catch {
    return parseRankConfig('{}').tiers;
  }
}
