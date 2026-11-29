import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDITOR_PREFERENCES,
  applyQualityPreset,
  effectivePixelRatio,
  sanitizeEditorPreferences,
} from './editor-preferences';

describe('editor preferences', () => {
  it('falls back to defaults for junk input', () => {
    expect(sanitizeEditorPreferences(null)).toEqual(DEFAULT_EDITOR_PREFERENCES);
    expect(sanitizeEditorPreferences('x')).toEqual(DEFAULT_EDITOR_PREFERENCES);
    expect(sanitizeEditorPreferences({ renderScale: 'abc', editorFov: NaN })).toEqual(
      DEFAULT_EDITOR_PREFERENCES
    );
  });

  it('clamps numeric ranges and validates enums', () => {
    const p = sanitizeEditorPreferences({ renderScale: 9, editorFov: 5, flySpeed: 100, autosaveSeconds: 45 });
    expect(p.renderScale).toBe(2);
    expect(p.editorFov).toBe(30);
    expect(p.flySpeed).toBe(4);
    expect(p.autosaveSeconds).toBe(0);
    expect(sanitizeEditorPreferences({ autosaveSeconds: 60 }).autosaveSeconds).toBe(60);
  });

  it('keeps only boolean perf flags', () => {
    const p = sanitizeEditorPreferences({ perf: { hideFog: true, hideFloor: 'yes', bogus: true } });
    expect(p.perf.hideFog).toBe(true);
    expect(p.perf.hideFloor).toBe(false);
    expect((p.perf as Record<string, unknown>).bogus).toBeUndefined();
  });

  it('quality presets move render cost, not unrelated prefs', () => {
    const low = applyQualityPreset(DEFAULT_EDITOR_PREFERENCES, 'low');
    expect(low.shadows).toBe(false);
    expect(low.perf.disableBloom).toBe(true);
    const ultra = applyQualityPreset(low, 'ultra');
    expect(ultra.shadows).toBe(true);
    expect(ultra.perf.disableBloom).toBe(false);
    expect(ultra.renderScale).toBe(2);
    expect(applyQualityPreset({ ...DEFAULT_EDITOR_PREFERENCES, flySpeed: 3 }, 'low').flySpeed).toBe(3);
  });

  it('effectivePixelRatio respects the cap and the device', () => {
    expect(effectivePixelRatio(DEFAULT_EDITOR_PREFERENCES, 3)).toBe(2);
    expect(effectivePixelRatio({ ...DEFAULT_EDITOR_PREFERENCES, renderScale: 1.5 }, 1)).toBe(1);
    const capped = { ...DEFAULT_EDITOR_PREFERENCES, perf: { ...DEFAULT_EDITOR_PREFERENCES.perf, capPixelRatio: true } };
    expect(effectivePixelRatio(capped, 3)).toBe(1);
  });
});
