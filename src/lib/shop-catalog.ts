/**
 * Storefront category tabs, sorting, and fire-sale helpers.
 */
import { isWeaponItem, WEAPON_SKIN_CLASSES, weaponClassOfItem } from '@/lib/weapon-skin-slots';

export type ShopTabId =
  | 'fire'
  | 'banners'
  | 'frames'
  | 'nickname'
  | 'skins'
  | 'weapons'
  | 'perks'
  | 'boosts'
  | 'emotes'
  | 'other'
  | 'all';

export type ShopSortId = 'popular' | 'cheapest' | 'highest' | 'newest';

export const SHOP_TABS: { id: ShopTabId; label: string }[] = [
  { id: 'fire', label: 'Fire Sale' },
  { id: 'all', label: 'All' },
  { id: 'banners', label: 'Banners' },
  { id: 'frames', label: 'Avatar Frames' },
  { id: 'nickname', label: 'Nickname Effects' },
  { id: 'skins', label: 'Character Skins' },
  { id: 'weapons', label: 'Weapon Skins' },
  { id: 'perks', label: 'Perks' },
  { id: 'boosts', label: 'Boosts' },
  { id: 'emotes', label: 'Emotes' },
  { id: 'other', label: 'Other' },
];

export const SHOP_SORTS: { id: ShopSortId; label: string }[] = [
  { id: 'popular', label: 'Popular' },
  { id: 'newest', label: 'Newest' },
  { id: 'cheapest', label: 'Cheapest first' },
  { id: 'highest', label: 'Most expensive first' },
];

export type ShopPriceBandId = 'any' | 'under100' | '100to500' | 'over500';

export const SHOP_PRICE_BANDS: { id: ShopPriceBandId; label: string; min: number; max: number }[] = [
  { id: 'any', label: 'Any price', min: 0, max: Infinity },
  { id: 'under100', label: 'Under 100', min: 0, max: 99 },
  { id: '100to500', label: '100 – 500', min: 100, max: 500 },
  { id: 'over500', label: '500+', min: 501, max: Infinity },
];

/** Keep items whose current price (after any sale) is inside the band. */
export function filterByPriceBand<T extends StoreItemLike>(items: T[], band: ShopPriceBandId, now = new Date()): T[] {
  const b = SHOP_PRICE_BANDS.find((x) => x.id === band);
  if (!b || band === 'any') return items;
  return items.filter((i) => {
    const p = getEffectiveVpPrice(i, now);
    return p >= b.min && p <= b.max;
  });
}

/** Case-insensitive match on name, category and SKU. Empty query keeps everything. */
export function searchShopItems<T extends StoreItemLike & { itemName?: string | null; itemSku?: string | null }>(
  items: T[],
  query: string
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const hay = `${i.itemName ?? ''} ${i.itemCategory ?? ''} ${i.itemSku ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Lowest current price in a list, or null when empty. */
export function lowestPrice<T extends StoreItemLike>(items: T[], now = new Date()): number | null {
  let best: number | null = null;
  for (const i of items) {
    const p = getEffectiveVpPrice(i, now);
    if (best === null || p < best) best = p;
  }
  return best;
}

export type StoreItemLike = {
  itemCategory?: string | null;
  cosmeticSlot?: string | null;
  vpPrice?: number;
  purchaseCount?: number | null;
  fireSalePercent?: number | null;
  fireSaleEndsAt?: Date | string | null;
  createdAt?: Date | string | null;
  id?: string;
  cosmeticConfig?: unknown;
};

/** Normalize free-form category / slot into a shop tab. */
export function resolveShopTab(item: StoreItemLike): Exclude<ShopTabId, 'fire' | 'all'> {
  const slot = (item.cosmeticSlot || '').toLowerCase();
  if (slot === 'banner') return 'banners';
  if (slot === 'frame') return 'frames';
  if (slot === 'nickname') return 'nickname';
  if (isWeaponItem(item)) return 'weapons';
  if (slot === 'skin' || slot.startsWith('skin_')) return 'skins';

  const cat = (item.itemCategory || '').toLowerCase();
  if (cat.includes('banner')) return 'banners';
  if (cat.includes('frame')) return 'frames';
  if (cat.includes('nickname') || cat.includes('nick')) return 'nickname';
  if (cat.includes('weapon')) return 'weapons';
  if (cat.includes('skin') || cat.includes('hat') || cat.includes('outfit')) return 'skins';
  if (cat.includes('perk')) return 'perks';
  if (cat.includes('boost') || cat.includes('xp')) return 'boosts';
  if (cat.includes('emote')) return 'emotes';
  if (cat.includes('cosmetic')) return 'other';
  return 'other';
}

const CHARACTER_GROUPS: { id: string; label: string; slots: string[] }[] = [
  { id: 'full', label: 'Full body', slots: ['skin_fullbody', 'skin_body'] },
  {
    id: 'head',
    label: 'Head',
    slots: ['skin_hat', 'skin_hair', 'skin_glasses', 'skin_eyebrow', 'skin_mustache', 'skin_face'],
  },
  { id: 'outfit', label: 'Outfit', slots: ['skin_torso', 'skin_pants', 'skin_boots', 'skin_gloves'] },
  { id: 'extra', label: 'Extras', slots: ['skin_back', 'skin_tail', 'skin_horn', 'skin_addon'] },
];

/** Second-level filter inside the character and weapon skin tabs. */
export function shopSubGroup(item: StoreItemLike): string {
  if (resolveShopTab(item) === 'weapons') return weaponClassOfItem(item) ?? 'other';
  const slot = (item.cosmeticSlot || '').toLowerCase();
  return CHARACTER_GROUPS.find((g) => g.slots.includes(slot))?.id ?? 'other';
}

/** Chips for a skin tab: only groups that actually have items. */
export function shopSubGroups<T extends StoreItemLike>(
  items: T[],
  tab: ShopTabId
): { id: string; label: string; count: number }[] {
  if (tab !== 'skins' && tab !== 'weapons') return [];
  const groups = [
    ...(tab === 'weapons' ? WEAPON_SKIN_CLASSES : CHARACTER_GROUPS),
    { id: 'other', label: 'Other' },
  ];
  const inTab = filterByShopTab(items, tab);
  return groups
    .map((g) => ({
      id: g.id as string,
      label: g.label,
      count: inTab.filter((i) => shopSubGroup(i) === g.id).length,
    }))
    .filter((g) => g.count > 0);
}

export function isFireSaleActive(item: StoreItemLike, now = new Date()): boolean {
  const pct = item.fireSalePercent ?? 0;
  if (pct <= 0 || pct > 90) return false;
  if (!item.fireSaleEndsAt) return false;
  const ends = new Date(item.fireSaleEndsAt);
  return !Number.isNaN(ends.getTime()) && ends.getTime() > now.getTime();
}

/** Sale price after fire-sale %, or full vpPrice. */
export function getEffectiveVpPrice(item: StoreItemLike, now = new Date()): number {
  const base = Math.max(0, item.vpPrice ?? 0);
  if (!isFireSaleActive(item, now)) return base;
  const pct = Math.min(90, Math.max(1, item.fireSalePercent ?? 0));
  return Math.max(1, Math.round(base * (1 - pct / 100)));
}

export function filterByShopTab<T extends StoreItemLike>(
  items: T[],
  tab: ShopTabId,
  now = new Date()
): T[] {
  if (tab === 'all') return items;
  if (tab === 'fire') return items.filter((i) => isFireSaleActive(i, now));
  return items.filter((i) => resolveShopTab(i) === tab);
}

export function sortShopItems<T extends StoreItemLike>(
  items: T[],
  sort: ShopSortId,
  now = new Date()
): T[] {
  const copy = [...items];
  switch (sort) {
    case 'cheapest':
      return copy.sort(
        (a, b) => getEffectiveVpPrice(a, now) - getEffectiveVpPrice(b, now)
      );
    case 'highest':
      return copy.sort(
        (a, b) => getEffectiveVpPrice(b, now) - getEffectiveVpPrice(a, now)
      );
    case 'newest':
      return copy.sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
    case 'popular':
    default:
      return copy.sort((a, b) => {
        const pa = a.purchaseCount ?? 0;
        const pb = b.purchaseCount ?? 0;
        if (pb !== pa) return pb - pa;
        return getEffectiveVpPrice(a, now) - getEffectiveVpPrice(b, now);
      });
  }
}

export function formatFireSaleCountdown(endsAt: Date | string, now = new Date()): string {
  const ends = new Date(endsAt).getTime();
  const ms = Math.max(0, ends - now.getTime());
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}
