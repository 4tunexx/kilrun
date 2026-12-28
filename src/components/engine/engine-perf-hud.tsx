'use client';

import React from 'react';
import type { EditorRenderStats, EditorViewportApi } from '@/components/game/editor/editor-viewport';

/** Reads its own numbers, so that a new reading redraws this bar and not the whole engine. */
export function EnginePerfHud({
  viewport,
  hidden,
}: {
  viewport: React.RefObject<EditorViewportApi | null>;
  hidden?: boolean;
}) {
  const [stats, setStats] = React.useState<EditorRenderStats | null>(null);
  React.useEffect(() => {
    if (hidden) return;
    const id = window.setInterval(() => setStats(viewport.current?.getRenderStats() ?? null), 500);
    return () => window.clearInterval(id);
  }, [viewport, hidden]);
  if (hidden) return null;
  return (
    <div className="shrink-0 h-7 px-3 flex items-center gap-3 border-t border-white/10 bg-[#080c12] text-[10px] font-mono tracking-wide text-slate-400 overflow-x-auto whitespace-nowrap">
      <span className="text-cyan-300 font-semibold">
        {stats ? `${stats.fps.toFixed(0)} FPS` : '— FPS'}
      </span>
      <span>{stats ? `${stats.frameMs.toFixed(1)} ms` : '—'}</span>
      <span className="text-slate-500">|</span>
      <span>{stats?.webgl ?? 'WebGL'}</span>
      {stats?.gpu ? (
        <span className="truncate max-w-[220px]" title={stats.gpu}>
          {stats.gpu}
        </span>
      ) : null}
      <span className="text-slate-500">|</span>
      <span>{stats ? `${stats.calls} draws` : '—'}</span>
      <span>{stats ? `${stats.triangles.toLocaleString()} tris` : '—'}</span>
      <span>{stats ? `${stats.textures} tex` : '—'}</span>
      <span className="text-slate-500">|</span>
      <span>{stats?.entities ?? 0} entities</span>
      <span>{stats?.collision ?? 0} collision</span>
      {stats?.idle ? <span className="text-slate-500">idle</span> : null}
    </div>
  );
}
