'use client';

import { confirmDialog } from '@/components/ui/ask-dialog';
import { useCallback, useEffect, useState } from 'react';
import { Gift, Loader2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ImageUploadField } from '@/components/ui/image-upload-field';
import { BoosterTile, EmoteBadge, HighlightedBubble } from '@/components/booster-ui';
import {
  adminAddStarterBoostersEmotes,
  adminDeleteBoosterEmoteItem,
  adminGrantBoosterEmote,
  adminSaveBoosterEmoteItem,
  type AdminBoosterEmoteRow,
} from '@/lib/booster-actions';
import { adminListBoosterEmoteItems } from '@/lib/reads';
import {
  BOOSTER_KINDS,
  BOOSTER_KIND_META,
  DEFAULT_EMOTE_CONFIG,
  DEFAULT_HIGHLIGHT_STYLE,
  EMOTE_ANIMATIONS,
  HIGHLIGHT_EFFECTS,
  LOTTIE_EMOTES,
  describeBooster,
  sanitizeBoosterConfig,
  sanitizeEmoteConfig,
  type BoosterConfig,
  type BoosterKind,
  type EmoteConfig,
} from '@/lib/boosters';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface Draft {
  id?: string;
  kind: 'booster' | 'emote';
  name: string;
  sku: string;
  vpPrice: number;
  isAvailable: boolean;
  booster: BoosterConfig;
  emote: EmoteConfig;
}

const NEW_BOOSTER: BoosterConfig = {
  kind: 'xp',
  durationMinutes: 60,
  multiplier: 1.5,
  style: { ...DEFAULT_HIGHLIGHT_STYLE },
};

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Label className="text-[11px]">{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-10 cursor-pointer rounded border border-slate-700 bg-transparent"
          aria-label={label}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-9 font-mono text-xs" />
      </div>
    </div>
  );
}

/** Admin: boosters (XP, VP, missions, chat highlight, spotlight) and emotes. */
export function AdminBoostersPanel() {
  const { toast } = useToast();
  const [rows, setRows] = useState<AdminBoosterEmoteRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [grantTo, setGrantTo] = useState('');

  const reload = useCallback(async () => {
    setRows(await adminListBoosterEmoteItems());
  }, []);
  useEffect(() => {
    void reload().catch(() => toast({ title: 'Could not load boosters', variant: 'destructive' }));
  }, [reload, toast]);

  const newBooster = () =>
    setDraft({ kind: 'booster', name: '', sku: '', vpPrice: 150, isAvailable: false, booster: { ...NEW_BOOSTER }, emote: DEFAULT_EMOTE_CONFIG });
  const newEmote = () =>
    setDraft({ kind: 'emote', name: '', sku: '', vpPrice: 60, isAvailable: false, booster: { ...NEW_BOOSTER }, emote: { ...DEFAULT_EMOTE_CONFIG } });

  const edit = (r: AdminBoosterEmoteRow) =>
    setDraft({
      id: r.id,
      kind: r.kind,
      name: r.name,
      sku: r.sku,
      vpPrice: r.vpPrice,
      isAvailable: r.isAvailable,
      booster: r.kind === 'booster' ? (r.config as BoosterConfig) : { ...NEW_BOOSTER },
      emote: r.kind === 'emote' ? (r.config as EmoteConfig) : { ...DEFAULT_EMOTE_CONFIG },
    });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : 'Something went wrong', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!draft) return;
      const res = await adminSaveBoosterEmoteItem({
        id: draft.id,
        kind: draft.kind,
        name: draft.name,
        sku: draft.sku,
        vpPrice: draft.vpPrice,
        isAvailable: draft.isAvailable,
        config: draft.kind === 'booster' ? draft.booster : draft.emote,
      });
      if (!res.ok) {
        toast({ title: res.error, variant: 'destructive' });
        return;
      }
      toast({ title: 'Saved' });
      setDraft(null);
      await reload();
    });

  const setBooster = (patch: Partial<BoosterConfig>) =>
    setDraft((d) => (d ? { ...d, booster: { ...d.booster, ...patch } } : d));
  const setStyle = (patch: Partial<BoosterConfig['style']>) =>
    setDraft((d) => (d ? { ...d, booster: { ...d.booster, style: { ...d.booster.style, ...patch } } } : d));
  const setEmote = (patch: Partial<EmoteConfig>) =>
    setDraft((d) => (d ? { ...d, emote: { ...d.emote, ...patch } } : d));

  const boosters = rows.filter((r) => r.kind === 'booster');
  const emotes = rows.filter((r) => r.kind === 'emote');
  const liveBooster = draft ? sanitizeBoosterConfig(draft.booster) : null;
  const liveEmote = draft ? sanitizeEmoteConfig(draft.emote) : null;
  const meta = draft ? BOOSTER_KIND_META[draft.booster.kind] : null;

  return (
    <Card className="bg-slate-900/60 border-slate-700/40">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-lg font-black">
              <Sparkles className="h-5 w-5 text-emerald-400" /> Boosters &amp; Emotes
            </h3>
            <p className="text-xs text-slate-400">
              Boosters run on a timer once a player uses them. Emotes are stickers for chat and the profile.
              New items start hidden; switch &quot;Listed in the shop&quot; on when ready.
            </p>
          </div>
          {!draft && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await adminAddStarterBoostersEmotes();
                    toast({ title: r.added ? `Added ${r.added} starter items (hidden)` : 'Starters are already there' });
                    await reload();
                  })
                }
              >
                Add starter set
              </Button>
              <Button size="sm" onClick={newBooster}>
                <Plus className="mr-1 h-4 w-4" /> Booster
              </Button>
              <Button size="sm" onClick={newEmote}>
                <Plus className="mr-1 h-4 w-4" /> Emote
              </Button>
            </div>
          )}
        </div>

        {!draft && (
          <>
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-slate-400" />
              <Input
                value={grantTo}
                onChange={(e) => setGrantTo(e.target.value)}
                placeholder="Player name to give an item to (then press Give on an item)"
                className="h-8 max-w-sm text-xs"
              />
            </div>
            {[
              { title: 'Boosters', list: boosters },
              { title: 'Emotes', list: emotes },
            ].map((sec) => (
              <section key={sec.title} className="space-y-2">
                <h4 className="text-sm font-bold text-slate-200">{sec.title}</h4>
                {sec.list.length === 0 && (
                  <p className="text-xs text-slate-500">None yet. Use &quot;Add starter set&quot; or create one.</p>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {sec.list.map((r) => (
                    <div key={r.id} className="overflow-hidden rounded-lg border border-slate-700/40 bg-slate-950/40">
                      {r.kind === 'booster' ? (
                        <BoosterTile config={r.config as BoosterConfig} imageUrl={r.imageUrl} />
                      ) : (
                        <div className="flex h-16 items-center justify-center bg-slate-950">
                          <EmoteBadge config={r.config as EmoteConfig} size={44} />
                        </div>
                      )}
                      <div className="space-y-1.5 p-2">
                        <p className="truncate text-sm font-semibold">{r.name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {r.kind === 'booster'
                            ? describeBooster(r.config as BoosterConfig)
                            : `:${r.sku}:`}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Badge className={cn('text-[10px]', r.isAvailable ? 'bg-emerald-600' : 'bg-slate-600')}>
                            {r.isAvailable ? 'Listed' : 'Hidden'}
                          </Badge>
                          <span className="text-[11px] text-yellow-400">{r.vpPrice} VP</span>
                          <span className="ml-auto text-[10px] text-slate-500">{r.purchaseCount} sold</span>
                        </div>
                        <div className="flex gap-1">
                          <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={() => edit(r)}>
                            <Pencil className="mr-1 h-3 w-3" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={busy || !grantTo.trim()}
                            title="Give one to the player named above"
                            onClick={() =>
                              void run(async () => {
                                const g = await adminGrantBoosterEmote(grantTo, r.id);
                                toast(g.ok ? { title: `Gave ${r.name} to ${g.username}` } : { title: g.error, variant: 'destructive' });
                              })
                            }
                          >
                            Give
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-red-400"
                            onClick={() =>
                              void run(async () => {
                                if (!await confirmDialog(`Delete ${r.name}? Players keep copies they already own.`)) return;
                                await adminDeleteBoosterEmoteItem(r.id);
                                await reload();
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}

        {draft && (
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="space-y-3">
              <h4 className="font-bold">{draft.id ? 'Edit' : 'New'} {draft.kind}</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Label>Name</Label>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                </div>
                <div>
                  <Label>Price (VP)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={draft.vpPrice}
                    onChange={(e) => setDraft({ ...draft, vpPrice: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>
              {draft.kind === 'emote' && !draft.id && (
                <div>
                  <Label>Chat shortcode (letters, numbers, _) — players type :code:</Label>
                  <Input
                    value={draft.sku}
                    placeholder="emote_wave"
                    onChange={(e) => setDraft({ ...draft, sku: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                  />
                </div>
              )}

              {draft.kind === 'booster' && meta && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label>Type</Label>
                      <Select value={draft.booster.kind} onValueChange={(v) => setBooster({ kind: v as BoosterKind })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {BOOSTER_KINDS.map((k) => (
                            <SelectItem key={k} value={k}>
                              {BOOSTER_KIND_META[k].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Runs for (minutes)</Label>
                      <Input
                        type="number"
                        min={1}
                        value={draft.booster.durationMinutes}
                        onChange={(e) => setBooster({ durationMinutes: Number(e.target.value) || 1 })}
                      />
                    </div>
                    {meta.hasMultiplier && (
                      <div>
                        <Label>Multiplier (1.5 = +50%)</Label>
                        <Input
                          type="number"
                          step="0.1"
                          min={meta.minMultiplier}
                          max={meta.maxMultiplier}
                          value={draft.booster.multiplier}
                          onChange={(e) => setBooster({ multiplier: Number(e.target.value) || 1.5 })}
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">{meta.description}</p>
                  {meta.hasStyle && (
                    <div className="space-y-3 rounded-lg border border-slate-700/40 bg-slate-950/40 p-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <ColorField label="Main colour" value={draft.booster.style.color} onChange={(v) => setStyle({ color: v })} />
                        <ColorField label="Second colour" value={draft.booster.style.secondary} onChange={(v) => setStyle({ secondary: v })} />
                        <ColorField label="Text colour (optional)" value={draft.booster.style.textColor} onChange={(v) => setStyle({ textColor: v })} />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <Label className="text-[11px]">Effect</Label>
                          <Select value={draft.booster.style.effect} onValueChange={(v) => setStyle({ effect: v as BoosterConfig['style']['effect'] })}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {HIGHLIGHT_EFFECTS.map((e) => (
                                <SelectItem key={e.value} value={e.value}>
                                  {e.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-[11px]">Badge emoji</Label>
                          <Input value={draft.booster.style.badge} maxLength={4} onChange={(e) => setStyle({ badge: e.target.value })} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {draft.kind === 'emote' && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label>Emoji or short text</Label>
                      <Input value={draft.emote.glyph} maxLength={8} onChange={(e) => setEmote({ glyph: e.target.value })} />
                    </div>
                    <div>
                      <Label>Animation</Label>
                      <Select value={draft.emote.animation} onValueChange={(v) => setEmote({ animation: v as EmoteConfig['animation'] })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EMOTE_ANIMATIONS.map((a) => (
                            <SelectItem key={a.value} value={a.value}>
                              {a.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Caption on the profile</Label>
                      <Input value={draft.emote.caption} maxLength={40} onChange={(e) => setEmote({ caption: e.target.value })} />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ColorField label="Tile colour" value={draft.emote.bg} onChange={(v) => setEmote({ bg: v })} />
                    <ColorField label="Tile colour 2" value={draft.emote.bg2} onChange={(v) => setEmote({ bg2: v })} />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={draft.emote.ring} onCheckedChange={(v) => setEmote({ ring: v })} /> Ring and glow
                  </label>
                  <div>
                    <Label>Animated emoji (plays instead of the emoji above)</Label>
                    <Select
                      value={LOTTIE_EMOTES.some((s) => s.config && (s.config as EmoteConfig).lottieUrl === draft.emote.lottieUrl) ? draft.emote.lottieUrl : draft.emote.lottieUrl ? '__custom' : '__none'}
                      onValueChange={(v) => {
                        if (v === '__none') setEmote({ lottieUrl: '' });
                        else if (v === '__custom') setEmote({ lottieUrl: draft.emote.lottieUrl || '/emoji/' });
                        else {
                          const hit = LOTTIE_EMOTES.find((s) => (s.config as EmoteConfig).lottieUrl === v);
                          setEmote({ lottieUrl: v, glyph: (hit?.config as EmoteConfig | undefined)?.glyph ?? draft.emote.glyph, animation: 'none' });
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">None (use the emoji or artwork)</SelectItem>
                        {LOTTIE_EMOTES.map((s) => {
                          const c = s.config as EmoteConfig;
                          return (
                            <SelectItem key={s.sku} value={c.lottieUrl}>
                              {c.glyph} {s.name}
                            </SelectItem>
                          );
                        })}
                        <SelectItem value="__custom">Custom file or link…</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Custom Lottie file (.json, /emoji/… or /uploads/… or https link)</Label>
                    <Input
                      value={draft.emote.lottieUrl}
                      maxLength={300}
                      placeholder="/emoji/joy.json"
                      onChange={(e) => setEmote({ lottieUrl: e.target.value })}
                    />
                  </div>
                  <ImageUploadField
                    label="Artwork instead of an emoji (PNG, JPG or GIF)"
                    value={draft.emote.imageUrl}
                    onChange={(url) => setEmote({ imageUrl: url })}
                    kind="icon"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 text-sm">
                <Switch checked={draft.isAvailable} onCheckedChange={(v) => setDraft({ ...draft, isAvailable: v })} />
                Listed in the shop
              </label>
              <div className="flex gap-2">
                <Button onClick={() => void save()} disabled={busy}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save
                </Button>
                <Button variant="outline" onClick={() => setDraft(null)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Live preview</p>
              {draft.kind === 'booster' && liveBooster && (
                <>
                  <div className="overflow-hidden rounded-lg border border-slate-700/40">
                    <BoosterTile config={liveBooster} />
                  </div>
                  <p className="text-xs text-slate-300">{describeBooster(liveBooster)}</p>
                  {meta?.hasStyle && (
                    <div className="space-y-2 rounded-lg bg-slate-900/60 p-3">
                      <p className="text-[11px] text-slate-500">
                        {liveBooster.kind === 'chat_highlight' ? 'In chat' : 'On a profile card'}
                      </p>
                      <HighlightedBubble style={liveBooster.style} className="text-sm text-slate-200">
                        {liveBooster.kind === 'chat_highlight' ? 'Anyone up for a match?' : 'Your name here'}
                      </HighlightedBubble>
                    </div>
                  )}
                </>
              )}
              {draft.kind === 'emote' && liveEmote && (
                <div className="flex items-end gap-4 rounded-lg bg-slate-900/60 p-4">
                  <EmoteBadge config={liveEmote} size={84} />
                  <EmoteBadge config={liveEmote} size={44} />
                  <EmoteBadge config={liveEmote} size={28} />
                </div>
              )}
              {draft.kind === 'emote' && !liveEmote && (
                <p className="text-xs text-amber-300">Add an emoji or artwork to see the preview.</p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
