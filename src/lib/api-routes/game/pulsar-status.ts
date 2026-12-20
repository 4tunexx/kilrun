import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSiteSecretValue } from '@/lib/site-secrets';
import { isDeviceOnline } from '@/lib/pulsar';

export const runtime = 'nodejs';

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The game server asks, during a ranked match, whether these players still have
 * Pulsar online. Same shared-secret auth as abandon-match.
 * Body: { userIds: string[] } -> { ok, online: { [userId]: boolean } }
 */
export async function POST(req: NextRequest) {
  const expected = (await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '';
  if (!expected) {
    return NextResponse.json({ ok: false, error: 'GAME_SERVER_ADMIN_SECRET is not configured' }, { status: 503 });
  }
  const provided = req.headers.get('x-admin-secret') || '';
  if (!provided || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { userIds?: unknown };
  const ids = Array.isArray(body.userIds)
    ? [...new Set(body.userIds.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 64))].slice(0, 64)
    : [];
  if (!ids.length) return NextResponse.json({ ok: true, online: {} });

  const devices = await prisma.pulsarDevice.findMany({
    where: { userId: { in: ids }, revoked: false },
    select: { userId: true, revoked: true, lastSeenAt: true, lastStatus: true },
  });
  const online: Record<string, boolean> = {};
  for (const id of ids) online[id] = false;
  for (const d of devices) if (isDeviceOnline(d)) online[d.userId] = true;
  return NextResponse.json({ ok: true, online });
}
