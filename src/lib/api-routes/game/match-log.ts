import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSiteSecretValue } from '@/lib/site-secrets';

export const runtime = 'nodejs';

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The game server posts one activity log per finished match (shared-secret auth). */
export async function POST(req: NextRequest) {
  const expected = (await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '';
  if (!expected) return NextResponse.json({ ok: false, error: 'GAME_SERVER_ADMIN_SECRET is not configured' }, { status: 503 });
  const provided = req.headers.get('x-admin-secret') || '';
  if (!provided || !secretsEqual(provided, expected)) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.matchId !== 'string' || !b.matchId || !Array.isArray(b.players) || !Array.isArray(b.events)) {
    return NextResponse.json({ ok: false, error: 'Bad payload' }, { status: 400 });
  }
  const players = (b.players as Array<Record<string, unknown>>).slice(0, 64);
  const events = (b.events as unknown[]).slice(0, 1500);
  const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
  const date = (v: unknown) => {
    const d = new Date(typeof v === 'string' ? v : '');
    return Number.isNaN(d.getTime()) ? new Date() : d;
  };
  const data = {
    roomId: str(b.roomId),
    mode: str(b.mode),
    ranked: b.ranked === true,
    startedAt: date(b.startedAt),
    endedAt: date(b.endedAt),
    cancelled: b.cancelled === true,
    winnerRole: str(b.winnerRole),
    truncated: b.truncated === true,
    players: players as never,
    events: events as never,
    userIds: players.map((p) => str(p.userId, 64)).filter(Boolean),
  };
  await prisma.matchLog.upsert({ where: { matchId: b.matchId.slice(0, 120) }, create: { matchId: b.matchId.slice(0, 120), ...data }, update: data });
  return NextResponse.json({ ok: true });
}
