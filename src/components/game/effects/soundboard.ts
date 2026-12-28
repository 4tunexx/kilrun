/**
 * Client playback engine for the admin-uploaded Sound Studio. Fetches the
 * event->file map once (cached in-memory for the session) from
 * /api/admin/sound-definitions, then plays each event through the shared
 * Web Audio pipeline (src/lib/audio-fx.ts) — crop/EQ/noise-gate applied,
 * decoded+processed buffer cached per event so repeat fires (footsteps,
 * multi-pellet hits) are cheap. Silently no-ops for any event with nothing
 * uploaded yet — that's the expected state for most events until an admin
 * populates the board, so callers can fire playSound() unconditionally at
 * every trigger point without checking "is this wired up yet".
 */

import { getAudioContext, getProcessedBuffer, type SoundFxParams } from '@/lib/audio-fx';
import { absolutizeSiteAssetUrl, publicSiteUrl } from '@/lib/engine/runtime';
import { CrowdVoices, crowdRule } from './crowd-voices';
import { applyPackDefaults, type PackSoundRow } from '@shared/default-sound-pack';

export interface SoundEntry extends SoundFxParams {
  fileUrl: string;
  volume: number;
  /** Playback speed / pitch (1 = as recorded). */
  pitch?: number | null;
  /** Random pitch spread per play, so repeats don't sound machine-stamped. */
  pitchJitter?: number | null;
}

export interface PlayOpts {
  volume?: number;
  /** Who is making the sound: a new one from the same voice cuts the old one. */
  voice?: string;
  /** Longest this play may last, with a short fade at the end. */
  maxMs?: number;
  /** Speeds this one play up or down, on top of the clip's own pitch. */
  pitch?: number;
}

let cache: Record<string, SoundEntry> = {};
let loaded = false;
let loadedAt = 0;
let loadingPromise: Promise<void> | null = null;
const crowd = new CrowdVoices();
const CACHE_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 4_000;

// Movement one-shots are re-triggered on a tight cadence by player input
// (every ~280-420ms while moving/sprinting; on every jump/land/etc). If the
// bound clip for one of these is long or uncropped (e.g. an admin bound an
// entire song to "footstep" instead of a short foley clip), naive one-shot
// playback stacks overlapping copies of it and keeps ringing long after the
// player has stopped moving. These events get voice-stealing (retriggering
// stops whatever's still playing for that exact event first) and a hard
// playback-length ceiling, so this can't happen regardless of what's bound —
// no admin re-upload/crop required.
export const CADENCE_EVENTS: ReadonlySet<string> = new Set([
  'footstep',
  'footstep_water',
  'footstep_ice',
  'footstep_sand',
  'monster_footstep',
  'monster_fly',
  'jump',
  'double_jump',
  'wall_jump',
  'land',
  'slide',
  'crouch',
  'flip',
  'sprint_burst',
]);
export const CADENCE_MAX_DURATION_S = 0.8;
const VOICE_FADE_S = 0.06;
/** One live source per voice slot: the next play in that slot replaces it. */
const stealVoices = new Map<string, () => void>();
/** Unsaved Sound Studio settings, heard instead of the saved ones. */
const previews = new Map<string, SoundEntry>();
type PlayListener = (play: { eventKey: string; seconds: number }) => void;
const playListeners = new Set<PlayListener>();

function entryFor(eventKey: string): SoundEntry | undefined {
  return previews.get(eventKey) ?? cache[eventKey];
}

/** Sound Studio test play: hear draft settings before they are saved. */
export function setSoundPreview(eventKey: string, entry: SoundEntry | null): void {
  if (entry) previews.set(eventKey, entry);
  else previews.delete(eventKey);
}

/** Told about every one-shot as it starts, with how long it will be heard. */
export function subscribeSoundPlays(listener: PlayListener): () => void {
  playListeners.add(listener);
  return () => playListeners.delete(listener);
}

/** Dead air a recording starts with. Movement and gunfire must be heard on the
 * beat they happen, so it is skipped unless the studio has cropped the start. */
export function leadingSilenceSeconds(samples: ArrayLike<number>, sampleRate: number): number {
  // -40 dBFS: below this is room noise, not the attack of a sound.
  let i = 0;
  while (i < samples.length && Math.abs(samples[i]!) < 0.01) i++;
  if (i >= samples.length) return 0;
  return Math.max(0, i / sampleRate - 0.005);
}

const leadCache = new WeakMap<AudioBuffer, number>();

export function skippedLeadSeconds(
  eventKey: string,
  entry: Pick<SoundEntry, 'trimStartMs'>,
  buffer: AudioBuffer
): number {
  if (entry.trimStartMs || !buffer.getChannelData) return 0;
  if (!CADENCE_EVENTS.has(eventKey) && !eventKey.startsWith('weapon_fire')) return 0;
  let lead = leadCache.get(buffer);
  if (lead === undefined) {
    lead = leadingSilenceSeconds(buffer.getChannelData(0), buffer.sampleRate);
    leadCache.set(buffer, lead);
  }
  return lead;
}

export function playbackRate(
  entry: { pitch?: number | null; pitchJitter?: number | null },
  random = Math.random()
): number {
  const pitch = entry.pitch && Number.isFinite(entry.pitch) ? entry.pitch : 1;
  const jitter = Math.max(0, Math.min(0.5, entry.pitchJitter ?? 0));
  return Math.max(0.25, Math.min(4, pitch * (1 + (random * 2 - 1) * jitter)));
}
let masterVolume = 1;
let sfxVolume = 1;
let musicVolume = 1;
let musicDuck = 1;

export function getMasterVolume(): number {
  return masterVolume;
}

function clamp01(volume: number, fallback = 1): number {
  return Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : fallback));
}

export function setMasterVolume(volume: number): void {
  masterVolume = clamp01(volume);
  applyLoopGains();
}

export function setSfxVolume(volume: number): void {
  sfxVolume = clamp01(volume);
  applyLoopGains();
}

export function setMusicVolume(volume: number): void {
  musicVolume = clamp01(volume);
  applyLoopGains();
}

/** 1 = full music, ~0.22 ducks the bed under the pause menu. */
export function setMusicDuck(factor: number): void {
  musicDuck = clamp01(factor);
  applyLoopGains();
}

export function applyPlayerMatchAudio(settings: {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
}): void {
  masterVolume = clamp01(settings.masterVolume);
  sfxVolume = clamp01(settings.sfxVolume);
  musicVolume = clamp01(settings.musicVolume);
  applyLoopGains();
}

function busFor(eventKey: string): 'music' | 'sfx' {
  return eventKey.startsWith('music_') ? 'music' : 'sfx';
}

function mixedVolume(
  optsVolume: number | undefined,
  entryVolume: number,
  bus: 'music' | 'sfx'
): number {
  const busVol = bus === 'music' ? musicVolume * musicDuck : sfxVolume;
  return Math.max(0, Math.min(1, (optsVolume ?? 1) * entryVolume * masterVolume * busVol));
}

export function normalizeSoundEntries<T extends { fileUrl: string }>(
  sounds: Record<string, T>
): Record<string, T> {
  const next: Record<string, T> = {};
  for (const [key, entry] of Object.entries(sounds)) {
    next[key] = {
      ...entry,
      fileUrl: absolutizeSiteAssetUrl(entry.fileUrl) ?? entry.fileUrl,
    };
  }
  return next;
}

/** What ships with the game, for when the website's own list cannot be reached. */
export function packSoundEntries(): Record<string, PackSoundRow> {
  return normalizeSoundEntries(Object.fromEntries(applyPackDefaults<PackSoundRow>([]).map((row) => [row.eventKey, row])));
}

/** The clips every player hears right now. Readable without signing in. */
export async function fetchSoundEntries(): Promise<Record<string, SoundEntry> | null> {
  const res = await fetch(publicSiteUrl('/api/admin/sound-definitions'), {
    signal: AbortSignal.timeout?.(FETCH_TIMEOUT_MS),
  });
  const data = res.ok ? ((await res.json()) as { ok?: boolean; sounds?: Record<string, SoundEntry> } | null) : null;
  return data?.ok && data.sounds ? normalizeSoundEntries(data.sounds) : null;
}

function ensureLoaded(): Promise<void> {
  // Once there is a list, no sound ever waits for the website again: it refreshes behind the scenes.
  if (loaded) {
    if (Date.now() - loadedAt >= CACHE_TTL_MS) void loadEntries();
    return READY;
  }
  return loadEntries();
}

const READY = Promise.resolve();

function loadEntries(): Promise<void> {
  if (loadingPromise) return loadingPromise;
  loadingPromise = fetchSoundEntries()
    .catch(() => null)
    .then((sounds) => {
      // Never retry-storm on failure: keep what we have, or play the clips that ship with the game.
      if (sounds) cache = sounds;
      else if (!Object.keys(cache).length) cache = packSoundEntries();
      loaded = true;
      loadedAt = Date.now();
    })
    .finally(() => {
      loadingPromise = null;
    });
  return loadingPromise;
}

/** Call once when entering a match to warm the cache before the first
 * gameplay event fires (avoids a missed sound on the very first trigger). */
export function preloadSoundboard(): void {
  void ensureLoaded();
}

/** Invalidate the in-memory sound-definitions cache so the next playSound
 * (or preloadSoundboard) call re-fetches fresh data. Call this after an
 * admin edits/saves a sound definition (see sound-studio.tsx) so
 * test-play doesn't keep using stale (e.g. un-cropped) audio. */
export function refreshSoundboard(): void {
  loaded = false;
  loadedAt = 0;
  loadingPromise = null;
  void ensureLoaded();
}

type LoopVoice = {
  src: AudioBufferSourceNode;
  gain: GainNode;
  eventKey: string;
  optsVolume: number;
  entryVolume: number;
};

// Active looping voices (e.g. sprint-while-held), keyed by eventKey, so a
// caller can start a loop once and stop it later without tracking the node.
const loopVoices = new Map<string, LoopVoice>();

function applyLoopGains(): void {
  for (const voice of loopVoices.values()) {
    voice.gain.gain.value = mixedVolume(
      voice.optsVolume,
      voice.entryVolume,
      busFor(voice.eventKey)
    );
  }
}

/** Start looping playback for a game-engine event (see shared/sound-events.ts
 * for valid keys) and keep it playing until stopLoopedSound(eventKey) is
 * called. Safe to call repeatedly while already looping — it's a no-op in
 * that case, so callers can invoke it every frame while a held input
 * (e.g. sprint) is active. No-ops if nothing is bound to the event. */
export function playLoopedSound(eventKey: string, opts?: { volume?: number }): void {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  if (loopVoices.has(eventKey)) return;
  void ensureLoaded().then(async () => {
    if (loopVoices.has(eventKey)) return;
    const entry = entryFor(eventKey);
    if (!entry?.fileUrl) return;
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const buffer = await getProcessedBuffer(entry.fileUrl, entry);
      if (loopVoices.has(eventKey)) return; // lost a race while awaiting decode
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      if (src.playbackRate) src.playbackRate.value = playbackRate(entry, 0.5);
      const gain = ctx.createGain();
      const optsVolume = opts?.volume ?? 1;
      gain.gain.value = mixedVolume(optsVolume, entry.volume, busFor(eventKey));
      src.connect(gain).connect(ctx.destination);
      src.onended = () => {
        if (loopVoices.get(eventKey)?.src === src) loopVoices.delete(eventKey);
      };
      src.start();
      loopVoices.set(eventKey, {
        src,
        gain,
        eventKey,
        optsVolume,
        entryVolume: entry.volume,
      });
    } catch {
      // Never let audio playback break gameplay.
    }
  });
}

/** Stop a loop previously started with playLoopedSound(eventKey). No-op if
 * nothing is currently looping for that event. */
export function stopLoopedSound(eventKey: string): void {
  const voice = loopVoices.get(eventKey);
  if (!voice) return;
  loopVoices.delete(eventKey);
  try {
    voice.src.onended = null;
    voice.src.stop();
  } catch {
    // Already stopped/ended — fine.
  }
}

export function playMenuMusic(): void {
  stopLoopedSound('music_ingame');
  playLoopedSound('music_menu');
}

export function stopMenuMusic(): void {
  stopLoopedSound('music_menu');
}

export function playIngameMusic(): void {
  stopLoopedSound('music_menu');
  playLoopedSound('music_ingame');
}

export function stopIngameMusic(): void {
  stopLoopedSound('music_ingame');
}

/** Play `eventKey`, falling back to `fallbackKey` when no clip is bound to it.
 * Lets a specific cue (monster_hit) degrade to its generic parent (hit_dealt)
 * on sound boards that never filled the specific slot. */
export function playSoundOrFallback(
  eventKey: string,
  fallbackKey: string,
  opts?: PlayOpts
): void {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  void ensureLoaded().then(() => {
    playSound(entryFor(eventKey)?.fileUrl ? eventKey : fallbackKey, opts);
  });
}

/** Fire-and-forget playback for a game-engine event (see
 * shared/sound-events.ts for valid keys). No-ops if nothing is bound. */
export function playSound(eventKey: string, opts?: PlayOpts): void {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  const isCadence = CADENCE_EVENTS.has(eventKey);
  const slot = opts?.voice ? `${eventKey}|${opts.voice}` : isCadence ? eventKey : '';
  void ensureLoaded().then(async () => {
    const entry = entryFor(eventKey);
    if (!entry?.fileUrl) return;
    const rule = crowdRule(eventKey);
    // This body's own last sound is about to be replaced, so it doesn't count.
    if (slot) stealVoices.get(slot)?.();
    const voice = crowd.admit(eventKey, opts?.volume ?? 1, performance.now());
    if (!voice) return;
    const release = () => {
      crowd.release(eventKey, voice);
      if (slot && stealVoices.get(slot) === cut) stealVoices.delete(slot);
    };
    const cut = () => {
      release();
      voice.stop?.();
    };
    if (slot) stealVoices.set(slot, cut);
    let cancelled = false;
    voice.stop = () => {
      cancelled = true;
    };
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const buffer = await getProcessedBuffer(entry.fileUrl, entry);
      if (cancelled) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const rate =
        playbackRate({ pitch: entry.pitch, pitchJitter: Math.max(entry.pitchJitter ?? 0, rule.spread ?? 0) }) * Math.max(0.5, Math.min(2.5, opts?.pitch ?? 1));
      if (src.playbackRate) src.playbackRate.value = rate;
      const gain = ctx.createGain();
      const level = mixedVolume(opts?.volume, entry.volume, busFor(eventKey)) * (rule.level ?? 1);
      gain.gain.value = level;
      src.connect(gain).connect(ctx.destination);
      // Hard ceiling so an uncropped long clip can never ring out past a
      // plausible foley length, no matter what the source file actually is.
      const cap = Math.min(
        isCadence ? CADENCE_MAX_DURATION_S : Infinity,
        opts?.maxMs ? opts.maxMs / 1000 : Infinity,
        rule.maxMs ? rule.maxMs / 1000 : Infinity
      );
      const lead = skippedLeadSeconds(eventKey, entry, buffer);
      const full = (buffer.duration - lead) / rate;
      const seconds = Math.min(full, cap);
      src.onended = release;
      voice.stop = () => {
        src.onended = null;
        try {
          src.stop();
        } catch {
          // Already ended.
        }
      };
      if (lead) src.start(0, lead);
      else src.start();
      if (Number.isFinite(cap)) {
        if (seconds < full && gain.gain.linearRampToValueAtTime) {
          const end = ctx.currentTime + seconds;
          gain.gain.setValueAtTime(level, Math.max(ctx.currentTime, end - VOICE_FADE_S));
          gain.gain.linearRampToValueAtTime(0, end);
        }
        src.stop(ctx.currentTime + seconds);
      }
      for (const listener of playListeners) listener({ eventKey, seconds });
    } catch {
      release();
      // Never let audio playback break gameplay.
    }
  });
}
