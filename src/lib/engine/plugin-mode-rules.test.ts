import { afterEach, describe, expect, it } from 'vitest';
import { collectPluginModesFromSources } from './plugin-catalog';
import { clearPluginModes } from '@/lib/game-modes';
import { ensureCompetitiveSettings, type MapDocument } from '@/components/game/editor/map-document';

const manifest = JSON.stringify({
  id: 'tdm-pack',
  modes: [
    {
      id: 'team-deathmatch',
      title: 'Team Deathmatch',
      base: 'competitive',
      rules: { competitive: { killLimit: 25, respawnInRound: true, roundCount: 1, bogus: 9 } },
    },
  ],
});

const doc = (over: Partial<MapDocument> = {}) =>
  ({ version: 1, name: 't', entities: [], layers: [], gridSize: 1, gameMode: 'team-deathmatch', ...over }) as unknown as MapDocument;

describe('plugin mode rule presets', () => {
  afterEach(() => clearPluginModes());

  it('travel from the manifest to the public mode list, sanitized', () => {
    const [mode] = collectPluginModesFromSources({ catalogManifests: [manifest], maps: [] });
    expect(mode?.rules).toEqual({ competitive: { killLimit: 25, respawnInRound: true, roundCount: 1 } });
  });

  it('become the editor defaults for maps of that mode, and the map can still override', () => {
    collectPluginModesFromSources({ catalogManifests: [manifest], maps: [] });
    expect(ensureCompetitiveSettings(doc())).toMatchObject({ killLimit: 25, respawnInRound: true, roundCount: 1 });
    expect(ensureCompetitiveSettings(doc({ modeSettings: { competitive: { killLimit: 10 } } }))).toMatchObject({ killLimit: 10, respawnInRound: true });
  });

  it('do not touch core modes', () => {
    collectPluginModesFromSources({ catalogManifests: [manifest], maps: [] });
    expect(ensureCompetitiveSettings(doc({ gameMode: 'competitive' })).killLimit).toBeUndefined();
  });
});
