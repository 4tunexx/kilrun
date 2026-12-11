'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { adminDeletePowerup, adminListPowerups, adminSavePowerup } from '@/lib/powerup-actions';
import {
  EFFECT_PARAM_SPECS,
  POWERUP_EFFECTS,
  POWERUP_MAX_STACK,
  POWERUP_RARITIES,
  clampPowerupDef,
  isListedInShop,
  powerupKind,
  type PowerupDef,
  type PowerupEffect,
} from '@shared/powerups';
import { POWERUP_ICON_REGISTRY, PowerupIcon, RARITY_STYLES } from '@/components/powerups/powerup-icon';
import { describeDuration } from '@/components/powerups/powerup-format';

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

/** Admin: create, tune, price and list power-ups before players can buy them. */
export function AdminPowerupsPanel() {
  const { toast } = useToast();
  const [defs, setDefs] = useState<PowerupDef[] | null>(null);
  const [draft, setDraft] = useState<PowerupDef | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');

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

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (defs ?? []).filter((d) => !q || d.name.toLowerCase().includes(q) || d.slug.includes(q));
  }, [defs, filter]);

  const save = async (def: PowerupDef) => {
    setSaving(true);
    try {
      await adminSavePowerup(def);
      toast({ title: `Saved ${def.name}` });
      setDraft(null);
      await load();
    } catch (e: unknown) {
      toast({ title: e instanceof Error ? e.message : 'Save failed', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (def: PowerupDef) => {
    if (!window.confirm(`Delete "${def.name}"? This cannot be undone.`)) return;
    const res = await adminDeletePowerup(def.slug);
    if (!res.ok) toast({ title: res.error ?? 'Could not delete', variant: 'destructive' });
    else {
      toast({ title: `Deleted ${def.name}` });
      if (draft?.slug === def.slug) setDraft(null);
      await load();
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
          s.kind === 'select' ? s.options![0]! : s.kind === 'color' ? (s.key === 'color' ? '#ffffff' : '') : s.default,
        ])
      );
      return {
        ...d,
        effect,
        params,
        durationMs: effect === 'buff' ? d.durationMs || 60_000 : 0,
        stackLimit: effect === 'trail' ? 1 : d.stackLimit,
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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]" data-testid="admin-powerups">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search name or slug"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-9 max-w-xs"
          />
          <Button
            size="sm"
            onClick={() => {
              setIsNew(true);
              setDraft(blank((defs.at(-1)?.sortOrder ?? 0) + 1));
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> New power
          </Button>
          <p className="text-xs text-slate-500">
            {defs.length} powers · {defs.filter((d) => isListedInShop(d)).length} on sale. Unlisted powers are
            invisible in the shop until you list them.
          </p>
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-700/50">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800/70 text-[10px] uppercase tracking-wide text-slate-400">
              <tr>
                <th className="p-2">Power</th>
                <th className="p-2">Type</th>
                <th className="p-2">Length</th>
                <th className="p-2">Price</th>
                <th className="p-2">Stack</th>
                <th className="p-2">Shop</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => {
                const style = RARITY_STYLES[d.rarity] ?? RARITY_STYLES.common!;
                const live = isListedInShop(d);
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
                        <span className={style.text}>
                          <PowerupIcon icon={d.icon} className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="font-semibold text-slate-100">{d.name}</p>
                          <p className="text-[10px] text-slate-500">{d.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-2 capitalize text-slate-300">{powerupKind(d) === 'cosmetic' ? 'trail' : powerupKind(d)}</td>
                    <td className="p-2 text-slate-300">{d.durationMs ? describeDuration(d.durationMs) : '—'}</td>
                    <td className="p-2 tabular-nums text-yellow-300">{d.vpPrice}</td>
                    <td className="p-2 tabular-nums text-slate-300">x{d.stackLimit}</td>
                    <td className="p-2">
                      <Badge className={live ? 'bg-emerald-600' : 'bg-slate-600'}>
                        {live ? 'Listed' : d.listedInShop ? 'Scheduled' : 'Hidden'}
                      </Badge>
                    </td>
                    <td className="p-2">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={`Edit ${d.name}`}
                          onClick={() => {
                            setIsNew(false);
                            setDraft(d);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          aria-label={`Duplicate ${d.name}`}
                          onClick={() => {
                            setIsNew(true);
                            setDraft({ ...d, slug: `${d.slug}_copy`, name: `${d.name} (copy)`, listedInShop: false });
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-rose-400"
                          aria-label={`Delete ${d.name}`}
                          onClick={() => void remove(d)}
                        >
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

      <div className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-4">
        {!draft ? (
          <p className="py-10 text-center text-sm text-slate-500">Pick a power to edit, or create a new one.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-lg border bg-slate-800', RARITY_STYLES[draft.rarity]?.border, RARITY_STYLES[draft.rarity]?.text)}>
                <PowerupIcon icon={draft.icon} className="h-7 w-7" />
              </span>
              <div className="min-w-0 flex-1">
                <Label className="text-[10px] uppercase text-slate-400">Name</Label>
                <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} className="h-8" />
              </div>
            </div>

            <div>
              <Label className="text-[10px] uppercase text-slate-400">Slug (id — cannot change once created)</Label>
              <Input
                value={draft.slug}
                disabled={!isNew}
                onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]+/g, '_') })}
                className="h-8"
              />
            </div>

            <div>
              <Label className="text-[10px] uppercase text-slate-400">Description</Label>
              <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
            </div>

            <div>
              <Label className="text-[10px] uppercase text-slate-400">Icon</Label>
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
              <Input
                placeholder="…or an image URL"
                value={draft.icon.startsWith('lucide:') ? '' : draft.icon}
                onChange={(e) => set({ icon: e.target.value || 'lucide:Zap' })}
                className="mt-1 h-8"
              />
            </div>

            <div>
              <Label className="text-[10px] uppercase text-slate-400">Effect</Label>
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
            </div>

            <div className="grid grid-cols-2 gap-2">
              {specs.map((s) => {
                const v = draft.params[s.key];
                const setParam = (val: number | string) => set({ params: { ...draft.params, [s.key]: val } });
                if (s.kind === 'color') {
                  return (
                    <div key={s.key}>
                      <Label className="text-[10px] uppercase text-slate-400">{s.label}</Label>
                      <input
                        type="color"
                        value={typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'}
                        onChange={(e) => setParam(e.target.value)}
                        className="h-8 w-full rounded border border-slate-700 bg-transparent"
                      />
                    </div>
                  );
                }
                if (s.kind === 'select') {
                  return (
                    <div key={s.key}>
                      <Label className="text-[10px] uppercase text-slate-400">{s.label}</Label>
                      <Select value={String(v)} onValueChange={setParam}>
                        <SelectTrigger className="h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {s.options!.map((o) => (
                            <SelectItem key={o} value={o}>
                              {o}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                }
                return (
                  <div key={s.key}>
                    <Label className="text-[10px] uppercase text-slate-400">{s.label}</Label>
                    <Input
                      type="number"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={typeof v === 'number' ? v : s.default}
                      onChange={(e) => setParam(Number(e.target.value))}
                      className="h-8"
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {draft.effect === 'buff' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Duration (seconds)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={1800}
                    value={Math.round(draft.durationMs / 1000)}
                    onChange={(e) => set({ durationMs: Math.max(1, Number(e.target.value) || 1) * 1000 })}
                    className="h-8"
                  />
                </div>
              )}
              {draft.effect !== 'trail' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Cooldown (seconds)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={600}
                    value={Math.round(draft.cooldownMs / 1000)}
                    onChange={(e) => set({ cooldownMs: Math.max(0, Number(e.target.value) || 0) * 1000 })}
                    className="h-8"
                  />
                </div>
              )}
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Price (VP)</Label>
                <Input
                  type="number"
                  min={0}
                  value={draft.vpPrice}
                  onChange={(e) => set({ vpPrice: Math.max(0, Number(e.target.value) || 0) })}
                  className="h-8"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Stack limit (max 5)</Label>
                <Input
                  type="number"
                  min={1}
                  max={POWERUP_MAX_STACK}
                  disabled={draft.effect === 'trail'}
                  value={draft.stackLimit}
                  onChange={(e) => set({ stackLimit: Math.min(POWERUP_MAX_STACK, Math.max(1, Number(e.target.value) || 1)) })}
                  className="h-8"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Rarity</Label>
                <Select value={draft.rarity} onValueChange={(v) => set({ rarity: v as PowerupDef['rarity'] })}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POWERUP_RARITIES.map((r) => (
                      <SelectItem key={r} value={r} className="capitalize">
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {draft.effect === 'buff' && (
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Starts</Label>
                  <Select value={draft.activation} onValueChange={(v) => set({ activation: v as PowerupDef['activation'] })}>
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="round_start">With the round (automatic)</SelectItem>
                      <SelectItem value="manual">When the player presses it</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-md border border-slate-700/50 p-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Listed in the shop</Label>
                <Switch checked={draft.listedInShop} onCheckedChange={(v) => set({ listedInShop: v })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Listed from</Label>
                  <Input
                    type="datetime-local"
                    value={toLocalInput(draft.listFrom)}
                    onChange={(e) => set({ listFrom: fromLocalInput(e.target.value) })}
                    className="h-8"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Listed until</Label>
                  <Input
                    type="datetime-local"
                    value={toLocalInput(draft.listUntil)}
                    onChange={(e) => set({ listUntil: fromLocalInput(e.target.value) })}
                    className="h-8"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-500">Leave the dates empty to list or unlist it right away.</p>
            </div>

            <div className="flex gap-2">
              <Button disabled={saving} onClick={() => void save(clampPowerupDef(draft))}>
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
              </Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
