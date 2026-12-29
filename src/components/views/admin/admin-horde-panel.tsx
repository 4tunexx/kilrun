'use client';

import { useEffect, useState } from 'react';
import { BOSSES, BOSS_ATTACKS, type BossAttack } from '@shared/horde-bosses';
import { HORDE_PLACES, LEVELS_PER_PLACE } from '@shared/horde-levels';
import { listCloudMaps } from '@/lib/game-map-actions';
import {
  BOSS_NUMBER_LIMITS,
  DEFAULT_HORDE_RULES,
  HORDE_RULE_LIMITS,
  MONSTER_NUMBER_LIMITS,
  MAX_BOSS_SKINS,
  bossByNumber,
  emptyHordeConfig,
  type BossSettings,
  type HordeConfig,
  type HordeRules,
  type MonsterTuning,
} from '@shared/horde-config';
import { MONSTER_STATS, type MonsterKind } from '@shared/horde-waves';
import { BOSS_POSES } from '@/components/game/entities/boss-poses';
import { saveHordeConfig } from '@/lib/horde-config-actions';
import { getHordeConfig, listHordeSkins } from '@/lib/reads';
import { disposeWornShots, renderWornShot } from '@/components/game/editor/skin-thumbs';
import type { HordeSkin } from '@/lib/horde-skins';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';

const FIELD = 'w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted-foreground';

const ABILITIES: Record<BossAttack, string> = {
  slam: 'Ground slam',
  charge: 'Charge',
  summon: 'Calls help',
  storm: 'Fireball storm',
  acid: 'Acid spit',
  fissure: 'Fire fissure',
  leap: 'Roar and leap',
};

const RULE_LABELS: Record<keyof HordeRules, string> = {
  bossEvery: 'Boss every N waves (0 = map setting)',
  introSeconds: 'Introduction seconds (0 = none)',
  bossCrowd: 'Humanoids joining the boss (1 = a full wave)',
  slamRadius: 'Slam / leap radius',
  fireRadius: 'Fireball radius',
  acidRadius: 'Acid radius',
  summonCount: 'Enemies per call for help',
  roarSeconds: 'Roar warning seconds',
  huntSeconds: 'Seconds hunting one player',
};

const BOSS_NUMBERS = [
  ['hp', 'Health ×'],
  ['damage', 'Damage ×'],
  ['pace', 'Pause between moves × (lower = busier)'],
  ['fireballs', 'Fireballs per storm'],
  ['size', 'Body size ×'],
  ['spikes', 'Head spikes'],
] as const;

const KIND_LABELS: Record<MonsterKind, string> = {
  basic: 'Grunt', fast: 'Runner', runt: 'Runt', brute: 'Brute', giant: 'Giant', boss: 'Boss (base)',
};
const STAT_LABELS = { hp: 'Health', speed: 'Speed', damage: 'Damage', size: 'Size' } as const;

function NumberField({ value, limit, onChange }: {
  value: number;
  limit: readonly [number, number, boolean];
  onChange: (v: number) => void;
}) {
  return (
    <input
      type="number"
      className={FIELD}
      min={limit[0]}
      max={limit[1]}
      step={limit[2] ? 1 : 0.05}
      value={Number.isNaN(value) ? '' : Math.round(value * 100) / 100}
      onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
    />
  );
}

/** Shop skins as pictures; click to dress or undress the boss. */
function SkinPicker({ worn, onChange }: { worn: string[]; onChange: (ids: string[]) => void }) {
  const [skins, setSkins] = useState<HordeSkin[] | null>(null);
  const [shots, setShots] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    let live = true;
    void listHordeSkins()
      .then(async (list) => {
        if (!live) return;
        setSkins(list);
        for (const skin of list) {
          const shot = await renderWornShot(skin.attachments, 'full', 160).catch(() => '');
          if (!live) return;
          setShots((s) => ({ ...s, [skin.id]: shot }));
        }
      })
      .catch(() => live && setSkins([]));
    return () => {
      live = false;
      disposeWornShots();
    };
  }, []);

  if (!skins) return <p className="text-xs text-muted-foreground">Loading skins…</p>;
  const shown = skins.filter((s) => s.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="space-y-2">
      <input className={FIELD} placeholder="Search skins" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="grid max-h-72 grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2 overflow-y-auto">
        {shown.map((skin) => {
          const on = worn.includes(skin.id);
          return (
            <button
              key={skin.id}
              type="button"
              aria-pressed={on}
              disabled={!on && worn.length >= MAX_BOSS_SKINS}
              onClick={() => onChange(on ? worn.filter((id) => id !== skin.id) : [...worn, skin.id])}
              className={`rounded-md border-2 p-1 text-center disabled:opacity-40 ${on ? 'border-primary bg-primary/10' : 'border-transparent hover:border-border'}`}
            >
              {shots[skin.id] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shots[skin.id]} alt="" className="aspect-square w-full rounded" />
              ) : (
                <div className="aspect-square w-full animate-pulse rounded bg-muted" />
              )}
              <span className="mt-1 block truncate text-xs">{skin.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AdminHordePanel() {
  const [maps, setMaps] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    void listCloudMaps('horde').then(setMaps).catch(() => {});
  }, []);
  const { toast } = useToast();
  const [config, setConfig] = useState<HordeConfig | null>(null);
  const [number, setNumber] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getHordeConfig()
      .then(setConfig)
      .catch(() => toast({ title: 'Could not load Horde settings', variant: 'destructive' }));
  }, [toast]);

  if (!config) return <p className="text-sm text-muted-foreground">Loading Horde settings…</p>;

  const change = (next: HordeConfig) => {
    setConfig(next);
    setDirty(true);
  };
  const boss = bossByNumber(config, number);
  const edited = Boolean(config.bosses[number]);
  const setBoss = (patch: Partial<BossSettings>) =>
    change({ ...config, bosses: { ...config.bosses, [number]: { ...config.bosses[number], ...patch } } });
  const resetBoss = () => {
    const bosses = { ...config.bosses };
    delete bosses[number];
    change({ ...config, bosses });
  };
  const setStat = (kind: MonsterKind, stat: keyof MonsterTuning, v: number) =>
    change({ ...config, monsters: { ...config.monsters, [kind]: { ...config.monsters[kind], [stat]: v } } });

  const save = async () => {
    setSaving(true);
    try {
      setConfig(await saveHordeConfig(config));
      setDirty(false);
      toast({ title: 'Horde settings saved', description: 'Matches use them from their next wave.' });
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const setPlace = (id: string, patch: { name?: string; mapId?: string }) =>
    change({ ...config, places: { ...config.places, [id]: { ...config.places[id], ...patch } } });

  return (
    <div className="space-y-4" data-testid="admin-horde">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Bosses, their abilities and enemy strength. Saved changes apply from the next wave.</p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => window.confirm('Put every Horde setting and boss back to the built-in values?') && change(emptyHordeConfig())}
          >
            Reset everything
          </Button>
          <Button onClick={save} disabled={!dirty || saving}>
            {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Places</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Five levels are fought in each place, in this order. Pick one of your own published Horde maps to replace the built-in one.
          </p>
          {HORDE_PLACES.map((place, i) => (
            <div key={place.id} className="grid items-center gap-2 sm:grid-cols-[120px_1fr_1fr]">
              <span className="text-sm text-muted-foreground">
                Levels {i * LEVELS_PER_PLACE + 1}–{(i + 1) * LEVELS_PER_PLACE}
              </span>
              <input className={FIELD} maxLength={32} aria-label={`${place.name} name`} value={config.places[place.id]?.name ?? place.name} onChange={(e) => setPlace(place.id, { name: e.target.value })} />
              <select className={FIELD} aria-label={`${place.name} map`} value={config.places[place.id]?.mapId ?? ''} onChange={(e) => setPlace(place.id, { mapId: e.target.value })}>
                <option value="">Built-in map</option>
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bosses</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <div className="max-h-[640px] space-y-1 overflow-y-auto pr-1">
            {BOSSES.map((_, i) => {
              const row = bossByNumber(config, i + 1);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setNumber(i + 1)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${number === i + 1 ? 'bg-primary/20 font-semibold' : 'hover:bg-muted'}`}
                >
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: `#${row.color.toString(16).padStart(6, '0')}` }} />
                  <span className="w-6 text-xs text-muted-foreground">{i + 1}</span>
                  <span className="truncate">{row.name}</span>
                  {config.bosses[i + 1] && <span className="ml-auto text-xs text-amber-400">edited</span>}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className={LABEL}>Name</span>
                <input className={FIELD} maxLength={32} value={config.bosses[number]?.name ?? boss.name} onChange={(e) => setBoss({ name: e.target.value })} />
              </label>
              <label>
                <span className={LABEL}>Title</span>
                <input className={FIELD} maxLength={48} value={config.bosses[number]?.title ?? boss.title} onChange={(e) => setBoss({ title: e.target.value })} />
              </label>
            </div>
            <label className="block">
              <span className={LABEL}>Story under the name</span>
              <input className={FIELD} maxLength={140} value={config.bosses[number]?.story ?? boss.story} onChange={(e) => setBoss({ story: e.target.value })} />
            </label>

            <div>
              <span className={LABEL}>Abilities</span>
              <div className="flex flex-wrap gap-2">
                {BOSS_ATTACKS.map((a) => (
                  <Button
                    key={a}
                    size="sm"
                    variant={boss.attacks.includes(a) ? 'default' : 'outline'}
                    aria-pressed={boss.attacks.includes(a)}
                    onClick={() => setBoss({ attacks: boss.attacks.includes(a) ? boss.attacks.filter((x) => x !== a) : [...boss.attacks, a] })}
                  >
                    {ABILITIES[a]}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <span className={LABEL}>
                Wears monster parts and shop skins (up to {MAX_BOSS_SKINS}; {boss.skins.length} picked). A dressed boss shows the skins instead of its colour and spikes.
              </span>
              <SkinPicker worn={boss.skins} onChange={(skins) => setBoss({ skins })} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {BOSS_NUMBERS.map(([key, label]) => (
                <label key={key}>
                  <span className={LABEL}>{label}</span>
                  <NumberField value={boss[key]} limit={BOSS_NUMBER_LIMITS[key]} onChange={(v) => setBoss({ [key]: v })} />
                </label>
              ))}
              <label>
                <span className={LABEL}>Colour</span>
                <input
                  type="color"
                  className={`${FIELD} h-9 p-1`}
                  value={`#${boss.color.toString(16).padStart(6, '0')}`}
                  onChange={(e) => setBoss({ color: parseInt(e.target.value.slice(1), 16) })}
                />
              </label>
              <label>
                <span className={LABEL}>Introduction pose</span>
                <select className={FIELD} value={boss.pose} onChange={(e) => setBoss({ pose: Number(e.target.value) })}>
                  <option value={-1}>none (just stands)</option>
                  {BOSS_POSES.map((p, i) => (
                    <option key={p.name} value={i}>{p.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block">
              <span className={LABEL}>Own 3D model (.glb address; empty = standard body with the colour and spikes above)</span>
              <input className={FIELD} maxLength={500} placeholder="/game/models/my-boss.glb" value={boss.modelUrl} onChange={(e) => setBoss({ modelUrl: e.target.value })} />
            </label>
            <Button variant="outline" size="sm" disabled={!edited} onClick={resetBoss}>
              Reset boss {number} to built-in
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rules and ability strength</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(Object.keys(DEFAULT_HORDE_RULES) as (keyof HordeRules)[]).map((key) => (
            <label key={key}>
              <span className={LABEL}>{RULE_LABELS[key]}</span>
              <NumberField value={config.rules[key]} limit={HORDE_RULE_LIMITS[key]} onChange={(v) => change({ ...config, rules: { ...config.rules, [key]: v } })} />
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Enemies (wave 1 numbers; later waves grow from these)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1">Kind</th>
                {Object.values(STAT_LABELS).map((l) => (
                  <th key={l} className="py-1">{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(KIND_LABELS) as MonsterKind[]).map((kind) => (
                <tr key={kind}>
                  <td className="py-1 pr-2 font-medium">{KIND_LABELS[kind]}</td>
                  {(Object.keys(STAT_LABELS) as (keyof typeof STAT_LABELS)[]).map((stat) => (
                    <td key={stat} className="py-1 pr-2">
                      <NumberField
                        value={config.monsters[kind]?.[stat] ?? MONSTER_STATS[kind][stat]}
                        limit={MONSTER_NUMBER_LIMITS[stat]}
                        onChange={(v) => setStat(kind, stat, v)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
