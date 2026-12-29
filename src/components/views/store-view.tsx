'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Eye,
  Flame,
  Frame,
  Gift,
  LayoutGrid,
  Loader2,
  PackagePlus,
  Search,
  Shirt,
  Smile,
  Sparkles,
  Sword,
  Trophy,
  Type,
  X,
  Zap,
  Image as ImageIcon,
  Star,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PowerupShopSection } from '@/components/powerups/powerup-shop-section';
import {
  getStoreItems,
  getAvailableSlotPacks,
  getAvailableCases,
  getShopBundles,
} from '@/lib/reads';
import { purchaseSlotPack, purchaseStoreItem } from '@/lib/social-actions';
import type { StoreItem } from '@/generated/prisma';
import {
  filterByPriceBand,
  filterByShopTab,
  formatFireSaleCountdown,
  lowestPrice,
  SHOP_PRICE_BANDS,
  searchShopItems,
  type ShopPriceBandId,
  getEffectiveVpPrice,
  isFireSaleActive,
  SHOP_SORTS,
  SHOP_TABS,
  shopSubGroup,
  shopSubGroups,
  sortShopItems,
  type ShopSortId,
  type ShopTabId,
} from '@/lib/shop-catalog';
import { StoreItemPreview } from '@/components/store-item-preview';
import { SkinInspectDialog } from '@/components/skin-inspect-dialog';
import { skinViewForItem } from '@/lib/skin-view';
import { purchaseCrateFromShop, type CaseDto } from '@/lib/case-actions';
import { CrateContentsPreview } from '@/components/crate-contents-preview';
import { useToast } from '@/hooks/use-toast';
import { BundleCard } from '@/components/bundle-card';
import { purchaseBundle, type BundleDto } from '@/lib/bundle-actions';
import { cn } from '@/lib/utils';

type CatalogItem = StoreItem & {
  purchaseCount?: number;
  fireSalePercent?: number;
  fireSaleEndsAt?: Date | string | null;
  createdAt?: Date | string | null;
}

type ShopView = 'home' | ShopTabId | 'crates' | 'powerups' | 'slots' | 'bundles';

const PANEL_META: Record<string, { icon: LucideIcon; blurb: string; from: string; to: string }> = {
  bundles: { icon: Gift, blurb: 'Several items, one price', from: '#0ea5e9', to: '#a78bfa' },
  fire: { icon: Flame, blurb: 'Limited-time discounts', from: '#ea580c', to: '#dc2626' },
  crates: { icon: Gift, blurb: 'Open for random loot', from: '#d97706', to: '#facc15' },
  powerups: { icon: Zap, blurb: 'Equip in-game powers', from: '#7c3aed', to: '#22d3ee' },
  skins: { icon: Shirt, blurb: 'Dress your runner', from: '#2563eb', to: '#38bdf8' },
  weapons: { icon: Sword, blurb: 'Weapon finishes', from: '#475569', to: '#94a3b8' },
  banners: { icon: ImageIcon, blurb: 'Profile banners', from: '#0f766e', to: '#34d399' },
  frames: { icon: Frame, blurb: 'Avatar frames', from: '#be185d', to: '#f472b6' },
  nickname: { icon: Type, blurb: 'Name effects', from: '#9333ea', to: '#e879f9' },
  perks: { icon: Shield, blurb: 'Permanent perks', from: '#0369a1', to: '#22d3ee' },
  boosts: { icon: Sparkles, blurb: 'XP, VP and chat boosters', from: '#16a34a', to: '#84cc16' },
  emotes: { icon: Smile, blurb: 'Stickers for chat and profile', from: '#db2777', to: '#fb923c' },
  slots: { icon: PackagePlus, blurb: 'More inventory room', from: '#059669', to: '#2dd4bf' },
  other: { icon: Star, blurb: 'Everything else', from: '#52525b', to: '#a1a1aa' },
};

function FireSaleCountdown({ endsAt }: { endsAt: Date | string }) {
  const [label, setLabel] = useState(() => formatFireSaleCountdown(endsAt));
  useEffect(() => {
    const tick = () => setLabel(formatFireSaleCountdown(endsAt));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  return (
    <span className="tabular-nums font-semibold text-amber-200 drop-shadow">
      {label}
    </span>
  );
}

export default function StoreView({
  userId,
  username,
  avatarUrl,
}: {
  userId?: string;
  /** Live viewer identity for nickname / frame previews. */
  username?: string;
  avatarUrl?: string;
}) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [view, setView] = useState<ShopView>('home');
  const [query, setQuery] = useState('');
  const [band, setBand] = useState<ShopPriceBandId>('any');
  const [group, setGroup] = useState('all');
  const [inspecting, setInspecting] = useState<CatalogItem | null>(null);
  const inspectView = useMemo(() => (inspecting ? skinViewForItem(inspecting) : null), [inspecting]);
  const [sort, setSort] = useState<ShopSortId>('popular');
  const [crates, setCrates] = useState<CaseDto[]>([]);
  const [, setCratesLoading] = useState(true);
  const [buyingCrateId, setBuyingCrateId] = useState<string | null>(null);
  const [slotPacks, setSlotPacks] = useState<Awaited<ReturnType<typeof getAvailableSlotPacks>>>([]);
  const [buyingSlotPackId, setBuyingSlotPackId] = useState<string | null>(null);
  const [bundles, setBundles] = useState<BundleDto[]>([]);
  const [buyingBundleId, setBuyingBundleId] = useState<string | null>(null);
  const reloadBundles = () =>
    getShopBundles()
      .then(setBundles)
      .catch(() => setBundles([]));
  useEffect(() => {
    void reloadBundles();
  }, [userId]);
  const buyBundle = async (b: BundleDto) => {
    setBuyingBundleId(b.id);
    try {
      const res = await purchaseBundle(b.id);
      if (!res.ok) toast({ title: res.error, variant: 'destructive' });
      else toast({ title: `Purchased ${res.name}`, description: `${res.price} VP · find it in your Inventory` });
      await reloadBundles();
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Purchase failed', variant: 'destructive' });
    } finally {
      setBuyingBundleId(null);
    }
  };
  const { toast } = useToast();

  useEffect(() => {
    let isMounted = true;
    getStoreItems()
      .then((data) => {
        if (!isMounted) return;
        setItems(data as CatalogItem[]);
        setIsLoading(false);
      })
      .catch(() => {
        if (!isMounted) return;
        setIsLoading(false);
        toast({
          title: 'Failed to load store',
          variant: 'destructive',
        });
      });
    return () => {
      isMounted = false;
    };
  }, [userId, toast]);

  const reloadCrates = () => {
    setCratesLoading(true);
    return getAvailableCases('shop')
      .then(setCrates)
      .catch(() => setCrates([]))
      .finally(() => setCratesLoading(false));
  };

  useEffect(() => {
    void reloadCrates();
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    getAvailableSlotPacks()
      .then((data) => {
        if (mounted) setSlotPacks(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [userId]);

  const buySlotPack = async (packId: string) => {
    setBuyingSlotPackId(packId);
    try {
      const res = await purchaseSlotPack(packId);
      if (!res.ok) {
        toast({ title: res.error ?? 'Purchase failed', variant: 'destructive' });
      } else {
        toast({ title: `+${res.slotsAdded} inventory slots`, description: `${res.price} VP` });
      }
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Purchase failed',
        variant: 'destructive',
      });
    } finally {
      setBuyingSlotPackId(null);
    }
  };

  const buyCrate = async (c: CaseDto) => {
    setBuyingCrateId(c.id);
    try {
      await purchaseCrateFromShop(c.id);
      toast({ title: `Purchased ${c.name}`, description: 'Open it from your Inventory.' });
      await reloadCrates();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Purchase failed',
        variant: 'destructive',
      });
    } finally {
      setBuyingCrateId(null);
    }
  };

  const fireCount = useMemo(
    () => items.filter((i) => isFireSaleActive(i)).length,
    [items]
  );

  const tab: ShopTabId = view === 'home' || view === 'crates' || view === 'powerups' || view === 'slots' || view === 'bundles' ? 'all' : view;
  const searching = query.trim().length > 0;

  const panels = useMemo(() => {
    const out: { id: ShopView; label: string; count: number; from: number | null }[] = [];
    if (bundles.length) {
      out.push({ id: 'bundles', label: 'Bundles', count: bundles.length, from: Math.min(...bundles.map((b) => b.vpPrice)) });
    }
    if (fireCount > 0) {
      const fire = filterByShopTab(items, 'fire');
      out.push({ id: 'fire', label: 'Fire Sale', count: fire.length, from: lowestPrice(fire) });
    }
    for (const t of SHOP_TABS) {
      if (t.id === 'fire' || t.id === 'all') continue;
      const list = filterByShopTab(items, t.id);
      if (list.length) out.push({ id: t.id, label: t.label, count: list.length, from: lowestPrice(list) });
    }
    if (crates.length) {
      out.push({ id: 'crates', label: 'Crates', count: crates.length, from: Math.min(...crates.map((c) => c.vpPrice)) });
    }
    out.push({ id: 'powerups', label: 'Power-Ups', count: 0, from: null });
    if (slotPacks.length) {
      out.push({ id: 'slots', label: 'Inventory Slots', count: slotPacks.length, from: Math.min(...slotPacks.map((x) => x.vpPrice)) });
    }
    return out;
  }, [items, fireCount, crates, slotPacks, bundles]);

  const groups = useMemo(() => shopSubGroups(items, tab), [items, tab]);
  const activeGroup = groups.some((g) => g.id === group) ? group : 'all';

  const displayed = useMemo(() => {
    const inTab = filterByShopTab(items, tab);
    const grouped =
      activeGroup === 'all' ? inTab : inTab.filter((i) => shopSubGroup(i) === activeGroup);
    return sortShopItems(filterByPriceBand(searchShopItems(grouped, query), band), sort);
  }, [items, tab, sort, activeGroup, query, band]);

  const newest = useMemo(() => sortShopItems(items, 'newest').slice(0, 4), [items]);
  const onSale = useMemo(() => filterByShopTab(items, 'fire').slice(0, 4), [items]);

  const buy = async (item: CatalogItem) => {
    setBuyingId(item.id);
    try {
      const result = await purchaseStoreItem(item.id);
      if (!result.ok) {
        toast({ title: result.error ?? 'Purchase failed', variant: 'destructive' });
      } else {
        const price = 'price' in result ? result.price : getEffectiveVpPrice(item);
        toast({ title: `Purchased ${item.itemName}`, description: `${price} VP` });
        const refreshed = await getStoreItems();
        setItems(refreshed as CatalogItem[]);
      }
    } catch {
      toast({ title: 'Purchase failed', variant: 'destructive' });
    } finally {
      setBuyingId(null);
    }
  };

  const renderItem = (item: CatalogItem) => {
  const onFire = isFireSaleActive(item);
  const effective = getEffectiveVpPrice(item);
  const vipOnly = item.unlockType === 'vip_shop';
  const earned = Boolean(item.unlockType && item.unlockType !== 'purchase' && !vipOnly);
  const earnedLabel = earned
    ? {
        event: 'Event reward',
        mission: 'Mission reward',
        achievement: 'Achievement reward',
        badge: 'Badge reward',
        vip_perk: 'Free with VIP',
      }[item.unlockType as string] ?? 'Reward'
    : null;
  const eventLive =
    item.eventEndsAt &&
    new Date(item.eventEndsAt).getTime() > Date.now();
  return (
    <Card
      key={item.id}
      className={cn(
        'bg-slate-900/60 backdrop-blur-md border-slate-700/30 hover:border-primary/50 transition-all duration-300 group shadow-lg flex flex-col overflow-hidden',
        onFire &&
          'border-orange-500/70 shadow-[0_0_0_1px_rgba(249,115,22,0.35),0_0_24px_rgba(249,115,22,0.15)]'
      )}
    >
      <CardContent className="p-0 w-full">
        <div className="relative aspect-square w-full overflow-hidden rounded-t-lg bg-slate-800/30">
          <StoreItemPreview
            item={item}
            viewer={{ username, avatarUrl }}
          />
          {onFire && (
            <>
              <div className="absolute inset-0 pointer-events-none ring-2 ring-inset ring-orange-400/80" />
              <div className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-md bg-gradient-to-r from-orange-600 to-red-600 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-lg">
                <Flame className="h-3.5 w-3.5" />
                Fire Sale −{item.fireSalePercent}%
              </div>
              {item.fireSaleEndsAt && (
                <div className="absolute bottom-0 inset-x-0 z-10 bg-black/70 backdrop-blur-sm px-2 py-1.5 text-center text-xs">
                  Ends in{' '}
                  <FireSaleCountdown endsAt={item.fireSaleEndsAt} />
                </div>
              )}
            </>
          )}
          {skinViewForItem(item) && (
            <Button
              size="sm"
              variant="secondary"
              className={cn(
                'absolute right-2 z-20 h-8 gap-1.5 text-xs shadow-lg',
                // Sits above a countdown strip when there is one.
                (onFire && item.fireSaleEndsAt) || eventLive ? 'bottom-10' : 'bottom-2'
              )}
              onClick={() => setInspecting(item)}
            >
              <Eye className="h-3.5 w-3.5" /> Inspect
            </Button>
          )}
          {earned && (
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-md bg-gradient-to-r from-amber-600 to-yellow-600 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-lg">
              <Trophy className="h-3.5 w-3.5" />
              {earnedLabel}
            </div>
          )}
          {vipOnly && (
            <div className="absolute top-2 right-2 z-10 rounded-md bg-gradient-to-r from-orange-600 to-amber-500 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow-lg">
              VIP only
            </div>
          )}
          {!onFire && eventLive && item.eventEndsAt && (
            <div className="absolute bottom-0 inset-x-0 z-10 bg-black/70 backdrop-blur-sm px-2 py-1.5 text-center text-xs">
              Ends in <FireSaleCountdown endsAt={item.eventEndsAt} />
            </div>
          )}
        </div>
        <div className="p-4 w-full">
          <p className="text-xs text-slate-400 uppercase">
            {item.itemCategory}
          </p>
          <h3 className="font-bold text-lg truncate">{item.itemName}</h3>
          {earned ? (
            <div className="mt-2 space-y-1">
              <p className="text-xs font-semibold text-amber-300 flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5" />
                {earnedLabel}
                {item.unlockRef ? ` · ${item.unlockRef}` : ''}
              </p>
              <p className="text-[11px] text-slate-500">
                Can&apos;t be purchased — earn it in game.
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between mt-2 gap-2">
              <div>
                {onFire ? (
                  <div className="flex items-baseline gap-2">
                    <p className="font-bold text-orange-400 flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5" />
                      {effective} VP
                    </p>
                    <p className="text-xs text-slate-500 line-through">
                      {item.vpPrice} VP
                    </p>
                  </div>
                ) : (
                  <p className="font-bold text-yellow-400 flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5" />
                    {item.vpPrice} VP
                  </p>
                )}
              </div>
              <Button
                size="sm"
                disabled={buyingId === item.id}
                className={onFire ? 'bg-orange-600 hover:bg-orange-500' : ''}
                onClick={() => void buy(item)}
              >
                {buyingId === item.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Buy'
                )}
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
  };

  const goBack = () => {
    setView('home');
    setGroup('all');
    setBand('any');
  };
  const openPanel = (id: ShopView) => {
    setView(id);
    setGroup('all');
    setBand('any');
  };
  const viewLabel = panels.find((x) => x.id === view)?.label ?? 'Store';

  return (
    <div className="px-4 sm:px-8 py-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {view !== 'home' && !searching && (
            <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={goBack}>
              <ArrowLeft className="h-4 w-4" /> All categories
            </Button>
          )}
          <div className="min-w-0">
            <h2 className="text-xl font-black truncate">
              {searching ? 'Search results' : view === 'home' ? 'Store' : viewLabel}
            </h2>
            <p className="text-xs text-slate-400">
              {view === 'home' && !searching
                ? 'Pick a category, or search for something'
                : 'Cosmetics, boosts, and more — spend VP wisely'}
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 lg:items-center">
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the store"
              aria-label="Search the store"
              className="pl-8 pr-8 bg-slate-900/60 border-slate-700"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                onClick={() => setQuery('')}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {(view !== 'home' || searching) && view !== 'crates' && view !== 'powerups' && view !== 'slots' && view !== 'bundles' && (
            <Select value={sort} onValueChange={(v) => setSort(v as ShopSortId)}>
              <SelectTrigger className="w-full sm:w-52 bg-slate-900/60 border-slate-700" aria-label="Sort">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                {SHOP_SORTS.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {isLoading ? (
        <HubLoadingState label="Loading the store" className="p-6" />
      ) : view === 'home' && !searching ? (
        <>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
            data-testid="shop-panels"
          >
            {panels.map((pn) => {
              const meta = PANEL_META[pn.id] ?? PANEL_META.other!;
              const Icon = meta.icon;
              return (
                <button
                  key={pn.id}
                  type="button"
                  onClick={() => openPanel(pn.id)}
                  className="group relative overflow-hidden rounded-xl border border-slate-700/40 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-white/30 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{ background: `linear-gradient(135deg, ${meta.from}33, ${meta.to}14), #0b1220` }}
                >
                  <span
                    className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg text-white shadow-lg transition-transform group-hover:scale-110"
                    style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="font-bold text-slate-100 leading-tight">{pn.label}</p>
                  <p className="text-[11px] text-slate-400">{meta.blurb}</p>
                  <p className="mt-2 text-[11px] font-semibold text-slate-300">
                    {pn.count > 0 ? `${pn.count} item${pn.count === 1 ? '' : 's'}` : 'Browse'}
                    {pn.from !== null && <span className="text-yellow-400"> · from {pn.from} VP</span>}
                  </p>
                  {pn.id === 'fire' && (
                    <Badge className="absolute right-2 top-2 h-5 bg-orange-500/90 text-[10px]">Hot</Badge>
                  )}
                </button>
              );
            })}
          </div>

          {onSale.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-200">
                  <Flame className="h-4 w-4 text-orange-400" /> On sale now
                </h3>
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => openPanel('fire')}>
                  See all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{onSale.map(renderItem)}</div>
            </section>
          )}
          {newest.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-200">
                  <LayoutGrid className="h-4 w-4 text-sky-400" /> Newest arrivals
                </h3>
                <button
                  type="button"
                  className="text-xs text-primary hover:underline"
                  onClick={() => {
                    setSort('newest');
                    openPanel('all');
                  }}
                >
                  See all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{newest.map(renderItem)}</div>
            </section>
          )}
        </>
      ) : view === 'bundles' && !searching ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {bundles.map((b) => (
            <BundleCard key={b.id} bundle={b} buying={buyingBundleId === b.id} onBuy={() => void buyBundle(b)} />
          ))}
        </div>
      ) : view === 'crates' && !searching ? (
        <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {crates.map((c) => (
                <Card
                  key={c.id}
                  className="bg-slate-900/60 backdrop-blur-md border-amber-500/20 hover:border-amber-400/50 transition-all overflow-hidden"
                >
                  <CardContent className="p-4 space-y-3">
                    <Popover>
                      <PopoverTrigger asChild>
                        <button type="button" className="flex items-center gap-3 w-full text-left">
                          {c.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={c.imageUrl}
                              alt=""
                              className="h-14 w-14 rounded object-cover border border-amber-500/30"
                            />
                          ) : (
                            <div className="h-14 w-14 rounded bg-slate-800 border border-amber-500/30 flex items-center justify-center">
                              <Gift className="h-7 w-7 text-amber-400" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-slate-100 truncate">{c.name}</p>
                            {c.description && (
                              <p className="text-[11px] text-slate-500 truncate">{c.description}</p>
                            )}
                          </div>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-72 bg-slate-900 border-slate-700 p-3">
                        <CrateContentsPreview name={c.name} items={c.items} />
                      </PopoverContent>
                    </Popover>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-yellow-400 flex items-center gap-1">
                        <Coins className="h-3.5 w-3.5" />
                        {c.vpPrice} VP
                      </p>
                      <Button
                        size="sm"
                        disabled={buyingCrateId === c.id}
                        onClick={() => void buyCrate(c)}
                      >
                        {buyingCrateId === c.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          'Buy'
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
        </div>
      ) : view === 'slots' && !searching ? (
        <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {slotPacks.map((pack) => (
                <Card
                  key={pack.id}
                  className="bg-slate-900/60 backdrop-blur-md border-emerald-500/20 hover:border-emerald-400/50 transition-all overflow-hidden"
                >
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 rounded bg-slate-800 border border-emerald-500/30 flex items-center justify-center">
                        <PackagePlus className="h-7 w-7 text-emerald-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-100 truncate">{pack.itemName}</p>
                        <p className="text-[11px] text-slate-500">+{pack.slotAmount} inventory slots</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-yellow-400 flex items-center gap-1">
                        <Coins className="h-3.5 w-3.5" />
                        {pack.vpPrice} VP
                      </p>
                      <Button
                        size="sm"
                        disabled={buyingSlotPackId === pack.id}
                        onClick={() => void buySlotPack(pack.id)}
                      >
                        {buyingSlotPackId === pack.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          'Buy'
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
        </div>
      ) : view === 'powerups' && !searching ? (
        <PowerupShopSection />
      ) : items.length === 0 ? (
        <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700/30">
          <CardContent className="py-16 text-center text-slate-400">
            The store catalog is empty. Ask an admin to add items.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
            {groups.length > 1 &&
              [{ id: 'all', label: 'All types', count: 0 }, ...groups].map((g) => (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={activeGroup === g.id}
                  onClick={() => setGroup(g.id)}
                  className={cn(
                    'rounded-md border px-3 py-1 text-xs font-semibold transition-colors',
                    activeGroup === g.id
                      ? 'border-primary/50 bg-primary/20 text-primary'
                      : 'border-slate-700/40 bg-slate-800/40 text-slate-300 hover:text-white'
                  )}
                >
                  {g.label}
                  {g.count > 0 && <span className="ml-1 opacity-60">{g.count}</span>}
                </button>
              ))}
            {groups.length > 1 && <span className="mx-1 h-5 w-px bg-slate-700" />}
            {SHOP_PRICE_BANDS.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={band === b.id}
                onClick={() => setBand(b.id)}
                className={cn(
                  'rounded-md border px-3 py-1 text-xs font-semibold transition-colors',
                  band === b.id
                    ? 'border-yellow-500/50 bg-yellow-500/15 text-yellow-300'
                    : 'border-slate-700/40 bg-slate-800/40 text-slate-300 hover:text-white'
                )}
              >
                {b.label}
              </button>
            ))}
            <span className="ml-auto text-xs text-slate-500">
              {displayed.length} item{displayed.length === 1 ? '' : 's'}
            </span>
          </div>

          {displayed.length === 0 ? (
            <Card className="bg-slate-800/40 border-slate-700/30">
              <CardContent className="py-12 text-center text-slate-400">
                Nothing matches. Try another search or price range.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
              {displayed.map(renderItem)}
            </div>
          )}
        </>
      )}
      <SkinInspectDialog
        name={inspecting?.itemName ?? ''}
        subtitle={inspecting?.itemCategory}
        view={inspectView}
        onClose={() => setInspecting(null)}
      />
    </div>
  );
}
