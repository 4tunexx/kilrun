'use client';

import { AlertTriangle, CheckCircle2, Rocket, X, XCircle } from 'lucide-react';
import type { MapValidationIssue } from './map-validate';
import { PUBLISH_FIX_LABELS, type PublishFix } from './publish-fixes';

/** Checklist shown before a map goes live. Errors block; warnings don't. */
export function PublishDialog({
  mapName,
  modeTitle,
  issues,
  onFix,
  onPublish,
  onClose,
}: {
  mapName: string;
  modeTitle: string;
  issues: MapValidationIssue[];
  onFix: (fix: PublishFix) => void;
  onPublish: () => void;
  onClose: () => void;
}) {
  const errors = issues.filter((i) => i.level === 'error').length;
  const sorted = [...issues].sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'));

  return (
    <div
      className="absolute inset-0 z-[95] flex items-start justify-center bg-black/60 p-4 pt-16"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Publish map"
        className="flex max-h-full w-full max-w-lg flex-col rounded-2xl border border-emerald-400/40 bg-slate-950/95 p-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-200">Publish map</h2>
            <p className="mt-1 text-xs text-white/70">
              “{mapName}” becomes the live {modeTitle} map for all players.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-white/60 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="mt-3 min-h-0 space-y-1.5 overflow-y-auto">
          {sorted.length === 0 && (
            <li className="flex items-center gap-2 rounded-lg bg-emerald-500/10 p-2.5 text-xs text-emerald-100">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              All checks passed.
            </li>
          )}
          {sorted.map((issue) => (
            <li key={issue.message} className="flex items-start gap-2 rounded-lg bg-white/5 p-2.5 text-xs text-white/85">
              {issue.level === 'error' ? (
                <XCircle className="h-4 w-4 shrink-0 text-red-400" aria-label="Must fix" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-label="Warning" />
              )}
              <span className="flex-1">{issue.message}</span>
              {issue.fix && (
                <button
                  type="button"
                  onClick={() => onFix(issue.fix!)}
                  className="shrink-0 rounded-md border border-sky-400/50 bg-sky-500/25 px-2 py-1 text-[10px] font-bold uppercase text-white hover:bg-sky-500/45"
                >
                  {PUBLISH_FIX_LABELS[issue.fix]}
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={errors > 0}
          onClick={onPublish}
          className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/35 py-2.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-500/55 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Rocket className="h-4 w-4" />
          {errors ? `Fix ${errors} problem${errors === 1 ? '' : 's'} first` : issues.length ? 'Publish anyway' : 'Publish now'}
        </button>
      </div>
    </div>
  );
}
