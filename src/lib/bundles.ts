/** Pricing helpers for admin-made shop bundles. Pure, no database. */

export const DEFAULT_BUNDLE_DISCOUNT_PCT = 20;

/** Sum of the parts. */
export function bundleValue(prices: readonly number[]): number {
  return prices.reduce((sum, p) => sum + Math.max(0, Math.round(p || 0)), 0);
}

/** The price the admin form starts from: the total less a discount, rounded to a tidy 5 VP. */
export function suggestBundlePrice(total: number, discountPct = DEFAULT_BUNDLE_DISCOUNT_PCT): number {
  if (!(total > 0)) return 0;
  const pct = Math.min(90, Math.max(0, discountPct));
  const raw = total * (1 - pct / 100);
  return Math.max(1, Math.round(raw / 5) * 5);
}

/** How much a player saves, in VP and percent. */
export function bundleSavings(total: number, price: number): { vp: number; pct: number } {
  if (!(total > 0) || price >= total) return { vp: 0, pct: 0 };
  return { vp: total - price, pct: Math.round(((total - price) / total) * 100) };
}

export interface BundleInput {
  name: string;
  description?: string;
  imageUrl?: string | null;
  vpPrice: number;
  itemIds: string[];
  powerupSlugs: string[];
  isAvailable: boolean;
  sortOrder?: number;
  listFrom?: string | null;
  listUntil?: string | null;
}

export type BundleCheck = { ok: true; value: Required<Omit<BundleInput, 'imageUrl' | 'listFrom' | 'listUntil'>> & { imageUrl: string | null; listFrom: Date | null; listUntil: Date | null } } | { ok: false; error: string };

function dateOrNull(v: unknown): Date | null | 'bad' {
  if (v == null || v === '') return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? 'bad' : d;
}

export function checkBundleInput(input: BundleInput): BundleCheck {
  const name = String(input.name ?? '').trim().slice(0, 80);
  if (!name) return { ok: false, error: 'Give the bundle a name' };
  const itemIds = [...new Set((input.itemIds ?? []).filter((x) => typeof x === 'string' && x))].slice(0, 40);
  const powerupSlugs = [...new Set((input.powerupSlugs ?? []).filter((x) => typeof x === 'string' && x))].slice(0, 40);
  if (itemIds.length + powerupSlugs.length < 2) return { ok: false, error: 'A bundle needs at least two things in it' };
  const price = Math.round(Number(input.vpPrice));
  if (!Number.isFinite(price) || price < 1 || price > 1_000_000) return { ok: false, error: 'Set a price between 1 and 1,000,000 VP' };
  const from = dateOrNull(input.listFrom);
  const until = dateOrNull(input.listUntil);
  if (from === 'bad' || until === 'bad') return { ok: false, error: 'Check the dates' };
  if (from && until && until <= from) return { ok: false, error: 'The end date must be after the start date' };
  const image = typeof input.imageUrl === 'string' && input.imageUrl.trim() ? input.imageUrl.trim().slice(0, 500) : null;
  return {
    ok: true,
    value: {
      name,
      description: String(input.description ?? '').trim().slice(0, 400),
      imageUrl: image,
      vpPrice: price,
      itemIds,
      powerupSlugs,
      isAvailable: !!input.isAvailable,
      sortOrder: Math.round(Number(input.sortOrder) || 0),
      listFrom: from,
      listUntil: until,
    },
  };
}

/** True when the bundle is on sale right now. */
export function bundleListed(b: { isAvailable: boolean; listFrom?: Date | null; listUntil?: Date | null }, now = Date.now()): boolean {
  if (!b.isAvailable) return false;
  if (b.listFrom && b.listFrom.getTime() > now) return false;
  if (b.listUntil && b.listUntil.getTime() <= now) return false;
  return true;
}
