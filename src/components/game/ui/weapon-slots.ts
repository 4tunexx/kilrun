/**
 * Test play weapon keys: 1 = long guns, 2 = pistols, 3 = melee (press again
 * for the next one in that slot), mouse wheel = every weapon in turn.
 */
import { useEffect, useRef } from 'react';
import { BARE_HANDS_ITEM, HANDS_ID } from '@shared/weapon-pack';
import { shopCategoryOf, type WeaponPreset } from './weapon-shop';

export type WeaponSlot = 1 | 2 | 3 | 4;

export const WEAPON_SLOT_HINT = '1 Guns · 2 Pistols · 3 Melee · Wheel';

export { HANDS_ID };

/** Putting the weapon away altogether; offered in Play Test. */
export const BARE_HANDS: WeaponPreset = {
  id: HANDS_ID,
  label: 'Bare hands',
  description: 'No weapon, just punches',
  icon: null,
  accentClass: 'border-slate-400/60 bg-slate-500/15 hover:bg-slate-500/25',
  kind: 'melee',
  damage: BARE_HANDS_ITEM.damage,
  range: BARE_HANDS_ITEM.range,
  cooldownMs: BARE_HANDS_ITEM.cooldownMs,
  coneRadians: BARE_HANDS_ITEM.coneRadians,
  shopPrice: 0,
};

type Item = Pick<WeaponPreset, 'id' | 'kind'>;

export function slotOf(item: Item): WeaponSlot {
  if (item.id === HANDS_ID) return 4;
  const category = shopCategoryOf(item);
  return category === 'melee' ? 3 : category === 'pistol' ? 2 : 1;
}

export function pickWeapon<T extends Item>(
  items: T[],
  currentId: string | undefined,
  request: { slot: WeaponSlot; last?: string } | { step: 1 | -1 }
): T | null {
  if ('step' in request) {
    if (!items.length) return null;
    const at = items.findIndex((i) => i.id === currentId);
    if (at < 0) return items[0]!;
    return items[(at + request.step + items.length) % items.length]!;
  }
  const inSlot = items.filter((i) => slotOf(i) === request.slot);
  const at = inSlot.findIndex((i) => i.id === currentId);
  if (at >= 0) return inSlot[(at + 1) % inSlot.length]!;
  return inSlot.find((i) => i.id === request.last) ?? inSlot[0] ?? null;
}

export function useWeaponSlots(options: {
  enabled: boolean;
  items: () => WeaponPreset[];
  currentId: () => string | undefined;
  equip: (preset: WeaponPreset) => void;
  /** Key codes already used by a binding or custom move. */
  taken: () => string[];
}) {
  const ref = useRef(options);
  ref.current = options;
  const enabled = options.enabled;
  useEffect(() => {
    if (!enabled) return;
    const last: Partial<Record<WeaponSlot, string>> = {};
    /** A pick still loading or on its way to the server. */
    let pending: { id: string; at: number } | null = null;
    let wheelAt = 0;
    const current = () =>
      pending && performance.now() - pending.at < 700 ? pending.id : ref.current.currentId();
    const take = (request: Parameters<typeof pickWeapon>[2]) => {
      const now = current();
      const items = ref.current.items();
      const held = items.find((i) => i.id === now);
      if (held) last[slotOf(held)] = held.id;
      const next = pickWeapon(items, now, 'slot' in request ? { ...request, last: last[request.slot] } : request);
      if (!next || next.id === now) return;
      pending = { id: next.id, at: performance.now() };
      last[slotOf(next)] = next.id;
      ref.current.equip(next);
    };
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    };
    const onKey = (e: KeyboardEvent) => {
      const slot = ({ Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 } as const)[e.code as 'Digit1'];
      if (!slot || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typing() || ref.current.taken().includes(e.code)) return;
      e.preventDefault();
      take({ slot });
    };
    // Only while aiming in game, so scrolling menus never swaps weapons.
    const onWheel = (e: WheelEvent) => {
      if (!document.pointerLockElement || !e.deltaY) return;
      const now = performance.now();
      if (now - wheelAt < 150) return;
      wheelAt = now;
      take({ step: e.deltaY > 0 ? 1 : -1 });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [enabled]);
}
