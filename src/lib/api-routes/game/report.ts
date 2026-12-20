import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSiteSecretValue } from '@/lib/site-secrets';

export const runtime = 'nodejs';

const REASONS = ['cheating', 'abuse', 'griefing', 'other', 'call_admin'] as const;

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The game server forwards a player report / "call admin" (rate-limited in the room).
 * Creates a PlayerReport and notifies every admin and moderator.
 */
export async function POST(req: NextRequest) {
  const expected = (await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '';
  if (!expected) return NextResponse.json({ ok: false, error: 'GAME_SERVER_ADMIN_SECRET is not configured' }, { status: 503 });
  const provided = req.headers.get('x-admin-secret') || '';
  if (!provided || !secretsEqual(provided, expected)) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const reporterId = str(b?.reporterId, 64);
  if (!reporterId) return NextResponse.json({ ok: false, error: 'reporterId required' }, { status: 400 });
  const targetUserId = str(b?.targetUserId, 64) || null;
  const reason = (REASONS as readonly string[]).includes(str(b?.reason, 20)) ? str(b?.reason, 20) : 'other';

  const report = await prisma.playerReport.create({
    data: {
      reporterId,
      targetUserId,
      reason,
      note: str(b?.note, 300),
      matchId: str(b?.matchId, 120),
      roomId: str(b?.roomId, 120),
      mode: str(b?.mode, 40),
      phase: str(b?.phase, 20),
    },
  });

  try {
    const ids = [reporterId, ...(targetUserId ? [targetUserId] : [])];
    const [users, staff] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } }),
      prisma.user.findMany({ where: { role: { in: ['admin', 'moderator'] }, isBanned: false }, select: { id: true } }),
    ]);
    const name = (id: string | null) => users.find((u) => u.id === id)?.username ?? 'a player';
    const title = reason === 'call_admin' ? 'Admin called in a match' : 'Player report';
    const body =
      reason === 'call_admin'
        ? `${name(reporterId)} called an admin${report.mode ? ` (${report.mode})` : ''}. See Admin > Reports.`
        : `${name(reporterId)} reported ${name(targetUserId)} for ${reason}. See Admin > Reports.`;
    if (staff.length) {
      await prisma.notification.createMany({ data: staff.map((s) => ({ userId: s.id, title, body, type: 'player_report' })) });
    }
  } catch {
    // The report itself is saved; notifications are best effort.
  }
  return NextResponse.json({ ok: true, id: report.id });
}
