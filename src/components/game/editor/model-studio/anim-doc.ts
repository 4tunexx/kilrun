/**
 * Editable animation clip for Model Studio: per-bone key lists that can be
 * posed, retimed, mirrored and saved back as a `PlayerAuthoredClip`.
 * Pure data (plus three's quaternion maths) so it can be unit tested.
 */
import * as THREE from 'three';
import type { PlayerAuthoredClip } from '../map-document';
import { splitTrackName } from '../mixamo-import';

export type TrackProp = 'quaternion' | 'position' | 'scale';

export interface EditKey {
  t: number;
  v: number[];
}

export interface EditClip {
  name: string;
  duration: number;
  /** `bone.property` → keys sorted by time. */
  tracks: Record<string, EditKey[]>;
}

/** Track id → value, e.g. a whole-body pose at one time. */
export type Pose = Record<string, number[]>;

export const FPS = 30;
const SAME_TIME = 0.5 / FPS;

export const snapTime = (t: number) => Math.round(t * FPS) / FPS;
const same = (a: number, b: number) => Math.abs(a - b) < SAME_TIME;
const round = (v: number) => Math.round(v * 1e5) / 1e5;

export const trackId = (bone: string, prop: TrackProp) => `${bone}.${prop}`;

export function parseTrackId(id: string): { bone: string; prop: TrackProp } {
  const dot = id.lastIndexOf('.');
  return { bone: id.slice(0, dot), prop: id.slice(dot + 1) as TrackProp };
}

function mix(a: EditKey, b: EditKey, t: number, prop: TrackProp): number[] {
  const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  if (prop === 'quaternion') {
    return new THREE.Quaternion()
      .fromArray(a.v)
      .slerp(new THREE.Quaternion().fromArray(b.v), k)
      .toArray();
  }
  return a.v.map((x, i) => x + (b.v[i]! - x) * k);
}

export function sampleKeys(keys: EditKey[], t: number, prop: TrackProp): number[] {
  if (!keys.length) return prop === 'quaternion' ? [0, 0, 0, 1] : [0, 0, 0];
  if (t <= keys[0]!.t) return [...keys[0]!.v];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i]!.t) return mix(keys[i - 1]!, keys[i]!, t, prop);
  }
  return [...keys[keys.length - 1]!.v];
}

function error(actual: number[], guess: number[], prop: TrackProp): number {
  if (prop === 'quaternion') {
    const dot = Math.abs(actual.reduce((s, x, i) => s + x * guess[i]!, 0));
    return 2 * Math.acos(Math.min(1, dot));
  }
  return Math.hypot(...actual.map((x, i) => x - guess[i]!));
}

/**
 * Drop keys that interpolation already reproduces (Douglas–Peucker), so a baked
 * 30 fps take becomes something a person can edit and a map can store.
 */
export function simplifyKeys(
  keys: EditKey[],
  prop: TrackProp,
  tolerance = prop === 'quaternion' ? 0.012 : 0.002
): EditKey[] {
  if (keys.length <= 2) {
    return keys.length === 2 && error(keys[0]!.v, keys[1]!.v, prop) <= tolerance
      ? [keys[0]!]
      : keys;
  }
  const keep = new Set([0, keys.length - 1]);
  const split = (from: number, to: number) => {
    let worst = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const e = error(keys[i]!.v, mix(keys[from]!, keys[to]!, keys[i]!.t, prop), prop);
      if (e > worst) {
        worst = e;
        at = i;
      }
    }
    if (at < 0) return;
    keep.add(at);
    split(from, at);
    split(at, to);
  };
  split(0, keys.length - 1);
  const out = keys.filter((_, i) => keep.has(i));
  return out.length === 2 && error(out[0]!.v, out[1]!.v, prop) <= tolerance ? [out[0]!] : out;
}

export function fromThreeClip(clip: THREE.AnimationClip, name = clip.name): EditClip {
  const tracks: Record<string, EditKey[]> = {};
  for (const track of clip.tracks) {
    const parsed = splitTrackName(track.name);
    if (!parsed) continue;
    const size = parsed.property === 'quaternion' ? 4 : 3;
    const keys: EditKey[] = Array.from(track.times, (t, i) => ({
      t,
      v: Array.from(track.values.slice(i * size, i * size + size)),
    }));
    tracks[trackId(parsed.boneName, parsed.property as TrackProp)] = simplifyKeys(
      keys,
      parsed.property as TrackProp
    );
  }
  return { name, duration: Math.max(clip.duration, 1 / FPS), tracks };
}

export function toAuthored(clip: EditClip): PlayerAuthoredClip {
  return {
    name: clip.name,
    duration: round(clip.duration),
    tracks: Object.entries(clip.tracks)
      .filter(([, keys]) => keys.length)
      .map(([id, keys]) => {
        const { bone, prop } = parseTrackId(id);
        return {
          boneName: bone,
          property: prop,
          times: keys.map((k) => round(k.t)),
          values: keys.flatMap((k) => k.v.map(round)),
        };
      }),
  };
}

/** A new clip holding `pose` for its whole length. */
export function newClip(name: string, duration: number, pose: Pose): EditClip {
  return {
    name,
    duration,
    tracks: Object.fromEntries(Object.entries(pose).map(([id, v]) => [id, [{ t: 0, v: [...v] }]])),
  };
}

export function poseAt(clip: EditClip, t: number): Pose {
  return Object.fromEntries(
    Object.entries(clip.tracks).map(([id, keys]) => [id, sampleKeys(keys, t, parseTrackId(id).prop)])
  );
}

function upsert(keys: EditKey[], key: EditKey): EditKey[] {
  return [...keys.filter((k) => !same(k.t, key.t)), key].sort((a, b) => a.t - b.t);
}

/**
 * Key several values at `t`. A track that didn't exist yet is first pinned to
 * its `rest` value at the start, so the edit doesn't leak over the whole clip.
 */
export function writePose(clip: EditClip, t: number, pose: Pose, rest: Pose = {}): EditClip {
  const at = snapTime(Math.max(0, Math.min(clip.duration, t)));
  const tracks = { ...clip.tracks };
  for (const [id, v] of Object.entries(pose)) {
    let keys = tracks[id] ?? [];
    if (!keys.length && at > 0 && rest[id]) keys = [{ t: 0, v: [...rest[id]!] }];
    tracks[id] = upsert(keys, { t: at, v: [...v] });
  }
  return { ...clip, tracks };
}

/** Drop keys inside (from, to] on some tracks: a live recording overwrites. */
export function clearRange(clip: EditClip, from: number, to: number, ids: string[]): EditClip {
  const tracks = { ...clip.tracks };
  for (const id of ids) {
    const keys = tracks[id];
    if (!keys) continue;
    const kept = keys.filter((k) => k.t === 0 || !(k.t > from + SAME_TIME && k.t <= to + SAME_TIME));
    tracks[id] = kept.length ? kept : keys;
  }
  return { ...clip, tracks };
}

/** Thin the keys of some tracks (after a recording). */
export function simplifyTracks(clip: EditClip, ids: string[]): EditClip {
  const tracks = { ...clip.tracks };
  for (const id of ids) {
    if (tracks[id]) tracks[id] = simplifyKeys(tracks[id]!, parseTrackId(id).prop);
  }
  return { ...clip, tracks };
}

export function keyTimes(clip: EditClip, bones?: string[]): number[] {
  const times: number[] = [];
  for (const [id, keys] of Object.entries(clip.tracks)) {
    if (bones && !bones.includes(parseTrackId(id).bone)) continue;
    for (const k of keys) if (!times.some((t) => same(t, k.t))) times.push(k.t);
  }
  return times.sort((a, b) => a - b);
}

function mapTracks(
  clip: EditClip,
  bones: string[] | undefined,
  change: (keys: EditKey[]) => EditKey[]
): EditClip {
  return {
    ...clip,
    tracks: Object.fromEntries(
      Object.entries(clip.tracks).map(([id, keys]) => [
        id,
        !bones || bones.includes(parseTrackId(id).bone) ? change(keys) : keys,
      ])
    ),
  };
}

/** Delete the keys at `t`; a track always keeps at least one. */
export function removeKeys(clip: EditClip, t: number, bones?: string[]): EditClip {
  return mapTracks(clip, bones, (keys) => {
    const next = keys.filter((k) => !same(k.t, t));
    return next.length ? next : keys;
  });
}

export function moveKeys(clip: EditClip, from: number, to: number, bones?: string[]): EditClip {
  const at = snapTime(Math.max(0, Math.min(clip.duration, to)));
  return mapTracks(clip, bones, (keys) => {
    const key = keys.find((k) => same(k.t, from));
    return key ? upsert(keys.filter((k) => k !== key), { t: at, v: key.v }) : keys;
  });
}

/** Change length, either stretching the keys or cutting / holding the tail. */
export function setDuration(clip: EditClip, duration: number, stretch: boolean): EditClip {
  const next = Math.max(2 / FPS, Math.min(30, duration));
  if (stretch) {
    const k = next / clip.duration;
    return { ...mapTracks(clip, undefined, (keys) => keys.map((x) => ({ t: x.t * k, v: x.v }))), duration: next };
  }
  return {
    ...clip,
    duration: next,
    tracks: Object.fromEntries(
      Object.entries(clip.tracks).map(([id, keys]) => {
        const kept = keys.filter((k) => k.t <= next + SAME_TIME);
        const cut = kept.length < keys.length;
        return [id, cut ? upsert(kept, { t: next, v: sampleKeys(keys, next, parseTrackId(id).prop) }) : kept];
      })
    ),
  };
}

export function reverseClip(clip: EditClip): EditClip {
  return mapTracks(clip, undefined, (keys) =>
    keys.map((k) => ({ t: clip.duration - k.t, v: k.v })).sort((a, b) => a.t - b.t)
  );
}

export function swapSide(bone: string): string {
  const m = /^(DEF-.*?)([LR])$/.exec(bone);
  return m ? `${m[1]}${m[2] === 'L' ? 'R' : 'L'}` : bone;
}

/** Left ↔ right, relying on the rig's mirrored bone axes. */
export function mirrorPose(pose: Pose): Pose {
  return Object.fromEntries(
    Object.entries(pose).map(([id, v]) => {
      const { bone, prop } = parseTrackId(id);
      const flipped =
        prop === 'quaternion' ? [v[0]!, -v[1]!, -v[2]!, v[3]!] : prop === 'position' ? [-v[0]!, v[1]!, v[2]!] : [...v];
      return [trackId(swapSide(bone), prop), flipped];
    })
  );
}

export function mirrorClip(clip: EditClip): EditClip {
  const tracks: Record<string, EditKey[]> = {};
  for (const [id, keys] of Object.entries(clip.tracks)) {
    for (const k of keys) {
      const [target, v] = Object.entries(mirrorPose({ [id]: k.v }))[0]!;
      (tracks[target] ??= []).push({ t: k.t, v });
    }
  }
  return { ...clip, tracks };
}

/**
 * Copy the chosen bones' motion from another clip, e.g. the arms of a reload
 * onto a run. `stretch` fits the source to this clip's length.
 */
export function graftTracks(
  target: EditClip,
  source: EditClip,
  bones: string[],
  stretch = true
): EditClip {
  const k = stretch ? target.duration / source.duration : 1;
  const tracks = Object.fromEntries(
    Object.entries(target.tracks).filter(([id]) => !bones.includes(parseTrackId(id).bone))
  );
  for (const [id, keys] of Object.entries(source.tracks)) {
    if (!bones.includes(parseTrackId(id).bone)) continue;
    const moved = keys.map((x) => ({ t: x.t * k, v: [...x.v] }));
    const kept = moved.filter((x) => x.t <= target.duration + SAME_TIME);
    if (kept.length < moved.length) {
      const end = target.duration;
      tracks[id] = upsert(kept, { t: end, v: sampleKeys(moved, end, parseTrackId(id).prop) });
    } else tracks[id] = kept;
  }
  return { ...target, tracks };
}

/**
 * Apply the same change to every key of the given tracks: rotations are turned
 * by the delta quaternion, positions shifted by the delta vector.
 */
export function offsetKeys(clip: EditClip, delta: Pose): EditClip {
  const tracks = { ...clip.tracks };
  for (const [id, d] of Object.entries(delta)) {
    const keys = tracks[id];
    if (!keys) continue;
    const turn = parseTrackId(id).prop === 'quaternion' ? new THREE.Quaternion().fromArray(d) : null;
    tracks[id] = keys.map((k) => ({
      t: k.t,
      v: turn
        ? new THREE.Quaternion().fromArray(k.v).multiply(turn).toArray()
        : k.v.map((x, i) => x + d[i]!),
    }));
  }
  return { ...clip, tracks };
}

/** Soften jitter: pull each inner key towards the line between its neighbours. */
export function smoothKeys(clip: EditClip, bones?: string[], amount = 0.5): EditClip {
  return {
    ...clip,
    tracks: Object.fromEntries(
      Object.entries(clip.tracks).map(([id, keys]) => {
        const { bone, prop } = parseTrackId(id);
        if (bones && !bones.includes(bone)) return [id, keys];
        return [
          id,
          keys.map((key, i) => {
            const a = keys[i - 1];
            const b = keys[i + 1];
            if (!a || !b) return key;
            const between = mix(a, b, key.t, prop);
            return { t: key.t, v: mix({ t: 0, v: key.v }, { t: 1, v: between }, amount, prop) };
          }),
        ];
      })
    ),
  };
}

/** Make the last frame equal the first, so a looping clip has no pop. */
export function closeLoop(clip: EditClip, bones?: string[]): EditClip {
  return mapTracks(clip, bones, (keys) =>
    keys.length < 2 ? keys : upsert(keys, { t: clip.duration, v: [...keys[0]!.v] })
  );
}

export function isAuthoredClip(raw: unknown): raw is PlayerAuthoredClip {
  const c = raw as PlayerAuthoredClip | null;
  return Boolean(
    c &&
      typeof c.name === 'string' &&
      Number.isFinite(c.duration) &&
      Array.isArray(c.tracks) &&
      c.tracks.every(
        (t) => typeof t.boneName === 'string' && Array.isArray(t.times) && Array.isArray(t.values)
      )
  );
}

export function fromAuthored(clip: PlayerAuthoredClip): EditClip {
  const tracks: Record<string, EditKey[]> = {};
  for (const t of clip.tracks) {
    const size = t.property === 'quaternion' ? 4 : 3;
    tracks[trackId(t.boneName, t.property)] = t.times.map((time, i) => ({
      t: time,
      v: t.values.slice(i * size, i * size + size),
    }));
  }
  return { name: clip.name, duration: clip.duration, tracks };
}
