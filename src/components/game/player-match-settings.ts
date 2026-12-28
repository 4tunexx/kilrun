/** Local in-match pause settings (graphics / audio / look). Not saved on the map. */

import { GRAPHICS_LEVELS, type GraphicsLevel } from './renderer/frame-governor';

export type PlayerMatchSettings = {
  /** Sharpness and shadows. 'auto' lowers the sharpness only while the game cannot keep up. */
  graphics: GraphicsLevel;
  bloom: boolean;
  /** Kill combos: camera zoom, banner and hit counter. */
  killEffects: boolean;
  /** Rain, spit and splatter on the camera, 0 (off) to 1. */
  screenSplatter: number;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  mouseSensMult: number;
};

export const DEFAULT_PLAYER_MATCH_SETTINGS: PlayerMatchSettings = {
  graphics: 'auto',
  bloom: true,
  killEffects: true,
  screenSplatter: 0.8,
  masterVolume: 1,
  sfxVolume: 1,
  musicVolume: 1,
  mouseSensMult: 1,
};

const KEY = 'kilrun.playerMatchSettings.v1';

export function loadPlayerMatchSettings(): PlayerMatchSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_PLAYER_MATCH_SETTINGS };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PLAYER_MATCH_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PlayerMatchSettings>;
    return sanitizePlayerMatchSettings(parsed);
  } catch {
    return { ...DEFAULT_PLAYER_MATCH_SETTINGS };
  }
}

export function savePlayerMatchSettings(next: PlayerMatchSettings): PlayerMatchSettings {
  const sanitized = sanitizePlayerMatchSettings(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(sanitized));
  } catch {
    /* ignore quota */
  }
  return sanitized;
}

export function sanitizePlayerMatchSettings(
  raw: Partial<PlayerMatchSettings> | null | undefined
): PlayerMatchSettings {
  const vol = Number(raw?.masterVolume);
  const sfx = Number(raw?.sfxVolume);
  const music = Number(raw?.musicVolume);
  const splatter = Number(raw?.screenSplatter ?? NaN);
  const sens = Number(raw?.mouseSensMult);
  return {
    graphics: GRAPHICS_LEVELS.find((g) => g === raw?.graphics) ?? 'auto',
    bloom: raw?.bloom !== false,
    killEffects: raw?.killEffects !== false,
    screenSplatter: Number.isFinite(splatter) ? Math.max(0, Math.min(1, splatter)) : 0.8,
    masterVolume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 1,
    sfxVolume: Number.isFinite(sfx) ? Math.max(0, Math.min(1, sfx)) : 1,
    musicVolume: Number.isFinite(music) ? Math.max(0, Math.min(1, music)) : 1,
    mouseSensMult: Number.isFinite(sens) ? Math.max(0.25, Math.min(2.5, sens)) : 1,
  };
}
