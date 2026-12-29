import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Loads all the map code afresh each time, which takes a while on a busy computer.
describe('offline site', { timeout: 30_000 }, () => {
  let store: Map<string, string>;
  beforeEach(() => {
    vi.resetModules();
    store = new Map();
    vi.stubGlobal('window', { location: { origin: 'http://localhost', hostname: 'localhost', port: '' } });
    vi.stubGlobal('localStorage', {
      length: 0,
      key: () => null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('plays with the last live settings when the website is gone', async () => {
    store.set('kilrun.site.v1./api/game/power-definitions', JSON.stringify({ ok: true, powers: [{ key: 'fly' }] }));
    vi.stubGlobal('fetch', () => Promise.reject(new Error('no internet')));
    const { offlineFetch } = await import('./offline-site');
    const res = await offlineFetch('https://offline.kilrun/api/game/power-definitions');
    expect(await res.json()).toEqual({ ok: true, powers: [{ key: 'fly' }] });
  });

  it('never waits for a slow website once it has an answer, and keeps the new one', async () => {
    const path = '/api/game/horde-config';
    store.set(`kilrun.site.v1.${path}`, JSON.stringify({ ok: true, config: 'old' }));
    let reply = (_: unknown) => {};
    vi.stubGlobal('fetch', () => new Promise((r) => (reply = r)));
    const { siteSettings } = await import('./offline-site');
    expect(await siteSettings(path)).toMatchObject({ config: 'old' });
    reply({ ok: true, json: async () => ({ ok: true, config: 'new' }) });
    await vi.waitFor(async () => expect(await siteSettings(path)).toMatchObject({ config: 'new' }));
  });

  it('builds the Horde places here, and never touches match or account data', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (u: string) => (asked.push(u), Promise.reject(new Error('no internet'))));
    const { offlineHordePlace, offlineFetch } = await import('./offline-site');
    const { HORDE_PLACES } = await import('@shared/horde-levels');
    for (const place of HORDE_PLACES) {
      const built = (await offlineHordePlace(place.id)) as { ok: boolean; payload: { platforms: unknown[]; monsterSpawns: unknown[] } };
      expect(built.ok, place.id).toBe(true);
      expect(built.payload.platforms.length).toBeGreaterThan(5);
      expect(built.payload.monsterSpawns.length).toBeGreaterThan(0);
    }
    expect((await offlineFetch('https://offline.kilrun/api/game/match-result')).status).toBe(503);
    expect(asked.every((u) => u.includes('horde-config'))).toBe(true);
  });
});
