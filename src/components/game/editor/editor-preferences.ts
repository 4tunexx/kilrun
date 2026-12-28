/**
 * Map Editor / Kilrun Engine preferences — local to this device, never saved
 * into a map. Audio, bloom and mouse sensitivity live in the shared
 * PlayerMatchSettings store (also used by the Play Test pause menu and live
 * matches); this store holds everything else the editor needs.
 */
import type { EditorPerfMode } from './editor-viewport';

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export const AUTOSAVE_CHOICES = [0, 30, 60, 120, 300] as const;

export type EditorPreferences = {
  /** Editor viewport visual toggles (same keys as EditorPerfMode). */
  perf: EditorPerfMode;
  /** Max device-pixel ratio for the editor viewport and Play Test (0.5–2). */
  renderScale: number;
  /** Real-time shadows in Play Test. */
  shadows: boolean;
  /** Editor viewport vertical field of view, degrees (30–110). */
  editorFov: number;
  /** Free-fly camera speed multiplier (0.25–4). */
  flySpeed: number;
  /** Seconds between automatic saves of unsaved changes; 0 = off. */
  autosaveSeconds: (typeof AUTOSAVE_CHOICES)[number];
  /** Draw collision pads in Play Test. */
  playTestShowCollision: boolean;
};

export const DEFAULT_EDITOR_PERF: EditorPerfMode = {
  hideFloor: false,
  hideSkyTexture: false,
  hideVoidEffects: false,
  hideFog: false,
  hideWeather: false,
  disableBloom: false,
  capPixelRatio: false,
  skipCollisionGizmos: false,
};

export const DEFAULT_EDITOR_PREFERENCES: EditorPreferences = {
  perf: { ...DEFAULT_EDITOR_PERF },
  renderScale: 2,
  shadows: true,
  editorFov: 55,
  flySpeed: 1,
  autosaveSeconds: 0,
  playTestShowCollision: false,
};

const KEY = 'kilrun.editorPreferences.v1';
export const EDITOR_PREFS_EVENT = 'kilrun:editor-preferences';

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function sanitizeEditorPreferences(raw: unknown): EditorPreferences {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<EditorPreferences> & {
    perf?: Partial<EditorPerfMode>;
  };
  const d = DEFAULT_EDITOR_PREFERENCES;
  const perf = { ...DEFAULT_EDITOR_PERF };
  for (const k of Object.keys(perf) as (keyof EditorPerfMode)[]) {
    if (typeof r.perf?.[k] === 'boolean') perf[k] = r.perf[k] as boolean;
  }
  const autosave = Number(r.autosaveSeconds);
  return {
    perf,
    renderScale: clamp(r.renderScale, 0.5, 2, d.renderScale),
    shadows: r.shadows !== false,
    editorFov: clamp(r.editorFov, 30, 110, d.editorFov),
    flySpeed: clamp(r.flySpeed, 0.25, 4, d.flySpeed),
    autosaveSeconds: (AUTOSAVE_CHOICES as readonly number[]).includes(autosave)
      ? (autosave as EditorPreferences['autosaveSeconds'])
      : d.autosaveSeconds,
    playTestShowCollision: r.playTestShowCollision === true,
  };
}

export function loadEditorPreferences(): EditorPreferences {
  if (typeof window === 'undefined') return sanitizeEditorPreferences(null);
  try {
    const raw = window.localStorage.getItem(KEY);
    return sanitizeEditorPreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizeEditorPreferences(null);
  }
}

export function saveEditorPreferences(next: EditorPreferences): EditorPreferences {
  const clean = sanitizeEditorPreferences(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    /* quota / private mode — still applied this session via the event */
  }
  try {
    window.dispatchEvent(new CustomEvent(EDITOR_PREFS_EVENT, { detail: clean }));
  } catch {
    /* non-browser */
  }
  return clean;
}

/** One-click quality bundles. Only touches render cost, never content. */
export function applyQualityPreset(
  prefs: EditorPreferences,
  preset: QualityPreset
): EditorPreferences {
  const base = { ...prefs, perf: { ...prefs.perf } };
  switch (preset) {
    case 'low':
      return {
        ...base,
        renderScale: 1,
        shadows: false,
        perf: { ...base.perf, disableBloom: true, capPixelRatio: true, hideVoidEffects: true },
      };
    case 'medium':
      return {
        ...base,
        renderScale: 1,
        shadows: true,
        perf: { ...base.perf, disableBloom: false, capPixelRatio: true, hideVoidEffects: false },
      };
    case 'high':
      return {
        ...base,
        renderScale: 1.5,
        shadows: true,
        perf: { ...base.perf, disableBloom: false, capPixelRatio: false, hideVoidEffects: false },
      };
    case 'ultra':
    default:
      return {
        ...base,
        renderScale: 2,
        shadows: true,
        perf: { ...base.perf, disableBloom: false, capPixelRatio: false, hideVoidEffects: false },
      };
  }
}

/** Effective device-pixel-ratio cap for a renderer. */
export function effectivePixelRatio(prefs: EditorPreferences, devicePixelRatio: number): number {
  const cap = prefs.perf.capPixelRatio ? 1 : prefs.renderScale;
  return Math.max(0.5, Math.min(devicePixelRatio || 1, cap));
}
