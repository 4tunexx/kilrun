import { describe, expect, it, vi } from 'vitest';
import type { MapDocument } from '@/components/game/editor/map-document';
import { findCloudMap, stripInlineDataUrls, throwIfInlineAssetsStripped } from '@/lib/game-map-core';

describe('stripInlineDataUrls', () => {
  it('collects heavy data: fields', () => {
    const heavy = `data:model/gltf-binary;base64,${'A'.repeat(9000)}`;
    const { strippedKeys, doc } = stripInlineDataUrls({
      entities: [{ id: 'e1', customModelUrl: heavy }],
    } as unknown as MapDocument);
    expect(strippedKeys).toContain('customModelUrl');
    expect((doc.entities[0] as { customModelUrl?: string }).customModelUrl).toBeUndefined();
  });
});

describe('throwIfInlineAssetsStripped', () => {
  it('throws with field names when anything was stripped', () => {
    expect(() => throwIfInlineAssetsStripped(['customModelUrl', 'customModelUrl'])).toThrow(
      /inline files \(customModelUrl\)/
    );
  });

  it('no-ops when nothing was stripped', () => {
    expect(() => throwIfInlineAssetsStripped([])).not.toThrow();
  });
});

const db = (rows: Array<{ id: string; localId: string | null; mode: string }>) => ({
  gameMap: {
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
      rows.find((r) => Object.entries(where).every(([k, v]) => r[k as keyof typeof r] === v)) ?? null),
  },
}) as unknown as Parameters<typeof findCloudMap>[0];

const ID = '6b29dc68aae7e1ef79772c9f';

describe('findCloudMap', () => {
  it('finds a row saved without a local id by its database id', async () => {
    const found = await findCloudMap(db([{ id: ID, localId: null, mode: 'horde' }]), ID, 'horde');
    expect(found?.id).toBe(ID);
  });

  it('prefers the local id match and does not invent one', async () => {
    const rows = [{ id: ID, localId: null, mode: 'horde' }, { id: 'b', localId: ID, mode: 'horde' }];
    expect((await findCloudMap(db(rows), ID, 'horde'))?.id).toBe('b');
    expect(await findCloudMap(db(rows), 'map_abc', 'horde')).toBeNull();
  });
});
