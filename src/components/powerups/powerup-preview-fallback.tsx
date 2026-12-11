'use client';

import type { CSSProperties } from 'react';
import { powerupKind, type PowerupDef } from '@shared/powerups';
import { trailStyleOf } from '@/components/game/effects/powerup-trail';
import { PowerupIcon, RARITY_STYLES } from './powerup-icon';
import { cn } from '@/lib/utils';

const GLYPH: Record<string, string> = {
  ribbon: '●',
  sparks: '✦',
  stars: '★',
  rings: '○',
  bubbles: '◯',
  hearts: '♥',
  flames: '♦',
};

/**
 * What the preview shows when WebGL (or the avatar) is not available: the
 * power's icon pulsing, and for a trail a stream of its shape fading from the
 * main colour to the second colour, with its glow. Pure CSS, no canvas.
 */
export function PowerupPreviewFallback({ def, className }: { def: PowerupDef | null; className?: string }) {
  const style = def?.effect === 'trail' ? trailStyleOf(def) : null;
  const rarity = RARITY_STYLES[def?.rarity ?? 'common'] ?? RARITY_STYLES.common!;
  const kind = def ? powerupKind(def) : 'cosmetic';
  const css = `
    @keyframes pu-fb-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.12); } }
    @keyframes pu-fb-stream { 0% { transform: translateX(0) scale(1); opacity: 1; } 100% { transform: translateX(-90px) scale(0.4); opacity: 0; } }
    @keyframes pu-fb-hue { to { filter: hue-rotate(360deg); } }
  `;
  const count = 9;
  return (
    <div className={cn('flex h-full min-h-[200px] w-full flex-col items-center justify-center gap-5 p-4', className)} data-testid="powerup-preview-fallback">
      <style>{css}</style>
      <div className="flex items-center">
        {style && (
          <div className="relative mr-2 h-10 w-24" aria-hidden>
            {Array.from({ length: count }, (_, i) => {
              const k = i / count;
              const c = `#${style.color.clone().lerp(style.color2, k).getHexString()}`;
              const dot: CSSProperties = {
                position: 'absolute',
                right: 0,
                top: '50%',
                marginTop: -9,
                color: c,
                fontSize: 18 * style.size,
                lineHeight: 1,
                textShadow: `0 0 ${4 + style.glow * 12}px ${c}`,
                animation: `pu-fb-stream ${1.6 / style.speed}s linear ${(-k * 1.6) / style.speed}s infinite`,
              };
              return (
                <span key={i} style={style.rainbow ? { ...dot, animationName: 'pu-fb-stream, pu-fb-hue', animationDuration: `${1.6 / style.speed}s, 3s` } : dot}>
                  {GLYPH[style.shape] ?? '●'}
                </span>
              );
            })}
          </div>
        )}
        <span
          className={cn('flex h-16 w-16 items-center justify-center rounded-2xl border-2 bg-slate-900', rarity.border, rarity.text, rarity.glow)}
          style={{ animation: 'pu-fb-pulse 1.8s ease-in-out infinite' }}
        >
          <PowerupIcon icon={def?.icon ?? 'lucide:Zap'} className="h-9 w-9" />
        </span>
      </div>
      <p className="max-w-xs text-center text-[11px] text-slate-500">
        {style ? 'Trail preview (2D) — 3D is not available in this browser.' : kind === 'timed' ? 'Timed buff — 3D preview is not available in this browser.' : '3D preview is not available in this browser.'}
      </p>
    </div>
  );
}
