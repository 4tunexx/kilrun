/**
 * Pure checks for the admin power-up editor: errors block saving, warnings are
 * advice. Field keys match the editor's inputs so messages sit next to them.
 */
import {
  EFFECT_PARAM_SPECS,
  sanitizeIcon,
  type PowerupDef,
} from '@shared/powerups';

export interface PowerupIssue {
  field: string;
  message: string;
}

export interface PowerupValidation {
  errors: PowerupIssue[];
  warnings: PowerupIssue[];
}

export function validatePowerupDraft(
  def: PowerupDef,
  opts: { isNew: boolean; existingSlugs: readonly string[]; now?: number }
): PowerupValidation {
  const errors: PowerupIssue[] = [];
  const warnings: PowerupIssue[] = [];
  const now = opts.now ?? Date.now();
  const err = (field: string, message: string) => errors.push({ field, message });
  const warn = (field: string, message: string) => warnings.push({ field, message });

  if (def.name.trim().length < 2) err('name', 'Give it a name (at least 2 characters).');
  if (!/^[a-z0-9_]{2,40}$/.test(def.slug)) err('slug', 'Slug: 2-40 characters, a-z, 0-9 and _ only.');
  else if (opts.isNew && opts.existingSlugs.includes(def.slug)) err('slug', 'That slug is already used by another power.');

  if (sanitizeIcon(def.icon) !== def.icon) {
    err('icon', 'This icon is not allowed — use a lucide icon, an https image, or upload a PNG/JPG.');
  }

  if (def.effect === 'buff') {
    if (def.durationMs < 1000) err('durationMs', 'A timed buff needs a duration of at least 1 second.');
    const specs = EFFECT_PARAM_SPECS.buff;
    const changes = specs.some((s) => {
      const v = def.params[s.key];
      return typeof v === 'number' && v !== s.default;
    });
    if (!changes) err('params', 'None of the sliders changes anything yet — this buff would do nothing.');
  }

  if (def.effect === 'trail') {
    if (!/^#[0-9a-fA-F]{6}$/.test(String(def.params.color ?? ''))) err('params', 'Pick a main colour.');
  }

  if (def.listFrom && def.listUntil && Date.parse(def.listFrom) >= Date.parse(def.listUntil)) {
    err('listUntil', '"Listed until" must be after "Listed from".');
  }

  if (def.fixedExpiry) {
    const t = Date.parse(def.fixedExpiry);
    if (!Number.isFinite(t)) err('fixedExpiry', 'That expiry date is not valid.');
    else if (t <= now) err('fixedExpiry', 'The fixed expiry date is in the past — every copy would vanish immediately.');
  }

  if ((def.availability === 'award' || def.availability === 'vip_perk') && def.listedInShop) {
    warn('availability', 'This power is never sold (award / VIP perk), so "listed in the shop" has no effect.');
  }
  if (def.availability !== 'award' && def.availability !== 'vip_perk' && def.vpPrice === 0 && def.listedInShop) {
    warn('vpPrice', 'It costs 0 VP, so everyone who can buy it gets it for free.');
  }
  if (def.availability === 'vip' && !def.listedInShop) {
    warn('availability', 'VIP-only but not listed — VIPs can only get it as an award.');
  }
  if (def.fixedExpiry && def.grantDays > 0) {
    warn('grantDays', 'Both a duration and a fixed date are set: whichever comes first ends it.');
  }
  return { errors, warnings };
}

/** Message for one field (errors first), or undefined. */
export function issueFor(v: PowerupValidation, field: string): { level: 'error' | 'warning'; message: string } | undefined {
  const e = v.errors.find((i) => i.field === field);
  if (e) return { level: 'error', message: e.message };
  const w = v.warnings.find((i) => i.field === field);
  return w ? { level: 'warning', message: w.message } : undefined;
}
