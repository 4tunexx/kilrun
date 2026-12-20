'use server';

import { prisma } from '@/lib/prisma';
import { getSessionUser } from '@/lib/actions';
import {
  LINK_CODE_TTL_MS,
  MAX_DEVICES_PER_USER,
  generateLinkCode,
  isDeviceOnline,
  sha256Hex,
} from '@/lib/pulsar';

export interface MyPulsarStatus {
  online: boolean;
  /** Newest scan result across the player's installs. */
  status: 'none' | 'offline' | 'online' | 'flagged';
  devices: { id: string; label: string; version: string; lastSeenAt: string | null; online: boolean }[];
  findings: string[];
  downloadUrl: string;
}

async function requireUser() {
  const user = await getSessionUser();
  if (!user) throw new Error('Not authenticated');
  if (user.isBanned) throw new Error('Account banned');
  return user;
}

export async function getMyPulsarStatus(): Promise<MyPulsarStatus> {
  const user = await requireUser();
  const downloadUrl = '/api/pulsar/download';
  try {
    const rows = await prisma.pulsarDevice.findMany({
      where: { userId: user.id, revoked: false },
      orderBy: { createdAt: 'desc' },
    });
    const devices = rows.map((d) => ({
      id: d.id,
      label: d.label || 'This PC',
      version: d.version,
      lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
      online: isDeviceOnline(d),
    }));
    const online = devices.some((d) => d.online);
    const flagged = rows.find((d) => d.lastStatus === 'flagged' && d.lastSeenAt && Date.now() - d.lastSeenAt.getTime() < 5 * 60_000);
    return {
      online,
      status: online ? 'online' : flagged ? 'flagged' : rows.length ? 'offline' : 'none',
      devices,
      findings: flagged ? flagged.lastFindings : [],
      downloadUrl,
    };
  } catch {
    return { online: false, status: 'none', devices: [], findings: [], downloadUrl };
  }
}

/** One-time code (10 min) the player types into Pulsar. */
export async function createPulsarLinkCode(): Promise<{ code: string; expiresInSec: number }> {
  const user = await requireUser();
  const count = await prisma.pulsarDevice.count({ where: { userId: user.id, revoked: false } });
  if (count >= MAX_DEVICES_PER_USER) {
    throw new Error(`You can link up to ${MAX_DEVICES_PER_USER} PCs. Remove one first.`);
  }
  await prisma.pulsarLinkCode.deleteMany({ where: { userId: user.id } });
  const code = generateLinkCode();
  await prisma.pulsarLinkCode.create({
    data: { codeHash: sha256Hex(code), userId: user.id, expiresAt: new Date(Date.now() + LINK_CODE_TTL_MS) },
  });
  return { code, expiresInSec: Math.floor(LINK_CODE_TTL_MS / 1000) };
}

export async function revokePulsarDevice(deviceId: string): Promise<{ ok: true }> {
  const user = await requireUser();
  await prisma.pulsarDevice.updateMany({ where: { id: deviceId, userId: user.id }, data: { revoked: true } });
  return { ok: true };
}
