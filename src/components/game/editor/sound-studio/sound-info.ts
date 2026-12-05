/**
 * Plain facts about how the game plays each sound: what stands in for an empty
 * event, how long a clip is really heard, and where the audible part starts and
 * ends. Used by the Sound Studio.
 */
import { CADENCE_EVENTS, CADENCE_MAX_DURATION_S } from '../../effects/soundboard';
import { FOOTSTEP_RUN_MS, FOOTSTEP_SPRINT_MS, FOOTSTEP_WALK_MS } from '../../effects/movement-sfx';
import { autoShotMaxMs } from '../../effects/weapon-sfx';
import type { SoundFxParams } from '@/lib/audio-fx';

/** What the game plays when an event has no clip of its own. */
export const SOUND_FALLBACKS: Record<string, string> = {
  jump: 'double_jump',
  wall_jump: 'double_jump',
  crouch: 'footstep',
  slide: 'sprint_burst',
  footstep_water: 'footstep',
  footstep_ice: 'footstep',
  footstep_sand: 'footstep',
  weapon_fire_pistol: 'weapon_fire',
  weapon_fire_rifle: 'weapon_fire',
  weapon_fire_smg: 'weapon_fire',
  weapon_fire_shotgun: 'weapon_fire',
  weapon_fire_sniper: 'weapon_fire',
  weapon_fire_revolver: 'weapon_fire',
  weapon_reload_pistol: 'weapon_reload',
  weapon_reload_rifle: 'weapon_reload',
  weapon_reload_shotgun: 'weapon_reload',
  weapon_reload_sniper: 'weapon_reload',
  monster_hit: 'hit_dealt',
  trap_cut: 'trap_trigger',
  trap_crush: 'trap_trigger',
  trap_small: 'trap_trigger',
};

/** Events the game holds on repeat instead of playing once. */
export function isLoopedEvent(eventKey: string): boolean {
  return eventKey.startsWith('music_') || eventKey === 'sprint_start';
}

export interface ClipSettings extends SoundFxParams {
  pitch?: number | null;
}

/** Length of the cropped clip at its playback speed, seconds. */
export function trimmedSeconds(clipSeconds: number, settings: ClipSettings): number {
  const start = Math.min(clipSeconds, Math.max(0, (settings.trimStartMs ?? 0) / 1000));
  const end =
    settings.trimEndMs != null
      ? Math.min(clipSeconds, Math.max(start, settings.trimEndMs / 1000))
      : clipSeconds;
  return (end - start) / (settings.pitch || 1);
}

export interface PlaybackReport {
  /** Longest this is heard in the match, seconds. */
  heardSeconds: number;
  /** The length a clip for this event should be cropped to, if it has one. */
  fitSeconds: number | null;
  tooLong: boolean;
  note: string;
}

const secs = (n: number) => `${n.toFixed(2)} s`;

export function playbackReport(
  eventKey: string,
  clipSeconds: number,
  settings: ClipSettings
): PlaybackReport {
  const length = trimmedSeconds(clipSeconds, settings);
  const report = (heard: number, fit: number | null, note: string): PlaybackReport => ({
    heardSeconds: heard,
    fitSeconds: fit,
    tooLong: fit != null && length > fit + 0.02,
    note,
  });
  if (isLoopedEvent(eventKey)) {
    return report(
      length,
      null,
      eventKey === 'sprint_start'
        ? `Repeats for as long as sprint is held (one loop is ${secs(length)}).`
        : `Music: repeats until the screen changes (one loop is ${secs(length)}).`
    );
  }
  if (eventKey.startsWith('footstep')) {
    const walk = FOOTSTEP_WALK_MS / 1000;
    const run = FOOTSTEP_RUN_MS / 1000;
    const sprint = FOOTSTEP_SPRINT_MS / 1000;
    return report(
      Math.min(length, run),
      run,
      `A step every ${secs(walk)} walking, ${secs(run)} running and ${secs(sprint)} sprinting; each new step cuts the one before.`
    );
  }
  if (CADENCE_EVENTS.has(eventKey)) {
    return report(
      Math.min(length, CADENCE_MAX_DURATION_S),
      CADENCE_MAX_DURATION_S,
      `Movement sounds are cut at ${secs(CADENCE_MAX_DURATION_S)}, and restart if triggered again.`
    );
  }
  if (eventKey.startsWith('weapon_fire')) {
    return report(
      length,
      null,
      `Each new shot from a gun cuts its last one. On automatic fire a shot rings for at most ${secs(
        autoShotMaxMs(1000) / 1000
      )}, shorter the faster the gun.`
    );
  }
  return report(length, null, 'Plays once, in full.');
}

/** Where the sound actually begins and ends, ignoring near-silence. */
export function findAudibleRange(
  samples: ArrayLike<number>,
  sampleRate: number,
  thresholdDb = -45
): { startMs: number; endMs: number } | null {
  const floor = Math.pow(10, thresholdDb / 20);
  let first = 0;
  let last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]!) < floor) first++;
  if (first >= samples.length) return null;
  while (last > first && Math.abs(samples[last]!) < floor) last--;
  const ms = (i: number) => Math.round((i / sampleRate) * 1000);
  // A little air either side so the attack and tail are not clipped.
  return {
    startMs: Math.max(0, ms(first) - 5),
    endMs: Math.min(ms(samples.length), ms(last) + 40),
  };
}

/** Peak level per column, for drawing a waveform. */
export function waveformPeaks(samples: ArrayLike<number>, columns: number): number[] {
  const out: number[] = [];
  const per = samples.length / Math.max(1, columns);
  for (let c = 0; c < columns; c++) {
    let peak = 0;
    const end = Math.min(samples.length, Math.floor((c + 1) * per));
    for (let i = Math.floor(c * per); i < end; i++) peak = Math.max(peak, Math.abs(samples[i]!));
    out.push(peak);
  }
  return out;
}
