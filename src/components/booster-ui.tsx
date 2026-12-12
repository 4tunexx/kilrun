'use client';

/**
 * Drawing for boosters and emotes: the animated emote sticker, highlighted
 * chat bubbles, and the preview tile each booster shows in the shop,
 * inventory and admin editor. All of it is driven by the configs in
 * src/lib/boosters.ts, so the admin's edits show up everywhere.
 */
import React from 'react';
import { Clock, Gem, MessageSquare, Rocket, Sparkles, Zap } from 'lucide-react';
import {
  BOOSTER_KIND_META,
  type BoosterConfig,
  type BoosterKind,
  type EmoteAnimation,
  type EmoteConfig,
  type HighlightStyle,
} from '@/lib/boosters';
import { cn } from '@/lib/utils';
import { LottieEmoji } from '@/components/lottie-emoji';

const KEYFRAMES = `
@keyframes kr-emote-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-12%)}}
@keyframes kr-emote-wiggle{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}
@keyframes kr-emote-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.14)}}
@keyframes kr-emote-spin{0%{transform:rotateY(0)}100%{transform:rotateY(360deg)}}
@keyframes kr-emote-float{0%,100%{transform:translateY(6%) scale(.98)}50%{transform:translateY(-8%) scale(1.04)}}
@keyframes kr-emote-pop{0%,60%,100%{transform:scale(1)}30%{transform:scale(1.28)}}
@keyframes kr-hl-pulse{0%,100%{box-shadow:0 0 0 0 var(--kr-hl)}50%{box-shadow:0 0 14px 2px var(--kr-hl)}}
@keyframes kr-hl-shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
@media (prefers-reduced-motion: reduce){[data-kr-anim]{animation:none!important}}
`;

/** Keyframes for emotes and highlights; React hoists and de-duplicates it. */
export function BoosterStyles() {
  return (
    <style href="kr-booster-keyframes" precedence="default">
      {KEYFRAMES}
    </style>
  );
}

const ANIMATION: Record<EmoteAnimation, string> = {
  none: '',
  bounce: 'kr-emote-bounce 0.9s ease-in-out infinite',
  wiggle: 'kr-emote-wiggle 0.7s ease-in-out infinite',
  pulse: 'kr-emote-pulse 1.1s ease-in-out infinite',
  spin: 'kr-emote-spin 2.4s linear infinite',
  float: 'kr-emote-float 2.2s ease-in-out infinite',
  pop: 'kr-emote-pop 1.6s ease-in-out infinite',
};

/** The emote sticker: artwork or glyph on a coloured tile that plays its animation. */
export function EmoteBadge({
  config,
  size = 44,
  className,
  title,
  still = false,
}: {
  config: EmoteConfig;
  size?: number;
  className?: string;
  title?: string;
  /** Draw it without animating (lists, previews that should not distract). */
  still?: boolean;
}) {
  const anim = still ? '' : ANIMATION[config.animation];
  return (
    <span
      title={title}
      className={cn('relative inline-flex shrink-0 items-center justify-center', !config.lottieUrl && 'overflow-hidden rounded-xl', className)}
      style={
        config.lottieUrl
          ? // Animated emoji sit bare, like Facebook reactions: no tile, no ring.
            { width: size, height: size, filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.45))' }
          : {
              width: size,
              height: size,
              background: `linear-gradient(135deg, ${config.bg}, ${config.bg2})`,
              boxShadow: config.ring ? `0 0 0 2px ${config.bg2}, 0 0 ${Math.round(size / 4)}px ${config.bg2}66` : undefined,
            }
      }
    >
      <BoosterStyles />
      <span
        data-kr-anim
        className="inline-flex h-full w-full items-center justify-center"
        style={{ animation: anim || undefined, transformStyle: 'preserve-3d' }}
      >
        {config.lottieUrl ? (
          <LottieEmoji
            url={config.lottieUrl}
            size={size}
            still={still}
            fallback={
              <span className="font-black leading-none text-white drop-shadow" style={{ fontSize: size * 0.5 }}>
                {config.glyph}
              </span>
            }
          />
        ) : config.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={config.imageUrl} alt={title ?? ''} className="h-[82%] w-[82%] object-contain" draggable={false} />
        ) : (
          <span
            className="font-black leading-none text-white drop-shadow"
            style={{ fontSize: config.glyph.length > 2 ? size * 0.34 : size * 0.56 }}
          >
            {config.glyph}
          </span>
        )}
      </span>
    </span>
  );
}

/** CSS for a highlighted chat bubble (or spotlighted card) from its style. */
export function highlightStyle(style: HighlightStyle): React.CSSProperties {
  const { color, secondary, effect } = style;
  const base: Record<string, string | number> = { '--kr-hl': `${color}aa` };
  switch (effect) {
    case 'solid':
      return { ...base, background: `${color}26`, border: `1px solid ${color}77` } as React.CSSProperties;
    case 'gradient':
      return {
        ...base,
        background: `linear-gradient(90deg, ${color}33, ${secondary}33)`,
        border: `1px solid ${color}66`,
      } as React.CSSProperties;
    case 'glow':
      return {
        ...base,
        background: `${color}1f`,
        border: `1px solid ${color}88`,
        boxShadow: `0 0 12px ${color}55`,
      } as React.CSSProperties;
    case 'pulse':
      return {
        ...base,
        background: `${color}22`,
        border: `1px solid ${color}88`,
        animation: 'kr-hl-pulse 1.8s ease-in-out infinite',
      } as React.CSSProperties;
    case 'shimmer':
      return {
        ...base,
        background: `linear-gradient(110deg, ${color}22 20%, ${secondary}55 45%, ${color}22 70%)`,
        backgroundSize: '200% 100%',
        border: `1px solid ${color}77`,
        animation: 'kr-hl-shimmer 3s linear infinite',
      } as React.CSSProperties;
    case 'neon':
    default:
      return {
        ...base,
        background: 'rgba(2,6,23,0.7)',
        border: `1.5px solid ${color}`,
        boxShadow: `0 0 8px ${color}, inset 0 0 8px ${color}44, 0 0 18px ${secondary}55`,
      } as React.CSSProperties;
  }
}

/** A chat message bubble with the sender's highlight, when they have one. */
export function HighlightedBubble({
  style,
  children,
  className,
}: {
  style: HighlightStyle | null | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  if (!style) return <div className={className}>{children}</div>;
  return (
    <div
      data-kr-anim
      className={cn('rounded-lg px-2 py-1', className)}
      style={{ ...highlightStyle(style), color: style.textColor || undefined }}
    >
      <BoosterStyles />
      {style.badge && <span className="mr-1">{style.badge}</span>}
      {children}
    </div>
  );
}

const KIND_ICON: Record<BoosterKind, React.ComponentType<{ className?: string }>> = {
  xp: Zap,
  vp: Gem,
  mission_xp: Rocket,
  chat_highlight: MessageSquare,
  spotlight: Sparkles,
};

const KIND_COLOR: Record<BoosterKind, [string, string]> = {
  xp: ['#16a34a', '#84cc16'],
  vp: ['#2563eb', '#22d3ee'],
  mission_xp: ['#ea580c', '#facc15'],
  chat_highlight: ['#d97706', '#fde68a'],
  spotlight: ['#7c3aed', '#22d3ee'],
};

/** The tile that stands for a booster in the shop, inventory and admin. */
export function BoosterTile({
  config,
  imageUrl,
  className,
}: {
  config: BoosterConfig;
  imageUrl?: string | null;
  className?: string;
}) {
  const meta = BOOSTER_KIND_META[config.kind];
  const Icon = KIND_ICON[config.kind];
  const [a, b] = meta.hasStyle ? [config.style.color, config.style.secondary] : KIND_COLOR[config.kind];
  return (
    <div
      className={cn('relative flex h-16 w-full items-center justify-center overflow-hidden', className)}
      style={{ background: `linear-gradient(135deg, ${a}33, ${b}22)` }}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={meta.label} className="h-12 w-12 object-contain" />
      ) : (
        <span
          className="flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-lg"
          style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
        >
          <Icon className="h-6 w-6" />
        </span>
      )}
      <span className="absolute right-1 top-1 rounded bg-black/60 px-1 py-0.5 text-[9px] font-black text-white">
        {meta.hasMultiplier ? `×${config.multiplier}` : meta.hasStyle ? config.style.badge || '★' : ''}
      </span>
      <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-black/60 px-1 py-0.5 text-[9px] font-bold text-white/90">
        <Clock className="h-2.5 w-2.5" />
        {config.durationMinutes >= 1440
          ? `${Math.round(config.durationMinutes / 1440)}d`
          : config.durationMinutes >= 60
            ? `${Math.round(config.durationMinutes / 60)}h`
            : `${config.durationMinutes}m`}
      </span>
    </div>
  );
}
