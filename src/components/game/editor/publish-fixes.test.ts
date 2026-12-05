import { describe, expect, it } from 'vitest';
import { createEmptyMap, type MapDocument } from './map-document';
import { validateMapForPublish } from './map-validate';
import { buildPublishFix } from './publish-fixes';

const ctx = { at: [0, 0, 0] as [number, number, number], layerId: 'layer' };

/** Presses every offered button until none are left. */
function fixAll(doc: MapDocument) {
  for (let i = 0; i < 20; i++) {
    const fix = validateMapForPublish(doc).find((x) => x.fix)?.fix;
    if (!fix) return doc;
    doc = { ...doc, entities: [...doc.entities, ...buildPublishFix(doc, fix, ctx)] };
  }
  throw new Error('A publish fix did not clear its own check');
}

describe('publish fixes', () => {
  for (const mode of ['deathrun', 'horde', 'competitive'] as const) {
    it(`clears every fixable check on a ${mode} map stripped of markers`, () => {
      const base = createEmptyMap(`${mode} test`, mode);
      const stripped = { ...base, entities: base.entities.filter((e) => e.kind === 'prop') };
      const done = fixAll(stripped);
      expect(validateMapForPublish(done).some((i) => i.fix)).toBe(false);
      expect(new Set(done.entities.map((e) => e.id)).size).toBe(done.entities.length);
    });
  }
});

describe('new maps', () => {
  it('do not warn about their own finish pad', () => {
    const issues = validateMapForPublish(createEmptyMap('t', 'deathrun'));
    expect(issues.filter((i) => i.message.includes('no model assigned'))).toEqual([]);
  });
});
