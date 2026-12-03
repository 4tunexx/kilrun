'use client';

/**
 * The clip as recorded, with the crop and fades drawn on it. Drag either edge of
 * the bright area to crop.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { waveformPeaks } from './sound-info';

const COLUMNS = 600;
const HEIGHT = 120;

export function Waveform({
  buffer,
  trimStartMs,
  trimEndMs,
  fadeInMs,
  fadeOutMs,
  playing,
  skippedMs = 0,
  onTrim,
}: {
  buffer: AudioBuffer;
  trimStartMs: number;
  trimEndMs: number | null;
  fadeInMs: number;
  fadeOutMs: number;
  /** When the preview started (performance.now), how long it runs and how fast. */
  playing: { at: number; seconds: number; rate: number } | null;
  /** Leading silence the game skips when no crop is set. */
  skippedMs?: number;
  onTrim: (startMs: number, endMs: number | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<'start' | 'end' | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const totalMs = buffer.duration * 1000;
  const peaks = useMemo(() => waveformPeaks(buffer.getChannelData(0), COLUMNS), [buffer]);
  const endMs = trimEndMs ?? totalMs;

  useEffect(() => {
    if (!playing) {
      setHead(null);
      return;
    }
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - playing.at) / 1000;
      if (t > playing.seconds) {
        setHead(null);
        return;
      }
      setHead(trimStartMs + skippedMs + t * 1000 * playing.rate);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, trimStartMs, skippedMs]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const x = (ms: number) => (ms / Math.max(1, totalMs)) * COLUMNS;
    ctx.clearRect(0, 0, COLUMNS, HEIGHT);
    ctx.fillStyle = 'rgba(56,189,248,0.10)';
    ctx.fillRect(x(trimStartMs), 0, x(endMs) - x(trimStartMs), HEIGHT);
    peaks.forEach((peak, i) => {
      const ms = (i / COLUMNS) * totalMs;
      ctx.fillStyle = ms >= trimStartMs && ms <= endMs ? '#38bdf8' : 'rgba(148,163,184,0.35)';
      const h = Math.max(1, peak * (HEIGHT - 8));
      ctx.fillRect(i, (HEIGHT - h) / 2, 1, h);
    });
    if (skippedMs > 0) {
      ctx.fillStyle = 'rgba(2,6,23,0.6)';
      ctx.fillRect(0, 0, x(skippedMs), HEIGHT);
    }
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (fadeInMs > 0) {
      ctx.moveTo(x(trimStartMs), HEIGHT - 2);
      ctx.lineTo(x(Math.min(endMs, trimStartMs + fadeInMs)), 2);
    }
    if (fadeOutMs > 0) {
      ctx.moveTo(x(Math.max(trimStartMs, endMs - fadeOutMs)), 2);
      ctx.lineTo(x(endMs), HEIGHT - 2);
    }
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x(trimStartMs) - 1, 0, 2, HEIGHT);
    ctx.fillRect(x(endMs) - 1, 0, 2, HEIGHT);
    if (head != null && head <= endMs) {
      ctx.fillStyle = '#34d399';
      ctx.fillRect(x(head) - 1, 0, 2, HEIGHT);
    }
  }, [peaks, trimStartMs, endMs, fadeInMs, fadeOutMs, head, totalMs, skippedMs]);

  const at = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * totalMs);
  };

  const move = (ms: number) => {
    if (dragging.current === 'start') {
      onTrim(Math.min(ms, Math.round(endMs) - 20), trimEndMs);
    } else if (dragging.current === 'end') {
      const next = Math.max(ms, trimStartMs + 20);
      onTrim(trimStartMs, next >= totalMs - 5 ? null : next);
    }
  };

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={COLUMNS}
        height={HEIGHT}
        role="img"
        aria-label="Waveform. Drag the white edges to crop."
        className="h-[120px] w-full cursor-ew-resize touch-none rounded-lg border border-white/10 bg-black/40"
        onPointerDown={(e) => {
          const ms = at(e);
          dragging.current = Math.abs(ms - trimStartMs) <= Math.abs(ms - endMs) ? 'start' : 'end';
          e.currentTarget.setPointerCapture(e.pointerId);
          move(ms);
        }}
        onPointerMove={(e) => dragging.current && move(at(e))}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      />
      <div className="mt-1 flex justify-between text-[10px] text-white/40 tabular-nums">
        <span>0 s</span>
        <span>
          keeps {(trimStartMs / 1000).toFixed(2)} – {(endMs / 1000).toFixed(2)} s
        </span>
        <span>{buffer.duration.toFixed(2)} s</span>
      </div>
    </div>
  );
}
