'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { canAccessAdmin } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';

async function requireStaff() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned || !canAccessAdmin(user.role)) throw new Error('Staff only');
  return user;
}

export type ReportRow = {
  id: string;
  reporterId: string;
  reporter: string;
  targetUserId: string | null;
  target: string;
  reason: string;
  note: string;
  matchId: string;
  roomId: string;
  mode: string;
  status: 'open' | 'reviewing' | 'closed';
  handledBy: string | null;
  resolution: string;
  createdAt: string;
  /** Other reports against the same player in the last 30 days (including this one). */
  againstTarget30d: number;
  hasLog: boolean;
};

export async function adminListReports(input?: { status?: 'open' | 'reviewing' | 'closed' | 'all'; limit?: number }): Promise<ReportRow[]> {
  await requireStaff();
  const status = input?.status ?? 'open';
  const rows = await prisma.playerReport.findMany({
    where: status === 'all' ? {} : { status },
    orderBy: { createdAt: 'desc' },
    take: Math.min(100, Math.max(5, input?.limit ?? 50)),
  });
  const ids = [...new Set(rows.flatMap((r) => [r.reporterId, r.targetUserId ?? '']).filter(Boolean))];
  const targets = [...new Set(rows.map((r) => r.targetUserId).filter((x): x is string => !!x))];
  const [users, counts, logs] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } }),
    prisma.playerReport.groupBy({
      by: ['targetUserId'],
      where: { targetUserId: { in: targets }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
      _count: { _all: true },
    }),
    prisma.matchLog.findMany({ where: { matchId: { in: rows.map((r) => r.matchId).filter(Boolean) } }, select: { matchId: true } }),
  ]);
  const name = new Map(users.map((u) => [u.id, u.username]));
  const cnt = new Map(counts.map((c) => [c.targetUserId, c._count._all]));
  const hasLog = new Set(logs.map((l) => l.matchId));
  return rows.map((r) => ({
    id: r.id,
    reporterId: r.reporterId,
    reporter: name.get(r.reporterId) ?? 'Unknown',
    targetUserId: r.targetUserId,
    target: r.targetUserId ? name.get(r.targetUserId) ?? 'Unknown' : '',
    reason: r.reason,
    note: r.note,
    matchId: r.matchId,
    roomId: r.roomId,
    mode: r.mode,
    status: r.status as ReportRow['status'],
    handledBy: r.handledBy,
    resolution: r.resolution,
    createdAt: r.createdAt.toISOString(),
    againstTarget30d: r.targetUserId ? cnt.get(r.targetUserId) ?? 1 : 0,
    hasLog: hasLog.has(r.matchId),
  }));
}

export async function adminSetReportStatus(id: string, status: 'open' | 'reviewing' | 'closed', resolution?: string): Promise<{ ok: true }> {
  const staff = await requireStaff();
  const report = await prisma.playerReport.findUnique({ where: { id } });
  if (!report) throw new Error('Report not found');
  await prisma.playerReport.update({
    where: { id },
    data: { status, handledBy: staff.username, resolution: (resolution ?? report.resolution).slice(0, 300) },
  });
  await writeAuditLog({
    action: 'player_report_update',
    targetUserId: report.targetUserId,
    detail: `report=${id} status=${status}${resolution ? ` note=${resolution.slice(0, 120)}` : ''}`,
  }).catch(() => {});
  return { ok: true };
}

export type MatchLogSummary = {
  matchId: string;
  mode: string;
  ranked: boolean;
  endedAt: string;
  cancelled: boolean;
  winnerRole: string;
  playerCount: number;
};

export type MatchLogDetail = MatchLogSummary & {
  startedAt: string;
  truncated: boolean;
  players: Array<{ userId: string; username: string; role: string; kills: number; deaths: number; damageDealt: number; damageTaken: number }>;
  events: Array<{ t: number; kind: string; userId?: string; targetUserId?: string; weaponId?: string; detail?: string }>;
};

/** Recent match logs, optionally only those a given player (username search) took part in. */
export async function adminListMatchLogs(input?: { username?: string; limit?: number }): Promise<MatchLogSummary[]> {
  await requireStaff();
  const name = (input?.username ?? '').trim();
  let userFilter = {};
  if (name) {
    const users = await prisma.user.findMany({ where: { username: { contains: name, mode: 'insensitive' } }, select: { id: true }, take: 20 });
    if (!users.length) return [];
    userFilter = { userIds: { hasSome: users.map((u) => u.id) } };
  }
  const logs = await prisma.matchLog.findMany({
    where: userFilter,
    orderBy: { endedAt: 'desc' },
    take: Math.min(50, Math.max(5, input?.limit ?? 20)),
    select: { matchId: true, mode: true, ranked: true, endedAt: true, cancelled: true, winnerRole: true, userIds: true },
  });
  return logs.map((l) => ({
    matchId: l.matchId,
    mode: l.mode,
    ranked: l.ranked,
    endedAt: l.endedAt.toISOString(),
    cancelled: l.cancelled,
    winnerRole: l.winnerRole,
    playerCount: l.userIds.length,
  }));
}

export async function adminGetMatchLog(matchId: string): Promise<MatchLogDetail | null> {
  await requireStaff();
  const l = await prisma.matchLog.findUnique({ where: { matchId } });
  if (!l) return null;
  return {
    matchId: l.matchId,
    mode: l.mode,
    ranked: l.ranked,
    endedAt: l.endedAt.toISOString(),
    startedAt: l.startedAt.toISOString(),
    cancelled: l.cancelled,
    winnerRole: l.winnerRole,
    truncated: l.truncated,
    playerCount: l.userIds.length,
    players: l.players as MatchLogDetail['players'],
    events: l.events as MatchLogDetail['events'],
  };
}
