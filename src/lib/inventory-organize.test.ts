import { describe, expect, it } from 'vitest';
import { defaultAttachment, skinConfigToJson, type SkinAttachSlot } from '@/lib/player-skins';
import { isNewItem, matchesInventorySearch, setPieces } from './inventory-organize';

const set = (...slots: SkinAttachSlot[]) =>
  skinConfigToJson({
    id: 's',
    name: 'Ninja',
    baseModelKey: 'any',
    primarySlot: slots[0]!,
    attachments: slots.map((s, i) => ({ ...defaultAttachment(s, s), id: `${s}${i}` })),
    createdAt: '',
    updatedAt: '',
  });

describe('inventory organising', () => {
  it('splits a set into one piece per slot', () => {
    expect(setPieces(set('hat', 'gloves', 'gloves')).map((p) => p.slot)).toEqual(['skin_hat', 'skin_gloves']);
  });

  it('keeps single pieces and costumes whole', () => {
    expect(setPieces(set('gloves', 'gloves'))).toEqual([]);
    expect(setPieces(set('fullbody', 'hat'))).toEqual([]);
  });

  it('searches every word and marks recent items', () => {
    const item = { itemName: 'Gold Crown', cosmeticSlot: 'skin_hat' };
    expect(matchesInventorySearch(item, 'crown hat')).toBe(true);
    expect(matchesInventorySearch(item, 'crown boots')).toBe(false);
    expect(isNewItem(new Date(Date.now() - 3600_000))).toBe(true);
    expect(isNewItem('2020-01-01')).toBe(false);
  });
});
