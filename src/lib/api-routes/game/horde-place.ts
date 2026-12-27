import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildMapPayload } from '@/lib/map-payload';
import { parseHordeConfig } from '@shared/horde-config';
import { HORDE_PLACES } from '@shared/horde-levels';
import { createHordePlaceMap } from '@/components/game/editor/templates/horde-places';
import type { MapDocument } from '@/components/game/editor/map-document';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Public: one Horde place, as the admin's chosen map or the built-in one. */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('place') || '';
  if (!HORDE_PLACES.some((p) => p.id === id)) {
    return NextResponse.json({ ok: false, error: 'Unknown place' }, { status: 404 });
  }
  try {
    const settings = await prisma.siteSettings.findFirst().catch(() => null);
    const mapId = parseHordeConfig((settings as { hordeConfigJson?: string } | null)?.hordeConfigJson ?? '{}').places[id]?.mapId;
    let source: MapDocument = createHordePlaceMap(id);
    if (mapId) {
      const row = await prisma.gameMap.findUnique({ where: { id: mapId } }).catch(() => null);
      if (row?.mode === 'horde') source = JSON.parse(row.documentJson) as MapDocument;
    }
    const built = await buildMapPayload(source, 'horde');
    if (!built) return NextResponse.json({ ok: false, error: 'Empty map' }, { status: 500 });
    return NextResponse.json({ ok: true, ...built }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[api/game/horde-place]', err);
    return NextResponse.json({ ok: false, error: 'Failed to load the place' }, { status: 500 });
  }
}
