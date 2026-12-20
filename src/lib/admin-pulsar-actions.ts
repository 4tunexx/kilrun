'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { canAccessAdmin } from '@/lib/roles';
import { writeAuditLog } from '@/lib/audit';
import { isDeviceOnline } from '@/lib/pulsar';

async function requireStaff() {
  const session = await auth();
  const steamId = (session?.user as { steamId?: string } | undefined)?.steamId;
  if (!steamId) throw new Error('Not authenticated');
  const user = await prisma.user.findUnique({ where: { steamId } });
  if (!user || user.isBanned || !canAccessAdmin(user.role)) throw new Error('Staff only');
  return user;
}

export type PulsarSummary = {
  linkedPlayers: number;
  devices: number;
  onlineNow: number;
  flaggedNow: number;
  flags24h: number;
  flagged24hPlayers: number;
};

export type PulsarDeviceRow = {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  label: string;
  os: string;
  version: string;
  createdAt: string;
  lastSeenAt: string | null;
  /** online = fresh and clean now; flagged = last scan found something; offline = no fresh heartbeat */
  state: 'online' | 'flagged' | 'offline' | 'revoked';
  findings: string[];
};

export type PulsarEventRow = {
  id: string;
  userId: string;
  username: string;
  kind: string;
  detail: string;
  createdAt: string;
  /** How many times this player was flagged in the last 7 days. */
  flags7d: number;
};

const DAY = 86_400_000;

export async function adminPulsarSummary(): Promise<PulsarSummary> {
  await requireStaff();
  const devices = await prisma.pulsarDevice.findMany({
    where: { revoked: false },
    select: { userId: true, revoked: true, lastSeenAt: true, lastStatus: true },
  });
  const since = new Date(Date.now() - DAY);
  const flags = await prisma.pulsarEvent.findMany({ where: { kind: 'flagged', createdAt: { gte: since } }, select: { userId: true } });
  const online = devices.filter((d) => isDeviceOnline(d));
  const recentlyFlagged = devices.filter((d) => d.lastStatus === 'flagged' && d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 5 * 60_000);
  return {
    linkedPlayers: new Set(devices.map((d) => d.userId)).size,
    devices: devices.length,
    onlineNow: online.length,
    flaggedNow: recentlyFlagged.length,
    flags24h: flags.length,
    flagged24hPlayers: new Set(flags.map((f) => f.userId)).size,
  };
}

export async function adminListPulsarDevices(input?: {
  query?: string;
  filter?: 'all' | 'online' | 'flagged' | 'offline';
  page?: number;
  pageSize?: number;
}): Promise<{ rows: PulsarDeviceRow[]; totalPages: number }> {
  await requireStaff();
  const page = Math.max(1, input?.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, input?.pageSize ?? 15));
  const query = (input?.query ?? '').trim();
  let userFilter: { userId?: { in: string[] } } = {};
  if (query) {
    const users = await prisma.user.findMany({
      where: { username: { contains: query, mode: 'insensitive' } },
      select: { id: true },
      take: 100,
    });
    userFilter = { userId: { in: users.map((u) => u.id) } };
  }
  const all = await prisma.pulsarDevice.findMany({ where: userFilter, orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }] });
  const now = Date.now();
  const stateOf = (d: (typeof all)[number]): PulsarDeviceRow['state'] =>
    d.revoked
      ? 'revoked'
      : isDeviceOnline(d)
        ? 'online'
        : d.lastStatus === 'flagged' && d.lastSeenAt && now - d.lastSeenAt.getTime() < 5 * 60_000
          ? 'flagged'
          : 'offline';
  const filter = input?.filter ?? 'all';
  const filtered = all.filter((d) => filter === 'all' || stateOf(d) === filter);
  const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(slice.map((d) => d.userId))] } },
    select: { id: true, username: true, avatarUrl: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  return {
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    rows: slice.map((d) => ({
      id: d.id,
      userId: d.userId,
      username: byId.get(d.userId)?.username ?? 'Unknown',
      avatarUrl: byId.get(d.userId)?.avatarUrl ?? '',
      label: d.label || 'PC',
      os: d.os,
      version: d.version,
      createdAt: d.createdAt.toISOString(),
      lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
      state: stateOf(d),
      findings: d.lastStatus === 'flagged' ? d.lastFindings : [],
    })),
  };
}

export async function adminListPulsarEvents(input?: { userId?: string; kind?: string; limit?: number }): Promise<PulsarEventRow[]> {
  await requireStaff();
  const limit = Math.min(100, Math.max(5, input?.limit ?? 40));
  const events = await prisma.pulsarEvent.findMany({
    where: { ...(input?.userId ? { userId: input.userId } : {}), ...(input?.kind ? { kind: input.kind } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  const ids = [...new Set(events.map((e) => e.userId))];
  const [users, flagCounts] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } }),
    prisma.pulsarEvent.groupBy({ by: ['userId'], where: { userId: { in: ids }, kind: 'flagged', createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, _count: { _all: true } }),
  ]);
  const name = new Map(users.map((u) => [u.id, u.username]));
  const flags = new Map(flagCounts.map((f) => [f.userId, f._count._all]));
  return events.map((e) => ({
    id: e.id,
    userId: e.userId,
    username: name.get(e.userId) ?? 'Unknown',
    kind: e.kind,
    detail: e.detail,
    createdAt: e.createdAt.toISOString(),
    flags7d: flags.get(e.userId) ?? 0,
  }));
}

/** Staff can revoke a PC: Pulsar there stops working and must be linked again. */
export async function adminRevokePulsarDevice(deviceId: string): Promise<{ ok: true }> {
  const staff = await requireStaff();
  const device = await prisma.pulsarDevice.findUnique({ where: { id: deviceId } });
  if (!device) throw new Error('Device not found');
  await prisma.pulsarDevice.update({ where: { id: deviceId }, data: { revoked: true } });
  await prisma.pulsarEvent.create({ data: { userId: device.userId, deviceId, kind: 'revoked', detail: `by ${staff.username}` } });
  await writeAuditLog({ action: 'pulsar_revoke_device', targetUserId: device.userId, detail: `deviceId=${deviceId}` }).catch(() => {});
  return { ok: true };
}
