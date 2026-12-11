/**
 * Pure rules for owning / equipping power-ups (no database), so the purchase
 * and equip behaviour is unit-tested apart from Prisma.
 */
import {
  POWERUP_MAX_SLOTS,
  POWERUP_MAX_STACK,
  POWERUP_TRAIL_SLOT,
  isExpired,
  isListedInShop,
  purchaseGate,
  type PowerupDef,
} from '@shared/powerups';

export interface OwnedEntry {
  slug: string;
  quantity: number;
  slot: number | null;
  /** Epoch ms ownership ends; null/undefined = permanent. */
  expiresAt?: number | null;
}

/**
 * When does this owned copy really end? The row's own timestamp, or the
 * definition's fixed date if staff moved it earlier since the grant.
 */
export function effectiveExpiry(rowExpiresAt: number | null | undefined, def: Pick<PowerupDef, 'fixedExpiry'> | undefined): number | null {
  const fixed = def?.fixedExpiry ? Date.parse(def.fixedExpiry) : NaN;
  const own = rowExpiresAt ?? null;
  if (!Number.isFinite(fixed)) return own;
  return own == null ? fixed : Math.min(own, fixed);
}

/** Owned entries still valid at `now` (expired ones vanish from inventory and slots). */
export function liveOwned<T extends OwnedEntry>(
  owned: readonly T[],
  defOf: (slug: string) => Pick<PowerupDef, 'fixedExpiry'> | undefined,
  now: number
): T[] {
  return owned.filter((o) => !isExpired(effectiveExpiry(o.expiresAt, defOf(o.slug)), now));
}

export function stackCapFor(def: PowerupDef): number {
  return Math.min(POWERUP_MAX_STACK, Math.max(1, def.stackLimit));
}

export type BuyCheck = { ok: true; qty: number; total: number } | { ok: false; error: string };

export function checkPurchase(opts: {
  def: PowerupDef | undefined;
  owned: number;
  qty: number;
  vp: number;
  /** Active VIP? (see isVipActive) */
  isVip?: boolean;
  now?: number;
}): BuyCheck {
  const { def, owned, vp } = opts;
  const qty = Math.floor(opts.qty);
  if (!def || !isListedInShop(def, opts.now)) return { ok: false, error: 'This power is not for sale' };
  const gate = purchaseGate(def, opts.isVip === true, opts.now ?? Date.now());
  if (!gate.ok) return gate;
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'Pick at least one' };
  const cap = stackCapFor(def);
  if (owned >= cap) return { ok: false, error: `You already own the maximum (x${cap})` };
  if (owned + qty > cap) return { ok: false, error: `You can only hold x${cap} — buy ${cap - owned} at most` };
  const total = def.vpPrice * qty;
  if (vp < total) return { ok: false, error: 'Not enough VP' };
  return { ok: true, qty, total };
}

export type EquipPlan =
  | { ok: true; slot: number; displaced: string | null }
  | { ok: false; error: string };

/** Where an equip request lands, and which power it bumps out of that slot. */
export function planEquip(
  owned: readonly OwnedEntry[],
  def: PowerupDef | undefined,
  slot: number | null
): EquipPlan {
  if (!def) return { ok: false, error: 'Unknown power' };
  const mine = owned.find((o) => o.slug === def.slug);
  if (!mine || mine.quantity < 1) return { ok: false, error: 'You do not own this power' };
  const isTrail = def.effect === 'trail';
  let target = slot;
  if (target == null) {
    if (isTrail) target = POWERUP_TRAIL_SLOT;
    else {
      const free = Array.from({ length: POWERUP_MAX_SLOTS }, (_, i) => i).find(
        (i) => !owned.some((o) => o.slot === i)
      );
      if (free == null) return { ok: false, error: 'All 5 slots are full — pick a slot to replace' };
      target = free;
    }
  }
  if (!Number.isInteger(target)) return { ok: false, error: 'Bad slot' };
  if (isTrail ? target !== POWERUP_TRAIL_SLOT : target < 0 || target >= POWERUP_MAX_SLOTS) {
    return { ok: false, error: isTrail ? 'Trails go in the trail slot' : 'Pick one of the 5 slots' };
  }
  const occupant = owned.find((o) => o.slot === target && o.slug !== def.slug);
  return { ok: true, slot: target, displaced: occupant?.slug ?? null };
}

/** Quantity left after using one copy; 0 means the row (and its slot) goes away. */
export function afterUse(quantity: number): number {
  return Math.max(0, Math.floor(quantity) - 1);
}
