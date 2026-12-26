'use client';

/** Undo, backup and search pieces shared by the studios. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Search, Undo2, Upload } from 'lucide-react';

/** Changes closer together than this (a slider drag) undo as one step. */
const STEP_MS = 400;
const MAX_STEPS = 60;

export function useStudioUndo<T>(value: T, restore: (previous: T) => void, resetKey?: unknown) {
  const past = useRef<T[]>([]);
  const last = useRef(value);
  const changedAt = useRef(0);
  const [steps, setSteps] = useState(0);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const key = useRef(resetKey);

  useEffect(() => {
    // Another document was loaded: its history is not this one's.
    if (!Object.is(key.current, resetKey)) {
      key.current = resetKey;
      past.current = [];
      last.current = value;
      changedAt.current = 0;
      setSteps(0);
      return;
    }
    if (Object.is(value, last.current)) return;
    // A reload of the same settings is not an edit.
    if (JSON.stringify(value) === JSON.stringify(last.current)) {
      last.current = value;
      return;
    }
    const now = Date.now();
    if (now - changedAt.current > STEP_MS) past.current = [...past.current, last.current].slice(-MAX_STEPS);
    changedAt.current = now;
    last.current = value;
    setSteps(past.current.length);
  }, [value, resetKey]);

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (previous === undefined) return;
    last.current = previous;
    changedAt.current = 0;
    setSteps(past.current.length);
    restoreRef.current(previous);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const el = e.target as HTMLInputElement | null;
      // Text boxes keep their own undo.
      if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(el.type)))) return;
      if (!past.current.length) return;
      e.preventDefault();
      // Capture phase: the map's own undo must not also run.
      e.stopPropagation();
      undo();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [undo]);

  return { undo, canUndo: steps > 0 };
}

const SMALL =
  'flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[10px] font-bold text-white/70 hover:bg-white/10 disabled:opacity-35';

export function UndoButton({ undo, canUndo }: { undo: () => void; canUndo: boolean }) {
  return (
    <button type="button" className={SMALL} onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
      <Undo2 className="w-3 h-3" />
      Undo
    </button>
  );
}

interface BackupFile {
  kilrun: string;
  data: unknown;
}

/** Save these settings to a file, or bring them back from one. */
export function BackupButtons({
  kind,
  data,
  onImport,
  onError,
}: {
  kind: string;
  data: unknown;
  onImport: (data: unknown) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  const download = () => {
    const file: BackupFile = { kilrun: kind, data };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `kilrun-${kind}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const read = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Partial<BackupFile>;
      if (parsed.kilrun !== kind || !parsed.data || typeof parsed.data !== 'object') {
        onError(`That file is not a ${kind} backup.`);
        return;
      }
      onImport(parsed.data);
    } catch {
      onError('That file could not be read.');
    }
  };

  return (
    <>
      <button type="button" className={SMALL} onClick={download} title="Download these settings as a file">
        <Download className="w-3 h-3" />
        Export
      </button>
      <button type="button" className={SMALL} onClick={() => input.current?.click()} title="Load settings from a file">
        <Upload className="w-3 h-3" />
        Import
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
    </>
  );
}

export function StudioSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-2 py-1">
      <Search className="w-3 h-3 shrink-0 text-white/40" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 bg-transparent text-[11px] text-white outline-none"
      />
    </label>
  );
}

/** Every word typed appears somewhere in the text. */
export function matchesSearch(query: string, ...text: (string | null | undefined)[]): boolean {
  const hay = text.filter(Boolean).join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => hay.includes(word));
}
