import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LOTTIE_EMOTES,
  STARTER_ITEMS,
  highlightFor,
  multiplierFor,
  sanitizeBoosterConfig,
  sanitizeEmoteConfig,
  splitChatEmotes,
} from './boosters';

const NOW = 1_000_000;
const later = new Date(NOW + 60_000);
const earlier = new Date(NOW - 1);

describe('booster config', () => {
  it('rejects unknown kinds and clamps values', () => {
    expect(sanitizeBoosterConfig({ kind: 'nope' })).toBeNull();
    const c = sanitizeBoosterConfig({ kind: 'xp', durationMinutes: -5, multiplier: 99 })!;
    expect(c.durationMinutes).toBe(1);
    expect(c.multiplier).toBe(5);
  });

  it('ignores a bad colour', () => {
    const c = sanitizeBoosterConfig({ kind: 'chat_highlight', style: { color: 'red; evil', effect: 'x' } })!;
    expect(c.style.color).toBe('#f59e0b');
    expect(c.style.effect).toBe('glow');
  });

  it('every starter item is valid', () => {
    for (const s of STARTER_ITEMS) {
      if (s.category === 'Boosts') expect(sanitizeBoosterConfig(s.config), s.sku).not.toBeNull();
      else expect(sanitizeEmoteConfig(s.config), s.sku).not.toBeNull();
    }
    expect(new Set(STARTER_ITEMS.map((s) => s.sku)).size).toBe(STARTER_ITEMS.length);
    expect(STARTER_ITEMS.filter((s) => s.category === 'Boosts')).toHaveLength(5);
  });
});

describe('active boosters', () => {
  const xp = (m: number, exp: Date) => ({ kind: 'xp', expiresAt: exp, config: { kind: 'xp', durationMinutes: 60, multiplier: m } });

  it('uses the best live multiplier and ignores expired ones', () => {
    expect(multiplierFor([xp(1.5, later), xp(2, later), xp(5, earlier)], 'xp', NOW)).toBe(2);
    expect(multiplierFor([xp(2, earlier)], 'xp', NOW)).toBe(1);
    expect(multiplierFor([xp(2, later)], 'vp', NOW)).toBe(1);
  });

  it('returns the latest live highlight style', () => {
    const hl = { kind: 'chat_highlight', expiresAt: later, config: { kind: 'chat_highlight', style: { color: '#112233' } } };
    expect(highlightFor([hl], 'chat_highlight', NOW)?.color).toBe('#112233');
    expect(highlightFor([{ ...hl, expiresAt: earlier }], 'chat_highlight', NOW)).toBeNull();
  });
});

describe('animated (Lottie) emotes', () => {
  it('ships 20 valid animated emotes whose files exist', () => {
    expect(LOTTIE_EMOTES).toHaveLength(20);
    for (const s of LOTTIE_EMOTES) {
      const cfg = sanitizeEmoteConfig(s.config)!;
      expect(cfg.lottieUrl, s.sku).toMatch(/^\/emoji\/[a-z_]+\.json$/);
      const json = JSON.parse(readFileSync(`public${cfg.lottieUrl}`, 'utf8')) as { layers?: unknown[]; op?: number };
      expect(json.layers?.length, s.sku).toBeGreaterThan(0);
      expect(s.available).toBe(true);
      expect(s.cosmeticSlot).toBe('emote');
      expect(s.sku.startsWith('emote_lottie_')).toBe(true);
    }
  });
  it('accepts our files and https .json links only', () => {
    const ok = (u: string) => sanitizeEmoteConfig({ glyph: 'x', lottieUrl: u })!.lottieUrl;
    expect(ok('/emoji/joy.json')).toBe('/emoji/joy.json');
    expect(ok('https://cdn.example.com/a/b.json')).toBe('https://cdn.example.com/a/b.json');
    for (const bad of ['javascript:alert(1)', 'http://x.com/a.json', '/emoji/../etc/a.json', '/other/a.json', '/emoji/a.js', '//evil.com/a.json']) {
      expect(ok(bad), bad).toBe('');
    }
  });
  it('can be nothing but a Lottie file', () => {
    expect(sanitizeEmoteConfig({ glyph: '', lottieUrl: '/emoji/joy.json' })).not.toBeNull();
  });
});

describe('emotes', () => {
  it('needs a glyph or image and drops unsafe image links', () => {
    expect(sanitizeEmoteConfig({ glyph: '' })).toBeNull();
    expect(sanitizeEmoteConfig({ glyph: '😀', imageUrl: 'javascript:alert(1)' })!.imageUrl).toBe('');
    expect(sanitizeEmoteConfig({ imageUrl: '/uploads/a.png' })!.imageUrl).toBe('/uploads/a.png');
  });

  it('splits chat text on known shortcodes only', () => {
    const parts = splitChatEmotes('gg :emote_gg: wp :nope: x', new Set(['emote_gg']));
    expect(parts).toEqual([
      { type: 'text', text: 'gg ' },
      { type: 'emote', sku: 'emote_gg' },
      { type: 'text', text: ' wp :nope: x' },
    ]);
  });
});
