/** A map document turned into what the match server simulates, with the site's Deathrun feel and plugins. */
import { prisma } from '@/lib/prisma';
import { resolveModeBase } from '@/lib/game-modes';
import { applyDeathrunFeel, type MapDocument } from '@/components/game/editor/map-document';
import { overlayCatalogOnRuntime } from '@/lib/engine/plugin-catalog';
import { prepareDocForPlayTest } from '@/components/game/editor/prefab-storage';
import { payloadOf } from './map-payload-core';

export async function buildMapPayload(source: MapDocument, mode: string) {
  let document = source;
  // Players' screens use the Deathrun map's movement settings in every mode, so the
  // match server has to simulate with the same ones.
  if (resolveModeBase(mode) !== 'deathrun') {
    const base = await prisma.gameMap.findFirst({
      where: { mode: 'deathrun', isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    try {
      if (base) document = applyDeathrunFeel(document, JSON.parse(base.documentJson) as MapDocument);
    } catch {
      // A corrupt Deathrun map must not take the other modes down with it.
    }
  }

  const prepared = prepareDocForPlayTest(document).doc;
  const catalog = await prisma.gamePlugin
    .findMany({ select: { pluginId: true, version: true, source: true, manifestJson: true } })
    .catch(() => []);
  const pluginRuntime = overlayCatalogOnRuntime(prepared.pluginRuntime, catalog);
  return payloadOf(prepared, pluginRuntime);
}
