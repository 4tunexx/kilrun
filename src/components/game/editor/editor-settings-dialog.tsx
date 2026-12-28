'use client';

import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PlayerMatchSettingsFields } from '../player-match-settings-form';
import { DEFAULT_PLAYER_MATCH_SETTINGS, type PlayerMatchSettings } from '../player-match-settings';
import {
  AUTOSAVE_CHOICES,
  DEFAULT_EDITOR_PREFERENCES,
  applyQualityPreset,
  type EditorPreferences,
  type QualityPreset,
} from './editor-preferences';
import type { EditorPerfMode } from './editor-viewport';

export type SettingsTabId = 'graphics' | 'audio' | 'controls' | 'editor' | 'playtest';

const TABS: { id: SettingsTabId; label: string }[] = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'audio', label: 'Audio' },
  { id: 'controls', label: 'Camera & controls' },
  { id: 'editor', label: 'Editor' },
  { id: 'playtest', label: 'Play Test' },
];

const PRESETS: { id: QualityPreset; label: string; hint: string }[] = [
  { id: 'low', label: 'Low', hint: 'No bloom/shadows, 1× pixels' },
  { id: 'medium', label: 'Medium', hint: '1× pixels, shadows + bloom' },
  { id: 'high', label: 'High', hint: '1.5× pixels' },
  { id: 'ultra', label: 'Ultra', hint: '2× pixels, everything on' },
];

const PERF_ROWS: { key: keyof EditorPerfMode; label: string }[] = [
  { key: 'disableBloom', label: 'Disable bloom in editor (biggest GPU saving)' },
  { key: 'capPixelRatio', label: 'Render editor at 1× pixel ratio' },
  { key: 'skipCollisionGizmos', label: 'Skip collision wireframes' },
  { key: 'hideFloor', label: 'Hide floor / void disc' },
  { key: 'hideSkyTexture', label: 'Hide sky texture (solid color)' },
  { key: 'hideVoidEffects', label: 'Hide void glow / shadow' },
  { key: 'hideFog', label: 'Hide fog' },
  { key: 'hideWeather', label: 'Hide weather' },
];

function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex items-start justify-between gap-3 text-sm text-white/80">
      <span>
        {label}
        {hint && <span className="block text-[11px] text-white/40">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 shrink-0 accent-cyan-400"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-sm text-white/80">
      {label} ({format(value)})
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        className="mt-1 w-full accent-cyan-400"
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function EditorSettingsDialog({
  open,
  initialTab = 'graphics',
  prefs,
  matchSettings,
  onPrefsChange,
  onMatchSettingsChange,
  onClose,
}: {
  open: boolean;
  initialTab?: SettingsTabId;
  prefs: EditorPreferences;
  matchSettings: PlayerMatchSettings;
  onPrefsChange: (next: EditorPreferences) => void;
  onMatchSettingsChange: (next: PlayerMatchSettings) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = React.useState<SettingsTabId>(initialTab);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Esc closes ONLY this dialog. Capture phase + stopImmediatePropagation so the
  // editor's own Esc handler (deselect / collapse UI) never also runs.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  if (!open) return null;

  const patch = (partial: Partial<EditorPreferences>) => onPrefsChange({ ...prefs, ...partial });
  const patchPerf = (key: keyof EditorPerfMode, v: boolean) =>
    onPrefsChange({ ...prefs, perf: { ...prefs.perf, [key]: v } });

  const resetAll = () => {
    onPrefsChange({ ...DEFAULT_EDITOR_PREFERENCES, perf: { ...DEFAULT_EDITOR_PREFERENCES.perf } });
    onMatchSettingsChange({ ...DEFAULT_PLAYER_MATCH_SETTINGS });
  };

  return (
    <div className="fixed inset-0 z-[450] grid place-items-center bg-black/60 p-4" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kilrun Engine settings"
        className="flex max-h-[min(86vh,720px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-cyan-400/30 bg-[#0f1724] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <p className="text-sm font-black tracking-wide text-white">Kilrun Engine settings</p>
            <p className="text-[11px] text-white/45">This device only · never saved into a map · Esc closes this window</p>
          </div>
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-lg text-white/70 hover:bg-white/10"
            onClick={onClose}
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-white/10 px-3 py-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
                tab === t.id ? 'bg-cyan-500/25 text-cyan-100' : 'text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {tab === 'graphics' && (
            <>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-white/50">Quality preset</p>
                <div className="grid grid-cols-4 gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.hint}
                      onClick={() => {
                        const next = applyQualityPreset(prefs, p.id);
                        onPrefsChange(next);
                        onMatchSettingsChange({ ...matchSettings, bloom: !next.perf.disableBloom });
                      }}
                      className="rounded-lg border border-white/15 bg-white/5 px-2 py-2 text-xs font-bold text-white/85 hover:border-cyan-400/50 hover:bg-cyan-500/15"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <Slider
                label="Render scale (max pixel ratio)"
                value={prefs.renderScale}
                min={0.5}
                max={2}
                step={0.25}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(v) => patch({ renderScale: v })}
              />
              <Toggle
                label="Shadows in Play Test"
                checked={prefs.shadows}
                onChange={(v) => patch({ shadows: v })}
                hint="Applies the next time you start Play Test."
              />
              <Toggle
                label="Bloom in Play Test & matches"
                checked={matchSettings.bloom}
                onChange={(v) => onMatchSettingsChange({ ...matchSettings, bloom: v })}
              />
              <Slider
                label="Rain, spit and splatter on screen"
                value={matchSettings.screenSplatter}
                min={0}
                max={1}
                step={0.05}
                format={(v) => (v > 0 ? `${Math.round(v * 100)}%` : 'off')}
                onChange={(v) => onMatchSettingsChange({ ...matchSettings, screenSplatter: v })}
              />
              <div className="space-y-3 border-t border-white/10 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-white/50">Editor viewport only</p>
                {PERF_ROWS.map((r) => (
                  <Toggle key={r.key} label={r.label} checked={prefs.perf[r.key]} onChange={(v) => patchPerf(r.key, v)} />
                ))}
              </div>
            </>
          )}

          {tab === 'audio' && (
            <>
              <p className="text-[11px] text-white/45">Shared with Play Test, the pause menu and live matches.</p>
              <PlayerMatchSettingsFields value={matchSettings} onChange={onMatchSettingsChange} />
            </>
          )}

          {tab === 'controls' && (
            <>
              <Slider
                label="Editor field of view"
                value={prefs.editorFov}
                min={30}
                max={110}
                step={1}
                format={(v) => `${Math.round(v)}°`}
                onChange={(v) => patch({ editorFov: v })}
              />
              <Slider
                label="Free-fly camera speed"
                value={prefs.flySpeed}
                min={0.25}
                max={4}
                step={0.25}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(v) => patch({ flySpeed: v })}
              />
              <Slider
                label="Look sensitivity (Play Test & matches)"
                value={matchSettings.mouseSensMult}
                min={0.25}
                max={2.5}
                step={0.05}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(v) => onMatchSettingsChange({ ...matchSettings, mouseSensMult: v })}
              />
              <p className="text-[11px] text-white/45">Key bindings live in the Controls panel (Studios → Controls).</p>
            </>
          )}

          {tab === 'editor' && (
            <>
              <label className="block text-sm text-white/80">
                Auto-save unsaved changes
                <select
                  className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-2 py-2 text-sm text-white"
                  value={prefs.autosaveSeconds}
                  onChange={(e) =>
                    patch({ autosaveSeconds: Number(e.target.value) as EditorPreferences['autosaveSeconds'] })
                  }
                >
                  {AUTOSAVE_CHOICES.map((s) => (
                    <option key={s} value={s}>
                      {s === 0 ? 'Off (Ctrl+S only)' : s < 60 ? `Every ${s} seconds` : `Every ${s / 60} min`}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[11px] text-white/40">
                  Saves to the same local slot as Ctrl+S — it never publishes or changes MAIN.
                </span>
              </label>
              <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] leading-relaxed text-white/55">
                <p className="mb-1 font-bold text-white/70">Keys</p>
                Esc closes the top-most window, then cancels placement, un-hides the UI, leaves free-fly and clears the
                selection. It never exits the editor — use the Exit button. Ctrl+, opens these settings · Ctrl+S saves ·
                F5 Play Test · F9 toggles collision wireframes during Play Test.
              </div>
            </>
          )}

          {tab === 'playtest' && (
            <>
              <Toggle
                label="Show collision while testing"
                hint="Draws every solid the physics really uses (red = blocking, green = stand-on surface), so invisible walls and hovering are obvious. Press F9 during a test to toggle it."
                checked={prefs.playTestShowCollision}
                onChange={(v) => patch({ playTestShowCollision: v })}
              />
              <Toggle label="Shadows" checked={prefs.shadows} onChange={(v) => patch({ shadows: v })} />
              <Slider
                label="Render scale"
                value={prefs.renderScale}
                min={0.5}
                max={2}
                step={0.25}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(v) => patch({ renderScale: v })}
              />
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
          <Button size="sm" variant="ghost" className="text-xs text-amber-200" onClick={resetAll}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset all to defaults
          </Button>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
