'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ImageUploadField } from '@/components/ui/image-upload-field';
import { BundleCard } from '@/components/bundle-card';
import {
  adminBundlePickList,
  adminDeleteBundle,
  adminSaveBundle,
  type BundleDto,
  type BundlePickRow,
} from '@/lib/bundle-actions';
import { adminListBundles } from '@/lib/reads';
import { bundleSavings, DEFAULT_BUNDLE_DISCOUNT_PCT, suggestBundlePrice } from '@/lib/bundles';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface Draft {
  id: string | null;
  name: string;
  description: string;
  imageUrl: string;
  itemIds: string[];
  powerupSlugs: string[];
  vpPrice: number;
  priceTouched: boolean;
  discountPct: number;
  isAvailable: boolean;
  sortOrder: number;
  listFrom: string;
  listUntil: string;
}

const EMPTY: Draft = {
  id: null,
  name: '',
  description: '',
  imageUrl: '',
  itemIds: [],
  powerupSlugs: [],
  vpPrice: 0,
  priceTouched: false,
  discountPct: DEFAULT_BUNDLE_DISCOUNT_PCT,
  isAvailable: false,
  sortOrder: 0,
  listFrom: '',
  listUntil: '',
};

const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : '');

/** Admin: build shop bundles from items, powers and trails with an auto-suggested price. */
export function AdminBundlesPanel() {
  const { toast } = useToast();
  const [bundles, setBundles] = useState<BundleDto[]>([]);
  const [picks, setPicks] = useState<BundlePickRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const [b, p] = await Promise.all([adminListBundles(), adminBundlePickList()]);
    setBundles(b);
    setPicks(p);
  }, []);

  useEffect(() => {
    void reload().catch(() => toast({ title: 'Could not load bundles', variant: 'destructive' }));
  }, [reload, toast]);

  const chosen = useMemo(() => {
    if (!draft) return [];
    return picks.filter((p) => (p.kind === 'item' ? draft.itemIds.includes(p.key) : draft.powerupSlugs.includes(p.key)));
  }, [draft, picks]);
  const total = chosen.reduce((s, p) => s + p.vpPrice, 0);
  const suggested = suggestBundlePrice(total, draft?.discountPct ?? DEFAULT_BUNDLE_DISCOUNT_PCT);

  // Until the admin types a price, the price follows the suggestion.
  const price = draft ? (draft.priceTouched ? draft.vpPrice : suggested) : 0;

  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return picks.filter((p) => {
      const hay = `${p.name} ${p.category}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [picks, filter]);

  const toggle = (row: BundlePickRow) =>
    setDraft((d) => {
      if (!d) return d;
      const key = row.kind === 'item' ? 'itemIds' : 'powerupSlugs';
      const has = d[key].includes(row.key);
      return { ...d, [key]: has ? d[key].filter((x) => x !== row.key) : [...d[key], row.key] };
    });

  const edit = (b: BundleDto) =>
    setDraft({
      id: b.id,
      name: b.name,
      description: b.description,
      imageUrl: b.imageUrl ?? '',
      itemIds: b.parts.filter((p) => p.kind === 'item').map((p) => p.key),
      powerupSlugs: b.parts.filter((p) => p.kind === 'power').map((p) => p.key),
      vpPrice: b.vpPrice,
      priceTouched: true,
      discountPct: DEFAULT_BUNDLE_DISCOUNT_PCT,
      isAvailable: b.isAvailable,
      sortOrder: b.sortOrder,
      listFrom: toLocal(b.listFrom),
      listUntil: toLocal(b.listUntil),
    });

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const res = await adminSaveBundle(draft.id, {
        name: draft.name,
        description: draft.description,
        imageUrl: draft.imageUrl || null,
        vpPrice: price,
        itemIds: draft.itemIds,
        powerupSlugs: draft.powerupSlugs,
        isAvailable: draft.isAvailable,
        sortOrder: draft.sortOrder,
        listFrom: draft.listFrom ? new Date(draft.listFrom).toISOString() : null,
        listUntil: draft.listUntil ? new Date(draft.listUntil).toISOString() : null,
      });
      if (!res.ok) {
        toast({ title: res.error, variant: 'destructive' });
        return;
      }
      toast({ title: draft.id ? 'Bundle saved' : 'Bundle created' });
      setDraft(null);
      await reload();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Could not save', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b: BundleDto) => {
    if (!await confirmDialog(`Delete the bundle "${b.name}"? Players keep what they already bought.`)) return;
    await adminDeleteBundle(b.id);
    await reload();
  };

  const previewParts = chosen.map((p) => ({
    kind: p.kind,
    key: p.key,
    name: p.name,
    imageUrl: p.imageUrl,
    vpPrice: p.vpPrice,
    category: p.category,
  }));
  const save$ = bundleSavings(total, price);

  return (
    <Card className="bg-slate-900/60 border-slate-700/40">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black">Bundles</h3>
            <p className="text-xs text-slate-400">
              Sell several items, powers and trails together at one price, with your own picture.
            </p>
          </div>
          {!draft && (
            <Button size="sm" onClick={() => setDraft({ ...EMPTY })}>
              <Plus className="mr-1 h-4 w-4" /> New bundle
            </Button>
          )}
        </div>

        {!draft && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {bundles.length === 0 && <p className="text-sm text-slate-500">No bundles yet.</p>}
            {bundles.map((b) => (
              <div key={b.id} className="space-y-2">
                <BundleCard bundle={b} preview />
                <div className="flex items-center gap-2">
                  <Badge className={cn('text-[10px]', b.isAvailable ? 'bg-emerald-600' : 'bg-slate-600')}>
                    {b.isAvailable ? 'Listed' : 'Hidden'}
                  </Badge>
                  <span className="text-[11px] text-slate-500">{b.purchaseCount} sold</span>
                  <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => edit(b)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-red-400" onClick={() => void remove(b)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {draft && (
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Name</Label>
                  <Input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="Frozen Xmas Bundle"
                  />
                </div>
                <div>
                  <Label>Sort order (low first)</Label>
                  <Input
                    type="number"
                    value={draft.sortOrder}
                    onChange={(e) => setDraft({ ...draft, sortOrder: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>
              <Textarea
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="A short line about the bundle"
                rows={2}
              />
              <ImageUploadField
                label="Bundle picture (upload PNG or JPG, or paste a link)"
                value={draft.imageUrl}
                onChange={(url) => setDraft({ ...draft, imageUrl: url })}
                kind="misc"
              />

              <div>
                <Label>Pick what is inside ({chosen.length} chosen)</Label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <Input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Search items, trails, powers"
                    className="pl-8"
                  />
                </div>
                <div className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-700/40 bg-slate-950/40 p-1">
                  {shown.map((p) => {
                    const on = p.kind === 'item' ? draft.itemIds.includes(p.key) : draft.powerupSlugs.includes(p.key);
                    return (
                      <button
                        key={`${p.kind}:${p.key}`}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(p)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                          on ? 'bg-primary/20 text-primary' : 'text-slate-300 hover:bg-slate-800/70'
                        )}
                      >
                        <span className={cn('h-3.5 w-3.5 rounded border', on ? 'border-primary bg-primary' : 'border-slate-600')} />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        <span className="text-[10px] uppercase text-slate-500">{p.category}</span>
                        <span className="tabular-nums text-yellow-400">{p.vpPrice} VP</span>
                      </button>
                    );
                  })}
                  {shown.length === 0 && <p className="p-3 text-xs text-slate-500">Nothing matches.</p>}
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border border-slate-700/40 bg-slate-950/40 p-3 sm:grid-cols-4">
                <div>
                  <Label className="text-[11px]">Items total</Label>
                  <p className="text-lg font-black tabular-nums">{total} VP</p>
                </div>
                <div>
                  <Label className="text-[11px]">Discount %</Label>
                  <Input
                    type="number"
                    min={0}
                    max={90}
                    value={draft.discountPct}
                    onChange={(e) =>
                      setDraft({ ...draft, discountPct: Number(e.target.value) || 0, priceTouched: false })
                    }
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Suggested</Label>
                  <p className="text-lg font-black tabular-nums text-emerald-400">{suggested} VP</p>
                </div>
                <div>
                  <Label className="text-[11px]">Bundle price (VP)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={price}
                    onChange={(e) => setDraft({ ...draft, vpPrice: Number(e.target.value) || 0, priceTouched: true })}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={draft.isAvailable} onCheckedChange={(v) => setDraft({ ...draft, isAvailable: v })} />
                  Listed in the shop
                </label>
                <div>
                  <Label className="text-[11px]">On sale from (optional)</Label>
                  <Input
                    type="datetime-local"
                    value={draft.listFrom}
                    onChange={(e) => setDraft({ ...draft, listFrom: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Until (optional)</Label>
                  <Input
                    type="datetime-local"
                    value={draft.listUntil}
                    onChange={(e) => setDraft({ ...draft, listUntil: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <Button onClick={() => void save()} disabled={busy}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {draft.id ? 'Save bundle' : 'Create bundle'}
                </Button>
                <Button variant="outline" onClick={() => setDraft(null)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Shop preview</p>
              <BundleCard
                preview
                bundle={{
                  name: draft.name,
                  description: draft.description,
                  imageUrl: draft.imageUrl || null,
                  vpPrice: price,
                  parts: previewParts,
                  value: total,
                  owned: [],
                }}
              />
              {total > 0 && (
                <p className="text-xs text-slate-400">
                  Players save {save$.vp} VP ({save$.pct}%).
                </p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
