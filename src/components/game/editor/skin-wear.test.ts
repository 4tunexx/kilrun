import { describe, expect, it } from 'vitest';
import { garmentRef, parseGarment } from './skin-wear';
import { KIT_PREFIX, KIT_MODEL_IDS } from './skin-kit';
import { outfitAttachments, outfitDesign, SKIN_OUTFITS } from './skin-outfits';
import { SKIN_TEMPLATES, templateAttachments } from './skin-templates';

describe('garment names', () => {
  it('round-trips a garment with studs and a flare', () => {
    const g = { x: [0, 0.3] as [number, number], y: [0.1, 0.5] as [number, number], t: 0.02, flare: ['y', 0.5] as ['y', number], studs: [8, 0.05, 0.02] as [number, number, number] };
    expect(parseGarment(garmentRef(g))).toEqual(g);
  });

  it('keeps writing with awkward characters on the right side', () => {
    const ref = garmentRef({ x: [-0.15, 0.15], y: [1, 1.1], t: 0.02, decal: { side: 'back', text: 'A&B = 100%' } });
    expect(parseGarment(ref)?.decal).toEqual({ side: 'back', text: 'A&B = 100%' });
    expect(parseGarment(ref)?.x).toEqual([-0.15, 0.15]);
  });

  it('refuses other models and damaged names', () => {
    expect(parseGarment('kit:cap')).toBeNull();
    expect(parseGarment('wear:x=0,1')).toBeNull();
  });
});

describe('skin templates', () => {
  it('every template gives parts with their own ids', () => {
    for (const template of SKIN_TEMPLATES) {
      const parts = templateAttachments(template);
      expect(parts.length, template.id).toBeGreaterThan(0);
      expect(new Set(parts.map((p) => p.id)).size, template.id).toBe(parts.length);
      for (const part of parts) {
        if (part.model?.startsWith(KIT_PREFIX)) expect(KIT_MODEL_IDS, template.id).toContain(part.model.slice(KIT_PREFIX.length));
        if (part.model?.startsWith('wear:')) expect(parseGarment(part.model), template.id).not.toBeNull();
      }
    }
    expect(new Set(SKIN_TEMPLATES.map((t) => t.id)).size).toBe(SKIN_TEMPLATES.length);
  });

  it('whole looks use real pieces, one to a body part, and fit in a match', () => {
    for (const outfit of SKIN_OUTFITS) {
      expect(outfitDesign(outfit).order.length, outfit.id).toBe(outfit.pieces.length);
      expect(new Set(outfitDesign(outfit).order).size, outfit.id).toBe(outfit.pieces.length);
      const parts = outfitAttachments(outfit);
      expect(parts.length, outfit.id).toBeLessThanOrEqual(16);
      expect(new Set(parts.map((p) => p.id)).size, outfit.id).toBe(parts.length);
    }
  });
});
