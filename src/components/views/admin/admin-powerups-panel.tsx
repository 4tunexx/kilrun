'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Award, Copy, Crown, Loader2, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ImageUploadField } from '@/components/ui/image-upload-field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  adminAwardPowerup,
  adminDeletePowerup,
  adminSavePowerup,
} from '@/lib/powerup-actions';
import { adminListPowerups } from '@/lib/reads';
import {
  EFFECT_PARAM_SPECS,
  POWERUP_AVAILABILITIES,
  POWERUP_EFFECTS,
  POWERUP_MAX_GRANT_DAYS,
  POWERUP_MAX_STACK,
  POWERUP_RARITIES,
  TRAIL_SHAPES,
  clampPowerupDef,
  describeExpiry,
  isListedInShop,
  powerupKind,
  type PowerupAvailability,
  type PowerupDef,
  type PowerupEffect,
  type PowerupParamSpec,
} from '@shared/powerups';
import { issueFor, validatePowerupDraft } from '@/lib/powerup-validate';
import { POWERUP_ICON_REGISTRY, PowerupIcon, RARITY_STYLES } from '@/components/powerups/powerup-icon';
import { describeDuration } from '@/components/powerups/powerup-format';
import { PowerupPreview } from '@/components/powerups/powerup-preview';

const EFFECT_LABELS: Record<PowerupEffect, string> = {
  buff: 'Timed buff (speed, jump, gravity, shield...)',
  teleport: 'Instant: teleport / blink',
  heal: 'Instant: heal',
  shield: 'Instant: shield',
  energy: 'Instant: energy refill',
  launch: 'Instant: launch upward',
  nova: 'Instant: slow nova',
  trail: 'Cosmetic trail',
};

const ACCESS_LABELS: Record<PowerupAvailability, { label: string; hint: string }> = {
  shop: { label: 'Shop', hint: 'Anyone can buy it' },
  vip: { label: 'VIP only', hint: 'Only active VIPs can buy it' },
  vip_perk: { label: 'VIP perk (auto)', hint: 'Every active VIP gets it automatically; it ends with their VIP' },
  award: { label: 'Award', hint: 'Never sold — given by staff or as a reward' },
};

const ACCESS_BADGE: Record<PowerupAvailability, string> = {
  shop: 'bg-slate-600',
  vip: 'bg-orange-600',
  vip_perk: 'bg-amber-500',
  award: 'bg-fuchsia-700',
};

type TypeFilter = 'all' | 'instant' | 'timed' | 'cosmetic';

function blank(sortOrder: number): PowerupDef {
  return clampPowerupDef({
    slug: `new_power_${Date.now().toString(36)}`,
    name: 'New Power',
    icon: 'lucide:Zap',
    description: '',
    effect: 'buff',
    params: {},
    durationMs: 60_000,
    cooldownMs: 0,
    vpPrice: 150,
    stackLimit: POWERUP_MAX_STACK,
    rarity: 'common',
    activation: 'manual',
    listedInShop: false,
    listFrom: null,
    listUntil: null,
    sortOrder,
    availability: 'shop',
    grantDays: 0,
    fixedExpiry: null,
  });
}

/** `datetime-local` wants local "YYYY-MM-DDTHH:mm". */
function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-md border border-slate-700/50 bg-slate-900/40 p-3">
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">{title}</h4>
        {hint && <p className="text-[10px] text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  children,
  issue,
  className,
}: {
  label: string;
  children: ReactNode;
  issue?: { level: 'error' | 'warning'; message: string };
  className?: string;
}) {
  return (
    <div className={className}>
      <Label className="text-[10px] uppercase text-slate-400">{label}</Label>
      {children}
      {issue && (
        <p className={cn('mt-0.5 flex items-start gap-1 text-[10px]', issue.level === 'error' ? 'text-rose-400' : 'text-amber-400')}>
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> {issue.message}
        </p>
      )}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
  className,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'rounded-full border px-2.5 py-0.5 text-[11px] capitalize transition-colors',
        active ? 'border-primary bg-primary/20 text-white' : 'border-slate-700 text-slate-400 hover:text-slate-200',
        className
      )}
    >
      {children}
    </button>
  );
}

/** A slider with its value and unit, plus a number box for exact values. */
function SliderField({
  spec,
  value,
  onChange,
}: {
  spec: PowerupParamSpec;
  value: number;
  onChange: (v: number) => void;
}) {
  const toggle = spec.min === 0 && spec.max === 1 && spec.step === 1;
  if (toggle) {
    return (
      <div className="flex items-center justify-between gap-2 rounded border border-slate-700/50 px-2 py-1.5">
        <Label className="text-xs text-slate-300">{spec.label.replace(/\s*\(1 = yes\)/, '')}</Label>
        <Switch checked={value >= 1} onCheckedChange={(v) => onChange(v ? 1 : 0)} />
      </div>
    );
  }
  const decimals = spec.step < 1 ? (String(spec.step).split('.')[1]?.length ?? 1) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs text-slate-300">{spec.label}</Label>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={Number(value.toFixed(decimals))}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onChange(Math.min(spec.max, Math.max(spec.min, n)));
            }}
            className="h-6 w-16 px-1 text-right text-xs tabular-nums"
          />
          <span className="w-7 text-[10px] text-slate-500">{spec.unit ?? ''}</span>
        </div>
      </div>
      <Slider
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={[value]}
        onValueChange={([v]) => onChange(v ?? spec.default)}
      />
    </div>
  );
}

const TYPE_FILTERS: Array<{ id: TypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'instant', label: 'Instant' },
  { id: 'timed', label: 'Timed' },
  { id: 'cosmetic', label: 'Trails' },
];

/** Admin: create, tune, price, preview, expire and award power-ups and trails. */
export function AdminPowerupsPanel() {
  const { toast } = useToast();
  const [defs, setDefs] = useState<PowerupDef[] | null>(null);
  const [draft, setDraft] = useState<PowerupDef | null>(null);
  const [original, setOriginal] = useState<string>('');
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | PowerupAvailability>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | PowerupDef['rarity']>('all');
  const [awardPlayer, setAwardPlayer] = useState('');
  const [awardDays, setAwardDays] = useState('');
  const [awarding, setAwarding] = useState(false);

  const load = useCallback(async () => {
    try {
      setDefs(await adminListPowerups());
    } catch (e: unknown) {
      setDefs([]);
      toast({ title: e instanceof Error ? e.message : 'Could not load power-ups', variant: 'destructive' });
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = (def: PowerupDef, asNew: boolean) => {
    setIsNew(asNew);
    setDraft(def);
    setOriginal(asNew ? '' : JSON.stringify(def));
  };

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (defs ?? []).filter(
      (d) =>
        (!q || d.name.toLowerCase().includes(q) || d.slug.includes(q) || d.description.toLowerCase().includes(q)) &&
        (typeFilter === 'all' || powerupKind(d) === typeFilter) &&
        (accessFilter === 'all' || d.availability === accessFilter) &&
        (rarityFilter === 'all' || d.rarity === rarityFilter)
    );
  }, [defs, filter, typeFilter, accessFilter, rarityFilter]);

  const clamped = useMemo(() => (draft ? clampPowerupDef(draft) : null), [draft]);
  const validation = useMemo(
    () =>
      draft
        ? validatePowerupDraft(draft, { isNew, existingSlugs: (defs ?? []).map((d) => d.slug) })
        : { errors: [], warnings: [] },
    [draft, isNew, defs]
  );
  const dirty = draft != null && (isNew || JSON.stringify(draft) !== original);

  const save = async (def: PowerupDef) => {
    if (validation.errors.length) {
      toast({ title: 'Fix the highlighted problems first', description: validation.errors[0]?.message, variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const saved = await adminSavePowerup(def);
      toast({ title: `Saved ${saved.name}` });
      setIsNew(false);
      setDraft(saved);
      setOriginal(JSON.stringify(saved));
      await load();
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Save failed', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (def: PowerupDef) => {
    if (!await confirmDialog(`Delete "${def.name}"? This cannot be undone.`)) return;
    const res = await adminDeletePowerup(def.slug);
    if (!res.ok) toast({ title: res.error ?? 'Could not delete', variant: 'destructive' });
    else {
      toast({ title: `Deleted ${def.name}` });
      if (draft?.slug === def.slug) setDraft(null);
      await load();
    }
  };

  const award = async (target: 'user' | 'allVips') => {
    if (!draft || isNew) return;
    if (target === 'user' && !awardPlayer.trim()) {
      toast({ title: 'Enter a player name, Steam id or user id', variant: 'destructive' });
      return;
    }
    if (
      target === 'allVips' &&
      !await confirmDialog(`Give "${draft.name}" to every active VIP? This cannot be undone.`)
    ) {
      return;
    }
    const days = awardDays.trim() ? Math.round(Number(awardDays)) : null;
    if (days != null && (!Number.isFinite(days) || days < 1 || days > POWERUP_MAX_GRANT_DAYS)) {
      toast({ title: `Days must be 1-${POWERUP_MAX_GRANT_DAYS}`, variant: 'destructive' });
      return;
    }
    setAwarding(true);
    try {
      const res = await adminAwardPowerup({ slug: draft.slug, target, player: awardPlayer, days });
      if (!res.ok) toast({ title: res.error ?? 'Award failed', variant: 'destructive' });
      else {
        toast({
          title: `Awarded ${draft.name}`,
          description: `${res.granted} received it${res.alreadyHeld ? `, ${res.alreadyHeld} already had the maximum (expiry refreshed)` : ''}.`,
        });
      }
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Award failed', variant: 'destructive' });
    } finally {
      setAwarding(false);
    }
  };

  const set = (patch: Partial<PowerupDef>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const changeEffect = (effect: PowerupEffect) => {
    setDraft((d) => {
      if (!d) return d;
      // Fresh defaults for the new effect's parameters.
      const params = Object.fromEntries(
        EFFECT_PARAM_SPECS[effect].map((s) => [
          s.key,
          s.kind === 'select' ? s.options![0]! : s.kind === 'color' ? (s.key === 'color' ? '#ff7a1a' : '') : s.default,
        ])
      );
      return {
        ...d,
        effect,
        params,
        durationMs: effect === 'buff' ? d.durationMs || 60_000 : 0,
        stackLimit: effect === 'trail' ? 1 : d.stackLimit,
        icon: effect === 'trail' && d.icon === 'lucide:Zap' ? 'lucide:Sparkles' : d.icon,
      };
    });
  };

  if (defs === null) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  const specs = draft ? EFFECT_PARAM_SPECS[draft.effect] : [];
  // Group the sliders (Movement / Combat / Support ...), colours and shapes get their own block for trails.
  const groups = new Map<string, PowerupParamSpec[]>();
  for (const s of specs) {
    const g = s.group ?? 'Effect';
    groups.set(g, [...(groups.get(g) ?? []), s]);
  }
  const expiryMode = draft?.fixedExpiry ? 'date' : draft && draft.grantDays > 0 ? 'days' : 'forever';

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]" data-testid="admin-powerups">
      {/* ---------- list ---------- */}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-slate-500" />
            <Input
              placeholder="Search name, slug or text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-8 w-64 pl-8"
            />
          </div>
          <Button size="sm" onClick={() => open(blank((defs.at(-1)?.sortOrder ?? 0) + 1), true)}>
            <Plus className="mr-1 h-4 w-4" /> New power
          </Button>
          <p className="text-xs text-slate-500">
            {shown.length}/{defs.length} shown · {defs.filter((d) => isListedInShop(d) && d.availability !== 'award').length} on sale
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {TYPE_FILTERS.map((t) => (
            <Chip key={t.id} active={typeFilter === t.id} onClick={() => setTypeFilter(t.id)}>
              {t.label}
            </Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-slate-700" />
          <Chip active={accessFilter === 'all'} onClick={() => setAccessFilter('all')}>
            Any access
          </Chip>
          {POWERUP_AVAILABILITIES.map((a) => (
            <Chip key={a} active={accessFilter === a} onClick={() => setAccessFilter(a)} title={ACCESS_LABELS[a].hint}>
              {ACCESS_LABELS[a].label}
            </Chip>
          ))}
          <span className="mx-1 h-4 w-px bg-slate-700" />
          <Chip active={rarityFilter === 'all'} onClick={() => setRarityFilter('all')}>
            Any rarity
          </Chip>
          {POWERUP_RARITIES.map((r) => (
            <Chip
              key={r}
              active={rarityFilter === r}
              onClick={() => setRarityFilter(r)}
              className={rarityFilter === r ? '' : RARITY_STYLES[r]?.text}
            >
              {r}
            </Chip>
          ))}
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-700/50">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800/70 text-[10px] uppercase tracking-wide text-slate-400">
              <tr>
                <th className="p-2">Power</th>
                <th className="p-2">Type</th>
                <th className="p-2">Access</th>
                <th className="p-2">Length</th>
                <th className="p-2">Lasts</th>
                <th className="p-2">Price</th>
                <th className="p-2">Shop</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Nothing matches these filters.
                  </td>
                </tr>
              )}
              {shown.map((d) => {
                const style = RARITY_STYLES[d.rarity] ?? RARITY_STYLES.common!;
                const live = isListedInShop(d) && d.availability !== 'award';
                return (
                  <tr
                    key={d.slug}
                    className={cn(
                      'border-t border-slate-700/40 hover:bg-slate-800/40',
                      draft?.slug === d.slug && 'bg-slate-800/60'
                    )}
                  >
                    <td className="p-2">
                      <div className="flex items-center gap-2">
                        <span className={cn('flex h-8 w-8 items-center justify-center rounded-md border bg-slate-900', style.border, style.text)}>
                          <PowerupIcon icon={d.icon} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-100">{d.name}</p>
                          <p className="truncate text-[10px] text-slate-500">
                            {d.slug} · <span className={style.text}>{d.rarity}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="p-2 capitalize text-slate-300">{powerupKind(d) === 'cosmetic' ? 'trail' : powerupKind(d)}</td>
                    <td className="p-2">
                      <Badge className={cn('gap-1', ACCESS_BADGE[d.availability])}>
                        {d.availability === 'vip' && <Crown className="h-3 w-3" />}
                        {d.availability === 'award' && <Award className="h-3 w-3" />}
                        {ACCESS_LABELS[d.availability].label}
                      </Badge>
                    </td>
                    <td className="p-2 text-slate-300">{d.durationMs ? describeDuration(d.durationMs) : '—'}</td>
                    <td className="p-2 text-slate-300">
                      {d.fixedExpiry
                        ? `until ${new Date(d.fixedExpiry).toLocaleDateString()}`
                        : d.grantDays > 0
                          ? `${d.grantDays}d`
                          : 'forever'}
                    </td>
                    <td className="p-2 tabular-nums text-yellow-300">{d.availability === 'award' ? '—' : d.vpPrice}</td>
                    <td className="p-2">
                      <Badge className={live ? 'bg-emerald-600' : 'bg-slate-600'}>
                        {live ? 'Listed' : d.listedInShop && d.availability !== 'award' ? 'Scheduled' : 'Hidden'}
                      </Badge>
                    </td>
                    <td className="p-2">
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Edit ${d.name}`} onClick={() => open(d, false)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={`Duplicate ${d.name}`}
                          onClick={() =>
                            open(
                              {
                                ...d,
                                slug: `${d.slug}_copy`.slice(0, 40),
                                name: `${d.name} (copy)`,
                                listedInShop: false,
                                sortOrder: (defs.at(-1)?.sortOrder ?? 0) + 1,
                              },
                              true
                            )
                          }
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-400" aria-label={`Delete ${d.name}`} onClick={() => void remove(d)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ---------- editor ---------- */}
      <div className="min-w-0 rounded-lg border border-slate-700/50 bg-slate-900/50 p-3">
        {!draft || !clamped ? (
          <p className="py-10 text-center text-sm text-slate-500">Pick a power to edit, or create a new one.</p>
        ) : (
          <div className="space-y-3">
            <PowerupPreview def={clamped} className="h-64" defaultMode={draft.effect === 'trail' ? 'run' : 'auto'} />

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-100">{isNew ? 'New power' : draft.name}</span>
              {dirty && <Badge className="bg-amber-600">Unsaved changes</Badge>}
              {validation.errors.length > 0 && <Badge className="bg-rose-700">{validation.errors.length} problem(s)</Badge>}
            </div>

            <Section title="Basics">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border bg-slate-800',
                    RARITY_STYLES[draft.rarity]?.border,
                    RARITY_STYLES[draft.rarity]?.text
                  )}
                >
                  <PowerupIcon icon={draft.icon} className="h-7 w-7" />
                </span>
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                  <Field label="Name" issue={issueFor(validation, 'name')}>
                    <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} className="h-8" />
                  </Field>
                  <Field label="Slug (id, fixed once saved)" issue={issueFor(validation, 'slug')}>
                    <Input
                      value={draft.slug}
                      disabled={!isNew}
                      onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]+/g, '_') })}
                      className="h-8"
                    />
                  </Field>
                </div>
              </div>
              <Field label="Description">
                <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
              </Field>
              <Field label="Rarity">
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {POWERUP_RARITIES.map((r) => (
                    <Chip
                      key={r}
                      active={draft.rarity === r}
                      onClick={() => set({ rarity: r })}
                      className={cn(RARITY_STYLES[r]?.text, draft.rarity === r && RARITY_STYLES[r]?.border)}
                    >
                      {r}
                    </Chip>
                  ))}
                </div>
              </Field>
              <Field label="Icon" issue={issueFor(validation, 'icon')}>
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.keys(POWERUP_ICON_REGISTRY).map((name) => (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      onClick={() => set({ icon: `lucide:${name}` })}
                      className={cn(
                        'rounded border p-1.5 text-slate-300 hover:text-white',
                        draft.icon === `lucide:${name}` ? 'border-primary bg-primary/20' : 'border-slate-700'
                      )}
                    >
                      <PowerupIcon icon={`lucide:${name}`} className="h-4 w-4" />
                    </button>
                  ))}
                </div>
                <ImageUploadField
                  label="…or upload a PNG / JPG (max 512 KB) or paste an https image URL"
                  value={draft.icon.startsWith('lucide:') ? '' : draft.icon}
                  onChange={(v) => set({ icon: v || 'lucide:Zap' })}
                  kind="icon"
                  accept="image/png,image/jpeg"
                  maxBytes={512 * 1024}
                  className="mt-2 space-y-1"
                />
              </Field>
            </Section>

            <Section title="Effect">
              <Field label="Type">
                <Select value={draft.effect} onValueChange={(v) => changeEffect(v as PowerupEffect)}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POWERUP_EFFECTS.map((e) => (
                      <SelectItem key={e} value={e}>
                        {EFFECT_LABELS[e]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {issueFor(validation, 'params') && (
                <p className="flex items-start gap-1 text-[10px] text-rose-400">
                  <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> {issueFor(validation, 'params')!.message}
                </p>
              )}
              {[...groups.entries()].map(([group, list]) => (
                <div key={group} className="space-y-2 rounded border border-slate-700/40 p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group}</p>
                  {list.map((s) => {
                    const v = draft.params[s.key];
                    const setParam = (val: number | string) => set({ params: { ...draft.params, [s.key]: val } });
                    if (s.kind === 'color') {
                      const hex = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '';
                      return (
                        <div key={s.key} className="flex items-center justify-between gap-2">
                          <Label className="text-xs text-slate-300">{s.label}</Label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              aria-label={s.label}
                              value={hex || '#ffffff'}
                              onChange={(e) => setParam(e.target.value)}
                              className="h-7 w-10 cursor-pointer rounded border border-slate-700 bg-transparent"
                            />
                            <Input
                              value={hex}
                              placeholder={s.key === 'color2' ? 'same as colour' : s.key === 'fxColor' ? 'stock colour' : '#rrggbb'}
                              onChange={(e) => {
                                const t = e.target.value.trim();
                                if (t === '' || /^#?[0-9a-f]{0,6}$/i.test(t)) setParam(t === '' ? '' : t.startsWith('#') ? t : `#${t}`);
                              }}
                              className="h-7 w-24 px-1 font-mono text-xs"
                            />
                            {(s.key === 'color2' || s.key === 'fxColor') && hex && (
                              <button type="button" className="text-[10px] text-slate-500 hover:text-slate-300" onClick={() => setParam('')}>
                                clear
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }
                    if (s.kind === 'select') {
                      return (
                        <div key={s.key}>
                          <Label className="text-xs text-slate-300">{s.label}</Label>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {(s.key === 'shape' ? [...TRAIL_SHAPES] : s.options!).map((o) => (
                              <Chip key={o} active={String(v) === o} onClick={() => setParam(o)}>
                                {o}
                              </Chip>
                            ))}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <SliderField
                        key={s.key}
                        spec={s}
                        value={typeof v === 'number' ? v : s.default}
                        onChange={setParam}
                      />
                    );
                  })}
                </div>
              ))}
            </Section>

            <Section title="Timing">
              <div className="grid grid-cols-2 gap-2">
                {draft.effect === 'buff' && (
                  <Field label="Buff lasts (seconds)" issue={issueFor(validation, 'durationMs')}>
                    <Input
                      type="number"
                      min={1}
                      max={1800}
                      value={Math.round(draft.durationMs / 1000)}
                      onChange={(e) => set({ durationMs: Math.max(1, Number(e.target.value) || 1) * 1000 })}
                      className="h-8"
                    />
                  </Field>
                )}
                {draft.effect !== 'trail' && (
                  <Field label="Cooldown (seconds)">
                    <Input
                      type="number"
                      min={0}
                      max={600}
                      value={Math.round(draft.cooldownMs / 1000)}
                      onChange={(e) => set({ cooldownMs: Math.max(0, Number(e.target.value) || 0) * 1000 })}
                      className="h-8"
                    />
                  </Field>
                )}
                {draft.effect === 'buff' && (
                  <Field label="Starts" className="col-span-2">
                    <Select value={draft.activation} onValueChange={(v) => set({ activation: v as PowerupDef['activation'] })}>
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="round_start">With the round (automatic)</SelectItem>
                        <SelectItem value="manual">When the player presses it</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </div>
            </Section>

            <Section title="Shop & access" hint="Who can get it, what it costs and when it is on sale.">
              <Field label="Availability" issue={issueFor(validation, 'availability')}>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {POWERUP_AVAILABILITIES.map((a) => (
                    <Chip key={a} active={draft.availability === a} onClick={() => set({ availability: a })} title={ACCESS_LABELS[a].hint}>
                      {ACCESS_LABELS[a].label}
                    </Chip>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-slate-500">{ACCESS_LABELS[draft.availability].hint}.</p>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Price (VP)" issue={issueFor(validation, 'vpPrice')}>
                  <Input
                    type="number"
                    min={0}
                    value={draft.vpPrice}
                    disabled={draft.availability === 'award'}
                    onChange={(e) => set({ vpPrice: Math.max(0, Number(e.target.value) || 0) })}
                    className="h-8"
                  />
                </Field>
                <Field label="Stack limit (max 5)">
                  <Input
                    type="number"
                    min={1}
                    max={POWERUP_MAX_STACK}
                    disabled={draft.effect === 'trail'}
                    value={draft.stackLimit}
                    onChange={(e) => set({ stackLimit: Math.min(POWERUP_MAX_STACK, Math.max(1, Number(e.target.value) || 1)) })}
                    className="h-8"
                  />
                </Field>
              </div>
              <div className="flex items-center justify-between rounded border border-slate-700/50 px-2 py-1.5">
                <Label className="text-xs">Listed in the shop</Label>
                <Switch checked={draft.listedInShop} onCheckedChange={(v) => set({ listedInShop: v })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Listed from">
                  <Input type="datetime-local" value={toLocalInput(draft.listFrom)} onChange={(e) => set({ listFrom: fromLocalInput(e.target.value) })} className="h-8" />
                </Field>
                <Field label="Listed until" issue={issueFor(validation, 'listUntil')}>
                  <Input type="datetime-local" value={toLocalInput(draft.listUntil)} onChange={(e) => set({ listUntil: fromLocalInput(e.target.value) })} className="h-8" />
                </Field>
              </div>
              <p className="text-[10px] text-slate-500">Leave the dates empty to list or unlist it right away.</p>
            </Section>

            <Section
              title="Expiry"
              hint="How long a player keeps it after buying or being awarded it. Expired copies disappear from inventory and slots (checked by the server)."
            >
              <div className="flex flex-wrap gap-1.5">
                <Chip active={expiryMode === 'forever'} onClick={() => set({ grantDays: 0, fixedExpiry: null })}>
                  Permanent
                </Chip>
                <Chip active={expiryMode === 'days'} onClick={() => set({ grantDays: draft.grantDays > 0 ? draft.grantDays : 30, fixedExpiry: null })}>
                  Days after getting it
                </Chip>
                <Chip
                  active={expiryMode === 'date'}
                  onClick={() =>
                    set({ grantDays: 0, fixedExpiry: draft.fixedExpiry ?? new Date(Date.now() + 30 * 86_400_000).toISOString() })
                  }
                >
                  Fixed date
                </Chip>
              </div>
              {expiryMode === 'days' && (
                <Field label={`Days (1-${POWERUP_MAX_GRANT_DAYS})`} issue={issueFor(validation, 'grantDays')}>
                  <Input
                    type="number"
                    min={1}
                    max={POWERUP_MAX_GRANT_DAYS}
                    value={draft.grantDays}
                    onChange={(e) => set({ grantDays: Math.min(POWERUP_MAX_GRANT_DAYS, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
                    className="h-8 w-32"
                  />
                </Field>
              )}
              {expiryMode === 'date' && (
                <Field label="Everyone loses it on" issue={issueFor(validation, 'fixedExpiry')}>
                  <Input
                    type="datetime-local"
                    value={toLocalInput(draft.fixedExpiry)}
                    onChange={(e) => set({ fixedExpiry: fromLocalInput(e.target.value) })}
                    className="h-8 w-60"
                  />
                </Field>
              )}
              <p className="text-[10px] text-slate-400">
                {expiryMode === 'forever'
                  ? 'Players keep it forever.'
                  : expiryMode === 'days'
                    ? `Each copy lasts ${draft.grantDays} day(s) from the moment it is bought or awarded.`
                    : draft.fixedExpiry
                      ? `${describeExpiry(draft.fixedExpiry) || 'Expired'} — all copies end on ${new Date(draft.fixedExpiry).toLocaleString()}.`
                      : ''}
              </p>
            </Section>

            {!isNew && (
              <Section
                title="Award"
                hint="Give one copy to a player, or to every active VIP. Optional days override the expiry above (the fixed date still caps it)."
              >
                <div className="grid grid-cols-[1fr_90px] gap-2">
                  <Field label="Player (name, Steam id or user id)">
                    <Input value={awardPlayer} onChange={(e) => setAwardPlayer(e.target.value)} className="h-8" placeholder="e.g. 4tunexx" />
                  </Field>
                  <Field label="Days">
                    <Input value={awardDays} onChange={(e) => setAwardDays(e.target.value.replace(/[^0-9]/g, ''))} className="h-8" placeholder="∞" />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={awarding || dirty} onClick={() => void award('user')}>
                    {awarding ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Award className="mr-1 h-4 w-4" />} Award to player
                  </Button>
                  <Button size="sm" variant="secondary" disabled={awarding || dirty} onClick={() => void award('allVips')}>
                    <Crown className="mr-1 h-4 w-4" /> Award to all VIPs
                  </Button>
                </div>
                {dirty && <p className="text-[10px] text-amber-400">Save your changes first, so the award uses them.</p>}
              </Section>
            )}

            {validation.errors.length + validation.warnings.length > 0 && (
              <ul className="space-y-1 rounded border border-slate-700/50 p-2 text-[11px]">
                {validation.errors.map((i) => (
                  <li key={`e-${i.field}-${i.message}`} className="text-rose-400">
                    ✕ {i.message}
                  </li>
                ))}
                {validation.warnings.map((i) => (
                  <li key={`w-${i.field}-${i.message}`} className="text-amber-400">
                    ! {i.message}
                  </li>
                ))}
              </ul>
            )}

            <div className="sticky bottom-0 flex gap-2 bg-slate-900/90 py-2">
              <Button disabled={saving || !dirty} onClick={() => void save(clampPowerupDef(draft))}>
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
              </Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                {dirty ? 'Discard' : 'Close'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
