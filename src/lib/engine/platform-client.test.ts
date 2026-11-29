import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  configureEnginePlatform,
  enginePlatformOrigin,
  fetchOfficialCatalog,
  hasEngineSession,
  pickCloudMapDocument,
  publishCloudModule,
} from './platform-client';

afterEach(() => {
  configureEnginePlatform({ token: null });
  vi.unstubAllGlobals();
});

const moduleInput = {
  moduleId: 'test-module',
  kind: 'plugin' as const,
  version: '1.0.0',
  source: 'export default {};',
};

describe('platform-client session helpers', () => {
  it('tracks a linked Engine session token', () => {
    configureEnginePlatform({ token: null });
    expect(hasEngineSession()).toBe(false);
    configureEnginePlatform({ token: 'staff.jwt' });
    expect(hasEngineSession()).toBe(true);
    configureEnginePlatform({ token: null });
    expect(hasEngineSession()).toBe(false);
  });

  it('strips a trailing slash from a configured origin', () => {
    configureEnginePlatform({ origin: 'https://kilrun.example/' });
    expect(enginePlatformOrigin()).toBe('https://kilrun.example');
  });

  it('picks a cloud map by id or localId', () => {
    const rows = [
      {
        id: 'mongo_1',
        localId: 'map_local',
        name: 'Arena',
        mode: 'deathrun',
        thumbnailUrl: null,
        isActive: true,
        updatedAt: '2026-09-11',
        document: { version: 1, name: 'Arena' },
      },
    ];
    expect(pickCloudMapDocument(rows as never, 'mongo_1')?.name).toBe('Arena');
    expect(pickCloudMapDocument(rows as never, 'map_local')?.name).toBe('Arena');
    expect(pickCloudMapDocument(rows as never, 'missing')).toBeNull();
  });

  it('rejects module publishing when no live session is linked', async () => {
    configureEnginePlatform({ token: null });

    await expect(publishCloudModule(moduleInput)).rejects.toThrow('Link live game first');
  });

  it('reports a missing module publish endpoint instead of succeeding silently', async () => {
    configureEnginePlatform({ origin: 'https://kilrun.example', token: 'staff.jwt' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 404, statusText: 'Not Found' }))
    );

    await expect(publishCloudModule(moduleInput)).rejects.toThrow('/api/engine/plugins');
  });

  it('reports a missing official catalog endpoint instead of showing an empty catalog', async () => {
    configureEnginePlatform({ origin: 'https://kilrun.example' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 404, statusText: 'Not Found' }))
    );

    await expect(fetchOfficialCatalog()).rejects.toThrow('/api/engine/catalog');
  });
});
