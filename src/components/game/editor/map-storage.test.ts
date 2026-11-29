import { describe, expect, it } from 'vitest';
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
