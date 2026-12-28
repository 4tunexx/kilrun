import { describe, expect, it } from 'vitest';
import { sanitizePlayerMatchSettings } from '@/components/game/player-match-settings';

describe('sanitizePlayerMatchSettings', () => {
  it('clamps volume and look sensitivity', () => {
    expect(sanitizePlayerMatchSettings({ masterVolume: 4, mouseSensMult: 9, bloom: false })).toEqual({
      graphics: 'auto',
      bloom: false,
      killEffects: true,
      screenSplatter: 0.8,
      masterVolume: 1,
      sfxVolume: 1,
      musicVolume: 1,
      mouseSensMult: 2.5,
    });
    expect(sanitizePlayerMatchSettings({ masterVolume: -1, mouseSensMult: 0 }).mouseSensMult).toBe(0.25);
    expect(sanitizePlayerMatchSettings(null).bloom).toBe(true);
    expect(sanitizePlayerMatchSettings({ graphics: 'low' }).graphics).toBe('low');
    expect(sanitizePlayerMatchSettings({ screenSplatter: 0 }).screenSplatter).toBe(0);
    expect(sanitizePlayerMatchSettings({ killEffects: false }).killEffects).toBe(false);
    expect(sanitizePlayerMatchSettings({ sfxVolume: 0, musicVolume: 2 }).sfxVolume).toBe(0);
    expect(sanitizePlayerMatchSettings({ sfxVolume: 0, musicVolume: 2 }).musicVolume).toBe(1);
  });
});
