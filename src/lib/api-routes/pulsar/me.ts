import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sha256Hex } from '@/lib/pulsar';
import { getRankForKp } from '@/lib/kp';
import { findRankTierDef, parseRankConfig } from '@/lib/rank-config';
import { getSiteSettings } from '@/lib/progression-actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Who this Pulsar install belongs to, for the app's profile card. Bearer = device token. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const device = await prisma.pulsarDevice.findUnique({ where: { tokenHash: sha256Hex(token) } });
  if (!device || device.revoked) return NextResponse.json({ ok: false, error: 'Revoked' }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id: device.userId } });
  if (!user) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const settings = await getSiteSettings();
  const cfg = parseRankConfig((settings as { rankConfigJson?: string }).rankConfigJson ?? '{}');
  const kp = typeof user.kp === 'number' ? user.kp : 1000;
  const rank = getRankForKp(kp, cfg.tiers);
  const def = findRankTierDef(rank, cfg.tiers);
  return NextResponse.json({
    ok: true,
    username: user.username,
    avatarUrl: user.avatarUrl || '',
    kp,
    rank,
    rankColor: def?.color || '#94a3b8',
  });
}
