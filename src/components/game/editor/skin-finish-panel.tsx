'use client';

/** One finish for every player skin in the game. Shown in the admin panel and in the Skin Editor. */
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { loadSkinFinish, saveSkinFinish } from '@/lib/skin-finish-client';
import { DEFAULT_SKIN_FINISH, getSkinFinish, setSkinFinish, SKIN_FINISHES, type SkinFinish } from '../renderer/skin-finish';
import { Slider } from './look-controls';
import { outfitAttachments, SKIN_OUTFITS } from './skin-outfits';
import { disposeWornShots, renderWornShot } from './skin-thumbs';

const SAMPLES = ['cyber', 'knight', 'wizard', 'pirate'].map((id) => SKIN_OUTFITS.find((o) => o.id === id)!);

/** A few whole looks in the finish being chosen. */
function SamplePictures({ finish }: { finish: SkinFinish }) {
  const [shots, setShots] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(async () => {
      for (const [i, outfit] of SAMPLES.entries()) {
        const shot = await renderWornShot(outfitAttachments(outfit), 'full', 260).catch(() => '');
        if (!live) return;
        setShots((all) => SAMPLES.map((_, k) => (k === i ? shot : (all[k] ?? ''))));
      }
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [finish]);
  useEffect(() => () => disposeWornShots(), []);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {SAMPLES.map((o, i) =>
        shots[i] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={o.id} src={shots[i]} alt={`${o.name} in this finish`} className="aspect-square w-full rounded-lg object-cover" />
        ) : (
          <div key={o.id} className="aspect-square animate-pulse rounded-lg bg-white/5" />
        )
      )}
    </div>
  );
}

export function SkinFinishPanel({ pictures = false }: { pictures?: boolean }) {
  const { toast } = useToast();
  const [value, setValue] = useState<SkinFinish>(getSkinFinish);
  const [saving, setSaving] = useState(false);
  const saved = useRef(value);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let live = true;
    void loadSkinFinish().then((f) => {
      if (!live || !f) return;
      saved.current = f;
      setValue(f);
    });
    // Leaving without saving puts the saved look back.
    return () => {
      live = false;
      setSkinFinish(saved.current);
    };
  }, []);

  const set = (part: Partial<SkinFinish>) => {
    const next = { ...value, ...part };
    setValue(next);
    setSkinFinish(next);
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      saved.current = await saveSkinFinish(value);
      setDirty(false);
      toast({ title: 'Skin finish saved for every player', description: 'Players see it the next time they open the game.' });
    } catch (err) {
      toast({ title: 'Could not save', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const own = value.finish === 'own';
  return (
    <section className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-white" aria-label="Finish of all player skins">
      <div>
        <h3 className="text-xs font-bold text-white/90">Finish of all player skins</h3>
        <p className="mt-0.5 text-[11px] text-white/50">Applies to every player and every skin already in the shop. Weapons keep their own.</p>
      </div>
      {pictures && <SamplePictures finish={value} />}
      <div className="grid grid-cols-3 gap-1.5">
        {SKIN_FINISHES.map((f) => (
          <button
            key={f.id}
            type="button"
            title={f.hint}
            aria-pressed={value.finish === f.id}
            onClick={() => set({ finish: f.id })}
            className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold ${value.finish === f.id ? 'border-amber-400/70 bg-amber-500/20 text-amber-100' : 'border-white/10 text-white/65 hover:bg-white/10'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-white/50">{SKIN_FINISHES.find((f) => f.id === value.finish)!.hint}.</p>
      {!own && <Slider label="Strength" min={0} max={1} step={0.05} value={value.strength} onChange={(strength) => set({ strength })} />}
      <Slider label="Shine" min={0} max={2} step={0.05} value={value.shine} onChange={(shine) => set({ shine })} />
      <Slider label="Edge light" min={0} max={1} step={0.05} value={value.edge} onChange={(edge) => set({ edge })} />
      {!own && (
        <label className="flex items-center gap-2 text-[11px] text-white/70">
          <input type="checkbox" checked={value.keepMetal} onChange={(e) => set({ keepMetal: e.target.checked })} className="accent-amber-400" />
          Metal parts stay metal
        </label>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => set(DEFAULT_SKIN_FINISH)} className="rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-white/70 hover:bg-white/10">
          Reset
        </button>
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void save()}
          className="flex-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-black hover:bg-amber-400 disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save for all players'}
        </button>
      </div>
    </section>
  );
}
