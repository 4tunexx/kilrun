'use client';

/**
 * The loadout: your character with every slot around it. Pick a slot to see
 * what you own for it, click an item to try it on, then equip.
 */
import { useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { resolveShopImageUrl } from '@/lib/shop-images';
import type { SkinAttachment } from '@/lib/player-skins';
import {
  WEAPON_SKIN_CLASSES,
  finishClassOfItem,
  skinnedWeaponLabel,
  weaponClassOfItem,
} from '@/lib/weapon-skin-slots';
import { isNewItem, matchesInventorySearch } from '@/lib/inventory-organize';
import { saveOutfit, wearOutfit, type SavedOutfit } from '@/lib/inventory-actions';
import { getMyOutfits } from '@/lib/reads';
import { InventoryAvatarPreview, previewAttachmentsFor } from './inventory-avatar-preview';

export interface LoadoutItem {
  id: string;
  itemName: string;
  itemCategory: string;
  cosmeticSlot: string | null;
  cosmeticConfig: unknown;
  imageUrl: string | null;
  isEquipped: boolean;
  isFavorite: boolean;
  acquiredAt: Date | string;
}

interface Slot {
  id: string;
  label: string;
  holds: (item: LoadoutItem) => boolean;
}

const worn = (label: string, ...slots: string[]): Slot => ({
  id: slots[0]!,
  label,
  holds: (i) => !finishClassOfItem(i) && slots.includes(i.cosmeticSlot ?? ''),
});

const LEFT: Slot[] = [
  worn('Hat', 'skin_hat'),
  worn('Hair', 'skin_hair'),
  worn('Face', 'skin_glasses', 'skin_face', 'skin_eyebrow', 'skin_mustache'),
  worn('Torso', 'skin_torso'),
  worn('Gloves', 'skin_gloves'),
];
const RIGHT: Slot[] = [
  worn('Pants', 'skin_pants'),
  worn('Shoes', 'skin_boots'),
  worn('Back', 'skin_back'),
  worn('Tail & extras', 'skin_tail', 'skin_horn', 'skin_addon'),
  worn('Full body', 'skin_fullbody', 'skin_body'),
];
const WEAPONS: Slot[] = WEAPON_SKIN_CLASSES.map((c) => ({
  id: `weapon_${c.id}`,
  label: `${c.label} skin`,
  holds: (i) => weaponClassOfItem(i) === c.id,
}));
const ALL = [...LEFT, ...RIGHT, ...WEAPONS];

export function InventoryLoadout({
  items,
  equipped,
  busyId,
  query,
  onEquip,
  onUnequip,
  onFavorite,
  onChanged,
  onError,
  modelUrl,
  clipName,
}: {
  items: LoadoutItem[];
  equipped: SkinAttachment[];
  busyId: string | null;
  query: string;
  onEquip: (item: LoadoutItem) => void;
  onUnequip: (item: LoadoutItem) => void;
  onFavorite: (item: LoadoutItem) => void;
  onChanged: (message: string) => Promise<void>;
  onError: (error: unknown) => void;
  modelUrl: string | null;
  clipName?: string;
}) {
  const [slotId, setSlotId] = useState(LEFT[0]!.id);
  const [tryId, setTryId] = useState<string | null>(null);
  const [outfits, setOutfits] = useState<SavedOutfit[]>([null, null, null]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMyOutfits().then(setOutfits).catch(() => {});
  }, []);

  const slot = ALL.find((s) => s.id === slotId)!;
  const choices = useMemo(
    () =>
      items
        .filter((i) => i.cosmeticSlot && slot.holds(i))
        .filter((i) => matchesInventorySearch(i, query, skinnedWeaponLabel(i) ?? ''))
        .sort((a, b) => Number(b.isEquipped) - Number(a.isEquipped) || Number(b.isFavorite) - Number(a.isFavorite)),
    [items, slot, query]
  );

  // A weapon slot shows that weapon in hand; otherwise whatever is being tried on.
  const shown =
    items.find((i) => i.id === tryId) ??
    (slotId.startsWith('weapon_') ? (items.find((i) => i.isEquipped && slot.holds(i)) ?? null) : null);

  const outfitAction = async (action: () => Promise<string>) => {
    setSaving(true);
    try {
      await onChanged(await action());
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };

  const tile = (s: Slot) => {
    const item = items.find((i) => i.isEquipped && s.holds(i));
    const image = item ? resolveShopImageUrl(item.imageUrl) : null;
    const owned = items.filter((i) => i.cosmeticSlot && s.holds(i)).length;
    return (
      <button
        key={s.id}
        type="button"
        aria-pressed={slotId === s.id}
        onClick={() => {
          setSlotId(s.id);
          setTryId(null);
        }}
        className={cn(
          'flex w-full items-center gap-2 rounded-lg border p-1.5 text-left transition-colors',
          slotId === s.id ? 'border-primary bg-primary/15' : 'border-white/10 bg-slate-900/70 hover:border-primary/50'
        )}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-950 text-[11px] font-bold text-slate-500">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="h-full w-full object-contain" />
          ) : (
            owned
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">{s.label}</span>
          <span className={cn('block truncate text-[11px] font-semibold', item ? 'text-white' : 'text-slate-500')}>
            {item?.itemName ?? (owned ? 'Empty' : 'Nothing owned')}
          </span>
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1">
      <div className="grid shrink-0 grid-cols-2 gap-3 md:grid-cols-[190px_1fr_190px]">
        <div className="space-y-1.5">{LEFT.map(tile)}</div>
        <div className="relative order-first col-span-2 min-h-[320px] overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-slate-900/80 to-slate-950 md:order-none md:col-span-1">
          <InventoryAvatarPreview
            className="absolute inset-0"
            attachments={previewAttachmentsFor(equipped, shown)}
            modelUrl={modelUrl}
            defaultClipName={clipName}
            spinSpeed={0.35}
          />
          {shown && !shown.isEquipped && (
            <span className="absolute left-2 top-2 rounded-md bg-amber-500 px-2 py-1 text-[10px] font-black uppercase text-black">
              Trying on · {shown.itemName}
            </span>
          )}
        </div>
        <div className="space-y-1.5">{RIGHT.map(tile)}</div>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">{WEAPONS.map(tile)}</div>

      <div className="shrink-0 rounded-xl border border-white/10 bg-slate-900/60 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">
          {slot.label} · {choices.length} owned
        </p>
        {!choices.length ? (
          <p className="text-xs text-slate-500">
            {query ? 'Nothing matches your search.' : 'You have nothing for this slot yet. The store sells skins for it.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {choices.map((item) => {
              const image = resolveShopImageUrl(item.imageUrl);
              const gun = skinnedWeaponLabel(item);
              return (
                <div
                  key={item.id}
                  className={cn(
                    'relative rounded-lg border bg-slate-950/70 p-2',
                    tryId === item.id ? 'border-amber-400' : item.isEquipped ? 'border-primary/60' : 'border-white/10'
                  )}
                >
                  <button type="button" className="block w-full text-left" title="Try it on" onClick={() => setTryId(item.id)}>
                    {image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={image} alt="" className="h-16 w-full object-contain" />
                    ) : (
                      <span className="block h-16" />
                    )}
                    <span className="mt-1 block truncate text-[11px] font-semibold text-white">{item.itemName}</span>
                    <span className="block truncate text-[9px] text-slate-500">{gun ? `For ${gun}` : ' '}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={item.isFavorite ? 'Remove favourite' : 'Add favourite'}
                    className="absolute right-1 top-1 rounded bg-black/60 p-1"
                    onClick={() => onFavorite(item)}
                  >
                    <Star className={cn('h-3 w-3', item.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-slate-400')} />
                  </button>
                  {isNewItem(item.acquiredAt) && !item.isEquipped && (
                    <span className="absolute left-1 top-1 rounded bg-emerald-500 px-1 text-[9px] font-black text-black">NEW</span>
                  )}
                  <Button
                    size="sm"
                    variant={item.isEquipped ? 'outline' : 'default'}
                    className="mt-1 h-6 w-full text-[10px]"
                    disabled={busyId === item.id}
                    onClick={() => (item.isEquipped ? onUnequip(item) : onEquip(item))}
                  >
                    {item.isEquipped ? 'Unequip' : 'Equip'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 rounded-xl border border-white/10 bg-slate-900/60 p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">Saved outfits</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {outfits.map((outfit, i) => (
            <div key={i} className="flex items-center gap-1 rounded-lg border border-white/10 p-1.5">
              <span className="flex-1 truncate text-[11px] text-slate-300">
                Outfit {i + 1}
                <span className="text-slate-500"> · {outfit ? `${outfit.itemIds.length} items` : 'empty'}</span>
              </span>
              <Button
                size="sm"
                className="h-6 px-2 text-[10px]"
                disabled={!outfit || saving}
                onClick={() =>
                  void outfitAction(async () => {
                    const r = await wearOutfit(i);
                    return r.missing ? `Outfit on, ${r.missing} no longer owned` : `Outfit ${i + 1} on`;
                  })
                }
              >
                Wear
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
                disabled={saving}
                title="Save what you are wearing now"
                onClick={() =>
                  void outfitAction(async () => {
                    setOutfits(await saveOutfit(i));
                    return `Saved as outfit ${i + 1}`;
                  })
                }
              >
                Save
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
