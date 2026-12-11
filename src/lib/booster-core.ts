/**
 * Server helpers for boosters: which are running for a player, and by how
 * much they multiply a reward. Kept apart from the 'use server' actions so
 * reward code can call it directly. Never throws: a booster problem must not
 * stop a player being paid.
 */
import { prisma } from '@/lib/prisma';
import {
  highlightFor,
  isBoosterActive,
  multiplierFor,
  type ActiveBoosterLike,
  type BoosterKind,
  type HighlightStyle,
} from '@/lib/boosters';

export async function loadActiveBoosters(userId: string): Promise<ActiveBoosterLike[]> {
  try {
    const rows = await prisma.activeBooster.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
    });
    return rows.filter((r) => isBoosterActive(r, Date.now()));
  } catch {
    return [];
  }
}

export async function boosterMultiplier(userId: string, kind: BoosterKind): Promise<number> {
  const active = await loadActiveBoosters(userId);
  return multiplierFor(active, kind, Date.now());
}

/** A reward after the player's booster, rounded and never smaller than the base. */
export async function boosted(userId: string, base: number, kind: BoosterKind): Promise<number> {
  if (!(base > 0)) return base;
  const mult = await boosterMultiplier(userId, kind);
  return mult > 1 ? Math.max(base, Math.round(base * mult)) : base;
}

/** Active chat highlight / spotlight styles for a batch of players. */
export async function loadHighlights(
  userIds: string[],
  kind: 'chat_highlight' | 'spotlight'
): Promise<Map<string, HighlightStyle>> {
  const out = new Map<string, HighlightStyle>();
  if (!userIds.length) return out;
  try {
    const rows = await prisma.activeBooster.findMany({
      where: { userId: { in: userIds }, kind, expiresAt: { gt: new Date() } },
    });
    const byUser = new Map<string, ActiveBoosterLike[]>();
    for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
    for (const [id, list] of byUser) {
      const style = highlightFor(list, kind, Date.now());
      if (style) out.set(id, style);
    }
  } catch {
    /* leave empty */
  }
  return out;
}
