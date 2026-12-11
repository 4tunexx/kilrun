import { describe, expect, it } from 'vitest';
import { filterByPriceBand, lowestPrice, searchShopItems, sortShopItems } from './shop-catalog';

const items = [
  { id: 'a', itemName: 'Gold Frame', itemCategory: 'Frames', itemSku: 'frame_gold', vpPrice: 50, createdAt: '2026-01-01' },
  { id: 'b', itemName: 'Neon Banner', itemCategory: 'Banners', itemSku: 'banner_neon', vpPrice: 300, createdAt: '2026-03-01' },
  { id: 'c', itemName: 'Mythic Sword', itemCategory: 'Weapon Skins', itemSku: 'w_sword', vpPrice: 900, createdAt: '2026-02-01' },
];

describe('shop catalog filters', () => {
  it('filters by price band', () => {
    expect(filterByPriceBand(items, 'under100').map((i) => i.id)).toEqual(['a']);
    expect(filterByPriceBand(items, '100to500').map((i) => i.id)).toEqual(['b']);
    expect(filterByPriceBand(items, 'over500').map((i) => i.id)).toEqual(['c']);
    expect(filterByPriceBand(items, 'any')).toHaveLength(3);
  });

  it('searches name, category and sku, every word must match', () => {
    expect(searchShopItems(items, 'gold').map((i) => i.id)).toEqual(['a']);
    expect(searchShopItems(items, 'banners neon').map((i) => i.id)).toEqual(['b']);
    expect(searchShopItems(items, 'w_sword').map((i) => i.id)).toEqual(['c']);
    expect(searchShopItems(items, 'gold sword')).toHaveLength(0);
    expect(searchShopItems(items, '  ')).toHaveLength(3);
  });

  it('sorts newest, cheapest and most expensive', () => {
    expect(sortShopItems(items, 'newest').map((i) => i.id)).toEqual(['b', 'c', 'a']);
    expect(sortShopItems(items, 'cheapest').map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(sortShopItems(items, 'highest').map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('finds the lowest price', () => {
    expect(lowestPrice(items)).toBe(50);
    expect(lowestPrice([])).toBeNull();
  });
});
