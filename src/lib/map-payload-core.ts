/** A map document turned into what the match simulates. No database: Test Play uses it in the browser. */
import { registerModesFromPluginRuntime } from '@/lib/game-modes';
import type { MapDocument } from '@/components/game/editor/map-document';
import {
  ensureCombatSettings,
  ensureShopSettings,
} from '@/components/game/editor/map-document';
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
} from '@/components/game/editor/prefab-storage';

/** `prepared` has been through prepareDocForPlayTest. */
export function payloadOf(prepared: MapDocument, pluginRuntime: MapDocument['pluginRuntime']) {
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
