'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { canAccessAdmin } from '@/lib/roles';

async function requireStaff() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned || !canAccessAdmin(user.role)) throw new Error('Forbidden');
  return user;
}

export type InsightDay = {
  /** YYYY-MM-DD (UTC). */
  date: string;
  signups: number;
  matches: number;
  purchases: number;
  vpSpent: number;
  vpEarned: number;
  chat: number;
  tickets: number;
  forum: number;
  caseOpens: number;
};

export type InsightPeople = { id: string; username: string; avatarUrl: string };

export type AdminInsights = {
  rangeDays: number;
  generatedAt: string;
  days: InsightDay[];
  /** Totals for the window and for the equal window before it, to show change. */
  current: Omit<InsightDay, 'date'>;
  previous: Omit<InsightDay, 'date'>;
  activeNow: number;
  active24h: number;
  active7d: number;
  modes: Array<{ mode: string; matches: number; wins: number; vpEarned: number; xpEarned: number }>;
  ranks: Array<{ rank: string; count: number }>;
  roles: Array<{ role: string; count: number }>;
  ticketCategories: Array<{ category: string; count: number }>;
  caseRarities: Array<{ rarity: string; count: number }>;
  topPlayers: Array<InsightPeople & { kp: number; xp: number; rank: string }>;
  topItems: Array<{ name: string; count: number; vp: number }>;
  topSpenders: Array<InsightPeople & { vp: number; count: number }>;
  recentSignups: Array<InsightPeople & { createdAt: string }>;
  recentPurchases: Array<InsightPeople & { item: string; vp: number; createdAt: string }>;
  recentMatches: Array<InsightPeople & { mode: string; outcome: string; xp: number; vp: number; playedAt: string }>;
  clans: { total: number; members: number };
  hourly: number[];
};

const DAY = 86_400_000;
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const WIN = /win|victory|won|survive|escape/i;

async function safe<T>(p: PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

function emptyDay(): Omit<InsightDay, 'date'> {
  return { signups: 0, matches: 0, purchases: 0, vpSpent: 0, vpEarned: 0, chat: 0, tickets: 0, forum: 0, caseOpens: 0 };
}

function tally<T extends string>(items: T[]): Array<[T, number]> {
  const m = new Map<T, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** Staff dashboard analytics: daily series for the window (and the one before it), breakdowns and leaderboards. */
export async function adminGetDashboardInsights(rangeDaysInput = 14): Promise<AdminInsights> {
  await requireStaff();
  const rangeDays = [7, 14, 30].includes(rangeDaysInput) ? rangeDaysInput : 14;
  const now = new Date();
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);
  const start = new Date(end.getTime() - rangeDays * DAY + 1);
  const prevStart = new Date(start.getTime() - rangeDays * DAY);
  const since = { gte: prevStart };
  const CAP = 20000;

  const [
    users,
    matches,
    purchases,
    chat,
    tickets,
    forum,
    caseLogs,
    ranks,
    roles,
    topPlayers,
    clanCount,
    clanMembers,
    activeNow,
    active24h,
    active7d,
    recentSignups,
    recentPurchases,
    recentMatches,
  ] = await Promise.all([
    safe(prisma.user.findMany({ where: { createdAt: since }, select: { createdAt: true }, take: CAP }), []),
    safe(
      prisma.matchResult.findMany({
        where: { playedAt: since },
        select: { playedAt: true, mode: true, outcome: true, vpEarned: true, xpEarned: true },
        take: CAP,
      }),
      []
    ),
    safe(
      prisma.purchase.findMany({
        where: { createdAt: since },
        select: { createdAt: true, vpSpent: true, itemName: true, userId: true },
        take: CAP,
      }),
      []
    ),
    safe(prisma.globalChatMessage.findMany({ where: { createdAt: since }, select: { createdAt: true }, take: CAP }), []),
    safe(prisma.supportTicket.findMany({ where: { createdAt: since }, select: { createdAt: true, category: true }, take: CAP }), []),
    safe(prisma.forumPost.findMany({ where: { createdAt: since }, select: { createdAt: true }, take: CAP }), []),
    safe(prisma.caseOpenLog.findMany({ where: { openedAt: since }, select: { openedAt: true, wonRarity: true }, take: CAP }), []),
    safe(prisma.user.findMany({ select: { currentRank: true }, take: CAP }), []),
    safe(prisma.user.findMany({ select: { role: true }, take: CAP }), []),
    safe(
      prisma.user.findMany({
        orderBy: { kp: 'desc' },
        take: 8,
        select: { id: true, username: true, avatarUrl: true, kp: true, gameXp: true, currentRank: true },
      }),
      []
    ),
    safe(prisma.clan.count(), 0),
    safe(prisma.clanMember.count(), 0),
    safe(prisma.user.count({ where: { lastSeenAt: { gte: new Date(now.getTime() - 5 * 60_000) } } }), 0),
    safe(prisma.user.count({ where: { lastSeenAt: { gte: new Date(now.getTime() - DAY) } } }), 0),
    safe(prisma.user.count({ where: { lastSeenAt: { gte: new Date(now.getTime() - 7 * DAY) } } }), 0),
    safe(
      prisma.user.findMany({ orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, username: true, avatarUrl: true, createdAt: true } }),
      []
    ),
    safe(
      prisma.purchase.findMany({
        orderBy: { createdAt: 'desc' },
        take: 6,
        include: { user: { select: { id: true, username: true, avatarUrl: true } } },
      }),
      []
    ),
    safe(
      prisma.matchResult.findMany({
        orderBy: { playedAt: 'desc' },
        take: 6,
        include: { user: { select: { id: true, username: true, avatarUrl: true } } },
      }),
      []
    ),
  ]);

  const days: InsightDay[] = [];
  const index = new Map<string, InsightDay>();
  for (let i = 0; i < rangeDays; i++) {
    const d = new Date(start.getTime() + i * DAY);
    const row: InsightDay = { date: keyOf(d), ...emptyDay() };
    days.push(row);
    index.set(row.date, row);
  }
  const current = emptyDay();
  const previous = emptyDay();
  const hourly = new Array<number>(24).fill(0);

  const bump = (when: Date, field: keyof Omit<InsightDay, 'date'>, by = 1) => {
    if (when >= start) {
      const row = index.get(keyOf(when));
      if (row) row[field] += by;
      current[field] += by;
    } else {
      previous[field] += by;
    }
  };

  users.forEach((u) => bump(u.createdAt, 'signups'));
  chat.forEach((c) => bump(c.createdAt, 'chat'));
  tickets.forEach((t) => bump(t.createdAt, 'tickets'));
  forum.forEach((f) => bump(f.createdAt, 'forum'));
  caseLogs.forEach((c) => bump(c.openedAt, 'caseOpens'));
  purchases.forEach((p) => {
    bump(p.createdAt, 'purchases');
    bump(p.createdAt, 'vpSpent', p.vpSpent);
  });
  const modeMap = new Map<string, { matches: number; wins: number; vpEarned: number; xpEarned: number }>();
  matches.forEach((m) => {
    bump(m.playedAt, 'matches');
    bump(m.playedAt, 'vpEarned', m.vpEarned);
    if (m.playedAt >= start) {
      hourly[m.playedAt.getUTCHours()] += 1;
      const row = modeMap.get(m.mode) ?? { matches: 0, wins: 0, vpEarned: 0, xpEarned: 0 };
      row.matches += 1;
      if (WIN.test(m.outcome)) row.wins += 1;
      row.vpEarned += m.vpEarned;
      row.xpEarned += m.xpEarned;
      modeMap.set(m.mode, row);
    }
  });

  const windowPurchases = purchases.filter((p) => p.createdAt >= start);
  const itemMap = new Map<string, { count: number; vp: number }>();
  const spenderMap = new Map<string, { count: number; vp: number }>();
  for (const p of windowPurchases) {
    const it = itemMap.get(p.itemName) ?? { count: 0, vp: 0 };
    it.count += 1;
    it.vp += p.vpSpent;
    itemMap.set(p.itemName, it);
    const sp = spenderMap.get(String(p.userId)) ?? { count: 0, vp: 0 };
    sp.count += 1;
    sp.vp += p.vpSpent;
    spenderMap.set(String(p.userId), sp);
  }
  const topSpenderIds = [...spenderMap.entries()].sort((a, b) => b[1].vp - a[1].vp).slice(0, 5);
  const spenderUsers = topSpenderIds.length
    ? await safe(
        prisma.user.findMany({
          where: { id: { in: topSpenderIds.map(([id]) => id) } },
          select: { id: true, username: true, avatarUrl: true },
        }),
        []
      )
    : [];

  return {
    rangeDays,
    generatedAt: now.toISOString(),
    days,
    current,
    previous,
    activeNow,
    active24h,
    active7d,
    modes: [...modeMap.entries()]
      .map(([mode, v]) => ({ mode, ...v }))
      .sort((a, b) => b.matches - a.matches),
    ranks: tally(ranks.map((r) => r.currentRank || 'Unranked')).map(([rank, count]) => ({ rank, count })),
    roles: tally(roles.map((r) => r.role || 'player')).map(([role, count]) => ({ role, count })),
    ticketCategories: tally(tickets.filter((t) => t.createdAt >= start).map((t) => t.category || 'other')).map(
      ([category, count]) => ({ category, count })
    ),
    caseRarities: tally(caseLogs.filter((c) => c.openedAt >= start).map((c) => c.wonRarity || 'common')).map(
      ([rarity, count]) => ({ rarity, count })
    ),
    topPlayers: topPlayers.map((u) => ({
      id: u.id,
      username: u.username,
      avatarUrl: u.avatarUrl,
      kp: u.kp,
      xp: u.gameXp ?? 0,
      rank: u.currentRank,
    })),
    topItems: [...itemMap.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.count - a.count || b.vp - a.vp)
      .slice(0, 6),
    topSpenders: topSpenderIds.flatMap(([id, v]) => {
      const u = spenderUsers.find((x) => x.id === id);
      return u ? [{ id, username: u.username, avatarUrl: u.avatarUrl, vp: v.vp, count: v.count }] : [];
    }),
    recentSignups: recentSignups.map((u) => ({
      id: u.id,
      username: u.username,
      avatarUrl: u.avatarUrl,
      createdAt: u.createdAt.toISOString(),
    })),
    recentPurchases: recentPurchases.map((p) => ({
      id: p.user?.id ?? String(p.userId),
      username: p.user?.username ?? 'Unknown',
      avatarUrl: p.user?.avatarUrl ?? '',
      item: p.itemName,
      vp: p.vpSpent,
      createdAt: p.createdAt.toISOString(),
    })),
    recentMatches: recentMatches.map((m) => ({
      id: m.user?.id ?? String(m.userId),
      username: m.user?.username ?? 'Unknown',
      avatarUrl: m.user?.avatarUrl ?? '',
      mode: m.mode,
      outcome: m.outcome,
      xp: m.xpEarned,
      vp: m.vpEarned,
      playedAt: m.playedAt.toISOString(),
    })),
    clans: { total: clanCount, members: clanMembers },
    hourly,
  };
}
