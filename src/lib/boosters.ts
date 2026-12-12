/**
 * Website boosters and emotes. Both are shop items (StoreItem rows in the
 * "Boosts" and "Emotes" categories) whose behaviour lives in `cosmeticConfig`,
 * so the admin edits them like any other item and nothing here needs a code
 * change to add a new one.
 *
 * Boosters are used from the inventory: using one starts a timer that runs on
 * the wall clock (it keeps counting while the player is away). Emotes are
 * equipped into the inventory's Emote slot and show on the profile and hover
 * card, and owned emotes can be sent in chat as :sku:.
 */

export type BoosterKind = 'xp' | 'vp' | 'mission_xp' | 'chat_highlight' | 'spotlight';

export const BOOSTER_KINDS: readonly BoosterKind[] = ['xp', 'vp', 'mission_xp', 'chat_highlight', 'spotlight'];

export type HighlightEffect = 'solid' | 'gradient' | 'glow' | 'pulse' | 'shimmer' | 'neon';

export const HIGHLIGHT_EFFECTS: { value: HighlightEffect; label: string }[] = [
  { value: 'solid', label: 'Solid tint' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'glow', label: 'Soft glow' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'shimmer', label: 'Shimmer' },
  { value: 'neon', label: 'Neon edge' },
];

/** How a highlighted chat message, or a spotlighted profile, looks. */
export interface HighlightStyle {
  color: string;
  secondary: string;
  effect: HighlightEffect;
  /** Emoji or short text shown in front of the message / on the card. */
  badge: string;
  /** Message text colour; empty keeps the normal colour. */
  textColor: string;
}

export interface BoosterConfig {
  kind: BoosterKind;
  /** How long it runs once used. */
  durationMinutes: number;
  /** For xp / vp / mission_xp: 1.5 = +50%. */
  multiplier: number;
  /** For chat_highlight / spotlight. */
  style: HighlightStyle;
}

export interface BoosterKindMeta {
  kind: BoosterKind;
  label: string;
  description: string;
  hasMultiplier: boolean;
  hasStyle: boolean;
  minMultiplier: number;
  maxMultiplier: number;
}

export const BOOSTER_KIND_META: Record<BoosterKind, BoosterKindMeta> = {
  xp: {
    kind: 'xp',
    label: 'XP Boost',
    description: 'Every XP reward (matches, missions, crates) is multiplied while it runs.',
    hasMultiplier: true,
    hasStyle: false,
    minMultiplier: 1.1,
    maxMultiplier: 5,
  },
  vp: {
    kind: 'vp',
    label: 'VP Boost',
    description: 'VP earned from matches is multiplied while it runs.',
    hasMultiplier: true,
    hasStyle: false,
    minMultiplier: 1.1,
    maxMultiplier: 3,
  },
  mission_xp: {
    kind: 'mission_xp',
    label: 'Mission Rush',
    description: 'Mission rewards pay extra XP while it runs (on top of any XP Boost).',
    hasMultiplier: true,
    hasStyle: false,
    minMultiplier: 1.1,
    maxMultiplier: 5,
  },
  chat_highlight: {
    kind: 'chat_highlight',
    label: 'Chat Highlight',
    description: 'Your chat messages stand out with a coloured, animated bubble.',
    hasMultiplier: false,
    hasStyle: true,
    minMultiplier: 1,
    maxMultiplier: 1,
  },
  spotlight: {
    kind: 'spotlight',
    label: 'Profile Spotlight',
    description: 'Your profile and hover card glow with a badge while it runs.',
    hasMultiplier: false,
    hasStyle: true,
    minMultiplier: 1,
    maxMultiplier: 1,
  },
};

export const DEFAULT_HIGHLIGHT_STYLE: HighlightStyle = {
  color: '#f59e0b',
  secondary: '#ef4444',
  effect: 'glow',
  badge: '⭐',
  textColor: '',
};

export const MAX_BOOSTER_MINUTES = 60 * 24 * 30;

const HEX = /^#[0-9a-fA-F]{6}$/;

function color(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX.test(raw.trim()) ? raw.trim() : fallback;
}

function clamp(n: unknown, lo: number, hi: number, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.min(hi, Math.max(lo, v));
}

function text(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

export function sanitizeHighlightStyle(raw: unknown): HighlightStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const effect = HIGHLIGHT_EFFECTS.some((e) => e.value === r.effect)
    ? (r.effect as HighlightEffect)
    : DEFAULT_HIGHLIGHT_STYLE.effect;
  const textColor = typeof r.textColor === 'string' && HEX.test(r.textColor.trim()) ? r.textColor.trim() : '';
  return {
    color: color(r.color, DEFAULT_HIGHLIGHT_STYLE.color),
    secondary: color(r.secondary, DEFAULT_HIGHLIGHT_STYLE.secondary),
    effect,
    badge: text(r.badge, 4),
    textColor,
  };
}

/** Anything not a valid booster becomes null (the item is then just a plain item). */
export function sanitizeBoosterConfig(raw: unknown): BoosterConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = BOOSTER_KINDS.find((k) => k === r.kind);
  if (!kind) return null;
  const meta = BOOSTER_KIND_META[kind];
  return {
    kind,
    durationMinutes: Math.round(clamp(r.durationMinutes, 1, MAX_BOOSTER_MINUTES, 60)),
    multiplier: meta.hasMultiplier
      ? Math.round(clamp(r.multiplier, meta.minMultiplier, meta.maxMultiplier, 1.5) * 100) / 100
      : 1,
    style: sanitizeHighlightStyle(r.style),
  };
}

export interface ActiveBoosterLike {
  kind: string;
  expiresAt: Date | string | number;
  config?: unknown;
}

export function isBoosterActive(b: ActiveBoosterLike, now: number): boolean {
  return new Date(b.expiresAt).getTime() > now;
}

/** Combined multiplier for a kind: the best active one counts (they do not stack). */
export function multiplierFor(active: readonly ActiveBoosterLike[], kind: BoosterKind, now: number): number {
  let best = 1;
  for (const b of active) {
    if (b.kind !== kind || !isBoosterActive(b, now)) continue;
    const cfg = sanitizeBoosterConfig(b.config);
    if (cfg && cfg.multiplier > best) best = cfg.multiplier;
  }
  return best;
}

/** The highlight style of an active chat_highlight / spotlight booster, if any. */
export function highlightFor(
  active: readonly ActiveBoosterLike[],
  kind: 'chat_highlight' | 'spotlight',
  now: number
): HighlightStyle | null {
  let bestExpiry = 0;
  let style: HighlightStyle | null = null;
  for (const b of active) {
    if (b.kind !== kind || !isBoosterActive(b, now)) continue;
    const expiry = new Date(b.expiresAt).getTime();
    const cfg = sanitizeBoosterConfig(b.config);
    if (cfg && expiry >= bestExpiry) {
      bestExpiry = expiry;
      style = cfg.style;
    }
  }
  return style;
}

export function formatBoosterTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function describeBooster(cfg: BoosterConfig): string {
  const meta = BOOSTER_KIND_META[cfg.kind];
  const time = formatBoosterTime(cfg.durationMinutes * 60000);
  if (meta.hasMultiplier) return `${meta.label} ×${cfg.multiplier} for ${time}`;
  return `${meta.label} for ${time}`;
}

// ── Emotes ──

export type EmoteAnimation = 'none' | 'bounce' | 'wiggle' | 'pulse' | 'spin' | 'float' | 'pop';

export const EMOTE_ANIMATIONS: { value: EmoteAnimation; label: string }[] = [
  { value: 'none', label: 'Still' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'wiggle', label: 'Wiggle' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'spin', label: 'Spin' },
  { value: 'float', label: 'Float' },
  { value: 'pop', label: 'Pop' },
];

export interface EmoteConfig {
  /** An emoji or short text; used when there is no image. */
  glyph: string;
  /** Uploaded or linked artwork; wins over the glyph. */
  imageUrl: string;
  /** A Lottie animation (.json); wins over the artwork and plays on its own. */
  lottieUrl: string;
  animation: EmoteAnimation;
  bg: string;
  bg2: string;
  /** Draw a ring round the sticker. */
  ring: boolean;
  /** Short line shown under the emote on the profile card. */
  caption: string;
}

export const DEFAULT_EMOTE_CONFIG: EmoteConfig = {
  glyph: '😀',
  imageUrl: '',
  lottieUrl: '',
  animation: 'bounce',
  bg: '#1e293b',
  bg2: '#334155',
  ring: true,
  caption: '',
};

function safeImage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v) return '';
  if (v.startsWith('/') && !v.startsWith('//')) return v.slice(0, 500);
  if (/^https:\/\//i.test(v)) return v.slice(0, 500);
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(v) && v.length < 120_000) return v;
  return '';
}

/** Animation files: ours under /emoji or /uploads, or an https .json link. */
function safeLottie(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (/^\/(emoji|uploads)\/[A-Za-z0-9._/-]{1,200}\.json$/.test(v) && !v.includes('..')) return v;
  if (/^https:\/\/[^\s"'<>]{3,400}\.json(\?[^\s"'<>]{0,100})?$/i.test(v)) return v;
  return '';
}

export function sanitizeEmoteConfig(raw: unknown): EmoteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const glyph = text(r.glyph, 8);
  const imageUrl = safeImage(r.imageUrl);
  const lottieUrl = safeLottie(r.lottieUrl);
  if (!glyph && !imageUrl && !lottieUrl) return null;
  const animation = EMOTE_ANIMATIONS.some((a) => a.value === r.animation)
    ? (r.animation as EmoteAnimation)
    : DEFAULT_EMOTE_CONFIG.animation;
  return {
    glyph: glyph || DEFAULT_EMOTE_CONFIG.glyph,
    imageUrl,
    lottieUrl,
    animation,
    bg: color(r.bg, DEFAULT_EMOTE_CONFIG.bg),
    bg2: color(r.bg2, DEFAULT_EMOTE_CONFIG.bg2),
    ring: r.ring !== false,
    caption: text(r.caption, 40),
  };
}

/** `:wave:` style shortcode for a shop SKU. */
export function emoteShortcode(sku: string): string {
  return `:${sku}:`;
}

const TOKEN = /:([a-z0-9_]{2,40}):/g;

export type ChatPart = { type: 'text'; text: string } | { type: 'emote'; sku: string };

/** Split chat text into plain text and :sku: emotes the caller knows about. */
export function splitChatEmotes(body: string, known: ReadonlySet<string>): ChatPart[] {
  const parts: ChatPart[] = [];
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    const sku = m[1]!;
    if (!known.has(sku)) continue;
    const at = m.index ?? 0;
    if (at > last) parts.push({ type: 'text', text: body.slice(last, at) });
    parts.push({ type: 'emote', sku });
    last = at + m[0].length;
  }
  if (last < body.length) parts.push({ type: 'text', text: body.slice(last) });
  return parts;
}

/** Every :sku: written in the text (known or not). */
export function emoteSkusIn(body: string): string[] {
  return [...new Set([...body.matchAll(TOKEN)].map((m) => m[1]!))];
}

// ── Starter catalogue (created in the shop by the admin's "Add starters" button) ──

export interface StarterItem {
  sku: string;
  name: string;
  category: 'Boosts' | 'Emotes';
  vpPrice: number;
  /** BoosterConfig or EmoteConfig. */
  config: BoosterConfig | EmoteConfig;
  /** Set for emotes: the inventory slot they equip into. */
  cosmeticSlot?: 'emote';
  /** Put it on sale straight away (default: hidden until the admin lists it). */
  available?: boolean;
}

function booster(
  sku: string,
  name: string,
  vpPrice: number,
  kind: BoosterKind,
  durationMinutes: number,
  multiplier: number,
  style: Partial<HighlightStyle> = {}
): StarterItem {
  return {
    sku,
    name,
    category: 'Boosts',
    vpPrice,
    config: {
      kind,
      durationMinutes,
      multiplier,
      style: { ...DEFAULT_HIGHLIGHT_STYLE, ...style },
    },
  };
}

function emote(sku: string, name: string, vpPrice: number, cfg: Partial<EmoteConfig>): StarterItem {
  return {
    sku,
    name,
    category: 'Emotes',
    vpPrice,
    cosmeticSlot: 'emote',
    config: { ...DEFAULT_EMOTE_CONFIG, ...cfg },
  };
}

/**
 * Animated emoji (Lottie). Artwork: Google Noto Emoji animations, CC BY 4.0
 * (see public/emoji/CREDITS.md). They animate themselves, so no CSS animation;
 * the glyph is the fallback while one loads. On sale from the start.
 */
function lottieEmote(slug: string, name: string, vpPrice: number, glyph: string, bg: string, bg2: string, caption: string): StarterItem {
  return {
    ...emote(`emote_lottie_${slug}`, name, vpPrice, {
      glyph,
      lottieUrl: `/emoji/${slug}.json`,
      animation: 'none',
      bg,
      bg2,
      caption,
    }),
    available: true,
  };
}

/** The 20 animated smileys, in shop order. */
export const LOTTIE_EMOTES: readonly StarterItem[] = [
  lottieEmote('grinning', 'Grinning', 40, '😀', '#a16207', '#facc15', 'Grinning'),
  lottieEmote('joy', 'Tears of Joy', 50, '😂', '#0369a1', '#38bdf8', 'Crying laughing'),
  lottieEmote('heart_eyes', 'Heart Eyes', 60, '😍', '#be185d', '#f472b6', 'In love'),
  lottieEmote('sunglasses', 'Too Cool', 60, '😎', '#1d4ed8', '#60a5fa', 'Too cool'),
  lottieEmote('wink', 'Wink', 40, '😉', '#7c3aed', '#c084fc', 'Wink wink'),
  lottieEmote('blush', 'Blush', 40, '😊', '#be123c', '#fda4af', 'Aww'),
  lottieEmote('star_struck', 'Star Struck', 70, '🤩', '#a16207', '#fde047', 'Wow!'),
  lottieEmote('partying', 'Party Time', 80, '🥳', '#7c3aed', '#f472b6', 'Party time'),
  lottieEmote('sob', 'Sobbing', 50, '😭', '#075985', '#7dd3fc', 'So sad'),
  lottieEmote('angry', 'Angry', 50, '😠', '#991b1b', '#f87171', 'Angry'),
  lottieEmote('rage', 'Furious', 60, '😡', '#7f1d1d', '#ef4444', 'Furious'),
  lottieEmote('scream', 'Scream', 60, '😱', '#4c1d95', '#a78bfa', 'Aaaah!'),
  lottieEmote('thinking', 'Thinking', 40, '🤔', '#334155', '#94a3b8', 'Hmm...'),
  lottieEmote('nerd', 'Nerd', 50, '🤓', '#0f766e', '#2dd4bf', 'Actually...'),
  lottieEmote('sleeping', 'Sleepy', 40, '😴', '#1e3a8a', '#818cf8', 'Zzz'),
  lottieEmote('hug', 'Hug', 60, '🤗', '#b45309', '#fbbf24', 'Hugs!'),
  lottieEmote('zany', 'Zany', 70, '🤪', '#be185d', '#fb923c', 'Crazy'),
  lottieEmote('melting', 'Melting', 70, '🫠', '#c2410c', '#fdba74', 'Melting'),
  lottieEmote('cold', 'Freezing', 60, '🥶', '#0e7490', '#67e8f9', 'Brrr'),
  lottieEmote('exploding', 'Mind Blown', 90, '🤯', '#b91c1c', '#fb923c', 'Mind blown'),
];

export const STARTER_ITEMS: readonly StarterItem[] = [
  booster('booster_xp_1h', 'XP Boost · 1 hour', 150, 'xp', 60, 1.5),
  booster('booster_vp_1h', 'VP Boost · 1 hour', 200, 'vp', 60, 1.5),
  booster('booster_mission_rush', 'Mission Rush · 24 hours', 250, 'mission_xp', 60 * 24, 2),
  booster('booster_chat_gold', 'Chat Highlight · Gold', 120, 'chat_highlight', 60 * 6, 1, {
    color: '#f59e0b',
    secondary: '#fde68a',
    effect: 'shimmer',
    badge: '👑',
  }),
  booster('booster_spotlight', 'Profile Spotlight · 24 hours', 180, 'spotlight', 60 * 24, 1, {
    color: '#8b5cf6',
    secondary: '#22d3ee',
    effect: 'neon',
    badge: '✨',
  }),
  emote('emote_wave', 'Wave', 40, { glyph: '👋', animation: 'wiggle', bg: '#0f766e', bg2: '#14b8a6', caption: 'Hey there!' }),
  emote('emote_gg', 'GG', 60, { glyph: 'GG', animation: 'pulse', bg: '#1d4ed8', bg2: '#38bdf8', caption: 'Good game' }),
  emote('emote_fire', 'On Fire', 80, { glyph: '🔥', animation: 'float', bg: '#b91c1c', bg2: '#f97316', caption: 'On fire' }),
  emote('emote_gg_ez', 'Too Easy', 80, { glyph: '😎', animation: 'bounce', bg: '#7c3aed', bg2: '#ec4899', caption: 'Too easy' }),
  emote('emote_rage', 'Rage', 60, { glyph: '😡', animation: 'wiggle', bg: '#7f1d1d', bg2: '#ef4444', caption: 'Rage' }),
  emote('emote_love', 'Love', 60, { glyph: '💖', animation: 'pop', bg: '#be185d', bg2: '#f472b6', caption: 'Love it' }),
  emote('emote_gold', 'Champion', 150, { glyph: '🏆', animation: 'spin', bg: '#a16207', bg2: '#facc15', caption: 'Champion' }),
  emote('emote_ghost', 'Ghost', 100, { glyph: '👻', animation: 'float', bg: '#334155', bg2: '#94a3b8', caption: 'Boo!' }),
  ...LOTTIE_EMOTES,
];
