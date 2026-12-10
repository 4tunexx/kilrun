import { describe, expect, it } from 'vitest';
import { HUD_PRESETS, safeHudImage, sanitizeHudSettings } from './hud-settings';

describe('hud settings', () => {
  it('keeps every design intact through a save and load', () => {
    for (const preset of HUD_PRESETS) {
      const saved = { enabled: true, elements: preset.build() };
      expect(sanitizeHudSettings(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    }
  });

  it('drops junk and unsafe picture links from a shared map', () => {
    const read = sanitizeHudSettings({
      enabled: 'yes',
      elements: [{ kind: 'nope' }, { kind: 'image', x: 900, image: 'javascript:alert(1)' }],
    });
    expect(read.enabled).toBe(false);
    expect(read.elements).toHaveLength(1);
    expect(read.elements[0]).toMatchObject({ x: 100, image: '' });
    expect(safeHudImage('//evil.test/a.png')).toBe('');
    expect(safeHudImage('https://x.test/a.png')).toBe('https://x.test/a.png');
  });
});
