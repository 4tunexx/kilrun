import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSiteSecretValue } from '@/lib/site-secrets';
import {
  getPowerupInventory,
  loadAllPowerupDefs,
  spendPowerupForUser,
} from '@/lib/powerup-store';
import { POWERUP_TRAIL_SLOT } from '@shared/powerups';

export const runtime = 'nodejs';

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function authorised(req: NextRequest): Promise<NextResponse | null> {
  const expected = (await getSiteSecretValue('GAME_SERVER_ADMIN_SECRET')) || '';
  if (!expected) return NextResponse.json({ ok: false, error: 'Not configured' }, { status: 503 });
  const provided = req.headers.get('x-admin-secret') || '';
  if (!provided || !secretsEqual(provided, expected)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

async function resolveUserId(raw: string): Promise<string | null> {
  // Guests carry a session id, which is not a valid ObjectId (Prisma would throw).
  const byId = /^[0-9a-f]{24}$/i.test(raw) ? [{ id: raw }] : [];
  const user = await prisma.user.findFirst({
    where: { OR: [...byId, { steamId: raw }] },
    select: { id: true },
  });
  return user?.id ?? null;
}

/**
 * Game server only: a player's equipped power-ups and still-running timers.
 * Header x-admin-secret, query ?userId=
 */
export async function GET(req: NextRequest) {
  const denied = await authorised(req);
  if (denied) return denied;
  const raw = req.nextUrl.searchParams.get('userId')?.trim();
  if (!raw) return NextResponse.json({ ok: false, error: 'userId required' }, { status: 400 });
  try {
    const [defs, userId] = await Promise.all([loadAllPowerupDefs(), resolveUserId(raw)]);
    if (!userId) return NextResponse.json({ ok: true, defs, equipped: [], trail: null, active: [] });
    const inv = await getPowerupInventory(userId);
    return NextResponse.json({
      ok: true,
      userId,
      defs,
      equipped: inv.owned
        .filter((o) => o.slot != null && o.slot < POWERUP_TRAIL_SLOT)
        .map((o) => ({ slot: o.slot, slug: o.slug, qty: o.quantity })),
      trail: inv.owned.find((o) => o.slot === POWERUP_TRAIL_SLOT)?.slug ?? null,
      active: inv.active.map((a) => ({ slug: a.slug, expiresAt: Date.parse(a.expiresAt) })),
    });
  } catch (err) {
    console.error('[api/game/powerup-state GET]', err);
    return NextResponse.json({ ok: false, error: 'Server error' }, { status: 500 });
  }
}

/** Game server only: spend one equipped copy (and start its wall-clock timer). */
export async function POST(req: NextRequest) {
  const denied = await authorised(req);
  if (denied) return denied;
  try {
    const body = (await req.json()) as { userId?: string; slug?: string };
    const raw = String(body.userId ?? '').trim();
    const slug = String(body.slug ?? '').trim();
    if (!raw || !slug) return NextResponse.json({ ok: false, error: 'userId and slug required' }, { status: 400 });
    const userId = await resolveUserId(raw);
    if (!userId) return NextResponse.json({ ok: false, error: 'User not found' }, { status: 404 });
    await loadAllPowerupDefs();
    return NextResponse.json(await spendPowerupForUser(userId, slug));
  } catch (err) {
    console.error('[api/game/powerup-state POST]', err);
    return NextResponse.json({ ok: false, error: 'Server error' }, { status: 500 });
  }
}
