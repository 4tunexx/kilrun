'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { PowerupDef } from '@shared/powerups';
import {
  createPowerupStage,
  type PowerupStage,
  type PreviewMode,
} from '@/components/game/effects/powerup-preview-stage';
import { cn } from '@/lib/utils';
import { PowerupPreviewFallback } from './powerup-preview-fallback';

/**
 * Live 3D preview: the game's own avatar running with the trail behind it, or
 * casting the power and showing its effect. Follows `def` as it is edited.
 * One WebGL context per mounted preview — use it in the editor or a dialog,
 * not once per card.
 */
export function PowerupPreview({
  def,
  className,
  showModes = true,
  defaultMode = 'auto',
}: {
  def: PowerupDef | null;
  className?: string;
  showModes?: boolean;
  defaultMode?: PreviewMode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<PowerupStage | null>(null);
  const [mode, setMode] = useState<PreviewMode>(defaultMode);
  const [failed, setFailed] = useState(false);
  const [booting, setBooting] = useState(true);
  const latest = useRef({ def, mode });
  latest.current = { def, mode };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let stage: PowerupStage;
    try {
      stage = createPowerupStage({ onFail: () => setFailed(true) });
    } catch (err) {
      console.warn('[powerup-preview] 3D stage unavailable, showing the 2D preview', err);
      setFailed(true);
      return;
    }
    stageRef.current = stage;
    const canvas = stage.canvas;
    canvas.className = 'h-full w-full';
    host.appendChild(canvas);
    const fit = () => {
      const r = host.getBoundingClientRect();
      stage.setSize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    let raf = 0;
    let last = performance.now();
    let running = true;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!running || document.hidden) {
        last = now;
        return;
      }
      stage.render((now - last) / 1000);
      last = now;
    };
    raf = requestAnimationFrame(loop);
    const io = new IntersectionObserver((entries) => {
      running = entries.some((e) => e.isIntersecting);
    });
    io.observe(host);
    const boot = window.setTimeout(() => setBooting(false), 900);
    return () => {
      window.clearTimeout(boot);
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      stage.dispose();
      stageRef.current = null;
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    stageRef.current?.show(def, mode);
  }, [def, mode]);

  return (
    <div className={cn('relative overflow-hidden rounded-lg border border-slate-700/60 bg-slate-950', className)}>
      <div ref={hostRef} className="h-full min-h-[200px] w-full" data-testid="powerup-preview" />
      {booting && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 bg-slate-950">
          <PowerupPreviewFallback def={def} />
        </div>
      )}
      {showModes && !failed && (
        <div className="absolute bottom-2 left-2 flex gap-1 rounded-md bg-slate-900/80 p-1 text-[10px]">
          {(['auto', 'run', 'cast'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                'rounded px-2 py-0.5 uppercase tracking-wide',
                mode === m ? 'bg-primary text-primary-foreground' : 'text-slate-300 hover:bg-slate-800'
              )}
            >
              {m === 'auto' ? 'Cast + run' : m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
