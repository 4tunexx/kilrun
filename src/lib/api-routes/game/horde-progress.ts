import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { highestHordeLevel } from '@/lib/horde-progress';
import { getSiteSecretValue } from '@/lib/site-secrets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Game-server only: how far a player has got, to check a checkpoint start. */
export async function GET(req: NextRequest) {
  const expected = Buffer.from((await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '');
  const provided = Buffer.from(req.headers.get('x-admin-secret') || '');
  if (!expected.length || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const userId = req.nextUrl.searchParams.get('userId')?.trim();
  if (!userId) return NextResponse.json({ ok: false, error: 'userId required' }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, highestLevel: await highestHordeLevel(userId) });
  } catch (err) {
    console.error('[api/game/horde-progress]', err);
    return NextResponse.json({ ok: false, error: 'Failed' }, { status: 500 });
  }
}
