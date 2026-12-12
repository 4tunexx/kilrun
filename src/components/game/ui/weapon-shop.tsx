'use client';

import React from 'react';
import { Sword, Crosshair, Zap, Shield, ShoppingCart, Coins } from 'lucide-react';
import { SHOP_PRESET_TO_CATALOG, catalogWeaponUrl } from '@/lib/weapon-catalog';
import { findWeaponPackDef, type WeaponPackCategory } from '@shared/weapon-pack';
import type { WeaponSkinDesign } from '@/lib/weapon-skin-design';
import {
  defaultShopItems,
  shopItemsForMode,
  type MapDocument,
  type MapShopItem,
  type MapShopPowerUp,
  type MapShopSkin,
} from '@/components/game/editor/map-document';
import { playSound } from '../effects/soundboard';
import { MenuSfxRoot } from '../effects/menu-sfx';
import { WeaponIcon, weaponIconModel } from './weapon-icon';

export interface WeaponPreset {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  accentClass: string;
  kind: 'hitscan' | 'melee';
  damage: number;
  range: number;
  cooldownMs: number;
  coneRadians: number;
  shopPrice?: number;
  modelUrl?: string;
  textureUrl?: string;
  fireMode?: 'auto' | 'semi' | 'bolt';
  pellets?: number;
  adsZoomFov?: number;
  adsConeScale?: number;
  hipfireConeScale?: number;
  magSize?: number;
  reserveAmmo?: number;
  reloadMs?: number;
  unlockMetric?: string;
  unlockAmount?: number;
  /** True when player has not met unlockMetric yet. */
  locked?: boolean;
  unlockHint?: string;
}

export interface PowerUpPreset {
  id: string;
  label: string;
  description: string;
  shopPrice: number;
  effect: string;
}

export interface WeaponSkinPreset {
  id: string;
  label: string;
  description: string;
  shopPrice: number;
  textureUrl: string;
  /** Skin Maker recipe — textureUrl is then only the card thumbnail. */
  design?: WeaponSkinDesign;
}

function shopModel(id: string): string | undefined {
  const cat = SHOP_PRESET_TO_CATALOG[id];
  return cat ? catalogWeaponUrl(cat) ?? undefined : undefined;
}

type ShopCategory = 'all' | WeaponPackCategory;

const SHOP_CATEGORIES: Array<{ id: ShopCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pistol', label: 'Pistols' },
  { id: 'smg', label: 'SMGs' },
  { id: 'rifle', label: 'Rifles' },
  { id: 'shotgun', label: 'Shotguns' },
  { id: 'sniper', label: 'Snipers' },
  { id: 'melee', label: 'Melee' },
];

export function shopCategoryOf(item: Pick<WeaponPreset, 'id' | 'kind'>): WeaponPackCategory {
  const pack = findWeaponPackDef(item.id);
  if (pack) return pack.category;
  if (item.kind === 'melee') return 'melee';
  if (/sniper/i.test(item.id)) return 'sniper';
  if (/shot/i.test(item.id)) return 'shotgun';
  if (/smg/i.test(item.id)) return 'smg';
  if (/rifle|bullpup|ar_/i.test(item.id)) return 'rifle';
  return 'pistol';
}

function iconFor(item: Pick<WeaponPreset, 'id' | 'kind'>) {
  if (item.kind === 'melee') {
    if (/knife|fist/i.test(item.id)) return <Shield className="w-5 h-5 text-purple-300" />;
    return <Sword className="w-5 h-5 text-rose-300" />;
  }
  if (/sniper/i.test(item.id)) return <Crosshair className="w-5 h-5 text-amber-300" />;
  if (/shot/i.test(item.id)) return <Zap className="w-5 h-5 text-orange-300" />;
  if (/smg|rifle/i.test(item.id)) return <Zap className="w-5 h-5 text-emerald-300" />;
  return <Crosshair className="w-5 h-5" />;
}

function accentFor(item: Pick<WeaponPreset, 'id' | 'kind'>) {
  if (item.kind === 'melee') {
    if (/knife|fist/i.test(item.id)) return 'border-purple-400/60 bg-purple-500/15 hover:bg-purple-500/25';
    return 'border-rose-400/60 bg-rose-500/15 hover:bg-rose-500/25';
  }
  if (/sniper/i.test(item.id)) return 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25';
  if (/shot/i.test(item.id)) return 'border-orange-400/60 bg-orange-500/15 hover:bg-orange-500/25';
  if (/smg|rifle/i.test(item.id)) return 'border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25';
  return 'border-sky-400/60 bg-sky-500/15 hover:bg-sky-500/25';
}

/** Legacy hardcoded presets (fallback when map has no shopSettings). */
export const WEAPON_PRESETS: WeaponPreset[] = [
  {
    id: 'pistol',
    label: 'Pistol',
    description: 'Balanced hitscan',
    icon: <Crosshair className="w-5 h-5" />,
    accentClass: 'border-sky-400/60 bg-sky-500/15 hover:bg-sky-500/25',
    kind: 'hitscan',
    damage: 25,
    range: 14,
    cooldownMs: 350,
    coneRadians: 0.18,
    shopPrice: 0,
    modelUrl: shopModel('pistol'),
  },
  {
    id: 'sniper',
    label: 'Sniper',
    description: 'High damage, long range',
    icon: <Crosshair className="w-5 h-5 text-amber-300" />,
    accentClass: 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25',
    kind: 'hitscan',
    damage: 80,
    range: 22,
    cooldownMs: 1200,
    coneRadians: 0.05,
    shopPrice: 350,
    modelUrl: shopModel('sniper'),
  },
  {
    id: 'shotgun',
    label: 'Shotgun',
    description: 'Close-range blast',
    icon: <Zap className="w-5 h-5 text-orange-300" />,
    accentClass: 'border-orange-400/60 bg-orange-500/15 hover:bg-orange-500/25',
    kind: 'hitscan',
    damage: 60,
    range: 6,
    cooldownMs: 900,
    coneRadians: 0.45,
    shopPrice: 250,
    modelUrl: shopModel('shotgun'),
  },
  {
    id: 'smg',
    label: 'SMG',
    description: 'Fast fire',
    icon: <Zap className="w-5 h-5 text-emerald-300" />,
    accentClass: 'border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/25',
    kind: 'hitscan',
    damage: 15,
    range: 10,
    cooldownMs: 150,
    coneRadians: 0.28,
    shopPrice: 150,
    modelUrl: shopModel('smg'),
  },
  {
    id: 'sword',
    label: 'Axe',
    description: 'Heavy melee',
    icon: <Sword className="w-5 h-5 text-rose-300" />,
    accentClass: 'border-rose-400/60 bg-rose-500/15 hover:bg-rose-500/25',
    kind: 'melee',
    damage: 50,
    range: 2.4,
    cooldownMs: 500,
    coneRadians: 0.5,
    shopPrice: 0,
    modelUrl: shopModel('sword'),
  },
  {
    id: 'fists',
    label: 'Knife',
    description: 'Fast melee',
    icon: <Shield className="w-5 h-5 text-purple-300" />,
    accentClass: 'border-purple-400/60 bg-purple-500/15 hover:bg-purple-500/25',
    kind: 'melee',
    damage: 20,
    range: 1.8,
    cooldownMs: 300,
    coneRadians: 0.6,
    shopPrice: 0,
    modelUrl: shopModel('fists'),
  },
];

export function mapShopItemsToPresets(
  items: MapShopItem[],
  metricCounts?: Record<string, number>
): WeaponPreset[] {
  return items.map((it) => {
    const need = it.unlockAmount ?? 0;
    const metric = it.unlockMetric;
    const have = metric && metricCounts ? metricCounts[metric] ?? 0 : need;
    const locked = !!(metric && need > 0 && have < need);
    return {
      id: it.id,
      label: it.label,
      description:
        it.description ||
        `${it.fireMode || 'semi'} · ${it.pellets && it.pellets > 1 ? `${it.pellets} pellets · ` : ''}${it.damage} dmg · ${it.range}u`,
      icon: iconFor(it),
      accentClass: accentFor(it),
      kind: it.kind,
      damage: it.damage,
      range: it.range,
      cooldownMs: it.cooldownMs,
      coneRadians: it.coneRadians,
      shopPrice: it.shopPrice,
      modelUrl: it.modelUrl || (it.catalogId ? catalogWeaponUrl(it.catalogId) ?? undefined : undefined),
      textureUrl: it.textureUrl,
      fireMode: it.fireMode,
      pellets: it.pellets,
      adsZoomFov: it.adsZoomFov,
      adsConeScale: it.adsConeScale,
      hipfireConeScale: it.hipfireConeScale,
      magSize: it.magSize,
      reserveAmmo: it.reserveAmmo,
      reloadMs: it.reloadMs,
      unlockMetric: metric,
      unlockAmount: need,
      locked,
      unlockHint: locked && metric ? `Need ${metric.replace(/_/g, ' ')} ${have}/${need}` : undefined,
    };
  });
}

/**
 * Test play buy menu: every weapon, unlocked and free, with the map's own
 * entries replacing the catalog ones. Mirrors `testShopPool` on the server.
 */
export function testShopPresets(
  doc: MapDocument | null | undefined,
  mode: 'horde' | 'competitive' | 'deathrun'
): WeaponPreset[] {
  const pool = new Map(defaultShopItems().map((it) => [it.id, it]));
  for (const it of shopItemsForMode(doc, mode)) pool.set(it.id, it);
  return mapShopItemsToPresets([...pool.values()].map((it) => ({ ...it, shopPrice: 0, unlockMetric: undefined })));
}

export function mapPowerUpsToPresets(items: MapShopPowerUp[]): PowerUpPreset[] {
  return items.map((p) => ({
    id: p.id,
    label: p.label,
    description: p.description || p.effect,
    shopPrice: p.shopPrice,
    effect: p.effect,
  }));
}

export function mapShopSkinsToPresets(items: MapShopSkin[]): WeaponSkinPreset[] {
  return items.map((s) => ({
    id: s.id,
    label: s.label,
    description: s.description || 'Weapon skin',
    shopPrice: s.shopPrice,
    textureUrl: s.textureUrl,
    design: s.design,
  }));
}

interface WeaponShopProps {
  /** Time left in the buy phase; the menu hides at 0. */
  buySecondsLeft?: number;
  /** Test play: no timer, no prices, closed with `onClose`. */
  free?: boolean;
  onClose?: () => void;
  currentWeaponId?: string;
  currentWeaponKind?: string;
  currentSkinId?: string;
  credits?: number;
  items?: WeaponPreset[];
  powerUps?: PowerUpPreset[];
  skins?: WeaponSkinPreset[];
  onBuy: (preset: WeaponPreset) => void;
  onBuyPowerUp?: (powerUp: PowerUpPreset) => void;
  onBuySkin?: (skin: WeaponSkinPreset) => void;
}

/** 0–1 stat bar value. */
function bar(v: number, max: number) {
  return Math.max(0.04, Math.min(1, v / max));
}

const CAT_ACCENT: Record<string, { text: string; glow: string; ring: string }> = {
  pistol: { text: 'text-sky-300', glow: 'from-sky-500/25', ring: 'border-sky-400/50' },
  smg: { text: 'text-emerald-300', glow: 'from-emerald-500/25', ring: 'border-emerald-400/50' },
  rifle: { text: 'text-lime-300', glow: 'from-lime-500/25', ring: 'border-lime-400/50' },
  shotgun: { text: 'text-orange-300', glow: 'from-orange-500/25', ring: 'border-orange-400/50' },
  sniper: { text: 'text-amber-300', glow: 'from-amber-500/25', ring: 'border-amber-400/50' },
  melee: { text: 'text-rose-300', glow: 'from-rose-500/25', ring: 'border-rose-400/50' },
};

const StatBar: React.FC<{ label: string; value: number; color: string }> = ({ label, value, color }) => (
  <div className="flex items-center gap-1.5">
    <span className="w-7 shrink-0 text-[8px] font-bold uppercase tracking-wide text-white/45">{label}</span>
    <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  </div>
);

export const WeaponShop: React.FC<WeaponShopProps> = ({
  buySecondsLeft = 0,
  free = false,
  onClose,
  currentWeaponId,
  currentWeaponKind,
  currentSkinId,
  credits = 0,
  items,
  powerUps,
  skins,
  onBuy,
  onBuyPowerUp,
  onBuySkin,
}) => {
  const [category, setCategory] = React.useState<ShopCategory>('all');
  const [hovered, setHovered] = React.useState<string | null>(null);
  if (!free && buySecondsLeft <= 0) return null;
  const full = items === undefined ? WEAPON_PRESETS : items;
  const presentCats = SHOP_CATEGORIES.filter(
    (c) => c.id === 'all' || full.some((p) => shopCategoryOf(p) === c.id)
  );
  const activeCat = presentCats.some((c) => c.id === category) ? category : 'all';
  const list = activeCat === 'all' ? full : full.filter((p) => shopCategoryOf(p) === activeCat);

  return (
    <MenuSfxRoot className="absolute bottom-20 left-1/2 -translate-x-1/2 z-[135] w-full max-w-3xl px-3 pointer-events-auto">
      <div className="relative overflow-hidden rounded-2xl border border-amber-400/25 bg-gradient-to-b from-slate-900/95 to-slate-950/95 shadow-[0_20px_60px_rgba(0,0,0,0.65)] backdrop-blur-md">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-black/30 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-amber-300" />
            <p className="text-[12px] font-black uppercase tracking-[0.25em] text-white">
              {free ? 'Test Armory' : 'Armory'}
            </p>
            <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-300">
              {free ? 'Everything free' : buySecondsLeft > 3600 ? 'Open — buy any time' : 'Buy phase'}
            </span>
          </div>
          {free ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 px-2 py-1 text-[10px] font-bold uppercase text-white/70 hover:text-white"
            >
              Close (I)
            </button>
          ) : (
            <div className="flex items-center gap-4">
              <p className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-sm font-black tabular-nums text-amber-200">
                <Coins className="h-4 w-4" />
                {Math.floor(credits)}
              </p>
              {buySecondsLeft > 3600 && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-white/15 px-2 py-1 text-[10px] font-bold uppercase text-white/70 hover:text-white"
                >
                  Close (B)
                </button>
              )}
              {buySecondsLeft <= 3600 && (
                <div className="flex items-center gap-1.5">
                  <div className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                  <p className="text-sm font-black tabular-nums text-white">{buySecondsLeft}s</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-3 p-3">
          {/* Category rail */}
          {presentCats.length > 2 && (
            <div className="flex w-24 shrink-0 flex-col gap-1" role="tablist" aria-label="Weapon categories">
              {presentCats.map((c) => {
                const on = activeCat === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setCategory(c.id)}
                    className={`rounded-lg border px-2 py-2 text-left text-[10px] font-black uppercase tracking-wider transition-all ${
                      on
                        ? 'border-amber-400/70 bg-gradient-to-r from-amber-500/30 to-amber-500/5 text-amber-100 shadow-[inset_2px_0_0_theme(colors.amber.400)]'
                        : 'border-white/10 bg-white/[0.03] text-white/50 hover:bg-white/[0.07] hover:text-white/85'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="grid max-h-[44vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {list.map((preset) => {
                const price = preset.shopPrice ?? 0;
                const locked = !!preset.locked;
                const canAfford = !locked && (price <= 0 || credits >= price);
                const isActive =
                  (currentWeaponId != null && currentWeaponId === preset.id) ||
                  (currentWeaponId == null && currentWeaponKind === preset.id);
                const cat = shopCategoryOf(preset);
                const accent = CAT_ACCENT[cat] ?? CAT_ACCENT.pistol!;
                const pellets = Math.max(1, preset.pellets ?? 1);
                const dps = ((preset.damage * pellets) / Math.max(120, preset.cooldownMs)) * 1000;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onMouseEnter={() => setHovered(preset.id)}
                    onMouseLeave={() => setHovered((h) => (h === preset.id ? null : h))}
                    onClick={() => {
                      if (!canAfford) {
                        playSound('ui_error');
                        return;
                      }
                      playSound('purchase');
                      onBuy(preset);
                    }}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all active:scale-[0.97] ${
                      isActive
                        ? 'border-emerald-400/70 shadow-[0_0_0_1px_rgba(52,211,153,0.4)]'
                        : canAfford
                          ? `${accent.ring} hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/40`
                          : 'border-white/10 opacity-45 cursor-not-allowed'
                    } bg-gradient-to-b ${accent.glow} to-slate-950/60`}
                  >
                    <div className="relative h-16 w-full px-2 pt-2">
                      <div className="absolute inset-0 flex items-center justify-center opacity-25">{preset.icon}</div>
                      <WeaponIcon
                        modelUrl={preset.modelUrl || weaponIconModel(preset.id, preset.kind)}
                        textureUrl={preset.textureUrl}
                        className="relative h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]"
                      />
                      <span className={`absolute left-2 top-1.5 text-[8px] font-black uppercase tracking-widest ${accent.text}`}>
                        {cat}
                      </span>
                      {isActive && (
                        <span className="absolute right-1.5 top-1.5 rounded bg-emerald-500/90 px-1 text-[8px] font-black uppercase text-black">
                          Equipped
                        </span>
                      )}
                      {locked && (
                        <span className="absolute right-1.5 top-1.5 rounded bg-black/70 px-1 text-[8px] font-black uppercase text-amber-300">
                          Locked
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 px-2.5 pb-2 pt-1">
                      <p className="truncate text-xs font-black text-white">{preset.label}</p>
                      {locked ? (
                        <p className="text-[9px] text-amber-300/90">{preset.unlockHint || 'Locked'}</p>
                      ) : (
                        <>
                          <StatBar label="DMG" value={bar(preset.damage * pellets, 140)} color="bg-rose-400" />
                          <StatBar label="RoF" value={bar(1000 / Math.max(60, preset.cooldownMs), 12)} color="bg-amber-400" />
                          <StatBar label="RNG" value={bar(preset.range, 80)} color="bg-sky-400" />
                          {hovered === preset.id && (
                            <p className="text-[9px] leading-snug text-white/55">
                              ~{Math.round(dps)} dps{preset.magSize ? ` · ${preset.magSize} rd mag` : ''}
                            </p>
                          )}
                        </>
                      )}
                      <div
                        className={`mt-1 flex items-center justify-between rounded-md px-1.5 py-0.5 text-[11px] font-black tabular-nums ${
                          locked ? 'bg-white/5 text-white/30' : canAfford ? 'bg-amber-400/15 text-amber-200' : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        <span>{locked ? '—' : price > 0 ? price : 'FREE'}</span>
                        {price > 0 && !locked && <Coins className="h-3 w-3" />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {skins && skins.length > 0 && onBuySkin && (
              <div className="mt-3 border-t border-white/10 pt-2">
                <p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">Weapon skins</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {skins.map((sk) => {
                    const canAfford = sk.shopPrice <= 0 || credits >= sk.shopPrice;
                    const isActive = currentSkinId === sk.id;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => {
                          if (!canAfford) {
                            playSound('ui_error');
                            return;
                          }
                          playSound('purchase');
                          onBuySkin(sk);
                        }}
                        className={`rounded-xl border px-2 py-1.5 text-left transition-all active:scale-95 ${
                          isActive
                            ? 'border-emerald-400/70 bg-emerald-500/10'
                            : canAfford
                              ? 'border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20'
                              : 'border-white/10 opacity-40 cursor-not-allowed'
                        }`}
                      >
                        {sk.textureUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={sk.textureUrl} alt="" className="mb-1 h-8 w-full rounded border border-white/10 object-cover" />
                        ) : (
                          <div
                            className="mb-1 h-8 w-full rounded border border-white/10"
                            style={{
                              background: sk.design
                                ? `linear-gradient(${sk.design.base.angle}deg, ${sk.design.base.colorA}, ${sk.design.base.colorB})`
                                : undefined,
                            }}
                          />
                        )}
                        <p className="truncate text-[10px] font-bold text-white">{sk.label}</p>
                        {sk.design && sk.design.finish.type !== 'matte' && (
                          <p className="text-[8px] font-bold uppercase tracking-wide text-fuchsia-300/90">{sk.design.finish.type}</p>
                        )}
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[9px] text-amber-200/80">{sk.shopPrice > 0 ? `${sk.shopPrice} cr` : 'FREE'}</p>
                          {isActive && <span className="text-[8px] font-bold uppercase text-emerald-300">On</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {powerUps && powerUps.length > 0 && onBuyPowerUp && (
              <div className="mt-3 border-t border-white/10 pt-2">
                <p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-violet-300">Upgrades &amp; power-ups</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {powerUps.map((pu) => {
                    const canAfford = pu.shopPrice <= 0 || credits >= pu.shopPrice;
                    return (
                      <button
                        key={pu.id}
                        type="button"
                        title={pu.description}
                        onClick={() => {
                          if (!canAfford) {
                            playSound('ui_error');
                            return;
                          }
                          playSound('purchase');
                          onBuyPowerUp(pu);
                        }}
                        className={`rounded-xl border px-2 py-1.5 text-left transition-all active:scale-95 ${
                          canAfford ? 'border-violet-400/40 bg-violet-500/10 hover:bg-violet-500/20' : 'border-white/10 opacity-40 cursor-not-allowed'
                        }`}
                      >
                        <p className="truncate text-[10px] font-bold text-white">{pu.label}</p>
                        <p className="text-[9px] font-black text-amber-200/90">{pu.shopPrice > 0 ? `${pu.shopPrice} cr` : 'FREE'}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </MenuSfxRoot>
  );
};
