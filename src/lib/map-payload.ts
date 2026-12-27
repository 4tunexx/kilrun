/** A map document turned into what the match server simulates. */
import { prisma } from '@/lib/prisma';
import { normalizeKilrunMode, registerModesFromPluginRuntime, resolveModeBase } from '@/lib/game-modes';
import type { MapDocument } from '@/components/game/editor/map-document';
import {
  ensureCombatSettings,
  ensureShopSettings,
  applyDeathrunFeel,
} from '@/components/game/editor/map-document';
import { overlayCatalogOnRuntime } from '@/lib/engine/plugin-catalog';
import {
  mergeShopItemsById,
  pluginShopItemsFromBundles,
} from '@/lib/engine/plugin-runtime-store';
import {
  mapDocHealthFloors,
  mapDocMonsterSpawns,
  mapDocPlayerSpawns,
  mapDocPushPayloads,
  mapDocControlPoints,
  mapDocCtfFlags,
  mapDocTriggerZones,
  mapDocRedZones,
  mapDocRevivePads,
  mapDocSpawnPoints,
  mapDocTeamSpawns,
  mapDocToSimActions,
  mapDocToSimButtons,
  mapDocToSimFinishes,
  mapDocToSimHazards,
  mapDocToSimPlatforms,
  mapDocToSimTeleports,
  mapDocToWorldBounds,
  mapDocWaveAnchors,
  mapDocPluginEntities,
  prepareDocForPlayTest,
} from '@/components/game/editor/prefab-storage';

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
  registerModesFromPluginRuntime(pluginRuntime);
  const platforms = mapDocToSimPlatforms(prepared);
  if (!platforms.length) return null;

  const finishes = mapDocToSimFinishes(prepared);
  const payload = {
    platforms,
    obstacles: mapDocToSimHazards(prepared),
    finishes,
    buttons: mapDocToSimButtons(prepared),
    actions: mapDocToSimActions(prepared),
    teleports: mapDocToSimTeleports(prepared),
    spawn: mapDocSpawnPoints(prepared).runner ?? mapDocPlayerSpawns(prepared)[0] ?? undefined,
    trapperSpawn: mapDocSpawnPoints(prepared).trapper ?? undefined,
    playerSpawns: mapDocPlayerSpawns(prepared),
    monsterSpawns: mapDocMonsterSpawns(prepared),
    waveAnchors: mapDocWaveAnchors(prepared),
    teamASpawns: mapDocTeamSpawns(prepared).teamA,
    teamBSpawns: mapDocTeamSpawns(prepared).teamB,
    teamCSpawns: mapDocTeamSpawns(prepared).teamC,
    healthFloors: mapDocHealthFloors(prepared),
    redZones: mapDocRedZones(prepared),
    revivePads: mapDocRevivePads(prepared),
    pushPayloads: mapDocPushPayloads(prepared),
    controlPoints: mapDocControlPoints(prepared),
    ctfFlags: mapDocCtfFlags(prepared),
    triggerZones: mapDocTriggerZones(prepared),
    worldBounds: mapDocToWorldBounds(prepared, platforms, finishes),
    modeSettings: prepared.modeSettings as Record<string, unknown> | undefined,
    // Always complete: the server only applies custom moves when settings are present.
    combatSettings: ensureCombatSettings(prepared) as unknown as Record<string, unknown>,
    shopSettings: (() => {
      const shop = ensureShopSettings(prepared);
      const extras = pluginShopItemsFromBundles(pluginRuntime);
      return { ...shop, items: mergeShopItemsById(shop.items, extras) } as unknown as Record<string, unknown>;
    })(),
    customMoves: prepared.customMoves as unknown as Record<string, unknown>[] | undefined,
    pluginRuntime,
    pluginEntities: mapDocPluginEntities(prepared),
  };

  return { document: prepared, payload };
}
