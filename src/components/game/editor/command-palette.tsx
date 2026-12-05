'use client';

/** Ctrl+K: one search box for every command, object in the map and model. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PaletteItem {
  id: string;
  group: 'Command' | 'Object' | 'Place model';
  label: string;
  hint?: string;
  keys?: string;
  run: () => void;
}

const MAX_RESULTS = 60;

/** Every typed word must appear; matches at the start of the name rank first. */
export function searchPalette(items: PaletteItem[], query: string): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items.filter((i) => i.group === 'Command').slice(0, MAX_RESULTS);
  return items
    .map((item, order) => {
      const label = item.label.toLowerCase();
      const text = `${label} ${item.group} ${item.hint ?? ''}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) return null;
      const rank = label.startsWith(words[0]!) ? 0 : label.includes(words[0]!) ? 1 : 2;
      return { item, rank, order };
    })
    .filter((r): r is { item: PaletteItem; rank: number; order: number } => !!r)
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, MAX_RESULTS)
    .map((r) => r.item);
}

export function CommandPalette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchPalette(items, query), [items, query]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, results]);

  const pick = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="absolute inset-0 z-[500] flex items-start justify-center bg-black/40 px-3 pt-[12vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Search"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-white/15 bg-slate-950 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-3">
          <Search className="h-4 w-4 shrink-0 text-white/40" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                setActive((i) => (results.length ? (i + step + results.length) % results.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(results[active]);
              }
            }}
            placeholder="Search commands, objects, models…"
            className="h-11 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/35"
          />
        </div>
        <div ref={listRef} role="listbox" className="max-h-[50vh] overflow-y-auto p-1">
          {results.map((item, i) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              onClick={() => pick(item)}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs',
                i === active ? 'bg-cyan-500/20 text-white' : 'text-white/75'
              )}
            >
              <span className="w-20 shrink-0 text-[9px] font-bold uppercase tracking-wide text-white/35">
                {item.group}
              </span>
              <span className="truncate font-semibold">{item.label}</span>
              {item.hint && <span className="truncate text-white/35">{item.hint}</span>}
              {item.keys && (
                <kbd className="ml-auto shrink-0 rounded border border-white/15 px-1.5 text-[10px] text-white/50">
                  {item.keys}
                </kbd>
              )}
            </button>
          ))}
          {!results.length && <p className="px-3 py-4 text-xs text-white/40">Nothing matches.</p>}
        </div>
      </div>
    </div>
  );
}
