import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyMap } from './map-document';
import { shouldAdoptCloudMapDocument } from './map-storage';

describe('shouldAdoptCloudMapDocument', () => {
  it('adopts a newer cloud document when the open map is unchanged', () => {
    const doc = createEmptyMap('Local');
    doc.meta = { updatedAt: '2026-01-01T00:00:00.000Z' };

    expect(
      shouldAdoptCloudMapDocument(
        doc,
        JSON.stringify(doc),
        '2026-02-01T00:00:00.000Z'
      )
    ).toBe(true);
  });

  it('does not replace local edits or a newer local document', () => {
    const doc = createEmptyMap('Local');
    doc.meta = { updatedAt: '2026-02-01T00:00:00.000Z' };
    const savedSnapshot = JSON.stringify(doc);

    expect(
      shouldAdoptCloudMapDocument(
        { ...doc, name: 'Unsaved edit' },
        savedSnapshot,
        '2026-03-01T00:00:00.000Z'
      )
    ).toBe(false);
    expect(
      shouldAdoptCloudMapDocument(
        doc,
        savedSnapshot,
        '2026-01-01T00:00:00.000Z'
      )
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Storage-resilience regression tests (index corruption, quota, import safety)
// ---------------------------------------------------------------------------

function installFakeStorage(opts?: { failIndexWrites?: boolean }) {
  const data = new Map<string, string>();
  const storage = {
    get length() {
      return data.size;
    },
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      if (opts?.failIndexWrites && k === 'kilrun.mapIndex.v1') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      data.set(k, String(v));
    },
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', storage);
  return { data, storage };
}

describe('map-storage resilience', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rebuilds the index from stored docs when the index is not an array', async () => {
    const { data } = installFakeStorage();
    const mod = await import('./map-storage');
    mod.saveMap('map_a', createEmptyMap('Alpha'), { skipDesktopSync: true });
    mod.saveMap('map_b', createEmptyMap('Beta'), { skipDesktopSync: true });

    data.set('kilrun.mapIndex.v1', '{"not":"an array"}');
    const names = mod.listMaps().map((m) => m.name).sort();
    expect(names).toEqual(['Alpha', 'Beta']);
    // damaged index is preserved for recovery
    expect(data.get('kilrun.mapIndex.v1.corrupt')).toBe('{"not":"an array"}');
  });

  it('does not orphan existing maps when saving after index corruption', async () => {
    const { data } = installFakeStorage();
    const mod = await import('./map-storage');
    mod.saveMap('map_a', createEmptyMap('Alpha'), { skipDesktopSync: true });

    data.set('kilrun.mapIndex.v1', '{{{ not json');
    mod.saveMap('map_c', createEmptyMap('Gamma'), { skipDesktopSync: true });

    const ids = mod.listMaps().map((m) => m.id).sort();
    expect(ids).toEqual(['map_a', 'map_c']);
  });

  it('drops malformed and duplicate index rows', async () => {
    const { data } = installFakeStorage();
    const mod = await import('./map-storage');
    mod.saveMap('map_a', createEmptyMap('Alpha'), { skipDesktopSync: true });
    const good = JSON.parse(data.get('kilrun.mapIndex.v1') as string)[0];
    data.set(
      'kilrun.mapIndex.v1',
      JSON.stringify([null, 5, { id: '' }, good, good])
    );
    expect(mod.listMaps().map((m) => m.id)).toEqual(['map_a']);
  });

  it('surfaces a clear error when the index cannot be written (quota)', async () => {
    installFakeStorage({ failIndexWrites: true });
    const mod = await import('./map-storage');
    expect(() =>
      mod.saveMap('map_q', createEmptyMap('Quota'), { skipDesktopSync: true })
    ).toThrow(/storage is full/i);
  });

  it('deleteMap removes the corrupt backup too', async () => {
    const { data } = installFakeStorage();
    const mod = await import('./map-storage');
    mod.saveMap('map_a', createEmptyMap('Alpha'), { skipDesktopSync: true });
    data.set('kilrun.mapDoc.v1.map_a.corrupt', 'junk');
    mod.deleteMap('map_a');
    expect(data.has('kilrun.mapDoc.v1.map_a')).toBe(false);
    expect(data.has('kilrun.mapDoc.v1.map_a.corrupt')).toBe(false);
  });

  it('importJson rejects bad JSON and strips non-object entities', async () => {
    installFakeStorage();
    const mod = await import('./map-storage');
    expect(() => mod.importJson('not json')).toThrow(/not valid JSON/);
    expect(() => mod.importJson('null')).toThrow(/Invalid map JSON/);

    const base = createEmptyMap('Imp');
    const text = JSON.stringify({
      ...base,
      entities: [null, 7, { id: 'ok', kind: 'prop', position: [0, 0, 0] }],
    });
    const doc = mod.importJson(text);
    expect(doc.entities.map((e) => e.id)).toEqual(['ok']);
  });
});

describe('map-storage legacy footprint healing', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('heals persisted legacy catalog collisionSize on load', async () => {
    vi.resetModules();
    installFakeStorage();
    const mod = await import('./map-storage');
    const { LEGACY_MODEL_FOOTPRINTS } = await import('./prototype-footprints.generated');
    const { modelFootprint } = await import('./prototype-catalog');
    const doc = createEmptyMap('Legacy');
    doc.entities = [
      {
        id: 'w1',
        name: 'Wall',
        kind: 'prop',
        model: 'wall',
        layerId: doc.layers[0].id,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        collisionSize: LEGACY_MODEL_FOOTPRINTS['wall'],
      } as never,
    ];
    mod.saveMap('legacy', doc, { skipDesktopSync: true });
    const loaded = mod.loadMap('legacy')!;
    expect(loaded.entities[0].collisionSize).toEqual(modelFootprint('wall'));
  });
});
