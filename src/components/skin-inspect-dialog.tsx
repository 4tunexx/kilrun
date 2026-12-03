'use client';

/**
 * "Inspect" popup for any skin: the weapon on its own, or the character wearing
 * the skin (or the part alone), turning slowly. Drag to look around.
 */
import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { SkinStage } from '@/components/game/editor/skin-stage';
import type { SkinView, SkinViewMode } from '@/lib/skin-view';
import { cn } from '@/lib/utils';

const MODE_LABEL: Record<SkinViewMode, string> = {
  weapon: 'Weapon',
  worn: 'On character',
  part: 'Item only',
};

const SPIN_SPEED = 0.45;

function InspectViewport({ view, mode }: { view: SkinView; mode: SkinViewMode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<SkinStage | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [spinning, setSpinning] = useState(true);
  const spinRef = useRef(spinning);
  spinRef.current = spinning;
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!host) return;
    let cancelled = false;
    let raf = 0;
    let created: SkinStage | null = null;
    let observer: ResizeObserver | null = null;
    // Loaded on demand: the 3D code stays out of the shop until someone inspects.
    void import('@/components/game/editor/skin-stage')
      .then(({ createSkinStage }) => {
        if (cancelled) return;
        const next = createSkinStage();
        created = next;
        Object.assign(next.canvas.style, { width: '100%', height: '100%', display: 'block' });
        host.appendChild(next.canvas);
        const resize = () =>
          next.setSize(
            Math.max(1, host.clientWidth),
            Math.max(1, host.clientHeight),
            Math.min(window.devicePixelRatio, 2)
          );
        resize();
        observer = new ResizeObserver(resize);
        observer.observe(host);
        // React owns the wheel as a passive listener, so zoom is bound here.
        next.canvas.addEventListener(
          'wheel',
          (e) => {
            e.preventDefault();
            next.orbit(0, 0, 1 + Math.sign(e.deltaY) * 0.08);
          },
          { passive: false }
        );
        let last = performance.now();
        const tick = () => {
          raf = requestAnimationFrame(tick);
          const now = performance.now();
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (spinRef.current && !drag.current) next.orbit(dt * SPIN_SPEED, 0);
          next.render(dt);
        };
        raf = requestAnimationFrame(tick);
        setStage(next);
      })
      .catch((err) => {
        console.warn('[inspect]', err);
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      created?.dispose();
      setStage(null);
    };
  }, [host]);

  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    setStatus('loading');
    stage
      .show(view.attachments, mode)
      .then((shown) => {
        if (!cancelled && shown) setStatus('ready');
      })
      .catch((err) => {
        console.warn('[inspect]', err);
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
    };
    // The attachments belong to the item being inspected; only mode switches them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, mode]);

  return (
    <div className="relative h-[min(62vh,560px)] w-full overflow-hidden rounded-lg border border-white/10 bg-[radial-gradient(ellipse_at_center,#27344c_0%,#0b1120_75%)]">
      <div
        ref={setHost}
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          stage?.orbit((e.clientX - drag.current.x) * 0.01, (e.clientY - drag.current.y) * 0.008);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      {status !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-slate-300">
          {status === 'loading' ? (
            <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading skin" />
          ) : (
            'This skin could not be shown in 3D.'
          )}
        </div>
      )}
      <Button
        size="sm"
        variant="secondary"
        className="absolute bottom-3 right-3 h-8 gap-1.5 text-xs"
        onClick={() => setSpinning((s) => !s)}
      >
        {spinning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        {spinning ? 'Pause' : 'Spin'}
      </Button>
      <p className="pointer-events-none absolute bottom-4 left-3 text-[11px] text-slate-400">
        Drag to turn · scroll to zoom
      </p>
    </div>
  );
}

export function SkinInspectDialog({
  name,
  subtitle,
  view,
  onClose,
}: {
  name: string;
  subtitle?: string;
  /** Null keeps the popup closed. */
  view: SkinView | null;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<SkinViewMode | null>(null);
  const mode = view && (picked && view.modes.includes(picked) ? picked : view.mode);

  const close = () => {
    setPicked(null);
    onClose();
  };

  return (
    <Dialog open={!!view} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-3xl gap-3 bg-slate-950/95 p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{name}</DialogTitle>
          <DialogDescription className="text-xs uppercase tracking-wide">
            {subtitle || 'Skin preview'}
          </DialogDescription>
        </DialogHeader>
        {view && view.modes.length > 1 && (
          <div className="flex gap-2" role="group" aria-label="Preview style">
            {view.modes.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setPicked(m)}
                className={cn(
                  'rounded-md border px-3 py-1 text-xs font-semibold transition-colors',
                  mode === m
                    ? 'border-primary/50 bg-primary/20 text-primary'
                    : 'border-slate-700/40 bg-slate-800/40 text-slate-300 hover:text-white'
                )}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        )}
        {view && mode && <InspectViewport view={view} mode={mode} />}
      </DialogContent>
    </Dialog>
  );
}
