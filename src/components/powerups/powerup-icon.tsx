'use client';

import React from 'react';
import {
  ArrowUpFromLine,
  BatteryCharging,
  Bolt,
  Bomb,
  Clock,
  Cog,
  Crosshair,
  Crown,
  Droplets,
  Eye,
  EyeOff,
  Feather,
  Flame,
  Footprints,
  Gauge,
  Gem,
  Ghost,
  HeartHandshake,
  HeartPulse,
  Magnet,
  Moon,
  Orbit,
  Radar,
  Rocket,
  Shield,
  ShieldCheck,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Swords,
  Syringe,
  Target,
  Wind,
  Zap,
  ChevronsUp,
  type LucideIcon,
} from 'lucide-react';

/** Icons an admin can pick for a power-up ("lucide:Name"), plus any image URL. */
export const POWERUP_ICON_REGISTRY: Record<string, LucideIcon> = {
  Zap, HeartPulse, Shield, ShieldCheck, Wind, Rocket, Snowflake, Gauge, ChevronsUp, Orbit, Feather,
  ArrowUpFromLine, BatteryCharging, Flame, HeartHandshake, EyeOff, Eye, Cog, Radar, Droplets, Syringe,
  Sparkles, Star, Skull, Crown, Magnet, Swords, Bomb, Clock, Footprints, Ghost, Gem, Sun, Moon, Bolt,
  Target, Crosshair,
};

export function PowerupIcon({
  icon,
  className = 'h-5 w-5',
}: {
  icon: string;
  className?: string;
}) {
  if (icon.startsWith('lucide:')) {
    const Cmp = POWERUP_ICON_REGISTRY[icon.slice(7)] ?? Zap;
    return <Cmp className={className} aria-hidden />;
  }
  if (/^(https?:)?\/\/|^\/|^data:image\//i.test(icon)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={icon} alt="" className={`${className} object-contain`} />;
  }
  return <Zap className={className} aria-hidden />;
}

export const RARITY_STYLES: Record<string, { text: string; border: string; glow: string }> = {
  common: { text: 'text-slate-300', border: 'border-slate-500/60', glow: '' },
  uncommon: { text: 'text-emerald-300', border: 'border-emerald-400/60', glow: 'shadow-[0_0_12px_rgba(52,211,153,0.25)]' },
  rare: { text: 'text-sky-300', border: 'border-sky-400/60', glow: 'shadow-[0_0_14px_rgba(56,189,248,0.3)]' },
  epic: { text: 'text-fuchsia-300', border: 'border-fuchsia-400/60', glow: 'shadow-[0_0_16px_rgba(217,70,239,0.35)]' },
  legendary: { text: 'text-amber-300', border: 'border-amber-400/70', glow: 'shadow-[0_0_18px_rgba(251,191,36,0.4)]' },
};
