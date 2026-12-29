import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { normalizeKilrunMode } from '@/lib/game-modes';
import type { MapDocument } from '@/components/game/editor/map-document';
import { buildMapPayload } from '@/lib/map-payload';
import { builtInMap } from '@/lib/built-in-maps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Public (match-server) endpoint: active MAIN cloud map for a mode, already
 * converted to the `loadCustomMap` payload shape. Colyseus rooms fetch this on
 * create so sim authority does not depend on a client push.
 */
export async function GET(req: NextRequest) {
  const modeRaw = req.nextUrl.searchParams.get('mode') || 'deathrun';
  const mode = normalizeKilrunMode(modeRaw);

  try {
    const row = await prisma.gameMap.findFirst({
      where: { mode, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    const own = row ? null : builtInMap(mode);
    if (own) {
      const built = await buildMapPayload(own.document, mode);
      if (built) {
        return NextResponse.json(
          { ok: true, map: { id: own.id, localId: null, name: own.name, mode, thumbnailUrl: null, payload: built.payload } },
          { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
        );
      }
    }
    if (!row) {
      return NextResponse.json(
        { ok: true, map: null },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }

    let document: MapDocument;
    try {
      document = JSON.parse(row.documentJson) as MapDocument;
    } catch {
      return NextResponse.json({ ok: false, error: 'Corrupt map document' }, { status: 500 });
    }

    const built = await buildMapPayload(document, mode);
    if (!built) return NextResponse.json({ ok: true, map: null, reason: 'empty_platforms' });
    const payload = built.payload;

    return NextResponse.json(
      {
        ok: true,
        map: {
          id: row.id,
          localId: row.localId,
          name: row.name,
          mode,
          thumbnailUrl: row.thumbnailUrl,
          updatedAt: row.updatedAt.toISOString(),
          payload,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch (err) {
    console.error('[api/game/active-map]', err);
    return NextResponse.json({ ok: false, error: 'Failed to load map' }, { status: 500 });
  }
}
