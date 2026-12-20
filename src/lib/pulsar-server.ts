import { prisma } from '@/lib/prisma';
import { isDeviceOnline } from '@/lib/pulsar';

/** True when any of the player's Pulsar installs has a fresh, clean heartbeat. */
export async function userHasPulsarOnline(userId: string): Promise<boolean> {
  try {
    const devices = await prisma.pulsarDevice.findMany({
      where: { userId, revoked: false },
      select: { revoked: true, lastSeenAt: true, lastStatus: true },
    });
    return devices.some((d) => isDeviceOnline(d));
  } catch {
    // Collection not synced yet: treat as "Pulsar off" rather than failing the join.
    return false;
  }
}

const ALERT_COOLDOWN_MS = 30 * 60_000;

/**
 * Keep a history row for the admin panel, and tell staff about the flag.
 * Staff are only notified once per player per 30 minutes so a flapping scan cannot spam them.
 */
export async function recordPulsarFlag(userId: string, deviceId: string, findings: string[]): Promise<void> {
  try {
    const since = new Date(Date.now() - ALERT_COOLDOWN_MS);
    const recent = await prisma.pulsarEvent.count({ where: { userId, kind: 'flagged', createdAt: { gte: since } } });
    await prisma.pulsarEvent.create({ data: { userId, deviceId, kind: 'flagged', detail: findings.join(', ').slice(0, 300) } });
    if (recent > 0) return;
    const [user, staff] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { username: true } }),
      prisma.user.findMany({ where: { role: { in: ['admin', 'moderator'] }, isBanned: false }, select: { id: true } }),
    ]);
    if (!staff.length) return;
    await prisma.notification.createMany({
      data: staff.map((s) => ({
        userId: s.id,
        title: 'Pulsar flag',
        body: `${user?.username ?? 'A player'} has a blocked program running: ${findings.join(', ').slice(0, 120)}. See Admin > Pulsar.`,
        type: 'pulsar_flag',
      })),
    });
  } catch {
    // The heartbeat must still answer; history is best effort.
  }
}
