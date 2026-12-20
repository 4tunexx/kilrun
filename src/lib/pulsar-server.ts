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
