/**
 * Shop power-ups ("Powers" tab): consumable instants, timed buffs and cosmetic
 * trails that players buy, stack (x5) and equip into 5 slots.
 *
 * Not to be confused with the skill-tree "powers" in power-definitions.ts.
 *
 * Pure data + pure functions (no Prisma / Next / Colyseus), shared by the web
 * app, the game server, client prediction and Play Test, so every runtime
 * computes the same movement from the same active timers. Relative imports in
 * this file must end in .js (the game server runs native ESM).
 */
import type { CorePhysOpts } from './sim-core.js';
import { GRAVITY, JUMP_VELOCITY, DOUBLE_JUMP_VELOCITY, MAX_GROUND_SPEED } from './sim-constants.js';

export const POWERUP_MAX_SLOTS = 5;
export const POWERUP_MAX_STACK = 5;
/** Cosmetic trails sit in their own slot so they never cost a gameplay slot. */
export const POWERUP_TRAIL_SLOT = 5;

export type PowerupEffect =
  | 'buff'
  | 'teleport'
  | 'heal'
  | 'shield'
  | 'energy'
  | 'launch'
  | 'nova'
  | 'trail';

export const POWERUP_EFFECTS: readonly PowerupEffect[] = [
  'buff',
  'teleport',
  'heal',
  'shield',
  'energy',
  'launch',
  'nova',
  'trail',
];

export type PowerupRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const POWERUP_RARITIES: readonly PowerupRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

export type PowerupActivation = 'manual' | 'round_start';

/** Who can get it: buy in the shop, buy only as VIP, or be awarded by staff. */
/** `vip_perk` = every active VIP receives it automatically (no purchase). */
export type PowerupAvailability = 'shop' | 'vip' | 'vip_perk' | 'award';
export const POWERUP_AVAILABILITIES: readonly PowerupAvailability[] = ['shop', 'vip', 'vip_perk', 'award'];

const DAY_MS = 86_400_000;
export const POWERUP_MAX_GRANT_DAYS = 3650;

export type PowerupParams = Record<string, number | string>;

export interface PowerupDef {
  slug: string;
  name: string;
  /** "lucide:Name" (this site renders lucide icons) or an image URL. */
  icon: string;
  description: string;
  effect: PowerupEffect;
  params: PowerupParams;
  /** Timed buffs: how long the effect lasts once started (wall clock). 0 for instants / trails. */
  durationMs: number;
  /** Time before the same power can be used again in a match. */
  cooldownMs: number;
  vpPrice: number;
  /** Max copies one player can own (hard-capped at POWERUP_MAX_STACK). */
  stackLimit: number;
  rarity: PowerupRarity;
  activation: PowerupActivation;
  /** Shop listing. The admin works on a power first and lists it when ready. */
  listedInShop: boolean;
  listFrom?: string | null;
  listUntil?: string | null;
  sortOrder: number;
  /** Shop (anyone), VIP-only purchase, or awarded by staff only. */
  availability: PowerupAvailability;
  /** Days an owned copy lasts after it is bought or awarded (0 = permanent). */
  grantDays: number;
  /** ISO date after which every copy is gone, whatever the days say (null = none). */
  fixedExpiry?: string | null;
}

export type PowerupKind = 'instant' | 'timed' | 'cosmetic';

export function powerupKind(def: Pick<PowerupDef, 'effect' | 'durationMs'>): PowerupKind {
  if (def.effect === 'trail') return 'cosmetic';
  if (def.effect === 'buff' && def.durationMs > 0) return 'timed';
  return 'instant';
}

// ---------------------------------------------------------------------------
// Parameter specs — drive the admin editor and the clamps below
// ---------------------------------------------------------------------------

export interface PowerupParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  kind?: 'number' | 'color' | 'select';
  options?: string[];
  /** Shown after the value on the editor's slider ("×", "m", "%"). */
  unit?: string;
  /** Editor section the slider sits in. */
  group?: string;
}

export const BUFF_PARAM_SPECS: PowerupParamSpec[] = [
  { key: 'speedMult', label: 'Speed multiplier', min: 0.5, max: 2, step: 0.05, default: 1 },
  { key: 'jumpMult', label: 'Jump multiplier', min: 0.5, max: 1.8, step: 0.05, default: 1 },
  { key: 'gravityMult', label: 'Gravity multiplier', min: 0.25, max: 2.5, step: 0.05, default: 1 },
  { key: 'airJumps', label: 'Extra air jumps', min: 0, max: 3, step: 1, default: 0 },
  { key: 'freeEnergy', label: 'Infinite energy (1 = yes)', min: 0, max: 1, step: 1, default: 0 },
  { key: 'fallImmune', label: 'No fall damage (1 = yes)', min: 0, max: 1, step: 1, default: 0 },
  { key: 'damageMult', label: 'Damage dealt multiplier', min: 1, max: 2, step: 0.05, default: 1 },
  { key: 'damageTakenMult', label: 'Damage taken multiplier', min: 0.3, max: 1.5, step: 0.05, default: 1 },
  { key: 'regenPerSec', label: 'Health per second', min: 0, max: 10, step: 0.5, default: 0 },
  { key: 'invisible', label: 'Invisible (1 = yes)', min: 0, max: 1, step: 1, default: 0 },
  { key: 'reflect', label: 'Damage reflected to attacker', min: 0, max: 0.6, step: 0.05, default: 0 },
  { key: 'slowRadius', label: 'Slow aura radius (m)', min: 0, max: 12, step: 0.5, default: 0 },
  { key: 'lifesteal', label: 'Lifesteal (share of damage)', min: 0, max: 0.5, step: 0.05, default: 0 },
];

export const TRAIL_SHAPES = ['ribbon', 'sparks', 'stars', 'rings', 'bubbles', 'hearts', 'flames'] as const;
export type TrailShape = (typeof TRAIL_SHAPES)[number];

export const EFFECT_PARAM_SPECS: Record<PowerupEffect, PowerupParamSpec[]> = {
  buff: BUFF_PARAM_SPECS,
  teleport: [{ key: 'distance', label: 'Blink distance (m)', min: 2, max: 20, step: 0.5, default: 9 }],
  heal: [{ key: 'amount', label: 'Health restored', min: 5, max: 200, step: 5, default: 50 }],
  shield: [{ key: 'amount', label: 'Shield added', min: 5, max: 100, step: 5, default: 50 }],
  energy: [{ key: 'amount', label: 'Energy restored', min: 10, max: 200, step: 5, default: 100 }],
  launch: [{ key: 'vz', label: 'Upward speed', min: 4, max: 30, step: 1, default: 17 }],
  nova: [
    { key: 'radius', label: 'Radius (m)', min: 2, max: 20, step: 0.5, default: 8 },
    { key: 'slowMs', label: 'Slow duration (ms)', min: 500, max: 10000, step: 250, default: 4000 },
  ],
  trail: [
    { key: 'color', label: 'Colour', min: 0, max: 0, step: 0, default: 0, kind: 'color' },
    { key: 'color2', label: 'Second colour', min: 0, max: 0, step: 0, default: 0, kind: 'color' },
    { key: 'shape', label: 'Shape', min: 0, max: 0, step: 0, default: 0, kind: 'select', options: [...TRAIL_SHAPES] },
    { key: 'glow', label: 'Glow', min: 0, max: 1, step: 0.05, default: 0.6 },
    { key: 'length', label: 'Length', min: 0.3, max: 3, step: 0.1, default: 1 },
    { key: 'size', label: 'Size', min: 0.3, max: 3, step: 0.1, default: 1 },
    { key: 'speed', label: 'Drift speed', min: 0.2, max: 3, step: 0.1, default: 1 },
    { key: 'rainbow', label: 'Rainbow (1 = yes)', min: 0, max: 1, step: 1, default: 0 },
  ],
};

/**
 * Look of every non-cosmetic power: the admin tunes these and the preview and
 * the match both read them (see PowerupFx). Missing / empty = stock look.
 */
export const FX_PARAM_SPECS: PowerupParamSpec[] = [
  { key: 'fxColor', label: 'Effect colour (empty = stock)', min: 0, max: 0, step: 0, default: 0, kind: 'color' },
  { key: 'fxIntensity', label: 'Effect intensity (0 = off)', min: 0, max: 2.5, step: 0.1, default: 1 },
  { key: 'fxSize', label: 'Effect size', min: 0.4, max: 2.5, step: 0.1, default: 1 },
];
for (const [effect, specs] of Object.entries(EFFECT_PARAM_SPECS)) {
  if (effect !== 'trail') specs.push(...FX_PARAM_SPECS.map((x) => ({ ...x })));
}

// Editor metadata for the specs above: unit shown on the slider + section.
const SPEC_META: Record<string, { unit?: string; group: string }> = {
  speedMult: { unit: '×', group: 'Movement' },
  jumpMult: { unit: '×', group: 'Movement' },
  gravityMult: { unit: '×', group: 'Movement' },
  airJumps: { group: 'Movement' },
  freeEnergy: { group: 'Movement' },
  fallImmune: { group: 'Movement' },
  damageMult: { unit: '×', group: 'Combat' },
  damageTakenMult: { unit: '×', group: 'Combat' },
  reflect: { unit: '×', group: 'Combat' },
  lifesteal: { unit: '×', group: 'Combat' },
  regenPerSec: { unit: 'hp/s', group: 'Support' },
  invisible: { group: 'Support' },
  slowRadius: { unit: 'm', group: 'Support' },
  distance: { unit: 'm', group: 'Effect' },
  amount: { group: 'Effect' },
  vz: { unit: 'm/s', group: 'Effect' },
  radius: { unit: 'm', group: 'Effect' },
  slowMs: { unit: 'ms', group: 'Effect' },
  color: { group: 'Look' },
  color2: { group: 'Look' },
  shape: { group: 'Look' },
  glow: { group: 'Look' },
  rainbow: { group: 'Look' },
  length: { unit: '×', group: 'Motion' },
  size: { unit: '×', group: 'Look' },
  speed: { unit: '×', group: 'Motion' },
  fxColor: { group: 'Effects (FX)' },
  fxIntensity: { unit: '×', group: 'Effects (FX)' },
  fxSize: { unit: '×', group: 'Effects (FX)' },
};
for (const specs of Object.values(EFFECT_PARAM_SPECS)) {
  for (const spec of specs) Object.assign(spec, SPEC_META[spec.key] ?? { group: 'Effect' });
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Clamp params to the spec so a corrupt row can never produce a runaway player. */
export function sanitizePowerupParams(effect: PowerupEffect, raw: unknown): PowerupParams {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: PowerupParams = {};
  for (const spec of EFFECT_PARAM_SPECS[effect] ?? []) {
    const v = src[spec.key];
    if (spec.kind === 'color') {
      out[spec.key] = typeof v === 'string' && HEX.test(v) ? v : spec.key === 'color' ? '#ffffff' : '';
    } else if (spec.kind === 'select') {
      out[spec.key] = typeof v === 'string' && spec.options?.includes(v) ? v : spec.options![0]!;
    } else {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : spec.default;
      out[spec.key] = Math.min(spec.max, Math.max(spec.min, n));
    }
  }
  return out;
}

/** Uploaded-icon data URLs stay small (they are resized to 128 px on upload). */
const MAX_ICON_DATA_CHARS = 120_000;

/**
 * An icon is a lucide name, a hosted image URL, a site upload path or a small
 * PNG/JPEG data URL. Anything else (javascript:, svg data, ...) falls back.
 */
export function sanitizeIcon(raw: unknown): string {
  const icon = String(raw ?? '').trim();
  if (!icon) return 'lucide:Zap';
  if (/^lucide:[A-Za-z0-9]{1,40}$/.test(icon)) return icon;
  if (/^https:\/\/[^\s"'<>]{3,400}$/i.test(icon)) return icon;
  if (/^\/uploads\/[A-Za-z0-9._\-/]{1,200}$/.test(icon) && !icon.includes('..')) return icon;
  if (/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(icon) && icon.length <= MAX_ICON_DATA_CHARS) return icon;
  return 'lucide:Zap';
}

function isoOrNull(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function clampPowerupDef(raw: PowerupDef): PowerupDef {
  const effect = POWERUP_EFFECTS.includes(raw.effect) ? raw.effect : 'buff';
  const isTrail = effect === 'trail';
  const instant = effect !== 'buff' && !isTrail;
  return {
    ...raw,
    slug: String(raw.slug).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40),
    name: String(raw.name || raw.slug).trim().slice(0, 60),
    icon: sanitizeIcon(raw.icon),
    description: String(raw.description || '').slice(0, 300),
    effect,
    params: sanitizePowerupParams(effect, raw.params),
    durationMs: isTrail || instant ? 0 : Math.min(30 * 60_000, Math.max(0, Math.round(raw.durationMs || 0))),
    cooldownMs: Math.min(10 * 60_000, Math.max(0, Math.round(raw.cooldownMs || 0))),
    vpPrice: Math.min(1_000_000, Math.max(0, Math.round(raw.vpPrice || 0))),
    stackLimit: isTrail
      ? 1
      : Math.min(POWERUP_MAX_STACK, Math.max(1, Math.round(raw.stackLimit || POWERUP_MAX_STACK))),
    rarity: POWERUP_RARITIES.includes(raw.rarity) ? raw.rarity : 'common',
    activation: raw.activation === 'round_start' ? 'round_start' : 'manual',
    sortOrder: Math.round(raw.sortOrder || 0),
    availability: POWERUP_AVAILABILITIES.includes(raw.availability) ? raw.availability : 'shop',
    grantDays: Math.min(POWERUP_MAX_GRANT_DAYS, Math.max(0, Math.round(raw.grantDays || 0))),
    fixedExpiry: isoOrNull(raw.fixedExpiry),
  };
}

/**
 * Epoch ms an owned copy granted at `now` stops existing, or null for never.
 * `days` overrides the definition's own duration (an admin award with its own
 * expiry); the fixed date always caps it.
 */
export function computeGrantExpiry(
  def: Pick<PowerupDef, 'grantDays' | 'fixedExpiry'>,
  now: number,
  days?: number | null
): number | null {
  const d = days != null && days > 0 ? days : def.grantDays;
  const byDays = d > 0 ? now + d * DAY_MS : null;
  const fixed = def.fixedExpiry ? Date.parse(def.fixedExpiry) : NaN;
  const byDate = Number.isFinite(fixed) ? fixed : null;
  if (byDays == null) return byDate;
  if (byDate == null) return byDays;
  return Math.min(byDays, byDate);
}

/** True once a stored expiry has passed (null = never expires). */
export function isExpired(expiresAt: number | string | Date | null | undefined, now: number = Date.now()): boolean {
  if (expiresAt == null) return false;
  const t = expiresAt instanceof Date ? expiresAt.getTime() : typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt);
  return Number.isFinite(t) && t <= now;
}

/** "Expires in 12d" / "5h" / "20m"; empty for permanent. */
export function describeExpiry(expiresAt: number | string | Date | null | undefined, now: number = Date.now()): string {
  if (expiresAt == null) return '';
  const t = expiresAt instanceof Date ? expiresAt.getTime() : typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt);
  if (!Number.isFinite(t)) return '';
  const left = t - now;
  if (left <= 0) return 'Expired';
  const days = Math.floor(left / DAY_MS);
  if (days >= 1) return `Expires in ${days}d`;
  const hours = Math.floor(left / 3_600_000);
  if (hours >= 1) return `Expires in ${hours}h`;
  return `Expires in ${Math.max(1, Math.ceil(left / 60_000))}m`;
}

/** The grant can't be made at all: the fixed date has already gone by. */
export function grantAlreadyExpired(def: Pick<PowerupDef, 'grantDays' | 'fixedExpiry'>, now: number, days?: number | null): boolean {
  const e = computeGrantExpiry(def, now, days);
  return e != null && e <= now;
}

export type BuyGate = { ok: true } | { ok: false; error: string };

/** May this player buy it? Award items never; VIP items only for active VIPs. */
export function purchaseGate(def: Pick<PowerupDef, 'availability' | 'grantDays' | 'fixedExpiry'>, isVip: boolean, now: number): BuyGate {
  if (def.availability === 'award') return { ok: false, error: 'This power is only given as an award' };
  if (def.availability === 'vip_perk') return { ok: false, error: 'Included automatically with VIP' };
  if (def.availability === 'vip' && !isVip) return { ok: false, error: 'VIP members only' };
  if (grantAlreadyExpired(def, now)) return { ok: false, error: 'This power has expired' };
  return { ok: true };
}

export function isListedInShop(def: PowerupDef, now: number = Date.now()): boolean {
  if (!def.listedInShop) return false;
  if (def.listFrom) {
    const t = Date.parse(def.listFrom);
    if (Number.isFinite(t) && now < t) return false;
  }
  if (def.listUntil) {
    const t = Date.parse(def.listUntil);
    if (Number.isFinite(t) && now >= t) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// The 20 seeded gameplay powers + cosmetic trails
// ---------------------------------------------------------------------------

type Seed = Omit<
  PowerupDef,
  'sortOrder' | 'listedInShop' | 'stackLimit' | 'activation' | 'listFrom' | 'listUntil' | 'availability' | 'grantDays' | 'fixedExpiry'
> &
  Partial<Pick<PowerupDef, 'activation' | 'stackLimit'>>;

const MIN = 60_000;

const GAMEPLAY_SEEDS: Seed[] = [
  // --- Instant, single use ---
  { slug: 'teleport', name: 'Blink', icon: 'lucide:Zap', description: 'Teleport 9 m in the direction you are looking.', effect: 'teleport', params: { distance: 9 }, durationMs: 0, cooldownMs: 20_000, vpPrice: 300, rarity: 'rare' },
  { slug: 'heal_pack', name: 'Medkit', icon: 'lucide:HeartPulse', description: 'Instantly restores 60 health.', effect: 'heal', params: { amount: 60 }, durationMs: 0, cooldownMs: 15_000, vpPrice: 120, rarity: 'common' },
  { slug: 'shield_pack', name: 'Shield Cell', icon: 'lucide:Shield', description: 'Adds a 50 point shield that soaks damage first.', effect: 'shield', params: { amount: 50 }, durationMs: 0, cooldownMs: 20_000, vpPrice: 150, rarity: 'uncommon' },
  { slug: 'second_wind', name: 'Second Wind', icon: 'lucide:Wind', description: 'Refills your energy bar instantly.', effect: 'energy', params: { amount: 100 }, durationMs: 0, cooldownMs: 15_000, vpPrice: 100, rarity: 'common' },
  { slug: 'rocket_jump', name: 'Rocket Boots', icon: 'lucide:Rocket', description: 'Launch straight up, even in mid-air.', effect: 'launch', params: { vz: 17 }, durationMs: 0, cooldownMs: 12_000, vpPrice: 180, rarity: 'uncommon' },
  { slug: 'frost_nova', name: 'Frost Nova', icon: 'lucide:Snowflake', description: 'Slows every enemy within 8 m to half speed for 4 seconds.', effect: 'nova', params: { radius: 8, slowMs: 4000 }, durationMs: 0, cooldownMs: 25_000, vpPrice: 260, rarity: 'rare' },
  // --- Timed buffs (wall clock; keep running if you leave the game) ---
  { slug: 'speed_boost', name: 'Speed Boost', icon: 'lucide:Gauge', description: 'Run 30% faster for 1 minute.', effect: 'buff', params: { speedMult: 1.3 }, durationMs: MIN, cooldownMs: 0, vpPrice: 150, rarity: 'common', activation: 'round_start' },
  { slug: 'jump_boost', name: 'Spring Legs', icon: 'lucide:ChevronsUp', description: 'Jump 25% higher for 1 minute.', effect: 'buff', params: { jumpMult: 1.25 }, durationMs: MIN, cooldownMs: 0, vpPrice: 150, rarity: 'common', activation: 'round_start' },
  { slug: 'low_gravity', name: 'Low Gravity', icon: 'lucide:Orbit', description: 'Half gravity for 45 seconds — float through jumps.', effect: 'buff', params: { gravityMult: 0.5 }, durationMs: 45_000, cooldownMs: 0, vpPrice: 250, rarity: 'rare', activation: 'round_start' },
  { slug: 'feather_fall', name: 'Feather Fall', icon: 'lucide:Feather', description: 'No fall damage for 1 minute.', effect: 'buff', params: { fallImmune: 1, gravityMult: 0.85 }, durationMs: MIN, cooldownMs: 0, vpPrice: 120, rarity: 'common', activation: 'round_start' },
  { slug: 'air_hop', name: 'Air Hop', icon: 'lucide:ArrowUpFromLine', description: 'One extra jump in mid-air for 1 minute.', effect: 'buff', params: { airJumps: 1 }, durationMs: MIN, cooldownMs: 0, vpPrice: 200, rarity: 'uncommon', activation: 'round_start' },
  { slug: 'endurance', name: 'Endurance', icon: 'lucide:BatteryCharging', description: 'Sprint and jump without spending energy for 45 seconds.', effect: 'buff', params: { freeEnergy: 1 }, durationMs: 45_000, cooldownMs: 0, vpPrice: 220, rarity: 'uncommon', activation: 'round_start' },
  { slug: 'damage_boost', name: 'Rage Serum', icon: 'lucide:Flame', description: '+25% damage dealt for 1 minute.', effect: 'buff', params: { damageMult: 1.25 }, durationMs: MIN, cooldownMs: 0, vpPrice: 280, rarity: 'rare', activation: 'round_start' },
  { slug: 'iron_skin', name: 'Iron Skin', icon: 'lucide:ShieldCheck', description: 'Take 25% less damage for 1 minute.', effect: 'buff', params: { damageTakenMult: 0.75 }, durationMs: MIN, cooldownMs: 0, vpPrice: 280, rarity: 'rare', activation: 'round_start' },
  { slug: 'regen', name: 'Regeneration', icon: 'lucide:HeartHandshake', description: 'Recover 2 health every second for 40 seconds.', effect: 'buff', params: { regenPerSec: 2 }, durationMs: 40_000, cooldownMs: 0, vpPrice: 240, rarity: 'rare', activation: 'round_start' },
  { slug: 'invisibility', name: 'Cloak', icon: 'lucide:EyeOff', description: 'Enemies cannot see you for 20 seconds.', effect: 'buff', params: { invisible: 1 }, durationMs: 20_000, cooldownMs: 30_000, vpPrice: 350, rarity: 'epic' },
  { slug: 'thorns', name: 'Thorns', icon: 'lucide:Cog', description: 'Reflect 30% of the damage you take back at the attacker for 45 seconds.', effect: 'buff', params: { reflect: 0.3 }, durationMs: 45_000, cooldownMs: 0, vpPrice: 220, rarity: 'uncommon', activation: 'round_start' },
  { slug: 'slow_field', name: 'Slow Field', icon: 'lucide:Radar', description: 'Enemies within 6 m move at half speed for 30 seconds.', effect: 'buff', params: { slowRadius: 6 }, durationMs: 30_000, cooldownMs: 20_000, vpPrice: 320, rarity: 'epic' },
  { slug: 'vampirism', name: 'Vampirism', icon: 'lucide:Droplets', description: 'Heal for 20% of the damage you deal for 45 seconds.', effect: 'buff', params: { lifesteal: 0.2 }, durationMs: 45_000, cooldownMs: 0, vpPrice: 380, rarity: 'epic', activation: 'round_start' },
  { slug: 'adrenaline', name: 'Adrenaline', icon: 'lucide:Syringe', description: '+45% speed and +15% jump for 20 seconds.', effect: 'buff', params: { speedMult: 1.45, jumpMult: 1.15 }, durationMs: 20_000, cooldownMs: 40_000, vpPrice: 450, rarity: 'legendary' },
];

function trail(
  slug: string,
  name: string,
  desc: string,
  rarity: PowerupRarity,
  vpPrice: number,
  params: Record<string, number | string>
): Seed {
  return {
    slug,
    name,
    icon: 'lucide:Sparkles',
    description: desc,
    effect: 'trail',
    params,
    durationMs: 0,
    cooldownMs: 0,
    vpPrice,
    rarity,
    stackLimit: 1,
  };
}

const TRAIL_SEEDS: Seed[] = [
  trail('trail_ember', 'Ember Trail', 'A glowing orange ribbon of embers.', 'uncommon', 200, { color: '#ff7a1a', color2: '#ffd23f', shape: 'flames', glow: 0.8, length: 1, size: 1, rainbow: 0 }),
  trail('trail_frost', 'Frost Trail', 'Icy blue sparks that drift behind you.', 'uncommon', 200, { color: '#5ee7ff', color2: '#e6fbff', shape: 'sparks', glow: 0.7, length: 1, size: 1, rainbow: 0 }),
  trail('trail_toxic', 'Toxic Trail', 'Bubbling green ooze.', 'uncommon', 200, { color: '#6bff3a', color2: '#1f8f10', shape: 'bubbles', glow: 0.6, length: 1, size: 1.1, rainbow: 0 }),
  trail('trail_void', 'Void Trail', 'A dark purple ribbon with a violet glow.', 'rare', 350, { color: '#9b30ff', color2: '#2a0050', shape: 'ribbon', glow: 1, length: 1.4, size: 1, rainbow: 0 }),
  trail('trail_gold', 'Gilded Trail', 'Golden stars that sparkle as you move.', 'epic', 600, { color: '#ffd54a', color2: '#fff3b0', shape: 'stars', glow: 0.9, length: 1.2, size: 1.1, rainbow: 0 }),
  trail('trail_rainbow', 'Rainbow Trail', 'Cycles through every colour.', 'legendary', 900, { color: '#ff4d4d', color2: '#4d4dff', shape: 'ribbon', glow: 0.8, length: 1.6, size: 1.2, rainbow: 1 }),
  trail('trail_halo', 'Halo Rings', 'Glowing pink rings that expand behind you.', 'rare', 400, { color: '#ff5cc8', color2: '#ffd1f0', shape: 'rings', glow: 0.7, length: 1, size: 1, rainbow: 0 }),
  trail('trail_love', 'Heartbeat Trail', 'A flurry of little hearts.', 'epic', 500, { color: '#ff3b6b', color2: '#ffc2d1', shape: 'hearts', glow: 0.5, length: 1, size: 1.2, rainbow: 0 }),
];

function seedToDef(seed: Seed, index: number): PowerupDef {
  return clampPowerupDef({
    activation: 'manual',
    stackLimit: POWERUP_MAX_STACK,
    ...seed,
    listedInShop: true,
    listFrom: null,
    listUntil: null,
    sortOrder: index,
    availability: 'shop',
    grantDays: 0,
    fixedExpiry: null,
  });
}

export const DEFAULT_POWERUPS: readonly PowerupDef[] = [...GAMEPLAY_SEEDS, ...TRAIL_SEEDS].map(seedToDef);

// ---------------------------------------------------------------------------
// Registry — hot-swapped from the database on the server / web app
// ---------------------------------------------------------------------------

let registry = new Map<string, PowerupDef>(DEFAULT_POWERUPS.map((d) => [d.slug, d]));

export function setPowerupDefs(defs: readonly PowerupDef[]): void {
  if (!defs.length) return;
  registry = new Map(defs.map((d) => [d.slug, clampPowerupDef(d)]));
}

export function getPowerupDef(slug: string): PowerupDef | undefined {
  return registry.get(slug);
}

export function getAllPowerupDefs(): PowerupDef[] {
  return [...registry.values()].sort((a, b) => a.sortOrder - b.sortOrder);
}

// ---------------------------------------------------------------------------
// Active effects → movement / combat modifiers
// ---------------------------------------------------------------------------

export interface ActivePowerup {
  slug: string;
  /** Wall-clock epoch ms when it ends. */
  expiresAt: number;
}

export interface PowerupMods {
  speedMult: number;
  jumpMult: number;
  gravityMult: number;
  airJumps: number;
  freeEnergy: boolean;
  fallImmune: boolean;
  damageMult: number;
  damageTakenMult: number;
  regenPerSec: number;
  invisible: boolean;
  reflect: number;
  slowRadius: number;
  lifesteal: number;
}

export function emptyMods(): PowerupMods {
  return {
    speedMult: 1,
    jumpMult: 1,
    gravityMult: 1,
    airJumps: 0,
    freeEnergy: false,
    fallImmune: false,
    damageMult: 1,
    damageTakenMult: 1,
    regenPerSec: 0,
    invisible: false,
    reflect: 0,
    slowRadius: 0,
    lifesteal: 0,
  };
}

function num(p: PowerupParams, key: string, fallback: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Stacked buffs multiply, but never past these global caps (balance + no-clip safety). */
const CAPS = {
  speedMult: [0.5, 2],
  jumpMult: [0.5, 1.8],
  gravityMult: [0.25, 2.5],
  damageMult: [1, 2.5],
  damageTakenMult: [0.3, 1.5],
} as const;

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** Combine every still-running timed buff. Expired entries are ignored. */
export function computeMods(
  active: Iterable<ActivePowerup>,
  now: number,
  lookup: (slug: string) => PowerupDef | undefined = getPowerupDef
): PowerupMods {
  const m = emptyMods();
  for (const a of active) {
    if (!(a.expiresAt > now)) continue;
    const def = lookup(a.slug);
    if (!def || def.effect !== 'buff') continue;
    const p = def.params;
    m.speedMult *= num(p, 'speedMult', 1);
    m.jumpMult *= num(p, 'jumpMult', 1);
    m.gravityMult *= num(p, 'gravityMult', 1);
    m.damageMult *= num(p, 'damageMult', 1);
    m.damageTakenMult *= num(p, 'damageTakenMult', 1);
    m.airJumps += Math.round(num(p, 'airJumps', 0));
    m.regenPerSec += num(p, 'regenPerSec', 0);
    m.reflect += num(p, 'reflect', 0);
    m.slowRadius = Math.max(m.slowRadius, num(p, 'slowRadius', 0));
    m.lifesteal += num(p, 'lifesteal', 0);
    if (num(p, 'freeEnergy', 0) > 0) m.freeEnergy = true;
    if (num(p, 'fallImmune', 0) > 0) m.fallImmune = true;
    if (num(p, 'invisible', 0) > 0) m.invisible = true;
  }
  m.speedMult = clamp(m.speedMult, CAPS.speedMult);
  m.jumpMult = clamp(m.jumpMult, CAPS.jumpMult);
  m.gravityMult = clamp(m.gravityMult, CAPS.gravityMult);
  m.damageMult = clamp(m.damageMult, CAPS.damageMult);
  m.damageTakenMult = clamp(m.damageTakenMult, CAPS.damageTakenMult);
  m.airJumps = Math.min(3, m.airJumps);
  m.regenPerSec = Math.min(10, m.regenPerSec);
  m.lifesteal = Math.min(0.5, m.lifesteal);
  m.reflect = Math.min(0.6, m.reflect);
  return m;
}

export function hasMovementMods(m: PowerupMods): boolean {
  return (
    m.speedMult !== 1 ||
    m.jumpMult !== 1 ||
    m.gravityMult !== 1 ||
    m.airJumps > 0 ||
    m.freeEnergy ||
    m.fallImmune
  );
}

/**
 * Physics options with the active power-ups applied. Used by the server,
 * client prediction and Play Test, in that one place, so all three move alike.
 * Run it AFTER the weapon-weight step.
 */
export function applyPowerupPhys<T extends CorePhysOpts>(opts: T | undefined, mods: PowerupMods): T | undefined {
  if (!hasMovementMods(mods)) return opts;
  const base = (opts ?? {}) as T;
  return {
    ...base,
    walkSpeed: (base.walkSpeed ?? MAX_GROUND_SPEED) * mods.speedMult,
    jumpVelocity: (base.jumpVelocity ?? JUMP_VELOCITY) * mods.jumpMult,
    doubleJumpVelocity: (base.doubleJumpVelocity ?? DOUBLE_JUMP_VELOCITY) * mods.jumpMult,
    gravity: (base.gravity ?? GRAVITY) * mods.gravityMult,
    bonusAirJumps: (base.bonusAirJumps ?? 0) + mods.airJumps,
    freeEnergy: mods.freeEnergy || base.freeEnergy,
    fallDamageReduction: mods.fallImmune ? 1 : base.fallDamageReduction,
  };
}

// ---------------------------------------------------------------------------
// Instant effects (shared so Play Test behaves like a live match)
// ---------------------------------------------------------------------------

export interface PowerupHost {
  x: number;
  y: number;
  z: number;
  vz: number;
  health: number;
  maxHealth: number;
  shieldHp: number;
  energy: number;
  maxEnergy: number;
}

export interface InstantContext {
  /** Look direction (radians, sim XY plane) for teleports. */
  aimYaw: number;
  /** Clamp / collide the blink target. Return the position to land on. */
  resolveTeleport?: (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) => { x: number; y: number; z: number };
}

export interface InstantResult {
  ok: boolean;
  /** Nova: caller slows enemies within `radius` for `slowMs`. */
  nova?: { radius: number; slowMs: number };
  teleported?: boolean;
}

export const SHIELD_CAP = 100;

export function applyInstantPowerup(def: PowerupDef, host: PowerupHost, ctx: InstantContext): InstantResult {
  const p = def.params;
  switch (def.effect) {
    case 'heal': {
      if (host.health >= host.maxHealth) return { ok: false };
      host.health = Math.min(host.maxHealth, host.health + num(p, 'amount', 50));
      return { ok: true };
    }
    case 'shield': {
      if (host.shieldHp >= SHIELD_CAP) return { ok: false };
      host.shieldHp = Math.min(SHIELD_CAP, host.shieldHp + num(p, 'amount', 50));
      return { ok: true };
    }
    case 'energy': {
      if (host.energy >= host.maxEnergy) return { ok: false };
      host.energy = Math.min(host.maxEnergy, host.energy + num(p, 'amount', 100));
      return { ok: true };
    }
    case 'launch': {
      host.vz = Math.max(host.vz, num(p, 'vz', 17));
      return { ok: true };
    }
    case 'teleport': {
      const dist = num(p, 'distance', 9);
      const from = { x: host.x, y: host.y, z: host.z };
      const raw = {
        x: host.x + Math.cos(ctx.aimYaw) * dist,
        y: host.y + Math.sin(ctx.aimYaw) * dist,
        z: host.z,
      };
      const to = ctx.resolveTeleport ? ctx.resolveTeleport(from, raw) : raw;
      // Nose against a wall: nowhere to go, so nothing is spent.
      if (Math.hypot(to.x - from.x, to.y - from.y) < 1) return { ok: false };
      host.x = to.x;
      host.y = to.y;
      host.z = to.z;
      host.vz = Math.max(host.vz, 0);
      return { ok: true, teleported: true };
    }
    case 'nova':
      return { ok: true, nova: { radius: num(p, 'radius', 8), slowMs: num(p, 'slowMs', 4000) } };
    default:
      return { ok: false };
  }
}

// ---------------------------------------------------------------------------
// Loadout encoding (synced to clients as one short string)
// ---------------------------------------------------------------------------

export interface LoadoutEntry {
  slot: number;
  slug: string;
  qty: number;
}

export function encodeLoadout(entries: readonly LoadoutEntry[]): string {
  return entries
    .filter((e) => e.qty > 0)
    .sort((a, b) => a.slot - b.slot)
    .map((e) => `${e.slot}:${e.slug}:${e.qty}`)
    .join(',');
}

export function decodeLoadout(raw: string): LoadoutEntry[] {
  if (!raw) return [];
  const out: LoadoutEntry[] = [];
  for (const part of raw.split(',')) {
    const [slot, slug, qty] = part.split(':');
    const s = Number(slot);
    const q = Number(qty);
    if (!slug || !Number.isInteger(s) || s < 0 || s > POWERUP_TRAIL_SLOT || !Number.isFinite(q)) continue;
    out.push({ slot: s, slug, qty: q });
  }
  return out;
}

/** Remaining time label such as "0:42". */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
