'use client';

/**
 * Sound Studio — every sound the game can make (shared/sound-events.ts plus the
 * map's custom moves): pick or upload its clip, crop it on the waveform, shape
 * it, and test play it. Account-wide, not per map.
 *
 * Previews go through the game's own sound engine with the settings on screen, so
 * what you hear here is what plays in a match.
 */
import { confirmDialog } from '@/components/ui/ask-dialog';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RefreshCw, Square, Trash2, Upload, Volume2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { useToast } from '@/hooks/use-toast';
import { SOUND_EVENTS, type SoundEventDef, type SoundEventCategory } from '@shared/sound-events';
import { defaultSoundFileUrl, packBindingForEvent, packClips } from '@shared/default-sound-pack';
import { clearProcessedAudioCache, getAudioContext, getRawBuffer, playProcessedBuffer } from '@/lib/audio-fx';
import {
  fetchSoundEntries,
  normalizeSoundEntries,
  packSoundEntries,
  playbackRate,
  playLoopedSound,
  playSound,
  skippedLeadSeconds,
  refreshSoundboard,
  setSoundPreview,
  stopLoopedSound,
  subscribeSoundPlays,
  type SoundEntry,
} from '@/components/game/effects/soundboard';
import { getCustomMoveSoundEvents } from '@/lib/custom-move-sound-events';
import { customMoveSoundKey, type CustomMoveDef } from '@shared/custom-moves';
import { absolutizeSiteAssetUrl, isKilrunEngineDesktop } from '@/lib/engine/runtime';
import { hasEngineSession, siteOrEngineFetch } from '@/lib/engine/platform-client';
import { findAudibleRange, isLoopedEvent, playbackReport, SOUND_FALLBACKS } from './sound-info';
import { Waveform } from './waveform';
import { Chip, TestBench } from './test-bench';

type StudioEntry = SoundEntry & { fileName: string };
type Patch = Partial<Record<string, number | null>>;
type Filter = 'all' | 'silent' | 'changed';

const API = '/api/admin/sound-definitions';
const ENGINE_API = '/api/engine/sounds';
const CLIPS = packClips();

const CLEAN: Patch = {
  trimStartMs: null,
  trimEndMs: null,
  lowCutHz: null,
  highCutHz: null,
  bassGain: null,
  trebleGain: null,
  noiseGateDb: null,
  fadeInMs: null,
  fadeOutMs: null,
  pitch: null,
  pitchJitter: null,
};

const clipUrl = (file: string) => absolutizeSiteAssetUrl(defaultSoundFileUrl(file)) ?? defaultSoundFileUrl(file);

/** Not what ships: a different clip, or settings someone has touched. */
function isChanged(eventKey: string, entry: StudioEntry | undefined): boolean {
  if (!entry?.fileUrl) return false;
  const pack = packBindingForEvent(eventKey);
  if (!pack || !entry.fileUrl.endsWith(defaultSoundFileUrl(pack.file))) return true;
  if (entry.volume !== 1) return true;
  return Object.keys(CLEAN).some((k) => {
    const v = (entry as unknown as Record<string, unknown>)[k];
    return v != null && v !== 0;
  });
}

function localCustomMoveEvents(moves: CustomMoveDef[] | undefined, mapName: string): SoundEventDef[] {
  const out = new Map<string, SoundEventDef>();
  for (const move of moves ?? []) {
    const key = customMoveSoundKey(move.id);
    out.set(key, {
      key,
      label: `${move.name} (${mapName})`,
      category: 'Custom Moves',
      description: 'Custom move on this map.',
    });
  }
  return [...out.values()];
}

export function SoundStudio({
  onClose,
  embedded,
  customMoves,
  mapName,
}: {
  onClose: () => void;
  embedded?: boolean;
  customMoves?: CustomMoveDef[];
  mapName?: string;
}) {
  const { toast } = useToast();
  const [sounds, setSounds] = useState<Record<string, StudioEntry>>({});
  const [remoteMoves, setRemoteMoves] = useState<SoundEventDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState('footstep');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [uploading, setUploading] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [buffer, setBuffer] = useState<{ url: string; data: AudioBuffer | null } | null>(null);
  const [playing, setPlaying] = useState<{ at: number; seconds: number; rate: number } | null>(null);
  const [looping, setLooping] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const auditionRef = useRef<AudioBufferSourceNode | null>(null);
  const soundsRef = useRef(sounds);
  soundsRef.current = sounds;

  const desktop = isKilrunEngineDesktop();
  const mapMoves = localCustomMoveEvents(customMoves, mapName?.trim() || 'This map');
  const allEvents: SoundEventDef[] = [
    ...SOUND_EVENTS,
    ...mapMoves,
    ...remoteMoves.filter((e) => !mapMoves.some((m) => m.key === e.key)),
  ];
  const selected = allEvents.find((e) => e.key === selectedKey) ?? SOUND_EVENTS[0]!;
  const bound = sounds[selectedKey]?.fileUrl ? sounds[selectedKey] : undefined;
  const pack = packBindingForEvent(selectedKey);
  const fallback = SOUND_FALLBACKS[selectedKey];
  const looped = isLoopedEvent(selectedKey);

  const load = useCallback(async () => {
    if (isKilrunEngineDesktop() && !hasEngineSession()) {
      // Not linked: still show what the game plays, just without saving.
      const entries = (await fetchSoundEntries().catch(() => null)) ?? packSoundEntries();
      setSounds(
        Object.fromEntries(
          Object.entries(entries).map(([key, e]) => [key, { ...e, fileName: packBindingForEvent(key)?.fileName ?? key }])
        )
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [res, moves] = await Promise.all([
        siteOrEngineFetch(API, ENGINE_API, { cache: 'no-store' }),
        isKilrunEngineDesktop() ? Promise.resolve([]) : getCustomMoveSoundEvents().catch(() => []),
      ]);
      const data = await res.json();
      if (!res.ok || data?.ok === false) throw new Error(data?.error || 'Failed to load sounds');
      setSounds(normalizeSoundEntries<StudioEntry>(data.sounds ?? {}));
      setRemoteMoves(data.customMoveEvents?.length ? data.customMoveEvents : moves);
    } catch (err) {
      toast({
        title: 'Failed to load sounds',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // ── Saving ──
  // Slider drags are gathered per event and written once they settle.
  const pending = useRef(new Map<string, Patch>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const send = useCallback(
    async (eventKey: string, body: Record<string, unknown>) => {
      const res = await siteOrEngineFetch(API, ENGINE_API, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventKey, ...body }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok !== true) throw new Error(data.error || 'Not saved');
    },
    []
  );

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const batch = [...pending.current];
    pending.current.clear();
    if (!batch.length) return queue.current;
    queue.current = queue.current.then(async () => {
      try {
        for (const [key, patch] of batch) await send(key, patch);
        refreshSoundboard();
        if (!pending.current.size) setSaveState('saved');
      } catch (err) {
        setSaveState('failed');
        toast({
          title: 'Sound settings not saved',
          description: err instanceof Error ? err.message : undefined,
          variant: 'destructive',
        });
      }
    });
    return queue.current;
  }, [send, toast]);

  const touched = useRef(new Set<string>());
  const edit = (patch: Patch, eventKey = selectedKey) => {
    const current = soundsRef.current[eventKey];
    if (!current?.fileUrl) return;
    const next = { ...current, ...patch } as StudioEntry;
    soundsRef.current = { ...soundsRef.current, [eventKey]: next };
    setSounds(soundsRef.current);
    // Heard immediately, in previews and in test play, even before it is saved.
    setSoundPreview(eventKey, next);
    touched.current.add(eventKey);
    pending.current.set(eventKey, { ...pending.current.get(eventKey), ...patch });
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 350);
  };

  useEffect(() => {
    const keys = touched.current;
    return () => {
      void flush().then(() => {
        for (const key of keys) setSoundPreview(key, null);
        refreshSoundboard();
      });
      stopLoopedSound('sprint_start');
      auditionRef.current?.stop();
    };
  }, [flush]);

  /** Anything that swaps the clip itself: save first, then reload from the server. */
  const replace = async (title: string, run: () => Promise<void>) => {
    try {
      await flush();
      pending.current.delete(selectedKey);
      setSoundPreview(selectedKey, null);
      await run();
      if (bound?.fileUrl) clearProcessedAudioCache(bound.fileUrl);
      refreshSoundboard();
      await load();
      toast({ title, description: selected.label });
    } catch (err) {
      toast({
        title: 'That did not work',
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      });
    }
  };

  const upload = async (file: File) => {
    setUploading(true);
    await replace('Sound uploaded', async () => {
      const form = new FormData();
      form.append('eventKey', selectedKey);
      form.append('file', file);
      form.append('volume', String(bound?.volume ?? 1));
      const res = await siteOrEngineFetch(API, ENGINE_API, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok || data?.ok !== true) throw new Error(data?.error ?? 'Upload failed');
    });
    setUploading(false);
  };

  const pickBuiltIn = (file: string) => replace('Clip changed', () => send(selectedKey, { packFile: file }));

  const remove = async () => {
    const label = pack ? 'Restore the built-in sound and settings' : 'Remove the clip';
    if (!(await confirmDialog(`${label} for “${selected.label}”?`))) return;
    void replace(pack ? 'Default restored' : 'Sound removed', async () => {
      const query = `?eventKey=${encodeURIComponent(selectedKey)}`;
      const res = await siteOrEngineFetch(API + query, ENGINE_API + query, { method: 'DELETE' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok !== true) throw new Error(data.error ?? 'Remove failed');
    });
  };

  // ── Clip, waveform and preview ──
  const url = bound?.fileUrl ?? '';
  useEffect(() => {
    if (!url) {
      setBuffer(null);
      return;
    }
    let cancelled = false;
    setBuffer(null);
    getRawBuffer(url)
      .then((data) => !cancelled && setBuffer({ url, data }))
      .catch(() => !cancelled && setBuffer({ url, data: null }));
    return () => {
      cancelled = true;
    };
  }, [url]);

  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;
  useEffect(
    () =>
      subscribeSoundPlays(({ eventKey, seconds }) => {
        if (eventKey !== selectedRef.current) return;
        const entry = soundsRef.current[eventKey];
        setPlaying({
          at: performance.now(),
          seconds,
          rate: playbackRate({ pitch: entry?.pitch }, 0.5),
        });
      }),
    []
  );

  const stopLoop = () => {
    if (looping) stopLoopedSound(looping);
    setLooping(null);
  };

  const preview = () => {
    if (!bound) {
      if (fallback) playSound(fallback);
      return;
    }
    if (!looped) {
      setSoundPreview(selectedKey, bound);
      touched.current.add(selectedKey);
      playSound(selectedKey);
      return;
    }
    if (looping) return stopLoop();
    setSoundPreview(selectedKey, bound);
    touched.current.add(selectedKey);
    playLoopedSound(selectedKey);
    setLooping(selectedKey);
  };

  const audition = async (file: string) => {
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      const data = await getRawBuffer(clipUrl(file));
      auditionRef.current?.stop();
      auditionRef.current = playProcessedBuffer(ctx, data, 1);
    } catch {
      toast({ title: 'Could not play that clip', variant: 'destructive' });
    }
  };

  const select = (key: string) => {
    stopLoop();
    auditionRef.current?.stop();
    setPlaying(null);
    setSelectedKey(key);
  };

  const raw = buffer && buffer.url === url ? buffer.data : null;
  const lead = raw && bound ? skippedLeadSeconds(selectedKey, bound, raw) : 0;
  const report = raw && bound ? playbackReport(selectedKey, raw.duration - lead, bound) : null;

  const trimSilence = () => {
    if (!raw) return;
    const range = findAudibleRange(raw.getChannelData(0), raw.sampleRate);
    if (!range) {
      toast({ title: 'This clip is silent', variant: 'destructive' });
      return;
    }
    edit({ trimStartMs: range.startMs, trimEndMs: range.endMs });
  };

  const fit = () => {
    if (!report?.fitSeconds || !bound) return;
    const start = bound.trimStartMs ?? Math.round(lead * 1000);
    edit({
      trimEndMs: Math.round(start + report.fitSeconds * 1000 * (bound.pitch || 1)),
      fadeOutMs: 60,
    });
  };

  // ── Event list ──
  const matches = allEvents.filter((e) => {
    const entry = sounds[e.key];
    if (filter === 'silent' && (entry?.fileUrl || SOUND_FALLBACKS[e.key])) return false;
    if (filter === 'changed' && !isChanged(e.key, entry)) return false;
    const q = search.trim().toLowerCase();
    return !q || `${e.label} ${e.key} ${e.category}`.toLowerCase().includes(q);
  });
  const categories = Array.from(new Set(matches.map((e) => e.category))) as SoundEventCategory[];
  const silentCount = allEvents.filter((e) => !sounds[e.key]?.fileUrl && !SOUND_FALLBACKS[e.key]).length;

  const num = (key: keyof StudioEntry, fallbackValue = 0) =>
    (bound?.[key] as number | null | undefined) ?? fallbackValue;

  const slider = (
    key: string,
    label: string,
    hint: string,
    value: number,
    min: number,
    max: number,
    step: number,
    show: string,
    off: number | null = 0
  ) => (
    <label className="block" title={hint}>
      <span className="flex justify-between text-[10px] font-bold uppercase tracking-wide text-white/50">
        {label}
        <span className="tabular-nums text-white/70">{show}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          edit({ [key]: off != null && v === off ? null : v });
        }}
        onDoubleClick={() => key !== 'volume' && edit({ [key]: null })}
        className="w-full"
      />
    </label>
  );

  const db = (v: number) => (v ? `${v > 0 ? '+' : ''}${v} dB` : 'Off');

  return (
    <div
      className={
        embedded
          ? 'flex h-full min-h-0 w-full flex-col bg-slate-950/95'
          : 'fixed inset-0 z-[3000] flex flex-col bg-slate-950/95 backdrop-blur-md'
      }
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-sky-300" />
          <span className="text-sm font-black tracking-tight text-white">Sound Studio</span>
          <span className="text-[10px] font-bold text-white/40">
            {allEvents.length} events · {silentCount} silent
          </span>
          <span
            className="rounded-full border border-sky-400/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-300"
            title="Sounds are shared account-wide — changes here apply to every map and mode."
          >
            Account-wide
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            aria-live="polite"
            className={`text-[10px] font-bold ${saveState === 'failed' ? 'text-red-300' : 'text-white/40'}`}
          >
            {saveState === 'saving' ? 'Saving…' : saveState === 'failed' ? 'Not saved' : 'All changes saved'}
          </span>
          <Button size="sm" variant="ghost" onClick={() => void load()} className="gap-1 text-white/50">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <button
            type="button"
            aria-label="Close Sound Studio"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/60 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      {desktop && !hasEngineSession() && (
        <p className="border-b border-amber-400/20 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200/90">
          Link live game (Build menu) to upload and save sounds to the website.
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="flex w-full shrink-0 flex-col border-b border-white/10 max-md:max-h-[35%] md:w-64 md:border-b-0 md:border-r">
          <div className="space-y-1.5 border-b border-white/10 p-2">
            <input
              aria-label="Search sounds"
              placeholder="Search sounds…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
            />
            <div className="flex gap-1">
              {(['all', 'silent', 'changed'] as const).map((f) => (
                <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
                  {f === 'all' ? 'All' : f === 'silent' ? 'Silent' : 'Changed'}
                </Chip>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loading ? (
              <HubLoadingState label="Loading sounds" className="p-4" compact />
            ) : matches.length === 0 ? (
              <p className="p-2 text-[11px] text-white/40">No sounds match.</p>
            ) : (
              categories.map((cat) => (
                <div key={cat} className="mb-3">
                  <p className="mb-1 px-2 text-[10px] font-black uppercase tracking-wide text-white/35">{cat}</p>
                  {matches
                    .filter((e) => e.category === cat)
                    .map((e) => {
                      const entry = sounds[e.key];
                      const dot = entry?.fileUrl
                        ? entry.volume === 0
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                        : SOUND_FALLBACKS[e.key]
                          ? 'bg-sky-400/60'
                          : 'bg-white/20';
                      return (
                        <button
                          key={e.key}
                          type="button"
                          onClick={() => select(e.key)}
                          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${
                            e.key === selectedKey
                              ? 'bg-sky-500/20 text-white'
                              : 'text-white/60 hover:bg-white/5 hover:text-white/85'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
                          <span className="truncate">{e.label}</span>
                          {isChanged(e.key, entry) && <span className="ml-auto text-[9px] text-amber-300">edited</span>}
                        </button>
                      );
                    })}
                </div>
              ))
            )}
          </div>
          <p className="border-t border-white/10 px-2 py-1 text-[9px] text-white/35">
            Green: has a clip · Blue: borrows another · Amber: muted · Grey: silent
          </p>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-auto p-3">
          <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))]">
            <div className="min-w-0 space-y-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wide text-sky-300/70">{selected.category}</p>
                <h3 className="text-lg font-black text-white">{selected.label}</h3>
                {selected.description && <p className="text-xs text-white/50">{selected.description}</p>}
                <p className="font-mono text-[10px] text-white/30">{selected.key}</p>
              </div>

              <div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {bound ? bound.fileName || 'Uploaded clip' : 'No clip of its own'}
                    </p>
                    <p className="text-[10px] text-white/40">
                      {bound
                        ? report?.note ?? 'Plays whenever this event happens.'
                        : fallback
                          ? `Borrows “${allEvents.find((e) => e.key === fallback)?.label ?? fallback}” until you give it a clip.`
                          : 'Silent in game until you give it a clip.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="sm"
                      disabled={!bound && !fallback}
                      onClick={preview}
                      className="gap-1 bg-emerald-500 text-black hover:bg-emerald-400"
                    >
                      {looping ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {looping ? 'Stop' : looped ? 'Loop' : 'Play'}
                    </Button>
                    {bound && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={remove}
                        title={pack ? 'Restore the built-in sound' : 'Remove the clip'}
                        aria-label={pack ? 'Restore the built-in sound' : 'Remove the clip'}
                        className="text-red-300 hover:text-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {bound && raw && (
                  <Waveform
                    buffer={raw}
                    trimStartMs={num('trimStartMs')}
                    trimEndMs={bound.trimEndMs ?? null}
                    fadeInMs={num('fadeInMs')}
                    fadeOutMs={num('fadeOutMs')}
                    playing={playing}
                    skippedMs={lead * 1000}
                    onTrim={(start, end) => edit({ trimStartMs: start || null, trimEndMs: end })}
                  />
                )}
                {bound && !raw && (
                  <p className="text-[11px] text-white/40">
                    {buffer ? 'This clip could not be loaded.' : 'Loading waveform…'}
                  </p>
                )}
                {report && (
                  <p
                    className={`text-[11px] ${report.tooLong ? 'text-amber-300' : 'text-white/55'}`}
                    aria-live="polite"
                  >
                    Heard for {report.heardSeconds.toFixed(2)} s
                    {report.tooLong && ` — the clip is longer than the ${report.fitSeconds!.toFixed(2)} s there is room for.`}
                    {lead > 0.02 && ` The ${lead.toFixed(2)} s of silence at the start is skipped.`}
                  </p>
                )}
                {bound && (
                  <div className="flex flex-wrap gap-1.5">
                    <Chip onClick={trimSilence} disabled={!raw}>
                      Trim silence
                    </Chip>
                    {report?.fitSeconds != null && (
                      <Chip onClick={fit} title="Crop to the room this event has, with a short fade">
                        Fit to {report.fitSeconds.toFixed(2)} s
                      </Chip>
                    )}
                    <Chip active={bound.volume === 0} onClick={() => edit({ volume: bound.volume === 0 ? 1 : 0 })}>
                      {bound.volume === 0 ? 'Muted' : 'Mute'}
                    </Chip>
                    <Chip onClick={() => edit({ ...CLEAN, volume: 1 })}>Reset settings</Chip>
                  </div>
                )}

                {bound && (
                  <div className="grid gap-x-4 gap-y-2 border-t border-white/10 pt-3 sm:grid-cols-2">
                    {slider('volume', 'Volume', 'How loud', bound.volume, 0, 1, 0.05, `${Math.round(bound.volume * 100)}%`, null)}
                    {slider('pitch', 'Pitch / speed', 'Double-click to reset', num('pitch', 1), 0.5, 2, 0.05, `${num('pitch', 1).toFixed(2)}×`, 1)}
                    {slider('pitchJitter', 'Pitch variation', 'Random spread each play, so repeats sound alive', num('pitchJitter'), 0, 0.3, 0.01, num('pitchJitter') ? `±${Math.round(num('pitchJitter') * 100)}%` : 'Off')}
                    {slider('fadeInMs', 'Fade in', 'Soften the start', num('fadeInMs'), 0, 1000, 10, num('fadeInMs') ? `${num('fadeInMs')} ms` : 'Off')}
                    {slider('fadeOutMs', 'Fade out', 'Soften the end', num('fadeOutMs'), 0, 2000, 10, num('fadeOutMs') ? `${num('fadeOutMs')} ms` : 'Off')}
                    {slider('lowCutHz', 'Low cut', 'Removes rumble below this', num('lowCutHz'), 0, 1000, 10, num('lowCutHz') ? `${num('lowCutHz')} Hz` : 'Off')}
                    {slider('highCutHz', 'High cut', 'Removes hiss above this', num('highCutHz'), 0, 20000, 100, num('highCutHz') ? `${num('highCutHz')} Hz` : 'Off')}
                    {slider('bassGain', 'Bass', 'Low shelf, about 200 Hz', num('bassGain'), -24, 24, 1, db(num('bassGain')))}
                    {slider('trebleGain', 'Treble', 'High shelf, about 4 kHz', num('trebleGain'), -24, 24, 1, db(num('trebleGain')))}
                    {slider('noiseGateDb', 'Noise gate', 'Silences anything quieter than this', num('noiseGateDb'), -60, 0, 1, num('noiseGateDb') < 0 ? `${num('noiseGateDb')} dB` : 'Off')}
                  </div>
                )}

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-white/50">Built-in clip</span>
                    <select
                      aria-label="Built-in clip"
                      value={CLIPS.find((c) => url.endsWith(defaultSoundFileUrl(c.file)))?.file ?? ''}
                      onChange={(e) => e.target.value && void pickBuiltIn(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
                    >
                      <option value="">{bound ? '(your upload)' : '(choose one)'}</option>
                      {CLIPS.map((c) => (
                        <option key={c.file} value={c.file}>
                          {c.file.replace(/\.mp3$/, '').replace(/-/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <Chip
                      disabled={!CLIPS.some((c) => url.endsWith(defaultSoundFileUrl(c.file)))}
                      onClick={() => {
                        const clip = CLIPS.find((c) => url.endsWith(defaultSoundFileUrl(c.file)));
                        if (clip) void audition(clip.file);
                      }}
                      title="Hear the whole clip with no settings applied"
                    >
                      Original
                    </Chip>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="audio/wav,audio/mpeg,.wav,.mp3"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(file);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="w-full gap-1.5 bg-sky-500 text-black hover:bg-sky-400"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? 'Uploading…' : 'Upload your own .wav / .mp3'}
                  </Button>
                  <p className="text-[9px] text-white/30">
                    Max about 5 MB. A new clip starts with clean settings. Choosing a clip saves straight away.
                  </p>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <TestBench onSelect={select} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
