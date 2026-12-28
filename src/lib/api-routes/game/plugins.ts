import { NextRequest } from 'next/server';
import { engineJson } from '@/lib/engine/engine-api';
import { prisma } from '@/lib/prisma';
import { parseCatalogManifestJson } from '@/lib/engine/plugin-catalog';
import { clipPluginSource } from '@shared/plugin-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Public: latest Engine-published plugin catalog for the game server.
 */
export async function GET(req: NextRequest) {
  try {
    const rows = await prisma.gamePlugin.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 64,
    });
    const plugins = rows
      .filter((row) => !row.kind || row.kind === 'plugin')
      .map((row) => {
      const parsed = parseCatalogManifestJson(row.manifestJson);
      return {
        pluginId: row.pluginId,
        version: row.version,
        source: clipPluginSource(row.source),
        permissions: parsed.permissions,
        modes: parsed.modes,
        weapons: parsed.weapons,
        shopItems: parsed.shopItems,
        entry: parsed.entry,
      };
    });
    return engineJson(req, { ok: true, plugins });
  } catch (err) {
    console.error('[api/game/plugins]', err);
    return engineJson(req, { ok: true, plugins: [] });
  }
}
