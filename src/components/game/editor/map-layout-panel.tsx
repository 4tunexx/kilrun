'use client';

/** Layout check and named areas, docked beside the view so the map stays in sight. */
import { useMemo, useState } from 'react';
import { CheckCircle2, Crosshair, MapPin, RefreshCw, Trash2, X } from 'lucide-react';
import { areaAround } from './map-areas';
import type { MapArea, MapDocument } from './map-document';
import { checkMapLayout, type LayoutIssueKind } from './map-layout';

const KIND_LABEL: Record<LayoutIssueKind, string> = {
  crossing: 'Runs through',
  inside: 'Overlaps',
  floating: 'Floating',
  spawn: 'Blocked spawn',
  sightline: 'Open sightline',
};
const MAX_SHOWN = 80;
const smallButton = 'shrink-0 rounded-md border border-sky-400/50 bg-sky-500/25 px-2 py-1 text-[10px] font-bold uppercase text-white hover:bg-sky-500/45';

export function MapLayoutPanel({
  readDoc,
  selectedIds,
  onShow,
  onAreas,
  onClose,
}: {
  /** The map as it is now, with edits not yet saved. */
  readDoc: () => MapDocument;
  selectedIds: string[];
  onShow: (ids: string[]) => void;
  onAreas: (areas: MapArea[]) => void;
  onClose: () => void;
}) {
  const [run, setRun] = useState(0);
  const [areas, setAreas] = useState<MapArea[]>(() => readDoc().areas ?? []);
  // Checked when the panel opens and on "Check again", not on every edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const issues = useMemo(() => checkMapLayout(readDoc()), [run]);

  const save = (next: MapArea[]) => {
    setAreas(next);
    onAreas(next);
  };

  return (
    <div
      role="dialog"
      aria-label="Map layout"
      className="absolute bottom-28 right-3 top-3 z-[88] flex w-[min(20rem,calc(100%-1.5rem))] flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/95 p-3 text-xs text-white/85 shadow-2xl"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">Map layout</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-white/60 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-white/70">{issues.length ? `${issues.length} to look at` : 'Layout check'}</h3>
          <button type="button" onClick={() => setRun((n) => n + 1)} className="flex items-center gap-1 text-white/70 hover:text-white">
            <RefreshCw className="h-3.5 w-3.5" /> Check again
          </button>
        </div>
        {issues.length === 0 ? (
          <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-500/10 p-2.5 text-emerald-100">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> Nothing floats, overlaps or blocks a spawn.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {issues.slice(0, MAX_SHOWN).map((issue) => (
              <li key={`${issue.kind}-${issue.ids.join()}`} className="flex items-start gap-2 rounded-lg bg-white/5 p-2">
                <span className="flex-1">
                  <b className="block text-[10px] text-amber-300">{KIND_LABEL[issue.kind]}</b>
                  {issue.message}
                </span>
                <button type="button" className={smallButton} onClick={() => onShow(issue.ids)}>
                  <Crosshair className="mr-1 inline h-3 w-3" />
                  Show
                </button>
              </li>
            ))}
            {issues.length > MAX_SHOWN && <li className="text-white/50">and {issues.length - MAX_SHOWN} more</li>}
          </ul>
        )}
      </section>

      <section>
        <h3 className="font-bold text-white/70">Named areas</h3>
        <p className="mt-1 text-white/55">Players see these names on the minimap and the full map.</p>
        <ul className="mt-2 space-y-1.5">
          {areas.map((a, i) => (
            <li key={`${i}-${a.x}-${a.z}`} className="flex items-center gap-2 rounded-lg bg-white/5 p-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
              <input
                defaultValue={a.name}
                maxLength={32}
                aria-label="Area name"
                className="min-w-0 flex-1 rounded border border-white/10 bg-black/40 px-2 py-1"
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (!name) e.target.value = a.name;
                  else if (name !== a.name) save(areas.map((b, j) => (j === i ? { ...b, name } : b)));
                }}
              />
              <span className="shrink-0 tabular-nums text-white/45">
                {Math.round(a.width)} × {Math.round(a.depth)} m
              </span>
              <button type="button" aria-label={`Delete ${a.name}`} className="p-1 text-white/50 hover:text-red-300" onClick={() => save(areas.filter((_, j) => j !== i))}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={`${smallButton} mt-2 w-full py-2`} onClick={() => save([...areas, areaAround(readDoc(), selectedIds, `Area ${areas.length + 1}`)])}>
          {selectedIds.length ? `Add area around ${selectedIds.length} selected` : 'Add area around the whole map'}
        </button>
      </section>
    </div>
  );
}
